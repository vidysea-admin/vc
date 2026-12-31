import { test } from "node:test";
import assert from "node:assert/strict";
import { type GenerateRequest } from "@vc/providers";
import { runStudentTurn, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { courseLookupWords, createSiteSearchClient, lookupPicks, pickLookupUniversity } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const vy = "vidysea-dev";
const hex = (n: number) => String(n).padStart(24, "c");
const dec = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "navigate_steps", readers: [], page: null, refersTo: "none", lang: "en", move: "add_to_shortlist", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const deciding = (out: DecideOutput): Partial<StudentGraphDeps> => ({
  understand: { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(_req: GenerateRequest<T>): Promise<T> => out as T }, env: { VC_UNDERSTAND_MODE: "on" } } } as unknown as Partial<StudentGraphDeps>);
const world = (over: Partial<StudentGraphDeps>): StudentGraphDeps => ({ kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
  hasPriorFlag: NO_PRIOR_FLAG, ...over }) as StudentGraphDeps;
// The widget sends a page object with every turn; on an ordinary page it is unreadable.
const student = (text: string, over: Partial<StudentGraphDeps>) =>
  runStudentTurn(world(over), { mode: "authenticated", auth: { role: "student", tenantId: vy, studentId: "syn-owner" }, threadId: "t", turnId: "r", text, page: { v: 1, at: "other", state: "unreadable" }, memory: { revision: "r", messages: [], facts: [] } } as never);

type Uni = { id: string; university_name: string };
interface Site { unis: (q: string) => Uni[] | Error; lite: (id: string, q: string) => { id: string; programme_name: string; program_type: string }[] | Error; big?: () => unknown; bigDelayMs?: number; autoDelayMs?: number }
/** The site's three public addresses behind one fake fetch. */
function routed(s: Site) {
  const calls: string[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    calls.push(`${init?.method ?? "GET"} ${u.pathname}${u.search} ${typeof init?.body === "string" ? init.body : ""}`);
    const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (u.pathname.endsWith("/university/compare/autocomplete")) { await new Promise((r) => setTimeout(r, s.autoDelayMs ?? 0)); const r = s.unis(u.searchParams.get("query") ?? ""); return r instanceof Error ? reply({}, 500) : reply({ universities: r.map((x) => ({ ...x, logo_url: null })) }); }
    if (u.pathname.endsWith("/university/programmes-lite")) { const r = s.lite(u.searchParams.get("id") ?? "", u.searchParams.get("query") ?? ""); return r instanceof Error ? reply({}, 500) : reply({ programmes: r }); }
    if (u.pathname.endsWith("/college_results_v2")) { await new Promise((r) => setTimeout(r, s.bigDelayMs ?? 0)); return reply(s.big ? s.big() : { data: { total: 0, universities: [] } }); }
    return reply({}, 404);
  }) as unknown as typeof fetch;
  return { calls, deps: { siteSearchTenants: [vy], siteSearch: createSiteSearchClient({ fetch: f }) } as unknown as Partial<StudentGraphDeps> };
}
type Confirm = { component: string; fields?: { label: string; value: string }[]; button?: { action: { inputs: Record<string, string> } } };
const cards = (ui: unknown) => ((ui as { updateComponents?: { components: Confirm[] } }[] | undefined) ?? []).flatMap((m) => m.updateComponents?.components ?? []).filter((c) => c.component === "ConfirmCard");
const ids = (ui: unknown) => cards(ui).map((c) => c.button?.action.inputs["programme_id"]);
const FAU = { id: hex(1), university_name: "Friedrich-Alexander University Erlangen-Nuremberg" };
const msc = (n: number, name = "Master of Science in Computer Science", type = "Masters") => ({ id: hex(n), programme_name: name, program_type: type });
const ASK = "Add Master of Science in Computer Science at Friedrich-Alexander University Erlangen-Nuremberg to my shortlist";

test("w24 lookup hit: the card comes from the two small requests while the big search is still slow", async () => {
  const r = routed({ unis: () => [FAU], lite: () => [msc(11), msc(12, "Bachelor of Science in Computer Science", "Bachelors")], bigDelayMs: 4_000 });
  const t = Date.now();
  const out = await student(ASK, { ...r.deps, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(11)], out.response.message);
  assert.ok(Date.now() - t < 3_000, `took ${Date.now() - t} ms`);
  assert.ok(r.calls.some((c) => c.includes("/programmes-lite?id=" + hex(1))), r.calls.join("\n"));
  assert.match(cards(out.response.ui)[0]!.fields!.map((f) => f.value).join("|"), /Friedrich-Alexander University Erlangen-Nuremberg/);
});

test("w24 lookup hit in Hinglish, with the university written without its umlaut and four identical rows", async () => {
  const OSN = { id: hex(2), university_name: "University of Osnabrück" };
  const r = routed({ unis: (q) => (/osnabr/i.test(q) ? [OSN, { id: hex(3), university_name: "Osnabrück University of Applied Sciences" }] : []), lite: (id) => (id === hex(2) ? [msc(21), msc(22), msc(23), msc(24)] : []), bigDelayMs: 4_000 });
  const t = Date.now();
  const out = await student("masters in computer science at University of Osnabruck meri shortlist me add kar do", { ...r.deps, ...deciding(dec({ lang: "hi-Latn" })) });
  assert.deepEqual(ids(out.response.ui), [hex(21)], out.response.message);
  // the existing quick search may run beside the lookup (a failure of one costs no time); the answer does not wait for it
  assert.ok(Date.now() - t < 3_000, `took ${Date.now() - t} ms`);
});

test("w24 lookup empty or down: today's search path answers", async () => {
  const big = () => ({ data: { total: 1, universities: [{ id: hex(1), name: "Friedrich-Alexander University Erlangen-Nuremberg", city: "Erlangen", country: "Germany", courses: [{ course_id: hex(91), course_name: "Master of Science in Computer Science" }] }] } });
  for (const site of [{ unis: () => [], lite: () => [] }, { unis: () => new Error("down"), lite: () => [] }, { unis: () => [FAU], lite: () => new Error("down") }]) {
    const r = routed({ ...site, big });
    const out = await student(ASK, { ...r.deps, ...deciding(dec()) });
    assert.deepEqual(ids(out.response.ui), [hex(91)], out.response.message);
    assert.ok(r.calls.some((c) => c.includes("college_results_v2")));
  }
});

test("w24 a fuzzy university is never taken: the first autocomplete row is not trusted", async () => {
  const big = () => ({ data: { total: 0, universities: [] } });
  const r = routed({ unis: () => [{ id: hex(5), university_name: "University of Kassel Medical School" }, { id: hex(6), university_name: "Kassel Art Academy" }], lite: () => [msc(51)], big });
  const out = await student("add masters in computer science at University of Kassel to my shortlist", { ...r.deps, ...deciding(dec()) });
  assert.equal(cards(out.response.ui).length, 0);
  assert.ok(!r.calls.some((c) => c.includes("programmes-lite")), "no programme list of an uncertain university");
});

test("w24 level said must agree: a bachelor ask never gets the master row", async () => {
  const big = () => ({ data: { total: 0, universities: [] } });
  const r = routed({ unis: () => [FAU], lite: () => [msc(31)], big });
  const out = await student("add bachelors in computer science at Friedrich-Alexander University Erlangen-Nuremberg to my shortlist", { ...r.deps, ...deciding(dec()) });
  assert.equal(cards(out.response.ui).length, 0);
});

test("w24 courseLookupWords and pickLookupUniversity", () => {
  assert.deepEqual(courseLookupWords("masters in computer science at University of Kassel"), { university: "University of Kassel", subject: "computer science", programme: "masters in computer science", level: "Master" });
  assert.equal(courseLookupWords("computer science at University of Kassel and University of Rostock"), undefined);
  assert.equal(courseLookupWords("computer science at University of Kassel we are broke"), undefined);
  assert.equal(courseLookupWords("add it"), undefined);
  const list = (...n: string[]) => n.map((university_name, i) => ({ id: hex(i + 1), university_name }));
  assert.equal(pickLookupUniversity("University of Osnabruck", list("University of Osnabrück", "Osnabrück University of Applied Sciences"))?.id, hex(1));
  assert.equal(pickLookupUniversity("Osnabrück University", list("University of Osnabrück")), undefined);
  assert.equal(pickLookupUniversity("Ludwig Maximilian University of Munich", list("Ludwig Maximilian University of Munich - Medical Center", "Ludwig Maximilian University of Munich"))?.id, hex(2));
  assert.equal(pickLookupUniversity("LMU Munich", list("Academy of Fine Arts Munich", "Aims Community College")), undefined);
  assert.equal(pickLookupUniversity("University of Toronto", list("University of Toronto Mississauga", "University of Toronto Faculty of Law")), undefined);
  assert.equal(pickLookupUniversity("LMU", list("Ludwig Maximilian University of Munich (LMU)"))?.id, hex(1));
  // "University of X" and "X University" are often two different places: a swapped form is never taken
  assert.equal(pickLookupUniversity("University of York", list("York University")), undefined);
  assert.equal(pickLookupUniversity("York University", list("University of York")), undefined);
  assert.equal(pickLookupUniversity("University of Miami", list("Miami University")), undefined);
  assert.equal(pickLookupUniversity("University of York", list("York University", "University of York"))?.id, hex(2), "the exact one wins");
  for (const [typed, listed] of [["University of Manchester", "Manchester University"], ["University of Richmond", "Richmond University"], ["City University", "University of the City"], ["University of Osnabruck", "Osnabrück University"]] as const) assert.equal(pickLookupUniversity(typed, list(listed)), undefined, typed);
  // a campus or a mode in brackets is a part of the name; only the name's own short form is not
  for (const b of ["Dubai", "Malaysia", "Online", "UAE", "Hong Kong"]) assert.equal(pickLookupUniversity("University of Wollongong", list(`University of Wollongong (${b})`)), undefined, b);
  assert.equal(pickLookupUniversity("University of Wollongong Dubai", list("University of Wollongong (Dubai)", "University of Wollongong"))?.id, hex(1));
  for (const b of ["UOW", "UoW", "UW"]) assert.equal(pickLookupUniversity("University of Wollongong", list(`University of Wollongong (${b})`))?.id, hex(1), b);
  assert.equal(pickLookupUniversity("University of Texas", list("Texas State University")), undefined);
  assert.equal(pickLookupUniversity("University of Ohio", list("Ohio State University")), undefined);
  // the same name listed twice under two ids is no certain match
  assert.equal(pickLookupUniversity("University of Kassel", list("University of Kassel", "University of  Kassel")), undefined);
});

test("w24 client: fixed address, encoded words, bad ids dropped, size and status limits", async () => {
  const seen: { url: string; init?: RequestInit }[] = [];
  const mk = (uniBody: unknown, liteBody: unknown, status = 200, big = false) => createSiteSearchClient({ fetch: (async (url: string, init?: RequestInit) => {
    seen.push({ url: String(url), init });
    const isLite = String(url).includes("programmes-lite");
    const text = big && isLite ? "x".repeat(3 * 1024 * 1024) : JSON.stringify(isLite ? liteBody : uniBody);
    return new Response(text, { status: isLite ? status : 200 });
  }) as unknown as typeof fetch });
  const ask = { university: "Universität Nürnberg & Co", subject: "computer science", level: "Master" as const };
  const ok = await mk({ universities: [{ id: hex(1), university_name: "Universität Nürnberg & Co" }] }, { programmes: [msc(1), { id: "zz", programme_name: "Bad id", program_type: "Masters" }, { id: hex(3), programme_name: "<b></b>", program_type: "Masters" }] }).courseLookup!(ask);
  assert.deepEqual(ok.map((p) => p.programmeId), [hex(1)]);
  assert.ok(seen[0]!.url.startsWith("https://devapinew.vidysea.com/api/v1/university/compare/autocomplete?query="), seen[0]!.url);
  assert.ok(seen[0]!.url.includes("N%C3%BCrnberg%20%26%20Co") || seen[0]!.url.includes("N%C3%BCrnberg+%26+Co"), seen[0]!.url);
  assert.ok(seen[1]!.url.startsWith("https://devapinew.vidysea.com/api/v1/university/programmes-lite?id=" + hex(1)), seen[1]!.url);
  assert.equal(seen[1]!.init?.redirect, "error");
  await assert.rejects(mk({ universities: [{ id: hex(1), university_name: "Universität Nürnberg & Co" }] }, {}, 500).courseLookup!(ask));
  await assert.rejects(mk({ universities: [{ id: hex(1), university_name: "Universität Nürnberg & Co" }] }, {}, 200, true).courseLookup!(ask));
  assert.deepEqual(await mk({ universities: [{ id: "bad", university_name: "Universität Nürnberg & Co" }] }, { programmes: [msc(1)] }).courseLookup!(ask), []);
});


test("w24 person-named universities pass the name check only as a university's own name", async () => {
  const LMU = { id: hex(7), university_name: "Ludwig Maximilian University of Munich" };
  const bigBodies: string[] = [];
  const mk = () => routed({ unis: (q) => (/ludwig/i.test(q) ? [LMU, { id: hex(8), university_name: "Ludwig Maximilian University of Munich - Medical Center" }] : []), lite: (id) => (id === hex(7) ? [msc(71), msc(72), msc(73), msc(74)] : []), bigDelayMs: 100 });
  let r = mk();
  const asked: string[] = [];
  const base = r.deps.siteSearch!;
  const watch = { ...r.deps, siteSearch: { ...base, search: async (q: { url: string }, o?: { timeoutMs?: number }) => { asked.push(new URL(q.url).searchParams.get("q") ?? ""); return base.search(q as never, o); }, courseLookup: base.courseLookup } } as Partial<StudentGraphDeps>;
  let out = await student("Add Master of Science in Computer Science at Ludwig Maximilian University of Munich to my shortlist", { ...watch, ...deciding(dec()) });
  assert.ok(r.calls.some((c) => c.includes("autocomplete?query=Ludwig+Maximilian+University+of+Munich")), r.calls.join("\n"));
  assert.deepEqual(ids(out.response.ui), [hex(71)], out.response.message);
  assert.ok(asked.every((q) => q === "Ludwig Maximilian University of Munich"), JSON.stringify(asked));
  void bigBodies;
  // an unknown name, and a person's own name, stay refused: no request carries them
  for (const text of ["Add Master of Science in Computer Science at Rahul Sharma University to my shortlist", "Add Master of Science in Computer Science at Ludwig Maximilian to my shortlist", "my name is Ludwig Maximilian, add Master of Science in Computer Science at University of Munich to my shortlist"]) {
    r = mk();
    out = await student(text, { ...r.deps, ...deciding(dec()) });
    assert.ok(!r.calls.some((c) => /autocomplete/.test(c) && /rahul|ludwig/i.test(c)), `${text}: ${r.calls.join(" ; ")}`);
  }
});

const BIG_FAU = () => ({ data: { total: 1, universities: [{ id: hex(1), name: "Friedrich-Alexander University Erlangen-Nuremberg", city: "Erlangen", country: "Germany", courses: [{ course_id: hex(91), course_name: "Master of Science in Computer Science" }] }] } });

test("w24 repair: a first name before a person-named university, or words after the university, send nothing", async () => {
  const names = ["Aarav", "Anita", "Sneha", "Maria", "Meera", "Raj", "Kavya", "Neha", "Isha", "Rohan", "Priya", "Sharma", "Karan", "Sunita", "Suresh", "Rahul", "Verma"];
  for (const text of ["Add MBA at Aarav Humboldt University to my shortlist", "Add MBA at Anita Erasmus University to my shortlist", "Add MBA at Sneha McGill University to my shortlist", "Add MBA at Maria Keele University to my shortlist",
    "Add MBA at Meera Georg August University to my shortlist", "Add MBA at Raj Heriot Watt University to my shortlist", "Add MBA at Kavya Carnegie Mellon University to my shortlist", "Add MBA at Neha De Montfort University to my shortlist",
    "Add MBA at Isha Brunel Institute to my shortlist", "Add MBA at Priya Sharma University to my shortlist", "Add MBA at McGill University for Sneha to my shortlist",
    "Add MBA at my friend Rohan Goethe University to my shortlist", "Add MBA at Goethe University my friend Suresh to my shortlist", "Add MBA at Goethe University near my home to my shortlist"]) {
    const r = routed({ unis: () => [{ id: hex(5), university_name: "Goethe University Frankfurt" }], lite: () => [msc(51)] });
    await student(text, { ...r.deps, ...deciding(dec()) });
    const sent = r.calls.join("\n");
    assert.ok(!names.some((n) => new RegExp(n, "i").test(sent)), `${text}\n${sent}`);
    assert.ok(!r.calls.some((c) => /autocomplete|programmes-lite/.test(c)), `${text}: no lookup\n${sent}`);
  }
  // words after a university that are no place: the lookup sends nothing (the old path reads the text as it did before)
  for (const text of ["Add MBA at Radboud University Delhi Public School to my shortlist", "Add MBA at Goethe University from Mumbai St Xaviers school to my shortlist"]) {
    const r = routed({ unis: () => [{ id: hex(5), university_name: "Radboud University" }], lite: () => [msc(51)] });
    await student(text, { ...r.deps, ...deciding(dec()) });
    assert.ok(!r.calls.some((c) => /autocomplete|programmes-lite/.test(c)), `${text}: ${r.calls.join(" ; ")}`);
  }
});

test("w24 repair: only course words go out; numbers, marks, an illness or an unknown word send no lookup", () => {
  for (const t of ["MBA 85 percent at Radboud University", "MBA scored 85 at Goethe University", "MBA rank 4500 at Goethe University", "MBA diabetes at Goethe University", "Mast Sci at Leibniz University Hannover",
    "MBA at Goethe University with 92 percent in class 12", "MBA at Goethe University 98765", "MBA at Goethe University, my email x@y.z"]) assert.equal(courseLookupWords(t), undefined, t);
  assert.equal(courseLookupWords("MSc Computing at Imperial College London")?.university, "Imperial College London");
  assert.equal(courseLookupWords("Master of Science in Computer Science at Clausthal University of Technology")?.university, "Clausthal University of Technology");
  assert.equal(courseLookupWords("Master of Science in Computer Science at Leibniz University Hannover")?.university, "Leibniz University Hannover");
  assert.equal(courseLookupWords("Master of Science in Computer Science at University of Erlangen-Nuremberg")?.university, "University of Erlangen-Nuremberg");
  assert.equal(courseLookupWords("Master of Science in Computer Science at Technical University of Munich")?.university, "Technical University of Munich");
  assert.equal(courseLookupWords("MSc Data Science at University of Glasgow")?.university, "University of Glasgow");
  assert.equal(courseLookupWords("Master of Science in Computer Science at TU Munich"), undefined, "no university word: the old path");
  // the university is the part after the LAST at/from that holds a university word
  assert.equal(courseLookupWords("MS Computer Science at University of Texas at Austin")?.university, "University of Texas at Austin");
});

test("w24 repair: levels are anchored: Pre-Masters, certificates, associate and foundation rows are no Master or Bachelor", () => {
  const uni = { id: hex(1), name: "Test University" };
  const rows = ["Pre-Masters", "Postgraduate Certificate", "Postgraduate Diploma", "Masters", "Master of Science"].map((type, i) => ({ id: hex(10 + i), programme_name: "Computer Science", program_type: type }));
  assert.deepEqual(lookupPicks(uni, rows, "Master").map((p) => p.programmeId), [hex(13), hex(14)], "Masters and 'Master of Science' count; Pre-Masters and certificates are out");
  const b = ["Undergraduate Certificate", "Foundation", "Associate", "Bachelors"].map((type, i) => ({ id: hex(20 + i), programme_name: "Computer Science " + i, program_type: type }));
  assert.deepEqual(lookupPicks(uni, b, "Bachelor").map((p) => p.programmeId), [hex(23)]);
});

test("w24 repair: a slow lookup never holds back the quick search's certain answer, and never delays the big search", async () => {
  let r = routed({ unis: () => [FAU], lite: () => [msc(11)], autoDelayMs: 3_500, big: BIG_FAU });
  let t = Date.now();
  let out = await student(ASK, { ...r.deps, ...deciding(dec()) });
  assert.deepEqual(ids(out.response.ui), [hex(91)], out.response.message);
  assert.ok(Date.now() - t < 2_500, `quick answer waited ${Date.now() - t} ms`);
  // quick search gives nothing certain, big search answers at once: the lookup (slow) is not waited for
  r = routed({ unis: () => [FAU], lite: () => [msc(11)], autoDelayMs: 3_500, big: () => ({ data: { total: 1, universities: [{ id: hex(1), name: "Friedrich-Alexander University Erlangen-Nuremberg", city: "Erlangen", country: "Germany", courses: [{ course_id: hex(92), course_name: "Master of Science in Computer Science International" }, { course_id: hex(91), course_name: "Master of Science in Computer Science" }] }] } }) });
  t = Date.now();
  out = await student("Add Master of Science in Computer Science at Friedrich-Alexander University Erlangen-Nuremberg to my shortlist", { ...r.deps, ...deciding(dec()) });
  assert.ok(cards(out.response.ui).length > 0, out.response.message);
  assert.ok(Date.now() - t < 3_000, `took ${Date.now() - t} ms`);
});
