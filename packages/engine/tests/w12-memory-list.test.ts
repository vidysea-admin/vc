// 29 Dec 2026 (wave 12): the memory list says its source once per group; a repeated "show my results" from a guest is short; "why does the first one fit me?" stays on the fit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { guidanceHint, runStudentTurn, GUEST_OWN_DATA_SIGN_IN_TEXT, type StudentGraphDeps } from "../src/student/graph.js";
import { isStoredDataAsk, guestSignInCopy } from "../src/student/classify.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: "pathlynks" | "vidysea" | "student-confirmed" };
const AUTH = { role: "student" as const, studentId: "syn-stu-12", tenantId: "sandbox" };
const MANY: Fact[] = [
  { key: "extracurricular", value: "school robotics club", source: "student-confirmed" }, { key: "extracurricular", value: "coding club", source: "student-confirmed" },
  { key: "career_goal", value: "pilot", source: "student-confirmed" }, { key: "class", value: "12", source: "pathlynks" },
  { key: "extracurricular", value: "coding club", source: "student-confirmed" }, { key: "target_country", value: "Germany", source: "vidysea" },
  { key: "interest", value: "building drones", source: "student-confirmed" },
];
function signed(text: string, facts: Fact[], waiting?: { key: string; value: string }[], lang?: "hi-Latn" | "hi") {
  const d: StudentGraphDeps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false,
    ...(lang ? { detectLanguage: async () => ({ lang: lang === "hi" ? "hi" : "hi-Latn", script: lang === "hi" ? "devanagari" : "latin", confidence: 0.9, source: "model" }) } : {}) } as never;
  const input = { mode: "authenticated", auth: AUTH, threadId: "th", turnId: "tu", text, memory: { messages: [], facts, revision: "r1" }, ...(waiting ? { waitingFacts: waiting } : {}) };
  return runStudentTurn(d, input as never).then((out) => out.response.message ?? "");
}

test("memory list: one source line per group, same label on one line, same value once, groups in order chat / PathLynks / Vidysea", async () => {
  const msg = await signed("What do you remember about me so far?", MANY);
  assert.equal(msg, [
    "Here is what I remember about you.",
    "You confirmed these in chat:",
    "- Activity outside class: school robotics club; coding club",
    "- Career goal: pilot",
    "- Interest: building drones",
    "From your PathLynks profile:",
    "- Class / grade: 12",
    "From Vidysea:",
    "- Target country: Germany",
    "",
    "Items still waiting for your OK are under the \"What I remember\" button.",
  ].join("\n"));
});

test("memory list: a group with no line is not printed; the cap of 10 stays a cap on facts shown; the waiting line still drops what is saved", async () => {
  const only = await signed("What do you remember about me so far?", [{ key: "career_goal", value: "pilot", source: "pathlynks" }]);
  assert.doesNotMatch(only, /in chat|Vidysea:/u);
  assert.match(only, /From your PathLynks profile:\n- Career goal: pilot\n/u);
  const lots: Fact[] = Array.from({ length: 14 }, (_, i) => ({ key: "interest", value: `topic ${i}`, source: "student-confirmed" as const }));
  const msg = await signed("What do you remember about me so far?", lots);
  assert.equal(msg.match(/topic \d+/gu)?.length, 10, msg);
  const wait = await signed("What do you remember about me so far?", MANY, [{ key: "career_goal", value: "pilot" }, { key: "budget", value: "₹10 lakh" }]);
  assert.match(wait, /1 point waits for your OK: Budget: ₹10 lakh\./u, wait);
});

test("memory list: Hinglish and Hindi", async () => {
  const hl = await signed("mere baare mein kya kya yaad hai", MANY, undefined, "hi-Latn");
  assert.match(hl, /^Aapke baare mein mujhe yeh yaad hai\.\nAapne chat mein yeh confirm kiya:\n- .*\n[\s\S]*Aapki PathLynks profile se:\n- [^\n]*\nVidysea se:\n- /u, hl);
  assert.doesNotMatch(hl, /\(aap/u);
  const hi = await signed("मेरे बारे में क्या याद है", MANY, undefined, "hi");
  assert.match(hi, /^आपके बारे में मुझे यह याद है।\nआपने चैट में इनकी पुष्टि की:\n[\s\S]*आपकी PathLynks प्रोफ़ाइल से:\n- [^\n]*\nVidysea से:\n- /u, hi);
  assert.doesNotMatch(hi, /\(आप/u);
});

// ---- private results for a guest ----
async function guest(text: string, o: { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; lang?: "hi-Latn" | "hi" } = {}) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const d: StudentGraphDeps = { kb, provider: new MockProvider({ responses: { "kb-general-guidance": { answer: "Assessments show your interests and strengths in plain words.", inScope: true } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, guestPrivacyJudge: { provider: judge }, siteSearchTenants: ["vidysea-dev"] } as never;
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "pathlynks-preprod", ...(o.context ? { context: o.context } : {}) } as never)).response;
}
const chipAsks = (r: { ui?: unknown }): string[] => [...JSON.stringify(r.ui ?? []).matchAll(/"ask":"((?:[^"\\]|\\.)*)"/gu)].map((m) => JSON.parse(`"${m[1]}"`) as string);

test("guest results ask: the first time the text is as before; the second time it is short, with the place on PathLynks only, and the stream chip is replaced", async () => {
  const first = await guest("Show my results");
  assert.equal(first.message, GUEST_OWN_DATA_SIGN_IN_TEXT.en);
  assert.ok(chipAsks(first).some((a) => /stream/u.test(a)), "the first answer keeps its chips");
  const ctx = [{ q: "Show my results", a: first.message! }];
  const second = await guest("What did I score in my last assessment?", { context: ctx });
  assert.equal(second.message, "That also shows only after you sign in. After you sign in, any assessment results appear under \"Know Yourself\" on PathLynks. Until then, general questions about careers or studies are welcome here."); // 30 Dec (w19, T-04): the closing offer of general help, as the first answer has
  const asks = chipAsks(second);
  assert.ok(!asks.some((a) => /stream/iu.test(a)), asks.join("|"));
  assert.ok(asks.includes("What do the assessments tell me?"), asks.join("|"));
  const vid = await guest("Show my results", { partner: "vidysea-dev", context: ctx });
  assert.equal(vid.message, "That also shows only after you sign in. Until then, general questions about careers or studies are welcome here."); // 30 Dec (w19)
  assert.ok(!chipAsks(vid).some((a) => /stream/iu.test(a)));
});

test("guest results ask: Hinglish and Hindi repeats", async () => {
  const ctx = (a: string) => [{ q: "x", a }];
  const hl = guestSignInCopy({ text: "mere marks dikhao", publicPartner: "pathlynks-preprod", context: ctx(GUEST_OWN_DATA_SIGN_IN_TEXT["hi-Latn"]) }, false, "hi-Latn", true);
  assert.equal(hl, "Yeh bhi sign in ke baad hi dikhega. Sign in ke baad assessment ke koi bhi results PathLynks par \"Know Yourself\" mein dikhenge. Tab tak careers ya padhai ke general sawaalon par yahin baat ho sakti hai."); // 30 Dec (w19, T-04): closing offer added
  assert.equal(guestSignInCopy({ text: "mere marks dikhao", publicPartner: "vidysea-dev", context: ctx(GUEST_OWN_DATA_SIGN_IN_TEXT["hi-Latn"]) }, false, "hi-Latn", true), "Yeh bhi sign in ke baad hi dikhega. Tab tak careers ya padhai ke general sawaalon par yahin baat ho sakti hai.");
  assert.equal(guestSignInCopy({ text: "mere marks dikhao", publicPartner: "pathlynks-preprod", context: [] }, false, "hi-Latn", true), GUEST_OWN_DATA_SIGN_IN_TEXT["hi-Latn"]);
  const hi = guestSignInCopy({ text: "मेरे मार्क्स दिखाओ", publicPartner: "pathlynks-preprod", context: ctx(GUEST_OWN_DATA_SIGN_IN_TEXT.hi) }, false, "hi", true);
  assert.equal(hi, "यह भी साइन इन के बाद ही दिखेगा। साइन इन के बाद असेसमेंट के कोई भी नतीजे PathLynks पर \"Know Yourself\" में दिखेंगे। तब तक करियर या पढ़ाई के सामान्य सवालों पर यहीं बात हो सकती है।");
  // An answer that is not the private-results text does not make the next one short; nor does the saved-universities text.
  assert.equal(guestSignInCopy({ text: "show my results", publicPartner: "pathlynks-preprod", context: ctx("Assessments show your interests.") }, false, "en", true), GUEST_OWN_DATA_SIGN_IN_TEXT.en);
});

test("guest results ask: the new chips are not a private-data ask and get a real answer, not the private-results text", async () => {
  for (const [ask, lang] of [["What do the assessments tell me?", undefined], ["Assessments mujhe kya batate hain?", "hi-Latn"], ["असेसमेंट मुझे क्या बताते हैं?", "hi"]] as const) {
    assert.equal(isStoredDataAsk(ask), false, ask);
    const r = await guest(ask, lang ? { lang } : {});
    assert.notEqual(r.state, "sign_in_required", ask);
    for (const l of ["en", "hi-Latn", "hi"] as const) assert.notEqual(r.message, GUEST_OWN_DATA_SIGN_IN_TEXT[l], ask);
  }
});

// ---- the fit hint ----
test("the fit question's hint tells the model to explain from interests, activities, subjects and goal; a question that names Germany does not get it", () => {
  const RULE = /do not bring up a saved target country, degree level, budget or intake unless the student's message names it/u;
  for (const q of ["Why does the first one fit me?", "Why does that one suit me?"]) assert.match(guidanceHint(q), RULE, q);
  assert.doesNotMatch(guidanceHint("Why does the first one fit me in Germany?"), RULE);
});

test("the hint reaches the model on a signed-in turn", async () => {
  const seen: string[] = [];
  const inner = new MockProvider({ responses: { "kb-general-guidance": { answer: "Becoming a pilot fits you because it is the goal you named.", inScope: true } as never } });
  const provider = { kind: inner.kind, model: inner.model, generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(`${req.skillName}: ${String((req.input as { question?: string }).question ?? "")}`); return (req.skillName === "kb-answer" ? { claims: [] } : inner.generate(req)) as T; } } as LlmProvider;
  const d: StudentGraphDeps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const facts: Fact[] = [{ key: "career_goal", value: "pilot", source: "student-confirmed" }, { key: "target_country", value: "Germany", source: "student-confirmed" }, { key: "degree_level", value: "masters", source: "student-confirmed" }];
  await runStudentTurn(d, { mode: "authenticated", auth: AUTH, threadId: "th", turnId: "tu", text: "Why does the first one fit me?", memory: { messages: [{ role: "user", text: "Which careers match me best?" }, { role: "assistant", text: "Pilot and drone engineer." }], facts, revision: "r1" } } as never);
  assert.ok(seen.some((q) => /do not bring up a saved target country/u.test(q)), `${seen.length} calls: ${seen.join("\n---\n").slice(0, 600)}`);
});

test("29 Dec (w12, review): a fit question that speaks of money or a degree keeps the saved budget; a plain one does not", async () => {
  const { careersOnlyHint } = await import("../src/student/graph.js");
  for (const q of ["why does the first one fit me?", "Why does this suit me?", "pehla wala mere liye kyun sahi hai?"]) assert.match(careersOnlyHint(q), /do not bring up a saved target country/u, q);
  for (const q of ["Why does the first one fit my budget?", "why do these fit me given my fees limit", "Why does the first one fit me and what will it cost?", "why does it fit me, I have 5 lakh", "Why does an MBA suit me?"]) assert.doesNotMatch(careersOnlyHint(q), /do not bring up a saved/u, q);
});

test("29 Dec (w12, review): the short repeat needs the full line at the start of an earlier answer, not a line that only quotes it", async () => {
  const { ownDataTextGiven, GUEST_OWN_DATA_SIGN_IN_TEXT } = await import("../src/student/lang.js");
  const full = GUEST_OWN_DATA_SIGN_IN_TEXT.en;
  assert.equal(ownDataTextGiven([{ q: "show my results", a: full }]), true);
  assert.equal(ownDataTextGiven([{ q: "show my results", a: `${full}\n\nMore below.` }]), true);
  assert.equal(ownDataTextGiven([{ q: "x", a: `Note: ${full}` }]), false);
  assert.equal(ownDataTextGiven(undefined), false);
});
