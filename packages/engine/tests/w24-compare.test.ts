// 31 Dec 2026 (w24, unit "compare"): S-24 (saved master's reaches the fee table on live), the pick reply's length and honesty, T-12 and T-23 table labels. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { pairPickTidy } from "../src/student/lang.js";
import { DRAFT_LEVEL_KEY, degreeLevelOf } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: string };
const PAGE = { v: 1, at: "other", state: "unreadable" } as const;
// The live turn: signed profile facts (source vidysea) next to the facts the chat saved (source student-confirmed), and the page the widget sends with every turn.
async function signed(text: string, answer: string, facts: Fact[], messages: { role: "user" | "assistant"; text: string }[] = [], more: Record<string, unknown> = {}) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, ask: "Which matters more: English or low fees?" } as never } });
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-24", tenantId: "vidysea-dev" }, threadId: "th", turnId: "tu", text, page: PAGE, memory: { messages, facts, revision: "r1" }, ...more } as never);
  return out.response.message ?? "";
}
const S24 = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
const LEAN = "I would lean towards Ireland, because it is taught in English.";
const SAVED_MASTERS: Fact[][] = [
  [{ key: "study_level", value: "masters", source: "student-confirmed" }],
  [{ key: "degree_level", value: "Masters", source: "student-confirmed" }, { key: "target_country", value: "Germany, Ireland", source: "student-confirmed" }],
  [{ key: "academic_level", value: "masters", source: "vidysea" }, { key: "preferred_courses", value: "B.Tech Computer Science", source: "vidysea" }],
  [{ key: "academic_level", value: "masters", source: "vidysea" }, { key: "shortlist", value: "BSc Computer Science (at Test University)", source: "vidysea" }],
  [{ key: "academic_level", value: "Class 12", source: "vidysea" }, { key: "study_level", value: "masters", source: "student-confirmed" }],
];
test("w24 S-24: a saved master's, in any key the live turn carries, gives master's fees and never names a bachelor's", async () => {
  for (const facts of SAVED_MASTERS) {
    const m = await signed(S24, LEAN, facts);
    assert.doesNotMatch(m, /bachelor/iu, `${JSON.stringify(facts)}\n${m}`);
    assert.match(m, /international master's students/u, `${JSON.stringify(facts)}\n${m}`);
  }
});
test("w24 S-24: close misses keep their order (a level typed in the question wins; no master's anywhere stays a bachelor's table)", async () => {
  const typed = await signed(S24.replace("computer science", "a bachelor's in computer science"), LEAN, SAVED_MASTERS[2]!);
  assert.match(typed, /international bachelor's students/u, typed);
  const none = await signed(S24, LEAN, [{ key: "academic_level", value: "Undergraduate", source: "vidysea" }, { key: "preferred_courses", value: "B.Tech Computer Science", source: "vidysea" }]);
  assert.match(none, /international bachelor's students/u, none);
  const later = await signed(S24, LEAN, [{ key: "academic_level", value: "Undergraduate", source: "vidysea" }, { key: "shortlist", value: "MSc Computer Science (at Test University, decision: interested)", source: "vidysea" }]);
  assert.match(later, /international master's students/u, later);
});
// ---- Faults 2 and 3: the walked phone reply of S-24 (one 90-word sentence, claims with no source, "a year" added) ----
const WALKED = "I would lean towards Ireland, because you asked for English-taught courses and Ireland teaches its courses in English, and for your bachelor's your ₹25 lakh a year budget fits the lower-fee courses there, while most German state universities fit it as they charge no tuition. A tighter budget would turn the pick towards Germany, which also has English-taught courses worth checking, and its state universities mostly charge no tuition; Ireland's courses run typically three to four years against Germany's three, and Ireland's post-study work permission is generally more open, though Ireland charges tuition every year.";
const firstPara = (m: string): string => m.split(/\n\n/u)[0]!;
const words = (t: string): number => t.trim().split(/\s+/u).length;
test("w24 S-24 phone: the pick is one short plain line that names both sides, with no unsourced work, visa or length claim and no 'a year' on a total budget", async () => {
  const m = await signed(S24, WALKED.replace("your ₹25 lakh a year budget", "your budget"), [{ key: "study_level", value: "masters", source: "student-confirmed" }]);
  const p = firstPara(m);
  assert.ok(words(p) <= 45, `${words(p)} words: ${p}`);
  assert.ok((p.match(/[.!?](?=\s|$)/gu) ?? []).length <= 2, p);
  assert.doesNotMatch(p, /post-study|work permission|work permit|visa|courses run|years against/iu, p);
  assert.match(p, /I would lean towards Ireland/u, p);
  assert.match(p, /English-taught/u, p);
  assert.match(p, /Germany/u, p);
  assert.match(p, /no tuition/u, p);
});
test("w24 S-24: close misses keep their words (a pick that is short, a Germany pick, a reply that names a work permit as the student's own question)", async () => {
  const short = await signed(S24, "I would lean towards Ireland, because English-taught courses are the norm there and the budget fits its lower-fee courses.", []);
  assert.match(firstPara(short), /I would lean towards Ireland/u, short);
  const work = await signed("Germany or Ireland for computer science? I care most about post-study work. Which is better for me?", "I would lean towards Ireland, since its post-study work permission is generally more open.", []);
  assert.match(firstPara(work), /post-study work permission/u, work);
});
test("w24 S-24: pairPickTidy on the walked phone paragraph itself (the live words): cut to the plain line, 'a year' never added, work clauses kept when the student asked for work", () => {
  const places = ["germany", "ireland"];
  const english = pairPickTidy(WALKED, places, true, true, false)!;
  assert.match(english, /^I would lean towards Ireland: it fits your English-taught preference best, while Germany's state universities mostly charge no tuition\.$/u, english);
  const plain = pairPickTidy(WALKED, places, false, true, false)!;
  assert.ok(words(plain) <= 45, `${words(plain)}: ${plain}`);
  assert.doesNotMatch(plain, /post-study|work permission|courses run|lakh a year/iu, plain);
  assert.match(plain, /^I would lean towards Ireland/u, plain);
  const workLine = "I would lean towards Ireland, since its post-study work permission is generally more open, while Germany is cheaper.";
  assert.equal(pairPickTidy(workLine, places, false, true, true), undefined, "a student who asked about work keeps the work clause");
  assert.doesNotMatch(pairPickTidy(workLine, places, false, true, false)!, /work permission/u);
  assert.equal(pairPickTidy("I would lean towards Ireland, because English-taught courses are the norm there.", places, false, true, false), undefined);
  assert.equal(pairPickTidy("Germany and Ireland differ a lot.", places, true, true, false), undefined);
  assert.equal(pairPickTidy(WALKED, ["germany"], true, true, false), undefined, "only a two-country ask");
});
// ---- Review repairs (31 Dec): keys written another way, an explicit wanted bachelor's, warnings kept, short forms, and the level of the student's own application sheet ----
const lv = (...f: [string, string][]): "bachelor" | "master" | undefined => degreeLevelOf([], f.map(([key, value]) => ({ key, value })));
test("w24 S-24 repair: a level key in any spelling counts, and a wanted bachelor's is never overruled", () => {
  for (const k of ["study_level", "Study Level", "study-level", "studyLevel", "level_of_study", "Degree Level"]) assert.equal(lv(["academic_level", "Class 12"], [k, "masters"]), "master", k);
  assert.equal(lv(["study_level", "bachelors"], ["academic_level", "masters"]), "bachelor");
  assert.equal(lv(["target_degree", "Bachelor's"], ["academic_level", "masters"]), "bachelor");
  assert.equal(lv(["level", "masters"], ["preferred_courses", "B.Tech Computer Science"]), "master");
  assert.equal(lv(["English level", "B2"], ["academic_level", "Class 12"]), "bachelor", "a language level is no study level");
});
test("w24 S-24 repair: the level of the student's own application sheet comes after a named study level and before the class; class 9 or 10 stays a bachelor's", async () => {
  assert.equal(lv([DRAFT_LEVEL_KEY, "masters"], ["academic_level", "Class 12"]), "master");
  assert.equal(lv([DRAFT_LEVEL_KEY, "masters"], ["study_level", "bachelors"]), "bachelor");
  assert.equal(lv([DRAFT_LEVEL_KEY, "bachelors"], ["shortlist", "MSc Computer Science (at Test University)"]), "bachelor");
  assert.equal(lv([DRAFT_LEVEL_KEY, "masters"], ["class", "Class 10"]), "bachelor");
  const class12: Fact[] = [{ key: "academic_level", value: "Class 12", source: "vidysea" }];
  const without = await signed(S24, LEAN, class12);
  assert.match(without, /international bachelor's students/u, without);
  const m = await signed(S24, LEAN, class12, [], { draftLevel: "master" });
  assert.match(m, /international master's students/u, m);
  assert.doesNotMatch(m, /bachelor's students/iu, m);
  assert.match(m, /your saved plan says a master's/u, m);
  const said = await signed(S24.replace("computer science", "a bachelor's in computer science"), LEAN, class12, [], { draftLevel: "master" });
  assert.match(said, /international bachelor's students/u, said);
});
test("w24 S-24 repair: a warning in the pick is never cut, the fixed line needs the reply's own English reason, and a short form ends no sentence", () => {
  const places = ["germany", "ireland"];
  const refusal = "I would lean towards Ireland, because its courses are taught in English, but a visa refusal is possible if your funds are not shown.";
  assert.match(pairPickTidy(refusal, places, true, true, false) ?? refusal, /visa refusal is possible/u);
  const deadline = "I would lean towards Ireland, because English-taught courses are the norm there. It also has a friendly student life. Apply early, since the deadline for the visa papers is in July.";
  const d = pairPickTidy(deadline, places, true, true, false) ?? deadline;
  assert.match(d, /Apply early/u, d); assert.match(d, /deadline/u, d);
  const other = "I would lean towards Ireland, because your saved plan names Dublin and the budget fits there.";
  assert.doesNotMatch(pairPickTidy(other, places, true, true, false) ?? other, /English-taught preference/u);
  const abbr = "I would lean towards Ireland, because St. Patrick's College and approx. Three other colleges teach it. The budget fits. A third line goes.";
  const a = pairPickTidy(abbr, places, false, true, false)!;
  assert.match(a, /teach it\. The budget fits\.$/u, a);
});
test("w24 S-24: the level written the Indian way in an application sheet is read too", () => {
  const level = (value: string) => degreeLevelOf([], [{ key: "degree_level", value }]);
  for (const v of ["M.Tech", "M. Tech", "M.Sc.", "M.S.", "post graduate", "Post-Graduate", "PG"]) assert.equal(level(v), "master", v);
  for (const v of ["B.Tech", "B.Sc", "under graduate", "Under-graduate"]) assert.equal(level(v), "bachelor", v);
  for (const v of ["U.S.", "posted grades"]) assert.equal(level(v), undefined, v);
});
