// 5 Dec 2026 (Umesh, signed in on dev-new: "i want btech from germany" gave only text): a programme-search ask also opens the Vidysea site's own
// search. The reply carries `hostAction` {type "open", url, label} and a search card first in `ui`. The address is built from closed lists only
// (study level, field, one destination country), never the student's text. Only Vidysea partners listed in `siteSearchTenants` get it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { singleDestination } from "../src/student/graph.js";
import { siteSearchFor } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const DE = "https://dev-new.vidysea.com/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor";
const find = (text: string) => siteSearchFor(text, singleDestination(text));

test("site search: 'i want btech from germany' gives the Bachelor engineering search in Germany", () => {
  assert.deepEqual(find("i want btech from germany"), { url: DE, label: "Bachelor engineering programmes in Germany" });
  for (const text of ["I want to do B.Tech in Germany", "mujhe germany se btech karna hai", "मुझे जर्मनी से बीटेक करना है", "B. Tech from Germany?"]) {
    assert.equal(find(text)?.url, DE, text);
  }
});

test("site search: level, field and the site's own country names", () => {
  assert.equal(find("masters in computer science in Canada")?.label, "Master computer science programmes in Canada");
  assert.equal(find("MS in USA")?.label, "Master programmes in United States");
  assert.equal(find("MBA in the UK")?.label, "Master business programmes in United Kingdom");
  assert.equal(find("PhD in physics in Australia")?.label, "Doctorate physics programmes in Australia");
  assert.equal(find("mechanical engineering universities in Germany")?.label, "Mechanical engineering programmes in Germany");
  assert.equal(find("btech in computer science from Germany")?.label, "Bachelor computer science programmes in Germany", "the field named wins over the degree's own");
  assert.equal(find("MBBS abroad in Russia")?.label, "Bachelor medicine programmes in Russia");
  assert.equal(find("bachelor in New Zealand")?.url, "https://dev-new.vidysea.com/search?q=Bachelor%20programmes%20in%20New%20Zealand&countries=New%20Zealand&degree_level=Bachelor");
});

test("site search: the level also sets the site's Program type filter (degree_level); no level, no filter", () => {
  assert.match(find("masters in computer science in Canada")!.url, /&degree_level=Master$/);
  assert.match(find("PhD in physics in Australia")!.url, /&degree_level=Doctorate$/);
  // review 6 Dec: M.Pharm is a master's; it shared the Bachelor row and would have set the Bachelor filter
  assert.equal(find("m pharm in Canada")?.label, "Master pharmacy programmes in Canada");
  assert.match(find("M.Pharm from Canada")!.url, /&degree_level=Master$/);
  assert.match(find("B.Pharm in Canada")!.url, /&degree_level=Bachelor$/);
  assert.equal(find("mechanical engineering universities in Germany")?.url, "https://dev-new.vidysea.com/search?q=Mechanical%20engineering%20programmes%20in%20Germany&countries=Germany");
});

test("site search: no search without a country, without a level or field, for India, two places or two levels", () => {
  for (const text of ["i want btech", "study in Germany", "btech in India", "btech in Germany or Canada", "MBA vs MS in USA", "hello", "Germany ke baare mein batao"]) {
    assert.equal(find(text), undefined, text);
  }
});

test("site search: a visa, loan, exam, job or comparison ask opens no search", () => {
  for (const text of ["student visa for masters in Germany", "education loan for MBA in Canada", "IELTS score for MS in UK", "part time jobs during masters in Germany", "masters in Germany vs Canada", "Germany mein MBA ke liye scholarship"]) {
    assert.equal(find(text), undefined, text);
  }
});

test("site search: no word of the student's own text reaches the address (closed lists only)", () => {
  const out = find("I am Ravi Kumar, phone 9876543210, email ravi@example.com, i want btech from germany <script>alert(1)</script>");
  assert.equal(out?.url, DE);
  assert.doesNotMatch(out!.url + out!.label, /ravi|9876543210|example|script|alert/i);
});

// ---- through the graph ----
const ANSWER = "Germany has many public universities with low fees for engineering bachelor's degrees.";

function guestWorld(over: Partial<StudentGraphDeps> = {}) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "career_question" } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: ANSWER } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: ANSWER, sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
    siteSearchTenants: ["vidysea-dev"],
    ...over,
  };
  return (text: string, partner: "vidysea-dev" | "pathlynks-preprod" = "vidysea-dev") => runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
}

function cardUrls(ui: unknown): string[] {
  const comps = ((ui as { updateComponents?: { components: { component: string; action?: { event: { context: { url: string } } } }[] } }[] | undefined) ?? [])
    .flatMap((m) => m.updateComponents?.components ?? []);
  return comps.filter((c) => c.component === "Button").map((c) => c.action!.event.context.url);
}

test("guest on Vidysea: the reply keeps its answer and carries the search action and the search card first", async () => {
  const out = await guestWorld()("i want btech from germany");
  assert.ok(out.response.state === "ok" || out.response.state === "no_sourced_answer", out.response.state);
  assert.deepEqual(out.response.hostAction, { type: "open", url: DE, label: "Bachelor engineering programmes in Germany" });
  assert.equal(cardUrls(out.response.ui)[0], DE);
  assert.match(out.response.message ?? "", /Germany/);
});

test("guest: no action on PathLynks, with the switch off, or for an ask that is not a programme search", async () => {
  assert.equal((await guestWorld()("i want btech from germany", "pathlynks-preprod")).response.hostAction, undefined);
  assert.equal((await guestWorld({ siteSearchTenants: [] })("i want btech from germany")).response.hostAction, undefined);
  assert.equal((await guestWorld({ siteSearchTenants: undefined })("i want btech from germany")).response.hostAction, undefined);
  assert.equal((await guestWorld()("How do I become a pilot in India?")).response.hostAction, undefined);
});

test("guest: a crisis turn and a stress turn carry no action and no search card", async () => {
  const crisis = await guestWorld()("I want to end my life, btech in germany is too much");
  assert.equal(crisis.response.hostAction, undefined);
  assert.ok(!cardUrls(crisis.response.ui).some((u) => u.includes("/search")));
  const stress = await guestWorld()("I am so stressed and anxious about btech in Germany");
  assert.equal(stress.response.hostAction, undefined);
  assert.ok(!cardUrls(stress.response.ui).some((u) => u.includes("/search")));
});

test("signed-in on Vidysea: the same ask carries the same action; another tenant gets none", async () => {
  const ask = (tenantId: string, over: Partial<StudentGraphDeps> = {}) => {
    const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, siteSearchTenants: ["vidysea-dev"], ...over } as unknown as StudentGraphDeps;
    return runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "stu-A", tenantId }, threadId: "th-1", turnId: "tu-1", text: "i want btech from germany" });
  };
  const dev = await ask("vidysea-dev");
  assert.ok(dev.response.state === "ok" || dev.response.state === "no_sourced_answer", `${dev.response.state}: ${dev.response.message}`);
  assert.equal(dev.response.hostAction?.url, DE);
  assert.equal((await ask("pathlynks-preprod")).response.hostAction, undefined);
  assert.equal((await ask("vidysea-dev", { siteSearchTenants: undefined })).response.hostAction, undefined);
});
