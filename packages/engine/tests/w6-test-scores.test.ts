// 29 Dec 2026 (wave 6, unit "after"): "What are my test scores?" on Vidysea is answered from the signed `test_scores` fact. Made-up data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn, UNDERSTAND_MODE_ENV, type StudentGraphDeps } from "../src/student/graph.js";
import { isOwnTestScoresAsk, ownTestScoresReply } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const deps = (): StudentGraphDeps => ({
  kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
  hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
  detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.9, source: "model" }),
}) as never;
const ask = (text: string, facts: { key: string; value: string; source: "vidysea" | "pathlynks" }[], empty?: string[]) =>
  runStudentTurn(deps(), {
    mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text,
    memory: { revision: "r", facts, messages: [{ role: "user", text: "Open my test scores" }, { role: "assistant", text: "Test Scores is in your Vidysea account." }] },
    ...(empty ? { emptyVidyseaLists: empty } : {}),
  } as never);
void UNDERSTAND_MODE_ENV;

const ROWS = "IELTS 7.5 (status: taken, taken: 2026-03-02); TOEFL 98 (status: planned, planned: 2027-01-10)";
test("test scores: the signed list is shown with the page button, and the saved turn carries a receipt not the rows", async () => {
  for (const [text, lang] of [["What are my test scores?", "en"], ["mere test scores kya hain", "hinglish"], ["मेरे टेस्ट स्कोर क्या हैं", "hi"]] as const) {
    const out = await ask(text, [{ key: "test_scores", value: ROWS, source: "vidysea" }]);
    const m = out.response.message ?? "";
    assert.match(m, /IELTS 7\.5/u, `${lang}: ${m}`);
    assert.match(m, /TOEFL 98/u);
    assert.doesNotMatch(m, /can't see|general knowledge|bachelor/iu);
    assert.match(m, /\/student\/test-score/u, "the page button");
    assert.equal((out as { livePortalResult?: string }).livePortalResult ?? (out as { result?: { livePortalResult?: string } }).result?.livePortalResult, "vidysea_list");
  }
});

test("test scores: none saved is said only when the profile proved the list empty; an absent key is 'could not read'", async () => {
  const none = await ask("What are my test scores?", [], ["test_scores"]);
  assert.match(none.response.message ?? "", /No test score is saved/u);
  const unread = await ask("What are my test scores?", []);
  assert.match(unread.response.message ?? "", /could not read your test scores/u);
  assert.doesNotMatch(unread.response.message ?? "", /No test score is saved/u);
});

test("test scores: only the plain look at the own list fires; uses of a score, other scores and a second record do not", () => {
  for (const t of ["What are my test scores?", "show my IELTS score", "Show me my IELTS", "do I have any test scores saved", "my test scores please", "mere test scores dikhao", "mere test scores kya hain", "mera IELTS score kitna hai", "मेरे स्कोर बताओ", "मेरे टेस्ट स्कोर क्या हैं", "मेरा IELTS स्कोर बताओ", "मेरा आईईएलटीएस स्कोर क्या है"]) assert.equal(isOwnTestScoresAsk(t), true, t);
  for (const t of ["What IELTS score do I need for Canada?", "how can I improve my IELTS score", "book my IELTS test", "what are test scores", "Which universities accept my IELTS score?", "is my IELTS score enough for Leeds", "my IELTS score is 7, what now",
    "what is my budget and my test score", "what are my aptitude scores", "mere board marks kya hain", "mera score kaafi hai kya", "what are my IELTS requirements", "my quiz score kya hai", "मेरा IELTS स्कोर कम है, क्या कनाडा के लिए काफी है", "मेरा IELTS स्कोर कितना चाहिए"]) assert.equal(isOwnTestScoresAsk(t), false, t);
  assert.equal(ownTestScoresReply([{ key: "test_scores", value: "x https://evil.example", source: "vidysea" }], undefined, "en").shown, false);
});

test("test scores: the rows keep the shape partners.ts builds, and a shown reply sets the live receipt (vidysea-dev is the only Vidysea tenant)", async () => {
  const live = "IELTS 7.5 (status: taken, taken: 2026-03-02); TOEFL 98 (status: planned, planned: 2027-01-10)";
  const r = ownTestScoresReply([{ key: "test_scores", value: live, source: "vidysea" }], undefined, "en");
  assert.equal(r.shown, true);
  assert.deepEqual(r.body.split("\n").slice(1, 3), ["- IELTS 7.5 — status: taken, taken: 2026-03-02", "- TOEFL 98 — status: planned, planned: 2027-01-10"]);
  const out = await runStudentTurn(deps(), { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text: "What are my test scores?",
    memory: { revision: "r", facts: [{ key: "test_scores", value: live, source: "vidysea" }], messages: [] } } as never);
  assert.match(out.response.message ?? "", /IELTS 7\.5/u);
  assert.equal((out as { result?: { livePortalResult?: string } }).result?.livePortalResult ?? (out as { livePortalResult?: string }).livePortalResult, "vidysea_list");
});
