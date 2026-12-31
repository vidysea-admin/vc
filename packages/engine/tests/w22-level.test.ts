// 31 Dec 2026 (w22, unit "level"): S-24 (the level of the fee table, the one-line pick) and T-23 (UK or Canada MBA: one base, no stray sentence, fixed chips). Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, choiceHint, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline, oneLinePickCut } from "../src/student/lang.js";
import { degreeLevelOf, indiaScholarships } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const chipsOf = (ui: unknown): { label: string; ask: string }[] => {
  const out: { label: string; ask: string }[] = [];
  const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { const o = v as Record<string, unknown>; if (typeof o.label === "string" && typeof o.ask === "string") out.push({ label: o.label, ask: o.ask }); else Object.values(o).forEach(walk); } };
  walk(ui); return out;
};
// ---- S-24: the signed-in turn, built the way the live API builds it: the saved plan reaches the turn only as memory facts ----
type Fact = { key: string; value: string; source: string };
async function signed(text: string, answer: string, facts: Fact[], messages: { role: "user" | "assistant"; text: string }[] = []) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, ask: "Which matters more: English or low fees?" } as never } });
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-22", tenantId: "vidysea-dev" }, threadId: "th", turnId: "tu", text, memory: { messages, facts, revision: "r1" } } as never);
  return out.response.message ?? "";
}
const S24 = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
const LEAN = "I would lean towards Ireland, because it is taught in English.";
const CLASS12 = { key: "academic_level", value: "Class 12", source: "vidysea" };

test("w22 S-24: a saved master's plan beats the school class for the fee table, and the table says why", async () => {
  for (const plan of [[{ key: "preferred_courses", value: "Masters in Computer Science", source: "vidysea" }], [{ key: "shortlist", value: "MSc Computer Science (at Test University, decision: interested)", source: "vidysea" }], [{ key: "journey_plans", value: "MS Data Science (at Test College, in Germany)", source: "vidysea" }]]) {
    const m = await signed(S24, LEAN, [CLASS12, ...plan]);
    assert.match(m, /international master's students/u, m);
    assert.doesNotMatch(m, /international bachelor's/u, m);
    assert.match(m, /I am showing master's fees, as your saved plan says a master's/u, m);
  }
});
test("w22 S-24: a level said in the question wins; only the class keeps today's bachelor's table and no saved-plan note", async () => {
  const typed = await signed(S24.replace("computer science", "a bachelor's in computer science"), LEAN, [CLASS12, { key: "preferred_courses", value: "Masters in Computer Science", source: "vidysea" }]);
  assert.match(typed, /international bachelor's students/u, typed);
  assert.doesNotMatch(typed, /saved plan says/u, typed);
  const only = await signed(S24, LEAN, [CLASS12]);
  assert.match(only, /international bachelor's students/u, only);
  assert.doesNotMatch(only, /saved plan says/u, only);
});
test("w22 S-24: close misses keep their old order (an abbreviation or a held degree is not a master's plan over class 12)", () => {
  const f = (o: Record<string, string>) => degreeLevelOf([], Object.entries(o).map(([key, value]) => ({ key, value })));
  assert.equal(f({ academic_level: "Class 12", preferred_courses: "MBA" }), "bachelor");
  assert.equal(f({ academic_level: "Class 12", preferred_courses: "MSc" }), "bachelor");
  assert.equal(f({ academic_level: "Class 12", preferred_courses: "Masters in Computer Science" }), "master");
  assert.equal(f({ academic_level: "Class 12", shortlist: "BSc Physics (at Test University)" }), "bachelor");
  assert.equal(f({ academic_level: "Undergraduate", academic_history: "Master's degree in Physics (at Test University)" }), "bachelor");
  assert.equal(f({ academic_level: "Class 12" }), "bachelor");
});

test("w22 S-24: 'in one line' asks for at most 25 words, the pick and one reason; the 'though' part of a long pick is cut by code", () => {
  const hint = choiceHint("So which one do you recommend for me, in one line, and why? (about the earlier question: comparing Germany and Ireland for computer science, budget 25 lakh, leaning towards Ireland)");
  assert.match(hint, /at most 25 words/u, hint);
  assert.doesNotMatch(choiceHint("So which one do you recommend for me? (about the earlier question: comparing Germany and Ireland for computer science, budget 25 lakh, leaning towards Ireland)"), /at most 25 words/u);
  const long = "I would lean towards Ireland, since you want English-taught courses and Ireland teaches its courses in English, and with your budget the lower-fee computer science courses there fit, though Germany also has English-taught courses, so the course language is worth checking.";
  const cut = oneLinePickCut(long)!;
  assert.equal(cut, "I would lean towards Ireland, since you want English-taught courses and Ireland teaches its courses in English, and with your budget the lower-fee computer science courses there fit.");
  assert.equal(oneLinePickCut("Ireland, though Germany is cheaper."), undefined, "short lines stay");
  assert.equal(oneLinePickCut("Ireland. Germany too."), undefined);
  assert.equal(oneLinePickCut(long.replace(", though", ", and")), undefined, "no 'though': nothing to cut");
});
test("w22 S-24: the whole one-line turn loses the 'though' part", async () => {
  const long = "I would lean towards Ireland, since you want English-taught courses and Ireland teaches its courses in English, and with your budget the lower-fee computer science courses there fit, though Germany also has English-taught courses, so the course language is worth checking.";
  const first = [{ role: "user" as const, text: S24 }, { role: "assistant" as const, text: "I would lean towards Ireland." }];
  const m = await signed("So which one do you recommend for me, in one line, and why?", long, [{ key: "budget", value: "25 lakh", source: "vidysea" }], first);
  assert.doesNotMatch(m, /though/u, m);
  assert.match(m, /Ireland/u, m);
});

// ---- T-23: a guest asks UK or Canada for an MBA, in Hinglish, on a phone and on a desktop ----
async function guest(text: string) {
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => real.generate(req) };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "general", masked: q, reason: "test" } as T;
  } };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t), careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "Tuition varies by university.", sources: [] })), guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen } } as unknown as StudentGraphDeps;
  const res = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", context: [] } as never);
  return { message: res.response.message ?? "", chips: chipsOf(res.response.ui) };
}
const T23 = { en: "UK or Canada for an MBA? My budget is 30 lakh", "hi-Latn": "UK ya Canada, MBA ke liye kaunsa better hai mere liye? budget 30 lakh hai", hi: "यूके या कनाडा, एमबीए के लिए कौन सा बेहतर है? बजट 30 लाख है" } as const;
for (const lang of ["en", "hi-Latn", "hi"] as const) test(`w22 T-23 (${lang}): both countries are shown for the first year, no sentence stands after the closing line, the chips are the same questions every time`, async () => {
  const a = await guest(T23[lang]), b = await guest(T23[lang]);
  const m = a.message, lines = m.split("\n").filter((l) => l.trim() !== "");
  assert.match(m, lang === "en" ? /UK \(a one-year MBA, so its first year is the whole course; many schools charge more than the two examples below\):/u : lang === "hi-Latn" ? /UK \(ek saal ka MBA, isliye pehla saal hi poora course hai; kai schools/u : /यूके \(एक साल का MBA, इसलिए पहला साल ही पूरा कोर्स है; कई स्कूल/u, m);
  assert.match(m, lang === "en" ? /Canada \(the first year; a master's takes 1 or 2 years, so a second year may add to this\):/u : lang === "hi-Latn" ? /Canada \(pehla saal; master's 1 ya 2 saal ka hota hai, isliye doosra saal bhi lag sakta hai\):/u : /कनाडा \(पहला साल; मास्टर्स 1 या 2 साल का होता है, इसलिए दूसरा साल भी लग सकता है\):/u, m);
  const note = lines.findIndex((l) => /^\((?:Rupee amounts are rounded|Rupaye |रुपये )[^()]*\)$/u.test(l));
  assert.ok(note > 0, `the rate note stands alone on its line\n${m}`);
  assert.match(lines[note - 1]!, /^- (?:Total|Kul|कुल): /u, "the note follows the last table row, with no sentence between");
  // 31 Dec (w30): the lines above the table are whole sentences now, one country each; the table and the lines after it stay short.
  for (const [i, l] of lines.entries()) assert.ok(l.length <= (i < 4 ? 260 : 160) || l.includes("https://"), `no long line: ${l}`);
  assert.deepEqual(a.chips, b.chips, "same chips on a second run (desktop and phone)");
  assert.ok(a.chips.length >= 2 && a.chips.length <= 3, JSON.stringify(a.chips));
  // 31 Dec (live): the scholarship button was answered with school scholarships in India; its question now names the UK and the level and the checked UK list answers it.
  const uk = indiaScholarships(a.chips[0]!.ask, lang);
  assert.match(uk?.message ?? "", /£1,712/u, a.chips[0]!.ask);
  for (const c of a.chips) assert.match(c.ask, /[?？]$/u, `a chip is a question: ${c.ask}`);
  assert.ok(!a.chips.some((c) => /shaamil nahi|Thoda aur budget/u.test(`${c.label} ${c.ask}`)), JSON.stringify(a.chips));
});

// ---- 31 Dec, review repairs ----
test("w22 S-24 review: a live row counts only when its programme name spells a degree", () => {
  const f = (o: [string, string][]) => degreeLevelOf([], [["academic_level", "Class 12"] as [string, string], ...o].map(([key, value]) => ({ key, value })));
  for (const v of ["MSc Computer Science (at Test University, decision: interested)", "Master of Arts (at Test University)", "Informatics (M.Sc.) (at Test University, fit: good)", "Computer Science, MSc (decision: interested)", "Master's in Physics (at Test University)", "BLAH; MBA (at Test College)", "MS Data Science (at Test Coll...", "Computer Science MSc (at Test University)", "MSc Physics (at Test University, decision: not sure)"]) assert.equal(f([["shortlist", v]]), "master", v);
  assert.equal(f([["applications", "Test University, MSc Physics (status: draft, deadline: 2027-01-15)"]]), "master");
  for (const v of ["MS University of Baroda, BSc Physics (status: draft)", "Test University, Computer Science (BSc Hons) (status: draft)", "Test University, Physics BSc (Hons) (status: draft)"]) assert.equal(degreeLevelOf([], [{ key: "applications", value: v }]), "bachelor", v);
  for (const [k, v] of [["applications", "MS University of Baroda, Physics (status: draft)"], ["shortlist", "Ma Technical Institute (at Test City)"], ["applications", "Master Chen University, Computer Science (status: draft)"], ["journey_plans", "Joined masters swimming club (at Test City)"], ["shortlist", "Father's MBA (at Test Institute)"], ["shortlist", "My brother's MSc (at Test Institute)"],
    ["shortlist", "MSc Physics (at Test University, decision: not interested)"], ["shortlist", "Computer Science (at Master Chen University)"], ["shortlist", "BSc Physics (at Test University); MSc Physics (at Test University)"], ["preferred_courses", "Father's Masters in Law"]] as [string, string][]) assert.equal(f([[k, v]]), "bachelor", v);
  assert.equal(f([["shortlist", "BSc Physics (at Test University)"], ["applications", "Test University, MSc Physics (status: draft)"]]), "bachelor", "both levels in two lists say nothing");
});
test("w22 S-24 review: a class 9 or 10 student stays at a bachelor's whatever master's is saved", () => {
  const f = (cls: string, k: string, v: string) => degreeLevelOf([], [{ key: "academic_level", value: cls }, { key: k, value: v }]);
  for (const c of ["Class 10", "10th", "Grade 9", "IX", "कक्षा 10"]) for (const [k, v] of [["shortlist", "MSc Physics (at Test University)"], ["preferred_courses", "Masters in Physics"], ["preferred_courses", "MSc"]] as const) assert.equal(f(c, k, v), "bachelor", `${c} ${v}`);
  for (const c of ["Class 12", "10+2", "Class 11"]) assert.equal(f(c, "shortlist", "MSc Physics (at Test University)"), "master", c);
  for (const [key, value] of [["current_cgpa", "8.7"], ["current_gpa", "9"], ["grade", "9.2"], ["grade", "8 CGPA"], ["grade", "9/10"]] as const) assert.equal(degreeLevelOf([], [{ key, value }, { key: "shortlist", value: "MSc Physics (at Test University)" }]), "master", `${key} ${value} is a mark, not a class`);
  assert.equal(degreeLevelOf([], [{ key: "academic_level", value: "Class 10" }]), undefined, "a class 10 alone names no level, as before");
});
test("w22 S-24 review: the saved-plan note stands only when the table shows that level", async () => {
  const m = await signed(S24, LEAN, [CLASS12, { key: "preferred_courses", value: "MBA", source: "vidysea" }]);
  assert.match(m, /international bachelor's students/u, m);
  assert.doesNotMatch(m, /saved plan says/u, m);
  const young = await signed(S24, LEAN, [{ key: "academic_level", value: "Class 10", source: "vidysea" }, { key: "shortlist", value: "MSc Physics (at Test University)", source: "vidysea" }]);
  assert.doesNotMatch(young, /master's fees, as your saved plan/u, young);
});
test("w22 S-24 review: a 'though' part that warns is never cut, and a one-line answer that is no pick keeps every word", async () => {
  const lead = "I would lean towards Ireland, since you want English-taught courses and the country teaches its computer science courses in English with several choices of city for you, ";
  for (const w of ["though you must show funds for the visa.", "though the total can go above your budget.", "though you need a blocked account in Germany.", "though check that the area is safe.", "though it costs €11,904 a year.", "हालांकि वीज़ा के लिए पैसे दिखाने होंगे।", "halanki visa ke liye paise dikhane honge."]) assert.equal(oneLinePickCut(lead + w), undefined, w);
  assert.ok(oneLinePickCut(lead + "though Germany also has many such courses in its larger cities."));
  const long = "A student visa is the permission a country gives you to live there and study at one named university for the length of your course, though each country calls it by its own name and prints it in its own way.";
  const m = await signed("In one line, what is a student visa?", long, []);
  assert.match(m, /though each country/u, m);
});
