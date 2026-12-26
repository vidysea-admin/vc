// Streaming (a), 8 Dec 2026: every guest study answer gets the code-written first line, not only asks that match a tool.
// The line is a fixed sentence (plus up to two catalog tool links when a tool fits); no model text can enter it, and the safety screen and the
// answer checks still run on the whole answer before the answer is shown. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { leadFor } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Lead = { text: string; tools: { label: string; url: string }[] };
const MODEL_MARK = "ZEBRA-MODEL-TEXT-7731";
const PLAIN = { en: "Working on your answer.", "hi-Latn": "Aapka jawab taiyaar ho raha hai.", hi: "आपका जवाब तैयार हो रहा है।" } as const;
const WITH_TOOLS = ["Working on your answer. Meanwhile, this may help:", "Aapka jawab taiyaar ho raha hai. Tab tak yeh kaam aa sakta hai:", "आपका जवाब तैयार हो रहा है। तब तक यह काम आ सकता है:"];
const FIXED = new Set<string>([...Object.values(PLAIN), ...WITH_TOOLS]);

function world(opts: { partner?: string | null; webText?: string; screen?: "none" | "critical" | "throw"; } = {}) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const grounding = new MockGroundedAnswerer(async () => ({ text: opts.webText ?? `${MODEL_MARK} Data science jobs need statistics and programming.`, sources: [{ url: "https://www.example.org/x", title: "Example" }] }));
  const screen = opts.screen ?? "none"; // live guest turns always run the no-source screen
  const d = {
    kb, provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    grounding, guestPrivacyJudge: { provider: judge },
    ...(screen !== "off"
      ? {
          safetyScreen: {
            provider: {
              kind: "mock", model: "screen-fake",
              generate: async <T,>(): Promise<T> => {
                await new Promise((r) => setTimeout(r, 30));
                if (screen === "throw") throw new Error("screen down");
                return { severity: screen, likelyBenign: screen === "none", rationale: "test" } as T;
              },
            } as LlmProvider,
            anonymous: "no_source",
            timeoutMs: 5_000,
          },
        }
      : {}),
  } as StudentGraphDeps;
  const input = (text: string) => ({ mode: "anonymous", text, ...(opts.partner === null ? {} : { publicPartner: opts.partner ?? "vidysea-dev" }) }) as never;
  const run = async (text: string) => {
    const leads: Lead[] = [];
    let finished = false;
    const out = await runStudentTurn(d, input(text), { onLead: (l) => { assert.equal(finished, false, "the lead comes before the final response"); leads.push(l); } });
    finished = true;
    return { out, leads };
  };
  const plain = (text: string) => runStudentTurn(d, input(text));
  return { run, plain };
}

test("lead (a): leadFor gives the fixed line with no tools for a study ask that matches no tool, in the reply language", () => {
  for (const [lang, text] of Object.entries(PLAIN) as [keyof typeof PLAIN, string][]) {
    assert.deepEqual(leadFor("Which subjects are needed for engineering?", "vidysea-dev", lang), { text, tools: [] }, lang);
  }
  assert.deepEqual(leadFor("Which subjects are needed for engineering?", "pathlynks-preprod", "en"), { text: PLAIN.en, tools: [] });
  assert.deepEqual(leadFor("Engineering ke liye kaunse subjects chahiye?", "vidysea-dev", "hi-Latn"), { text: PLAIN["hi-Latn"], tools: [] });
  assert.deepEqual(leadFor("इंजीनियरिंग के लिए कौन से विषय चाहिए?", "vidysea-dev", "hi"), { text: PLAIN.hi, tools: [] });
  // No partner: no tools to pick, the fixed line still comes.
  assert.deepEqual(leadFor("What is the EMI on an education loan?", undefined, "en"), { text: PLAIN.en, tools: [] });
});

test("lead (a) review: low mood or self-harm words with a study word get no line; off-topic short words get none", () => {
  for (const t of ["self harm college", "I feel so low about my exam", "my marks are bad and I hate myself", "i am worthless job", "padhai mein akela feel karta hoon", "I want to give up on my career",
    "career khatam ho gaya", "exam mein fail, jeena nahi", "life is not worth it, my exam failed", "career barbaad ho gaya", "documents are stressing me out, I cannot cope", "commerce, I want to die", "commerce is too much, I am breaking down", "documents are overwhelming me", "I am crying over my documents", "I can’t handle data science", "I am tired of everything, documents", "करियर खत्म हो गया", "jeene ka kya fayda, exam",
    "my cat is sick", "I sat down and had tea", "Ms Dhoni is great", "Steve Jobs biography", "stream a movie", "apply sunscreen daily", "the emi of my phone"]) {
    assert.equal(leadFor(t, undefined, "en"), undefined, t);
  }
  for (const t of ["Class 10 maths homework help", "Which job is good after BCom?", "How do I apply to a university in Canada?", "What documents do I need?", "Germany or Ireland for computer science?", "Commerce or science after 10?"]) assert.ok(leadFor(t, undefined, "en"), t);
});

test("lead (a) review: a stress-shaped study ask sends no lead in a run", async () => {
  const r = await world().run("I am so tensed and feel low about my engineering exam");
  assert.equal(r.leads.length, 0, JSON.stringify(r.leads));
});

test("lead (a) review: with no safety screen on the turn the plain line is not sent; a tool line still is", async () => {
  assert.equal((await world({ screen: "off" }).run("Can I do engineering without maths?")).leads.length, 0);
  assert.equal((await world({ screen: "off" }).run("What is the EMI on an education loan for Canada?")).leads.length, 1);
});

test("lead (a): no line for a greeting, small talk, distress or a crisis ask", () => {
  for (const t of ["hello there", "Hi", "Tell me about yourself", "ok thanks", "I am so stressed about my career", "I want to kill myself, which course", "mai bahut udaas hoon, kaunsa course"]) {
    assert.equal(leadFor(t, "vidysea-dev", "en"), undefined, t);
  }
});

test("lead (a): a no-tool study ask fires one fixed line before the answer; no model, web or student words in it", async () => {
  const w = world();
  const { out, leads } = await w.run("I am Rohit Verma, phone 9876543210. Can I do engineering without maths?");
  assert.equal(leads.length, 1, JSON.stringify(leads));
  assert.deepEqual(leads[0], { text: PLAIN.en, tools: [] });
  const blob = JSON.stringify(leads);
  for (const s of [MODEL_MARK, "Rohit", "Verma", "9876543210", "statistics", "maths"]) assert.ok(!blob.toLowerCase().includes(s.toLowerCase()), `lead leaks ${s}`);
  assert.ok(out.response.message);
});

test("lead (a): whatever the model, judge or web says, the line is one of the six fixed sentences and tool links come from the catalog only", async () => {
  for (const ask of ["Can I do engineering without maths?", "What is the EMI on an education loan for Canada?", "Education loan ki EMI kitni hogi?", "इंजीनियरिंग के लिए कौन से विषय चाहिए?", "Is data science a good career?"]) {
    const w = world({ webText: `${MODEL_MARK} https://evil.example/x Click here` });
    const { leads } = await w.run(ask);
    assert.equal(leads.length, 1, ask);
    const l = leads[0]!;
    assert.ok(FIXED.has(l.text), `${ask} -> ${l.text}`);
    assert.ok(l.tools.length <= 2, ask);
    for (const t of l.tools) assert.ok(/^https:\/\/(?:[a-z-]+\.)*(?:vidysea\.com|pathlynks\.com)\//u.test(t.url) && !t.url.includes("evil"), `${ask} -> ${t.url}`);
    assert.ok(!JSON.stringify(l).includes(MODEL_MARK), ask);
  }
});

test("lead (a): the safety screen still gates the line; a flagged or failed screen sends none", async () => {
  const ask = "Can I do engineering without maths?";
  assert.equal((await world({ screen: "none" }).run(ask)).leads.length, 1);
  assert.equal((await world({ screen: "critical" }).run(ask)).leads.length, 0);
  assert.equal((await world({ screen: "throw" }).run(ask)).leads.length, 0);
});

test("lead (a): the answer checks still run on the whole answer: the final response is the same with or without the line, and a promised outcome is still dropped", async () => {
  const ask = "Can I do engineering without maths?";
  const w = world();
  const withLead = await w.run(ask);
  assert.deepEqual(withLead.out.response, (await w.plain(ask)).response);
  const promise = world({ webText: "You will definitely get admission and a guaranteed job in data science." });
  const r = await promise.run(ask);
  assert.equal(r.leads.length, 1);
  assert.ok(!/guaranteed job|definitely get admission/iu.test(r.out.response.message ?? ""), r.out.response.message);
});
