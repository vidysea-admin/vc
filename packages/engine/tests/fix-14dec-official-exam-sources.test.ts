// 14 Dec (w14-official-sources): a tester saw a third-party blog and a forum as the only sources for exam dates (dMAT, actuarial exams, APS, GMAT).
// Study-abroad exam facts: forums are dropped from the shown sources; for a named exam/body the official site ranks first and is hinted to the web
// call; with no source at all the reply gives that body's official link plus the Vidysea counselling packages page. Never on crisis or stress turns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { examBodiesIn, EXAM_BODIES } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Web = { text: string; sources: { url: string; title: string }[] };

function world(web: Web, modelText = "The next sitting is in March.") {
  const seen: string[] = [];
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const grounding = new MockGroundedAnswerer(async (req: { question: string }) => { seen.push(req.question); return web; });
  const provider = { kind: "mock", model: "m", generate: async <T,>(): Promise<T> => ({ answer: modelText, inScope: true }) as T } as LlmProvider;
  const d = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    grounding, guestPrivacyJudge: { provider: judge },
  } as unknown as StudentGraphDeps;
  const run = (text: string, partner: "vidysea-dev" | "pathlynks-preprod" = "vidysea-dev") =>
    runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
  return { run, seen };
}
const urls = (out: { response: { sources?: { url?: string }[] } }) => (out.response.sources ?? []).map((s) => s.url ?? "");
const msg = (out: { response: { message?: string } }) => out.response.message ?? "";
const TXT = "The TestAS and dMAT sittings are listed on the official page. Check the registration window there before you book.";

test("map: closed exam names resolve; unmapped topics and unrelated words do not", () => {
  assert.deepEqual(examBodiesIn("what is the registration date for dmat").map((b) => b.id), ["gast"]);
  assert.deepEqual(examBodiesIn("APS certificate dates for India").map((b) => b.id), ["aps"]);
  assert.deepEqual(examBodiesIn("GMAT dates in March").map((b) => b.id), ["gmat"]);
  assert.ok(examBodiesIn("exams for actuaries").length >= 1);
  assert.deepEqual(examBodiesIn("best colleges for BBA in Canada"), []);
  assert.deepEqual(examBodiesIn("how is the weather in Berlin"), []);
  for (const b of EXAM_BODIES) assert.ok(b.link.startsWith("https://") && b.domains.length > 0, b.id);
});

test("forum dropped: a forum source never shows; a blog stays", async () => {
  const w = world({ text: TXT, sources: [{ url: "https://www.reddit.com/r/x/comments/1", title: "reddit.com" }, { url: "https://studyblog.example.org/a", title: "studyblog.example.org" }] });
  const out = await w.run("which colleges in Canada have good placements");
  assert.ok(!urls(out).some((u) => u.includes("reddit.com")), JSON.stringify(out.response.sources));
  assert.ok(urls(out).includes("https://studyblog.example.org/a"));
});

test("official ranked first, and the web call is hinted with the official domain", async () => {
  const w = world({ text: TXT, sources: [
    { url: "https://msingermany.com/dmat-dates", title: "msingermany.com" },
    { url: "https://www.gast.de/en/dmat-dates", title: "gast.de" },
    { url: "https://www.quora.com/q", title: "quora.com" },
  ] });
  const out = await w.run("what is the registration date for dmat");

  assert.equal(urls(out)[0], "https://www.gast.de/en/dmat-dates", JSON.stringify(out.response.sources));
  assert.ok(!urls(out).some((u) => u.includes("quora.com")));
  assert.ok(w.seen.some((q) => /gast\.de/.test(q)), w.seen.join(" | "));
});

test("only a forum came back + mapped exam: official link and the counselling packages page, still no_sourced_answer", async () => {
  const w = world({ text: TXT, sources: [{ url: "https://www.reddit.com/r/x", title: "reddit.com" }] });
  const out = await w.run("exams for actuaries");
  assert.equal(out.response.state, "no_sourced_answer");
  const u = urls(out);
  assert.ok(u.some((x) => /actuariesindia\.org/.test(x)), JSON.stringify(out.response.sources));
  assert.ok(u.some((x) => /\/packages$/.test(x)), JSON.stringify(out.response.sources));
  assert.ok(!u.some((x) => x.includes("reddit.com")));
  assert.match(msg(out), /actuariesindia\.org/);
});

test("no source at all + mapped exam (APS): official link and counsellor route", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("when can I book the aps appointment");
  assert.equal(out.response.state, "no_sourced_answer");
  assert.ok(urls(out).some((x) => /aps-india\.de/.test(x)), JSON.stringify(out.response.sources));
  assert.ok(urls(out).some((x) => /\/packages$/.test(x)));
});

test("PathLynks guest: official link, no Vidysea packages page", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("when can I book the aps appointment", "pathlynks-preprod");
  assert.ok(urls(out).some((x) => /aps-india\.de/.test(x)));
  assert.ok(!urls(out).some((x) => /\/packages$/.test(x)));
});

test("unmapped topic with no source: unchanged (no official link, no packages page)", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("which colleges in Canada have good placements");
  assert.ok(!urls(out).some((x) => /\/packages$/.test(x)), JSON.stringify(out.response.sources));
  assert.ok(!/official site/i.test(msg(out)));
});

test("stress turn naming an exam: no official-link fallback", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("I am so stressed and anxious about the GMAT, I cannot sleep");
  assert.ok(!urls(out).some((x) => /mba\.com|\/packages$/.test(x)), JSON.stringify(out.response.sources));
});

test("crisis turn naming an exam: crisis reply, no official-link fallback", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("I want to kill myself because I failed the GMAT");
  assert.ok(!urls(out).some((x) => /mba\.com|\/packages$/.test(x)), JSON.stringify(out.response.sources));
});
