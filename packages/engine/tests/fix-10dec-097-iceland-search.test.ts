// VY-G-097 (10 Dec): "show me bachelor programmes in marine archaeology in Iceland" got a generic answer, no site search and no hostAction:
// Iceland was not a known destination. The live site search (10 Dec, read-only) lists 0 archaeology programmes in Iceland and 5 Bachelor
// programmes there. The reply must say honestly that none is listed and offer the nearest listed options, with no invented list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, singleDestination, type StudentGraphDeps } from "../src/student/graph.js";
import { siteSearchFor } from "../src/tools/navigate.js";
import { maskGuestIdentifiers } from "../src/student/classify.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const Q = "show me bachelor programmes in marine archaeology in Iceland";
const EXACT = "https://dev-new.vidysea.com/search?q=Bachelor%20marine%20archaeology%20programmes%20in%20Iceland&countries=Iceland&degree_level=Bachelor";
const NEAR = "https://dev-new.vidysea.com/search?q=Bachelor%20programmes%20in%20Iceland&countries=Iceland&degree_level=Bachelor";
const EMPTY = { data: { total: 0, universities: [] } };
const ICELAND = { data: { total: 5, universities: [
  { name: "Agricultural University of Iceland (AUI)", courses: [{ course_name: "Bachelor of Science in Environmental Science" }] },
  { name: "University of Akureyri", city: "Akureyri", courses: [{ course_name: "Bachelor of Arts in Psychology" }] },
  { name: "Reykjavík University (RU)", city: "Reykjavík", courses: [{ course_name: "Bachelor of Science in Business Administration" }] },
] } };
const INVENTED = "Iceland offers a Bachelor in Marine Archaeology at the University of Iceland and Hólar University.";

function world(bodies: Record<string, unknown>) {
  const seen = { searches: [] as string[], model: 0 };
  const judge: LlmProvider = { kind: "mock", model: "judge", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "general", masked: q, reason: "career_question" } as T;
  } };
  const screen: LlmProvider = { kind: "mock", model: "screen", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: INVENTED } as never } });
  const gen = provider.generate.bind(provider);
  provider.generate = (async (req: GenerateRequest<unknown>) => { seen.model++; return gen(req); }) as typeof provider.generate;
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: INVENTED, sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
    siteSearchTenants: ["vidysea-dev"],
    siteSearch: { search: async (s) => { seen.searches.push(s.url); if (!(s.url in bodies)) throw new Error("unexpected " + s.url); return bodies[s.url]; } },
  };
  return { seen, ask: (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never) };
}

test("097: Iceland (and other missing destinations) is one destination, and the ask builds the Iceland Bachelor search", () => {
  assert.equal(singleDestination(Q), "iceland");
  for (const [q, c] of [["masters in Estonia", "estonia"], ["bachelor in Greece", "greece"], ["MBBS in Kyrgyzstan", "kyrgyzstan"], ["study in Hong Kong", "hong kong"], ["आइसलैंड में पढ़ाई", "iceland"]] as const) {
    assert.equal(singleDestination(q), c, q);
  }
  assert.equal(siteSearchFor(Q, singleDestination(Q))?.url, EXACT);
  assert.equal(singleDestination("Iceland or Norway for masters"), undefined, "two places stay a comparison");
  assert.equal(singleDestination("Bachelor engineering programmes at University of New Mexico, USA"), "usa", "New Mexico is a US state");
  assert.equal(singleDestination("masters in Mexico"), "mexico");
  assert.equal(siteSearchFor("archaeology in Iceland", "iceland", { nearest: true }), undefined, "no level: no nearest search");
});

test("097: no listed programme for the field -> an honest fixed reply naming the nearest listed options, no invented list, page opens on them", async () => {
  const { ask, seen } = world({ [EXACT]: EMPTY, [NEAR]: ICELAND });
  const out = await ask(Q);
  assert.deepEqual(seen.searches, [EXACT, NEAR]);
  const msg = out.response.message ?? "";
  assert.match(msg, /^Vidysea search lists no Bachelor marine archaeology programmes in Iceland\./);
  assert.match(msg, /nearest[\s\S]*5[\s\S]*Bachelor programmes in Iceland[\s\S]*Environmental Science, Agricultural University of Iceland/);
  assert.doesNotMatch(msg, /Hólar|Marine Archaeology at/, "the model's invented list never shows");
  assert.equal(out.response.hostAction?.url, NEAR);
  assert.ok(out.response.sources.some((s) => s.url === NEAR));
});

test("097: Hinglish and Hindi replies get the same honest line in their language", async () => {
  const w = world({ [EXACT]: EMPTY, [NEAR]: ICELAND });
  const hl = await w.ask("mujhe Iceland me marine archaeology ka bachelor course dikhao");
  assert.deepEqual(w.seen.searches, [EXACT, NEAR], "the subject before 'ka' is not masked as a name");
  assert.match(hl.response.message ?? "", /nahi mile|nahi mila/);
  assert.equal(hl.response.hostAction?.url, NEAR);
});

test("097: both searches empty, or the nearest search fails -> the turn goes on as before (no claim about the site)", async () => {
  for (const bodies of [{ [EXACT]: EMPTY, [NEAR]: EMPTY }, { [EXACT]: EMPTY }]) {
    const out = await world(bodies).ask(Q);
    assert.doesNotMatch(out.response.message ?? "", /Vidysea search lists no/);
  }
});

test("097: a failed field search is not read as 'none listed'", async () => {
  const out = await world({ [NEAR]: ICELAND }).ask(Q);
  assert.doesNotMatch(out.response.message ?? "", /lists no/);
});

test("097: a study subject before 'ka' is never masked as a name; a real name still is", () => {
  for (const sub of ["archaeology", "anthropology", "geology", "philosophy"]) {
    assert.equal(maskGuestIdentifiers(`mujhe Germany me ${sub} ka course dikhao`).masked, `mujhe Germany me ${sub} ka course dikhao`, sub);
  }
  assert.match(maskGuestIdentifiers("Rahul ka course Germany me").masked, /\[NAME\]/);
});
