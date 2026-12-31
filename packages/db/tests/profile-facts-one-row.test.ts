import assert from "node:assert/strict";
import { test } from "node:test";
import { decideProfileFact, listProfileFacts, proposeProfileFact, readStudentMemoryRevision, tenantScopedDb } from "../src/index.js";
import { createFakeDb } from "./fakes.js";

// 29 Dec: S-29 showed "robotics club" and "school robotics club", and "coding club" twice. One meaning is one visible row.
const studentId = "synthetic-student";
let clock = Date.parse("2024-06-01T00:00:00Z");
const tick = () => new Date((clock += 1000));
const site = () => tenantScopedDb(createFakeDb().db, "pathlynks-preprod");
type Site = ReturnType<typeof site>;

async function save(db: Site, key: string, value: string, extra: { additional?: boolean; replaces?: string } = {}) {
  const fact = await proposeProfileFact(db, { studentId, key, value, ...extra }, { now: tick() });
  assert.ok(fact, `proposed ${value}`);
  const ref = fact.pendingChange!;
  return decideProfileFact(db, { studentId, factId: fact.factId, action: "confirm", candidateId: ref.candidateId, expectedVersion: ref.version, value: ref.value }, { now: tick() });
}
const shown = async (db: Site) => (await listProfileFacts(db, { studentId })).map(r => r.value).sort();

test("two waiting wordings of one activity end as one saved row", async () => {
  const db = site();
  const a = await proposeProfileFact(db, { studentId, key: "extracurricular", value: "school robotics club", additional: true }, { now: tick() });
  const b = await proposeProfileFact(db, { studentId, key: "extracurricular", value: "robotics club", additional: true }, { now: tick() });
  assert.ok(a && b);
  for (const f of [a, b]) {
    const ref = f.pendingChange!;
    await decideProfileFact(db, { studentId, factId: f.factId, action: "confirm", candidateId: ref.candidateId, expectedVersion: ref.version, value: ref.value }, { now: tick() }).catch(() => undefined);
  }
  assert.equal((await shown(db)).length, 1);
});

test("a second wording under a sister key of the same list is one row", async () => {
  const db = site();
  await save(db, "extracurricular", "robotics club");
  await save(db, "extracurricular_activity", "the Robotics Club");
  assert.equal((await shown(db)).length, 1);
});

test("a correction that lands on a saved value ends with one row, and a different activity stays", async () => {
  const db = site();
  await save(db, "extracurricular", "robotics club");
  await save(db, "extracurricular", "coding club", { additional: true });
  await save(db, "extracurricular", "debate society", { additional: true });
  await save(db, "extracurricular", "coding club", { additional: true, replaces: "robotics club" });
  assert.deepEqual(await shown(db), ["coding club", "debate society"]);
});

test("the same correction between rows that were never flagged additional is one row", async () => {
  const db = site();
  await save(db, "extracurricular", "robotics club");
  await save(db, "extracurricular_activity", "coding club");
  await save(db, "extracurricular", "coding club", { replaces: "robotics club" });
  assert.deepEqual(await shown(db), ["coding club"]);
});

test("two really different activities stay two rows", async () => {
  const db = site();
  await save(db, "extracurricular", "robotics club");
  await save(db, "extracurricular", "coding club", { additional: true });
  assert.equal((await shown(db)).length, 2);
});

// 29 Dec (S-28): six waiting points for one meaning. One meaning waits once, whatever the field is called.
const waiting = async (db: Site) => (await listProfileFacts(db, { studentId })).filter(r => r.status === "proposed" || r.pendingChange !== undefined);

test("the same value under sister field names waits once", async () => {
  const db = site();
  for (const key of ["interest", "interest_area", "subject_interest", "Interests"]) await proposeProfileFact(db, { studentId, key, value: "Computers" }, { now: tick() });
  for (const key of ["stream", "study_plan"]) await proposeProfileFact(db, { studentId, key, value: "science" }, { now: tick() });
  assert.equal((await waiting(db)).length, 2, JSON.stringify((await waiting(db)).map(r => [r.key, r.value])));
});

test("a saved detail is not offered again under a sister name, a different value still is", async () => {
  const db = site();
  await save(db, "stream", "science");
  const again = await proposeProfileFact(db, { studentId, key: "study_plan", value: "Science" }, { now: tick() });
  assert.ok(again);
  assert.equal((await waiting(db)).length, 0, "nothing is offered");
  await proposeProfileFact(db, { studentId, key: "study_plan", value: "commerce" }, { now: tick() });
  const w = await waiting(db);
  assert.equal(w.length, 1);
  assert.equal(w[0]!.pendingChange?.value, "commerce");
});

test("two different interests under sister names stay two", async () => {
  const db = site();
  await proposeProfileFact(db, { studentId, key: "interest", value: "computers" }, { now: tick() });
  await proposeProfileFact(db, { studentId, key: "interest_area", value: "music" }, { now: tick() });
  assert.equal((await waiting(db)).length, 2);
});

test("old waiting points under sister names are shown once, nothing is deleted", async () => {
  const fake = createFakeDb().db, db = tenantScopedDb(fake, "pathlynks-preprod");
  // rows as an older build wrote them: one waiting row per sister name
  for (const [key, value] of [["stream", "science"], ["study_plan", "science"], ["interest", "computers"], ["interest_area", "computers"], ["interest_area", "music"]] as const) {
    await db.collection("profile_facts").insertOne({ _id: `${key}-${value}`, factId: `${key}-${value}`, studentId, key, value, status: "proposed", source: "chat", proposedAt: new Date(clock += 1000).toISOString(),
      pendingChange: { candidateId: `c-${key}-${value}`, version: "v1", value, proposedAt: new Date(clock).toISOString() } } as never);
  }
  const rows = await listProfileFacts(db, { studentId });
  assert.deepEqual(rows.map(r => r.value).sort(), ["computers", "music", "science"]);
  assert.equal(await db.collection("profile_facts").countDocuments({ studentId } as never), 5, "every stored row stays");
});

// 29 Dec (review fix A to C): a detail forgotten, rejected or corrected must not come back from a hidden twin.
async function seed(db: Site, key: string, value: string, status: "confirmed" | "proposed", extra: Record<string, unknown> = {}) {
  const id = `${key}-${value}-${status}`;
  await db.collection("profile_facts").insertOne({ _id: id, factId: id, studentId, key, value, status, source: "chat", proposedAt: new Date(clock += 1000).toISOString(),
    ...(status === "confirmed" ? { decidedAt: new Date(clock).toISOString() } : { pendingChange: { candidateId: `c-${id}`, version: "v1", value, proposedAt: new Date(clock).toISOString() } }), ...extra } as never);
  return id;
}
const stored = async (db: Site) => (await db.collection("profile_facts").find({ studentId } as never).toArray()).map(r => `${r.key}=${r.value}`).sort();

test("A: forgetting the shown row also removes its hidden twins, other values stay", async () => {
  const db = site();
  const shownId = await seed(db, "interest", "computers", "confirmed");
  await seed(db, "interest_area", "Computers!", "confirmed");
  await seed(db, "subject_interest", "computers", "proposed");
  await seed(db, "interest", "music", "confirmed", { additional: true });
  await decideProfileFact(db, { studentId, factId: shownId, action: "erase" }, { now: tick() });
  assert.deepEqual(await stored(db), ["interest=music"]);
  assert.deepEqual(await shown(db), ["music"]);
});

test("A: forgetting a stream also removes the same stream under a sister name, a different value stays", async () => {
  const db = site();
  const id = await seed(db, "stream", "science", "confirmed");
  await seed(db, "study_plan", "science", "proposed");
  await seed(db, "preferred_stream", "commerce", "proposed");
  await decideProfileFact(db, { studentId, factId: id, action: "erase" }, { now: tick() });
  assert.deepEqual(await stored(db), ["preferred_stream=commerce"]);
});

test("A: a rejected offer removes its waiting twins but never a saved row", async () => {
  const db = site();
  await seed(db, "interest", "computers", "confirmed");
  const w = await seed(db, "subject_interest", "robotics", "proposed");
  await seed(db, "interest_area", "Robotics", "proposed");
  const row = (await listProfileFacts(db, { studentId })).find(r => r.value.toLowerCase() === "robotics")!;
  await decideProfileFact(db, { studentId, factId: row.factId, action: "reject", candidateId: row.pendingChange!.candidateId, expectedVersion: row.pendingChange!.version, value: row.value }, { now: tick() });
  assert.deepEqual(await stored(db), ["interest=computers"]);
  assert.ok(w);
});

test("A: a correction leaves one row with the new value and no twin of the old one", async () => {
  const db = site();
  const id = await seed(db, "stream", "science", "confirmed");
  await seed(db, "study_plan", "Science", "confirmed");
  await seed(db, "academic_stream", "arts", "confirmed");
  await decideProfileFact(db, { studentId, factId: id, action: "correct", value: "commerce" }, { now: tick() });
  assert.deepEqual(await stored(db), ["academic_stream=arts", "stream=commerce"]);
  assert.deepEqual(await shown(db), ["arts", "commerce"].filter(v => v !== "arts" || true).sort());
});

test("A: forgetting a saved row clears a twin's offer of the same value without touching its saved value", async () => {
  const db = site();
  const id = await seed(db, "stream", "science", "confirmed");
  const other = await seed(db, "study_plan", "arts", "confirmed", { pendingChange: { candidateId: "x", version: "v", value: "science", proposedAt: new Date().toISOString() } });
  await decideProfileFact(db, { studentId, factId: id, action: "erase" }, { now: tick() });
  const row = await db.collection("profile_facts").findOne({ _id: other, studentId } as never) as { value: string; pendingChange?: unknown };
  assert.equal(row.value, "arts");
  assert.equal(row.pendingChange, undefined);
});

test("B: a sister key with another value changes the saved row, it does not make a second one", async () => {
  const db = site();
  await save(db, "stream", "science");
  const w = await proposeProfileFact(db, { studentId, key: "study_plan", value: "commerce" }, { now: tick() });
  assert.ok(w);
  assert.equal(w.key, "stream");
  assert.equal(w.value, "science");
  assert.equal(w.pendingChange?.value, "commerce");
  assert.equal((await stored(db)).length, 1);
  const back = await save(db, "stream", "arts");
  assert.ok(back);
});

test("review 2: a liked subject is no change of the saved major, another major is", async () => {
  const db = site();
  await save(db, "intended_major", "computer science");
  for (const key of ["preferred_subject", "subject_to_study", "course_of_study"]) {
    const f = await proposeProfileFact(db, { studentId, key, value: "maths" }, { now: tick() });
    const major = (await listProfileFacts(db, { studentId })).find(r => r.key === "intended_major")!;
    assert.equal(major.value, "computer science", key);
    assert.equal(major.pendingChange, undefined, key);
    if (f) await decideProfileFact(db, { studentId, factId: f.factId, action: "erase" }, { now: tick() });
  }
  await proposeProfileFact(db, { studentId, key: "field_of_study", value: "biotechnology" }, { now: tick() });
  const rows = await listProfileFacts(db, { studentId });
  assert.deepEqual(rows.map(r => [r.value, r.pendingChange?.value]), [["computer science", "biotechnology"]]);
});

test("C: a waiting twin never hides the saved row", async () => {
  const db = site();
  await seed(db, "interest", "computers", "confirmed");
  await seed(db, "interest_area", "Computers!", "proposed", { proposedAt: new Date(clock += 5000).toISOString() });
  const rows = await listProfileFacts(db, { studentId });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.status, "confirmed");
  assert.equal(rows[0]!.key, "interest");
});

// 31 Dec (S-29, live): "coding club" is saved, "robotics club" only waits, and the student says "it is the coding club, not the robotics club": nothing is offered again and the wrong one stops waiting.
const waits = async (db: Site) => (await listProfileFacts(db, { studentId })).flatMap(r => (r.pendingChange ? [r.pendingChange.value] : [])).sort();
test("31 Dec: a correction to a saved value drops the wrong one that only waits, and nothing else", async () => {
  const db = site();
  await save(db, "extracurricular", "coding club");
  await save(db, "extracurricular", "debate society", { additional: true });
  await proposeProfileFact(db, { studentId, key: "extracurricular", value: "school robotics club", additional: true }, { now: tick() });
  await proposeProfileFact(db, { studentId, key: "interest", value: "chess" }, { now: tick() });
  const before = await readStudentMemoryRevision(db, studentId);
  const row = await proposeProfileFact(db, { studentId, key: "extracurricular", value: "coding club", replaces: "school robotics club" }, { now: tick() });
  assert.equal(row?.status, "confirmed"); assert.equal(row?.value, "coding club"); assert.equal(row?.pendingChange, undefined);
  assert.deepEqual(await waits(db), ["chess"]);
  assert.deepEqual(await shown(db), ["chess", "coding club", "debate society"]);
  assert.equal(await readStudentMemoryRevision(db, studentId), before, "a turn that is still being written stays valid");
});
test("31 Dec: the wrong value waiting as a change of another saved row loses only that offer", async () => {
  const db = site();
  await save(db, "extracurricular", "coding club");
  await save(db, "extracurricular", "debate society", { additional: true });
  await proposeProfileFact(db, { studentId, key: "extracurricular", value: "robotics club", replaces: "debate society" }, { now: tick() });
  assert.deepEqual(await waits(db), ["robotics club"]);
  const row = await proposeProfileFact(db, { studentId, key: "extracurricular", value: "coding club", replaces: "robotics club" }, { now: tick() });
  assert.equal(row?.value, "coding club"); assert.equal(row?.pendingChange, undefined);
  assert.deepEqual(await waits(db), []);
  assert.deepEqual(await shown(db), ["coding club", "debate society"]);
});
test("31 Dec: both saved is still a change to confirm, and a wrong value that waits alone still becomes the right one", async () => {
  const both = site();
  await save(both, "extracurricular", "coding club");
  await save(both, "extracurricular", "robotics club", { additional: true });
  const change = await proposeProfileFact(both, { studentId, key: "extracurricular", value: "coding club", replaces: "robotics club" }, { now: tick() });
  assert.equal(change?.value, "robotics club"); assert.equal(change?.pendingChange?.value, "coding club");
  const alone = site();
  await proposeProfileFact(alone, { studentId, key: "extracurricular", value: "robotics club" }, { now: tick() });
  const next = await proposeProfileFact(alone, { studentId, key: "extracurricular", value: "coding club", replaces: "robotics club" }, { now: tick() });
  assert.equal(next?.status, "proposed"); assert.equal(next?.value, "coding club");
});

// 31 Dec (w28): the saved row changes between the two reads of one proposal; the correction then proposes nothing and leaves the memory revision alone.
test("w28: a correction whose saved row changed between two reads proposes nothing and keeps the memory revision", async () => {
  const base = createFakeDb().db, fake = tenantScopedDb(base, "pathlynks-preprod");
  await save(fake, "extracurricular", "coding club");
  const before = await readStudentMemoryRevision(fake, studentId);
  // The second read of the saved row (findOne) sees another value than the first (find): the race.
  const racy = tenantScopedDb(new Proxy(base, { get: (t, k, r) => k !== "collection" ? Reflect.get(t, k, r) : (name: string) => {
    const c = (t as unknown as { collection: (n: string) => Record<string, unknown> }).collection(name);
    return new Proxy(c, { get: (ct, ck, cr) => ck !== "findOne" ? Reflect.get(ct, ck, cr) : async (...a: unknown[]) => {
      const doc = await (ct.findOne as (...x: unknown[]) => Promise<{ value?: string } | null>).apply(ct, a);
      return doc !== null && doc?.value === "coding club" ? { ...doc, value: "debate society" } : doc;
    } });
  } }) as typeof base, "pathlynks-preprod");
  const row = await proposeProfileFact(racy, { studentId, key: "extracurricular", value: "coding club", replaces: "school robotics club" }, { now: tick() });
  assert.equal(row?.pendingChange, undefined, "the saved value is not proposed again");
  assert.deepEqual(await waits(fake), []);
  assert.deepEqual(await shown(fake), ["coding club"]);
  assert.equal(await readStudentMemoryRevision(fake, studentId), before, "nothing saved changed");
});
// 31 Dec (review): the saved row the correction points at is never touched, however old it is and whatever else waits on it.
test("31 Dec: an old saved value is not offered again by such a correction, and another change waiting on it stays", async () => {
  const db = site();
  const past = (s: number) => new Date(Date.UTC(2020, 0, 1, 0, 0, s));
  const old = (await proposeProfileFact(db, { studentId, key: "interest", value: "coding club" }, { now: past(0) }))!;
  await decideProfileFact(db, { studentId, factId: old.factId, action: "confirm", candidateId: old.pendingChange!.candidateId, expectedVersion: old.pendingChange!.version, value: "coding club" }, { now: past(1) });
  await proposeProfileFact(db, { studentId, key: "interest", value: "robotics club", additional: true }, { now: tick() });
  const row = await proposeProfileFact(db, { studentId, key: "interest", value: "coding club", replaces: "robotics club" }, { now: tick() });
  assert.equal(row?.value, "coding club"); assert.equal(row?.pendingChange, undefined);
  assert.deepEqual(await waits(db), []);
  await proposeProfileFact(db, { studentId, key: "interest", value: "chess club", replaces: "coding club" }, { now: tick() });
  await proposeProfileFact(db, { studentId, key: "interest", value: "robotics club", additional: true }, { now: tick() });
  await proposeProfileFact(db, { studentId, key: "interest", value: "coding club", replaces: "robotics club" }, { now: tick() });
  assert.deepEqual(await waits(db), ["chess club"]);
});
test("31 Dec: a value saved as a skill does not stand in for an interest, and a waiting skill is not dropped for one", async () => {
  const db = site();
  await save(db, "skill", "chess");
  const row = await proposeProfileFact(db, { studentId, key: "interest", value: "chess", replaces: "cricket" }, { now: tick() });
  assert.equal(row?.status, "proposed"); assert.equal(row?.value, "chess");
  const two = site();
  await save(two, "interest", "chess");
  await proposeProfileFact(two, { studentId, key: "skill", value: "cricket" }, { now: tick() });
  await proposeProfileFact(two, { studentId, key: "interest", value: "chess", replaces: "cricket" }, { now: tick() });
  assert.deepEqual((await listProfileFacts(two, { studentId })).filter(r => r.status === "proposed").map(r => r.value), ["cricket"]);
});
