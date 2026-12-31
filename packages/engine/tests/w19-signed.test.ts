// 30 Dec 2026 (w19, unit "signed", S-25): a signed-in PathLynks student with no finished assessment reads the page once (the card says what it is), and is told what the first assessment gives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { GUEST_OWN_DATA_SIGN_IN_TEXT, GUEST_OWN_DATA_REPEAT_TEXT, GUEST_OWN_DATA_THIRD_TEXT } from "../src/student/lang.js";
import { guestSignInCopy } from "../src/student/classify.js";
import { degreeLevelOf } from "../src/tools/catalog.js";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = { role: "student" as const, studentId: "stu-none", tenantId: "pathlynks-preprod" };
const deps = (): StudentGraphDeps => ({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 50 });
const run = (text: string, value: string, facts: { key: string; value: string; source: "pathlynks" }[] = []) =>
  runStudentTurn(deps(), { mode: "authenticated" as const, auth, threadId: "th-1", turnId: "tu-1", text, memory: { revision: "r", messages: [], facts: [{ key: "assessment_status", value, source: "pathlynks" as const }, ...facts] } } as never);

const CASES: readonly (readonly [string, string])[] = [
  ["What do my PathLynks records say about me? List my assessment results.", "en"],
  ["mere assessment results dikhao", "hi-Latn"],
  ["मेरे असेसमेंट के नतीजे दिखाओ", "hi"],
];

test("w19 S-25: with none finished the page description is not repeated in the text, the address stays, and the first assessment's gain is said (en, hi-Latn, hi)", async () => {
  for (const [text, lang] of CASES) {
    const out = await run(text, "0 assessments completed");
    const m = out.response.message ?? "";
    assert.doesNotMatch(m, /Check your assessments and open each completed report|Apne assessments dekhein|अपने असेसमेंट/u, `${lang}\n${m}`);
    assert.match(m, /know-yourself/u, `${lang}: the address stays so the card opens\n${m}`);
    assert.equal((m.match(/Know Yourself/gu) ?? []).length <= 1, true, `${lang}: the page name is said once\n${m}`);
    assert.match(m, lang === "en" ? /Start with Career Interest: it shows which kinds of work you would enjoy\./u : lang === "hi-Latn" ? /Career Interest se shuru karein: usse pata chalta hai ki aapko kaisa kaam pasand aayega\./u : /Career Interest से शुरू करें: उससे पता चलता है कि आपको कैसा काम पसंद आएगा।/u, `${lang}\n${m}`);
    assert.ok((out.response.sources ?? []).length === 1, "the card still has its source");
  }
});

test("w19 S-25: a student with some finished assessments is told which are finished, and the report page is said once", async () => {
  const out = await run("Which assessments have I completed?", "3 assessments completed; Learning Style; Personality; Multiple Intelligence");
  const m = out.response.message ?? "";
  assert.match(m, /Learning Style/u, m);
  assert.match(m, /Personality/u, m);
  assert.match(m, /Multiple Intelligence/u, m);
  assert.doesNotMatch(m, /Your assessment reports\./u, `the card's description is not repeated\n${m}`);
});

// ---- C. S-24: the level of the fee row, and the "general knowledge" note on a one-line pick ----
type Fact = { key: string; value: string; source: string };
async function pick(text: string, answer: string, facts: Fact[], messages: { role: "user" | "assistant"; text: string }[] = [], tenant = "vidysea-dev") {
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, ask: "Which matters more: English or low fees?" } as never } });
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-19", tenantId: tenant }, threadId: "th", turnId: "tu", text, memory: { messages, facts, revision: "r1" } } as never);
  return { message: out.response.message ?? "", basis: (out.response as { answerBasis?: string }).answerBasis };
}
const S24 = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
const MODEL_WORDS = ["I would lean towards Ireland, because it is taught in English.", "I would lean towards Ireland for a bachelor's course, because it is taught in English.", "Ireland suits a student like you."];
test("w19 S-24: the saved target level (master's) decides the fee row, not the student's current level (Undergraduate), whatever the model says", async () => {
  for (const answer of MODEL_WORDS) {
    const facts = [{ key: "academic_level", value: "Undergraduate", source: "vidysea" }, { key: "preferred_courses", value: "Masters in Computer Science", source: "vidysea" }];
    const m = (await pick(S24, answer, facts)).message;
    assert.match(m, /international master's students/u, m);
    assert.doesNotMatch(m, /international bachelor's/u, m);
  }
});
test("w19 S-24: a level typed in the question wins over the saved one; with only the current level saved nothing changes", async () => {
  const facts = [{ key: "academic_level", value: "Undergraduate", source: "vidysea" }, { key: "preferred_courses", value: "Masters in Computer Science", source: "vidysea" }];
  for (const answer of MODEL_WORDS) {
    const typed = (await pick(S24.replace("computer science", "a bachelor's in computer science"), answer, facts)).message;
    assert.match(typed, /international bachelor's students/u, typed);
    assert.doesNotMatch(typed, /international master's/u, typed);
  }
  const only = (await pick(S24, MODEL_WORDS[2]!, [{ key: "academic_level", value: "Undergraduate", source: "vidysea" }])).message;
  assert.match(only, /international bachelor's students/u, only);
});
const FIRST = [{ role: "user" as const, text: S24 }, { role: "assistant" as const, text: "I would lean towards Ireland, because you asked for English-taught courses and with your budget the lower-fee courses there fit." }];
test("w19 S-24: a one-line pick that rests on the student's own budget or saved details has no general-knowledge note; one that does not still has it", async () => {
  const ONE = "So which one do you recommend for me, in one line, and why?";
  for (const answer of ["I would lean towards Ireland, because you asked for English-taught courses and with your budget the lower-fee courses there fit.", "Ireland: it is taught in English and fits your saved budget."]) {
    const own = await pick(ONE, answer, [{ key: "budget", value: "25 lakh", source: "vidysea" }], FIRST);
    assert.equal(own.basis, undefined, `${own.message}`);
    const told = await pick(ONE, answer, [], FIRST);
    assert.equal(told.basis, undefined, `said in this chat: ${told.message}`);
  }
  const generic = await pick("In one line, why do students pick Ireland?", "Many students pick Ireland because courses are taught in English.", [{ key: "budget", value: "25 lakh", source: "vidysea" }]);
  assert.equal(generic.basis, "model_knowledge", generic.message);
});

test("w19 review: which saved fact decides the level: a named target level, then class 12, then the wanted courses, then the level now, then a held course", () => {
  const f = (o: Record<string, string>) => degreeLevelOf([], Object.entries(o).map(([key, value]) => ({ key, value })));
  assert.equal(f({ academic_level: "Undergraduate", preferred_courses: "Masters in Computer Science" }), "master");
  assert.equal(f({ academic_level: "Class 12", preferred_courses: "MBA" }), "bachelor");
  assert.equal(f({ preferred_courses: "MSc", academic_level: "Class 12" }), "bachelor");
  assert.equal(f({ academic_level: "Class 12", study_level: "Masters" }), "master");
  assert.equal(f({ course: "B.Tech Computer Science", academic_level: "Masters" }), "master");
  assert.equal(f({ degree: "B.Tech", study_level: "Masters" }), "master");
  assert.equal(f({ education_level: "Undergraduate", preferred_course: "MBA" }), "master");
  assert.equal(f({ academic_level: "Undergraduate" }), "bachelor");
  assert.equal(f({ academic_level: "Class 10" }), undefined);
});
test("w19 review: a general claim that repeats a saved country, subject or level, or judges the budget, keeps its general-knowledge note", async () => {
  const facts = [{ key: "interest", value: "Computer Science", source: "vidysea" }, { key: "target_country", value: "Germany", source: "vidysea" }, { key: "academic_level", value: "Undergraduate", source: "vidysea" }, { key: "budget", value: "25 lakh", source: "vidysea" }];
  for (const answer of ["Germany has no tuition fees at public universities.", "Computer Science graduates are in high demand worldwide.", "Undergraduate degrees in India take a few years.", "Your budget is probably not enough for the US."]) {
    const out = await pick("In one line, why do students pick Germany?", answer, facts, FIRST);
    assert.equal(out.basis, "model_knowledge", out.message);
  }
});

// ---- D. T-04 (guest, PathLynks): the third private-data reply has the same shape as the first two ----
test("w19 T-04: the three private-data replies each end by inviting a general question, and no two share a sentence (all three languages, both sites)", () => {
  const INVITE = { en: /general (?:questions|question)|anything general/u, "hi-Latn": /general sawaal/u, hi: /सामान्य सवाल/u } as const;
  for (const l of ["en", "hi-Latn", "hi"] as const) for (const k of ["pathlynks", "plain"] as const) {
    const first = GUEST_OWN_DATA_SIGN_IN_TEXT[l], second = GUEST_OWN_DATA_REPEAT_TEXT[k][l], third = GUEST_OWN_DATA_THIRD_TEXT[k][l];
    for (const t of [first, second, ...(k === "pathlynks" ? [] : [third])]) assert.match(t, INVITE[l], `${k}/${l}: ${t}`);
    if (k === "pathlynks") assert.match(third, ({ en: /which assessment you took/u, "hi-Latn": /kaun sa assessment diya tha/u, hi: /कौन सा असेसमेंट दिया था/u } as const)[l], `${k}/${l}: ${third}`);
    const sentences = (t: string): string[] => t.split(/(?<=[.।])\s+/u);
    const all = [first, second, third].flatMap(sentences);
    assert.equal(new Set(all).size, all.length, `${k}/${l}: a sentence repeats`);
    // the engine picks them in order: first, then the short repeat, then the third
    const ctx1 = [{ q: "Show my results", a: first }];
    assert.equal(guestSignInCopy({ text: "What did I score in my last assessment?", publicPartner: k === "pathlynks" ? "pathlynks-preprod" : "vidysea-dev", context: ctx1 } as never, false, l, true), second, `${k}/${l}`);
    assert.equal(guestSignInCopy({ text: "What did I score in my last assessment?", publicPartner: k === "pathlynks" ? "pathlynks-preprod" : "vidysea-dev", context: [...ctx1, { q: "x", a: second }] } as never, false, l, true), third, `${k}/${l}`);
  }
});

// 30 Dec (w20 told): the saved details are said back as one sentence, and the goal's why-answer carries the one checked fact.
import { toldFactsSentence, toldGoalWhy, toldCareerItems } from "../src/student/career-facts.js";
const TOLD_FACTS = [
  { key: "extracurricular_activity", value: "coding club", label: "Activity outside class" }, { key: "career_goal", value: "pilot", label: "Career goal" },
  { key: "interest", value: "building drones", label: "Interest" }, { key: "preferred_subject", value: "computer science", label: "Subject you want to study" },
];
test("w20 S-25: the told details are one natural sentence in en, hi-Latn and hi", () => {
  assert.equal(toldFactsSentence(TOLD_FACTS, "en"), "your goal is pilot, you like building drones, you take part in coding club, and computer science is a subject you named");
  assert.equal(toldFactsSentence(TOLD_FACTS, "hi-Latn"), "aapka goal pilot hai, aapko building drones pasand hai, aap coding club mein hissa lete hain, aur computer science aapka bataya hua subject hai");
  assert.equal(toldFactsSentence(TOLD_FACTS, "hi"), "आपका लक्ष्य पायलट है, आपको ड्रोन बनाना पसंद है, आप कोडिंग क्लब में हिस्सा लेते हैं, और कंप्यूटर साइंस आपका बताया हुआ विषय है");
  assert.equal(toldFactsSentence([{ key: "interest", value: "kites", label: "Interest" }, { key: "note", value: "x", label: "Odd" }], "hi"), "आपको kites पसंद है; Odd: x");
});
const IGR = "commercial pilot licence training, 200 flying hours, class 12 with physics and maths";
test("w20 S-WN: the pilot goal's why-answer holds the checked way-in with its source; a detail stands beside it only when on the closed list (en, hi-Latn, hi)", () => {
  const facts = [{ key: "interest", value: "building drones" }, { key: "interest", value: "cooking" }];
  assert.equal(toldGoalWhy("Pilot", "en", facts), `You like building drones, and for a pilot the usual way in is ${IGR} (source: IGRUA).`);
  assert.match(toldGoalWhy("Pilot", "hi-Latn", facts), /^Aapko building drones pasand hai, aur Pilot banne ka aam raasta hai .*\(source: IGRUA\)\.$/u);
  assert.match(toldGoalWhy("Pilot", "hi", facts), /^आपको ड्रोन बनाना पसंद है, और पायलट बनने का आम रास्ता है .*12वीं में भौतिकी और गणित \(स्रोत: IGRUA\)।$/u);
  // unrelated detail: the fact alone, nothing about it
  const cook = [{ key: "interest", value: "cooking" }];
  assert.equal(toldGoalWhy("Pilot", "en", cook), `For a pilot, the usual way in is ${IGR} (source: IGRUA).`);
  assert.match(toldGoalWhy("Pilot", "hi-Latn", cook), /^Pilot banne ka aam raasta hai .*\(source: IGRUA\)\.$/u);
  assert.match(toldGoalWhy("Pilot", "hi", cook), /^पायलट बनने का आम रास्ता है /u);
  for (const l of ["en", "hi-Latn", "hi"] as const) assert.doesNotMatch(toldGoalWhy("Pilot", l, cook), /cooking|Cooking|खाना|कुकिंग/u);
  // free text never stands beside the fact, and the way-in is not offered again
  const wild = [{ key: "interest", value: "I like drones a lot" }, { key: "interest", value: "[drones](http://x.com)" }];
  assert.equal(toldGoalWhy("Pilot", "en", wild), `For a pilot, the usual way in is ${IGR} (source: IGRUA).`);
  assert.doesNotMatch(toldGoalWhy("Pilot", "en", facts), /Ask me how to get there/u);
  assert.equal(toldGoalWhy("Teacher", "en", facts), toldGoalWhy("Teacher", "en", []));
  assert.match(toldGoalWhy("Doctor", "en", [{ key: "subject", value: "biology" }]), /^Biology is a subject you named, and for a doctor/u);
});
test("w20 S-25 free text: only a short plain phrase enters the sentence; the rest keeps Label: value, cleaned", () => {
  const f = (key: string, value: string, label = "Label") => ({ key, value, label });
  assert.equal(toldFactsSentence([f("interest", "I like maths and physics a lot")], "en"), "Label: I like maths and physics a lot");
  assert.equal(toldFactsSentence([f("interest", "a, b; c \"q\" http://x.com\nline2")], "en"), 'Label: a, b, c "q" line2');
  assert.equal(toldFactsSentence([f("interest", "[click](http://evil.com) **now**")], "en"), "Label: click now");
  assert.equal(toldFactsSentence([f("study_plan", "not sure")], "en"), "Label: not sure");
  assert.equal(toldFactsSentence([f("career_goal", "become a doctor or engineer", "Career goal")], "en"), "Career goal: become a doctor or engineer");
  assert.equal(toldFactsSentence([f("career_goal", "not sure", "Career goal"), f("interest", "music")], "en"), "you like music; Career goal: not sure");
  const long = "x".repeat(200);
  assert.equal(toldFactsSentence([f("interest", long)], "en"), `Label: ${"x".repeat(80)}`);
  assert.equal(toldFactsSentence([f("interest", "   "), f("interest", "music")], "en"), "you like music");
  assert.equal(toldFactsSentence([f("interest", "maths and physics")], "en"), "you like maths and physics");
  assert.equal(toldFactsSentence([f("dream_career_goal", "doctor", "Dream"), f("career_goal", "pilot", "Career goal")], "en"), "your goal is pilot; Dream: doctor");
  assert.equal(toldFactsSentence([f("interest", "maths and physics")], "hi"), "आपको गणित और भौतिकी पसंद है");
});
test("w20 S-25 safety: a disliked, negated or odd value never turns into a liking, a goal or a reason", () => {
  const f = (key: string, value: string, label = "Label") => ({ key, value, label });
  for (const v of ["hate maths", "dislike biology", "never coding", "maths boring", "avoid sports", "cant do maths", "physics nhi", "bina maths", "love maths", "like maths", "गणित नहीं", "maths\nphysics"]) for (const l of ["en", "hi-Latn", "hi"] as const) {
    assert.match(toldFactsSentence([f("interest", v)], l), /^Label: /u, `${l} ${v}`);
    assert.match(toldFactsSentence([f("career_goal", v, "Career goal")], l), /^Career goal: /u, `${l} goal ${v}`);
  }
  for (const v of ["hate maths", "maths boring", "physics nhi", "love physics", "bina maths"]) assert.equal(toldGoalWhy("Pilot", "en", [{ key: "interest", value: v }]), `For a pilot, the usual way in is ${IGR} (source: IGRUA).`, v);
  for (const [v, want] of [["evil.com", ""], ["visit evil.com", "Label: visit"], ["drones evil.co.in/x", "Label: drones"]] as const) assert.equal(toldFactsSentence([f("interest", v)], "en"), want, v);
  assert.equal(toldFactsSentence([f("preferred_subject", "B.Com")], "en"), "B.Com is a subject you named");
});
test("w20 S-25: a detail saved twice is said once, joined words follow the reply language, and nothing is dropped in silence", () => {
  const f = (key: string, value: string, label = "Label") => ({ key, value, label });
  assert.equal(toldFactsSentence([f("interest", "music"), f("hobby_interest", "Music"), f("career_goal", "pilot"), f("dream_career", "Pilot")], "en"), "your goal is pilot and you like music");
  assert.equal(toldFactsSentence([f("interest", "coding and music")], "hi-Latn"), "aapko coding aur music pasand hai");
  assert.equal(toldFactsSentence([f("interest", "I read maths and physics books daily")], "hi"), "Label: I read maths and physics books daily");
  const many = ["music", "drones", "chess", "cricket", "painting", "dance", "robots", "maps", "stars", "trains"].map((v) => f("interest", v));
  assert.match(toldFactsSentence(many, "en"), /you like maps; 2 more under "What I remember"$/u);
  assert.match(toldFactsSentence(many, "hi-Latn"), /; 2 aur baatein "What I remember" mein hain$/u);
  assert.match(toldFactsSentence(many, "hi"), /; 2 और बातें "What I remember" में हैं$/u);
  assert.doesNotMatch(toldFactsSentence(many.slice(0, 5), "en"), /more under/u);
  assert.match(toldFactsSentence(many.slice(0, 5), "en"), /painting/u);
});
test("w20 S-HI: Hindi never says 'पढ़ना पढ़ना चाहते हैं'; verb-like or odd words keep the Label: value form", () => {
  const f = (key: string, value: string, label = "Label") => ({ key, value, label });
  assert.equal(toldFactsSentence([f("study_plan", "reading", "Study")], "hi"), "Study: पढ़ना");
  assert.equal(toldFactsSentence([f("subject", "sports", "Subject")], "hi"), "Subject: खेल");
  assert.equal(toldFactsSentence([f("interest", "reading")], "hi"), "आपको पढ़ना पसंद है");
  const facts = [{ key: "interest", value: "reading", source: "student-confirmed" }, { key: "interest", value: "music", source: "student-confirmed" }, { key: "goal", value: "pilot", source: "student-confirmed" }];
  assert.ok(!toldCareerItems(facts, "pilot", "hi")!.some((i) => i.reason.includes("पढ़ना पढ़ना")));
});
test("w20 S-HI: Hindi reasons show the student's common words in Devanagari, others as typed; en unchanged", () => {
  const facts = [{ key: "interest", value: "computers", source: "student-confirmed" }, { key: "goal", value: "pilot", source: "student-confirmed" }, { key: "interest", value: "kites", source: "student-confirmed" }];
  const hi = toldCareerItems(facts, "pilot", "hi")!;
  assert.ok(hi.some((i) => i.reason.includes("आपको कंप्यूटर पसंद है")), JSON.stringify(hi));
  assert.ok(!hi.some((i) => /computers/u.test(i.reason)));
  assert.ok(toldCareerItems(facts, "pilot", "en")!.some((i) => i.reason.includes("you like computers")));
});
