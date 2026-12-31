// 30 Dec (w17, texts): small wording and chip faults on both sites. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { runStudentTurn, GUEST_OWN_DATA_SIGN_IN_TEXT, type StudentGraphDeps } from "../src/student/graph.js";
import { guestSignInCopy } from "../src/student/classify.js";
import { GUEST_OWN_DATA_REPEAT_TEXT, GUEST_OWN_DATA_THIRD_TEXT, detectLanguageOffline } from "../src/student/lang.js";
import { vidyseaSiteHelp, vcSelfInLang } from "../src/tools/navigate.js";
import { TOOL_CATALOG } from "../src/tools/catalog.js";
import { EXAM_NEXT } from "../src/student/lang.js";
import { SIGN_IN_TURN_TEXT } from "@vc/schemas";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const LANGS = ["en", "hi-Latn", "hi"] as const;

// ---- 1: capability lines ----
test("w17 1: the Hindi and Hinglish Vidysea self line names each feature once, with a short description", () => {
  const en = vidyseaSiteHelp("what can you do for me, who are you").message;
  for (const lang of ["hi", "hi-Latn"] as const) {
    const t = vcSelfInLang(en, lang);
    assert.ok(t, `${lang} has a translation of: ${en.slice(0, 80)}`);
    const lines = t!.split("\n").filter((l) => l.startsWith("•"));
    assert.equal(lines.length, 4, t);
    // the old line said the feature name again inside its own description
    assert.doesNotMatch(t!, /खोजें \([^)]*\) में|खोजिए|तुलना \([^)]*\) में कॉलेजों|कॉलेजों की तुलना कीजिए|dhoondhiye|compare kijiye/u, t);
    assert.match(t!, lang === "hi" ? /यूनिवर्सिटी खोजें \(https[^)]*\): देश, कोर्स और फ़ीस के हिसाब से सूची/u : /University Finder \(https[^)]*\): desh, course aur fees ke hisaab se list/u, t);
  }
});

test("w17 1: no catalog purpose repeats its own tool name, and the Hinglish ones use everyday words", () => {
  for (const t of TOOL_CATALOG) {
    assert.doesNotMatch(t.purposeHi, /^(?:यूनिवर्सिटी|कॉलेज|कोर्स|स्कॉलरशिप)\s+(?:खोजें|की तुलना)/u, t.id);
    assert.doesNotMatch(t.purposeHiLatn, /\b(?:anumaan|anukool|aadhar|charanon|kadam-dar-kadam|khojein|rakhkar)\b/iu, `${t.id}: ${t.purposeHiLatn}`);
  }
  const by = (id: string) => TOOL_CATALOG.find((t) => t.id === id)!;
  assert.match(by("university_finder").purposeHi, /देश, विषय और बजट के हिसाब से सूची/u);
  assert.doesNotMatch(by("university_finder").purposeHi, /यूनिवर्सिटी और प्रोग्राम खोजें/u);
  assert.doesNotMatch(by("college_compare").purposeHi, /तुलना/u);
});

// ---- 2: "Show my results" from a PathLynks guest ----
async function guest(text: string, o: { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; guidance?: Record<string, unknown> } = {}) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const d = { kb, provider: new MockProvider({ responses: { "kb-general-guidance": (o.guidance ?? { answer: "Assessments show your interests and strengths in plain words.", inScope: true }) as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, guestPrivacyJudge: { provider: judge } } as unknown as StudentGraphDeps;
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "pathlynks-preprod", ...(o.context ? { context: o.context } : {}) } as never)).response;
}
const chipAsks = (r: { ui?: unknown }): string[] => [...JSON.stringify(r.ui ?? []).matchAll(/"ask":"((?:[^"\\]|\\.)*)"/gu)].map((m) => JSON.parse(`"${m[1]}"`) as string);

test("w17 2: three results asks on PathLynks get three different lines, and the later chips fit an assessment, not career options", async () => {
  const first = await guest("Show my results");
  assert.equal(first.message, GUEST_OWN_DATA_SIGN_IN_TEXT.en);
  const c1 = [{ q: "Show my results", a: first.message! }];
  const second = await guest("Show my grades", { context: c1 });
  const c2 = [...c1, { q: "Show my grades", a: second.message! }];
  const third = await guest("What did I score in my last assessment?", { context: c2 });
  assert.equal(third.message, GUEST_OWN_DATA_THIRD_TEXT.pathlynks.en);
  assert.match(third.message!, /still private[^.]*sign in\. Meanwhile, tell me which assessment you took \(such as learning style or interests\) and I can explain what it measures\./u);
  assert.notEqual(third.message, second.message);
  assert.notEqual(third.message, first.message);
  for (const r of [second, third]) {
    const asks = chipAsks(r);
    assert.ok(!asks.some((a) => /career options|stream/iu.test(a)), asks.join("|"));
    assert.ok(asks.includes("What do the assessments tell me?") && asks.includes("How do I start an assessment?"), asks.join("|"));
  }
});

// 31 Dec (w32): the live chat window never sends a refused question back; it sends the reply under a fixed marker. With the plain context above the test passed and the live chat still said the second line three times.
test("w32: with what the chat window really sends, the second, third and fourth results asks get the short, the third and again the third text; the marker is never read as a question", async () => {
  const mark = (a: string) => [{ q: SIGN_IN_TURN_TEXT, a }], asks = ["Show my results", "Show my grades", "What did I score in my last assessment?", "Show my results"];
  for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) {
    const said: string[] = [], k = partner === "pathlynks-preprod" ? "pathlynks" : "plain";
    for (const q of asks) said.push((await guest(q, { partner, ...(said.length ? { context: mark(said.at(-1)!) } : {}) })).message!);
    assert.deepEqual(said, [GUEST_OWN_DATA_SIGN_IN_TEXT.en, GUEST_OWN_DATA_REPEAT_TEXT[k].en, GUEST_OWN_DATA_THIRD_TEXT[k].en, GUEST_OWN_DATA_THIRD_TEXT[k].en]);
  }
  // any other question after it is answered as in a chat with no earlier question
  const seen: string[] = [];
  for (const context of [undefined, mark(GUEST_OWN_DATA_SIGN_IN_TEXT.en)]) seen.push(JSON.stringify(await guest("What does a pilot do?", context ? { context } : {})).replace(/"turnId":"[^"]*"/gu, ""));
  assert.equal(seen[0], seen[1]);
});

// 31 Dec (w32, hand check on the live site): the caring answer to a bullied child ended with "Career Library free hai", a sign-in line and a Career Library card.
test("w32: a child who tells of being hurt gets the answer alone, with no library line, sign-in line or tool card; an ordinary first turn keeps them", async () => {
  const guidance = { answer: "I am sorry this is happening. Please tell a teacher or someone at home you trust today.", inScope: true };
  for (const text of ["school mein kuch bacche mujhe roz tang karte hain", "Some boys at school hit me every day", "स्कूल में कुछ बच्चे मुझे रोज़ तंग करते हैं"]) for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) {
    const r = await guest(text, { partner, guidance });
    assert.equal(r.signInSuggested === true, false, `${partner} ${text}`);
    assert.doesNotMatch(`${r.message}${JSON.stringify(r.ui ?? null)}`, /Career Library|करियर लाइब्रेरी|sign in|साइन इन/iu, `${partner} ${text}: ${r.message}`);
  }
  assert.equal((await guest("What does a pilot do?")).signInSuggested, true);
  const own = await guest("some boys at school tease me every day, show my results");
  assert.doesNotMatch(own.message ?? "", /can't use personal details/u, own.message);
});

test("w17 2: the third line in Hinglish and Hindi, and on Vidysea it is short and names no page", () => {
  for (const l of LANGS) {
    const ctx = [{ q: "x", a: GUEST_OWN_DATA_SIGN_IN_TEXT[l] }, { q: "y", a: GUEST_OWN_DATA_REPEAT_TEXT.pathlynks[l] }];
    const t = guestSignInCopy({ text: l === "hi" ? "मेरे मार्क्स दिखाओ" : "show my marks", publicPartner: "pathlynks-preprod", context: ctx }, false, l, true);
    assert.equal(t, GUEST_OWN_DATA_THIRD_TEXT.pathlynks[l]);
    const v = guestSignInCopy({ text: "show my marks", publicPartner: "vidysea-dev", context: [{ q: "y", a: GUEST_OWN_DATA_REPEAT_TEXT.plain[l] }] }, false, l, true);
    assert.equal(v, GUEST_OWN_DATA_THIRD_TEXT.plain[l]);
    assert.doesNotMatch(v, /Know Yourself/u);
  }
});

// ---- 5: the fee row uses the student's level; unknown, the note says which level and asks ----
async function signed(text: string, guidance: Record<string, unknown>, facts: { key: string; value: string; source: string }[] = []) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": guidance as never } });
  const deps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  return (await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-17", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts, revision: "r1" } } as never)).response.message ?? "";
}
const S24 = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
test("w17 5: a known master's level gives master's fees; a model that says bachelor's cannot change it", async () => {
  for (const answer of ["I would lean towards Ireland, because it is taught in English.", "I would lean towards Ireland for a bachelor's course, because it is taught in English.", "Ireland suits a bachelor's student well."]) {
    const m = await signed(S24, { answer, ask: "Which matters more: English or low fees?" }, [{ key: "degree_level", value: "Master's", source: "student-confirmed" }]);
    assert.match(m, /international master's students/u, m);
    assert.doesNotMatch(m, /international bachelor's|bachelor's fees|These fees are for/u, m);
  }
});
test("w17 5: the level is unknown and the reply speaks of one: the note says which level the figures are for and asks the level", async () => {
  const m = await signed(S24, { answer: "I would lean towards Ireland for a bachelor's course, because it is taught in English.", ask: "Which matters more: English or low fees?" });
  assert.match(m, /international bachelor's students/u, m);
  assert.match(m, /These fees are for bachelor's courses; master's fees differ\. Which level do you mean\?/u, m);
});

// ---- 7: a chip whose answer was just given is not offered ----
import { siteFollowUps } from "../src/tools/catalog.js";
test("w17 7: 'is it free?' does not offer 'What is free'; 'how do I shortlist' does not offer how the shortlist works; an asked chip is dropped; other asks keep theirs", () => {
  const asks = (t: string, l: "en" | "hi-Latn" | "hi", earlier: string[] = []) => (siteFollowUps(t, "vidysea-dev", l, false, earlier) ?? []).map((c) => c.ask);
  assert.deepEqual(asks("is it free?", "en"), ["How do I get started on Vidysea?"]);
  assert.deepEqual(asks("how do I shortlist a university here?", "en"), ["How do I search for universities on Vidysea?"]);
  assert.deepEqual(asks("is it free?", "en", ["How do I get started on Vidysea?"]), []);
  assert.equal(asks("What is Vidysea?", "en").length, 2);
  assert.deepEqual(asks("What is Vidysea?", "en", ["How do I find universities on Vidysea?"]), ["How do I compare colleges on Vidysea?"]);
  for (const l of ["hi-Latn", "hi"] as const) {
    assert.equal(asks("how do I shortlist a university here?", l).length, 1, l);
    assert.equal(asks("शॉर्टलिस्ट कैसे बनाऊं", l).length, 1, l);
  }
});

// ---- 3: IELTS/TOEFL for Canada ----
test("w17 3: the exam answer carries exam chips (book, dates, retake) in all three languages, not documents or costs", async () => {
  const first = await guest("Which exam do I need for Canada, IELTS or TOEFL?", { partner: "vidysea-dev" });
  assert.match(first.message!, /IELTS or TOEFL/u);
  const a1 = chipAsks(first);
  // 30 Dec (w18): this question names no level, so the answer asks for it and the chips answer that; the test-step chips follow once a level is named.
  assert.deepEqual(a1, ["What IELTS or TOEFL score do I need for a bachelor's in Canada?", "What IELTS or TOEFL score do I need for a master's in Canada?", "What IELTS or TOEFL score is enough for Canada?"]);
  assert.deepEqual(chipAsks(await guest("Which exam do I need for a master's in Canada, IELTS or TOEFL?", { partner: "vidysea-dev" })), ["How do I book the IELTS or TOEFL test for Canada?", "When can I take the IELTS or TOEFL test?", "Can I retake the IELTS or TOEFL test if my score is low?"]);
  for (const l of LANGS) assert.equal(EXAM_NEXT[l].length, 3, l);
  assert.doesNotMatch(JSON.stringify(EXAM_NEXT), /documents|scholarship|cost/iu);
});

// ---- 6: Hinglish money text: everyday words, no line over 160 characters ----
test("w17 6: the Hinglish UK or Canada MBA budget answer uses paisa not raqam, and no line is long", async () => {
  const r = await guest("UK ya Canada, MBA ke liye kaunsa better hai mere liye? budget 30 lakh hai", { partner: "vidysea-dev" });
  assert.doesNotMatch(r.message!, /raqam|anumaan|nirbhar/iu, r.message);
  assert.match(r.message!, /₹30 lakh mein UK zyada paas hai, par wahan bhi thoda kam padega/u, r.message);
  // 31 Dec (w30 T-23): the opening is a few lines of one sentence or two each (none over 215 characters); every line of the table stays short
  const at = r.message!.indexOf("\n\n"), open = r.message!.slice(0, at), rest = r.message!.slice(at).split("\n");
  assert.ok(at > 0, r.message);
  assert.deepEqual(open.split("\n").filter((l) => l.length > 215), [], open);
  const long = rest.filter((l) => !l.includes("https://") && l.length > 160);
  assert.deepEqual(long, [], long.join("\n"));
  assert.doesNotMatch(r.message!, /jhukaav|bache hue paise/u, r.message);
});

// ---- 4: science or commerce, Hinglish ----
import { mathsNeedLine, namesTheTwo } from "../src/student/career-facts.js";
test("w17 4: the maths paragraph ends with a full stop in all three languages", () => {
  for (const [q, l] of [["Science lu ya commerce?", "hi-Latn"], ["Should I take science or commerce?", "en"], ["मुझे साइंस लूँ या कॉमर्स?", "hi"]] as const) {
    const t = mathsNeedLine(q, l);
    assert.match(t, /[.।]$/u, `${l}: ${t}`);
  }
});
test("w17 4: 'in dono mein se' names the two; other text is left alone", () => {
  assert.equal(namesTheTwo("Aapko in dono mein se sabse zyada kya pasand hai?", "hi-Latn"), "Aapko science aur commerce mein se sabse zyada kya pasand hai?");
  assert.equal(namesTheTwo("In dono mein se kaunsa?", "hi-Latn"), "Science aur commerce mein se kaunsa?".replace("commerce", "Commerce"));
  assert.equal(namesTheTwo("आपको इन दोनों में से क्या पसंद है?", "hi"), "आपको साइंस और कॉमर्स में से क्या पसंद है?");
  assert.equal(namesTheTwo("Which of these two do you like?", "en"), "Which of these two do you like?");
  assert.equal(namesTheTwo("Kya aap in dono mein sehat ka dhyan rakhte hain?", "hi-Latn"), "Kya aap in dono mein sehat ka dhyan rakhte hain?");
});
test("w17 4: end to end, a model that asks 'in dono mein se' gets the two named, and the maths line stands once with its stop", async () => {
  for (const guidance of [
    { answer: "Aapko business mein interest hai, isliye commerce ek accha fit ho sakta hai. Science mein engineering ke raste khulte hain.", ask: "Aapko in dono mein se sabse zyada kya pasand hai?", inScope: true },
    { answer: "Commerce aapke liye theek hai. Science bhi ek option hai.", ask: "In dono mein se aapko kya zyada pasand hai?", inScope: true },
  ]) {
    const o = await guest("Science lu ya commerce? mujhe maths theek-thaak aata hai", { guidance });
    assert.doesNotMatch(o.message!, /in dono mein se/iu, o.message);
    assert.match(o.message!, /[Ss]cience aur [Cc]ommerce mein se/u, o.message);
    assert.equal((o.message!.match(/Maths ke baare mein:/gu) ?? []).length, 1);
    assert.match(o.message!, /apna page dekhein\./u, o.message);
  }
});

// ---- review repairs (30 Dec) ----
test("w17 7 review: on a real turn a chip never asks again what the student has just asked", async () => {
  const start = "How do I get started on Vidysea?";
  const r = await guest("is it free?", { partner: "vidysea-dev", context: [{ q: start, a: "Create an account and open the University Finder." }] });
  assert.ok(!chipAsks(r).includes(start), JSON.stringify(chipAsks(r)));
  const again = await guest("What is Vidysea?", { partner: "vidysea-dev", context: [{ q: "How do I find universities on Vidysea?", a: "Open the University Finder." }] });
  assert.ok(!chipAsks(again).includes("How do I find universities on Vidysea?"), JSON.stringify(chipAsks(again)));
});
test("w17 review: the third results reply never says that a report exists", () => {
  for (const l of LANGS) assert.doesNotMatch(GUEST_OWN_DATA_THIRD_TEXT.pathlynks[l], /your assessment report|aapki assessment report|आपकी असेसमेंट रिपोर्ट/u, l);
});
