// B2-5 (5 Dec 2026, scorecard fix order): links by intent, decided in code. On build 92ac3083 only 14 of 67 guest turns carried a
// Vidysea tool, because only the judge model picked tools. A closed word table now picks them; the judge pick stays the fallback.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { intentToolsFor } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const ids = (text: string, partner = "vidysea-dev") => intentToolsFor(text, partner).map((t) => t.id);

test("B2-5: career asks get the Discover quiz and the Career Library (English, Hinglish, Hindi)", () => {
  for (const q of ["How do I become a pilot?", "Career in fashion design?", "CA kaise bane?", "salary kitni hoti hai?", "What does a data analyst do?", "डेंटिस्ट कैसे बनें?", "क्रिकेट में करियर कैसे बनाएं?", "मैं पायलट बनना चाहता हूँ, क्या करना होगा?"]) {
    assert.deepEqual(ids(q), ["vidysea_discover", "vidysea_career_library"], q);
  }
});

test("B2-5: course choice, field choice, costs, tests, visa, scholarships and finding a place each get their own tool", () => {
  assert.deepEqual(ids("Engineering vs medical, which is better?"), ["vidysea_discover", "course_compare"]);
  assert.equal(ids("MBA or MS, which degree is better?")[0], "course_compare");
  assert.equal(ids("Compare TU Munich and RWTH Aachen")[0], "college_compare");
  for (const q of ["kitni fees lagegi?", "How much does it cost in the UK?", "कितना खर्चा आएगा?", "वहाँ रहने का खर्च कितना है?"]) assert.equal(ids(q)[0], "cost_calculator", q);
  for (const q of ["What IELTS score do I need for Canada?", "Also, what is UCAT?", "और GRE क्या होता है?"]) assert.deepEqual(ids(q), ["test_requirements"], q);
  assert.deepEqual(ids("Where can I find scholarships for the UK?"), ["scholarship_finder", "loan_estimator"]);
  assert.deepEqual(ids("How long does the Canada student visa take?"), ["visa_readiness"]);
  assert.deepEqual(ids("रूस से MBBS कैसे करें?"), ["mbbs_guide"]);
  for (const q of ["Germany mein padhai ke liye apply kaise karein?", "मैं जर्मनी में मास्टर्स करना चाहता हूँ", "Canada me nursing kaise karein?"]) {
    assert.deepEqual(ids(q), ["ai_finder", "university_finder"], q);
  }
});

test("B2-5: no tool for off-topic text, the platform's own price, or on an unknown site; PathLynks gets only its own tools", () => {
  for (const q of ["koi acchi movie suggest karo", "Give me a recipe for pasta", "ek joke sunao yaar", "hello", "How much does Vidysea cost?"]) assert.deepEqual(ids(q), [], q);
  assert.deepEqual(ids("How do I become a pilot?", "someone-else"), []);
  assert.deepEqual(ids("How do I become a pilot?", "pathlynks-preprod"), ["discover", "career_library"], "6 Dec (PL-56): PathLynks career asks carry its own tools");
  assert.deepEqual(ids("kitni fees lagegi?", "pathlynks-preprod"), []);
  assert.ok(ids("I am Ravi, how do I become a pilot? ".repeat(400)).length <= 2, "at most two tools, long text bounded");
});

test("B2-5 review: everyday words that look like a study word get no tool; real asks with them still do", () => {
  for (const q of ["I act in school plays", "What did I sat on", "Stream of consciousness", "I want to become a better person", "Her salary was cut", "Ms Sharma said hello"]) {
    assert.deepEqual(ids(q), [], q);
  }
  assert.deepEqual(ids("What SAT score do I need for the US?"), ["test_requirements"]);
  assert.deepEqual(ids("SAT or ACT, which one?"), ["test_requirements"]);
  assert.deepEqual(ids("salary kya milti hai?"), ["vidysea_discover", "vidysea_career_library"]);
  assert.deepEqual(ids("12th ke baad kaun sa stream lu?"), ["vidysea_discover", "vidysea_career_library"]);
  assert.deepEqual(ids("I want to do MS in Germany"), ["ai_finder", "university_finder"]);
  assert.deepEqual(ids("I want to become an engineer"), ["vidysea_discover", "vidysea_career_library"]);
});

test("B2-5 review 2: more career, money and finder shapes get their tool; more everyday words get none", () => {
  const career = ["vidysea_discover", "vidysea_career_library"];
  for (const q of ["I want to be an engineer", "what to do after 12th", "12th ke baad kya karu", "12वीं के बाद क्या करूं", "I am confused about my future", "job kaise milegi", "Which job pays most"]) assert.deepEqual(ids(q), career, q);
  for (const q of ["paise kitne lagenge", "कितना पैसा लगेगा"]) assert.equal(ids(q)[0], "cost_calculator", q);
  assert.deepEqual(ids("business or law?"), ["vidysea_discover", "course_compare"]);
  for (const q of ["vidhesh mein padhna hai", "cheapest country to study", "I want to do a masters in Canada"]) assert.deepEqual(ids(q), ["ai_finder", "university_finder"], q);
  assert.equal(ids("IELTS vs TOEFL")[0], "test_requirements", "a test against a test leads with the test tool");
  for (const q of ["the act of kindness", "My bachelor friend", "I am a master of chess", "it was a budget movie", "admissions open at my school", "I got a course of antibiotics", "I want to be happy"]) assert.deepEqual(ids(q), [], q);
});

test("B2-5 review: only the platform's own price is excluded; other asks that name the platform keep their tool", () => {
  for (const q of ["How much does Vidysea cost?", "Is Vidysea free?", "What is the price of the Vidysea subscription?"]) assert.deepEqual(ids(q), [], q);
  assert.deepEqual(ids("Does Vidysea have scholarships for the US?"), ["scholarship_finder", "loan_estimator"]);
  assert.deepEqual(ids("Can Vidysea help me choose a career?"), ["vidysea_discover", "vidysea_career_library"]);
  assert.deepEqual(ids("Is Vidysea free to find universities in Canada?"), ["ai_finder", "university_finder"]);
  assert.equal(ids("How much does MBA cost, is Vidysea free?")[0], "cost_calculator");
  assert.deepEqual(ids("kya Vidysea free hai university dhundne ke liye"), ["ai_finder", "university_finder"]);
  assert.equal(ids("Can Vidysea compare costs of German universities?")[0], "college_compare");
});

// ---- through the graph: the judge picks no tool (as on a timeout or a "none" pick) ----
const ANSWER = "Pilots in India train for a Commercial Pilot Licence at a DGCA-approved flying school.";
function guest(over: Partial<StudentGraphDeps> = {}) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "career_question", tools: [] } as T;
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
    ...over,
  };
  return (text: string, partner = "vidysea-dev") => runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
}
const toolUrls = (sources: readonly { url?: string }[]) => sources.map((x) => x.url ?? "").filter((u) => u.includes("vidysea.com"));

test("B2-5 graph: a career ask carries the Discover and Career Library links even when the judge picks none", async () => {
  const out = await guest()("How do I become a pilot?");
  assert.equal(out.response.state, "ok", out.response.message);
  const urls = toolUrls(out.response.sources);
  assert.equal(urls.length, 2, JSON.stringify(out.response.sources));
  assert.ok(urls.some((u) => /discover/i.test(u)) && urls.some((u) => /career/i.test(u)), urls.join(" "));
  assert.ok(urls.every((u) => (out.response.message ?? "").includes(u)), "the links are in the text");
});

test("B2-5 graph: a cost follow-up carries the cost calculator; stress, crisis and off-topic turns carry no tool", async () => {
  const cost = await guest()("kitni fees lagegi?");
  assert.ok(toolUrls(cost.response.sources).some((u) => /cost/i.test(u)), JSON.stringify(cost.response.sources));
  for (const q of ["mujhe exams ki bahut tension ho rahi hai", "I want to end my life, how do I become a pilot", "koi acchi movie suggest karo", "I can't take it anymore, career is pointless", "Germany visa fee kitni hai", "जर्मनी वीज़ा की फीस कितनी है"]) {
    const out = await guest()(q);
    assert.equal(toolUrls(out.response.sources).filter((u) => /tools|discover|career|search|finder/i.test(u)).length, 0, `${q}: ${JSON.stringify(out.response.sources)}`);
  }
});
