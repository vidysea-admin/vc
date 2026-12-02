// Answer-quality batch (2 Dec, PathLynks r19): a judged PathLynks guest question reached the web and the KB rebuilt from topic words only, so
// "What does a chartered accountant do?" was answered as "how to become an accountant", and a question with no topic word ("How do I write a
// statement of purpose?") as "career options". A question the guest-privacy judge has masked now goes on as that masked text (after the same
// redaction floor), as it already does for Vidysea guests. With no judge verdict, the topic-only rebuild stays the fail-closed fallback.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

function fakeJudge(reply: (question: string) => unknown) {
  const provider: LlmProvider = {
    kind: "mock",
    model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const delimited = (req.input as { question: string }).question;
      const question = delimited.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return (await reply(question)) as T;
    },
  };
  return provider;
}
const general = () => fakeJudge((q) => ({ verdict: "general", masked: q, reason: "career_question" }));
const GROUNDED = { text: "A chartered accountant audits accounts, files taxes and advises companies on money.", sources: [{ title: "icai.org", url: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/AAA" }] };

async function plGuest(text: string, judge: LlmProvider | null = general()) {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: { "kb-general-guidance": { answer: "A chartered accountant audits accounts." } as never } });
  const grounded = new MockGroundedAnswerer(async () => GROUNDED);
  const lib = { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) };
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: lib as never, grounding: grounded, ...(judge ? { guestPrivacyJudge: { provider: judge } } : {}),
  };
  const out = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never);
  const web = grounded.calls.map((c) => c.question);
  const kbArgs = kb.calls.map((c) => JSON.stringify(c.arg));
  const model = provider.calls.filter((c) => c.skillName === "kb-general-guidance").map((c) => JSON.stringify(c.input));
  return { out, web, kbArgs, outbound: [...kbArgs, ...web, ...model] };
}

test("judged PathLynks guest: the web and the KB get the guest's own (masked) question, not a topic bag", async () => {
  const ca = await plGuest("What does a chartered accountant do?");
  assert.ok(ca.web.some((q) => q.startsWith("What does a chartered accountant do?")), ca.web.join(" | "));
  assert.ok(ca.kbArgs.some((a) => a.includes("What does a chartered accountant do?")), ca.kbArgs.join(" | "));
  assert.match(ca.out.response.message ?? "", /^A chartered accountant audits/u);

  const sop = await plGuest("How do I write a statement of purpose?");
  assert.ok(sop.web.some((q) => q.startsWith("How do I write a statement of purpose?")), sop.web.join(" | "));
  assert.ok(!sop.outbound.some((o) => o === "career options" || o === '"career options"'), sop.outbound.join(" | "));

  const de = await plGuest("Is a German degree valued in India?");
  assert.ok(de.web.some((q) => q.startsWith("Is a German degree valued in India?")), de.web.join(" | "));
});

test("judged PathLynks guest: what the judge masked stays masked, and the regex floor still removes what the judge missed", async () => {
  const masked = await plGuest("Can Abhi become a doctor?", fakeJudge(() => ({ verdict: "general", masked: "Can [NAME] become a doctor?", reason: "masked_name" })));
  assert.ok(!masked.outbound.some((o) => o.includes("Abhi")), masked.outbound.join(" | "));
  assert.ok(masked.web.some((q) => q.includes("become a doctor")), masked.web.join(" | "));

  const phone = await plGuest("call me on 9876543210, what does a chartered accountant do?");
  assert.ok(!phone.outbound.some((o) => o.includes("9876543210")), phone.outbound.join(" | "));
  const mail = await plGuest("mail me at someone@example.com, what does a chartered accountant do?");
  assert.ok(!mail.outbound.some((o) => o.includes("someone@example.com")), mail.outbound.join(" | "));
});

test("no judge verdict: the PathLynks fallback keeps the topic-only rebuild (fail closed)", async () => {
  // Review A: the ask must reach the answer path without a judge, or the check is vacuous. This one passes the fallback whitelist.
  const q = "What are the career options after 12th science?";
  const judgedRun = await plGuest(q);
  assert.ok(judgedRun.web.some((o) => o.startsWith(q)), "judged: the guest's own wording");
  const down = fakeJudge(() => { throw new Error("judge down"); });
  for (const judge of [down, null]) {
    const r = await plGuest(q, judge);
    assert.equal(r.out.response.state, "ok");
    assert.ok(r.web.length > 0 && r.kbArgs.length > 0, "reached the web and the KB");
    assert.ok(!r.outbound.some((o) => /What are/u.test(o)), r.outbound.join(" | "));
    assert.ok(r.web.some((o) => /career options/u.test(o)), "topic-only rebuild");
  }
});

test("judged turn: a name the judge missed is still removed by the regex floor before anything goes out", async () => {
  const r = await plGuest("Can Abhi become a doctor?", fakeJudge((q) => ({ verdict: "general", masked: q, reason: "career_question" })));
  assert.ok(r.web.length > 0, "the turn was answered");
  assert.ok(!r.outbound.some((o) => o.includes("Abhi")), r.outbound.join(" | "));
});
