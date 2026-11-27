/**
 * ISS-t-039-1 (B18, scribe half; owner answer 2026-11-27 "cross confirm"): the student's approved
 * do-not-ask list reaches the scribe through the approved history (a `do_not_ask` fact).
 *   - A fact the student volunteered on a do-not-ask topic is KEPT (never dropped, D-020) but marked
 *     needsReview with a do-not-ask reason, so the counsellor cross-confirms it before it is saved.
 *   - A summary sentence that asks / plans to ask about a do-not-ask topic is removed; the rest of the
 *     record stays. Only when every line goes is the summary withheld (deterministic, B6).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { MockProvider } from "@vc/providers";
import { extractFacts, summarizeSession, stripDoNotAskAsks, REVIEW_REASONS, DO_NOT_ASK_SUMMARY_WITHHELD_REASON } from "../src/scribe/nodes.js";
import { doNotRaiseItems, buildRelevanceContext } from "../src/cards/relevance.js";
import type { ScribeTurn } from "../src/scribe/schemas.js";

const SKILLS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "skills");
const ENDED = "2026-11-27T10:00:00.000Z";

function turn(text: string, turnId = "t1"): ScribeTurn {
  return { turnId, speaker: "student", lang: "en", text, translatedText: text, ts: 1 };
}

function doNotAsk(items: unknown) {
  return {
    key: "do_not_ask",
    value: items,
    kind: "value",
    source: { type: "transcript", quote: "please do not ask", turnId: "old" },
    confidence: 1,
    validFrom: "2026-11-01T00:00:00.000Z",
    purposeTags: ["profile_synthesis"],
    sensitivity: "low",
    factId: "f-dna",
    studentId: "stu-1",
    tenantId: "t-1",
  };
}

async function extract(text: string, candidates: { key: string; value: unknown; quote: string }[], items: string[]) {
  const provider = new MockProvider({
    responses: {
      "fact-extraction": {
        facts: candidates.map((c) => ({ key: c.key, value: c.value, source: { type: "transcript", quote: c.quote, turnId: "t1" }, confidence: 0.9, sensitivity: "low" })),
      },
    },
  });
  return extractFacts({ turns: [turn(text)], sessionEndedAt: ENDED, approvedContext: items.length ? [doNotAsk(items)] : [] }, { provider, skillsDir: SKILLS_DIR });
}

test("ISS-t-039-1: a volunteered fact on a do-not-ask item is kept, needsReview, with the do-not-ask cross-confirm reason; other facts are not", async () => {
  const text = "I want to study in Canada and my family income is 8 lakh.";
  const out = await extract(text, [
    { key: "family_income", value: "8 lakh", quote: "my family income is 8 lakh" },
    { key: "target_country", value: "Canada", quote: "I want to study in Canada" },
  ], ["family_income"]);
  const income = out.facts.find((f) => f.key === "family_income");
  assert.ok(income, "kept, never dropped (D-020)");
  assert.equal(income!.needsReview, true);
  assert.ok(income!.reviewReasons?.includes(REVIEW_REASONS.doNotAsk), "carries the cross-confirm reason");
  const country = out.facts.find((f) => f.key === "target_country");
  assert.ok(country);
  assert.ok(!(country!.reviewReasons ?? []).includes(REVIEW_REASONS.doNotAsk), "an unrelated fact is not flagged");
});

test("ISS-t-039-1: topic items and spaced spellings match (visa topic, 'family income'); no list -> no flag", async () => {
  const text = "My visa interview is in May.";
  const visa = await extract(text, [{ key: "visa_interview_month", value: "May", quote: "My visa interview is in May" }], ["visa"]);
  assert.ok(visa.facts[0]!.reviewReasons?.includes(REVIEW_REASONS.doNotAsk));
  const spaced = await extract("My dad's income is 8 lakh.", [{ key: "parent_earnings", value: "family income 8 lakh", quote: "My dad's income is 8 lakh" }], ["family income"]);
  assert.ok(spaced.facts[0]!.reviewReasons?.includes(REVIEW_REASONS.doNotAsk));
  const none = await extract(text, [{ key: "visa_interview_month", value: "May", quote: "My visa interview is in May" }], []);
  assert.ok(!(none.facts[0]!.reviewReasons ?? []).includes(REVIEW_REASONS.doNotAsk));
});

test("ISS-t-039-1: list forms, fillers, plurals, key-topic words and short Devanagari items all become items", () => {
  const labels = (value: unknown) => doNotRaiseItems([{ key: "do_not_ask", value }]).map((i) => i.label);
  assert.deepEqual(labels("family income, visa and loans"), ["family income", "visa", "loans"]);
  assert.deepEqual(labels({ topics: ["about my family income"] }), ["family income"]);
  assert.deepEqual(labels(["आय"]), ["आय"], "a two-letter Devanagari item is kept");
  assert.deepEqual(labels(["ab"]), [], "a two-letter Latin item is too short");
  const fees = doNotRaiseItems([{ key: "do_not_ask", value: ["fees"] }]);
  assert.ok(fees[0]!.pattern.test("What is your tuition budget?"), "a key-topic word stands for its topic (fees -> budget)");
  const sibling = doNotRaiseItems([{ key: "do_not_ask", value: ["sibling"] }]);
  assert.ok(sibling[0]!.pattern.test("both siblings study"), "plural");
  assert.ok(!sibling[0]!.pattern.test("siblingwise"), "whole words only");
});

test("ISS-t-039-1 review: Devanagari conjunctions split only as words; key fragments do not widen to a topic; meta fields are not items", () => {
  const labels = (value: unknown) => doNotRaiseItems([{ key: "do_not_ask", value }]).map((i) => i.label);
  assert.deepEqual(labels("विश्वविद्यालय"), ["विश्वविद्यालय"]);
  assert.deepEqual(labels("समस्या"), ["समस्या"]);
  assert.deepEqual(labels("आय और वीज़ा"), ["आय", "वीज़ा".normalize("NFD")]);
  // A nukta letter typed as one code point (U+095B) or as base + U+093C matches either way.
  const precomposed = "वीज़ा", decomposed = "वीज़ा";
  for (const [item, text] of [[precomposed, decomposed], [decomposed, precomposed]]) {
    assert.ok(doNotRaiseItems([{ key: "do_not_ask", value: [item] }])[0]!.pattern.test(`मेरा ${text} इंटरव्यू`), "nukta either way");
  }
  assert.deepEqual(labels(["the uk"]), ["the uk"], "a filler-stripped item too short to stand alone keeps its filler");
  assert.ok(doNotRaiseItems([{ key: "do_not_ask", value: ["the uk"] }])[0]!.pattern.test("Is the UK on your list?"));
  assert.deepEqual(labels("Arts & Humanities"), ["arts & humanities"]);
  assert.deepEqual(labels({ topic: "visa", since: "2026-11-01", reason: "personal" }), ["visa"]);
  const one = (w: string) => doNotRaiseItems([{ key: "do_not_ask", value: [w] }])[0]!.pattern;
  assert.ok(!one("feelings").test("What is your tuition budget?"), "feelings is not the budget topic");
  assert.ok(one("feelings").test("How are your feelings about moving?"));
  assert.ok(!one("feedback").test("fees are high"));
});

test("ISS-t-039-1 review: cards keep hiding a literal do-not-ask word whose key-topic pattern would miss it", () => {
  for (const [word, card] of [["english", "How is your English?"], ["timeline", "What is your timeline?"], ["departure", "Planned departure month?"]]) {
    const ctx = buildRelevanceContext([{ ...doNotAsk([word]), id: "x" } as never], []);
    assert.ok(ctx.doNotRaise[0]!.pattern.test(card), `${word} -> ${card}`);
  }
});

test("ISS-t-039-1: the live cards use the same items (one rule)", () => {
  const ctx = buildRelevanceContext([{ ...doNotAsk("family income, visa"), id: "x" } as never], []);
  assert.deepEqual(ctx.doNotRaise.map((d) => d.label), ["family income", "visa"]);
});

test("ISS-t-039-1: a do-not-ask set in this same session also flags this session's facts", async () => {
  const provider = new MockProvider({ responses: { "fact-extraction": { facts: [
    { key: "do_not_ask", value: ["family income"], source: { type: "transcript", quote: "please don't ask about family income", turnId: "t1" }, confidence: 0.95, sensitivity: "low" },
    { key: "family_income", value: "8 lakh", source: { type: "transcript", quote: "it is 8 lakh", turnId: "t1" }, confidence: 0.9, sensitivity: "low" },
  ] } } });
  const out = await extractFacts({ turns: [turn("please don't ask about family income, it is 8 lakh")], sessionEndedAt: ENDED, approvedContext: [] }, { provider, skillsDir: SKILLS_DIR });
  assert.ok(out.facts.find((f) => f.key === "family_income")!.reviewReasons?.includes(REVIEW_REASONS.doNotAsk));
  assert.ok(!(out.facts.find((f) => f.key === "do_not_ask")!.reviewReasons ?? []).includes(REVIEW_REASONS.doNotAsk));
});

test("ISS-t-039-1: an item cannot match across two fact fields", async () => {
  const out = await extract("I like my family. income tax is boring.", [{ key: "hobby", value: "family", quote: "income tax is boring" }], ["family income"]);
  assert.ok(!(out.facts[0]!.reviewReasons ?? []).includes(REVIEW_REASONS.doNotAsk));
});

async function summarize(summary: string, items: unknown, facts: unknown[] = []) {
  const provider = new MockProvider({ responses: {} });
  // The approved-history check (T-045) sees the already-stripped candidate and clears it.
  provider.setResponse("session-summary", (input: any) => input.task === "verify-approved-history"
    ? { verdict: "clear", confidence: 1, reviewedFactIds: input.approvedContext.map((f: any) => f.factId), reviewedRanges: [{ start: 0, end: input.candidate.length }], offendingSpans: [] }
    : { summary });
  return summarizeSession(
    { turns: [turn("I want to study in Canada.")], facts, approvedContext: items ? [doNotAsk(items)] : [] },
    { provider, skillsDir: SKILLS_DIR },
  );
}

const ITEMS = doNotRaiseItems([{ key: "do_not_ask", value: ["family income"] }]);
const strip = (s: string) => stripDoNotAskAsks(s, ITEMS).summary;

test("ISS-t-039-1: only the sentence that asks about a do-not-ask item is removed; the record stays", async () => {
  const out = await summarize("Wants Canada. Next session, ask about the family income. Prefers a 2027 intake.", ["family_income"]);
  assert.equal(out.summary, "Wants Canada. Prefers a 2027 intake.");
  assert.equal(out.summaryWithheldReason, undefined);
});

test("ISS-t-039-1: ask phrasings (English, Hinglish, Devanagari) are caught", () => {
  for (const s of [
    "Still need to confirm the family_income figure.",
    "Family income is still unclear; follow up.",
    "Agla session: family income ke baare mein puchhna hai.",
    "Discuss family income next time.",
    "Family income to be confirmed.",
    "Family income TBD.",
    "Revisit the family-income question.",
    "Family income ke baare mein pata karna hai.",
    "Family income ke baare mein baat karni hai.",
    "अगली बार family income के बारे में पूछना है।",
    "We are yet to learn the family income.",
    "Student didn't mention it, follow up on family income.",
    "पटना family income पूछना है।",
    "Do not forget to ask about family income.",
    "Don't hesitate to follow up on family income.",
    "Ask Mrs. Sharma about family income.",
    "Pending: family income.",
    "Agenda for the next session: family income.",
    "We will be discussing family income.",
    "Family income puchhunga.",
    "Family income ki jankari leni hai.",
    "Make an enquiry about family income.",
    "Ask about it, and family income too.",
  ]) assert.equal(strip(s), "", s);
});

test("ISS-t-039-1 review: markdown and colon-less ask headings make their bullets asks", () => {
  assert.equal(strip("Wants Canada.\n**Follow up:**\n- family income\n- IELTS date"), "Wants Canada.\n**Follow up:**\n- IELTS date");
  assert.equal(strip("Wants Canada.\n## Next steps\n- family income"), "Wants Canada.");
  assert.equal(strip("Wants Canada.\n**Follow-ups**\n- family income"), "Wants Canada.");
  assert.equal(strip("Wants Canada.\nNext session:\n- family income\n- IELTS date"), "Wants Canada.\nNext session:\n- IELTS date");
  assert.equal(strip("Wants Canada.\nNext steps\n- family income"), "Wants Canada.");
  assert.equal(strip("Wants Canada.\nFollow up on family income:\n- salary slips\n- ITR"), "Wants Canada.", "an asking heading about the item takes its bullets");
  assert.equal(strip("Notes:\n- Ask about family income. Wants Canada."), "Notes:\n- Wants Canada.", "the bullet marker stays");
});

test("ISS-t-039-1 review: a clause about another topic in the same sentence stays", () => {
  assert.equal(strip("Wants Canada and needs to confirm intake; family income is 8 lakh."), "Wants Canada and needs to confirm intake; family income is 8 lakh.");
  assert.equal(strip("Needs to confirm intake; ask about family income."), "Needs to confirm intake.");
  assert.equal(strip("No update; ask about family income next session."), "No update.", "a negation in the clause before does not cancel the ask");
  assert.equal(strip("Wants Canada and a 2027 intake, and we still need to confirm family income."), "Wants Canada and a 2027 intake.");
  assert.equal(strip("Wants Canada; ask about family income."), "Wants Canada.");
  assert.equal(strip("Family income is still unclear; follow up. Wants Canada."), "Wants Canada.");
});

test("ISS-t-039-1: a heading with an ask cue makes its bullets asks; other bullets and lines stay", () => {
  assert.equal(strip("Wants Canada.\nFollow up on:\n- family income\n- IELTS date"), "Wants Canada.\nFollow up on:\n- IELTS date");
  assert.equal(strip("Wants Canada.\nFollow up on:\n- family income\nScores 8.5 in IELTS."), "Wants Canada.\nScores 8.5 in IELTS.");
  assert.equal(strip("Facts:\n- family income is 8 lakh"), "Facts:\n- family income is 8 lakh", "a record heading is not an ask");
});

test("ISS-t-039-1: records, past tenses, negations and other topics are not removed", () => {
  for (const s of [
    "Shared that the family income is 8 lakh; wants Canada.",
    "The counsellor asked about family income and the student shared it.",
    "Family income was confirmed as 8 lakh.",
    "Did not ask about family income, as requested.",
    "No need to ask about family income.",
    "Family income ke baare mein mat puchhna.",
    "Next session, ask about the IELTS date.",
    "Student declined to discuss family income.",
    "Family income was not discussed, as the student requested.",
    "Family income is 8 lakh, so the student needs to apply for a loan.",
    "Maine family income ke baare mein pucha tha.",
    "family income के बारे में पूछा गया था।",
  ]) assert.equal(strip(s), s, s);
  const fees = doNotRaiseItems([{ key: "do_not_ask", value: ["fees"] }]);
  for (const s of ["Scholarship will cover tuition.", "Parents will raise funds for the fees.", "Plans to explore loan options."]) {
    assert.equal(stripDoNotAskAsks(s, fees).summary, s, s);
  }
});

test("ISS-t-039-1: when every line asks about a do-not-ask item the summary is withheld with the reason", async () => {
  const out = await summarize("Next session, ask about the family income.", ["family_income"]);
  assert.equal(out.summary, "");
  assert.equal(out.summaryWithheldReason, DO_NOT_ASK_SUMMARY_WITHHELD_REASON);
  const noList = await summarize("Next session, ask about the family income.", null);
  assert.equal(noList.summary, "Next session, ask about the family income.");
});

test("ISS-t-039-1: a do-not-ask fact from this session's facts also applies to the summary", async () => {
  const fact = { key: "do_not_ask", value: ["family income"], source: { type: "transcript", quote: "don't ask", turnId: "t1" },
    confidence: 0.9, validFrom: ENDED, purposeTags: ["profile_synthesis"], sensitivity: "low" };
  const out = await summarize("Wants Canada. Ask about the family income.", null, [fact]);
  assert.equal(out.summary, "Wants Canada.");
});
