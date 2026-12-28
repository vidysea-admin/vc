// 28 Dec (w5 guest): a scholarship ask is not an ask for private records; a career reason after a why question is not a college ask.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const PRIVATE = /private hain|are private|निजी हैं|Aapke grades/;
async function guestAsk(text: string, partner: string, verdict: string, decided?: Record<string, unknown>) {
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict, masked: text, reason: "x" } as never } });
  const understand = decided ? { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => decided) as never } }) } : undefined;
  const d = { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 }, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false, ...(understand ? { understand } : {}) };
  const out = await runStudentTurn(d as never, { mode: "anonymous", text, publicPartner: partner } as never);
  return { said: out.response.message ?? "", out };
}

const SCHOLAR = ["scholarship dhundo mere liye", "scholarship chahiye mujhe", "mere liye scholarships batao", "मेरे लिए स्कॉलरशिप ढूंढो", "find scholarships for me", "mere liye college dhundo", "mere liye course dhundo"];
test("a guest's find-for-me ask is not a private-records ask, even when the judge says stored_data", async () => {
  for (const t of SCHOLAR) for (const p of ["vidysea-dev", "pathlynks-preprod"]) {
    const r = await guestAsk(t, p, "stored_data");
    assert.doesNotMatch(r.said, PRIVATE, `${p}: ${t} -> ${r.said.slice(0, 80)}`);
    if (p === "vidysea-dev") assert.match(r.said, /Finder/, `${t}: the site tool is named`);
  }
});
test("a real ask for private records keeps the private text", async () => {
  for (const t of ["mere marks dikhao", "mera result dikhao", "show my results"]) {
    const r = await guestAsk(t, "vidysea-dev", "stored_data");
    assert.match(r.said, PRIVATE, t);
  }
});

// ---- A: a career reason after a why question ----
const base = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "open_page", searchText: null, countries: [], question: null, options: [], picks: [], about: "none" };
const WHY = [{ q: "I want to become a pilot", a: "What draws you to becoming a pilot?" }];
async function reasonTurn(text: string, decided: Record<string, unknown>, context = WHY, partner = "pathlynks-preprod") {
  // Echo judge: every question (the earlier turns too) is general and comes back unmasked.
  const echo = (r: unknown) => ({ verdict: "general", masked: (r as { question: string }).question.replace(/^<<<GUEST_QUESTION\n/, "").replace(/\nGUEST_QUESTION>>>$/, ""), reason: "x" });
  const judge = new MockProvider({ responses: { "guest-privacy-judge": echo as never } });
  const understand = { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => ({ ...base, ...decided })) as never } }) };
  const provider = new MockProvider({ responses: {} });
  const d = { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 }, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false, understand };
  const out = await runStudentTurn(d as never, { mode: "anonymous", text, publicPartner: partner, context } as never);
  return { said: out.response.message ?? "", out, sent: JSON.stringify(provider.calls) };
}
const REASONS: readonly [string, string][] = [
  ["Because I love flying and my uncle is one", "pilot aviation"], ["Because I like helping people and my aunt is a nurse", "nursing"],
  ["mujhe udna pasand hai aur mere chacha pilot hain", "pilot"], ["I enjoy drawing and my brother is an architect", "architecture"],
];
test("a reason for a career wish never opens the other site's search, whatever move the model picked", async () => {
  for (const [text, searchText] of REASONS) for (const move of ["open_page", "cross_question", "ask_why"]) {
    const r = await reasonTurn(text, { move, searchText, question: move === "open_page" ? null : "What else?" }, [{ q: "I want to become a pilot", a: "What draws you to becoming a pilot?" }]);
    assert.doesNotMatch(r.said, /public search|Vidysea/u, `${move}: ${text} -> ${r.said.slice(0, 120)}`);
    assert.equal((r.out as { cardUi?: unknown }).cardUi, undefined, "no search card");
    assert.match(r.sent, /answered the question you asked before/u, `${move}: ${text}: the model is told this is the answer`);
    assert.match(r.sent, /exactly ONE short question about what they want to know next/u);
  }
});

test("a student who asked for a college or a country, then gave the reason, still gets the search", async () => {
  for (const [first, text, searchText] of [["I want to do BTech in computer science", "Because I love coding", "computer science BTech"], ["I want to study pilot training abroad", "Because I love flying", "pilot training"]] as const) {
    const r = await reasonTurn(text, { move: "open_page", searchText }, [{ q: first, a: "What draws you to it?" }]);
    assert.match(r.said, /public search|Vidysea/u, `${first} -> ${r.said.slice(0, 100)}`);
  }
});
