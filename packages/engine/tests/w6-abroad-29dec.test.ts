// 29 Dec (w6-abroad): study-abroad answers that two graders held under 9. Offline, no model call, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const DAY = () => new Date("2026-12-17T12:00:00Z");
// A guest turn offline: the model answer (and the web answer, when given) are the given texts; the privacy judge says "general".
async function guest(text: string, answer: string, o: { web?: string; partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[] } = {}) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true } as never } });
  const grounded = new MockGroundedAnswerer(async () => ({ text: o.web ?? answer, sources: o.web ? [{ title: "Education in Ireland", url: "https://www.educationinireland.com/en/fees" }, { title: "Immigration", url: "https://www.irishimmigration.ie/students" }] : [] }));
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const d: StudentGraphDeps = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: DAY, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never, grounding: grounded, guestPrivacyJudge: { provider: judge } };
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "vidysea-dev", ...(o.context ? { context: o.context } : {}) } as never)).response;
}

test("T-01: the fixed Ireland master's estimate wins over a web answer that names tuition and a minimum-funds figure", async () => {
  const web = "Master's tuition for non-EU students in Ireland is €12,000 to €40,000 for 2025/26, with figures on each university's fees page. Immigration Service Delivery asks non-EEA students to show €10,000 for living costs on top of course fees.";
  for (const [q, re] of [
    ["Ireland masters cost for Indian students?", /€35,000–€67,000[\s\S]*€21,050–€27,050/u],
    ["Ireland me masters ka kharcha kitna hai?", /€35,000–€67,000[\s\S]*€21,050–€27,050/u],
    ["आयरलैंड में मास्टर्स का खर्च कितना है?", /€35,000–€67,000[\s\S]*€21,050–€27,050/u],
  ] as const) {
    const r = await guest(q, web, { web });
    assert.match(r.message!, re, q);
    assert.doesNotMatch(r.message!, /€10,000/u, q);
  }
});

test("T-01: Hinglish \"jaan na\" is written \"jaanna\"", async () => {
  const r = await guest("Ireland me masters ke baad kaam kar sakte hain kya?", "Haan, kaam kar sakte hain. Kya aapko course fees ya living costs ke baare mein kuch aur jaan na hai?");
  assert.doesNotMatch(r.message!, /jaan na/u);
  assert.match(r.message!, /jaanna hai/u);
});
