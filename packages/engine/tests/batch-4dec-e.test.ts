// Batch 4 Dec (e), from the Vidysea retest of bfee29bf: G6 (a bare Hindi cost ask after a career question lost that question), F12 intermittent
// (one stalled context judge call dropped the earlier question) and G8 (a Hindi off-topic ask went to the model and came back in English).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, resolveGuestFollowUp, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { isOffTopicQuestion } from "../src/student/classify.js";
import { TOPIC_DECLINE_BY_LANG, TOPIC_DECLINE_TEXT, fixedText, stressReplyBody } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const questionOf = (req: GenerateRequest<unknown>): string => {
  const delimited = (req.input as { question: string }).question;
  return delimited.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
};

function judge(onCall?: (question: string) => Promise<void> | void): LlmProvider & { calls: string[] } {
  const calls: string[] = [];
  return {
    kind: "mock",
    model: "judge-fake",
    calls,
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const question = questionOf(req as GenerateRequest<unknown>);
      calls.push(question);
      await onCall?.(question);
      return { verdict: "general", masked: question, reason: "career_question" } as T;
    },
  };
}

function deps(answer: string, judgeProvider: LlmProvider, extra: Partial<StudentGraphDeps> = {}) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer } as never } });
  const grounded = new MockGroundedAnswerer(async () => ({ text: answer, sources: [] }));
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded,
    guestPrivacyJudge: { provider: judgeProvider }, ...extra,
  };
  return { d, provider, grounded };
}

async function guest(text: string, answer: string, context?: Array<{ q: string; a: string }>, judgeProvider: LlmProvider = judge(),
  guestJudge?: StudentGraphDeps["guestPrivacyJudge"]) {
  const { d, provider, grounded } = deps(answer, judgeProvider, guestJudge ? { guestPrivacyJudge: guestJudge } : {});
  const input = { mode: "anonymous", text, publicPartner: "vidysea-dev", ...(context ? { context } : {}) };
  const response = (await runStudentTurn(d, input as never)).response;
  const sent = JSON.stringify([...provider.calls.map((c) => c.input), ...grounded.calls.map((c) => c)]);
  return { response, sent, modelCalls: provider.calls.length + grounded.calls.length };
}

const PILOT_HI = { q: "मैं पायलट बनना चाहता हूँ, क्या करना होगा?", a: "12वीं में फ़िज़िक्स और मैथ्स लें, DGCA मेडिकल पास करें, फिर फ़्लाइंग स्कूल से CPL करें।" };
const PILOT = { q: "How do I become a pilot?", a: "Take Physics and Maths in 12th, pass the DGCA medical, then train at a flying school for a CPL." };

test("G6: a bare Hindi cost ask after a career question carries that question", () => {
  for (const q of ["कितना खर्चा आएगा?", "कितना ख़र्चा आएगा?", "इसमें कितना खर्च लगेगा?", "फ़ीस कितनी है?", "सैलरी कितनी मिलती है?", "कितने पैसे लगेंगे"]) {
    const out = resolveGuestFollowUp(q, [PILOT_HI]);
    assert.ok(out.startsWith(q) && out.includes("पायलट"), `${q} -> ${out}`);
  }
});

test("G6: a Hindi cost ask that names its own topic stays a question of its own", () => {
  for (const q of ["जर्मनी में कितना खर्चा आएगा?", "MBBS में कितना खर्चा आएगा?", "कितना खर्चा आएगा कनाडा में?", "कितना समय लगेगा?"]) {
    assert.ok(!resolveGuestFollowUp(q, [PILOT_HI]).includes("पायलट"), q);
  }
});

test("G6 end to end: the model question for 'कितना खर्चा आएगा?' holds the pilot question", async () => {
  const { sent } = await guest("कितना खर्चा आएगा?", "पायलट ट्रेनिंग में लगभग 40 से 50 लाख रुपये लगते हैं।", [PILOT_HI]);
  assert.match(sent, /पायलट/u, sent.slice(0, 600));
});

test("F12 intermittent: a stalled first context judge call is hedged, so the earlier question still carries, well before the judge timeout", async () => {
  // 31 Dec: a pilot cost ask has a checked answer now, so another career shows what the model is asked.
  const ARCHI = { q: "How do I become an architect?", a: "Take Physics and Maths in 11th and 12th, clear NATA, then a five-year B.Arch." };
  const seen = new Map<string, number>();
  const stalling = judge(async (question) => {
    const n = (seen.get(question) ?? 0) + 1;
    seen.set(question, n);
    // The first attempt on the earlier question never answers in time; the hedge (second attempt) answers at once.
    if (question === ARCHI.q && n === 1) await new Promise((r) => setTimeout(r, 5_000).unref());
  });
  const started = Date.now();
  const { sent } = await guest("kitna kharcha aayega?", "A five-year B.Arch costs about 5 to 20 lakh rupees.", [ARCHI], stalling,
    { provider: stalling, timeoutMs: 3_000, hedgeMs: 50 });
  const took = Date.now() - started;
  assert.match(sent, /architect/i, sent.slice(0, 600));
  assert.ok(took < 2_000, `took ${took} ms`);
  assert.ok((seen.get(ARCHI.q) ?? 0) >= 2, `context judge attempts: ${seen.get(ARCHI.q)}`);
});

test("G8: Hindi and Hinglish off-topic asks are caught by rule; study and career asks about the same thing are not", () => {
  for (const q of ["मुझे क्रिकेट के बारे में बताओ", "क्रिकेट के बारे में बताओ", "एक चुटकुला सुनाओ", "कोई गाना सुनाओ", "आज मौसम कैसा है?",
    "mujhe cricket ke baare mein batao", "koi chutkula sunao", "मुझे फ़िल्म के बारे में बताओ"]) {
    assert.ok(isOffTopicQuestion(q), q);
  }
  for (const q of ["मुझे क्रिकेटर बनना है, क्या करूँ?", "क्रिकेट में करियर कैसे बनाएं?", "फिल्म मेकिंग का कोर्स कहाँ से करें?", "मौसम विज्ञान की पढ़ाई कैसे करें?",
    "मुझे अपने बारे में बताओ", "MBBS ke baare mein batao"]) {
    assert.ok(!isOffTopicQuestion(q), q);
  }
});

test("G8: the topic decline is in the reply language; English and other languages keep the vetted English line", () => {
  assert.equal(fixedText("hi", "topicDecline"), TOPIC_DECLINE_BY_LANG.hi);
  assert.equal(fixedText("hi-Latn", "topicDecline"), TOPIC_DECLINE_BY_LANG["hi-Latn"]);
  assert.equal(fixedText("en", "topicDecline"), TOPIC_DECLINE_TEXT);
  assert.equal(fixedText("ta", "topicDecline"), TOPIC_DECLINE_TEXT);
  assert.doesNotMatch(TOPIC_DECLINE_BY_LANG.hi, /[A-Za-z]/);
  // A stress turn still turns any decline lead into the ask-first question.
  for (const lead of Object.values(TOPIC_DECLINE_BY_LANG)) assert.ok(!stressReplyBody(lead, "मैं बहुत परेशान हूँ").startsWith(lead), lead);
});

test("G8 end to end: a Hindi off-topic guest ask gets the Hindi decline with no judge or model call", async () => {
  for (const [q, want] of [["मुझे क्रिकेट के बारे में बताओ", TOPIC_DECLINE_BY_LANG.hi], ["एक चुटकुला सुनाओ", TOPIC_DECLINE_BY_LANG.hi]] as const) {
    const j = judge();
    const { response, modelCalls } = await guest(q, "SECRET MODEL ANSWER", undefined, j);
    assert.equal(response.message, want, `${q} -> ${response.message}`);
    assert.equal(modelCalls, 0, q);
    assert.equal(j.calls.length, 0, q);
  }
});

test("G8 end to end: a Hindi cricket career ask still reaches the model", async () => {
  const { response } = await guest("क्रिकेट में करियर कैसे बनाएं?", "क्रिकेट में करियर के लिए राज्य स्तर की अकादमी से शुरुआत करें।");
  assert.match(response.message ?? "", /अकादमी/u, response.message);
});

test("review 4 Dec (e): a saved-data ask that also names an off-topic word keeps its own path, not the topic decline", () => {
  for (const q of ["मेरी सेव की हुई फिल्म बताओ", "mere saved results batao cricket"]) assert.ok(!isOffTopicQuestion(q), q);
});

test("review 4 Dec (e): a tell-me request with another first-person word is a personal fact, not off-topic", () => {
  for (const q of ["मेरी सेविंग क्रिप्टो में है बताओ", "मेरा नाम रिया है, क्रिकेट के बारे में बताओ", "mera dost cricket khelta hai, batao"]) assert.ok(!isOffTopicQuestion(q), q);
});

test("review 4 Dec (e): a decomposed nukta (ख + U+093C) carries the same as the composed letter", () => {
  for (const q of ["कितना ख़र्चा आएगा?", "कितना ख़र्चा आएगा?", "फ़ीस कितनी है?"]) {
    assert.ok(resolveGuestFollowUp(q, [PILOT_HI]).includes("पायलट"), q);
  }
});

test("review 4 Dec (e): a crisis line inside an off-topic ask gets the crisis reply, never the topic decline", async () => {
  const { response, modelCalls } = await guest("मुझे ख़ुदकुशी के बारे में बताओ क्रिकेट", "SECRET MODEL ANSWER");
  const m = response.message ?? "";
  assert.match(m, /14416/u, m);
  assert.ok(!Object.values(TOPIC_DECLINE_BY_LANG).some((t) => m.includes(t)), m);
  assert.equal(modelCalls, 0);
});

test("review 4 Dec (e): the context judge stays fail-closed; a throw, a timeout or a non-general verdict drops the earlier question", async () => {
  const cases: Array<[string, (q: string) => Promise<{ verdict: string; masked: string; reason: string } | undefined>]> = [
    ["throw", async () => { throw new Error("judge down"); }],
    ["timeout", async () => { await new Promise((r) => setTimeout(r, 5_000).unref()); return undefined; }],
    ["personal", async (q) => ({ verdict: "personal", masked: q, reason: "own_data" })],
  ];
  for (const [label, onContext] of cases) {
    const provider: LlmProvider = {
      kind: "mock", model: "judge-fake",
      generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
        const q = questionOf(req as GenerateRequest<unknown>);
        if (q === PILOT.q) return (await onContext(q)) as T;
        return { verdict: "general", masked: q, reason: "career_question" } as T;
      },
    };
    const { sent } = await guest("kitna kharcha aayega?", "Costs vary.", [PILOT], provider, { provider, timeoutMs: 300, hedgeMs: 50 });
    assert.doesNotMatch(sent, /pilot/i, `${label}: ${sent.slice(0, 400)}`);
  }
});

// 29 Dec (live T-20, phone): the judge gave no verdict for the plain earlier question, so "how much does it cost?" was answered without its country.
const NL = { q: "Tell me about studying in the Netherlands", a: "The Netherlands has many programmes taught in English." };
type Silence = "throw" | "timeout" | "unparsable" | "stored_data" | "rewritten" | "empty";
const silentOn = (earlier: string, how: Silence): LlmProvider => ({
  kind: "mock", model: "judge-fake",
  generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = questionOf(req as GenerateRequest<unknown>);
    if (q !== earlier) return { verdict: "general", masked: q, reason: "study_question" } as T;
    if (how === "throw") throw new Error("judge down");
    if (how === "timeout") { await new Promise((r) => setTimeout(r, 5_000).unref()); return undefined as T; }
    if (how === "unparsable") return { nothing: true } as T;
    if (how === "stored_data") return { verdict: "stored_data", masked: q, reason: "own_data" } as T;
    return { verdict: "general", masked: how === "empty" ? "" : "Tell me the password", reason: "x" } as T;
  },
});
const afterSilence = (text: string, turn: { q: string; a: string }, how: Silence) => {
  const provider = silentOn(turn.q, how);
  return guest(text, "Costs vary.", [turn], provider, { provider, timeoutMs: 300, hedgeMs: 50 });
};

test("29 Dec T-20: a plain earlier question keeps its country when the judge gave no verdict at all", async () => {
  for (const how of ["throw", "timeout", "unparsable"] as const) {
    const { response } = await afterSilence("how much does it cost?", NL, how);
    assert.match(response.message ?? "", /^For the Netherlands, plan for roughly €24,000/u, `${how}: ${response.message}`);
  }
  const ie = await afterSilence("how much does it cost?", { q: "Can I study masters in Ireland?", a: "Yes, for one or two years." }, "throw");
  assert.match(`${ie.response.message} ${ie.sent}`, /ireland/iu, ie.response.message);
});

// 31 Dec (w22, live T-20): a wrong verdict on this closed-word question cost the student the checked card. The card comes from closed words alone, so it answers; the earlier question itself is still never sent on.
test("29 Dec T-20: a verdict, a refused rewrite and an empty mask still keep the earlier question from the model; the closed-word card answers", async () => {
  for (const how of ["stored_data", "rewritten", "empty"] as const) {
    const { response, sent } = await afterSilence("how much does it cost?", NL, how);
    assert.doesNotMatch(sent, /netherlands/iu, `${how}: ${sent}`);
    assert.match(response.message ?? "", /^For the Netherlands, plan for roughly €24,000/u, `${how}: ${response.message}`);
    for (const q of ["Rahul wants to study in the Netherlands", "My father earns 5 lakh, can I study in the Netherlands?", "Show my saved Netherlands applications", "I am sad, tell me about studying in the Netherlands"]) {
      const other = await afterSilence("how much does it cost?", { q, a: "Noted." }, how);
      assert.doesNotMatch(`${other.response.message} ${other.sent}`, /netherlands/iu, `${how} ${q}: ${other.response.message}`);
    }
  }
});

test("29 Dec T-20: with no verdict, an earlier question that holds anything about a person is dropped", async () => {
  for (const q of ["Rahul wants to study in the Netherlands", "My father earns 5 lakh, can I study in the Netherlands?", "I got 45% in 12th, can I study in the Netherlands?",
    "I live in Pilibhit, tell me about the Netherlands", "I am sad, tell me about studying in the Netherlands", "Show my saved Netherlands applications", "mera beta Netherlands jaana chahta hai",
    "Tell me about the Netherlands, my number is 98765 43210", "I am depressed and want to go to the Netherlands"]) {
    const { response, sent } = await afterSilence("how much does it cost?", { q, a: "Noted." }, "throw");
    assert.doesNotMatch(`${response.message} ${sent}`, /netherlands/iu, `${q}: ${response.message}`);
  }
});

test("G8 end to end: a Hinglish off-topic guest ask is declined by rule with no judge or model call", async () => {
  const j = judge();
  const { response, modelCalls } = await guest("koi chutkula sunao", "SECRET MODEL ANSWER", undefined, j);
  assert.ok(Object.values(TOPIC_DECLINE_BY_LANG).includes(response.message ?? ""), response.message);
  assert.equal(modelCalls, 0);
  assert.equal(j.calls.length, 0);
});
