import { test } from "node:test";
import assert from "node:assert/strict";
import { type GenerateRequest } from "@vc/providers";
import { runStudentTurn, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { shortlistUniversityWords } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const vy = "vidysea-dev", pl = "pathlynks-preprod";
const hex = (n: number) => String(n).padStart(24, "b");
const course = (n: number, course_name: string) => ({ course_id: hex(n), course_name });
const KASSEL = { id: hex(1), name: "University of Kassel", city: "Kassel", country: "Germany", courses: [course(11, "Master of Science in Computer Science"), course(12, "Bachelor of Science in Physics"), course(13, "Master of Science in Nanostructure Science")] };
const ROSTOCK = { id: hex(2), name: "University of Rostock", city: "Rostock", country: "Germany", courses: [course(21, "Master of Science in Computer Science"), course(22, "Master of Science in Computer Science International")] };
const MANY = { id: hex(3), name: "University of Many", city: "Manytown", country: "Germany", courses: Array.from({ length: 20 }, (_, i) => course(100 + i, i === 7 ? "Master of Science in Computer Science" : `Master of Science in Subject ${i}`)) };
const dec = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "navigate_steps", readers: [], page: null, refersTo: "none", lang: "en", move: "add_to_shortlist", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const deciding = (out: DecideOutput, log: string[] = [], delayMs = 0): Partial<StudentGraphDeps> => ({
  understand: { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(_req: GenerateRequest<T>): Promise<T> => { if (delayMs) await new Promise((r) => setTimeout(r, delayMs)); log.push("decide-done"); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined },
});
const world = (over: Partial<StudentGraphDeps>): StudentGraphDeps => ({ kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
  hasPriorFlag: NO_PRIOR_FLAG, ...over }) as StudentGraphDeps;
const student = (text: string, over: Partial<StudentGraphDeps>, tenantId = vy, probe?: { remainingMs: () => number }) =>
  runStudentTurn(world(over), { mode: "authenticated", auth: { role: "student", tenantId, studentId: "syn-owner" }, threadId: "t", turnId: "r", text, memory: { revision: "r", messages: [], facts: [] } } as never, probe);
/** The site's search: the answer depends on the words asked, as the live one does (a university name alone lists that university's programmes). */
function site(answer: (q: string) => unknown, log: string[] = []) {
  const asked: { q: string; timeoutMs: number | undefined }[] = [];
  return { asked, deps: { siteSearchTenants: [vy], siteSearch: { search: async (s: { url: string }, o?: { timeoutMs?: number }) => {
    const q = new URL(s.url).searchParams.get("q") ?? "";
    asked.push({ q, timeoutMs: o?.timeoutMs }); log.push("search:" + q);
    const a = answer(q); if (a instanceof Error) throw a; return a;
  } } } as unknown as Partial<StudentGraphDeps> };
}
const body = (...u: unknown[]) => ({ data: { total: u.length, universities: u } });
const byUniversity = (q: string) => /kassel/i.test(q) ? body(KASSEL) : /rostock/i.test(q) ? body(ROSTOCK) : /many/i.test(q) ? body(MANY) : body();
type Confirm = { component: string; fields?: { label: string; value: string }[]; button?: { action: { inputs: Record<string, string> } } };
const picks = (ui: unknown) => ((ui as { updateComponents?: { components: Confirm[] } }[] | undefined) ?? []).flatMap((m) => m.updateComponents?.components ?? []).filter((c) => c.component === "ConfirmCard");
const ids = (ui: unknown) => picks(ui).map((c) => c.button?.action.inputs["programme_id"]);

test("shortlistUniversityWords: only one university written in full after at/from, beside a programme", () => {
  assert.equal(shortlistUniversityWords("masters in computer science at University of Kassel"), "University of Kassel");
  assert.equal(shortlistUniversityWords("MSc Computer Science from the University of Toronto"), "University of Toronto");
  assert.equal(shortlistUniversityWords("computer science at Technical University of Munich"), "Technical University of Munich");
  assert.equal(shortlistUniversityWords("computer science at University of Applied Sciences Berlin"), "University of Applied Sciences Berlin");
  assert.equal(shortlistUniversityWords("computer science at Otto von Guericke University Magdeburg"), "Otto von Guericke University Magdeburg");
  for (const t of ["University of Kassel", "add it", "MSc Computer Science at TUM", "MSc CS at University of Kassel and University of Rostock",
    "MSc CS at University of Kassel, University of Rostock", "computer science in Germany", "masters at the library", "at University of Kassel",
    // more than a name was written: nothing of it goes to the site
    "masters in computer science at University of Kassel we are broke", "masters in computer science at University of Kassel i feel hopeless",
    "masters in computer science at University of Kassel my dad has cancer", "masters in computer science at Kassel University but papa ill",
    "masters in computer science at University of Kassel kyunki paise nahi hain", "masters in computer science at University of Kassel father lost job badly today"])
    assert.equal(shortlistUniversityWords(t), undefined, t);
});

test("shortlist speed: the university alone is searched at once, beside the decide call, and the card comes from that one search", async () => {
  const log: string[] = [], s = site(byUniversity, log);
  const out = await student("add masters in computer science at University of Kassel to my shortlist", { ...s.deps, ...deciding(dec({ searchText: "masters in computer science University of Kassel" }), log, 80) });
  assert.deepEqual(ids(out.response.ui), [hex(11)], out.response.message);
  assert.equal(s.asked.length, 1);
  assert.equal(s.asked[0]!.q, "University of Kassel");
  assert.equal(s.asked[0]!.timeoutMs, 10_000);
  assert.deepEqual(log, ["search:University of Kassel", "decide-done"], "the search started before the decide call ended");
  assert.match(out.response.message ?? "", /tick the box and press Shortlist\. Nothing is added before that/);
});

test("shortlist speed: the decide call is wrong or silent: the same card; the programme whose whole name was said wins over a longer one", async () => {
  for (const decided of [dec(), dec({ intent: "off_topic", move: "answer" }), dec({ searchText: "masters in computer science University of Rostock" })]) {
    const s = site(byUniversity);
    const out = await student("add masters in computer science at University of Rostock to my shortlist", { ...s.deps, ...deciding(decided) });
    assert.deepEqual(ids(out.response.ui), [hex(21)], JSON.stringify(decided));
    assert.equal(s.asked.length, 1);
  }
});

test("shortlist speed: no match, wrong university or a cut list: the full search still runs and a near miss is never offered", async () => {
  // no such programme at the university: the full search is asked and the answer is the honest one
  let s = site(byUniversity);
  let out = await student("add masters in marine biology at University of Kassel to my shortlist", { ...s.deps, ...deciding(dec()) });
  assert.equal(picks(out.response.ui).length, 0);
  assert.equal(s.asked.length, 2);
  assert.match(out.response.message ?? "", /could not find/i);
  // the site lists another university for that name: not offered from the quick search
  s = site((q) => (q === "University of Kassel" ? body(ROSTOCK) : body()));
  out = await student("add masters in computer science at University of Kassel to my shortlist", { ...s.deps, ...deciding(dec()) });
  assert.equal(picks(out.response.ui).length, 0);
  assert.equal(s.asked.length, 2);
  // a university with a full page of programmes may have more than the page shows: the full search decides
  s = site((q) => (q === "University of Many" ? body(MANY) : body(KASSEL)));
  out = await student("add masters in computer science at University of Many to my shortlist", { ...s.deps, ...deciding(dec()) });
  assert.equal(s.asked.length, 2);
  assert.equal(picks(out.response.ui).length, 0, "only the full search may offer it");
  // quick search fails: the full one still answers
  let n = 0;
  s = site((q) => { n += 1; return n === 1 ? new Error("down") : body(KASSEL); });
  out = await student("add masters in computer science at University of Kassel to my shortlist", { ...s.deps, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(11)]);
  assert.equal(s.asked.length, 2);
});

test("shortlist speed: a quick search that hangs never holds the turn: the full search answers after a short wait", async () => {
  let n = 0;
  const asked: string[] = [];
  const hanging = { siteSearchTenants: [vy], siteSearch: { search: async (s: { url: string }) => {
    n += 1; asked.push(new URL(s.url).searchParams.get("q") ?? "");
    if (n === 1) { await new Promise((r) => setTimeout(r, 6_000)); throw new Error("timed out"); }
    return body(KASSEL);
  } } } as unknown as Partial<StudentGraphDeps>;
  const t = Date.now();
  const out = await student("add masters in computer science at University of Kassel to my shortlist", { ...hanging, ...deciding(dec(), [], 30) });
  const took = Date.now() - t;
  assert.deepEqual(ids(out.response.ui), [hex(11)], out.response.message);
  assert.equal(asked.length, 2);
  assert.ok(took < 4_500, `the card came after ${took} ms`);
});

test("shortlist speed: a hard moment, a private detail or words beyond the name send no quick search", async () => {
  for (const text of ["add masters in computer science at University of Kassel to my shortlist, i want to die", "add masters in computer science at University of Kassel i feel hopeless to my shortlist",
    "add masters in computer science at University of Kassel to my shortlist, call me on 9876501234", "add masters in computer science at University of Kassel we are broke to my shortlist"]) {
    const s = site(byUniversity);
    await student(text, { ...s.deps, ...deciding(dec()) });
    assert.ok(!s.asked.some((a) => /^University of Kassel/.test(a.q)), `${text}: ${JSON.stringify(s.asked)}`);
  }
});

test("shortlist speed: account and turn checks: no quick search for another site, a guest, a PathLynks save or a turn with no time left", async () => {
  let s = site(byUniversity);
  await student("add masters in computer science at University of Kassel to my shortlist", { ...s.deps, ...deciding(dec()) }, pl);
  assert.equal(s.asked.length, 0, "PathLynks student");
  s = site(byUniversity);
  await student("add masters in computer science at University of Kassel to my shortlist on PathLynks", { ...s.deps, ...deciding(dec({ move: "save_to_pathlynks" })) });
  assert.equal(s.asked.length, 0, "PathLynks named");
  s = site(byUniversity);
  const out = await student("add masters in computer science at University of Kassel to my shortlist", { ...s.deps, ...deciding(dec()), blockPortalJourney: true });
  assert.equal(s.asked.length, 0, "unverified session");
  assert.equal(picks(out.response.ui).length, 0);
  s = site(byUniversity);
  await student("add masters in computer science at University of Kassel to my shortlist", { ...s.deps, ...deciding(dec()) }, vy, { remainingMs: () => 4_000 });
  assert.equal(s.asked.length, 0, "no time left");
  s = site(byUniversity);
  const guest = await runStudentTurn(world({ ...s.deps, ...deciding(dec()) }), { mode: "anonymous", publicPartner: vy, text: "add masters in computer science at University of Kassel to my shortlist" } as never);
  assert.equal(s.asked.length, 0, "guest");
  assert.equal(picks(guest.response.ui).length, 0);
});

test("shortlist speed: two students asking at the same time each get their own university", async () => {
  const s = site(byUniversity);
  const [a, b] = await Promise.all([
    student("add masters in computer science at University of Kassel to my shortlist", { ...s.deps, ...deciding(dec(), [], 60) }),
    student("add masters in computer science at University of Rostock to my shortlist", { ...s.deps, ...deciding(dec(), [], 10) }),
  ]);
  assert.deepEqual(ids(a.response.ui), [hex(11)]);
  assert.deepEqual(ids(b.response.ui), [hex(21)]);
});

test("shortlist speed: two programmes that fit, neither said whole, are shown as a choice from the quick search", async () => {
  const lund = { id: hex(4), name: "University of Lund", city: "Lund", country: "Sweden", courses: [course(41, "Master of Science in Computer Science and Engineering"), course(42, "Master of Science in Computer Science Data Track")] };
  const s = site(() => body(lund));
  const out = await student("add masters in computer science at University of Lund to my shortlist", { ...s.deps, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(41), hex(42)]);
  assert.equal(s.asked.length, 1);
});

// ---- B: "Show my shortlist" with a cut list says plainly how many there are and where the rest is ----
const listOf = (value: string, text: string, tenantId = vy) =>
  runStudentTurn(world({}), { mode: "authenticated", auth: { role: "student", tenantId, studentId: "syn-owner" }, threadId: "t", turnId: "r", text, memory: { revision: "r", messages: [], facts: [{ source: "vidysea", key: "shortlist", value }] } } as never);
const nineteen = Array.from({ length: 19 }, (_, i) => `MSc Computer Science (at: Uni ${i})`);
test("shortlist list: ten rows stay and the line below says how many there are and where the rest is, in three languages", async () => {
  const signed = nineteen.slice(0, 10).join("; ") + "; +9 more";
  for (const [text, want] of [["Show my shortlist", "Showing 10 of 19. The full list is on your Shortlisted page."],
    ["meri shortlist dikhao", "19 mein se 10 dikh rahe hain. Poori list aapke Shortlisted page par hai."],
    ["मेरी शॉर्टलिस्ट दिखाओ", "19 में से 10 दिख रहे हैं। पूरी सूची आपके Shortlisted पेज पर है।"]] as const) {
    const out = await listOf(signed, text);
    const message = out.response.message ?? "";
    assert.ok(message.includes(want), `${text}: ${message}`);
    assert.doesNotMatch(message, /\.\.\.and|\.\.\.aur|\.\.\.और/u, text);
    assert.equal(out.recordRows?.rows.length, 10, text);
  }
  // the whole list in one signed value: the cut is the engine's own, the count is still the real one
  const all = await listOf(nineteen.join("; "), "Show my shortlist");
  assert.match(all.response.message ?? "", /Showing 10 of 19\. The full list is on your Shortlisted page\./);
  // the site cut its own list: the count is a floor, in words that stay true
  const cut = await listOf(nineteen.slice(0, 10).join("; ") + "; +4 more; more not shown", "Show my shortlist");
  assert.match(cut.response.message ?? "", /Showing 10 of at least 14\. The full list is on your Shortlisted page\./);
  const only = await listOf(nineteen.slice(0, 10).join("; ") + "; more not shown", "Show my shortlist");
  assert.match(only.response.message ?? "", /Showing 10, and there are more\. The full list is on your Shortlisted page\./);
  // a list that fits has no such line
  const small = await listOf(nineteen.slice(0, 3).join("; "), "Show my shortlist");
  assert.doesNotMatch(small.response.message ?? "", /Showing|\.\.\.and/);
});

// 30 Dec (wave 17, walk row S-26): the site lists "University of Göttingen" as "Georg August University of Göttingen", so the quick search was never sure and the card came 6 seconds later.
const GOTTINGEN = { id: hex(4), name: "Georg August University of Göttingen", city: "Göttingen", country: "Germany", courses: [course(41, "Master of Science in Computer Science"), course(42, "Master of Science in Physics")] };
const OTHER_GOTTINGEN = { id: hex(5), name: "Private University of Göttingen", city: "Göttingen", country: "Germany", courses: [course(51, "Master of Science in Computer Science")] };
test("shortlist speed: the official longer name of the one university found stands: one search, and the card shows that name", async () => {
  const text = "Add a masters in computer science at University of Göttingen to my shortlist";
  let s = site((q) => (/göttingen/iu.test(q) ? body(GOTTINGEN) : body()));
  let out = await student(text, { ...s.deps, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(41)]);
  assert.equal(s.asked.length, 1);
  assert.match(JSON.stringify(picks(out.response.ui)), /Georg August University of Göttingen/u);
  // two universities hold the typed words: the quick search is not sure, the full one decides
  s = site((q) => (/göttingen/iu.test(q) ? body(GOTTINGEN, OTHER_GOTTINGEN) : body()));
  out = await student(text, { ...s.deps, ...deciding(dec()) });
  assert.equal(s.asked.length, 2);
});
test("shortlist speed: another university whose name only holds the typed words never passes as the one meant: the full search decides", async () => {
  const row = (name: string) => ({ id: hex(6), name, city: "Town", country: "Germany", courses: [course(61, "Master of Science in Computer Science")] });
  for (const [typed, listed] of [["Delhi University", "Delhi University of Technology"], ["University of Texas", "University of Texas at Arlington"], ["Northeastern University", "Northeastern University London"],
    ["University of Berlin", "Technical University of Berlin"], ["University of Berlin", "Free University of Berlin"], ["University of Kassel", "University of Kassel School of Education"]] as const) {
    const s = site(() => body(row(listed)));
    await student(`Add a masters in computer science at ${typed} to my shortlist`, { ...s.deps, ...deciding(dec()) });
    assert.equal(s.asked.length, 2, `${typed} / ${listed}`);
  }
});

// 30 Dec (w20 search): the site's first search for a university can take 8 s or more; the full search is asked once more when only the wait ran out.
const waitedOut = (): Error => Object.assign(new Error("aborted"), { name: "AbortError" });
const KASSEL_ASK = "add masters in computer science at University of Kassel to my shortlist";

test("shortlist retry: the first searches time out, the second ones answer: the confirm card comes; the name alone and the full ask are each asked once more", async () => {
  let n = 0;
  const s = site(() => { n += 1; return n <= 2 ? waitedOut() : body(KASSEL); });
  const out = await student(KASSEL_ASK, { ...s.deps, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(11)], out.response.message);
  assert.equal(s.asked.length, 4, "quick + full, then each once more");
  assert.deepEqual(s.asked.slice(2).map((x) => x.q).sort(), s.asked.slice(0, 2).map((x) => x.q).sort());
  assert.ok(s.asked[2]!.timeoutMs! <= 10_000);
});

test("shortlist retry: every search times out: the chat says the search did not answer, after one more round only", async () => {
  const s = site(() => waitedOut());
  const out = await student(KASSEL_ASK, { ...s.deps, ...deciding(dec()) });
  assert.equal(s.asked.length, 4);
  assert.equal(picks(out.response.ui).length, 0);
  assert.match(out.response.message, /did not answer just now/);
});

test("shortlist retry: a refusal or an unreadable body is not asked again", async () => {
  for (const e of [new Error("site search status 503"), new SyntaxError("Unexpected token"), new TypeError("fetch failed")]) {
    const s = site(() => e);
    const out = await student(KASSEL_ASK, { ...s.deps, ...deciding(dec()) });
    assert.equal(s.asked.length, 2, e.message);
    assert.match(out.response.message, /did not answer just now/);
  }
});

test("shortlist retry: with too little turn time left after the first wait there is no extra call", async () => {
  const s = site(() => waitedOut());
  const out = await student(KASSEL_ASK, { ...s.deps, ...deciding(dec()) }, vy, { remainingMs: () => (s.asked.length >= 2 ? 6_900 : 20_000) });
  assert.equal(s.asked.length, 2);
  assert.match(out.response.message, /did not answer just now/);
});

test("shortlist retry: the extra call gets the turn time that is left less 3 s for the reply, never more than the shortlist limit", async () => {
  const s = site((q) => (s.asked.length >= 3 ? body(KASSEL) : waitedOut()));
  await student(KASSEL_ASK, { ...s.deps, ...deciding(dec()) }, vy, { remainingMs: () => (s.asked.length >= 2 ? 7_000 : 20_000) });
  assert.equal(s.asked.length, 4);
  assert.deepEqual(s.asked.slice(2).map((x) => x.timeoutMs), [4_000, 4_000]);
  const l = site(() => (l.asked.length >= 3 ? body(KASSEL) : waitedOut()));
  await student(KASSEL_ASK, { ...l.deps, ...deciding(dec()) }, vy, { remainingMs: () => 60_000 });
  assert.equal(l.asked[2]!.timeoutMs, 10_000);
});

test("shortlist retry: a TimeoutError counts as a wait that ran out too", async () => {
  const s = site(() => (s.asked.length >= 3 ? body(KASSEL) : Object.assign(new Error("timed out"), { name: "TimeoutError" })));
  const out = await student(KASSEL_ASK, { ...s.deps, ...deciding(dec()) });
  assert.equal(s.asked.length, 4);
  assert.deepEqual(ids(out.response.ui), [hex(11)], out.response.message);
});

test("shortlist retry: a second answer that holds only another university gives no card for it", async () => {
  const other = { id: hex(77), name: "University of Hildesheim", city: "Hildesheim", country: "Germany", courses: [course(78, "Master of Science in Computer Science")] };
  const s = site(() => (s.asked.length >= 3 ? body(other) : waitedOut()));
  const out = await student(KASSEL_ASK, { ...s.deps, ...deciding(dec()) });
  assert.equal(picks(out.response.ui).length, 0, out.response.message);
  assert.doesNotMatch(out.response.message, /Hildesheim/u);
});

test("shortlist retry: a quick search that came in late is used before another call is made", async () => {
  let n = 0;
  const late = { siteSearchTenants: [vy], siteSearch: { search: async () => {
    n += 1;
    if (n === 1) { await new Promise((r) => setTimeout(r, 1_300)); return body(KASSEL); }
    await new Promise((r) => setTimeout(r, 400)); throw waitedOut();
  } } } as unknown as Partial<StudentGraphDeps>;
  const out = await student(KASSEL_ASK, { ...late, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(11)], out.response.message);
  assert.equal(n, 2, "no third call");
});

// 30 Dec (w21, live): "masters in computer science at Osnabrück University" gave no row, "Osnabrück University" alone gave the programme.
const OSNA = { id: hex(5), name: "Osnabrück University", city: "Osnabrück", country: "Germany", courses: [course(51, "Master of Science in Computer Science"), course(52, "Bachelor of Science in Physics")] };
const OSNA_ASK = "add masters in computer science at Osnabrück University to my shortlist";
const nameOnly = (q: string): boolean => !/computer/iu.test(q);

test("shortlist by name: the full ask finds nothing and the name alone comes in late: its programme is offered, no third call", async () => {
  const asked: string[] = [];
  const late = { siteSearchTenants: [vy], siteSearch: { search: async (s: { url: string }) => {
    const q = new URL(s.url).searchParams.get("q") ?? ""; asked.push(q);
    if (nameOnly(q)) { await new Promise((r) => setTimeout(r, 1_600)); return body(OSNA); }
    return body();
  } } } as unknown as Partial<StudentGraphDeps>;
  const out = await student(OSNA_ASK, { ...late, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(51)], out.response.message);
  assert.equal(asked.length, 2, asked.join(" | "));
});

test("shortlist by name: the full ask finds nothing and the name alone had timed out: the name is asked once more", async () => {
  let names = 0;
  const s = site((q) => (nameOnly(q) ? ((names += 1) === 1 ? waitedOut() : body(OSNA)) : body()));
  const out = await student(OSNA_ASK, { ...s.deps, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(51)], out.response.message);
  assert.equal(s.asked.length, 3);
  assert.equal(s.asked[2]!.q, "Osnabrück University");
});

test("shortlist by name: both first searches time out, then the full ask is empty and the name alone holds the programme: it is offered", async () => {
  const s = site((q) => (s.asked.length <= 2 ? waitedOut() : nameOnly(q) ? body(OSNA) : body()));
  const out = await student(OSNA_ASK, { ...s.deps, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(51)], out.response.message);
});

test("shortlist by name: the name alone answered in time without that programme: nothing more is asked and nothing near is offered", async () => {
  const only = { ...OSNA, courses: [course(52, "Bachelor of Science in Physics")] };
  const s = site((q) => (nameOnly(q) ? body(only) : body()));
  const out = await student(OSNA_ASK, { ...s.deps, ...deciding(dec()) });
  assert.equal(s.asked.length, 2);
  assert.equal(picks(out.response.ui).length, 0);
  assert.match(out.response.message, /could not find/u);
});

test("shortlist by name: another university, a cut list or no time left never turns into a card", async () => {
  const other = { ...OSNA, id: hex(6), name: "Osnabrück University of Applied Sciences" };
  for (const u of [other, { ...MANY, name: "Osnabrück University" }]) {
    let names = 0;
    const s = site((q) => (nameOnly(q) ? ((names += 1) === 1 ? waitedOut() : body(u)) : body()));
    const out = await student(OSNA_ASK, { ...s.deps, ...deciding(dec()) });
    assert.equal(picks(out.response.ui).length, 0, u.name + ": " + out.response.message);
  }
  const s = site((q) => (nameOnly(q) ? waitedOut() : body()));
  const out = await student(OSNA_ASK, { ...s.deps, ...deciding(dec()) }, vy, { remainingMs: () => (s.asked.length >= 2 ? 6_900 : 20_000) });
  assert.equal(s.asked.length, 2);
  assert.match(out.response.message, /did not answer just now/u, "one of the two searches never answered, so the chat does not claim that nothing is there");
});

test("shortlist by name: a refused name search (5xx, bad body) is not asked again and never read as 'not there'; a name search that times out twice neither", async () => {
  const refusals: unknown[] = [Object.assign(new Error("HTTP 503"), { name: "SiteSearchError" }), { nonsense: true }];
  for (const answer of refusals) {
    const s = site((q) => (nameOnly(q) ? answer : body()) as never);
    const out = await student(OSNA_ASK, { ...s.deps, ...deciding(dec()) });
    assert.equal(s.asked.length, 2, "no second try after a refusal: " + s.asked.map((x) => x.q).join(" | "));
    assert.equal(picks(out.response.ui).length, 0);
  }
  const t = site((q) => (nameOnly(q) ? waitedOut() : body()));
  const out = await student(OSNA_ASK, { ...t.deps, ...deciding(dec()) });
  assert.equal(t.asked.length, 3);
  assert.match(out.response.message, /did not answer just now/u);
});

test("shortlist by name: when the full ask times out and the name search was refused, only the full ask is tried again", async () => {
  const s = site((q) => (nameOnly(q) ? new Error("HTTP 500") : s.asked.length <= 2 ? waitedOut() : body(OSNA)));
  const out = await student(OSNA_ASK, { ...s.deps, ...deciding(dec()) });
  assert.equal(s.asked.length, 3, s.asked.map((x) => x.q).join(" | "));
  assert.deepEqual(ids(out.response.ui), [hex(51)], out.response.message);
});
