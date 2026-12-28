// 28 Dec (unit "map"): the four platform questions reach the student through the real turn, for a guest and a signed-in student, with no model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const HOSTS = ["dev-new.vidysea.com", "preprodpathlynks.vidysea.com"];
function deps(): { d: StudentGraphDeps; provider: MockProvider } {
  const provider = new MockProvider({ responses: {} });
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: "x", sources: [] })),
  };
  return { d, provider };
}
const guest = async (text: string, partner: "vidysea-dev" | "pathlynks-preprod") => {
  const { d, provider } = deps();
  const out = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
  return { out, msg: out.response.message ?? "", calls: provider.calls.length };
};
const signed = async (text: string, tenantId: "vidysea-dev" | "pathlynks-preprod") => {
  const { d, provider } = deps();
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-map", tenantId }, threadId: "t", turnId: "r", text, memory: { revision: "r1", messages: [], facts: [] } } as never);
  return { out, msg: out.response.message ?? "", calls: provider.calls.length };
};
const linksStayOnApprovedHosts = (msg: string): void => { for (const u of msg.match(/https?:\/\/[^\s)]+/gu) ?? []) assert.ok(HOSTS.includes(new URL(u).host), u); };

test("guest on both sites: what can I do here, before X, difference, where", async () => {
  for (const [partner, asks] of [
    ["vidysea-dev", ["What can I do here?", "What should I do before the Offers page?", "What is the difference between College Compare and Course Compare?", "Where can I find the Offer Comparison page?"]],
    ["pathlynks-preprod", ["What can I do here?", "What should I do before Subject Selection?", "Difference between My Matches and Career Library page", "Know Yourself page kahan hai?"]],
  ] as const) for (const text of asks) {
    const r = await guest(text, partner);
    assert.ok(r.msg.length > 20 && /https?:\/\//.test(r.msg), `${text}: ${r.msg}`);
    assert.ok(r.out.response.sources.length > 0, text);
    linksStayOnApprovedHosts(r.msg);
    assert.equal(r.calls, 0, `${text} makes no model call`);
    // a page that needs an account says so to a guest
    for (const line of r.msg.split("\n")) if (/Offers|Offer Comparison|Application Status|My Matches|Subject Selection|Know Yourself/.test(line) && /https?:\/\//.test(line)) assert.match(line, /sign[ -]?in/i, line);
  }
});

test("signed in on both sites: the same four questions, with links and no sign-in note", async () => {
  for (const [tenant, asks] of [
    ["vidysea-dev", ["What can I do here?", "What should I do before the Offers page?", "What is the difference between College Compare and Course Compare?", "Where can I find the Offer Comparison page?"]],
    ["pathlynks-preprod", ["What can I do here?", "What should I do before Subject Selection?", "Difference between My Matches and Career Library page", "Know Yourself page kahan hai?"]],
  ] as const) for (const text of asks) {
    const r = await signed(text, tenant);
    assert.match(r.msg, /https?:\/\//, text);
    assert.doesNotMatch(r.msg, /after sign-in/i, text);
    linksStayOnApprovedHosts(r.msg);
    assert.equal(r.calls, 0, text);
  }
});

test("a general question is not taken for a platform question", async () => {
  const r = await guest("What is the difference between MBA and MS?", "vidysea-dev");
  assert.doesNotMatch(r.msg, /are two different pages/);
});
