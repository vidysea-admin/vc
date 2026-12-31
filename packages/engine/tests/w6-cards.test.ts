// 29 Dec (w6 cards): cards and chips under a reply fit the question and the site the student is on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { careerFactAsk, catalogTool, fitsAskOnSite, questionChips, siteFollowUps, testAskTools } from "../src/tools/catalog.js";
import { needsGuestContext, resolveGuestFollowUp } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const ANSWER = "A data analyst in Germany earns a good salary. Which city should we look at?";
async function guest(text: string, partner: "vidysea-dev" | "pathlynks-preprod", tools: string[] = []) {
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "general", masked: text, reason: "x", tools } as never } });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: ANSWER } as never } });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: ANSWER, sources: [] })), guestPrivacyJudge: { provider: judge },
  };
  const out = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
  const comps = (out.response.ui ? JSON.stringify(out.response.ui) : "");
  return { msg: out.response.message ?? "", ui: comps, ids: out.response.sources.map((s) => s.id) };
}

test("1: on Vidysea a salary answer carries no PathLynks quiz or library, and its chips continue the question", async () => {
  const r = await guest("What is the salary of a data analyst in Germany?", "vidysea-dev", ["vidysea_discover", "vidysea_career_library"]);
  assert.doesNotMatch(r.msg, /PathLynks/);
  assert.ok(!r.ids.some((i) => /discover|career_library/.test(i)), r.ids.join());
  assert.doesNotMatch(r.ui, /Career Discovery Quiz|Career Library|Choose a stream/);
  assert.match(r.ui, /Data analyst: degree needed/);
});
test("1: a student who asks to pick a career, or names the quiz, still gets it on Vidysea", () => {
  const quiz = catalogTool("vidysea_discover")!;
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "What is the salary of a data analyst?"), false);
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "Which career suits me?"), true);
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "How do I become a pilot?"), true);
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "and in India?", "What is the salary of a data analyst in Germany?"), false, "a short follow-up takes the earlier ask");
  assert.equal(careerFactAsk("What does an actuary do?"), true);
  assert.equal(fitsAskOnSite(quiz, "vidysea-dev", "is there a career quiz?"), true);
  assert.equal(fitsAskOnSite(quiz, "pathlynks-preprod", "salary"), true);
});
test("2: chips follow from the ask on Vidysea, in all three languages, and none for other asks", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    assert.ok((siteFollowUps("What is Vidysea?", "vidysea-dev", lang) ?? []).length > 0, lang);
    assert.ok((siteFollowUps("how do I shortlist a university here?", "vidysea-dev", lang) ?? []).length > 0, lang);
    assert.ok((siteFollowUps("is it free?", "vidysea-dev", lang) ?? []).length > 0, lang);
  }
  assert.match(siteFollowUps("What is Vidysea?", "vidysea-dev", "en")!.map((c) => c.label).join(), /Find universities/);
  assert.match(siteFollowUps("show my shortlist", "vidysea-dev", "en")!.map((c) => c.label).join(), /University Finder/);
  assert.equal(siteFollowUps("Which German universities are cheapest?", "vidysea-dev", "en"), undefined);
  assert.equal(siteFollowUps("What is Vidysea?", "pathlynks-preprod", "en"), undefined);
});
test("2: what-is-Vidysea turn has chips that are not the stock Costs/Scholarships/Documents", async () => {
  const r = await guest("What is Vidysea?", "vidysea-dev");
  assert.doesNotMatch(r.ui, /Scholarships/);
});
test("6: Hinglish and Hindi chip labels are natural phrases", () => {
  const labels = (["compare", "fund", "apply", "career", "find", "results", "matches", "quest", "why", "careerAbroad", "about", "free", "shortlist"] as const)
    .flatMap((g) => (["hi-Latn", "hi"] as const).flatMap((l) => questionChips(g, l).map((c) => c.label)));
  assert.ok(!labels.includes("Stream chunna") && !labels.includes("स्ट्रीम चुनना") && !labels.includes("Fees compare") && !labels.includes("Poore hue assessments"));
  assert.ok(questionChips("career", "hi-Latn").some((c) => c.label === "Stream kaise chunein?"));
});
test("5: a first decided question never stands bare: one plain sentence comes first", async () => {
  const text = "Which masters should I do and where"; // 31 Dec (w30 T-22): "I don't know where" has its own checked card now (w24-guides)
  const decided = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "ask_why", searchText: null, countries: [], question: "What do you want this degree to lead to?", options: ["Higher studies or research", "High-paying corporate jobs"], picks: [], about: "none" };
  const echo = (r: unknown) => ({ verdict: "general", masked: (r as { question: string }).question.replace(/^<<<GUEST_QUESTION\n/, "").replace(/\nGUEST_QUESTION>>>$/, ""), reason: "x" });
  const judge = new MockProvider({ responses: { "guest-privacy-judge": echo as never } });
  const understand = { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => decided) as never } }) };
  const d = { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 }, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, understand };
  const out = await runStudentTurn(d as never, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never);
  const said = out.response.message ?? "";
  assert.match(said, /depends on what you want/, said);
  assert.match(said, /What do you want this degree to lead to\?$/, said);
});

// ---- review repairs (cycle 1) ----
const CAREER_ASKS = ["Which degree do I need for this career?", "How many years of study does this career take?", "Which country is good to study this career in?",
  "Is career ke liye kaun si degree chahiye?", "Is career ke liye kitne saal padhna padta hai?", "Is career ke liye kis desh mein padhna accha rahega?",
  "इस करियर के लिए कौन सी डिग्री चाहिए?", "इस करियर के लिए कितने साल पढ़ना पड़ता है?", "इस करियर के लिए किस देश में पढ़ना अच्छा रहेगा?"];
const SALARY_Q = "What is the salary of a data analyst in Germany?";
test("1: every career chip ask is a follow-up and carries the earlier career question; a first message with no earlier turn is untouched", () => {
  const ctx = [{ q: SALARY_Q, a: "A data analyst in Germany earns well." }];
  for (const ask of CAREER_ASKS) {
    assert.equal(needsGuestContext(ask, ctx), true, ask);
    assert.match(resolveGuestFollowUp(ask, ctx), /data analyst/u, ask);
    assert.equal(needsGuestContext(ask, []), false, ask);
    assert.equal(resolveGuestFollowUp(ask, []), ask, ask);
  }
});
test("1: tapping a career chip after the salary question sends the career to the model and the web query", async () => {
  for (const ask of [CAREER_ASKS[0]!, CAREER_ASKS[4]!, CAREER_ASKS[8]!]) {
    const echo = (r: unknown) => ({ verdict: "general", masked: (r as { question: string }).question.replace(/^<<<GUEST_QUESTION\n/, "").replace(/\nGUEST_QUESTION>>>$/, ""), reason: "x" });
    const judge = new MockProvider({ responses: { "guest-privacy-judge": echo as never } });
    const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: ANSWER } as never } });
    const webQueries: string[] = [];
    const d = { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 }, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
      hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) },
      grounding: new MockGroundedAnswerer(async (req: unknown) => { webQueries.push(JSON.stringify(req)); return { text: ANSWER, sources: [] }; }) };
    await runStudentTurn(d as never, { mode: "anonymous", text: ask, publicPartner: "vidysea-dev", context: [{ q: SALARY_Q, a: "A data analyst in Germany earns well." }] } as never);
    assert.match(JSON.stringify(provider.calls) + webQueries.join(" "), /data analyst/iu, ask);
  }
});
test("2: Devanagari service words are not a shortlist ask", () => {
  for (const t of ["सेवा करना चाहता हूँ", "सेवा शर्तें क्या हैं"]) assert.equal(siteFollowUps(t, "vidysea-dev", "hi"), undefined, t);
  assert.ok(siteFollowUps("मेरी यूनिवर्सिटी सेव करो", "vidysea-dev", "hi"));
});
test("3: only the site, it or this being free gets the free chips", () => {
  for (const t of ["मुफ़्त स्कॉलरशिप कौन सी हैं", "फ्री ट्रांसलेशन", "फ्री में पढ़ाई कहाँ होती है", "Is it free to apply to universities?", "free scholarships kaun si hain"]) assert.equal(siteFollowUps(t, "vidysea-dev", "en"), undefined, t);
  for (const t of ["is it free?", "Is Vidysea free to use?", "kya ye free hai?", "क्या यह मुफ़्त है?"]) assert.ok(siteFollowUps(t, "vidysea-dev", "en"), t);
});
test("4: pay and earn count only when they ask what a named job pays", () => {
  for (const t of ["how do I pay the visa fee", "can I pay in instalments", "scholarship pays full fees?", "I earn 5 lakhs, can I afford Germany?", "can I earn while studying", "part time pay in Australia"]) assert.equal(careerFactAsk(t), false, t);
  for (const t of ["how much does a nurse earn", "what do doctors get paid", "pay of a data analyst in Germany"]) assert.equal(careerFactAsk(t), true, t);
});
async function leadTurn(text: string, extra: Record<string, unknown>, signedIn = false) {
  const decided = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "ask_why", searchText: null, countries: [], question: "What do you want this to lead to?", options: ["Research", "A job"], picks: [], about: "none" };
  const echo = (r: unknown) => ({ verdict: "general", masked: (r as { question: string }).question.replace(/^<<<GUEST_QUESTION\n/, "").replace(/\nGUEST_QUESTION>>>$/, ""), reason: "x" });
  const understand = { env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => decided) as never } }) };
  const d = { guestPrivacyJudge: { provider: new MockProvider({ responses: { "guest-privacy-judge": echo as never } }), timeoutMs: 2000, hedgeMs: 1500 }, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: !signedIn }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, understand };
  const input = signedIn ? { mode: "authenticated", auth: { studentId: "s1", role: "student", tenantId: "vidysea-dev" }, threadId: "th", turnId: "tu", text, ...extra } : { mode: "anonymous", text, publicPartner: "vidysea-dev", ...extra };
  return (await runStudentTurn(d as never, input as never)).response.message ?? "";
}
test("5: the lead shows on a first-turn choice question only", async () => {
  const q = "Which masters should I do and where";
  assert.match(await leadTurn(q, {}), /depends on what you want/);
  assert.doesNotMatch(await leadTurn("hi", {}), /depends on what you want/);
  assert.doesNotMatch(await leadTurn("I feel so low today", {}), /depends on what you want/);
  const ctx = [1, 2].map((n) => ({ q: `earlier question ${n} about studying`, a: `answer ${n}.` }));
  assert.doesNotMatch(await leadTurn(q, { context: ctx }), /depends on what you want/);
  assert.match(await leadTurn(q, {}, true), /depends on what you want/);
  for (const t of ["Where is my shortlist?", "which documents do I need?", "kaun se documents chahiye"]) assert.doesNotMatch(await leadTurn(t, {}), /depends on what you want/, t);
});
test("1: an event named after careers is a new topic, not a follow-up", () => {
  const ctx = [{ q: SALARY_Q, a: "A data analyst in Germany earns well." }];
  for (const t of ["this career fair is on Monday", "that career day is on Friday?"]) assert.equal(resolveGuestFollowUp(t, ctx), t, t);
});
test("T-15: act and sat as ordinary words are not a test ask", () => {
  const visa = catalogTool("visa")!;
  for (const t of ["act fast please", "I sat in the exam"]) assert.deepEqual(testAskTools([visa], "vidysea-dev", t), [visa], t);
  for (const t of ["SAT or ACT for the US?", "what sat score do I need"]) assert.ok(!testAskTools([visa], "vidysea-dev", t).includes(visa), t);
});

test("T-15: a test-score ask on Vidysea gets Test Requirements, not Visa; a visa ask keeps Visa (English and Hinglish)", async () => {
  for (const q of ["IELTS or TOEFL for Canada?", "Canada ke liye IELTS ya TOEFL chahiye?", "IELTS ya TOEFL kaun sa lun?"]) {
    const r = await guest(q, "vidysea-dev", ["visa"]);
    assert.ok(r.ids.includes("catalog-test_requirements"), `${q}: ${r.ids}`);
    assert.ok(!r.ids.includes("catalog-visa") && !/Visa/.test(r.ui.replace(/Visa Readiness/g, "")), `${q}: ${r.ids} ${r.ui}`);
  }
  for (const q of ["does the visa need IELTS?", "visa ke liye IELTS chahiye kya?"]) {
    const r = await guest(q, "vidysea-dev", ["visa"]);
    assert.ok(r.ids.includes("catalog-visa"), `${q}: ${r.ids}`);
  }
});
