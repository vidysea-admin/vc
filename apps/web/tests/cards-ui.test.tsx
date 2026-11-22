/**
 * T-072 (B25): the counsellor reference screen's labels and view contract (U1). The panel markup
 * tests join this file in U4. Static markup only, no browser (the real-browser run is separate).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { isScriptLike } from "@vc/schemas";
import * as localeLabels from "../src/components/labels";
import * as contracts from "../src/server/contracts";

type Dict = { labels: Record<string, string>; enums: Record<string, Record<string, string>> };
const dict = (locale: "en" | "hi"): Dict => (localeLabels as unknown as { getDictionary(l: "en" | "hi"): Dict }).getDictionary(locale);

const NEW_LABEL_KEYS = [
  "liveTitle", "liveLinkHome", "referenceScreen", "referenceDemoData", "sectionPreBrief", "preBriefKnown", "preBriefOpen",
  "preBriefDoNotAsk", "sectionCards", "quietMode", "refreshCards", "cardsNone", "cardsHeld", "cardsSuppressed", "cardsDropped",
  "cardSources", "stateConsentRequired", "stateAccessRefused", "stateEscalated", "stateCardsUnavailable",
];
const NEW_ENUMS: Record<string, string[]> = {
  cardType: ["widen", "challenge", "clarify", "compare", "evidence", "check-in"],
  escalationLevel: ["concern", "crisis"],
  sourceKind: ["transcript", "profile", "kb"],
};

test("new labels exist in both dictionaries and hi is Devanagari (B25.6)", () => {
  const en = dict("en"), hi = dict("hi");
  for (const key of NEW_LABEL_KEYS) {
    assert.ok(key in en.labels, `English label missing: ${key}`);
    assert.ok(key in hi.labels, `Hindi label missing: ${key}`);
    for (const [locale, text] of [["en", en.labels[key]], ["hi", hi.labels[key]]] as const) {
      assert.ok(text && text.trim().length > 0, `${locale}.${key} is empty`);
      assert.ok(text.split(/\s+/).length <= 6, `${locale}.${key} is longer than 6 words`);
      assert.equal(/[.!]$/.test(text), false, `${locale}.${key} ends with . or !`);
      assert.equal(isScriptLike(text, "evidence"), false, `${locale}.${key} reads as a script`);
      assert.equal(/feedback|useful|saved/i.test(`${key} ${text}`), false, `${locale}.${key} is a feedback label (B25.7)`);
    }
    assert.match(hi.labels[key]!, /[ऀ-ॿ]/, `hi.${key} has no Devanagari`);
  }
  for (const [group, keys] of Object.entries(NEW_ENUMS)) {
    assert.ok(en.enums[group], `English enum group missing: ${group}`);
    assert.ok(hi.enums[group], `Hindi enum group missing: ${group}`);
    assert.deepEqual(Object.keys(en.enums[group]!).sort(), [...keys].sort(), `en ${group}`);
    assert.deepEqual(Object.keys(hi.enums[group]!).sort(), [...keys].sort(), `hi ${group}`);
    for (const key of keys) {
      for (const [locale, text] of [["en", en.enums[group]![key]!], ["hi", hi.enums[group]![key]!]] as const) {
        assert.ok(text.trim().length > 0 && text.split(/\s+/).length <= 6, `${locale}.${group}.${key}`);
        assert.equal(/[.!]$/.test(text), false, `${locale}.${group}.${key}`);
        assert.equal(isScriptLike(text, "evidence"), false, `${locale}.${group}.${key}`);
      }
      assert.match(hi.enums[group]![key]!, /[ऀ-ॿ]/, `hi.${group}.${key} is untranslated`);
    }
  }
});

// ---- the view schema (B25.3, B25.4, B25.8): what the route sends and the panel renders ----

const SOURCE = { type: "transcript", id: "t1", quote: "computer science" };
const card = (id: string, type: string, prompt: string, sources: unknown[] = [SOURCE], confidence = 0.7) => ({ id, type, prompt, sources, confidence });
const PRE_BRIEF = { knownFacts: [], openQuestions: [], doNotAsk: [] };
const shown = (cards: unknown[], extra: Record<string, unknown> = {}) => ({
  state: "cards", status: "ok", cards, held: 0, suppressedByQuiet: 0, droppedCount: 0, knowledge: "ok", quiet: false, preBrief: PRE_BRIEF, ...extra,
});
const parse = (value: unknown) => {
  assert.ok(contracts.CardsViewSchema, "CardsViewSchema is exported from contracts.ts");
  return contracts.CardsViewSchema.safeParse(value);
};

test("view schema accepts a plain result and refuses what B25.3 lists, never trimming it", () => {
  const good = card("card_1", "widen", "Has the student looked at Ireland too?");
  assert.equal(parse(shown([good])).success, true, "a 1-card result is a valid view");
  assert.equal(parse(shown([])).success, true, "an empty result is a valid view");
  const four = ["a", "b", "c", "d"].map((x) => card(`card_${x}`, "compare", `Compare option ${x} with option z`));
  assert.equal(parse(shown(four)).success, false, "4 cards are refused, not cut to 3");
  assert.equal(parse(shown([card("card_n", "widen", "Has the student looked at Ireland too?", [])])).success, false, "a card with no source is refused");
  assert.equal(parse(shown([card("card_s", "clarify", "Tell the student that Canada is best.")])).success, false, "a script-like prompt is refused");
  assert.equal(parse(shown([good], { quiet: true })).success, false, "a quiet result holding a non-check-in card is refused");
  assert.equal(parse(shown([card("card_c", "check-in", "Would it help to pause and check in?")], { quiet: true })).success, true, "a quiet result holding only a check-in is valid");
  assert.equal(parse(shown([good], { extra: 1 })).success, false, "an unknown key is refused");
  assert.equal(parse(shown([good], { status: "ai_unavailable" })).success, false, "a planner status never reaches the panel as cards");
});

test("escalation view carries the level and the turn id only (B25.4)", () => {
  assert.equal(parse({ state: "escalated", level: "crisis", turnId: "t3" }).success, true);
  assert.equal(parse({ state: "escalated", level: "concern", turnId: "t3" }).success, true);
  assert.equal(parse({ state: "escalated", level: "crisis", turnId: "t3", message: "MARKER" }).success, false, "message is not allowed on the view");
  assert.equal(parse({ state: "escalated", level: "crisis", turnId: "t3", matched: ["MARKER"] }).success, false, "matched is not allowed on the view");
  assert.equal(parse({ state: "escalated", level: "crisis", turnId: "t3", cards: [] }).success, false, "no cards key on an escalation");
  for (const state of ["consent_required", "authorization_refused", "cards_unavailable"]) assert.equal(parse({ state }).success, true, state);
  assert.equal(parse({ state: "consent_required", reason: "x" }).success, false, "no extra detail on a refusal");
});
