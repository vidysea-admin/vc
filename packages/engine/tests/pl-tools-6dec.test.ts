// 6 Dec (PathLynks retest on e2613cb1, PL-56/PL-57): PathLynks guest answers carried no tool link unless the judge picked one, because the
// intent table had an empty PathLynks column. "Besides engineering what can I study after 12th?", "मुझे कंप्यूटर में रुचि है, 10वीं के बाद
// क्या करूँ?" and the follow-up "Okay, what should I do first?" (after "I have no clarity about my career") all went out with no link.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { barePageSources, intentToolsFor, intentToolsForTurn } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const PL = "pathlynks-preprod";
const ids = (text: string, partner = PL) => intentToolsFor(text, partner).map((t) => t.id);

test("PathLynks: career and stream asks get the Career Discovery quiz and the Career Library (English, Hinglish, Hindi)", () => {
  for (const q of ["besides engineering what can I study after 12th?", "How do I become a pilot?", "I have no clarity about my career", "मुझे कंप्यूटर में रुचि है, 10वीं के बाद क्या करूँ?", "12th ke baad kya karu?", "Engineering vs medical, which is better?"]) {
    assert.deepEqual(ids(q), ["discover", "career_library"], q);
  }
});

test("PathLynks: asks with no PathLynks tool still get none (no Vidysea tool leaks onto PathLynks)", () => {
  for (const q of ["kitni fees lagegi?", "What IELTS score do I need for Canada?", "Compare TU Munich and RWTH Aachen", "How long does the Canada student visa take?", "Tell me a joke"]) {
    assert.deepEqual(ids(q), [], q);
  }
});

test("a 'what should I do first' follow-up takes the tools of the earlier question, on both sites", () => {
  const ctx = (q: string) => [{ q, a: "earlier answer" }];
  const turn = (text: string, partner: string, c?: { q: string; a: string }[]) => intentToolsForTurn(text, partner, c).map((t) => t.id);
  for (const f of ["Okay, what should I do first?", "Where do I start?", "what next?", "Pehle kya karu?", "ab aage kya karna chahiye?", "पहले क्या करूँ?", "शुरुआत कहाँ से करूँ?"]) {
    assert.deepEqual(turn(f, PL, ctx("I have no clarity about my career")), ["discover", "career_library"], f);
  }
  assert.deepEqual(turn("What should I do first?", "vidysea-dev", ctx("Where can I find scholarships for the UK?")), ["scholarship_finder", "loan_estimator"]);
  // No earlier turn, or an earlier turn with no intent: nothing.
  assert.deepEqual(turn("Okay, what should I do first?", PL), []);
  assert.deepEqual(turn("Okay, what should I do first?", PL, ctx("hello")), []);
  // A turn with its own intent keeps it; the earlier question is not read.
  assert.deepEqual(turn("How do I become a pilot?", "vidysea-dev", ctx("Where can I find scholarships?")), ["vidysea_discover", "vidysea_career_library"]);
  // Only the closed next-step phrases carry: a plain thanks or an unrelated short turn does not.
  for (const f of ["thanks", "ok", "tell me a joke", "what is your name?"]) assert.deepEqual(turn(f, PL, ctx("I have no clarity about my career")), [], f);
});

function fakeJudge(): LlmProvider {
  return {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const delimited = (req.input as { question: string }).question;
      const question = delimited.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: question, reason: "career_question" } as T;
    },
  };
}

async function plGuest(text: string, context?: { q: string; a: string }[]) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: "First, list the subjects you enjoy and try a short interest quiz." } as never } });
  const grounded = new MockGroundedAnswerer(async () => ({ text: "", sources: [] }));
  const lib = { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) };
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: lib as never, grounding: grounded, guestPrivacyJudge: { provider: fakeJudge() },
  };
  return (await runStudentTurn(d, { mode: "anonymous", text, publicPartner: PL, invite: false, ...(context ? { context } : {}) } as never)).response;
}

test("live shape: a PathLynks guest's career answer and its 'what should I do first' follow-up both name the quiz link", async () => {
  const first = await plGuest("मुझे कंप्यूटर में रुचि है, 10वीं के बाद क्या करूँ?");
  assert.match(first.message ?? "", /\/discover/u, first.message);
  const follow = await plGuest("Okay, what should I do first?", [{ q: "I have no clarity about my career", a: "It is normal to feel confused." }]);
  assert.match(follow.message ?? "", /\/discover/u, follow.message);
  assert.ok(follow.sources.some((s) => /\/discover$/u.test(s.url ?? "")), JSON.stringify(follow.sources));
});

test("with invites on, PathLynks tool lines sit above the sign-in invite, and the Career Library the invite names is not repeated", async () => {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: "Try listing the subjects you enjoy." } as never } });
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "", sources: [] })), guestPrivacyJudge: { provider: fakeJudge() },
  };
  const r = (await runStudentTurn(d, { mode: "anonymous", text: "How do I become a pilot?", publicPartner: PL } as never)).response;
  const m = r.message ?? "";
  assert.match(m, /sign in\.$/u, m);
  assert.ok(m.indexOf("/discover") < m.indexOf("free to use: /career-library"), m);
  assert.equal(m.match(/career-library/gu)?.length, 1, m);
});

test("r36 (13 Dec): a page the PathLynks guest reply names only by its bare path is also a source, so the widget can show it as a link", async () => {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const deps = (answer: string): StudentGraphDeps => ({
    kb, provider: new MockProvider({ responses: { "kb-general-guidance": { answer } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "", sources: [] })), guestPrivacyJudge: { provider: fakeJudge() },
  });
  const urls = (r: { sources: { url?: string }[] }) => r.sources.map((s) => s.url ?? "");
  // The live r35 shape: the answer ends with the invite "Career Library is free to use: /career-library" and no Career Library source.
  const ca = (await runStudentTurn(deps("Clear the CA Foundation, then Intermediate, then Final."), { mode: "anonymous", text: "How do I become a chartered accountant?", publicPartner: PL } as never)).response;
  assert.match(ca.message ?? "", /free to use: \/career-library/u, ca.message);
  const lib = urls(ca).filter((u) => /\/career-library$/u.test(u));
  assert.equal(lib.length, 1, JSON.stringify(ca.sources));
  assert.ok(lib[0]!.startsWith("https://"), lib[0]);
  // Every bare page path the reply text shows has its source, and no address is listed twice.
  for (const m of (ca.message ?? "").matchAll(/(?:^|[\s(:])(\/(?:career-library|discover))(?=$|[\s).,?!;:])/gmu)) assert.ok(urls(ca).some((u) => u.endsWith(m[1]!)), m[1]);
  assert.equal(new Set(urls(ca)).size, ca.sources.length, JSON.stringify(ca.sources));
  // The added page does not change what the turn is: same state and same cards as before the page was added.
  const off = (await runStudentTurn(deps("Clear the CA Foundation, then Intermediate, then Final."), { mode: "anonymous", text: "How do I become a chartered accountant?", publicPartner: PL, invite: false } as never)).response;
  assert.equal(ca.state, off.state);
  // No card is made for the added page (it is not a tool pick): the only card is the quiz the tool line names.
  assert.ok(!JSON.stringify(ca.ui ?? null).includes("career-library"), JSON.stringify(ca.ui));
  // A Vidysea guest reply never gets a PathLynks page added, and a reply that names no page gets nothing.
  const vd = (await runStudentTurn(deps("Clear the CA Foundation, then Intermediate, then Final. See /career-library."), { mode: "anonymous", text: "How do I become a chartered accountant?", publicPartner: "vidysea-dev" } as never)).response;
  assert.ok(!vd.sources.some((s) => /^pathlynks-page-/u.test(s.id)), JSON.stringify(vd.sources));
  assert.ok(!off.sources.some((s) => /^pathlynks-page-/u.test(s.id)) || /\/career-library|\/discover/u.test(off.message ?? ""), JSON.stringify(off.sources));
});

test("review A nit: a bare path before a Devanagari full stop or a colon counts as naming the page; a longer path or another site does not", async () => {
  const { toolNamedIn, catalogTool } = await import("../src/tools/catalog.js");
  const lib = catalogTool("career_library")!;
  assert.equal(toolNamedIn("देखें /career-library।", lib), true);
  assert.equal(toolNamedIn("see /career-library: free", lib), true);
  assert.equal(toolNamedIn("see /career-library-old", lib), false);
  assert.equal(toolNamedIn("see https://other.example/career-library", lib), false);
});

test("review B nit: a sign-in-only tool with the invite on gives one sign-in sentence, not two", async () => {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: "Check the university's own funding page and government schemes." } as never } });
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "", sources: [] })), guestPrivacyJudge: { provider: fakeJudge() },
  };
  const r = (await runStudentTurn(d, { mode: "anonymous", text: "Where can I find scholarships for the UK?", publicPartner: "vidysea-dev" } as never)).response;
  const m = r.message ?? "";
  assert.match(m, /scholarship/iu, m);
  assert.equal(m.match(/sign in/giu)?.length ?? 0, 1, m);
});

test("live shape on abd624b1 (invite off): the Hindi self ask comes whole in Hindi, and the first-step follow-up after a long career answer names the quiz", async () => {
  const self = await plGuest("नमस्ते, आप क्या कर सकते हैं?");
  assert.doesNotMatch(self.message ?? "", /I'm the Virtual Counsellor/u, self.message);
  const follow = await plGuest("Okay, what should I do first?", [{ q: "I have no clarity about my career", a: "It is totally normal to feel confused about your career at first. You can start by exploring your favorite subjects, talking to a counsellor, or taking an aptitude test to find what fits your interests best.\n\nYou can also use these on PathLynks:\nCareer Discovery Quiz: Answer five quick questions to see the career areas that fit how you like to work. https://preprodpathlynks.vidysea.com/discover" }]);
  assert.match(follow.message ?? "", /\/discover/u, follow.message);
});

test("24 Dec (T-05): the page a Hindi reply names is titled in Hindi with its English name; an English reply keeps the English title", () => {
  const title = (text: string) => barePageSources(text, [], "pathlynks-preprod").map((s) => s.title);
  assert.deepEqual(title("आप यहाँ करियर देख सकते हैं: /career-library"), ["करियर लाइब्रेरी (Career Library)"]);
  assert.deepEqual(title("You can look at careers here: /career-library"), ["Career Library"]);
});
