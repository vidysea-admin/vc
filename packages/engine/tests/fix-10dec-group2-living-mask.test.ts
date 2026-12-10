// Group 2 (10 Dec, live 2015bd9d VY-G-125): "वहाँ रहने का खर्च कितना है?" reached the model as "वहाँ [NAME] का खर्च कितना है?": the subject-slot pass
// read the verbal noun "रहने" (living) as a person, so the model called the question unclear. Verbal nouns in the "X का / ka" slot name no one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { maskGuestIdentifiers } from "../src/student/classify.js";

test("VY-G-125: living / eating / studying verbal nouns are never masked as a name", () => {
  for (const q of ["वहाँ रहने का खर्च कितना है?", "रूस में रहने का खर्च कितना है?", "रहने का खर्च?", "खाने का खर्च कितना है?", "पढ़ने का खर्च कितना है?", "रहना कितना महंगा है?",
    "wahan rehne ka kharch kitna hai?", "rahne ka kharcha?", "khane ka kharch kitna hai?", "padhne ka kharch?"]) {
    const out = maskGuestIdentifiers(q);
    assert.ok(!out.masked.includes("[NAME]"), `${q} -> ${out.masked}`);
  }
});

test("VY-G-125 control: a real name in the same slot is still masked", () => {
  for (const q of ["Riya ka kharch kitna hai?", "Can Abhi become a doctor?", "राहुल का खर्च कितना है?"]) {
    assert.ok(maskGuestIdentifiers(q).masked.includes("[NAME]"), q);
  }
});

// VY-G-043 (10 Dec): "mere paas 20 lakh ka budget hai" went out as "20 [NAME] ka budget", so "aur 10 lakh me?" lost what was being compared.
test("VY-G-043: money units in the 'X ka' slot are never masked as a name", () => {
  for (const q of ["mere paas 20 lakh ka budget hai, kis desh me masters ho sakta hai?", "10 lac ka budget hai", "2 crore ka loan", "50 hazaar ka kharch", "50 hazar ka kharch",
    "मेरे पास 20 लाख का बजट है", "2 करोड़ का लोन", "50 हज़ार का खर्च", "50 हजार का खर्च", "1 lakh ki scholarship"]) {
    const out = maskGuestIdentifiers(q);
    assert.ok(!out.masked.includes("[NAME]"), `${q} -> ${out.masked}`);
  }
});

// Outcome: the follow-up reaches the model with the earlier place or budget, not a placeholder.
import { MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";
async function modelQuestion(text: string, context: { q: string; a: string }[]): Promise<string> {
  let seen = "";
  const judge: LlmProvider = { kind: "mock", model: "j", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T; } };
  const screen: LlmProvider = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "t" }) as T };
  const prov: LlmProvider = { kind: "mock", model: "p", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    if (req.skillName === "kb-general-guidance") seen = (req.input as { question: string }).question; return { answer: "ok", text: "ok" } as T; } };
  const d: StudentGraphDeps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: prov, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "", sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2000 } };
  await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev", context } as never);
  return seen;
}

test("VY-G-125 (graph): 'वहाँ रहने का खर्च' after Russia MBBS reaches the model with Russia and no placeholder", async () => {
  const q = await modelQuestion("वहाँ रहने का खर्च कितना है?", [{ q: "रूस से MBBS कैसे करें?", a: "रूस से एमबीबीएस के लिए नीट पास करना जरूरी है।" }]);
  assert.match(q, /Russia|रूस/u, q);
  assert.ok(!q.includes("[NAME]"), q);
});

test("VY-G-043 (graph): 'aur 10 lakh me?' carries the budget question unmasked", async () => {
  const q = await modelQuestion("aur 10 lakh me?", [{ q: "mere paas 20 lakh ka budget hai, kis desh me masters ho sakta hai?", a: "Germany ya France mein masters ho sakta hai." }]);
  assert.match(q, /20 lakh ka budget/u, q);
  assert.ok(!q.includes("[NAME]"), q);
});

// Review cycle 1 (10 Dec): names that are also words stay masked; more cost words, compounds and amount units keep their meaning.
test("group 2 review: name-like words stay masked (jane, khana, rehna, रहन, खाना, रहना)", () => {
  for (const q of ["Priya aur jane ko admission milega", "Can jane become a doctor?", "jane ka admission", "रहन को एडमिशन मिलेगा",
    "Can Lakh become a doctor?", "Jane ka kharch", "Class 12 K ka marks"]) {
    assert.ok(maskGuestIdentifiers(q).masked.includes("[NAME]"), q);
  }
});

test("group 2 review: cost words, compounds, capitals and amount units are kept", () => {
  for (const q of ["hostel ka kharch?", "Hostel ki fees", "tuition ka kharch", "living ka kharch", "रुपये का हिसाब", "पैसों का इंतज़ाम", "सैलरी का क्या?", "ट्यूशन का खर्च",
    "हॉस्टल का खर्च", "rupaye ka budget", "aur 10 lakh tak ka budget", "1 Crore ka budget", "रहने-खाने का खर्च", "आने-जाने का खर्च", "Khane peene ka kharch",
    "सीखने का खर्च", "Rehne ka kharcha kitna?", "Kharche ka hisaab", "kharche ka kya"]) {
    const out = maskGuestIdentifiers(q);
    assert.ok(!out.masked.includes("[NAME]"), `${q} -> ${out.masked}`);
  }
});
