// 28 Dec (w5 guest): a scholarship ask is not an ask for private records; a career reason after a why question is not a college ask.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { answersCareerWhy, isFindForMeAsk } from "../src/student/classify.js";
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

// ---- repair round: both checks narrow ----
const NOT_FIND = ["find my scholarship application status", "show my applications to universities", "show colleges I applied to", "show my courses", "show my wishlist of colleges", "find the colleges I liked",
  "list my chosen universities", "find my counsellor's notes on colleges", "mere liye jo scholarships apply kiye wo batao", "show Priya's college list", "find colleges for my friend priya"];
const FIND = ["scholarship dhundo mere liye", "scholarship chahiye mujhe", "mere liye scholarships batao", "मेरे लिए स्कॉलरशिप ढूंढो", "find scholarships for me", "mere liye college dhundo", "mere liye course dhundo",
  "please find some good colleges for me", "kripya mere liye achhi university dhundo", "Search scholarships for me, please.", "कृपया मुझे कोई कॉलेज बताओ", "find me scholarships", "find me a scholarship please", "mujhe scholarship dhundh do", "mere liye scholarship dhoondh do"];
test("find-for-me is true only for the bare closed shape", () => {
  for (const t of FIND) assert.equal(isFindForMeAsk(t), true, t);
  for (const t of NOT_FIND) assert.equal(isFindForMeAsk(t), false, t);
});
test("the narrow shape: every record-like neighbour stays private on both sites when the judge says stored_data", async () => {
  for (const t of NOT_FIND) for (const p of ["vidysea-dev", "pathlynks-preprod"]) {
    const r = await guestAsk(t, p, "stored_data");
    assert.match(r.said, PRIVATE, `${p}: ${t} -> ${r.said.slice(0, 80)}`);
  }
});
test("a sentence with a lowercase name never reaches the model or a search when the judge said stored_data", async () => {
  const provider = new MockProvider({ responses: {} });
  const judge = new MockProvider({ responses: { "guest-privacy-judge": { verdict: "stored_data", masked: "", reason: "x" } as never } });
  const d = { guestPrivacyJudge: { provider: judge, timeoutMs: 2000, hedgeMs: 1500 }, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false };
  const out = await runStudentTurn(d as never, { mode: "anonymous", text: "find colleges for my friend priya", publicPartner: "vidysea-dev" } as never);
  assert.doesNotMatch(JSON.stringify(provider.calls), /priya/iu);
  assert.equal((out as { cardUi?: unknown }).cardUi, undefined);
  assert.match(out.response.message ?? "", PRIVATE);
});

const WISH_TURN = [{ q: "I want to become a pilot", a: "What draws you to becoming a pilot?" }];
test("not reasons: orders and asks after the why question are not answered as a reason", () => {
  for (const t of ["take me to the quiz", "go to the quiz page", "open the career library", "Tell me more", "Explore careers", "compare it with engineering", "show me colleges", "because I want to work abroad", "I want to study in Germany",
    "mujhe college batao", "मुझे कॉलेज बताओ", "मुझे कॉलेज चाहिए", "mujhe college chahiye", "mujhe course batao", "mujhe pilot courses chahiye", "mujhe scholarship chahiye", "mujhe quiz chahiye", "mujhe flying school join karna hai",
    "I need colleges", "i want colleges", "I need a course", "I want colleges in Pune", "I want a scholarship", "college", "Because I want my results"]) assert.equal(answersCareerWhy(t, WISH_TURN), false, t);
});
test("reasons that only mention a study word are still reasons", () => {
  for (const t of ["my uncle teaches at a university", "my dad studied at a college and loved it", "I took a course on it and loved it", "it is a good degree", "the money", "the uniform", "flying", "because I love flying and my uncle is one", "mujhe udna pasand hai", "मुझे उड़ना पसंद है और मेरे चाचा पायलट हैं",
    "money", "paisa", "salary", "पैसा", "uncle pilot hain", "mujhe izzat chahiye", "I want to make my parents proud because they worked hard", "my school had a flying club", "मुझे पैसा चाहिए"])
    assert.equal(answersCareerWhy(t, WISH_TURN), true, t);
});
test("only the wish turn the why belongs to counts, not the whole chat", () => {
  assert.equal(answersCareerWhy("because I love flying", [{ q: "colleges in Germany", a: "Here are some." }, ...WISH_TURN]), true);
  assert.equal(answersCareerWhy("because I love coding", [{ q: "I want to do BTech in computer science", a: "What draws you to it?" }]), false);
});
test("through the graph (fake model: asserts the note and the absence of a card): neighbours keep their path, reasons are answered", async () => {
  for (const t of ["take me to the quiz", "open the career library", "Explore careers"]) {
    const r = await reasonTurn(t, { move: "open_page", searchText: "pilot aviation" });
    assert.notEqual(r.said, "", t); // the path is the one before this unit: the unit-level test above shows the guard is off for them
  }
  const old = await reasonTurn("because I love flying", { move: "open_page", searchText: "pilot" }, [{ q: "colleges in Germany", a: "Here are some." }, ...WHY]);
  assert.equal((old.out as { cardUi?: unknown }).cardUi, undefined);
  assert.match(old.sent, /answered the question you asked before/u);
  const hi = await reasonTurn("मुझे उड़ना पसंद है और मेरे चाचा पायलट हैं", { move: "open_page", searchText: "pilot", lang: "hi" }, [{ q: "मुझे पायलट बनना है", a: "आपको पायलट बनने की ओर क्या खींचता है?" }]);
  assert.equal((hi.out as { cardUi?: unknown }).cardUi, undefined);
  assert.match(hi.sent, /answered the question you asked before/u);
  const uni = await reasonTurn("my uncle teaches at a university", { move: "open_page", searchText: "pilot" });
  assert.match(uni.sent, /answered the question you asked before/u);
});
test("signed in (fake model: asserts the note and the absence of a card): the reason after a why question is answered", async () => {
  const echo = (r: unknown) => ({ verdict: "general", masked: (r as { question: string }).question, reason: "x" });
  const provider = new MockProvider({ responses: {} });
  const understand = { env: {}, onTurn: () => undefined, provider: new MockProvider({ responses: { "student-turn-decide": (() => ({ ...base, move: "open_page", searchText: "pilot aviation" })) as never } }) };
  const d = { guestPrivacyJudge: { provider: new MockProvider({ responses: { "guest-privacy-judge": echo as never } }), timeoutMs: 2000, hedgeMs: 1500 }, kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false, understand };
  const out = await runStudentTurn(d as never, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "pathlynks-preprod" }, threadId: "t-1", turnId: "u-1", text: "because I love flying and my uncle is one",
    memory: { revision: "r1", facts: [], messages: [{ role: "user", text: "I want to become a pilot" }, { role: "assistant", text: "What draws you to becoming a pilot?" }] } } as never);
  assert.doesNotMatch(out.response.message ?? "", /public search|Vidysea/u);
  assert.match(JSON.stringify(provider.calls), /answered the question you asked before/u);
});
