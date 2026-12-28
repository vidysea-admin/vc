import { test } from "node:test";
import assert from "node:assert/strict";
import { type GenerateRequest } from "@vc/providers";
import { runStudentTurn, type DecideOutput, type StudentGraphDeps, type StudentTurnProbe } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

// 29 Dec (w6-slow): which awaited calls stand before the first word of a signed-in or guest turn.
const pl = "pathlynks-preprod", vy = "vidysea-dev";
const dec = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
/** A decide call that answers only after `lateMs`; `state.done` says whether it has answered. */
const slowDecide = (out: DecideOutput, state: { done: boolean; started: number }, lateMs = 300): Partial<StudentGraphDeps> => ({
  understand: { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(_req: GenerateRequest<T>): Promise<T> => {
    state.started += 1;
    await new Promise((r) => setTimeout(r, lateMs));
    state.done = true;
    return out as T;
  } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined },
});
const guestJudge = { provider: { kind: "mock" as const, model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
  const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
  return { verdict: "general", masked: q, reason: "career_question" } as T;
} } };
const world = (over: Partial<StudentGraphDeps>): StudentGraphDeps => ({ kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
  hasPriorFlag: NO_PRIOR_FLAG, guestPrivacyJudge: guestJudge, ...over }) as StudentGraphDeps;
const student = (text: string, over: Partial<StudentGraphDeps>, tenantId: string, probe?: StudentTurnProbe) =>
  runStudentTurn(world(over), { mode: "authenticated", auth: { role: "student", tenantId, studentId: "syn-owner" }, threadId: "t", turnId: "r", text, memory: { revision: "r", messages: [], facts: [] } } as never, probe);
const visitor = (text: string, over: Partial<StudentGraphDeps>, partner: string) => runStudentTurn(world(over), { mode: "anonymous", publicPartner: partner, text } as never);

test("a plain order to open a known page is answered without waiting for the decide call (signed in, both sites, and a guest)", async () => {
  for (const [who, text] of [[pl, "Open the career library"], [vy, "Can I upload my transcript here so you can check my documents?"], ["guest", "take me to the career library"]] as const) {
    const state = { done: false, started: 0 };
    const over = slowDecide(dec(), state);
    const out = who === "guest" ? await visitor(text, over, pl) : await student(text, over, who);
    assert.equal(state.done, false, `${text}: the turn waited for the decide call`);
    assert.equal(out.response.state, "ok", text);
    assert.ok((out.response.message ?? "") !== "", text);
  }
});

// S-26 step 1: "add <programme> to my shortlist" took 8.5 s to the first word because nothing was said until the decide call and the site search were done.
const hex = (n: number) => String(n).padStart(24, "a");
const FOUND = { data: { total: 1, universities: [{ id: hex(1), name: "University of Toronto", city: "Toronto", country: "Canada", courses: [{ course_id: hex(11), course_name: "Master of Science in Computer Science", course_slug: "c-11" }] }] } };
const screenOf = (severity: "none" | "possible"): StudentGraphDeps["safetyScreen"] => ({ authenticated: true, timeoutMs: 2000, provider: { kind: "mock", model: "screen-fake",
  generate: async <T,>(): Promise<T> => ({ severity, likelyBenign: severity === "none", rationale: "test" }) as T } });
async function addTurn(text: string, severity: "none" | "possible", searchMs = 300) {
  const events: string[] = [];
  const leads: string[] = [];
  const over: Partial<StudentGraphDeps> = { ...slowDecide(dec({ intent: "navigate_steps", move: "add_to_shortlist" as DecideOutput["move"] }), { done: false, started: 0 }, searchMs),
    siteSearchTenants: [vy], safetyScreen: screenOf(severity),
    siteSearch: { search: async () => { events.push("search-start"); await new Promise((r) => setTimeout(r, searchMs)); events.push("search-end"); return FOUND; } } } as never;
  const out = await student(text, over, vy, { onLead: (l) => { events.push("lead"); leads.push(l.text); } });
  events.push("response");
  return { out, events, leads };
}

test("add to shortlist: a first line comes after the safety screen and before the site search ends, in three languages", async () => {
  for (const [text, said] of [
    ["add MSc Computer Science at University of Toronto to my shortlist", /^Looking for that programme on Vidysea\.$/],
    ["University of Toronto ka MSc Computer Science meri shortlist mein add karo", /^Vidysea par woh programme dhoondha ja raha hai\.$/],
    ["मेरी शॉर्टलिस्ट में यूनिवर्सिटी ऑफ टोरंटो का एमएससी कंप्यूटर साइंस जोड़ दो", /^Vidysea पर वह प्रोग्राम खोजा जा रहा है।$/],
  ] as const) {
    const r = await addTurn(text, "none");
    assert.equal(r.leads.length, 1, `${text}: ${r.events.join(",")}`);
    assert.match(r.leads[0]!, said, text);
    assert.ok(r.events.indexOf("lead") < r.events.indexOf("search-end"), `${text}: ${r.events.join(",")}`);
    assert.ok(r.events.indexOf("lead") < r.events.indexOf("response"), text);
    assert.ok((r.out.response.message ?? "") !== "" && r.out.response.state === "ok", text);
  }
});

test("add to shortlist: no first line when the safety screen says possible, for a stress text, or when the ask names PathLynks", async () => {
  const flagged = await addTurn("add MSc Computer Science at University of Toronto to my shortlist", "possible");
  assert.deepEqual(flagged.leads, []);
  const stressed = await addTurn("I feel so low, add MSc Computer Science at University of Toronto to my shortlist", "none");
  assert.deepEqual(stressed.leads, []);
  const elsewhere = await addTurn("add MSc Computer Science at University of Toronto to my PathLynks list", "none");
  assert.ok(elsewhere.leads.every((l) => !/Looking for that programme/.test(l)));
});

// Review cycle 1: the add line is said only when something is looked up by name, and says "programme" only when a programme is named.
test("add to shortlist: no line for a how-to question or an ask that names nothing; a bare university gets the plain 'looking that up' line", async () => {
  for (const text of ["शॉर्टलिस्ट में यूनिवर्सिटी कैसे जोड़ें", "shortlist mein university kaise add karte hain", "how do I add a university to my shortlist",
    "add it to my shortlist", "add this to my shortlist", "add all of them to my shortlist", "add 3 universities to my shortlist"]) {
    const r = await addTurn(text, "none");
    assert.deepEqual(r.leads, [], text);
  }
  const named = await addTurn("add MSc Data Science at Mannheim to my shortlist", "none");
  assert.deepEqual(named.leads, ["Looking for that programme on Vidysea."]);
  const bare = await addTurn("add TU Munich to my shortlist", "none");
  assert.deepEqual(bare.leads, ["Looking that up on Vidysea."]);
  const hl = await addTurn("TU Munich ko meri shortlist mein add karo", "none");
  assert.deepEqual(hl.leads, ["Vidysea par yeh dhoondha ja raha hai."]);
  const hi = await addTurn("मेरी शॉर्टलिस्ट में TU Munich जोड़ दो", "none");
  assert.deepEqual(hi.leads, ["Vidysea पर यह खोजा जा रहा है।"]);
});
