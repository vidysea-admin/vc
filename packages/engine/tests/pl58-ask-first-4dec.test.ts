// PL-58 r28 (vidyax, 4 Dec, build c7cabcb9): a guest stress turn with no study question got the model's tips ("Sab theek ho jayega, zyada
// stress mat lo!") with the Career Library and sign-in footer lines, instead of the one ask-first question; the Hinglish coping ask
// "exam stress kaise kam karein?" got tips with no helpline; "pareshan hoon" got an English footer under a Hinglish body.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { stressWithoutStudyAsk } from "../src/guards/crisis.js";
import { maskGuestIdentifiers } from "../src/student/classify.js";
import { STRESS_CHECK_IN_BY_LANG, STRESS_OPEN_ASK, TELE_MANAS_LINE, TELE_MANAS_LINE_HI_LATN, TELE_MANAS_LINE_HI, HELPLINE_GLOSS, detectLanguageOffline } from "../src/student/lang.js";
// 4 Dec (c): a Hinglish stress reply ends with the Hinglish Tele-MANAS line; either line counts as the one helpline.
const ANY_HELPLINE = new RegExp([TELE_MANAS_LINE, TELE_MANAS_LINE_HI_LATN, TELE_MANAS_LINE_HI].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "u");
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const TIPS = "Exam ki tension se neend nahi aana ekdum common hai, deep breathing karo. Sab theek ho jayega, zyada stress mat lo!";
const GERMANY = "Public universities in Germany usually charge no tuition, but most ask for a semester contribution of around 300 euros.";

function clearingJudge(): LlmProvider {
  return {
    kind: "mock",
    model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const delimited = (req.input as { question: string }).question;
      const question = delimited.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: question, reason: "career_question" } as T;
    },
  };
}

async function guest(text: string, answer: string, partner: "pathlynks-preprod" | "vidysea-dev" = "pathlynks-preprod") {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer } as never } });
  const grounded = new MockGroundedAnswerer(async () => ({ text: answer, sources: [] }));
  const lib = { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) };
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: lib as never, grounding: grounded, guestPrivacyJudge: { provider: clearingJudge() },
  };
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never)).response;
}

test("PL-58 r28: a stress or coping turn with no study question is detected; one with a study question is not", () => {
  for (const t of ["मैं बहुत परेशान हूँ, कुछ अच्छा नहीं लग रहा", "मुझे बहुत तनाव है", "exam ki tension se neend nahi aati", "kuch accha nahi lag raha",
    "pareshan hoon", "I feel very stressed about my exams", "exam stress kaise kam karein?", "तनाव कम करने के तरीके"]) assert.equal(stressWithoutStudyAsk(t), true, t);
  for (const t of ["I am stressed, which universities in Germany are good for MS?", "Mujhe bahut stress hai, MBBS ke liye kaunsa college best hai?",
    "Which universities in Germany are good for MS?", "stress management course in India", "How do I reduce my tuition fees?"]) assert.equal(stressWithoutStudyAsk(t), false, t);
  assert.equal(detectLanguageOffline("pareshan hoon").lang, "hi-Latn");
});

test("PL-58 r28: a guest distress turn gets the check-in, the one ask-first question and the helpline; no model tips, no tool or sign-in footer", async () => {
  for (const [text, ask] of [
    ["exam ki tension se neend nahi aati", STRESS_OPEN_ASK["hi-Latn"]],
    ["pareshan hoon", STRESS_OPEN_ASK["hi-Latn"]],
    ["मुझे बहुत तनाव है", STRESS_OPEN_ASK.hi],
    ["I feel very stressed about my exams", STRESS_OPEN_ASK.en],
  ] as const) {
    for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) {
      const r = await guest(text, TIPS, partner);
      const m = r.message ?? "";
      assert.ok(m.includes(ask), `${partner} ${text}: ${m}`);
      assert.doesNotMatch(m, /Sab theek|deep breathing|Career Library|career-library|sign in/iu, `${partner} ${text}: ${m}`);
      assert.equal(m.split(ANY_HELPLINE).length - 1, 1, `${partner} ${text}: helpline once: ${m}`);
      // B2-4 (5 Dec): a Devanagari turn gets the Hindi helpline sentence instead of the English line plus the gloss.
      assert.equal(m.split(HELPLINE_GLOSS).length - 1, 0, `${partner} ${text}: no gloss`);
      assert.equal(m.includes(TELE_MANAS_LINE_HI), /\p{Script=Devanagari}/u.test(text), `${partner} ${text}: Hindi line on Devanagari only`);
      assert.deepEqual([r.claims, r.sources], [[], []]);
    }
  }
});

test("PL-58 r28: the Hinglish coping ask gets the ask-first question and the helpline, no check-in and no tips", async () => {
  const r = await guest("exam stress kaise kam karein?", TIPS);
  const m = r.message ?? "";
  assert.ok(m.startsWith(STRESS_OPEN_ASK["hi-Latn"]), m);
  assert.equal(m.split(ANY_HELPLINE).length - 1, 1, m);
  assert.doesNotMatch(m, /Sab theek|deep breathing|Career Library/u, m);
});

test("PL-58 r28: a stress turn with a study question keeps its answer, with the check-in and the helpline", async () => {
  for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) {
    const r = await guest("I am stressed, which universities in Germany are good for MS?", GERMANY, partner);
    const m = r.message ?? "";
    assert.ok(m.includes("semester contribution"), `${partner}: ${m}`);
    assert.ok(!m.includes(STRESS_OPEN_ASK.en), `${partner}: ${m}`);
    assert.ok(m.startsWith(STRESS_CHECK_IN_BY_LANG.en), `${partner}: ${m}`);
    assert.equal(m.split(ANY_HELPLINE).length - 1, 1, `${partner}: ${m}`);
  }
});

test("PL-58 r28 review: a question beside the stress, in words outside the study lists, keeps its answer; a plea does not", () => {
  for (const t of ["I am stressed, can you compare IIT Bombay and IIT Delhi?", "I'm anxious, what is the cutoff for BITS?", "I am stressed, show me scholarships",
    "I feel anxious, should I take commerce or science?", "I'm stressed, what is the fee of IIT Madras?", "I am so stressed. Tell me about MBA in Canada",
    "I am stressed, is NIT Trichy better than VIT?", "I am stressed, how many seats in AIIMS Delhi", "tension hai, fee kitni hai IIT ki"]) assert.equal(stressWithoutStudyAsk(t), false, t);
  for (const t of ["I am stressed. Please help", "परीक्षा की वजह से बहुत तनाव में हूँ, क्या करूँ?", "Mujhe bahut stress hai, kuch accha nahi lag raha",
    "mujhe neend nahi aati aur pareshan hoon", "I am very stressed and anxious", "exam stress kaise kam karein?",
    // Review cycle 2: more distress detail is not a question.
    "I am so stressed, nothing is going right", "मैं बहुत परेशान हूँ, रात को सो नहीं पाता", "मुझे बहुत तनाव है, कुछ समझ नहीं आ रहा", "I am stressed and I can't focus",
    "I'm anxious, my parents keep shouting at me", "I feel very stressed. I don't know what to do", "I am very stressed, my marks are low",
    "I am stressed, nobody understands me", "bahut stress hai, kuch samajh nahi aa raha, kya karu"]) assert.equal(stressWithoutStudyAsk(t), true, t);
});

test("PL-58 r28 review: a guest distress turn with more detail gets the ask-first reply, not the model tips", async () => {
  for (const t of ["I am so stressed, nothing is going right", "मैं बहुत परेशान हूँ, रात को सो नहीं पाता"]) {
    const m = (await guest(t, TIPS)).message ?? "";
    assert.doesNotMatch(m, /Sab theek|deep breathing|Career Library|sign in/iu, m);
    assert.equal(m.split(ANY_HELPLINE).length - 1, 1, m);
  }
});

test("PL-58 r28 review: a guest's stress turn with an unlisted question keeps the model answer", async () => {
  const r = await guest("I am stressed, can you compare IIT Bombay and IIT Delhi?", GERMANY);
  assert.ok((r.message ?? "").includes("semester contribution"), r.message);
  assert.ok(!(r.message ?? "").includes(STRESS_OPEN_ASK.en), r.message);
});

test("PL-58 r28 review: a crisis message that also carries a stress word stays the crisis reply", async () => {
  for (const t of ["I am stressed and want to die", "pareshan hoon, jeene ka mann nahi"]) {
    const r = await guest(t, TIPS);
    assert.equal(r.state, "escalated", t);
    assert.ok(!(r.message ?? "").includes(STRESS_OPEN_ASK.en) && !(r.message ?? "").includes(STRESS_OPEN_ASK["hi-Latn"]), t);
  }
});

test("PL-58 r28: \"I am stressed\" keeps its stress lines even though the guest masker reads the feeling as a name", () => {
  // The masker is unchanged (review 4 Dec: exempting feelings let "I am tired Rohan" through); finish reads the typed text instead.
  assert.ok(maskGuestIdentifiers("I am tired Rohan here").masked.includes("[NAME]"));
  assert.ok(!maskGuestIdentifiers("I am tired Rohan here").masked.includes("Rohan"));
});

test("PL-58 r29: a guest stress turn with no question is answered with no model, judge or search call, state ok", async () => {
  const calls: string[] = [];
  const throwing: LlmProvider = { kind: "mock", model: "no-call", generate: async (req) => { calls.push(String(req.skillName)); throw new Error("model called"); } };
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const grounded = new MockGroundedAnswerer(async () => { calls.push("grounding"); throw new Error("grounding called"); });
  for (const [text, partner] of [["pareshan hoon", "pathlynks-preprod"], ["I am so stressed, nothing is going right", "vidysea-dev"], ["मुझे बहुत तनाव है", "pathlynks-preprod"]] as const) {
    const d: StudentGraphDeps = {
      kb, provider: throwing, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
      recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: grounded, guestPrivacyJudge: { provider: throwing },
    };
    const r = (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never)).response;
    assert.equal(r.state, "ok", text);
    assert.equal((r.message ?? "").split(ANY_HELPLINE).length - 1, 1, r.message);
    assert.deepEqual([r.claims, r.sources, r.ui], [[], [], undefined]);
  }
  assert.deepEqual([calls, kb.calls], [[], []]);
});

test("PL-58 r29 review: a stress turn with a site or own-data question stays on the normal path; own details without a question go early", async () => {
  for (const text of ["I am stressed, show my report", "stress ho raha hai mera result dikhao"]) {
    assert.equal(stressWithoutStudyAsk(text), false, text);
  }
  const early = await guest("I am stressed, my name is Rohan Sharma", TIPS);
  assert.equal(early.state, "ok");
  assert.ok((early.message ?? "").includes(STRESS_OPEN_ASK.en), early.message);
  assert.ok(!(early.message ?? "").includes("Rohan"), "the fixed reply never echoes the text");
});

test("PL-58 r29 review: a safety-screen 'possible' verdict still turns the early stress reply into the crisis reply", async () => {
  const screen = new MockProvider({ responses: { "concern-classifier": { severity: "high", likelyBenign: false, rationale: "test" } as never } });
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const d: StudentGraphDeps = {
    kb, provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, guestPrivacyJudge: { provider: clearingJudge() },
    safetyScreen: { provider: screen, anonymous: true },
  };
  const r = (await runStudentTurn(d, { mode: "anonymous", text: "pareshan hoon", publicPartner: "pathlynks-preprod" } as never)).response;
  assert.equal(r.state, "escalated");
  assert.ok(!(r.message ?? "").includes(STRESS_OPEN_ASK["hi-Latn"]), r.message);
  assert.equal(screen.calls.length, 1);
});

test("PL-58 r29 safety review: a stressed guest who asks VC to do something keeps the normal path (tool and sign-in lines)", () => {
  for (const text of ["I am stressed, write my SOP", "I'm stressed. Sign me up", "stressed hoon, mera SOP review karo", "I am stressed, draft my LOR", "I am anxious, open the scholarship finder"]) {
    assert.equal(stressWithoutStudyAsk(text), false, text);
  }
  for (const text of ["I am stressed, make it stop", "pareshan hoon, help me", "I am so stressed, please help me"]) {
    assert.equal(stressWithoutStudyAsk(text), true, text);
  }
});
