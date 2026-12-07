// 7 Dec 2026 (Umesh): a stress line with a course question gets ONE reply: the check-in, a short question about the stress, the course
// answer and Tele-MANAS 14416. "बहुत तनाव है, बारहवीं के बाद कौन सा कोर्स करूँ?" got no check-in and no helpline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { concernStudyAsk, crisisGuard, stressSignal, stressWithoutStudyAsk } from "../src/guards/crisis.js";
import { STRESS_CHECK_IN_BY_LANG, STRESS_SIDE_ASK, STRESS_OPEN_ASK } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const HI_Q = "बहुत तनाव है, बारहवीं के बाद कौन सा कोर्स करूँ?";
const HI_A = "बारहवीं के बाद आप अपनी स्ट्रीम के हिसाब से बीए, बीकॉम, बीएससी या कोई प्रोफेशनल कोर्स चुन सकते हैं।";
const EN_A = "Public universities in Germany usually charge no tuition, but most ask for a semester contribution of around 300 euros.";

function clearingJudge(): LlmProvider {
  return {
    kind: "mock",
    model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const delimited = (req.input as { question: string }).question;
      return { verdict: "general", masked: delimited.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question" } as T;
    },
  };
}
async function guest(text: string, answer: string) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer } as never } });
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: answer, sources: [] })), guestPrivacyJudge: { provider: clearingJudge() },
  };
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never)).response;
}

test("a stress line that opens the message, then a question, is a stress signal; a question about a course's stress is not", () => {
  for (const t of [HI_Q, "मुझे बहुत तनाव है, बारहवीं के बाद क्या करूँ?", "bahut tanav hai, 12th ke baad kaunsa course karu?", "bahut stress hai. 12th ke baad kya karu?"]) {
    assert.equal(crisisGuard(t).level, "none", t);
    assert.ok(stressSignal(t), t);
    assert.ok(!stressWithoutStudyAsk(t), t);
  }
  for (const t of ["क्या इस कोर्स में बहुत तनाव है?", "is course mein bahut tanav hai kya?", "बहुत तनाव वाला कोर्स कौन सा है?"]) assert.ok(!stressSignal(t), t);
});

test("Hindi: one reply with the check-in, the stress question, the course answer and 14416 once", async () => {
  const m = (await guest(HI_Q, HI_A)).message ?? "";
  assert.ok(m.startsWith(STRESS_CHECK_IN_BY_LANG.hi), m);
  assert.ok(m.includes(STRESS_SIDE_ASK.hi), m);
  assert.ok(m.includes("बीकॉम"), m);
  assert.equal(m.split("14416").length - 1, 1, m);
  assert.ok(!m.includes(STRESS_OPEN_ASK.hi), m);
});

test("English: the same shape, the question in English", async () => {
  const m = (await guest("I am stressed, which universities in Germany are good for MS?", EN_A)).message ?? "";
  assert.ok(m.startsWith(`${STRESS_CHECK_IN_BY_LANG.en} ${STRESS_SIDE_ASK.en}`), m);
  assert.ok(m.includes("semester contribution"), m);
  assert.equal(m.split("14416").length - 1, 1, m);
});

test("a stress line with no question keeps the one ask-first reply, with no second question", async () => {
  const m = (await guest("मुझे बहुत तनाव है", HI_A)).message ?? "";
  assert.ok(m.includes(STRESS_OPEN_ASK.hi), m);
  assert.ok(!m.includes(STRESS_SIDE_ASK.hi), m);
});

test("the Hinglish 'tension' line with a class and a course question is asked first, not given the full fixed message", () => {
  for (const t of ["bahut tension hai, 12th ke baad kaunsa course karu?", "bahut tension hai, 10th ke baad kaunsi stream lu?"]) {
    assert.equal(crisisGuard(t).level, "concern", t);
    assert.ok(concernStudyAsk(t), t);
  }
});
