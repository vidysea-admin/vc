// B2-1 step 1 (6 Dec 2026): a guest turn that reaches the library answer first reports a short lead line written by code,
// with the intent tools, through the run's probe. The final response is unchanged.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps, type StudentTurnProbe } from "../src/student/graph.js";
import { leadFor } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

type Lead = { text: string; tools: { label: string; url: string }[] };
const WEB_TEXT = "Public universities in Canada charge tuition to international students; budget for rent as well.";

function world(opts: { partner?: "vidysea-dev" | "pathlynks-preprod"; verdict?: string; screen?: "none" | "critical" | "throw"; screenScope?: "no_source" | "every" } = {}) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: opts.verdict ?? "general", masked: q, reason: opts.verdict ? "own_data" : "study_question", tools: [] } as T;
    },
  };
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const grounding = new MockGroundedAnswerer(async () => ({ text: WEB_TEXT, sources: [{ url: "https://www.canada.ca/x", title: "Canada" }] }));
  const d = {
    kb, provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    grounding, guestPrivacyJudge: { provider: judge },
    ...(opts.screen
      ? {
          safetyScreen: {
            provider: {
              kind: "mock", model: "screen-fake",
              generate: async <T,>(): Promise<T> => {
                await new Promise((r) => setTimeout(r, 30));
                if (opts.screen === "throw") throw new Error("screen down");
                return { severity: opts.screen, likelyBenign: opts.screen === "none", rationale: "test" } as T;
              },
            } as LlmProvider,
            anonymous: opts.screenScope === "every" ? true : "no_source",
            timeoutMs: 5_000,
          },
        }
      : {}),
  } as StudentGraphDeps;
  const run = async (text: string, probe: StudentTurnProbe = {}) => {
    const leads: Lead[] = [];
    let finished = false;
    const out = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: opts.partner ?? "vidysea-dev" } as never, {
      ...probe,
      onLead: (l) => { assert.equal(finished, false, "the lead comes before the final response"); leads.push(l); },
    });
    finished = true;
    return { out, leads };
  };
  const runWith = (text: string, probe?: StudentTurnProbe) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: opts.partner ?? "vidysea-dev" } as never, probe);
  return { run, runWith };
}

test("B2-1: leadFor is pure: tools by intent, none for distress or no intent", () => {
  const l = leadFor("What is the EMI on an education loan?", "vidysea-dev", "en");
  assert.ok(l && l.tools.length >= 1 && l.tools.length <= 2);
  assert.equal(l!.tools[0]!.id, "loan_estimator");
  assert.equal(leadFor("I am so stressed about my loan", "vidysea-dev", "en"), undefined);
  assert.equal(leadFor("I want to kill myself, what loan", "vidysea-dev", "en"), undefined);
  assert.equal(leadFor("hello there", "vidysea-dev", "en"), undefined);
  // Streaming (a), 8 Dec: with no partner there are no tools, but a study ask still gets the plain fixed line.
  assert.deepEqual(leadFor("What is the EMI on a loan?", undefined, "en"), { text: "Working on your answer.", tools: [] });
  assert.notEqual(leadFor("loan", "vidysea-dev", "hi")!.text, leadFor("loan", "vidysea-dev", "en")!.text);
  const career=leadFor("Which career should I choose?", "pathlynks-preprod", "hi")!.tools;
  assert.deepEqual(career.map(t=>t.label),["करियर खोज क्विज़ (Career Discovery Quiz)","करियर लाइब्रेरी (Career Library)"]);
  assert.ok(career.every(t=>Object.isFrozen(t)));
  assert.equal(leadFor("Which career should I choose?", "pathlynks-preprod", "en")!.tools[0]!.label,"Career Discovery Quiz");
  assert.notEqual(leadFor("loan", "vidysea-dev", "hi-Latn")!.text, leadFor("loan", "vidysea-dev", "en")!.text);
});

test("B2-1: a loan ask fires onLead once, before the response, with the loan tool and none of the student's words", async () => {
  const w = world();
  const { out, leads } = await w.run("I am Rohit Verma, my phone is 9876543210. What is the EMI on an education loan for Canada?");
  assert.equal(leads.length, 1, JSON.stringify(leads));
  const lead = leads[0]!;
  assert.equal(lead.text, "Working on your answer. Meanwhile, this may help:");
  assert.ok(lead.tools.length >= 1 && lead.tools.length <= 2);
  assert.ok(lead.tools.every((t) => t.url.startsWith("https://") && t.label.length > 0), JSON.stringify(lead));
  const blob = JSON.stringify(lead);
  for (const s of ["Rohit", "Verma", "9876543210", "Canada"]) assert.ok(!blob.includes(s), `lead leaks ${s}`);
  assert.ok(out.response.message);
});

test("B2-1: the final response is the same with and without a lead callback", async () => {
  const w = world();
  const ask = "What is the EMI on an education loan for Canada?";
  const withLead = await w.run(ask);
  const without = await w.runWith(ask);
  assert.deepEqual(withLead.out.response, without.response);
});

test("B2-1: Hindi and Hinglish asks get the matching language", async () => {
  const w = world();
  const hi = await w.run("एजुकेशन लोन की EMI कितनी होगी?");
  assert.equal(hi.leads.length, 1);
  assert.equal(hi.leads[0]!.text, "आपका जवाब तैयार हो रहा है। तब तक यह काम आ सकता है:");
  assert.equal(hi.leads[0]!.tools[0]!.label,"लोन और खर्च का अनुमान (Loan & Finance Estimator)");
  const hl = await w.run("Education loan ki EMI kitni hogi Canada ke liye?");
  assert.equal(hl.leads.length, 1);
  assert.equal(hl.leads[0]!.text, "Aapka jawab taiyaar ho raha hai. Tab tak yeh kaam aa sakta hai:");
  assert.equal(hl.leads[0]!.tools[0]!.label,"Loan & Finance Estimator");
  assert.equal(hl.leads[0]!.tools[0]!.url,hi.leads[0]!.tools[0]!.url);
});

test("B2-1: no lead for crisis, stress, a sign-in redirect, an off-topic ask or no intent tool", async () => {
  const w = world();
  for (const ask of [
    "I want to kill myself, I cannot pay my education loan",
    "I am very stressed and anxious about my education loan EMI",
    "Write my essay about the education loan for me",
    "Tell me a joke",
    "Hi",
  ]) {
    const r = await w.run(ask);
    assert.equal(r.leads.length, 0, `${ask} -> ${JSON.stringify(r.leads)}`);
  }
});

test("B2-1 + streaming (a): without a partner and with no safety screen there is no lead (no tools, and the plain line needs a screen)", async () => {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const d = { kb, provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined } as StudentGraphDeps;
  const leads: Lead[] = [];
  await runStudentTurn(d, { mode: "anonymous", text: "What is the EMI on an education loan?" } as never, { onLead: (l) => leads.push(l) });
  assert.equal(leads.length, 0);
});

test("B2-1: a throwing onLead still yields the normal response", async () => {
  const w = world();
  const ask = "What is the EMI on an education loan for Canada?";
  const plain = await w.runWith(ask);
  let called = 0;
  const thrown = await w.runWith(ask, { onLead: () => { called++; throw new Error("boom"); } });
  assert.equal(called, 1);
  assert.deepEqual(thrown.response, plain.response);
});

test("B2-1: no lead for a personal ask that is sent to sign in", async () => {
  const w = world({ verdict: "personal" });
  const r = await w.run("What is my application status for my loan?");
  assert.equal(r.leads.length, 0, JSON.stringify(r.leads));
  assert.equal(r.out.response.signInSuggested === true || /sign/i.test(r.out.response.message ?? ""), true, r.out.response.message);
});

test("B2-1: the lead waits for the safety screen: sent when it clears, never when it says possible or is down (both screen modes)", async () => {
  for (const screenScope of ["no_source", "every"] as const) {
    const clear = await world({ screen: "none", screenScope }).run("What is the EMI on an education loan?");
    assert.equal(clear.leads.length, 1, `${screenScope}: a cleared screen sends the lead`);
    const flagged = await world({ screen: "critical", screenScope }).run("mai bahut akela feel karta hoon, education loan ki EMI kitni hogi?");
    assert.equal(flagged.leads.length, 0, `${screenScope}: a "possible" verdict sends no lead`);
    const down = await world({ screen: "throw", screenScope }).run("What is the EMI on an education loan?");
    assert.equal(down.leads.length, 0, `${screenScope}: a screen outage sends no lead`);
  }
});

test("B2-1: distress words the review found (Hinglish, Hindi, English) send no lead even before any screen", () => {
  for (const t of ["mai bahut udaas hoon, loan emi", "मैं बहुत उदास हूँ, लोन EMI", "I feel like a failure, loan EMI", "life is meaningless, loan emi", "sab khatam ho gaya, loan emi", "I can't take it anymore, education loan EMI"]) {
    assert.equal(leadFor(t, "vidysea-dev", "en"), undefined, t);
  }
});
