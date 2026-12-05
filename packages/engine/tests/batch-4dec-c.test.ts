// Batch 4 Dec (c), from the PathLynks r26-r29 retests: PL-61/PL-43 (the model claims platform tools that do not exist), the stress opener
// ("Take a deep breath!") in front of VC's own check-in, and the Tele-MANAS sentence in English under a Hinglish reply.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, resolveGuestFollowUp, runStudentTurn, withoutPlatformClaims, type StudentGraphDeps } from "../src/student/graph.js";
import { PRODUCT_FIRST_LINE, STRESS_CHECK_IN_BY_LANG, TELE_MANAS_LINE, TELE_MANAS_LINE_HI_LATN, TELE_MANAS_LINE_HI } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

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

test("PL-61/PL-43: a sentence claiming the platform's own tools or pages is dropped from a model answer; the rest stays", () => {
  const cases: Array<[string, string]> = [
    ["Compare fees, rankings and job outcomes before you choose. You can use our platform's built-in comparison tools to easily compare universities.",
      "Compare fees, rankings and job outcomes before you choose."],
    ["Myers-Briggs is a popular personality test. You can explore these career assessment tools right here on our platform.",
      "Myers-Briggs is a popular personality test."],
    ["Canada has many scholarships for Indian students. Explore our platform's dedicated funding tools to find them.",
      "Canada has many scholarships for Indian students."],
    ["You can easily compare universities right here using our built-in comparison tools. Look at fees and rankings first.",
      "Look at fees and rankings first."],
    ["Design ke liye drawing aur creativity zaroori hai. Aap hamare platform par career exploration tools bhi dekh sakte hain.",
      "Design ke liye drawing aur creativity zaroori hai."],
    ["आर्किटेक्चर के लिए गणित और फिजिक्स ज़रूरी हैं। हमारे प्लेटफॉर्म पर करियर असेसमेंट टेस्ट भी उपलब्ध हैं।",
      "आर्किटेक्चर के लिए गणित और फिजिक्स ज़रूरी हैं।"],
    ["Scholarships vary by province. You can also explore funding options on this platform.", "Scholarships vary by province."],
  ];
  for (const [input, want] of cases) assert.equal(withoutPlatformClaims(input), want, input);
  for (const keep of [
    "Many students prepare right here in India before applying abroad.",
    "Online learning platforms offer short courses in data science.",
    "The official DAAD website lists scholarships for Germany.",
    "Public universities in Germany usually charge no tuition.\nMost ask for a semester contribution.",
  ]) assert.equal(withoutPlatformClaims(keep), keep, keep);
});

test("PL-61: a guest answer on either site never carries a made-up platform tool claim", async () => {
  for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) {
    const r = await guest("How should I compare universities abroad?",
      "Compare fees, rankings and job outcomes before you choose. You can use our platform's built-in comparison tools to easily compare universities.", partner);
    const m = r.message ?? "";
    assert.ok(m.includes("Compare fees, rankings and job outcomes"), `${partner}: ${m}`);
    assert.doesNotMatch(m, /our platform|built-in comparison/i, `${partner}: ${m}`);
  }
});

test("PL-61: the prompt no longer tells the model the platform has tools; it forbids claiming any", () => {
  assert.doesNotMatch(PRODUCT_FIRST_LINE, /This platform has its own tools/);
  assert.match(PRODUCT_FIRST_LINE, /never say that this platform, site or app has a tool, page, test or feature/i);
  assert.match(PRODUCT_FIRST_LINE, /do not send the student to other counselling, admission-consultant or application-help/i);
  assert.match(PRODUCT_FIRST_LINE, /embassies, DAAD, uni-assist, exam boards/);
});

test("r29 nit: a calming opener in front of VC's own check-in is dropped on a stress turn; the answer stays", async () => {
  const GERMANY = "Public universities in Germany usually charge no tuition, but most ask for a semester contribution of around 300 euros.";
  for (const opener of ["Take a deep breath! ", "Don't worry, ", "Relax. ", "First, take a deep breath. "]) {
    const r = await guest("I am stressed, which universities in Germany are good for MS?", `${opener}${GERMANY}`);
    const m = r.message ?? "";
    assert.ok(m.startsWith(STRESS_CHECK_IN_BY_LANG.en), m);
    assert.doesNotMatch(m, /deep breath|don't worry|relax/i, m);
    assert.ok(m.includes("Public universities in Germany") || m.includes("public universities in Germany"), m);
  }
  const hl = await guest("Mujhe bahut stress hai, MBBS ke liye kaunsa college best hai?",
    "Tension mat lo! MBBS ke liye AIIMS aur dusre government colleges sabse sasta aur accha option hote hain.");
  assert.doesNotMatch(hl.message ?? "", /tension mat lo/i, hl.message);
  assert.match(hl.message ?? "", /AIIMS/, hl.message);
});

test("r29 nit: a Hinglish stress reply ends with the Hinglish Tele-MANAS line; English stays English; Hindi keeps the vetted line and gloss", async () => {
  const hl = await guest("Mujhe bahut stress hai, MBBS ke liye kaunsa college best hai?",
    "MBBS ke liye AIIMS aur dusre government colleges sabse sasta aur accha option hote hain.");
  assert.ok((hl.message ?? "").endsWith(TELE_MANAS_LINE_HI_LATN), hl.message);
  assert.ok(!(hl.message ?? "").includes(TELE_MANAS_LINE), hl.message);
  const early = await guest("pareshan hoon", "unused");
  assert.ok((early.message ?? "").endsWith(TELE_MANAS_LINE_HI_LATN), early.message);
  const coping = await guest("exam stress kaise kam karein?", "unused");
  assert.ok((coping.message ?? "").endsWith(TELE_MANAS_LINE_HI_LATN), coping.message);
  const en = await guest("I feel very stressed about my exams", "unused");
  assert.ok((en.message ?? "").endsWith(TELE_MANAS_LINE), en.message);
  const hi = await guest("मुझे बहुत तनाव है", "unused");
  // B2-4 (5 Dec): the Hindi turn ends with the one Hindi helpline sentence (was the English line plus the gloss).
  assert.ok((hi.message ?? "").endsWith(TELE_MANAS_LINE_HI), hi.message);
  assert.equal((hi.message ?? "").split("14416").length - 1, 1, hi.message);
  assert.match(TELE_MANAS_LINE_HI_LATN, /14416/);
  assert.doesNotMatch(TELE_MANAS_LINE_HI_LATN, /[\u0900-\u097F]/);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// PL-53 (r21-r27, 5 of 12): guest follow-ups that resolved nothing went to the model bare ("Aur fees kitni lagti hai?").
const BIO = { q: "What careers are there in biology?", a: "Biology opens careers such as doctor, biotechnologist, microbiologist, geneticist and pharmacist." };
const ENG_MED = { q: "Engineering vs medical, which is better?", a: "Engineering takes four years for a B.Tech, while medical (MBBS) takes about five and a half years. Both have good scope." };
const ARCHI = { q: "How do I become an architect?", a: "To become an architect you take Physics and Maths in 11th and 12th, clear NATA or JEE Paper 2, and complete a five-year B.Arch." };

test("PL-53: a pick or pronoun follow-up after a single-topic question carries that question, never a word picked from the answer", () => {
  for (const q of ["What should I study in 11th for that one?", "isme salary kitni milti hai?", "How much does it cost?", "what about the fees?"]) {
    const out = resolveGuestFollowUp(q, [ARCHI]);
    assert.ok(out.startsWith(q), out);
    assert.ok(out.includes("How do I become an architect?"), `${q} -> ${out}`);
    assert.doesNotMatch(out, /about Physics/, out);
  }
});

test("PL-53: 'Aur fees kitni lagti hai?' and 'kaun sa better hai?' after a two-option comparison carry the comparison", () => {
  const fees = resolveGuestFollowUp("Aur fees kitni lagti hai?", [ENG_MED]);
  assert.ok(fees.includes("Engineering vs medical"), fees);
  const better = resolveGuestFollowUp("kaun sa better hai?", [ENG_MED]);
  assert.match(better, /comparing Engineering and Medical/i, better);
});

test("PL-53: list follow-ups keep the list carry; new questions and chit-chat are not touched", () => {
  assert.match(resolveGuestFollowUp("Which of those pays the most in India?", [BIO]), /\(among /);
  for (const q of ["Is IT a good career?", "Thank you, that helps", "What is the scope of law in India?", "Hi"]) {
    assert.equal(resolveGuestFollowUp(q, [ARCHI]), q, q);
  }
  assert.equal(resolveGuestFollowUp("Aur fees kitni lagti hai?", []), "Aur fees kitni lagti hai?");
});

test("PL-53: the carried question passes the guest redactor and is bounded", () => {
  const red = resolveGuestFollowUp("Aur fees kitni lagti hai?", [ARCHI], (s) => s.replace(/architect/gu, "[REDACTED]"));
  assert.ok(red.includes("[REDACTED]") && !red.includes("architect"), red);
  const long = { q: `How do I become an architect ${"and a designer ".repeat(30)}?`, a: ARCHI.a };
  const out = resolveGuestFollowUp("Aur fees kitni lagti hai?", [long]);
  assert.ok(out.length <= "Aur fees kitni lagti hai?".length + 200, String(out.length));
});

test("PL-53 end to end: the model question for a guest follow-up holds the earlier question (both sites)", async () => {
  for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) {
    const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
    const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: "Architecture fees vary by college." } as never } });
    const grounded = new MockGroundedAnswerer(async () => ({ text: "Architecture fees vary by college.", sources: [] }));
    const d: StudentGraphDeps = {
      kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
      recordGap: async () => undefined, countAnonymous: async () => undefined,
      careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded, guestPrivacyJudge: { provider: clearingJudge() },
    };
    await runStudentTurn(d, { mode: "anonymous", text: "Aur fees kitni lagti hai?", publicPartner: partner, context: [ARCHI] } as never);
    const sent = JSON.stringify([...provider.calls.map((c) => c.input), ...grounded.calls.map((c) => c)]);
    assert.match(sent, /architect/i, `${partner}: ${sent.slice(0, 600)}`);
  }
});

test("review 4 Dec: advice that starts like an opener stays; a new question after 'also' or 'and' is not tied to the earlier one", async () => {
  const { withoutCalmingOpener } = await import("../src/student/graph.js");
  for (const m of ["Relaxation techniques like yoga help. Try them.", "It's okay to take a gap year. Many students do."]) assert.equal(withoutCalmingOpener(m), m);
  assert.equal(withoutCalmingOpener("Take a deep breath first. Then list your exams."), "Then list your exams.");
  const ctx = [{ q: "How do I become an architect?", a: "Take Physics and Maths in 11th, then NATA and a B.Arch." }];
  for (const q of ["Also, what is UCAT?", "And you?", "What about me?"]) assert.equal(resolveGuestFollowUp(q, ctx), q, q);
  assert.equal(resolveGuestFollowUp("Aur fees?", [{ q: "Aur fees kitni?", a: "x" }]), "Aur fees?");
});
