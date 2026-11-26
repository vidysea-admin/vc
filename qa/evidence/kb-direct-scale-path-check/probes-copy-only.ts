
// ================= CHECKER PROBES (copy only) =================
const FIXED_CODES = new Set(["read_failed", "read_timed_out", "deadline exceeded", "row outside the tenant", "bad read result", "no read handle", "query limit exceeded", "row limit exceeded", "candidate limit exceeded"]);
function watchUnhandled() {
  const seen: unknown[] = [];
  const fn = (r: unknown) => { seen.push(r); };
  process.on("unhandledRejection", fn);
  return { seen, stop: () => process.off("unhandledRejection", fn) };
}
const micro = async (n = 60) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

test("PROBE alarm read returns a non-list (object, null, string, number): search unchanged, fixed-code line", async () => {
  const w = watchUnhandled();
  try {
    const want = await client(corpusOf(20)).kb.search("zebra");
    for (const bad of [{ not: "a list" }, null, "rows", 42]) {
      const { kb, logs } = client(corpusOf(20), { onFind: (c) => (isAlarmRead(c) ? (bad as unknown as KbDirectRow[]) : undefined) });
      const got = await kb.search("zebra");
      assert.deepEqual(got, want);
      await settle(); await settle();
      const a = alarmLogs(logs);
      assert.equal(a.length, 1, JSON.stringify(a));
      assert.equal(a[0]!.event, "kb_direct_corpus_check_failed");
      assert.ok(FIXED_CODES.has(String((a[0] as { code?: string }).code)), `code ${(a[0] as { code?: string }).code}`);
    }
    assert.deepEqual(w.seen, []);
  } finally { w.stop(); }
});

test("PROBE log function throws on every event incl. alarm lines: search unchanged, no unhandled rejection, alarm still reads once", async () => {
  const w = watchUnhandled();
  try {
    const want = await client(corpusOf(4001)).kb.search("zebra");
    const fake = makeFake({ data: corpusOf(4001) });
    let logCalls = 0;
    const kb = createDirectKbClient({ openDb: () => fake.db, tenantId: T, deadlineMs: 4000, log: () => { logCalls++; throw new Error("log sink down HOST-PLACEHOLDER"); } });
    const got = await kb.search("zebra");
    assert.deepEqual(got, want);
    await settle(); await settle();
    assert.equal(fake.calls.filter(isAlarmRead).length, 1);
    assert.ok(logCalls >= 2, `log was called ${logCalls} times (size + near)`);
    const fake2 = makeFake({ data: corpusOf(20), onFind: (c) => { if (isAlarmRead(c)) throw new Error("x"); return undefined; } });
    const kb2 = createDirectKbClient({ openDb: () => fake2.db, tenantId: T, deadlineMs: 4000, log: () => { throw new Error("sink"); } });
    assert.equal((await kb2.search("zebra")).status, "ok");
    await settle(); await settle();
    assert.deepEqual(w.seen, []);
  } finally { w.stop(); }
});

test("PROBE shutdown: closed after search before the alarm read starts, and while it is in flight", async () => {
  const w = watchUnhandled();
  try {
    let closed = false;
    const fake = makeFake({ data: corpusOf(20) });
    const logsA: KbDirectLogEvent[] = [];
    const kbA = createDirectKbClient({ openDb: () => (closed ? Promise.reject(new Error("knowledge-base connection failed")) : Promise.resolve(fake.db)), tenantId: T, deadlineMs: 4000, log: (e) => logsA.push(e) });
    const r = await kbA.search("zebra");
    assert.equal(r.status, "ok");
    closed = true;
    await settle(); await settle();
    assert.equal(fake.calls.filter(isAlarmRead).length, 0, "no read on a closed opener");
    assert.deepEqual(alarmLogs(logsA).map((x) => x.event), ["kb_direct_corpus_check_failed"]);
    assert.ok(!JSON.stringify(logsA).includes("knowledge-base connection"), "no message text in the log");
    let rejectIt: (e: Error) => void = () => undefined;
    const inflight = new Promise<KbDirectRow[]>((_, rej) => { rejectIt = rej; });
    const logsB: KbDirectLogEvent[] = [];
    const fb = makeFake({ data: corpusOf(20), onFind: (c) => (isAlarmRead(c) ? (inflight as unknown as KbDirectRow[]) : undefined) });
    const kbB = createDirectKbClient({ openDb: () => fb.db, tenantId: T, deadlineMs: 4000, log: (e) => logsB.push(e) });
    assert.equal((await kbB.search("zebra")).status, "ok");
    await settle();
    assert.equal(fb.calls.filter(isAlarmRead).length, 1);
    rejectIt(Object.assign(new Error("MongoClientClosedError: client closed at HOST-PLACEHOLDER"), { name: "MongoClientClosedError" }));
    await settle(); await settle();
    assert.deepEqual(alarmLogs(logsB), [{ event: "kb_direct_corpus_check_failed", code: "read_failed" }]);
    assert.ok(!JSON.stringify(logsB).includes("HOST-PLACEHOLDER"));
    assert.deepEqual(w.seen, []);
  } finally { w.stop(); }
});

test("PROBE rate: failed alarm read then 25 searches inside the hour = still one read; next after an hour; three at once = one read", async () => {
  const hour = 3600_000;
  let clock = 0;
  const { kb, calls, logs } = client(corpusOf(20), { now: () => clock, onFind: (c) => { if (isAlarmRead(c)) throw new Error("db down"); return undefined; } });
  await Promise.all([kb.search("zebra"), kb.search("zebra"), kb.search("zebra")]);
  await settle();
  assert.equal(calls.filter(isAlarmRead).length, 1);
  for (let i = 0; i < 25; i++) { clock += 60_000; await kb.search("zebra"); await settle(); }
  assert.equal(calls.filter(isAlarmRead).length, 1, "a failed read does not get a retry per search");
  clock = hour + 1000; await kb.search("zebra"); await settle();
  assert.equal(calls.filter(isAlarmRead).length, 2);
  assert.equal(alarmLogs(logs).length, 2);
});

test("PROBE timing: after await search() nothing of the alarm is visible; ok path, error path, real-timer timeout path", async () => {
  const e = client(corpusOf(20), { onFind: (c) => { if (!isAlarmRead(c) && c.collection === "turns") throw new Error("mid-search failure"); return undefined; } });
  const re = await e.kb.search("zebra");
  assert.equal(re.status, "unavailable");
  assert.equal(e.calls.filter(isAlarmRead).length, 0, "sync after await");
  await micro();
  assert.equal(e.calls.filter(isAlarmRead).length, 0, "after 60 microtasks");
  assert.deepEqual(alarmLogs(e.logs), []);
  await settle();
  assert.equal(e.calls.filter(isAlarmRead).length, 1);
  const never = new Promise<KbDirectRow[]>(() => undefined);
  const t = client(corpusOf(20), { deadlineMs: 60, onFind: (c) => (!isAlarmRead(c) && c.collection === "turns" ? (never as unknown as KbDirectRow[]) : undefined) });
  const rt = await t.kb.search("zebra");
  assert.equal(rt.status === "unavailable" ? rt.reason : "x", "timeout");
  assert.equal(t.calls.filter(isAlarmRead).length, 0);
  await micro();
  assert.equal(t.calls.filter(isAlarmRead).length, 0);
  await settle();
  assert.equal(t.calls.filter(isAlarmRead).length, 1, "the alarm follows a timed-out search");
  assert.deepEqual(alarmLogs(t.logs), [{ event: "kb_direct_corpus_size", count: 20 }]);
});

test("PROBE tenancy: a foreign row with text from the alarm read reaches no log line and no search result", async () => {
  const leak = { _id: "FOREIGN-ID-9", tenantId: OTHER, text: "FOREIGN SECRET TEXT zebra" };
  const want = await client(corpusOf(20)).kb.search("zebra");
  const { kb, logs, calls } = client(corpusOf(20), { onFind: (c) => (isAlarmRead(c) ? [leak, ...Array.from({ length: 3 }, (_, i) => ({ _id: `f${i}`, tenantId: T }))] : undefined) });
  const got = await kb.search("zebra");
  assert.deepEqual(got, want);
  await settle();
  const blob = JSON.stringify([got, logs]);
  for (const bad of ["FOREIGN-ID-9", "FOREIGN SECRET", OTHER]) assert.ok(!blob.includes(bad), bad);
  assert.deepEqual(alarmLogs(logs), [{ event: "kb_direct_corpus_check_failed", code: "row outside the tenant" }]);
  assert.ok(calls.every((c) => c.filter.tenantId === T), "every find carries the tenant, the alarm one included");
});

test("PROBE 5000 and 5001 rows through a handle that honours limit", async () => {
  for (const [n, ev] of [[5000, "kb_direct_corpus_near_ceiling"], [5001, "kb_direct_corpus_over_ceiling"]] as const) {
    const { kb, logs } = client(corpusOf(n));
    await kb.search("zebra"); await settle();
    const a = alarmLogs(logs).map((x) => x.event);
    assert.ok(a.includes(ev), JSON.stringify(a));
  }
});

// (added later in the same copy) null / undefined alarm read: handle built by hand because the fake ignores falsy replacements.
// Expected: one kb_direct_corpus_check_failed line with code "bad read result", search result unchanged, no unhandled rejection.
