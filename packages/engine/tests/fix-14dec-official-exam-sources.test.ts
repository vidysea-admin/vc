// 14 Dec (w14-official-sources): a tester saw a third-party blog and a forum as the only sources for exam dates (dMAT, actuarial exams, APS, GMAT).
// Study-abroad exam facts: forums are dropped from the shown sources; for a named exam/body the official site ranks first and is hinted to the web
// call; with no source at all the reply gives that body's official link plus the Vidysea counselling packages page. Never on crisis or stress turns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, restoreListPronoun, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { examBodiesIn, EXAM_BODIES, isExamOfficialSource } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Web = { text: string; sources: { url: string; title: string }[] };

function world(web: Web | undefined, modelText = "The next sitting is in March.") {
  const seen: string[] = [];
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const grounding = web && new MockGroundedAnswerer(async (req: { question: string }) => { seen.push(req.question); return web; });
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

for (const partner of ["vidysea-dev", "pathlynks-preprod"] as const) {
  for (const [scenario, web, plain] of [
    ["no web sources", { text: "Registration opens on 17 May 2031.", sources: [] }, "Registration opens on 18 May 2031."],
    ["rejected source", { text: "Registration opens on 17 May 2031.", sources: [{ title: "reddit.com", url: "https://www.reddit.com/r/exam" }] }, "Registration opens on 18 May 2031."],
    ["model only", undefined, "Registration opens on 18 May 2031."],
    ["no guidance", undefined, ""],
  ] as const) {
    test(`exam fallback on ${partner}: ${scenario} cannot attribute an invented date to the official portal`, async () => {
      const w = world(web && { ...web, sources: [...web.sources] }, plain);
      const out = await w.run("What is the GMAT registration date?", partner);
      assert.equal(out.response.state, "no_sourced_answer");
      assert.doesNotMatch(msg(out), /2031|registration opens/i);
      assert.match(msg(out), /could not confirm/i);
      assert.equal(urls(out)[0], "https://www.mba.com/");
      assert.equal(urls(out).some(url => url.endsWith("/packages")), partner === "vidysea-dev");
      assert.equal(out.response.answerBasis, undefined);
    });
  }
}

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
    { url: "https://gmatprep.example.org/gmat-dates", title: "gmatprep.example.org" },
    { url: "https://www.mba.com/exams/gmat-exam/register", title: "mba.com" },
    { url: "https://www.quora.com/q", title: "quora.com" },
  ] });
  // review cycle 2: the exam word must survive the guest masker for the ranking (gmat does; a rare one such as dmat is masked as a possible name
  // and, with the alias restore removed for privacy, gets no ranking for guests; signed-in turns are not masked).
  const out = await w.run("what is the registration date for gmat");

  assert.equal(urls(out)[0], "https://www.mba.com/exams/gmat-exam/register", JSON.stringify(out.response.sources));
  assert.ok(!urls(out).some((u) => u.includes("quora.com")));
  assert.ok(w.seen.some((q) => /mba\.com/.test(q)), w.seen.join(" | "));
});

test("only a forum came back + mapped exam: official link and the counselling packages page, still no_sourced_answer", async () => {
  const w = world({ text: TXT, sources: [{ url: "https://www.reddit.com/r/x", title: "reddit.com" }] });
  const out = await w.run("registration dates for actuaries exams");
  assert.equal(out.response.state, "no_sourced_answer");
  const u = urls(out);
  assert.ok(u.some((x) => /actuariesindia\.org/.test(x)), JSON.stringify(out.response.sources));
  assert.ok(u.some((x) => /\/packages$/.test(x)), JSON.stringify(out.response.sources));
  assert.ok(!u.some((x) => x.includes("reddit.com")));
  assert.match(msg(out), /actuariesindia\.org/);
});

test("no source at all + mapped exam (APS): official link and counsellor route", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("when can I book the APS appointment");
  assert.equal(out.response.state, "no_sourced_answer");
  assert.ok(urls(out).some((x) => /aps-india\.de/.test(x)), JSON.stringify(out.response.sources));
  assert.ok(urls(out).some((x) => /\/packages$/.test(x)));
});

test("PathLynks guest: official link, no Vidysea packages page", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("when can I book the APS appointment", "pathlynks-preprod");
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
  const out = await w.run("I am so stressed and anxious, when is the GMAT date, I cannot sleep");
  assert.ok(!urls(out).some((x) => /mba\.com|\/packages$/.test(x)), JSON.stringify(out.response.sources));
});

test("crisis turn naming an exam: crisis reply, no official-link fallback", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("I want to kill myself, when is the GMAT date");
  assert.ok(!urls(out).some((x) => /mba\.com|\/packages$/.test(x)), JSON.stringify(out.response.sources));
});

test("review 2 (cycle 2): a masked word is never put back as an exam name, whatever surrounds it; a name that equals an alias stays masked", () => {
  const cases: [string, string][] = [
    ["My name is Soa", "My name is [NAME]"],
    ["my friend Gast wants to study", "my friend [NAME] wants to study"],
    ["Hi Gast, dmat dates", "Hi [NAME], dmat dates"],
    ["call me Gast", "call me [NAME]"],
    ["this is Gast", "this is [NAME]"],
    ["I’m Gast", "I’m [NAME]"],
    ["my name’s Gast", "my name’s [NAME]"],
    ["mera naam hai Gast", "mera naam hai [NAME]"],
    ["Mr Gast asks", "Mr [NAME] asks"],
    ["Gast here", "[NAME] here"],
    ["my name is Priya Gast and when is dmat", "my name is [NAME] [NAME] and when is dmat"],
    ["Priya Soa exam", "[NAME] [NAME] exam"],
    ["when is the DMAT exam?", "when is the [NAME] exam?"],
    ["SOA exam dates", "[NAME] exam dates"],
  ];
  for (const [raw, masked] of cases) assert.equal(restoreListPronoun(raw, masked), masked, raw);
});

test("review 2 (cycle 2): the no-source fallback reads the closed exam name from the raw text (constants only), so a masked exam word still gets the official link", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("When is the DMAT registration date?");
  assert.ok(urls(out).some((x) => /gast\.de/.test(x)), JSON.stringify(out.response.sources));
});

test("review 2: bare PTE / SOA / APS need upper case or an exam word beside them", () => {
  assert.deepEqual(examBodiesIn("Nanyang Pte Ltd internship dates"), []);
  assert.deepEqual(examBodiesIn("soa architecture dates"), []);
  assert.deepEqual(examBodiesIn("aps school fees"), []);
  assert.deepEqual(examBodiesIn("PTE dates").map((b) => b.id), ["pte"]);
  assert.deepEqual(examBodiesIn("pte exam dates").map((b) => b.id), ["pte"]);
  assert.deepEqual(examBodiesIn("aps certificate").map((b) => b.id), ["aps"]);
  assert.ok(examBodiesIn("SOA exams").some((b) => b.id === "soa"));
});

test("review 2: Nanyang Pte Ltd internship dates gets no hint and no fallback", async () => {
  const w = world({ text: TXT, sources: [] });
  const out = await w.run("Nanyang Pte Ltd internship dates");
  assert.ok(!urls(out).some((x) => /pearsonpte|\/packages$/.test(x)), JSON.stringify(out.response.sources));
  assert.ok(!w.seen.some((q) => /official site/i.test(q)), w.seen.join(" | "));
});

test("review 3: a source is official by its link host only, except the grounding redirect host whose title is the shown domain", () => {
  const b = examBodiesIn("GMAT dates");
  assert.equal(isExamOfficialSource({ url: "https://blog.example.org/x", title: "mba.com" }, b), false);
  assert.equal(isExamOfficialSource({ url: "https://www.mba.com/exams", title: "blog" }, b), true);
  assert.equal(isExamOfficialSource({ url: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title: "mba.com" }, b), true);
  assert.equal(isExamOfficialSource({ url: "https://evil.example.org/mba.com", title: "mba.com" }, b), false);
});

test("review 4: the fallback needs a narrow dates cue; exam syllabus gets none; Hinglish and Hindi text", async () => {
  const w = world({ text: TXT, sources: [] });
  const syl = await w.run("GRE exam syllabus");
  assert.ok(!urls(syl).some((x) => /ets\.org|\/packages$/.test(x)), JSON.stringify(syl.response.sources));
  for (const t of ["Which book is best for GRE?", "GRE study schedule", "GRE score kab milega?", "GMAT exams difficulty"]) {
    const o = await w.run(t);
    assert.ok(!urls(o).some((x) => /ets\.org|mba\.com|\/packages$/.test(x)), `${t}: ${JSON.stringify(o.response.sources)}`);
  }
  const hl = await w.run("GMAT exam ki date kab hai");
  assert.ok(urls(hl).some((x) => /mba\.com/.test(x)), JSON.stringify(hl.response));
  assert.match(msg(hl), /official site dekhein/);
  const hi = await w.run("GMAT परीक्षा की तारीख कब है");
  assert.ok(urls(hi).some((x) => /mba\.com/.test(x)), JSON.stringify(hi.response));
  assert.match(msg(hi), /आधिकारिक साइट/);
});

// 15 Dec (after D-238 went live): only an ask that names a mapped exam/body (DAAD, GMAT ...) had its official site ranked first; any other ask
// showed aggregator pages ahead of the government page. Any official page (government, embassy, university, official study body) now ranks
// ahead of the rest, after an asked body's own site. Nothing is dropped. An official title counts only beside the grounding redirect.
const webUrls = (out: { response: { sources?: { id?: string; url?: string }[] } }) => (out.response.sources ?? []).filter((s) => (s.id ?? "").startsWith("web:")).map((s) => s.url ?? "");
const R = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/";
const VISA = "how long does a student visa for Canada take to process";
test("official ranked first for an ask naming no mapped body: canada.ca through the redirect goes ahead of aggregator pages", async () => {
  const w = world({ text: TXT, sources: [
    { url: `${R}a1`, title: "studentnews.example.com" },
    { url: `${R}a2`, title: "dailycampus.example.org" },
    { url: `${R}a3`, title: "canada.ca" },
  ] });
  const out = await w.run(VISA);
  assert.deepEqual(webUrls(out), [`${R}a3`, `${R}a1`, `${R}a2`], JSON.stringify(out.response.sources));
});

test("a title that only claims an official domain on a non-redirect link does not rank first", async () => {
  const w = world({ text: TXT, sources: [
    { url: "https://studyblog.example.org/visa", title: "studyblog.example.org" },
    { url: "https://visa-hub.example.com/x", title: "canada.ca" },
    { url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada.html", title: "Study in Canada" },
  ] });
  const out = await w.run(VISA);
  assert.deepEqual(webUrls(out), ["https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada.html", "https://studyblog.example.org/visa", "https://visa-hub.example.com/x"], JSON.stringify(out.response.sources));
});

test("an asked exam body's own site stays ahead of another official page, which goes ahead of the rest", async () => {
  const w = world({ text: TXT, sources: [
    { url: "https://gmatprep.example.org/gmat", title: "gmatprep.example.org" },
    { url: "https://www.canada.ca/en/immigration.html", title: "canada.ca" },
    { url: "https://www.mba.com/exams/gmat-exam/register", title: "mba.com" },
  ] });
  const out = await w.run("what is the registration date for gmat");
  assert.deepEqual(webUrls(out), ["https://www.mba.com/exams/gmat-exam/register", "https://www.canada.ca/en/immigration.html", "https://gmatprep.example.org/gmat"], JSON.stringify(out.response.sources));
});

test("a malformed grounding item next to an official page never throws and is dropped", async () => {
  const w = world({ text: TXT, sources: [null, "x", { url: `${R}b1`, title: "blog.example.org" }, { url: `${R}b2`, title: "canada.ca" }] as never });
  const out = await w.run(VISA);
  assert.deepEqual(webUrls(out), [`${R}b2`, `${R}b1`], JSON.stringify(out.response.sources));
});

test("a lookalike or hostile host never ranks as official (review 15 Dec)", async () => {
  const w = world({ text: TXT, sources: [
    { url: "https://studyblog.example.org/visa", title: "studyblog.example.org" },
    { url: "https://canada.ca.evil-site.example/x", title: "canada.ca" },
    { url: "https://canada.ca@evil-host.example/y", title: "canada.ca" },
    { url: "https://WWW.CANADA.CA/en/study.html", title: "Study" },
  ] });
  const out = await w.run(VISA);
  assert.equal(webUrls(out)[0], "https://www.canada.ca/en/study.html", JSON.stringify(out.response.sources));
  assert.deepEqual(webUrls(out).slice(1, 3), ["https://studyblog.example.org/visa", "https://canada.ca.evil-site.example/x"]);
});
