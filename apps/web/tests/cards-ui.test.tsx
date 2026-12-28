/**
 * T-072 (B25): the counsellor reference screen's labels and view contract (U1). The panel markup
 * tests join this file in U4. Static markup only, no browser (the real-browser run is separate).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { isScriptLike } from "@vc/schemas";
import { CardsPanel, buildCardsRequest, cardsViewToPanel, createPanelController, loadCards, refreshButtonProps } from "../src/components/CardsPanel";
import { UiLabel } from "../src/components/ApprovalScreen";
import { requestCards } from "../src/server/cards-service";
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



// ---------------------------------------------------------------------------
// U4: the panel markup (B25.1, B25.2, B25.4, B25.5, B25.6, B25.7, B25.8, B25.9)
// ---------------------------------------------------------------------------

const REQUEST = {
  sessionId: "demo-live-session-1",
  studentId: "demo-student-5",
  quiet: false,
  turns: [
    { turnId: "t1", speaker: "student" as const, lang: "en", text: "I am thinking about computer science in Canada.", translatedText: "I am thinking about computer science in Canada.", ts: 1 },
    { turnId: "t2", speaker: "counsellor" as const, lang: "en", text: "What matters most to you about the city?", translatedText: "What matters most to you about the city?", ts: 2 },
  ],
};
const T_SRC = { type: "transcript", id: "t1", quote: "computer science in Canada" };
const P_SRC = { type: "profile", id: "vc-synthetic-demo:demo-live-fact-dest", quote: "NOT-SHOWN-PROFILE-QUOTE" };
const K_SRC = { type: "kb", id: "kb-demo-canada-cs-fees" };
const widen = card("card_w", "widen", "Besides Canada, has the student looked at Ireland?", [T_SRC, P_SRC, K_SRC], 0.8);
const compare = card("card_c", "compare", "Compare the 20 lakh limit with published tuition.", [K_SRC], 0.5);
const checkIn = card("card_i", "check-in", "Would it help to pause and check in?", [T_SRC], 1);
const view = (cards: unknown[], extra: Record<string, unknown> = {}) => ({ ...shown(cards), ...extra });
type Locale = "en" | "hi";
const html = (v: unknown, locale: Locale = "en", request: typeof REQUEST | null = REQUEST) =>
  renderToStaticMarkup(<CardsPanel request={request} initialView={v} initialLocale={locale} thumbsEnabled />);
const dictOf = (l: Locale) => dict(l);

/** Text nodes of static markup, entity-decoded and trimmed (the ui.test.tsx pattern). */
function textNodes(markup: string): string[] {
  const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'");
  return [...markup.replace(/<!-- -->/g, "").matchAll(/>([^<]+)</g)].map((m) => decode(m[1]!).trim()).filter((t) => t.length > 0);
}

test("reference screen notice in en and hi; an unknown locale falls back to English (B25.1)", () => {
  for (const locale of ["en", "hi"] as const) {
    const nodes = textNodes(html(view([widen]), locale));
    assert.ok(nodes.includes(dictOf(locale).labels.referenceScreen!), `${locale}: Reference screen chip`);
    assert.ok(nodes.includes(dictOf(locale).labels.referenceDemoData!), `${locale}: Synthetic demo data chip`);
  }
  const unknown = textNodes(html(view([widen]), "fr" as never));
  assert.ok(unknown.includes("Reference screen") && unknown.includes("Synthetic demo data"));
  const none = textNodes(html({ state: "cards_unavailable" }, "hi", null));
  assert.ok(none.includes(dictOf("hi").labels.referenceScreen!), "the notice shows on every state");
});

test("home page links to the live panel with a label (B25.1)", () => {
  const src = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.match(src, /href="\/sessions\/live"/);
  assert.match(src, /data-testid="live-cards-link"/);
  assert.match(src, /name="liveLinkHome"/);
  for (const locale of ["en", "hi"] as const) {
    const label = renderToStaticMarkup(<UiLabel name="liveLinkHome" initialLocale={locale} />);
    assert.equal(label, dictOf(locale).labels.liveLinkHome);
  }
});

test("card shows type, prompt, confidence and sources; a transcript source shows its quote, others kind and id only (B25.2)", () => {
  const out = html(view([widen, compare]));
  const nodes = textNodes(out);
  assert.ok(nodes.includes("Widen") && nodes.includes("Compare"), "type labels");
  assert.ok(nodes.includes(widen.prompt) && nodes.includes(compare.prompt), "prompts");
  assert.ok(nodes.includes("80%") && nodes.includes("50%"), "confidence as NN%");
  assert.equal((out.match(/class="conf"/g) ?? []).length, 2, "one .conf meter per card");
  assert.ok(nodes.includes("computer science in Canada"), "the transcript quote");
  assert.equal(out.includes("NOT-SHOWN-PROFILE-QUOTE"), false, "a profile source shows no quote");
  assert.ok(nodes.includes("Transcript") && nodes.includes("Profile") && nodes.includes("Knowledge base"), "source kind labels");
  for (const id of ["t1", P_SRC.id, K_SRC.id]) assert.ok(nodes.includes(id), `source id ${id}`);
});

test("sources are open without a click, and all three of a 3-source card are in the markup (B25.2)", () => {
  const out = html(view([widen]));
  assert.equal((out.match(/<details open/g) ?? []).length, 1);
  const block = out.slice(out.indexOf("<details open"), out.indexOf("</details>"));
  for (const id of ["t1", P_SRC.id, K_SRC.id]) assert.ok(block.includes(id), id);
  assert.equal((html(view([widen, compare, checkIn])).match(/<details open/g) ?? []).length, 3);
});

test("confidence 0.0 and 1.0 render as 0% and 100% (B25.2)", () => {
  const nodes = textNodes(html(view([card("card_z", "evidence", "Published fees are on the cited record.", [K_SRC], 0), card("card_o", "compare", "Compare fees with the budget.", [K_SRC], 1)])));
  assert.ok(nodes.includes("0%") && nodes.includes("100%"));
});

test("check-in card comes first whatever the order of the result (B25.2)", () => {
  const out = html(view([widen, compare, checkIn]));
  const order = [...out.matchAll(/data-card-type="([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ["check-in", "widen", "compare"], "check-in first, the rest in the result's order");
  assert.deepEqual(contentsOrder(order), order);
});
const contentsOrder = (xs: (string | undefined)[]) => [...xs];

test("never renders more than three cards: a 4-card result shows the unavailable state, not a cut-down list (B25.3)", () => {
  const four = ["a", "b", "c", "d"].map((x) => card(`card_${x}`, "compare", `Compare option ${x} with the budget.`));
  const out = html(shown(four));
  assert.equal((out.match(/data-card-type=/g) ?? []).length, 0, "no card at all");
  assert.ok(out.includes('data-state="cards_unavailable"'));
  assert.ok(textNodes(out).includes("Cards unavailable right now"));
  const refused: unknown[] = [
    shown([card("card_n", "widen", "Has the student looked at Ireland too?", [])]),
    shown([card("card_s", "clarify", "Tell the student that Canada is best.")]),
    shown([widen], { quiet: true }),
    "a string", null, 7, {}, { state: "cards" },
  ];
  for (const v of refused) {
    assert.deepEqual(cardsViewToPanel(v), { state: "cards_unavailable" }, JSON.stringify(v)?.slice(0, 60));
    assert.equal(html(v).includes("data-card-type"), false);
  }
});

test("escalation shows the level and the turn id, no card, no pre-brief; message and matched appear nowhere (B25.4)", async () => {
  const MARK = "ESC-MARKER-5521";
  for (const level of ["crisis", "concern"] as const) {
    const engine = { status: "escalated", cards: [], escalation: { type: "escalation", level, message: `m ${MARK}`, matched: [MARK], turnId: "t2" } };
    const reply = await requestCards({ liveCards: async () => engine as never }, REQUEST);
    const props = { request: REQUEST, initialView: reply.body, initialLocale: "en" as const };
    assert.equal(JSON.stringify(reply.body).includes(MARK), false, "not in the response body");
    assert.equal(JSON.stringify(props).includes(MARK), false, "not in the props handed to the client panel");
    for (const locale of ["en", "hi"] as const) {
      const out = html(reply.body, locale);
      assert.equal(out.includes(MARK), false, "not in the markup");
      const nodes = textNodes(out);
      assert.ok(nodes.includes(dictOf(locale).enums.escalationLevel![level]!), `${locale}: level label`);
      assert.ok(nodes.includes(dictOf(locale).labels.stateEscalated!));
      assert.ok(nodes.includes("t2"), "the flagged turn id");
      assert.ok(out.includes('data-testid="escalation-block"'));
      assert.equal(out.includes("data-card-type"), false, "no card");
      assert.equal(out.includes('data-testid="pre-brief"'), false, "no pre-brief");
    }
  }
  // a view that wrongly carries the engine's text is refused whole
  assert.deepEqual(cardsViewToPanel({ state: "escalated", level: "crisis", turnId: "t2", message: MARK, matched: [MARK] }), { state: "cards_unavailable" });
});

test("error states show their plain label and no card, in en and hi (B25.5)", () => {
  const states: [string, "stateConsentRequired" | "stateAccessRefused" | "stateCardsUnavailable"][] = [
    ["consent_required", "stateConsentRequired"], ["authorization_refused", "stateAccessRefused"], ["cards_unavailable", "stateCardsUnavailable"],
  ];
  for (const locale of ["en", "hi"] as const) {
    for (const [state, key] of states) {
      const out = html({ state }, locale);
      assert.ok(textNodes(out).includes(dictOf(locale).labels[key]!), `${locale} ${state}`);
      assert.ok(out.includes(`data-state="${state}"`));
      assert.equal(out.includes("data-card-type"), false);
      assert.equal(out.includes('data-testid="pre-brief"'), false);
    }
  }
  assert.ok(textNodes(html({ state: "invalid", issues: ["turns: Required"] })).includes("Request refused"));
  assert.ok(html({ state: "consent_required" }).includes("Consent required"));
  assert.ok(html({ state: "authorization_refused" }).includes("Access refused"));
});

test("no stray text in en and hi (B25.6)", () => {
  const brief = { knownFacts: [{ key: "targetCountry", value: "Canada", source: { type: "transcript", quote: "q", turnId: "e1" }, confidence: 0.9, validFrom: "2026-09-01T00:00:00.000Z", purposeTags: ["profile_synthesis"], sensitivity: "low" }], openQuestions: ["intake year"], doNotAsk: ["budget"] };
  const views = [view([widen, compare, checkIn], { held: 2, suppressedByQuiet: 0, droppedCount: 3, preBrief: brief }), view([]), view([checkIn], { quiet: true, suppressedByQuiet: 4 }), { state: "escalated", level: "crisis", turnId: "t2" }, { state: "consent_required" }, { state: "authorization_refused" }, { state: "cards_unavailable" }, { state: "invalid", issues: ["x"] }];
  for (const locale of ["en", "hi"] as const) {
    const d = dictOf(locale);
    const labels = new Set<string>([...Object.values(d.labels), ...Object.values(d.enums).flatMap((g) => Object.values(g))]);
    const data = new Set<string>([
      REQUEST.studentId, REQUEST.sessionId, ...REQUEST.turns.flatMap((t) => [t.turnId, t.text]),
      ...[widen, compare, checkIn].flatMap((c) => [c.prompt, ...(c.sources as { type: string; id: string; quote?: string }[]).flatMap((s) => [s.id, s.type === "transcript" && typeof s.quote === "string" ? s.quote : ""])]),
      "targetCountry", "Canada", "intake year", "budget", "x", "turns: Required",
    ]);
    for (const v of views) {
      const stray = textNodes(html(v, locale)).filter((t) => !labels.has(t) && !data.has(t) && !/^[\d\s%/→:·()-]+$/.test(t));
      assert.deepEqual(stray, [], `${locale}: text on screen that is neither a label nor data (${JSON.stringify(v).slice(0, 40)})`);
    }
  }
});

test("escapes card text: markup in a prompt, a quote, a source id and the student id is never live (B25.6)", () => {
  const evil = [`<script>alert(1)</script>`, `"><img src=x onerror=alert(1)>`];
  const hostile = card("card_x", "compare", evil[0]!, [{ type: "transcript", id: evil[1]!, quote: evil[1]! }]);
  const hostile2 = card("card_y", "evidence", evil[1]!, [K_SRC]);
  const out = html(view([hostile, hostile2]), "en", { ...REQUEST, studentId: evil[1]!, turns: [{ ...REQUEST.turns[0]!, text: evil[0]! }] });
  assert.equal(out.includes("<script>"), false);
  assert.equal(out.includes("<img"), false);
  assert.equal(/\sonerror=/.test(out.replace(/&quot;|&gt;|&lt;/g, "")) && /<[^>]*\sonerror=/.test(out), false);
  assert.ok(textNodes(out).includes(evil[0]!), "the prompt is shown as escaped text");
  assert.ok(out.includes("&lt;script&gt;"));
});

test("a 10,000-character single word and quote are rendered, escaped, without a throw (B25.2)", () => {
  const word = "w".repeat(10000);
  const big = card("card_big", "compare", word, [{ type: "transcript", id: "t1", quote: word }]);
  const out = html(view([big]));
  assert.ok(out.includes(word));
  assert.equal((out.match(new RegExp(word, "g")) ?? []).length, 2, "the prompt and the quote");
});

// T-050 (28 Dec) replaces the old B25.7 "no feedback anywhere" test on purpose: card feedback is now stored, so the panel has two thumbs per
// card. What stays true: no fake success (nothing says "saved" or shows a pressed thumb before the server confirmed), and the only other
// controls are the refresh button and the quiet toggle. cards-feedback.test.tsx drives the saved / failed / reload behaviour.
test("thumbs, not fake feedback: two buttons per card, none pressed or saved at rest, no other control (B25.7 replaced by T-050)", () => {
  assert.equal(existsSync(new URL("../src/app/api/cards/feedback/route.ts", import.meta.url)), true, "the feedback route exists");
  const saved = dictOf("en").labels.thumbSaved!;
  for (const [v, cards] of [[view([widen, compare, checkIn]), 3], [view([]), 0], [{ state: "cards_unavailable" }, 0], [{ state: "escalated", level: "crisis", turnId: "t2" }, 0]] as const) {
    const out = html(v);
    assert.equal((out.match(/<button/g) ?? []).length, 1 + 2 * cards, "refresh plus two thumbs per card");
    assert.equal((out.match(/<input/g) ?? []).length, 1, "exactly one input (quiet toggle)");
    assert.equal(/aria-pressed="true"/.test(out), false, "nothing is pressed before the server says so");
    assert.equal(out.includes(`>${saved}<`), false, "no saved message at rest");
  }
});

test("quiet mode: opens unticked, sends quiet, shows check-ins and a hidden count only (B25.8)", () => {
  const quietRequest = { ...REQUEST, quiet: true };
  const out = html(view([checkIn], { quiet: true, suppressedByQuiet: 4 }), "en", quietRequest);
  assert.equal(/<input[^>]*checked/.test(out), false, "the page opens unticked even if the request said quiet");
  assert.equal((out.match(/data-card-type="/g) ?? []).length, 1);
  assert.ok(out.includes('data-testid="count-suppressed"'));
  assert.match(out, /data-testid="count-suppressed">4</);
  const asked = buildCardsRequest(REQUEST, true);
  assert.equal(asked.quiet, true);
  assert.equal(buildCardsRequest(REQUEST, false).quiet, false);
  assert.equal(REQUEST.quiet, false, "the request is not mutated");
  assert.deepEqual(asked.turns, REQUEST.turns);
});

test("dropped candidates are counted, never shown (B25.8)", async () => {
  const MARK = "DROPPED-UI-MARKER-8";
  const engine = { status: "ok", cards: [widen], held: 0, suppressedByQuiet: 0, droppedCount: 2, dropped: [{ cardId: MARK, reason: "uncited", text: MARK }, { cardId: `${MARK}2`, reason: "script_like" }], knowledge: "ok", quiet: false, preBrief: PRE_BRIEF };
  const reply = await requestCards({ liveCards: async () => engine as never }, REQUEST);
  const out = html(reply.body);
  assert.equal(out.includes(MARK), false);
  assert.match(out, /data-testid="count-dropped">2</);
  assert.equal(JSON.stringify({ request: REQUEST, initialView: reply.body }).includes(MARK), false, "not in the props either");
});

test("counts shown from the result: zero, and very large (B25.2)", () => {
  const zero = html(view([]));
  for (const id of ["count-held", "count-suppressed", "count-dropped"]) assert.match(zero, new RegExp(`data-testid="${id}">0<`));
  const big = html(view([widen], { held: 999999999, suppressedByQuiet: 123456789, droppedCount: 2147483647 }));
  assert.match(big, /data-testid="count-held">999999999</);
  assert.match(big, /data-testid="count-suppressed">123456789</);
  assert.match(big, /data-testid="count-dropped">2147483647</);
  assert.ok(textNodes(zero).includes("No cards yet"), "an empty list says so in a label");
  assert.equal(zero.includes("data-card-type"), false);
});

test("pre-brief shows three headings; an empty list shows the heading only (B25.2)", () => {
  const empty = html(view([widen]));
  const nodes = textNodes(empty);
  for (const label of ["Pre-brief", "Already known", "Still open", "Do not ask"]) assert.ok(nodes.includes(label), label);
  assert.equal(empty.includes("<li") && /data-testid="pre-brief-known"/.test(empty), false, "an empty known list has no list");
  const long = "v".repeat(500);
  const fact = { key: "budget", value: long, source: { type: "transcript", quote: "q", turnId: "e1" }, confidence: 0.9, validFrom: "2026-09-01T00:00:00.000Z", purposeTags: ["profile_synthesis"], sensitivity: "low" };
  const full = html(view([widen], { preBrief: { knownFacts: [fact], openQuestions: ["intake year"], doNotAsk: ["budget limit"] } }));
  assert.ok(textNodes(full).includes(long) || full.includes(long));
  assert.ok(textNodes(full).includes("intake year") && textNodes(full).includes("budget limit"));
  const hi = textNodes(html(view([widen]), "hi"));
  for (const k of ["sectionPreBrief", "preBriefKnown", "preBriefOpen", "preBriefDoNotAsk"]) assert.ok(hi.includes(dictOf("hi").labels[k]!), `hi ${k}`);
});

test("refresh posts the request to /api/cards and fails closed (B25.3, B25.9)", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const respond = (body: unknown, ok = true): typeof fetch => (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return { ok, json: async () => body } as Response;
  }) as typeof fetch;
  const good = view([widen]);
  assert.deepEqual(await loadCards(respond(good), REQUEST, true), cardsViewToPanel(good));
  assert.equal(calls[0]!.url, "/api/cards", "same-origin relative URL");
  assert.equal(calls[0]!.init?.method, "POST");
  assert.equal(JSON.parse(String(calls[0]!.init?.body)).quiet, true);
  const four = shown(["a", "b", "c", "d"].map((x) => card(`card_${x}`, "compare", `Compare option ${x} with the budget.`)));
  assert.deepEqual(await loadCards(respond(four), REQUEST, false), { state: "cards_unavailable" });
  assert.deepEqual(await loadCards(respond("<html>"), REQUEST, false), { state: "cards_unavailable" });
  const broken = (async () => { throw new Error("network down SECRET"); }) as unknown as typeof fetch;
  assert.deepEqual(await loadCards(broken, REQUEST, false), { state: "cards_unavailable" });
  const badJson = (async () => ({ ok: true, json: async () => { throw new SyntaxError("x"); } })) as unknown as typeof fetch;
  assert.deepEqual(await loadCards(badJson, REQUEST, false), { state: "cards_unavailable" });
  assert.deepEqual(await loadCards(respond({ state: "invalid", issues: ["a"] }, false), REQUEST, false), { state: "invalid", issues: ["a"] });
});

test("the new UI files make no call to another host (B25.9)", () => {
  for (const f of ["../src/components/CardsPanel.tsx", "../src/app/sessions/live/page.tsx"]) {
    const text = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.equal(/https?:\/\//.test(text), false, `${f}: no http(s) literal`);
    assert.equal(/node:(http|https|net)\b/.test(text), false, `${f}: no node network import`);
    assert.equal(/process\.env/.test(text), false, `${f}: no process.env read`);
    assert.equal(/dangerouslySetInnerHTML/.test(text), false, `${f}: no raw html`);
    const fetches = [...text.matchAll(/\bfetch\s*\(/g)].length;
    assert.ok(fetches <= 1, `${f}: at most the one same-origin fetch`);
  }
  const panel = readFileSync(new URL("../src/components/CardsPanel.tsx", import.meta.url), "utf8");
  assert.ok(panel.includes('"/api/cards"'), "the only request is /api/cards");
});

// ---------------------------------------------------------------------------
// Review repairs (senior review, P1-P4). apps/web has no DOM and no component test framework, so the
// panel's behaviour lives in `createPanelController` (the component calls only it) and is driven here
// with controllable promises. What a test cannot reach (the checkbox onChange and the button onClick
// really calling the controller, where keyboard focus sits, the live region being announced) is proved
// by the real-browser run only (see the manifest).
// ---------------------------------------------------------------------------

type PanelView = ReturnType<typeof cardsViewToPanel>;
const VIEW_A: PanelView = { state: "cards_unavailable" };
const VIEW_B: PanelView = { state: "consent_required" };
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}
function harness() {
  const loads: { quiet: boolean; d: ReturnType<typeof deferred<PanelView>> }[] = [];
  const log: string[] = [];
  const sink = {
    setView: (v: PanelView) => { log.push(`view:${v.state}`); },
    setBusy: (b: boolean) => { log.push(`busy:${b}`); },
    setQuiet: (q: boolean) => { log.push(`quiet:${q}`); },
  };
  const controller = createPanelController((quiet) => { const d = deferred<PanelView>(); loads.push({ quiet, d }); return d.promise; }, sink);
  return { loads, log, controller };
}
const tick = () => new Promise<void>((r) => setImmediate(r));

test("quiet toggle sends quiet true then false to the one load, and Refresh re-sends the current setting (B25.8, P4)", async () => {
  const h = harness();
  const t1 = h.controller.toggle(true);
  assert.equal(h.loads.length, 1);
  assert.equal(h.loads[0]!.quiet, true, "ticking sends quiet: true");
  h.loads[0]!.d.resolve(VIEW_A); await t1;
  const t2 = h.controller.toggle(false);
  assert.equal(h.loads[1]!.quiet, false, "unticking sends quiet: false");
  h.loads[1]!.d.resolve(VIEW_A); await t2;
  const t3 = h.controller.toggle(true);
  h.loads[2]!.d.resolve(VIEW_A); await t3;
  const press = h.controller.press();
  assert.equal(h.loads.length, 4);
  assert.equal(h.loads[3]!.quiet, true, "Refresh sends the toggle's current value");
  h.loads[3]!.d.resolve(VIEW_A); await press;
  assert.deepEqual(h.log.filter((l) => l.startsWith("quiet:")), ["quiet:true", "quiet:false", "quiet:true"]);
});

test("latest request wins: a second toggle while the first is pending shows the latest result, whichever answers last (P1)", async () => {
  // the older answer arrives LAST
  const a = harness();
  const first = a.controller.toggle(true);
  const second = a.controller.toggle(false);
  a.loads[1]!.d.resolve(VIEW_B); await second;
  a.loads[0]!.d.resolve(VIEW_A); await first;
  assert.deepEqual(a.log.filter((l) => l.startsWith("view:")), ["view:consent_required"], "only the latest request's view is ever shown");
  assert.equal(a.log.at(-1), "busy:false");
  // the older answer arrives FIRST: it is ignored, and the panel stays busy until the latest answers
  const b = harness();
  const f1 = b.controller.toggle(true);
  const f2 = b.controller.toggle(false);
  b.loads[0]!.d.resolve(VIEW_A); await f1; await tick();
  assert.deepEqual(b.log.filter((l) => l.startsWith("view:")), [], "the older answer shows nothing");
  assert.equal(b.log.filter((l) => l === "busy:false").length, 0, "still busy: the latest request is in flight");
  b.loads[1]!.d.resolve(VIEW_B); await f2;
  assert.deepEqual(b.log.filter((l) => l.startsWith("view:")), ["view:consent_required"]);
  assert.equal(b.log.at(-1), "busy:false");
});

test("Refresh is ignored while a request is in flight and works when idle (P2)", async () => {
  const h = harness();
  const t = h.controller.toggle(true);
  const ignored = h.controller.press();
  assert.equal(h.loads.length, 1, "no second request while one is in flight");
  await ignored;
  h.loads[0]!.d.resolve(VIEW_A); await t;
  const again = h.controller.press();
  assert.equal(h.loads.length, 2, "idle again: Refresh sends");
  h.loads[1]!.d.resolve(VIEW_A); await again;
});

test("a load that throws ends as the unavailable state and the panel is not left busy (P1)", async () => {
  const log: string[] = [];
  const controller = createPanelController(async () => { throw new Error("boom"); }, {
    setView: (v) => { log.push(`view:${v.state}`); }, setBusy: (b) => { log.push(`busy:${b}`); }, setQuiet: () => {},
  });
  await controller.press();
  assert.deepEqual(log, ["busy:true", "view:cards_unavailable", "busy:false"]);
});

test("the Refresh button is never `disabled` while busy (focus stays), and says so with aria-disabled (P2)", () => {
  assert.equal(refreshButtonProps(true, true).disabled, false, "busy must not set disabled: a disabled button under focus drops focus to the page");
  assert.equal(refreshButtonProps(true, true)["aria-disabled"], true);
  assert.equal(refreshButtonProps(false, true)["aria-disabled"], false);
  assert.equal(refreshButtonProps(false, true).disabled, false);
  assert.equal(refreshButtonProps(false, false).disabled, true, "with nothing to send there is no request to wait for");
  const idle = html(view([widen]));
  const button = idle.match(/<button[^>]*data-testid="refresh-cards"[^>]*>/)?.[0] ?? "";
  assert.ok(button.length > 0, "the button is in the markup");
  assert.equal(/\sdisabled(=|\s|>)/.test(button), false, "idle with a request: not disabled");
  assert.ok(button.includes('aria-disabled="false"'), "idle: aria-disabled is false");
  const noRequest = html(view([widen]), "en", null).match(/<button[^>]*data-testid="refresh-cards"[^>]*>/)?.[0] ?? "";
  assert.ok(/\sdisabled(=|\s|>)/.test(noRequest), "no request: disabled");
});

test("the cards container is a polite live region and the page gains no visible word for it (P3, B25.6)", () => {
  const out = html(view([widen]));
  const live = out.match(/<div[^>]*data-testid="cards-live"[^>]*>/)?.[0] ?? "";
  assert.ok(live.length > 0, "the cards container exists");
  assert.ok(live.includes('aria-live="polite"'), "and is a polite live region");
  assert.ok(out.indexOf('data-testid="cards-live"') < out.indexOf('data-card-type="widen"'), "the cards sit inside it");
  assert.equal(/aria-live="assertive"/.test(out), false);
});
