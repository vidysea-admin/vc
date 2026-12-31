/**
 * The scribe's logic as plain functions (agentic-architecture-standard: the graph is thin wiring;
 * logic lives in functions, skills and tools). Each function takes a Zod-validated input slice plus
 * explicit deps and returns a Zod-validated output (B5). None of them touches LangGraph, so they
 * survive a framework swap unchanged.
 */
import type { Db } from "mongodb";
import { isDeepStrictEqual } from "node:util";
import { ZodError, type z } from "zod";
import { FactSchema, FactSourceSchema, isScriptLike, listedDetailGroup, sameListedDetail, streamKeyOf, type CitationMatch, type ConcernRecord, type Fact } from "@vc/schemas";
import {
  ConsentRequiredError,
  FactConflictError,
  FENCE_POSTCHECK_TIMEOUT_MS,
  FencedWriterDeadlineError,
  PartialApplyError,
  SessionIncarnationLostError,
  StudentFencedError,
  applyApprovedDiff,
  factsCollection,
  isStudentFenced,
  recordApprovedSessionSummary,
  proposeFactChanges,
  requireConsent,
  readActiveProfile,
  tenantIdOf,
  undoApprovedSessionSummary,
} from "@vc/db";
import { ProviderAuthorizationRefusedError, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { citationGuard } from "../guards/citation.js";
import { crisisGuard, routeBeforeGeneration, stressSignal } from "../guards/crisis.js";
import type { EscalationDeps } from "../guards/escalation.js";
import { loadSkill } from "../skills/loader.js";
import { DO_NOT_ASK_KEY, doNotRaiseHit, doNotRaiseItems } from "../cards/relevance.js";
import {
  ApprovalOutputSchema,
  ApprovedContextSchema,
  ApprovedHistoryVerificationSchema,
  CandidateFactSchema,
  COUNSELLOR_WITHHELD_SUMMARY_REASON,
  ConsentGateInputSchema,
  ConsentGateOutputSchema,
  CrisisGateInputSchema,
  CrisisGateOutputSchema,
  DiffInputSchema,
  DiffOutputSchema,
  ExtractInputSchema,
  KnownFactsSchema,
  ExtractOutputSchema,
  ExtractionSkillOutputSchema,
  SCRIBE_PURPOSE,
  ScribeResultSchema,
  SummaryInputSchema,
  SummaryOutputSchema,
  SummarySkillOutputSchema,
  WriteInputSchema,
  type ApprovalOutput,
  type ApprovedContext,
  type ApprovalResponse,
  type ConsentGateOutput,
  type CrisisGateOutput,
  type DiffOutput,
  type DroppedFact,
  type ExtractOutput,
  type RejectedFact,
  type ScribeEscalation,
  type ScribeResult,
  type ScribeTurn,
  type SummaryOutput,
} from "./schemas.js";

export interface ScribeDeps {
  /** The `virtual_counsellor` Db from @vc/db getVcDb/connectFromEnv (B12). */
  db: Db;
  /** The provider seam (B6); tests pass a MockProvider. */
  provider: LlmProvider;
  /** The repo's skills/ directory; prompts come from SKILL.md files (B6). */
  skillsDir: string;
  /** Private graph closure; checked by every provider leaf, never checkpointed as permission. */
  preflight?: GenerateRequest<unknown>["preflight"];
  signal?: AbortSignal;
  /** Separate private publication gate; not a second leaf execution hook. */
  authorizeRelease?: () => Promise<void>;
  /**
   * T-012 (B16): crisis escalation + the async concern classifier. Optional: when absent the scribe
   * behaves exactly as before (no notification records, no classifier call). When present, `db` must
   * be tenant-scoped (tenantScopedDb, T-025); escalateTurns refuses an unscoped Db.
   */
  escalation?: EscalationDeps;
}

/** Re-read authority on every invocation; a read error is a refusal, never an empty profile. */
export async function loadApprovedContext(studentId: string, deps: Pick<ScribeDeps, "db" | "signal">): Promise<ApprovedContext[]> {
  try {
    const tenantId = tenantIdOf(deps.db);
    if (!tenantId || !studentId.trim()) throw new ProviderAuthorizationRefusedError();
    if (deps.signal?.aborted) throw new DOMException("Scribe execution cancelled.", "AbortError");
    let onAbort: (() => void) | undefined;
    const cancelled = new Promise<never>((_, reject) => {
      onAbort = () => reject(new DOMException("Scribe execution cancelled.", "AbortError"));
      deps.signal?.addEventListener("abort", onAbort, { once: true });
    });
    let docs;
    try {
      const reading = readActiveProfile(deps.db, studentId, SCRIBE_PURPOSE);
      docs = await (deps.signal ? Promise.race([reading, cancelled]) : reading);
      if (deps.signal?.aborted) throw new DOMException("Scribe execution cancelled.", "AbortError");
    } finally {
      if (onAbort) deps.signal?.removeEventListener("abort", onAbort);
    }
    const ids = new Set<string>();
    return docs.map((doc) => {
      const fact = FactSchema.parse(doc);
      if (typeof doc._id !== "string" || !doc._id.trim() || ids.has(doc._id) || doc.studentId !== studentId ||
          doc.active !== true || doc.validTo !== undefined || !doc.purposeTags.includes(SCRIBE_PURPOSE) ||
          Object.keys(fact.source).length !== Object.keys(doc.source).length ||
          Object.keys(doc).some((key) => !Object.hasOwn(FactSchema.shape, key) && !["_id", "studentId", "contentHash", "active"].includes(key))) {
        throw new ProviderAuthorizationRefusedError();
      }
      ids.add(doc._id);
      return ApprovedContextSchema.parse({ ...fact, factId: doc._id, studentId, tenantId });
    });
  } catch {
    if (deps.signal?.aborted) throw new DOMException("Scribe execution cancelled.", "AbortError");
    throw new ProviderAuthorizationRefusedError();
  }
}

// ---------------------------------------------------------------------------
// (a) consent gate — B4, runs first
// ---------------------------------------------------------------------------

export async function checkConsent(rawInput: unknown, deps: Pick<ScribeDeps, "db">): Promise<ConsentGateOutput> {
  const input = ConsentGateInputSchema.parse(rawInput);
  try {
    await requireConsent(deps.db, input.studentId, SCRIBE_PURPOSE);
    return ConsentGateOutputSchema.parse({ consent: "granted" });
  } catch (err) {
    // Only a consent refusal is a routed outcome; any other error (e.g. the DB is down)
    // propagates, so it is retried from the checkpoint instead of being mistaken for "no consent".
    if (err instanceof ConsentRequiredError) {
      return ConsentGateOutputSchema.parse({ consent: "refused", refusalReason: err.message });
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// (b) crisis gate — B9, deterministic, before any provider call
// ---------------------------------------------------------------------------

/** T-022: the fixed, descriptive reason a concern record carries (for the counsellor; never a script). */
export const CONCERN_REASON =
  "Concern-level wellbeing signal detected by the crisis guard in this turn; flagged for counsellor follow-up. The session continued.";

/**
 * Runs the existing crisis guard (guards/crisis.ts, unchanged) over EVERY turn, on both the
 * original-language `text` and the English `translatedText`: a signal that a translation softened
 * must still count.
 * - CRISIS (B9/B16): the earliest crisis-level turn becomes `escalation`, and the run ends
 *   "escalated" before any provider call. Unchanged from T-007.
 * - CONCERN (T-022 / D-020 / B20): a concern-level turn no longer stops the scribe. Each one becomes
 *   a typed, cited ConcernRecord in `concerns` (quote = the flagged field's text, so the citation
 *   resolves into the stored transcript), and the run continues to extract facts. When the session
 *   also has a crisis turn, the crisis wins and `concerns` is empty (the run ends escalated).
 */
export function checkCrisis(rawInput: unknown): CrisisGateOutput {
  const input = CrisisGateInputSchema.parse(rawInput);
  let crisis: ScribeEscalation | null = null;
  const concerns: ConcernRecord[] = [];
  for (const turn of input.turns) {
    let concernInTurn: ConcernRecord | null = null;
    for (const text of [turn.text, turn.translatedText]) {
      const route = routeBeforeGeneration(text);
      if (route.route !== "escalate") continue;
      if (route.card.level === "crisis") {
        crisis = { ...route.card, turnId: turn.turnId };
        break;
      }
      concernInTurn ??= {
        concernId: `${input.sessionId}:${turn.turnId}`,
        studentId: input.studentId,
        sessionId: input.sessionId,
        level: "concern",
        reason: CONCERN_REASON,
        matched: route.card.matched,
        detector: "crisis-guard",
        citation: { type: "transcript", quote: text.trim(), turnId: turn.turnId },
      };
    }
    if (crisis) break;
    if (concernInTurn) concerns.push(concernInTurn);
  }
  return CrisisGateOutputSchema.parse(crisis ? { escalation: crisis, concerns: [] } : { escalation: null, concerns });
}

// ---------------------------------------------------------------------------
// (c) fact extraction — skill via provider, then B2 citation checks
// ---------------------------------------------------------------------------

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// T-013 rescope (D-020, gate citation-guarantee-scope): citation location (verbatim/normalised, the
// existing behaviour restated as two strict tiers so case/punctuation drift is recovered as a real
// citation instead of a fabricated-citation drop — the T-009 case-drift eval previously dropped
// 23/24 true facts here) plus the closed auto-verify surface (typed numbers + a fixed country/alias
// vocabulary, matched as whole words). Every string fact NOT on that surface is kept as
// `needsReview`, never dropped (the open-ended "is this glued word part of a longer name" judgment
// that stalled the prior T-013 attempt three cycles running — qa/debug/t-013-citation-robustness-
// cycle3.md — is not attempted here at all).
// ---------------------------------------------------------------------------

/**
 * The fixed punctuation set treated as a token break for the "normalised" tier: the T-009 eval's
 * list (`.,!?;:"'()-–—।`) plus curly quotes “”‘’. Digits, currency symbols and letters are never in
 * it.
 */
const CITATION_PUNCTUATION = ".,!?;:\"'()\\-–—।“”‘’";
const CITATION_PUNCTUATION_RE = new RegExp(`[${CITATION_PUNCTUATION}]`, "gu");

/** Tier 1 ("verbatim"): Unicode NFC, then whitespace collapse. Canonically-equivalent text only —
 *  this alone recovers an NFD-decomposed Devanagari quote against an NFC transcript (or vice versa). */
function normaliseVerbatim(text: string): string {
  return collapseWhitespace(stripInvisibleFormat(text).normalize("NFC"));
}

/**
 * ISS-t-013r-rev-10 (fix cycle 3): invisible format characters are DELETED (never a token break) before
 * any tokenising, so "n\u200Bot" is the word "not" and cannot hide a cue from a marker set. Closed
 * list: soft hyphen U+00AD, zero-width space U+200B, LRM/RLM U+200E/U+200F, word joiner U+2060, BOM
 * U+FEFF. ZWNJ U+200C and ZWJ U+200D are KEPT — they are meaningful inside Devanagari words.
 */
const INVISIBLE_FORMAT_RE = /[\u00AD\u200B\u200E\u200F\u2060\uFEFF]/gu;

function stripInvisibleFormat(text: string): string {
  return text.replace(INVISIBLE_FORMAT_RE, "");
}

/**
 * Tier 2 ("normalised"): tier 1, then casefold, then every character of the fixed punctuation set
 * becomes a space (a token BREAK, never a deletion) and whitespace collapses again. Still a STRICT
 * substring check downstream — never fuzzy/edit-distance.
 */
function normaliseLoose(text: string): string {
  return collapseWhitespace(normaliseVerbatim(text).toLowerCase().replace(CITATION_PUNCTUATION_RE, " "));
}

/**
 * Locates `quote` in one of `haystacks` and returns the tier it matched at, or null when neither
 * tier finds it (the citation is dropped, B2 — a genuine fabrication, not a normalisation gap).
 */
function locateCitation(quote: string, haystacks: readonly string[]): CitationMatch | null {
  const verbatimQuote = normaliseVerbatim(quote);
  if (verbatimQuote.length > 0 && haystacks.some((h) => normaliseVerbatim(h).includes(verbatimQuote))) {
    return "verbatim";
  }
  const looseQuote = normaliseLoose(quote);
  if (looseQuote.length > 0 && haystacks.some((h) => normaliseLoose(h).includes(looseQuote))) {
    return "normalised";
  }
  return null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whether `word` (already tier-2 normalised) occurs in `haystackNormalised` (already tier-2
 * normalised) as a WHOLE token — bounded by start/end-of-string or a non-letter/non-digit character
 * on both sides. This is what stops a digit run like "15" matching inside "115", and a country alias
 * matching as part of a longer word, WITHOUT any case/name-shape heuristic (the mechanism that
 * defeated the prior T-013 attempt).
 */
function containsWholeWord(haystackNormalised: string, word: string): boolean {
  if (word.length === 0) return false;
  const re = new RegExp(`(?:^|[^\\p{L}\\p{Nd}])${escapeRegExp(word)}(?:$|[^\\p{L}\\p{Nd}])`, "u");
  return re.test(` ${haystackNormalised} `);
}

/**
 * T-013 rescope: the ONLY string values that auto-verify at full confidence (B2, D-020) — a small,
 * closed, hand-curated set (alias, lower-case, NFC -> canonical display value). Deliberately
 * EXCLUDES ambiguous single-word aliases that are also common nouns or other proper nouns (bare
 * "Britain", "America", "Georgia", "Turkey", "Jordan", "Chad" ...) so a whole-word match can never
 * mistake a distractor place/name for a country — this is exactly the sibling-diagnosis hostile
 * class ("new britain" -> uk, "bank of america" -> USA, "georgia tech" -> Georgia,
 * qa/debug/t-013-citation-robustness-cycle3.md). [ASSUMPTION 2026-09-26, gate
 * citation-guarantee-scope follow-up unanswered]: this is today's minimal illustrative list, not a
 * vetted full ISO-3166 set. Extend carefully, one alias at a time, and never with a bare common-noun
 * homograph — everything else stays `needsReview` regardless (B3 still gates every write).
 */
const COUNTRY_ALIASES: ReadonlyMap<string, string> = new Map(
  (
    [
      ["uk", "UK"],
      ["u.k", "UK"],
      ["united kingdom", "UK"],
      ["great britain", "UK"],
      ["usa", "USA"],
      ["u.s.a", "USA"],
      ["u.s", "USA"],
      ["united states", "USA"],
      ["united states of america", "USA"],
      ["india", "India"],
      ["bharat", "India"],
      ["canada", "Canada"],
      ["australia", "Australia"],
      ["new zealand", "New Zealand"],
      ["nz", "New Zealand"],
      ["germany", "Germany"],
      ["ireland", "Ireland"],
      ["singapore", "Singapore"],
      ["france", "France"],
    ] as const
  ).map(([alias, canonical]) => [alias.normalize("NFC"), canonical]),
);

/**
 * A small, fixed list of third-party referents. When one appears in the cited turn, a fact is never
 * auto-verified even if its value is otherwise on the closed surface — "my cousin is in the UK" must
 * not auto-verify a value as the STUDENT's own (D-020, citation-guarantee-scope: "at minimum it must
 * not be verified"). This is a bounded lexicon check, not a semantic aboutness judgment: it never
 * decides WHO a fact is about, only downgrades to needsReview when a referent word is present.
 *
 * ISS-t-013r-c0-2 (fix cycle 1): the list now also carries bare third-person pronouns (English,
 * Hinglish, Devanagari) and Hindi/Hinglish kinship words. A pronoun is common in ordinary speech, so
 * this downgrades more facts to needsReview — that is the fail-safe direction (auto-verify only ever
 * narrows, qa/feedback-inbox.md ai-engineer line), and nothing is dropped for it.
 */
const THIRD_PARTY_MARKERS = new Set(
  [
    // English relational nouns
    "cousin", "cousins", "friend", "friends", "brother", "brothers", "sister", "sisters", "uncle", "uncles",
    "aunt", "aunts", "aunty", "auntie", "colleague", "colleagues", "neighbour", "neighbor", "neighbours",
    "neighbors", "someone", "somebody", "acquaintance", "father", "mother", "dad", "daddy", "mom", "mum",
    "mommy", "mummy", "mumma", "parent", "parents", "son", "daughter", "wife", "husband", "grandfather",
    "grandmother", "grandpa", "grandma", "nephew", "niece", "classmate", "classmates", "roommate", "senior",
    "seniors", "bro", "sis", "relative", "relatives", "family", "boyfriend", "girlfriend",
    // English third-person pronouns
    "he", "she", "him", "her", "his", "hers", "himself", "herself", "they", "them", "their", "theirs",
    "themselves",
    // Hinglish kinship / relations
    "bhai", "bhaiya", "bhaiyya", "bhaisaab", "didi", "di", "behen", "behan", "bahen", "bahan", "papa",
    "maa", "mata", "pita", "pitaji", "chacha", "chachi", "chachu", "mama", "mami", "mamu",
    "bua", "phupha", "fufa", "mausi", "mausa", "dada", "dadi", "nana", "nani", "jiju", "jija", "bhabhi",
    "dost", "dosto", "saheli", "rishtedar", "padosi",
    // Hinglish third-person pronouns
    "woh", "wo", "vo", "voh", "uska", "uski", "uske", "unka", "unki", "unke", "usko", "unko", "unhe",
    "unhone", "usne", "inka", "inki", "inke",
    // Devanagari kinship / relations
    "भाई", "भैया", "दीदी", "बहन", "पापा", "मम्मी", "माँ", "मां", "माता", "पिता", "पिताजी", "चाचा", "चाची",
    "मामा", "मामी", "बुआ", "मौसी", "दादा", "दादी", "नाना", "नानी", "जीजा", "भाभी", "दोस्त", "सहेली",
    "रिश्तेदार", "पड़ोसी",
    // ISS-t-013r-rev-6 (fix cycle 2): in-law and extended kinship (Hinglish + Devanagari)
    "devar", "devrani", "saali", "sali", "saala", "sala", "nanad", "jeth", "jethani", "jethji", "sasur",
    "sasurji", "saas", "saasu", "sasural", "sasuraal", "behnoi", "bahnoi", "behanoi", "bhatija", "bhatiji",
    "bhanja", "bhanji", "pati", "patni", "biwi", "inlaw", "inlaws",
    "देवर", "देवरानी", "साली", "साला", "ननद", "जेठ", "जेठानी", "ससुर", "सास", "ससुराल", "बहनोई", "भतीजा",
    "भतीजी", "भांजा", "भांजी", "भानजा", "पति", "पत्नी",
    // Devanagari third-person pronouns
    "वह", "वो", "वे", "उसका", "उसकी", "उसके", "उनका", "उनकी", "उनके", "उसे", "उन्हें", "उसने", "उन्होंने",
  ].map((w) => w.normalize("NFC")),
);

/**
 * ISS-t-013r-c0-1 (fix cycle 1): negation AND contrast cues. Any hit anywhere in the cited turn forces
 * needsReview. "Anywhere in the turn", not "before the value in the clause", on purpose: Hindi puts
 * the negation AFTER the value ("UK nahi, Canada jaana hai"), and a model-cropped quote ("I want the
 * UK") can hide a negation that sits just outside it — the whole-turn check is the fail-safe
 * superset of the clause rule. Contrast words (instead/rather/than/but/lekin …) are included because
 * "Canada instead of the UK" negates the UK without a negation word.
 */
const NEGATION_MARKERS = new Set(
  [
    "not", "no", "never", "nor", "neither", "none", "nothing", "nobody", "nowhere", "without", "cannot",
    "dont", "doesnt", "didnt", "cant", "wont", "isnt", "arent", "wasnt", "werent", "shouldnt", "wouldnt",
    "couldnt", "havent", "hasnt", "hadnt", "instead", "rather", "than", "except", "unlike", "versus", "vs",
    "but", "however", "although", "though", "earlier", "previously", "anymore",
    "nahi", "nahin", "nhi", "nai", "mat", "na", "naa", "bina", "bajay", "bajaye", "bajaaye", "lekin", "magar",
    "chhodkar", "chodkar", "pehle",
    "नहीं", "नही", "मत", "न", "ना", "बिना", "बजाय", "बजाए", "लेकिन", "मगर", "छोड़कर", "पहले",
  ].map((w) => w.normalize("NFC")),
);
/** English "n't" contractions, checked on the text BEFORE punctuation is broken into spaces. */
const NT_CONTRACTION_RE = /n['’]t(?![\p{L}\p{Nd}])/u;

/**
 * ISS-t-013r-rev-2 (fix cycle 1): unit multipliers and currencies. A typed number never auto-verifies
 * when one appears anywhere in the cited turn ("20 lakh" must not auto-verify 20, and neither may the
 * scaled 2000000 — the model's arithmetic is exactly what the counsellor should check).
 */
const MULTIPLIER_MARKERS = new Set(
  [
    "lakh", "lakhs", "lac", "lacs", "crore", "crores", "cr", "crs", "k", "thousand", "thousands", "million",
    "millions", "mn", "billion", "billions", "bn", "hazaar", "hazar", "rs", "inr", "usd", "gbp",
    "eur", "aud", "cad", "nzd", "sgd", "rupee", "rupees", "rupaye", "rupaiye", "dollar", "dollars", "pound",
    "pounds", "euro", "euros", "लाख", "करोड़", "हज़ार", "हजार", "रुपये", "रुपए", "रुपया",
  ].map((w) => w.normalize("NFC")),
);
const CURRENCY_SYMBOL_RE = /[₹$£€¥]/u;
/** A digit run glued to a multiplier/currency ("20k", "20lakh", "rs20", "inr20", "rs.20"). */
const GLUED_MULTIPLIER_RE =
  /^(?:(?:rs|inr|usd|gbp|eur)\.?\p{Nd}[\p{Nd}.,]*|\p{Nd}[\p{Nd}.,]*(?:k|l|lac|lacs|lakh|lakhs|cr|crs|crore|crores|mn|m|bn|b))$/u;

/**
 * ISS-t-013r-c0-1/-c0-2 (fix cycle 1): a FIRST-PERSON marker must be present in the cited QUOTE for
 * any auto-verify — the value must be anchored to the student speaking about themselves. "mein" is
 * deliberately absent (Hinglish "in": "UK mein"), and so is "us" (collides with the country "US").
 */
const FIRST_PERSON_MARKERS = new Set(
  [
    "i", "me", "my", "mine", "myself", "we", "our", "ours", "ourselves", "im", "ive",
    "main", "mai", "mujhe", "mujhko", "mera", "meri", "mere", "hum", "humara", "humari", "humare", "hamara",
    "hamari", "hamare", "humein", "hamein", "maine", "mene", "mainey",
    "मैं", "मै", "मुझे", "मुझको", "मेरा", "मेरी", "मेरे", "हम", "हमारा", "हमारी", "हमारे", "हमें", "मैंने",
  ].map((w) => w.normalize("NFC")),
);

function hasMarker(normalisedText: string, markers: ReadonlySet<string>): boolean {
  return normalisedText
    .split(" ")
    .filter(Boolean)
    .some((tok) => markers.has(tok));
}

/** "in-law", "in law", "in-laws" (English), judged on the tier-2 text where "-" is a token break. */
const IN_LAW_RE = /(?:^| )in laws?(?: |$)/u;

function hasThirdPartyMarker(normalisedText: string): boolean {
  return hasMarker(normalisedText, THIRD_PARTY_MARKERS) || IN_LAW_RE.test(normalisedText);
}

/**
 * ISS-t-013r-rev-4 (fix cycle 2): interrogative mood. A question is never a decided fact. Fires on a
 * literal question mark anywhere in the cited turn, on a question word (kya/क्या/whether/kaun/kahan
 * …), or on an English modal/auxiliary + first person inversion ("should I", "can we", "do I").
 */
const INTERROGATIVE_MARKERS = new Set(
  [
    "kya", "kyaa", "kyá", "whether", "kaun", "kaunsa", "kaunsi", "kaunse", "kahan", "kahaan", "kidhar", "kyun",
    "kyon", "kyu", "kaise", "kab",
    "क्या", "कौन", "कौनसा", "कौनसी", "कहाँ", "कहां", "किधर", "क्यों", "क्यूँ", "कैसे", "कब",
  ].map((w) => w.normalize("NFC")),
);
const QUESTION_MARK_RE = /[?？]/u;
const INVERSION_RE =
  /(?:^| )(?:should|shall|could|can|may|might|will|would|do|does|did|am|must|ought|have|was|were|is|are) (?:i|we)(?: |$)/u;

function hasInterrogative(rawText: string, normalisedText: string): boolean {
  return QUESTION_MARK_RE.test(rawText) || hasMarker(normalisedText, INTERROGATIVE_MARKERS) || INVERSION_RE.test(normalisedText);
}

/**
 * ISS-t-013r-rev-5 (fix cycle 2): conditional / hypothetical / uncertain mood. "if I get admission I
 * will go to Canada", "agar scholarship milti hai to …", "in an ideal world I would …", "maybe …".
 * "would" is a marker except in the fixed polite-preference phrases "would like" / "would love"
 * (which the allow-list templates spell as "I'd like" / "I would like").
 */
const CONDITIONAL_MARKERS = new Set(
  [
    "if", "unless", "would", "might", "maybe", "perhaps", "possibly", "probably", "suppose", "supposing",
    "assuming", "provided", "hypothetically", "ideally", "ideal", "hopefully", "otherwise", "someday",
    "agar", "agr", "yadi", "kaash", "kash", "shayad", "shaayad", "sambhav", "mumkin", "hoga", "hogi",
    "अगर", "यदि", "काश", "शायद", "संभव", "मुमकिन", "होगा", "होगी",
  ].map((w) => w.normalize("NFC")),
);

function hasConditional(normalisedText: string): boolean {
  const withoutPolitePreference = normalisedText.replace(/(?:^| )would (?:like|love)(?= |$)/gu, " ");
  return hasMarker(withoutPolitePreference, CONDITIONAL_MARKERS);
}

/**
 * ISS-t-013r-c2-1 / ISS-t-013r-rev-9 (fix cycle 3): reported speech / attribution — the SECOND layer
 * behind the single-clause rule. "Rahul said, I want to study in UK", "according to X …", "woh kehta
 * hai …", "मेरे समधी कहते हैं, …": the clause is someone else's words, whoever the (unlisted) subject is.
 * Closed set; "according to" / "ke mutabik" / "के अनुसार" are caught by their content word.
 */
const REPORTING_MARKERS = new Set(
  [
    "say", "says", "said", "saying", "tell", "tells", "told", "telling", "ask", "asks", "asked", "wrote", "writes",
    "written", "texted", "texts", "messaged", "mentioned", "mentions", "according", "claims", "claimed", "quoted",
    "kaha", "kahaa", "kehta", "kehte", "kehti", "kahta", "kahte", "kahti", "bola", "boli", "bole", "bolta", "bolti",
    "bolte", "bataya", "batati", "batata", "batate", "mutabik", "mutaabik", "anusar", "anusaar",
    "कहा", "कहता", "कहते", "कहती", "बोला", "बोली", "बोले", "बोलता", "बोलती", "बोलते", "बताया", "बताती", "बताता",
    "बताते", "मुताबिक", "मुताबिक़", "अनुसार",
  ].map((w) => w.normalize("NFC")),
);

function hasReportedSpeech(normalisedText: string): boolean {
  return hasMarker(normalisedText, REPORTING_MARKERS);
}

// ---------------------------------------------------------------------------
// ISS-t-013r-rev-6 (fix cycle 2): the ALLOW-LIST. A fact auto-verifies only when its cited quote is,
// on its own, ONE whole clause of the cited turn AND that clause matches one of a small set of
// declarative first-person templates for the auto-verifiable kinds (country preference/destination,
// budget number, exam score number) in English, Hinglish and Devanagari — with the template's slot
// holding exactly the fact's value. Any other shape is `unrecognised-form` (kept, needsReview). The
// deny sets above stay as a second layer judged on the whole turn. Fail-safe by construction: a new
// risk class (a mood, a relation, a date) can no longer auto-verify just because nobody listed it.
// ---------------------------------------------------------------------------

/**
 * Template normalisation: NFC, lower case, every punctuation mark becomes a space EXCEPT a "." or ","
 * between two digits (so "7.5" and "20,000" stay one number token), whitespace collapsed.
 */
function normaliseTemplate(text: string): string {
  return collapseWhitespace(
    stripInvisibleFormat(text)
      .normalize("NFC")
      .toLowerCase()
      .replace(/(?<!\p{Nd})[.,]|[.,](?!\p{Nd})/gu, " ")
      .replace(/[!?？;:"'()\-–—।“”‘’/]/gu, " "),
  );
}

/**
 * The clauses of a turn: split at sentence/clause punctuation (never inside a decimal or a digit
 * grouping) and at "because"/"kyunki"/"क्योंकि", each template-normalised.
 */
function clausesOf(text: string): string[] {
  return stripInvisibleFormat(text)
    .normalize("NFC")
    .split(/[!?？;:।\n]|(?<!\p{Nd})[.,]|[.,](?!\p{Nd})|(?:^|\s)(?:because|kyunki|kyonki|kyoki|क्योंकि)(?=\s|$)/iu)
    .map((c) => normaliseTemplate(c ?? ""))
    .filter((c) => c.length > 0);
}

const DEGREE = "(?:masters|master s|bachelors|bachelor s|mba|ms|phd|ug|pg|undergrad|undergraduate|postgraduate|degree|higher studies|studies|education|graduation|post graduation)";
const NUM = "(?<n>\\p{Nd}+(?:[.,]\\p{Nd}+)*)";

/**
 * T-030 (ISS-t-013r-rev-14): the CLOSED set of words that may stand between the verb and "in/to
 * <country>" in the first country template. It replaces the former OPEN gap `(?: [\p{L}]+){0,4}?`, which
 * let any 0-4 letter words through, so a single-clause attribution with an unlisted verb auto-verified
 * ("I want to study as landlord suggested in the UK", "... as consultant recommended in Canada",
 * "... as advised in the UK"). At most ONE connector, each a fixed phrase:
 *   - "computer science": the subject the existing positives use (tests/scribe-fixtures.ts t1,
 *     scribe-per-fact.test.ts, the scribe-citation-rescope allow-list positives);
 *   - "abroad", "further", "further studies";
 *   - (T-030 true-positive recovery) a CLOSED list of common subjects ("data science", "engineering",
 *     "medicine", "business", "management", "finance", "economics", "psychology", "nursing",
 *     "architecture", "design", "artificial intelligence"), each 1-2 letter-only words;
 *   - an optional my/a/an plus the closed DEGREE set ("do my masters", "pursue an MBA", "pursue
 *     higher studies"), the same set the " for <degree>" suffix already uses.
 * Every phrase is 1-3 letter-only words, so the old gap admitted all of them: this only NARROWS the
 * template, it never widens it (ISS-t-013r-rev-11 stays parked). Any other word there (an unlisted
 * subject, "as suggested", "per the agent") is `unrecognised-form`: kept, never dropped, needsReview.
 * Deliberately NOT included: "there" (a deictic that points outside the clause; no positive uses it).
 */
const COUNTRY_CONNECTOR_PHRASES: readonly string[] = Object.freeze([
  "computer science", "abroad", "further", "further studies",
  "data science", "engineering", "medicine", "business", "management", "finance", "economics", "psychology",
  "nursing", "architecture", "design", "artificial intelligence",
]);
const COUNTRY_CONNECTOR = `(?:${COUNTRY_CONNECTOR_PHRASES.join("|")}|(?:(?:my|a|an) )?${DEGREE})`;

/**
 * T-030 (D-025): every auto-verify template DECLARES the fact keys it may verify. A clause that matches
 * a template still needs review when no matching template declares the fact's key
 * (`key-not-declared`): "I want to study in the UK" verifies `targetCountry: UK`, never
 * `nationality: UK`; "my budget is 2500000 per year" verifies `budget_inr_per_year`, never
 * `budget_inr_total`; "I scored 92 in my class 12 boards" verifies `class12_percentage`, never an
 * IELTS key. The keys are the ones the golden set and the scribe fixtures use (plus one key per
 * standardised test: toefl_total, pte_overall, gre_total, gmat_total, sat_total, duolingo_score); a key that no template
 * declares can never auto-verify (fail-safe). `{C}` is replaced by the aliases of the fact's canonical
 * country only.
 */
export interface AutoVerifyTemplate {
  readonly keys: readonly string[];
  readonly source: string;
}

const COUNTRY_KEYS: readonly string[] = Object.freeze(["targetCountry"]);
const countryTemplate = (source: string): AutoVerifyTemplate => Object.freeze({ keys: COUNTRY_KEYS, source });

/**
 * Country templates. T-030 audit: no template has an open letter class or an unbounded repetition. The
 * property test (tests/scribe-auto-verify-property.test.ts) checks the accepted language against an
 * independent spec; the audit test in scribe-citation-rescope.test.ts lints the sources.
 */
const COUNTRY_TEMPLATES: readonly AutoVerifyTemplate[] = Object.freeze([
  // English: "I want to study in <country>", "I'd like to go to the <country>", "I am planning to move to <country> for my masters"
  // T-030: the verb-to-destination slot is the closed COUNTRY_CONNECTOR, no longer an open 0-4 word gap.
  countryTemplate(`^i (?:really |definitely |also )?(?:want|wish|plan|intend|hope|aim|d like|would like|d love|would love|am planning|m planning|am going|m going|am hoping|m hoping|am aiming|m aiming|am applying|m applying|have decided|ve decided|decided) to (?:study|go|move|settle|live|work|apply|pursue|do|shift|relocate)(?: ${COUNTRY_CONNECTOR})? (?:in|to) (?:the )?{C}(?: for (?:my |a |an )?${DEGREE})?$`),
  // English: "my first choice is <country>", "my preferred destination is the <country>"
  // T-030: at most three modifiers (was an unbounded `*` run of the same closed words).
  countryTemplate(`^my (?:(?:first|top|preferred|dream|target|final|main) ){0,3}(?:choice|preference|destination|country|target|option|pick)(?: country| destination)? is (?:the )?{C}$`),
  // English: "I prefer <country>", "I have chosen the <country> for my masters"
  countryTemplate(`^i (?:prefer|choose|chose|have chosen|ve chosen|have picked|ve picked|picked|have selected|ve selected|selected) (?:the )?{C}(?: for (?:my |a |an )?${DEGREE})?$`),
  // Hinglish: "main <country> jaana chahta/chahti hoon", "main <country> mein padhna chahta hu"
  countryTemplate(`^(?:main|mai) {C}(?: (?:mein|me|main))? (?:jaana|jana|padhna|padhai karna|study karna|settle hona|settle karna|shift hona|rehna|jaake padhna) (?:chahta|chahti|chahte) (?:hoon|hu|hun|hoo|hai|hain)$`),
  // Hinglish: "mujhe <country> jaana hai"
  countryTemplate(`^(?:mujhe|mujhko) {C}(?: (?:mein|me))? (?:jaana|jana|padhna|padhai karni|padhai karna|study karna|settle hona|shift hona|rehna|jaake padhna) (?:hai|he)$`),
  // Hinglish: "meri pehli choice <country> hai"
  countryTemplate(`^(?:meri|mera) (?:(?:pehli|first|top) )?(?:choice|preference|pasand|target|destination) {C} (?:hai|he)$`),
  // Devanagari: "मैं <country> जाना चाहता हूँ"
  countryTemplate(`^(?:मैं|मै) {C}(?: में)? (?:जाना|पढ़ना|पढ़ाई करना|बसना|रहना) (?:चाहता|चाहती|चाहते) (?:हूँ|हूं|हू|हैं)$`),
  // Devanagari: "मुझे <country> जाना है"
  countryTemplate(`^मुझे {C}(?: में)? (?:जाना|पढ़ना|पढ़ाई करनी|पढ़ाई करना|रहना) है$`),
  // Devanagari: "मेरी पहली पसंद <country> है"
  countryTemplate(`^(?:मेरी|मेरा) (?:पहली )?(?:पसंद|लक्ष्य) {C} है$`),
]);

/**
 * T-030 (D-025): budget templates, split by the period the clause states, so the key is bound to it.
 * A bare budget ("my budget is 1500000") or a yearly one declares `budget_inr_per_year` (the golden
 * set's key for it, which the golden set also uses for an "up to N" ceiling, so "my maximum budget is N"
 * declares it too); a total one declares `budget_inr_total`. A clause that mixes both ("my total budget is N per year")
 * matches neither. INR is assumed only because any currency word or symbol already forces review.
 */
const budgetTemplate = (keys: readonly string[], source: string): AutoVerifyTemplate =>
  Object.freeze({ keys: Object.freeze([...keys]), source });
const PER_YEAR = ["budget_inr_per_year"] as const;
const TOTAL = ["budget_inr_total"] as const;
const BUDGET_TEMPLATES: readonly AutoVerifyTemplate[] = [
  // English: "my budget is 1500000", "my annual budget is 25000 per year", "my maximum budget is 2000000"
  budgetTemplate(PER_YEAR, `^my (?:annual |yearly |maximum |max )?budget is ${NUM}(?: (?:per year|a year|per annum|annually))?$`),
  // English: "my total budget is 4000000", "my budget is 4000000 in total"
  budgetTemplate(TOTAL, `^my (?:total|overall) budget is ${NUM}$`),
  budgetTemplate(TOTAL, `^my budget is ${NUM} (?:total|in total)$`),
  // Hinglish: "mera budget 1500000 hai", "mera saalana budget 1500000 hai"
  budgetTemplate(PER_YEAR, `^mera (?:saalana |salana |annual |yearly )?budget ${NUM}(?: (?:per year|saal ka|salana))? (?:hai|he)$`),
  // Hinglish: "mera total budget 4000000 hai"
  budgetTemplate(TOTAL, `^mera (?:total|poora) budget ${NUM} (?:hai|he)$`),
  // Devanagari: "मेरा बजट 1500000 है", "मेरा सालाना बजट 1500000 है"
  budgetTemplate(PER_YEAR, `^मेरा (?:सालाना )?बजट ${NUM} है$`),
  // Devanagari: "मेरा कुल बजट 4000000 है"
  budgetTemplate(TOTAL, `^मेरा कुल बजट ${NUM} है$`),
];

/**
 * T-030 (D-025): score templates are instantiated once per EXAM FAMILY, and each instance declares the
 * one key of the exam its clause names. The exam is named exactly once (the former exam-less
 * "my score is 92" shape left the surface), and the unit and noun must fit the key (a percentage key
 * takes no "marks/points/cgpa"). The standardised tests keep their own key each (toefl_total,
 * pte_overall, gre_total, gmat_total, sat_total, duolingo_score). An exam with no family (JEE, NEET, CAT,
 * CUET, a board with no class, ...) is `unrecognised-form`: kept, never dropped, needsReview.
 */
const EXAM_ARTICLE = "(?:(?:the|my|apne|mere|meri) )?";
const BOARD = "(?:board|boards|board exam|board exams|boards exam|exam|exams|बोर्ड|परीक्षा|बोर्ड परीक्षा)";
const PERCENT_UNIT = "(?: (?:percent|percentage|प्रतिशत))?";
const PERCENT_NOUN = "(?:score|percentage|percent|result)";
const SCORE_EXAM_FAMILIES = Object.freeze([
  Object.freeze({ key: "ielts_overall", exam: `${EXAM_ARTICLE}ielts(?: (?:academic|overall|exam|test))?`, unit: "(?: (?:band|bands))?", noun: "(?:score|band|result)" }),
  Object.freeze({ key: "class12_percentage", exam: `${EXAM_ARTICLE}(?:(?:class|std|standard|grade) 12|12th|hsc|12वीं|बारहवीं) ${BOARD}`, unit: PERCENT_UNIT, noun: PERCENT_NOUN }),
  Object.freeze({ key: "class10_percentage", exam: `${EXAM_ARTICLE}(?:(?:class|std|standard|grade) 10|10th|ssc|10वीं|दसवीं) ${BOARD}`, unit: PERCENT_UNIT, noun: PERCENT_NOUN }),
  ...(
    [
      ["toefl_total", "toefl(?: ibt)?"],
      ["pte_overall", "pte(?: academic)?"],
      ["gre_total", "gre"],
      ["gmat_total", "gmat"],
      ["sat_total", "sat"],
      ["duolingo_score", "(?:duolingo|det)"],
    ] as const
  ).map(([key, name]) =>
    Object.freeze({ key, exam: `${EXAM_ARTICLE}${name}(?: (?:exam|test))?`, unit: "", noun: "(?:score|result)" }),
  ),
]);

/** Score shapes; `{E}` is the family's exam, `{U}` its optional unit, `{S}` its score noun. */
const SCORE_SHAPES: readonly string[] = Object.freeze([
  // English: "I scored 92 in my class 12 boards", "I got 7.5 in IELTS"
  `^i (?:scored|got|secured|have scored|ve scored|have got|ve got|received|obtained) ${NUM}{U} (?:in|on) {E}$`,
  // English: "my IELTS score is 7.5"
  `^my {E} {S} (?:is|was) ${NUM}{U}$`,
  // English: "my score in IELTS is 7.5"
  `^my {S} (?:in|on|for) {E} (?:is|was) ${NUM}{U}$`,
  // English: "my score was 92 in class 12 boards"
  `^my {S} (?:is|was) ${NUM}{U} (?:in|on) {E}$`,
  // Hinglish: "maine IELTS mein 7.5 score kiya"
  `^(?:maine|mene) {E} (?:mein|me|main) ${NUM}{U} (?:score kiya|score kiye|score kiya hai|scored|laaye|laye|liye|nikale|paaye|paye|haasil kiye|hasil kiye|laaye hain|liye hain)$`,
  // Hinglish: "mere class 12 boards mein 92 percent aaye"
  `^mere {E} (?:mein|me) ${NUM}{U} (?:aaye|aye|aaye hain|aaye the|hain|the)$`,
  // Hinglish: "mera IELTS score 7.5 hai"
  `^mera {E} {S} ${NUM}{U} (?:hai|tha|he)$`,
  // Devanagari: "मैंने IELTS में 7.5 स्कोर किया"
  `^मैंने {E} में ${NUM}{U} (?:स्कोर किया|स्कोर किए|प्राप्त किए|प्राप्त किया|लाए|हासिल किए)$`,
  // Devanagari: "मेरे 12वीं बोर्ड में 92 प्रतिशत आए"
  `^मेरे {E} में ${NUM}{U} (?:आए|आये|हैं|थे)$`,
]);

const SCORE_TEMPLATES: readonly AutoVerifyTemplate[] = SCORE_EXAM_FAMILIES.flatMap((family) =>
  SCORE_SHAPES.map(
    (shape): AutoVerifyTemplate =>
      Object.freeze({
        keys: Object.freeze([family.key]),
        source: shape.split("{E}").join(family.exam).split("{U}").join(family.unit).split("{S}").join(family.noun),
      }),
  ),
);

/** Number templates (budget, exam score); the `n` group must spell exactly the fact's value. */
const NUMBER_TEMPLATES: readonly AutoVerifyTemplate[] = Object.freeze([...BUDGET_TEMPLATES, ...SCORE_TEMPLATES]);

/**
 * T-030: the auto-verify templates, frozen, exported only so the audit and property tests can lint them
 * (no open letter class, no unbounded repetition outside the number value slot, which is digits-only
 * and pinned by exact equality to String(value)) and check their language against an independent spec.
 * Nothing at runtime reads this export.
 */
export const AUTO_VERIFY_TEMPLATE_SOURCES = Object.freeze({
  country: COUNTRY_TEMPLATES,
  number: NUMBER_TEMPLATES,
  countryConnectorPhrases: COUNTRY_CONNECTOR_PHRASES,
  degree: DEGREE,
  numberSlot: NUM,
  /** canonical country -> its alias phrases exactly as the `{C}` slot spells them (template-normalised). */
  countrySlots: Object.freeze(
    Object.fromEntries(
      [...new Set(COUNTRY_ALIASES.values())].map((canonical) => [
        canonical,
        Object.freeze([...COUNTRY_ALIASES.entries()].filter(([, c]) => c === canonical).map(([alias]) => normaliseTemplate(alias))),
      ]),
    ) as Record<string, readonly string[]>,
  ),
});

interface CompiledTemplate {
  readonly keys: readonly string[];
  readonly re: RegExp;
}

const COMPILED_NUMBER_TEMPLATES: readonly CompiledTemplate[] = NUMBER_TEMPLATES.map((t) => ({
  keys: t.keys,
  re: new RegExp(t.source.normalize("NFC"), "u"),
}));
const countryTemplateCache = new Map<string, readonly CompiledTemplate[]>();

function countryTemplatesFor(canonical: string): readonly CompiledTemplate[] {
  const cached = countryTemplateCache.get(canonical);
  if (cached) return cached;
  const aliases = [...COUNTRY_ALIASES.entries()]
    .filter(([, canon]) => canon === canonical)
    .map(([alias]) => escapeRegExp(normaliseTemplate(alias)))
    .sort((a, b) => b.length - a.length);
  const slot = `(?:${aliases.join("|")})`;
  const compiled = COUNTRY_TEMPLATES.map((t) => ({
    keys: t.keys,
    re: new RegExp(t.source.normalize("NFC").split("{C}").join(slot), "u"),
  }));
  countryTemplateCache.set(canonical, compiled);
  return compiled;
}

/**
 * ISS-t-013r-c2-1 / ISS-t-013r-rev-9 (fix cycle 3): the ONE closed two-clause shape that survives the
 * single-clause rule — a bare acknowledgement clause ("Yes, I want to study in Canada", "Haan ji. Main
 * Canada jaana chahta hoon"). Nothing else counts as trivial: "scratch that", "nope", "kidding",
 * "Rahul said" are all non-trivial clauses, so the turn goes to review.
 */
const TRIVIAL_CLAUSES = new Set(
  ["yes", "yeah", "yep", "ok", "okay", "haan", "han", "haan ji", "ji haan", "ji", "hmm", "sir", "maam", "ma am",
    "हाँ", "हां", "जी", "हाँ जी", "जी हाँ", "हां जी", "जी हां"].map((c) => normaliseTemplate(c)),
);

/** The non-trivial clauses of one turn text. */
function substantiveClauses(text: string): string[] {
  return clausesOf(text).filter((c) => !TRIVIAL_CLAUSES.has(c));
}

type AllowListVerdict = "unrecognised-form" | "key-not-declared" | "translation-only" | "multi-clause";

/**
 * The allow-list gate. Returns every failing check; an EMPTY list means "allowed", which needs ALL of:
 *   - the quote is one whole clause of the cited turn (or of the quote itself when no turn context is
 *     given) and that clause matches a template whose slot is the value; otherwise ONLY
 *     "unrecognised-form" (nothing else is judged for a clause outside the language);
 *   - (T-030, D-025) the fact's key is declared by a template the clause matches; otherwise
 *     "key-not-declared";
 *   - (T-030, D-025) the clause is a clause of the student's ORIGINAL words (`originalText`, the turn's
 *     `text`), not only of the machine `translatedText`; otherwise "translation-only";
 *   - (fix cycle 3, STRUCTURAL) every text of the cited turn (text and translatedText) has exactly ONE
 *     non-trivial clause, so no other clause of the same turn can attribute ("Rahul said, …"), retract
 *     ("… Scratch that, Canada.") or otherwise qualify it, whatever words it uses; otherwise "multi-clause".
 */
function matchesAllowedTemplate(
  value: unknown,
  key: string,
  quote: string,
  turnTexts: readonly string[],
  originalText: string | undefined,
): AllowListVerdict[] {
  const clause = normaliseTemplate(quote);
  if (clause.length === 0) return ["unrecognised-form"];
  const sources = turnTexts.length > 0 ? turnTexts : [quote];
  const clausesPerSource = sources.map(substantiveClauses);
  if (!clausesPerSource.some((cs) => cs.includes(clause))) return ["unrecognised-form"];
  const declaredKeys = declaredKeysForClause(value, clause);
  if (declaredKeys === null) return ["unrecognised-form"];
  const failed: AllowListVerdict[] = [];
  if (!declaredKeys.includes(key)) failed.push("key-not-declared");
  if (originalText !== undefined && !substantiveClauses(originalText).includes(clause)) failed.push("translation-only");
  if (clausesPerSource.some((cs) => cs.length !== 1)) failed.push("multi-clause");
  return failed;
}

/**
 * The keys declared by every template the clause matches with its slot equal to the value, or null
 * when no template matches (the clause is outside the auto-verify language).
 */
function declaredKeysForClause(value: unknown, clause: string): readonly string[] | null {
  let templates: readonly CompiledTemplate[] = [];
  let slotHolds: (m: RegExpExecArray) => boolean = () => true;
  if (typeof value === "number" && Number.isFinite(value)) {
    templates = COMPILED_NUMBER_TEMPLATES;
    slotHolds = (m) => m.groups?.n !== undefined && m.groups.n === String(value);
  } else if (typeof value === "string") {
    const canonical = COUNTRY_ALIASES.get(value.trim().toLowerCase().normalize("NFC"));
    if (canonical === undefined) return null;
    templates = countryTemplatesFor(canonical);
  }
  const keys = new Set<string>();
  let matched = false;
  for (const t of templates) {
    const m = t.re.exec(clause);
    if (m === null || !slotHolds(m)) continue;
    matched = true;
    for (const k of t.keys) keys.add(k);
  }
  return matched ? [...keys] : null;
}

function hasNegation(rawText: string, normalisedText: string): boolean {
  return NT_CONTRACTION_RE.test(normaliseVerbatim(rawText).toLowerCase()) || hasMarker(normalisedText, NEGATION_MARKERS);
}

function hasMultiplierOrCurrency(rawText: string, normalisedText: string): boolean {
  if (CURRENCY_SYMBOL_RE.test(rawText)) return true;
  // Glued forms are judged on whitespace tokens of the tier-1 text (punctuation kept, so "20,00,000"
  // and "rs.20" stay one token), with surrounding brackets/quotes/sentence punctuation trimmed.
  const rawTokens = normaliseVerbatim(rawText).toLowerCase().split(" ");
  if (rawTokens.some((t) => GLUED_MULTIPLIER_RE.test(t.replace(/^[("'“‘]+|[)"'”’.,;:!?]+$/gu, "")))) return true;
  return hasMarker(normalisedText, MULTIPLIER_MARKERS);
}

/**
 * ISS-t-013r-rev-2 (fix cycle 1): a typed number is a whole token in the tier-1 text (NFC, whitespace
 * collapsed, punctuation KEPT) — bounded on the left by start/whitespace/an opening bracket or quote,
 * and on the right by end/whitespace/%/closing punctuation, where a "." or "," is NOT followed by a
 * digit. So 20 is not found in "20,00,000", "1.20", "20-25", "20/40", "$20" or "20k"; 1.5 is found
 * in "1.5" but neither 1 nor 5 is.
 *
 * T-043 ISS-093 (fix cycle 2): exported ONLY so its boundary property can be unit-tested directly
 * (same pattern as `AUTO_VERIFY_TEMPLATE_SOURCES` below — nothing else at runtime reads this export).
 * This is necessary, not decorative: `declaredKeysForClause`'s own template slot (`NUM`, a greedy
 * `\p{Nd}+` run inside an anchored `^…$` template) already requires the captured digit run to equal
 * `String(value)` exactly before `guards.length === 0` is reachable at all, for every currently
 * declared number key (budget_inr_per_year and the score-exam family). That makes this function's
 * return value structurally unable to change `assessFactForReview`'s needsReview outcome through the
 * public API for any of those keys — reverting it to a plain substring match left 42/42 of this
 * file's own tests green, AND all 9 of scribe-auto-verify-property.test.ts's property suites green
 * (including the random/mutation ones), confirmed by direct experiment during the ISS-093 fix. A
 * fixture-only fix (e.g. adding a first-person marker to the old "15 inside 115" row) cannot make this
 * load-bearing, because the row's `siblingCount` key is not declared by any template, so
 * `unrecognised-form` forces review regardless of first-person-ness — and even a declared key cannot
 * expose the bug, because the template's own slot equality check would already reject a mismatched
 * digit run before this function is ever consulted. Direct unit coverage below is therefore the only
 * way to keep this boundary property honestly regression-tested.
 */
export function containsNumberToken(rawText: string, value: number): boolean {
  const text = ` ${normaliseVerbatim(rawText).toLowerCase()} `;
  const num = escapeRegExp(String(value));
  const re = new RegExp(`[\\s("'“‘]${num}(?=\\s|%|[)"'”’;:!?]|[.,](?!\\p{Nd}))`, "u");
  return re.test(text);
}

export interface FactReviewOutcome {
  needsReview: boolean;
  reviewReasons: string[];
}

/** Named review reasons (B2/D-020): stable prefixes so the counsellor UI and evals can key on them. */
export const REVIEW_REASONS = {
  thirdParty:
    "third-party: a third-party referent (relative/friend/pronoun such as cousin, behen, bhai, he, she, their) " +
    "appears in the cited turn; the value's grounding to the student is not certain (D-020)",
  negation:
    "negation: a negation or contrast cue (not/never/no/instead/than/but/nahi/nahin/mat …) appears in the cited " +
    "turn, so the value may be denied rather than affirmed (D-020, fail-safe)",
  noFirstPerson:
    "no-first-person: the cited quote carries no first-person marker (I/me/my/main/mujhe/mera/meri/hum …), so " +
    "the value is not anchored to the student speaking about themselves (D-020, fail-safe)",
  multiplier:
    "unit-multiplier: a unit multiplier or currency (lakh/crore/k/thousand/million/₹/rs/INR/$/USD/£/€ …) appears " +
    "in the cited turn; the scaled amount must be checked by the counsellor (D-020, fail-safe)",
  reasoning: "reasoning: a reasoning fact is always kept for the counsellor's review (B2/D-020)",
  doNotAsk:
    "do-not-ask: this fact is on a topic the student asked not to be asked about; it was volunteered, so it is " +
    "kept, but the counsellor cross-confirms with the student before it is saved (B18, ISS-t-039-1)",
  interrogative:
    "interrogative: the cited turn is (or contains) a question (?, kya/क्या, should I, can we …); a question is " +
    "not a decided fact (D-020, fail-safe)",
  conditional:
    "conditional: the cited turn is conditional or hypothetical (if/agar/would/might/maybe/perhaps/kaash/in an " +
    "ideal world …); the value is not a settled fact (D-020, fail-safe)",
  unrecognisedForm:
    "unrecognised-form: the cited quote is not one whole declarative first-person clause matching an auto-verify " +
    "template (I want to study in <country> / my budget is <number> / I scored <number> in <exam> …, English, " +
    "Hinglish, Devanagari); the counsellor decides (D-020, allow-list)",
  multiClause:
    "multi-clause: the cited turn has more than one clause, so another clause can attribute, retract or qualify " +
    "the value (Rahul said, … / … scratch that, Canada); only a single-clause turn auto-verifies (D-020, allow-list)",
  reportedSpeech:
    "reported-speech: a reporting or attribution cue (said/says/told/according to/kaha/kehta/bola/ke mutabik/" +
    "कहा/बोला/के मुताबिक …) appears in the cited turn; the words may be someone else's (D-020, fail-safe)",
  speaker:
    "speaker: the cited turn is not the student's own (the counsellor spoke it, or the speaker is unknown); only " +
    "the student's words auto-verify (D-025, fail-safe)",
  keyNotDeclared:
    "key-not-declared: the clause matches an auto-verify template, but no matching template declares this fact's " +
    "key (a country template verifies only targetCountry, a budget or score template only the key its clause " +
    "names); the counsellor decides (D-025, fail-safe)",
  translationOnly:
    "translation-only: the template clause is found only in the machine translation, not in the student's " +
    "original words; the counsellor decides (D-025, fail-safe)",
} as const;

/** T-030 (D-025): who spoke the cited turn, and the student's ORIGINAL words (the turn's `text`). */
export interface CitedTurnProvenance {
  speaker: "student" | "counsellor";
  originalText: string;
}

/**
 * Decides whether a fact auto-verifies (needsReview: false) or is kept flagged for the counsellor
 * (needsReview: true) — NEVER dropped for this reason (B2, D-020). Fail-safe (fix cycle 1): a fact
 * auto-verifies only when ALL of these hold, otherwise it is needsReview with every failing condition
 * named in reviewReasons:
 *   1. its value is on the closed surface — a typed number that is a whole number token in the quote,
 *      or a string on the closed COUNTRY_ALIASES vocabulary whose alias is a whole word in the quote;
 *   2. the QUOTE carries a first-person marker;
 *   3. the cited TURN carries no negation/contrast cue;
 *   4. the cited TURN carries no third-party marker;
 *   5. (numbers) the cited TURN carries no unit multiplier or currency;
 *   6. (fix cycle 2, ISS-t-013r-rev-4/-5) the cited TURN carries no interrogative or conditional cue;
 *   7. (fix cycle 2, ISS-t-013r-rev-6, the ALLOW-LIST) the quote is one whole clause of the cited turn
 *      and matches a declarative first-person template whose slot is exactly the value
 *      (matchesAllowedTemplate); otherwise `unrecognised-form`;
 *   8. (fix cycle 3, ISS-t-013r-c2-1/-rev-9) every text of the cited turn has exactly ONE non-trivial
 *      clause (a bare "yes/haan ji" acknowledgement is the only trivial one); otherwise `multi-clause`;
 *   9. (fix cycle 3) the cited TURN carries no reporting/attribution cue; otherwise `reported-speech`;
 *  10. (T-030, D-025) the cited turn's speaker is the student; otherwise `speaker` (an absent
 *      `provenance` counts as an unknown speaker, so it never auto-verifies);
 *  11. (T-030, D-025) a template the clause matches declares the fact's KEY; otherwise `key-not-declared`;
 *  12. (T-030, D-025) the clause is in the student's ORIGINAL text, not only in the machine translation;
 *      otherwise `translation-only`.
 * A `reasoning` fact is always needsReview, regardless of its value.
 *
 * `context` is the full text of the cited turn (and its translation, if any). Conditions 3-5 are
 * judged on the quote PLUS that context, so a model-cropped quote cannot hide a cue that sits just
 * outside it. When omitted, the quote alone is the context. Every T-030 check only moves a fact TOWARD
 * review, never away from it.
 */
export function assessFactForReview(
  candidate: { kind: string; value: unknown; key: string },
  quote: string,
  context: readonly (string | undefined)[] = [],
  provenance?: CitedTurnProvenance,
): FactReviewOutcome {
  const reasons: string[] = [];
  const normalisedQuote = normaliseLoose(quote);
  const contextTexts = [quote, ...context.filter((t): t is string => typeof t === "string" && t.length > 0)];
  const contextPairs = contextTexts.map((t) => [t, normaliseLoose(t)] as const);

  const thirdParty = contextPairs.some(([, n]) => hasThirdPartyMarker(n));
  const negated = contextPairs.some(([raw, n]) => hasNegation(raw, n));
  const firstPerson = hasMarker(normalisedQuote, FIRST_PERSON_MARKERS);
  // ISS-t-013r-rev-4/-rev-5 (fix cycle 2): mood deny layer, judged on the quote plus the whole turn.
  const interrogative = contextPairs.some(([raw, n]) => hasInterrogative(raw, n));
  const conditional = contextPairs.some(([, n]) => hasConditional(n));
  // ISS-t-013r-c2-1 / -rev-9 (fix cycle 3): attribution deny layer (second layer behind multi-clause).
  const reportedSpeech = contextPairs.some(([, n]) => hasReportedSpeech(n));

  if (thirdParty) reasons.push(REVIEW_REASONS.thirdParty);

  if (candidate.kind === "reasoning") {
    return { needsReview: true, reviewReasons: [...reasons, REVIEW_REASONS.reasoning] };
  }

  const guards: string[] = [];
  if (negated) guards.push(REVIEW_REASONS.negation);
  if (!firstPerson) guards.push(REVIEW_REASONS.noFirstPerson);
  if (interrogative) guards.push(REVIEW_REASONS.interrogative);
  if (conditional) guards.push(REVIEW_REASONS.conditional);
  if (reportedSpeech) guards.push(REVIEW_REASONS.reportedSpeech);
  // T-030 (D-025): only the student's own turn auto-verifies; an unknown speaker is not the student.
  if (provenance?.speaker !== "student") guards.push(REVIEW_REASONS.speaker);
  // ISS-t-013r-rev-6 (fix cycle 2): the allow-list gate — the first layer; the deny sets are the second.
  // Fix cycle 3 (ISS-t-013r-c2-1 / -rev-9): it also requires a single-clause cited turn. T-030 (D-025): it
  // also binds the key to the matching template and the clause to the original (untranslated) text.
  const turnTexts = context.filter((t): t is string => typeof t === "string" && t.length > 0);
  const allowVerdicts = matchesAllowedTemplate(candidate.value, candidate.key, quote, turnTexts, provenance?.originalText);
  if (allowVerdicts.includes("unrecognised-form")) guards.push(REVIEW_REASONS.unrecognisedForm);
  if (allowVerdicts.includes("key-not-declared")) guards.push(REVIEW_REASONS.keyNotDeclared);
  if (allowVerdicts.includes("translation-only")) guards.push(REVIEW_REASONS.translationOnly);
  if (allowVerdicts.includes("multi-clause")) guards.push(REVIEW_REASONS.multiClause);

  if (typeof candidate.value === "number" && Number.isFinite(candidate.value)) {
    const matched = containsNumberToken(quote, candidate.value);
    if (contextPairs.some(([raw, n]) => hasMultiplierOrCurrency(raw, n))) guards.push(REVIEW_REASONS.multiplier);
    if (matched && !thirdParty && guards.length === 0) return { needsReview: false, reviewReasons: [] };
    if (!matched) {
      reasons.push("typed number value is not a whole number token in the cited quote (B2 auto-verify requires an exact match)");
    }
    return { needsReview: true, reviewReasons: [...reasons, ...guards] };
  }

  if (typeof candidate.value === "string") {
    const canonical = COUNTRY_ALIASES.get(candidate.value.trim().toLowerCase().normalize("NFC"));
    const aliasHit =
      canonical !== undefined &&
      [...COUNTRY_ALIASES.entries()].some(
        ([alias, canon]) => canon === canonical && containsWholeWord(normalisedQuote, alias),
      );
    if (canonical !== undefined && aliasHit && !thirdParty && guards.length === 0) {
      return { needsReview: false, reviewReasons: [] };
    }
    if (canonical === undefined) {
      reasons.push("string value is not on the fixed country/alias vocabulary (B2 auto-verify surface)");
      return { needsReview: true, reviewReasons: reasons };
    }
    if (!aliasHit) reasons.push("the vocabulary value's alias is not a whole word/phrase in the cited quote");
    return { needsReview: true, reviewReasons: [...reasons, ...guards] };
  }

  reasons.push(`value type "${typeof candidate.value}" is outside the auto-verify surface (numbers + country/alias vocabulary only)`);
  return { needsReview: true, reviewReasons: reasons };
}

/** The model's source as a CardSource-shaped list, so the existing citation guard can judge it. */
function toCitationSources(source: unknown): { type: string; id: string; quote?: string }[] {
  if (source === null || typeof source !== "object") return [];
  const s = source as Record<string, unknown>;
  return [
    {
      type: typeof s.type === "string" ? s.type : "",
      id: typeof s.turnId === "string" ? s.turnId : "",
      quote: typeof s.quote === "string" ? s.quote : undefined,
    },
  ];
}

/**
 * Validates one model-proposed fact against the transcript. Returns the normalised Fact or the
 * reason it was dropped. Checks, in order: shape; the existing citation guard (B2: a source with a
 * non-empty type and turn id); a transcript source; the cited turn exists; the quote is verbatim in
 * that turn (fact-extraction SKILL.md: "never a paraphrase presented as a quote").
 */
export function verifyCandidateFact(
  raw: unknown,
  turnsById: ReadonlyMap<string, ScribeTurn>,
  sessionEndedAt: string,
): { fact: Fact } | { dropped: DroppedFact } {
  const shape = CandidateFactSchema.safeParse(raw);
  const key = typeof (raw as { key?: unknown } | null)?.key === "string" ? (raw as { key: string }).key : "";
  if (!shape.success) {
    return { dropped: { key, reason: "malformed fact: provider output did not match the required candidate schema" } };
  }
  const candidate = shape.data;
  if (candidate.source && typeof candidate.source === "object" &&
      (candidate.source as { type?: unknown }).type === "transcript" && !FactSourceSchema.safeParse(candidate.source).success) {
    return { dropped: { key, reason: "a transcript source must match the canonical citation shape (B2)" } };
  }

  const sources = toCitationSources(candidate.source);
  const guard = citationGuard({ sources });
  if (!guard.ok) return { dropped: { key, reason: guard.reason } };

  const source = sources[0]!;
  if (source.type !== "transcript" || !source.quote) {
    return { dropped: { key, reason: "a scribe fact must cite a transcript quote + turn (B2)" } };
  }
  const turn = turnsById.get(source.id);
  if (!turn) {
    return { dropped: { key, reason: `cites turn "${source.id}", which is not in this session's transcript (B2)` } };
  }

  const kind = candidate.kind ?? "value";
  if (kind === "reasoning" && !candidate.explains) {
    return {
      dropped: {
        key,
        reason: "a reasoning fact must name `explains` (the key of the value fact it accounts for), B2/D-020",
      },
    };
  }

  // T-013 rescope (D-020): two strict tiers, never fuzzy. A quote that matches at NEITHER tier is a
  // genuine fabrication (dropped); one that matches only at "normalised" is a real citation (kept),
  // just recorded as weaker evidence — this is what recovers the T-009 case-drift facts that a
  // single case-sensitive `.includes()` used to drop outright.
  const matchTier = locateCitation(source.quote, [turn.text, turn.translatedText]);
  if (!matchTier) {
    return { dropped: { key, reason: `quote is not found in turn "${source.id}", even after normalisation (fabricated citation, B2)` } };
  }

  // T-030 (D-025): the key, the speaker and the original text reach the gate, so each can move the fact
  // to review (never away from it).
  const review = assessFactForReview(
    { kind, value: candidate.value, key: candidate.key },
    source.quote,
    [turn.text, turn.translatedText],
    { speaker: turn.speaker, originalText: turn.text },
  );
  const reviewReasons =
    matchTier === "normalised" && review.needsReview
      ? ["citation matched only after normalisation (case/punctuation/Unicode-form drift), not verbatim", ...review.reviewReasons]
      : review.reviewReasons;

  const fact = FactSchema.parse({
    key: candidate.key,
    value: candidate.value,
    kind,
    ...(candidate.explains ? { explains: candidate.explains } : {}),
    source: { type: "transcript", quote: source.quote, turnId: source.id },
    confidence: candidate.confidence,
    validFrom: sessionEndedAt,
    // ISS-t-007-rev-5 (DPDP purpose limitation): the scribe runs under the profile_synthesis consent
    // only, so its facts carry exactly that purpose. Model-supplied tags are discarded, never merged.
    purposeTags: [SCRIBE_PURPOSE],
    sensitivity: candidate.sensitivity,
    citationMatch: matchTier,
    needsReview: review.needsReview,
    ...(reviewReasons.length > 0 ? { reviewReasons } : {}),
  });
  return { fact };
}

/** How many times a schema-invalid provider output is re-asked before the node fails (ISS-t-007-rev-1). */
export const PROVIDER_OUTPUT_RETRIES = 1;

function isSchemaError(err: unknown): err is ZodError {
  return err instanceof ZodError || (err as { name?: unknown } | null)?.name === "ZodError";
}

function describeSchemaError(err: ZodError): string {
  return "Provider output did not match the required schema.";
}

/**
 * Calls the provider; if its output fails the node's output schema, re-asks at most
 * PROVIDER_OUTPUT_RETRIES times with the validation error appended to the input
 * (`previousAttemptError`), then gives up with `{ failedReason }`. Only schema failures are retried
 * here: any other provider error (network, auth, not wired) propagates to the checkpoint retry.
 *
 * T-021 fix cycle 1 (ISS-t-021-rev-2, gate `failover-scope` Q2 A): when `provider` is a
 * `@vc/providers` `FailoverProvider`, a schema-invalid (ZodError) response is now retried INSIDE
 * that call — it fails over to the next chain member within the SAME attempt budget and wall-clock
 * deadline (see `isRetryableProviderError` there). A raw ZodError only ever reaches this function's
 * catch block for a non-chain (single-model) provider; for an exhausted FailoverProvider chain the
 * error that arrives here is the typed `AiUnavailableError`, which `isSchemaError` correctly does
 * NOT match, so it is rethrown unchanged below rather than triggering a second, fresh top-level
 * `provider.generate()` call that would otherwise reset the chain back to model 0 and start a brand
 * new deadline window (that reset was the actual bug ISS-t-021-rev-2 reported).
 */
async function generateWithRetry<T>(
  provider: LlmProvider,
  request: GenerateRequest<T> & { input: Record<string, unknown> },
): Promise<{ output: T } | { failedReason: string }> {
  let lastError = "";
  for (let attempt = 0; attempt <= PROVIDER_OUTPUT_RETRIES; attempt += 1) {
    const input = attempt === 0 ? request.input : { ...request.input, previousAttemptError: lastError };
    try {
      return { output: await provider.generate({ ...request, input }) };
    } catch (err) {
      if (!isSchemaError(err)) throw err;
      lastError = describeSchemaError(err);
    }
  }
  return {
    failedReason: `the ${request.skillName} output was schema-invalid after ${PROVIDER_OUTPUT_RETRIES + 1} attempts: ${lastError}`,
  };
}

/** `known` (chat turns only, see KnownFactsSchema): what the student already saved. A scribe session never passes it. */
/** `replaces` (a student turn only): filled with the saved value each kept fact says it corrects, by fact. It also lets one turn carry several interests or skills. */
export async function extractFacts(rawInput: unknown, deps: Omit<ScribeDeps, "db">, known: unknown = [], replaces?: Map<string, unknown>): Promise<ExtractOutput> {
  const input = ExtractInputSchema.parse(rawInput);
  const knownFacts = KnownFactsSchema.parse(known);
  const skillPrompt = loadSkill(deps.skillsDir, "fact-extraction");
  const generated = await generateWithRetry(deps.provider, {
    skillName: "fact-extraction",
    skillPrompt,
    outputSchema: ExtractionSkillOutputSchema,
    input: { turns: input.turns, approvedContext: input.approvedContext, ...(knownFacts.length > 0 ? { knownFacts } : {}) },
    preflight: deps.preflight, signal: deps.signal,
  });
  if ("failedReason" in generated) {
    return ExtractOutputSchema.parse({ facts: [], dropped: [], failedReason: generated.failedReason });
  }
  const output = generated.output;

  const turnsById = new Map(input.turns.map((t) => [t.turnId, t]));
  const keptByKey = new Map<string, Fact>();
  const dropped: DroppedFact[] = [];
  for (const raw of output.facts) {
    const verdict = verifyCandidateFact(raw, turnsById, input.sessionEndedAt);
    if ("dropped" in verdict) {
      dropped.push(verdict.dropped);
      continue;
    }
    // One fact per key per session: a second fact for the same key would make the write
    // supersede the first inside one session. Keep the higher-confidence one.
    const slot = replaces && listedDetailGroup(verdict.fact.key) ? studentFactSlot(verdict.fact) : verdict.fact.key;
    replaces?.set(studentFactSlot(verdict.fact), (raw as { replaces?: unknown }).replaces);
    const prior = keptByKey.get(slot);
    if (prior) {
      const [keep, drop] = verdict.fact.confidence > prior.confidence ? [verdict.fact, prior] : [prior, verdict.fact];
      keptByKey.set(slot, keep);
      dropped.push({ key: drop.key, reason: "duplicate key in this session; the higher-confidence fact was kept" });
      continue;
    }
    keptByKey.set(slot, verdict.fact);
  }
  // ISS-t-039-1 (B18, owner answer 2026-11-27 "cross confirm"): a volunteered fact on a do-not-ask item is
  // kept (D-020: never dropped) but always goes to the counsellor to cross-confirm. Deterministic (B6).
  // The list is the approved one plus any do-not-ask the student set in this very session.
  const doNotRaise = doNotRaiseItems([...input.approvedContext, ...keptByKey.values()]);
  if (doNotRaise.length > 0) {
    for (const [key, fact] of keptByKey) {
      if (DO_NOT_ASK_KEY.test(fact.key)) continue;
      // " | " between fields: no item can match across two fields.
      const about = [fact.key, fact.key.replace(/_/g, " "), ...stringsOfValue(fact.value), fact.source.type === "transcript" ? fact.source.quote : ""].join(" | ");
      if (!doNotRaiseHit(about, doNotRaise)) continue;
      keptByKey.set(key, FactSchema.parse({ ...fact, needsReview: true,
        reviewReasons: [...new Set([...(fact.reviewReasons ?? []), REVIEW_REASONS.doNotAsk])] }));
    }
  }
  return ExtractOutputSchema.parse({ facts: [...keptByKey.values()], dropped });
}

// ---------------------------------------------------------------------------
// (c2) student chat/voice turn -> English knowledge-graph facts (p1-lk6, D-104, D-105)
// ---------------------------------------------------------------------------

/** A fact the student said, in English, with the original-language words it came from. */
export interface StudentTurnFact {
  /** English slug. */
  key: string;
  /** English, always a string (a number or boolean the model returned is stringified). */
  value: string;
  /** A verbatim substring of the student's ORIGINAL text, in its original language and script. Not redacted here; the db redacts it before storing. */
  quote: string;
  /** The language of the original text, when known (a caller-supplied label, else Devanagari -> "hi"). Absent when unknown: never guessed. */
  sourceLang?: string;
  /** The model called this a private detail (sensitivity "high": health, faith, caste, family, income, address, ids). Absent otherwise. */
  sensitive?: true;
  /** 23 Dec: the saved interest, hobby, activity or skill (its exact value in `known`) this one corrects. Absent for one more of them. */
  replaces?: string;
}

export interface StudentTurnFactResult {
  facts: StudentTurnFact[];
  dropped: DroppedFact[];
  /** The model output stayed schema-invalid after the bounded retry. */
  failedReason?: string;
}

/**
 * The extraction call failed (provider down, refused, aborted). Carries ONLY the original error's class name: never its message, never the
 * student's words or a quote, so a caller can log it as is (D-093 6A: values and quotes are redacted in logs).
 */
export class StudentFactExtractionError extends Error {
  readonly failureClass: string;
  constructor(failureClass: string) {
    super("StudentFactExtractionError: the fact extraction call failed");
    this.name = "StudentFactExtractionError";
    this.failureClass = failureClass;
  }
}

/** A KG key is an English identifier slug: ASCII letters, digits and underscores. */
const STUDENT_FACT_KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
/**
 * 3 Dec (T-SI-8): wellbeing, mood and mental health never become a proposed profile fact. The key is read as snake_case words (camelCase is
 * split first). Clinical words drop the fact wherever they stand in the key; everyday words (stress, mood, feeling, worry, pressure) only when
 * they end the key, alone or with level/state, so "worried_about_fees", "financial_worry", "stress_free_country_pref" or "mood_board" stay. Review round 1 (blind).
 */
const WELLBEING_KEY_RE = new RegExp(
  String.raw`(?:^|_)(?:wellbeing|well_being|wellness|mental_health|mentalhealth|mental_state|mental_condition|psychological_state|psychiatric|depression|depressed|depressive|anxiety|anxious|panic|burnout|suicide|suicidal|selfharm|self_harm|diagnosis|diagnosed|therapy|medication|loneliness|lonely|sadness|disability|disorder)(?:_|$)` +
  String.raw`|(?:^|_)(?:health|medical)_(?:condition|conditions|issue|issues|history|status)(?:_|$)` +
  String.raw`|(?:^|_)(?:stress|stressed|stresslevel|mood|moodlevel|feeling|feelings|tension|(?<!blood_)pressure|sad|happiness|emotion|emotions|emotional|mental)(?:_(?:level|state|status|score|signal|issue|issues|condition))?$`,
  "i",
);
/**
 * The value of a fact is screened too: a mental-health note in any field ("why_targetCountry": "depression at home", notes: "takes antidepressants")
 * is never proposed. A study, course, career or research fact skips this screen, so "MD Psychiatry", "Occupational Therapy" or the career
 * "therapist" stay (review cycle 2).
 */
const WELLBEING_VALUE_RE = /\b(?:depress\w*|antidepressants?|anxiety|anxious|panic\s+attacks?|suicid\w*|self[\s-]?harm|mental\s+health|therap(?:y|ist)|psychiatr\w*|medication|burn(?:ed|t)?\s?out|stressed|lonely|loneliness|nothing\s+feels\s+good|bipolar|adhd|ocd|ptsd|eating\s+disorder|schizophreni\w*|insomnia|trauma)\b|डिप्रेशन|तनाव|परेशान|उदास|अकेला|अकेली/i;
const STUDY_KEY_RE = /(?:^|_)(?:course|courses|programme|programmes|program|programs|degree|major|specialisation|specialization|subject|subjects|career|careers|research|field|stream|job|profession|occupation)(?:_|$)/i;
const snakeKey = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
/** A letter of any script other than Latin, or a decimal digit other than 0-9: the KG value is English, so such a value was not translated and is dropped. */
const NON_ENGLISH_CHAR_RE = /(?!\p{Script=Latin})\p{L}|(?![0-9])\p{Nd}/u;
const MAX_STUDENT_FACT_VALUE = 1000;
const MAX_STUDENT_FACT_QUOTE = 500;
const DEVANAGARI_RE = /[ऀ-ॿ]/u;

/** Offline label for the original text when the caller has none: only what a script can prove. Latin script says nothing about English vs Hinglish. */
function scriptLang(text: string): string {
  return DEVANAGARI_RE.test(text) ? "hi" : "und";
}

function studentFactValue(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return String(value);
  return undefined;
}

const studentFactSlot = (f: Fact): string => `${f.key}\u0000${String(studentFactValue(f.value) ?? "").toLowerCase()}`;

const ARTICLE = String.raw`(?:(?:the|a|an|my|our)\s+)?`;
const CORRECTION_LEAD = String.raw`^\s*(?:(?:correction|sorry|oops|wait|no|actually|please|nahi|galat)\b[\s:,.-]*){0,3}`;
const CORRECTION_TAIL = String.raw`[\s,.!]*(?:please\b)?(?:\s*(?:update|correct|change|save|fix|note)(?:\s+(?:it|that|this))?(?:\s+please)?)?[\s.!]*$`;
const wholeWord = (alternatives: string, flags = "iu"): RegExp => new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])(?:${alternatives})(?![\p{L}\p{M}\p{N}])`, flags);
/** One more, only, perhaps, another person, another day or a question: then "not chess" is not "football instead of chess", and the model's reading stands. */
const NOT_A_SWAP_RE = wholeWord(String.raw`also|too|as\s+well|another|both|still|only|just|merely|simply|besides|if|unless|maybe|perhaps|may|might|could|would|should|today|yesterday|tomorrow|` +
  String.raw`friends?|classmates?|(?:grand)?(?:mother|father|parents?)|mom|mum|dad|brothers?|sisters?|cousins?|teachers?|he|she|they|his|her|their|we|you|` +
  String.raw`bhi|sirf|keval|kewal|dono|agar|shayad|aaj|kal|dost|bhai|behen|behan|didi|papa|mummy|usne|uska|uski|usko|unhone|\p{L}+\s+ne|भी|सिर्फ|सिर्फ़|केवल|दोनों|अगर|यदि|शायद|आज|कल|दोस्त|भाई|बहन|उसने|उसका|उसकी`);
const DENIAL_RE = wholeWord(String.raw`not|never|no\s+longer|without|instead\s+of|rather\s+than|left|quit|\p{L}+n['’]t|nahi|nahin|nhi|नहीं|नही`, "giu");
/**
 * The one saved list value the message itself puts the new one in place of ("robotics, not the coding club", "robotics instead of chess", "coding club nahi, robotics").
 * 23 Dec (review): only in one plain sentence that sets the two side by side. "Sirf chess nahi, football bhi" and "my friend left chess" replace nothing; the card would lose a saved detail.
 */
function deniedKnown(text: string, known: readonly { key: string; value: string }[], heard: string): string | undefined {
  if (/\?/u.test(text) || NOT_A_SWAP_RE.test(text) || (text.match(DENIAL_RE) ?? []).length !== 1) return undefined;
  const words = (value: string): string => String.raw`(?<![\p{L}\p{M}\p{N}])` + value.trim().replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/\s+/gu, String.raw`\s+`) + String.raw`(?![\p{L}\p{M}\p{N}])`;
  const next = words(heard), gap = String.raw`[^.?!।]{0,60}?`, end = String.raw`(?:\s+(?:any\s*more|now))?\s*(?=[,.;:!।–—-]|but\b|$)`, no = String.raw`\s+(?:nahi|nahin|nhi|नहीं|नही)(?:\s+(?:hai|tha|thi|hoon|है|था|थी|हूँ))?`;
  const denied = String.raw`(?:not|(?:was|is)n['’]t|no\s+longer)\s+(?:in(?:to)?\s+|doing\s+|playing\s+)?`, instead = String.raw`(?:instead\s+of|rather\s+than)\s+(?:doing\s+|playing\s+)?`;
  const found = known.filter((k) => {
    if (!listedDetailGroup(k.key)) return false;
    const old = ARTICLE + words(k.value);
    return [
      String.raw`${next}${gap}[,;–—-]\s*(?:(?:it|that)\s+(?:was|is)\s+|i\s+(?:am|was)\s+)?${denied}${old}${end}`,
      String.raw`${denied}${old}${end}${gap}[\s,;:–—-]${gap}${next}`,
      String.raw`${next}${gap}\s${instead}${old}${end}`, String.raw`${instead}${old}${end}${gap}${next}`,
      String.raw`${old}${no}${end}${gap}${next}`, String.raw`${next}${gap}[\s,;]${old}${no}${end}`,
      String.raw`(?<![\p{L}\p{N}])i(?:['’]ve|\s+have)?\s+(?:now\s+)?(?:left|quit)\s+${old}\s*(?:[,.;–—-]|and\b|but\b)${gap}${next}`,
    ].some((form) => new RegExp(form, "iu").test(text));
  });
  return found.length === 1 ? found[0]!.value : undefined;
}
/**
 * The words an ordinary school activity is named with. 23 Dec (review): the quick reading below never sees the model that marks a detail private, and no list can name everything
 * private (an illness, a faith, a caste, another person), so it takes a new name only when each word before "club" or "group" is one of these. Every other name is the model's to read.
 */
const PLAIN_ACTIVITY_WORDS = new Set(("school college class junior senior robotics robot coding programming computer computers web app ai electronics engineering drone drones gaming chess carrom quiz debate debating " +
  "public speaking elocution drama theatre theater acting film films photography video media music singing choir band guitar piano dance dancing art arts craft crafts drawing painting sketching graphic design cooking baking " +
  "gardening eco environment nature wildlife science math maths mathematics physics chemistry biology astronomy space history geography economics commerce business entrepreneurship finance reading book books literary literature " +
  "writing poetry journalism magazine newspaper language languages english hindi french german spanish sport sports football soccer cricket basketball volleyball badminton tennis table lawn hockey kabaddi kho swimming athletics " +
  "running cycling skating gymnastics karate judo taekwondo archery yoga trekking hiking scout scouts ncc nss volunteer " +
  "building making flying playing solving designing creating learning watching").split(" "));
/**
 * 23 Dec: a plain correction names the saved value and the new one ("it was the robotics club, not the coding club", "coding club nahi, robotics club"). It is read here,
 * without a model call, only when the whole message is that one sentence, the old value is exactly one saved interest, hobby, activity or skill, and the new one ends in the
 * same word (club, team, society) after ordinary activity words only. Every other message is the model's to read. The fact still passes every check below.
 */
function plainCorrection(text: string, known: readonly { key: string; value: string }[]): { key: string; value: string; replaces?: string } | undefined {
  if (text.length > 160 || /\?/u.test(text)) return undefined;
  const found: { key: string; value: string; replaces?: string }[] = [];
  for (const k of known) {
    if (!listedDetailGroup(k.key)) continue;
    const words = k.value.trim().split(/\s+/u);
    if (words.length < 2 || words.some((w) => !/^[A-Za-z][A-Za-z'&-]*$/u.test(w))) continue;
    // 24 Dec (S-29): "the robotics club" is the saved "school robotics club": a leading place word may be left out, never the last two words.
    let from = 0;
    while (words.length - from > 2 && /^(?:school|college|class|our|my|the)$/iu.test(words[from]!)) from++;
    const heldFull = ARTICLE + (from > 0 ? String.raw`(?:${words.slice(0, from).join(String.raw`\s+`)}\s+)?` : "") + words.slice(from).join(String.raw`\s+`);
    // 29 Dec (S-29): "not robotics" is "not the robotics club" when exactly one saved value of the list starts with that word.
    const lead = words[from]!.toLowerCase();
    const startsWith = known.filter((o) => listedDetailGroup(o.key) && o.value.trim().split(/\s+/u).filter((w, i, all) => i >= all.length - 2 || !/^(?:school|college|class|our|my|the)$/iu.test(w))[0]?.toLowerCase() === lead).length;
    // "I joined the chess club, not robotics" does not say the robotics club was left: there the saved value is named in full.
    const held = startsWith === 1 && !/^\W*(?:correction\W+)?i\s+joined\b/iu.test(text) ? String.raw`(?:${heldFull}|${ARTICLE}${lead})` : heldFull, other = ARTICLE + String.raw`((?:[A-Za-z][A-Za-z'&-]*\s+){1,4}${words.at(-1)!})`;
    const is = String.raw`(?:it\s+(?:was|is)|it['’]s|i\s+(?:meant|mean|joined))\s+`, hai = String.raw`(?:\s+(?:hai|tha|thi|hoon))?`, no = String.raw`(?:nahi|nahin|nhi)`;
    const read = (next: string, old: string): string | undefined => [
      String.raw`(?:${is})?${next}[\s,;-]+(?:and\s+)?not\s+${old}`,
      String.raw`(?:${is})?not\s+${old}[\s,;-]+(?:but\s+)?(?:${is})?${next}`,
      String.raw`(?:change|replace|update|correct)\s+${old}\s+(?:to|with|by)\s+${next}`,
      String.raw`${old}\s+${no}${hai}[\s,;-]+(?:balki\s+|wo\s+|woh\s+)?${next}${hai}`,
      String.raw`${next}\s+(?:hai|tha|thi)[\s,;-]+${old}\s+${no}${hai}`,
    ].map((f) => new RegExp(CORRECTION_LEAD + f + CORRECTION_TAIL, "iu").exec(text)?.[1]).find((v) => v !== undefined)?.replace(/\s+/gu, " ");
    const plain = (value: string): boolean => value.toLowerCase().split(/[\s-]+/u).slice(0, -1).every((w) => PLAIN_ACTIVITY_WORDS.has(w));
    const value = read(other, held);
    if (value !== undefined && plain(value) && !sameListedDetail(value, k.value)) found.push({ key: k.key, value, replaces: k.value });
    // 24 Dec (S-29): the saved value is the right one and the one called wrong is not saved ("it is the coding club, not the robotics club"): nothing changes.
    const wrong = read(heldFull, other);
    if (wrong !== undefined && plain(wrong) && !known.some((o) => sameListedDetail(wrong, o.value))) found.push({ key: k.key, value: k.value });
  }
  return found.length === 1 || (found.length > 1 && found.every((f) => f.replaces === undefined && f.value === found[0]!.value)) ? found[0] : undefined;
}
/**
 * 29 Dec (S-29, live): "Please remember: I joined the school robotics club this month and I like building drones." was lost when the extraction model returned nothing.
 * A plain first-person statement of ONE activity or liking per clause is read here, without a model, and only when the model found nothing or failed. Every word of the
 * value is one of PLAIN_ACTIVITY_WORDS (or a mapped Hindi word), so no name, school, illness or other private word can pass; every clause must be read, or nothing is kept.
 * The fact then goes through the same citation guard and every check below as a model fact. A negated, asked, other-person, ended or wished statement is never read.
 */
const HI_WORDS: Readonly<Record<string, string>> = { "रोबोटिक्स": "robotics", "कोडिंग": "coding", "शतरंज": "chess", "चेस": "chess", "ड्रोन": "drones", "ड्रोन्स": "drones", "क्रिकेट": "cricket", "फुटबॉल": "football",
  "संगीत": "music", "म्यूज़िक": "music", "म्यूजिक": "music", "नृत्य": "dance", "डांस": "dance", "ड्रामा": "drama", "साइंस": "science", "विज्ञान": "science", "स्कूल": "school", "क्विज़": "quiz", "क्विज": "quiz", "बैडमिंटन": "badminton", "क्लब": "club", "टीम": "team" };
const HI_VERBS: Readonly<Record<string, string>> = { "बनाना": "building", "खेलना": "playing", "उड़ाना": "flying" };
const HN_VERBS: Readonly<Record<string, string>> = { banana: "building", banane: "building", khelna: "playing", udana: "flying" };
const GROUP_NOUN = String.raw`(club|team|society|band|क्लब|टीम)`;
/** The words of an ask to keep a detail, before it ("please remember that", "yaad rakhna ki", "याद रखना कि") and after it ("please save this activity", "yaad rakhna"). */
const KEEP_HI = String.raw`yaad\s+rakh(?:na|o|iye|iyega|\s+lo|\s+lena)?|(?:note|save)\s+kar(?:o|na|\s+lo|\s+lena|\s+do|\s+dena)?|याद\s+रख(?:ना|ो|िए|िएगा|\s+लो|\s+लेना)|(?:नोट|सेव)\s+कर(?:ो|ना|\s+लो|\s+लेना|\s+दो|\s+देना)`;
const KEEP_LEAD_RE = new RegExp(String.raw`^\s*(?:(?:please|pls|kindly|plz|कृपया)\s+)?(?:(?:remember|note|save)(?:\s+this)?(?:\s+that)?(?![\p{L}\p{M}])|(?:yeh\s+|ye\s+|यह\s+|ये\s+)?(?:${KEEP_HI})(?:\s+(?:ki|कि))?(?![\p{L}\p{M}]))\s*[:,-]?\s*`, "iu");
const KEEP_TAIL_RE = new RegExp(String.raw`[\s,.;!।]*(?:(?:please|pls|plz)\s+)?(?:(?:remember|save|note)\s+(?:it|this|that)(?:\s+(?:activity|detail|interest|hobby))?(?:\s+(?:in|to)\s+my\s+profile)?|(?<![\p{L}\p{M}])(?:yeh\s+|ye\s+|यह\s+|ये\s+)?(?:${KEEP_HI}))(?:\s+please)?[\s.!।]*$`, "iu");
/** The longest message that is read as a plain note; the patterns below never run on more (a run of "।" made them slow). */
const PLAIN_NOTE_MAX = 200;
/** The message says in so many words that a detail is to be kept. */
const asksToKeep = (text: string): boolean => text.length <= PLAIN_NOTE_MAX && (KEEP_LEAD_RE.test(text) || KEEP_TAIL_RE.test(text));
const NOT_PLAIN_STATEMENT_RE = wholeWord(String.raw`not|never|no|don['’]?t|didn['’]?t|doesn['’]?t|can['’]?t|won['’]?t|without|left|quit|used\s+to|was|were|want|wanted|wish|hope|hoping|plan|planning|will|shall|going|try|trying|dream|` +
  String.raw`nahi|nahin|nhi|chahta|chahti|chahte|nahi|mere|meri|mera|apne|bhai|behen|dost|नहीं|नही|चाहता|चाहती|मेरे|मेरी|मेरा|भाई|बहन|दोस्त|छोड़ा|छोड़|था|थी`, "iu");
/** A value of only these words ("making", "school club") says nothing about the student. */
const GENERAL_WORDS = new Set("school college class junior senior public table lawn building making flying playing solving designing creating learning watching".split(" "));
function plainWords(raw: string): string | undefined {
  const words = raw.trim().split(/\s+/u).filter((w) => w !== "");
  if (words.length === 0 || words.length > 4) return undefined;
  const out = words.map((w) => HI_WORDS[w] ?? w.toLowerCase());
  return out.every((w) => PLAIN_ACTIVITY_WORDS.has(w)) && out.some((w) => !GENERAL_WORDS.has(w)) ? out.join(" ") : undefined;
}
function plainStatement(text: string): { key: string; value: string; quote: string }[] {
  if (text.length > PLAIN_NOTE_MAX || /[?؟]/u.test(text) || NOT_PLAIN_STATEMENT_RE.test(text) || NOT_A_SWAP_RE.test(text)) return [];
  const body = text.replace(KEEP_LEAD_RE, "").replace(KEEP_TAIL_RE, "").replace(/[\s,.;!]*(?:(?:please|pls)(?:\s+|(?=[.!।]*$)))?(?:(?:remember|save|note)(?:\s+(?:it|this|that))?(?:\s+please)?)?[\s.!।]*$/iu, "");
  const when = String.raw`(?:\s+(?:this\s+(?:week|month|year|term)|last\s+(?:week|month)|today|recently|now|just\s+now|is\s+hafte|is\s+mahine|abhi|हाल\s+ही\s+में|आज))?`;
  const lead = String.raw`(?:(?:the|my|our)\s+)?`;
  const out: { key: string; value: string; quote: string }[] = [];
  const clauses = body.split(/\s*(?:[,;.।]|\s(?:and|aur|और)\s)\s*/iu).filter((c) => c.trim() !== "");
  if (clauses.length === 0 || clauses.length > 3) return [];
  for (const raw of clauses) {
    const c = raw.trim();
    let key: "extracurricular" | "interest", value: string | undefined;
    const group = (names: string, noun: string): string | undefined => { const v = plainWords(names); return v === undefined ? undefined : `${v} ${HI_WORDS[noun] ?? noun.toLowerCase()}`; };
    let m: RegExpExecArray | null;
    if ((m = new RegExp(String.raw`^i(?:['’]ve|\s+have)?\s+(?:just\s+)?(?:joined|am\s+in|am\s+part\s+of|am\s+a\s+member\s+of|play\s+for|play\s+in|became\s+a\s+member\s+of)\s+${lead}([A-Za-z][A-Za-z\s]*?)\s+${GROUP_NOUN}${when}$`, "iu").exec(c))) { key = "extracurricular"; value = group(m[1]!, m[2]!); }
    else if ((m = new RegExp(String.raw`^(?:i|main|मैं)\s+${lead}([A-Za-z][A-Za-z\s]*?)\s+${GROUP_NOUN}\s+(?:mein|me|में)\s+(?:hoon|hun|hu|hoon|हूँ|हूं)$`, "iu").exec(c)) || (m = /^मैं\s+([\p{L}\p{M}\s]+?)\s+(क्लब|टीम)\s+में\s+(?:हूँ|हूं)$/u.exec(c))) { key = "extracurricular"; value = group(m[1]!, m[2]!); }
    else if ((m = new RegExp(String.raw`^(?:maine|main\s+ne)\s+${lead}([A-Za-z][A-Za-z\s]*?)\s+${GROUP_NOUN}\s+(?:join\s+kiya|join\s+kar\s+liya|join\s+kiya\s+hai)${when}$`, "iu").exec(c)) || (m = /^मैंने\s+([\p{L}\p{M}\s]+?)\s+(क्लब|टीम)\s+(?:जॉइन|ज्वाइन|जॉयन)\s+(?:किया|कर\s+लिया)(?:\s+है)?$/u.exec(c))) { key = "extracurricular"; value = group(m[1]!, m[2]!); }
    else if ((m = new RegExp(String.raw`^i\s+(?:really\s+|also\s+)?(?:like|love|enjoy)\s+(?:to\s+)?([A-Za-z][A-Za-z\s]*)$`, "iu").exec(c))) { key = "interest"; value = plainWords(m[1]!); }
    else if ((m = new RegExp(String.raw`^mujhe\s+([A-Za-z][A-Za-z\s]*?)(?:\s+(banana|banane|khelna|udana))?\s+(?:bahut\s+)?pasand\s+(?:hai|hain)$`, "iu").exec(c))) {
      key = "interest"; const noun = plainWords(m[1]!); const verb = m[2] === undefined ? "" : HN_VERBS[m[2].toLowerCase()]!;
      value = noun === undefined ? undefined : `${verb} ${noun}`.trim();
    } else if ((m = /^मुझे\s+([\p{L}\p{M}\s]+?)(?:\s+(बनाना|खेलना|उड़ाना))?\s+पसंद\s+है$/u.exec(c))) {
      key = "interest"; const noun = plainWords(m[1]!); value = noun === undefined ? undefined : `${m[2] === undefined ? "" : HI_VERBS[m[2]]!} ${noun}`.trim();
    } else return [];
    if (value === undefined || out.some((o) => o.key === key && o.value === value)) return [];
    out.push({ key, value, quote: c });
  }
  return out;
}
/** The whole message only says again what is already saved: "it is the coding club, not the robotics club" when the coding club is what was kept. */
export const correctsNothing = (text: string, known: readonly { key: string; value: string }[]): boolean => {
  const read = plainCorrection(text, known);
  return read !== undefined && read.replaces === undefined;
};

/**
 * 31 Dec (S-29, live: 16 s and no Save card): the whole message is an ask to keep a detail, or a correction of a kept one, that the closed word lists above read by themselves.
 * Neither the reader's model nor the understanding of the message adds anything to it, so a slow model cannot hold it up.
 */
export const readsPlainNote = (text: string, known: readonly { key: string; value: string }[]): boolean =>
  crisisGuard(text).level === "none" && !stressSignal(text) && ((asksToKeep(text) && plainStatement(text).length > 0) || plainCorrection(text, known) !== undefined);

/** The id the model is shown for the one student turn it reads. */
export const STUDENT_TURN_ID = "t1";

/**
 * Reads one student turn in its ORIGINAL language and returns English KG facts (D-104: no translate-the-message step). Reuses the scribe's
 * `extractFacts` and its citation guard with a single student turn whose `translatedText` is "" (safe: the guard matches `text` only).
 * On top of the scribe's checks, each fact must: quote a verbatim substring of the original text (not merely a normalised match);
 * carry an English slug key; carry an English scalar value. Anything else is dropped with a reason, never repaired.
 * A turn with no text makes no provider call, and neither does a turn the deterministic `crisisGuard` flags (crisis or concern) on its ORIGINAL
 * text: such a turn is never sent to a model for extraction and never becomes a profile fact. A failed call throws `StudentFactExtractionError` (text-free).
 */
export async function extractStudentTurnFacts(
  input: { turnId: string; text: string; lang?: string; known?: { key: string; value: string }[]; now: Date },
  deps: Omit<ScribeDeps, "db">,
): Promise<StudentTurnFactResult> {
  const text = input.text;
  if (text.trim() === "") return { facts: [], dropped: [] };
  if (crisisGuard(text).level !== "none") return { facts: [], dropped: [] };
  // 3 Dec (Vidysea T-SI-8): a stress or low-mood turn is not profile material either; the save card offered "wellbeing stress: very stressed".
  if (stressSignal(text)) return { facts: [], dropped: [] };
  const lang = input.lang !== undefined && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(input.lang) ? input.lang : scriptLang(text);
  // 24 Dec: the real chat id (a random uuid) made the model answer "no facts" to about one clear turn in three; a short id never did. Nothing returned carries the id.
  const turnId = STUDENT_TURN_ID;
  const turn = { turnId, speaker: "student" as const, lang, text, translatedText: "", ts: input.now.getTime() };
  const known = input.known ?? [];
  const replaces = new Map<string, unknown>();
  let extracted: ExtractOutput;
  try {
    const plain = plainCorrection(text, known);
    const verdict = plain === undefined ? undefined : verifyCandidateFact({ key: plain.key, value: plain.value, source: { type: "transcript", quote: text.trim(), turnId },
      confidence: 1, purposeTags: [], sensitivity: "low" }, new Map([[turnId, turn]]), input.now.toISOString());
    if (plain !== undefined && verdict !== undefined && "fact" in verdict) {
      if (plain.replaces !== undefined) replaces.set(studentFactSlot(verdict.fact), plain.replaces);
      extracted = { facts: [verdict.fact], dropped: [] };
    } else {
      // 29 Dec (S-29): a plain statement is never lost because the model found nothing or failed.
      const statement = (): ExtractOutput | undefined => {
        const facts: Fact[] = [];
        for (const r of plainStatement(text)) {
          const v = verifyCandidateFact({ key: r.key, value: r.value, source: { type: "transcript", quote: r.quote, turnId }, confidence: 1, purposeTags: [], sensitivity: "low" }, new Map([[turnId, turn]]), input.now.toISOString());
          if (!("fact" in v)) return undefined;
          facts.push(v.fact);
        }
        return facts.length === 0 ? undefined : { facts, dropped: [] };
      };
      try {
        // 31 Dec (S-29): an ask to remember that is read whole here waits for no model.
        extracted = (asksToKeep(text) ? statement() : undefined) ?? await extractFacts({ turns: [turn], sessionEndedAt: input.now.toISOString() }, deps, input.known, replaces);
      } catch (err) {
        const read = statement();
        if (read === undefined) throw err;
        extracted = read;
      }
      if (extracted.facts.length === 0 && extracted.dropped.length === 0) extracted = statement() ?? extracted;
    }
  } catch (err) {
    const name = (err as { name?: unknown } | null)?.name;
    throw new StudentFactExtractionError(typeof name === "string" && /^[A-Za-z0-9_]{1,64}$/.test(name) ? name : "Error");
  }
  const facts: StudentTurnFact[] = [];
  const dropped: DroppedFact[] = [...extracted.dropped];
  for (const f of extracted.facts) {
    const drop = (reason: string) => dropped.push({ key: f.key, reason });
    const quote = f.source.type === "transcript" ? f.source.quote : "";
    if (quote.trim() === "" || quote.length > MAX_STUDENT_FACT_QUOTE) {
      drop("the quote is empty or too long to be a snippet of the turn");
      continue;
    }
    if (!text.includes(quote)) {
      drop("the quote is not a verbatim substring of the student's original text");
      continue;
    }
    if (!STUDENT_FACT_KEY_RE.test(f.key)) {
      drop("the key is not an English slug");
      continue;
    }
    if (WELLBEING_KEY_RE.test(snakeKey(f.key))) {
      drop("wellbeing and mood are never proposed as profile facts");
      continue;
    }
    const value = studentFactValue(f.value);
    if (value === undefined || value === "" || value.length > MAX_STUDENT_FACT_VALUE) {
      drop("the value is not a non-empty scalar");
      continue;
    }
    if (!STUDY_KEY_RE.test(snakeKey(f.key)) && WELLBEING_VALUE_RE.test(value)) {
      drop("wellbeing and mood are never proposed as profile facts (value)");
      continue;
    }
    if (NON_ENGLISH_CHAR_RE.test(value)) {
      drop("the value is not in English (the knowledge graph is English)");
      continue;
    }
    // Only a saved detail of a list can be named here: the model's words are never trusted beyond the values it was given.
    const said = replaces.get(studentFactSlot(f));
    const old = typeof said !== "string" || !listedDetailGroup(f.key) ? undefined : known.find((k) => listedDetailGroup(k.key) !== undefined && sameListedDetail(k.value, said) && !sameListedDetail(k.value, value))?.value;
    facts.push({ key: streamKeyOf(f.key, value), value, quote: quote.trim(), ...(lang === "und" ? {} : { sourceLang: lang }), ...(f.sensitivity === "high" ? { sensitive: true as const } : {}), ...(old === undefined ? {} : { replaces: old }) });
  }
  const listed = facts.filter((f) => listedDetailGroup(f.key) !== undefined);
  if (listed.length === 1 && listed[0]!.replaces === undefined) {
    const old = deniedKnown(text, known, listed[0]!.value);
    if (old !== undefined && !sameListedDetail(old, listed[0]!.value)) listed[0]!.replaces = old;
  }
  return { facts, dropped, ...(extracted.failedReason !== undefined ? { failedReason: extracted.failedReason } : {}) };
}

/**
 * The chat and voice fact-extraction port (`FactExtractor` in apps/api chat.ts, `VoiceFactExtractor` in voice.ts) over a text provider.
 * `lang`, when the caller knows it (LK4's detector), becomes the fact's `sourceLang`. Whatever it returns is redacted by the db before
 * it is stored; a failure throws the text-free `StudentFactExtractionError`, which both callers already treat as "no facts, turn unaffected".
 */
export function createStudentFactExtractor(
  deps: Omit<ScribeDeps, "db"> & { now?: () => Date; log?: (event: FactExtractionLogEvent) => void },
): (turn: { turnId: string; text: string; lang?: string; known?: { key: string; value: string }[] }) => Promise<StudentTurnFact[]> {
  const { now, log, ...scribeDeps } = deps;
  const emit = log ?? ((e: FactExtractionLogEvent) => { process.stderr.write(`${JSON.stringify(e)}\n`); });
  return async (turn) => {
    const result = await extractStudentTurnFacts({ turnId: turn.turnId, text: turn.text, ...(turn.lang !== undefined ? { lang: turn.lang } : {}), ...(turn.known !== undefined ? { known: turn.known } : {}), now: (now ?? (() => new Date()))() }, scribeDeps);
    // A schema-invalid model output used to vanish here (t057 run 4). One text-free event: name, reason code, attempt count; never the turn text or model output.
    if (result.failedReason !== undefined) {
      try { emit({ event: "fact_extraction_schema_invalid", reason: "schema_invalid", attempts: PROVIDER_OUTPUT_RETRIES + 1 }); } catch { /* logging never fails a turn */ }
    }
    // t057 c6: candidates were proposed but every one was dropped (a silent no-op before). Count only; never keys, reasons or text.
    if (result.facts.length === 0 && result.dropped.length > 0) {
      try { emit({ event: "fact_extraction_all_dropped", dropped: result.dropped.length }); } catch { /* logging never fails a turn */ }
    }
    return result.facts;
  };
}

/** The text-free events `createStudentFactExtractor` emits: the model output stayed schema-invalid, or every candidate was dropped. */
export type FactExtractionLogEvent =
  | { event: "fact_extraction_schema_invalid"; reason: "schema_invalid"; attempts: number }
  | { event: "fact_extraction_all_dropped"; dropped: number };

// ---------------------------------------------------------------------------
// (d) session summary — skill via provider, B1 recital check
// ---------------------------------------------------------------------------

function stringsOfValue(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "number" || typeof value === "boolean") return [String(value)];
  if (Array.isArray(value)) return value.flatMap(stringsOfValue);
  if (value && typeof value === "object") return Object.values(value).flatMap(stringsOfValue);
  return [];
}

export const DO_NOT_ASK_SUMMARY_WITHHELD_REASON =
  "Every line of the generated summary asked, or planned to ask, about a topic on the student's do-not-ask list (B18), so it was withheld.";

/**
 * An "ask / still unknown / follow up" cue (English, Hinglish, Devanagari). Past tenses ("asked",
 * "confirmed", "discussed", "pucha", "पूछा") record what happened and are not cues. Words with an everyday
 * non-asking sense ("needs to apply", "raise funds", "cover tuition", "explore options") are left out.
 */
const ASK_CUE = new RegExp([
  String.raw`\b(?:ask(?:s|ing)?|enquire|inquire|enquiry|inquiry|confirm|clarify|verify|find out|follow[- ]?ups?|unclear|unknown|tbd|tbc`,
  String.raw`|not yet (?:known|shared|clear|confirmed)|yet to|still need|to be (?:confirmed|discussed|checked|asked|explored)`,
  String.raw`|probe|check (?:on|about)|discuss(?:ing)?|revisit|bring up|talk about|next steps?|open questions?|questions? (?:for|to)`,
  String.raw`|next (?:session|time|call|meeting|visit)|agenda|to[- ]?do|pending|outstanding|missing|plan(?:ned)? to (?:ask|discuss|cover|check)`,
  String.raw`|jaan(?:na|ni|ne)|jaankari|jankari|pata (?:kar|laga)\w*|baat kar\w*|discuss kar\w*|batan[ae]|p(?:u|oo)chh?(?:u|e|n|t|o|iye)\w*)\b`,
  "|पूछ(?:ना|नी|ने|ें|ो|िए|ेंगे|ेगा|ेगी|ूँगा|ूंगा|ूँगी|ूंगी|ते)|पुछ(?:वाना)?|जानना|जानकारी|पता कर|पता लगा|चर्चा|बात कर",
].join(""), "giu");

/**
 * A negation right before a cue in the same clause ("did not ask", "no need to ask", "declined to discuss",
 * "mat puchhna", "मत पूछना"). Only a closed set of words may stand between the negator and the cue, so
 * "do not forget to ask" / "don't hesitate to ask" stay asks. Devanagari negators count only as whole
 * words (not the "ना" of "करना").
 */
const NEGATED = new RegExp(
  String.raw`(?:\b(?:not|never|no|don'?t|didn'?t|doesn'?t|won'?t|without|avoid(?:ing)?|declined?|refused?|mat|nahi|nahin|na)\b`
  + String.raw`|(?<![\p{L}\p{M}])(?:मत|नहीं|ना)(?![\p{L}\p{M}]))`
  + String.raw`(?:\s+(?:need|needs|to|longer|further|be|ever|yet|again|any|more|kabhi|bhi|kuch))*\s*$`, "iu");

function asksIn(text: string): boolean {
  for (const m of text.matchAll(ASK_CUE)) {
    // The clause the cue sits in: a negation across "," / ";" / ":" / a dash does not cancel it.
    const before = text.slice(0, m.index);
    const clause = before.slice(Math.max(...[",", ";", ":", "—", " - "].map((sep) => before.lastIndexOf(sep))) + 1);
    if (!NEGATED.test(clause)) return true;
  }
  return false;
}

/**
 * A heading line: ends in ":" (markdown emphasis aside), a markdown "#" heading, a whole-line bold label,
 * or a short unpunctuated line that is itself an ask ("Next steps", "Follow-ups").
 */
function isHeadingLine(line: string): boolean {
  const bare = line.replace(/[*_`#]+/g, "").trim();
  return /:\s*$/.test(bare) || /^\s*#{1,6}\s/.test(line) || /^\s*(\*\*|__)[^*_]+\1\s*$/.test(line)
    || (bare.length > 0 && bare.split(/\s+/).length <= 4 && !/[.!?।;,]$/.test(bare) && asksIn(bare));
}

const BULLET = /^\s*(?:[-*•–]|\d+[.)])\s+/;
const GONE = "\u0000";
/** Abbreviations whose "." does not end a sentence ("Ask Mrs. Sharma about …"). */
const NOT_A_STOP = /(?:^|\s)(?:mr|mrs|ms|dr|prof|sr|jr|st|approx|re|vs|etc|e\.g|i\.e|govt|dept|univ|[a-z])\.$/i;
/** A fragment that is only an ask cue ("…unclear; follow up."): it belongs to the clause before it. */
const CUE_ONLY = /^(?:(?:please|and|so)\s+)?(?:follow[- ]?ups?|tbd|tbc|to be confirmed|unclear|pending|ask|confirm|verify|check)\W*$/i;

/** A line's sentences and ";" clauses, keeping abbreviations and bare cue fragments attached. */
function sentencesOf(line: string): string[] {
  const out: string[] = [];
  for (const part of line.split(/(?<=[.!?।;])\s+/)) {
    const prev = out[out.length - 1];
    if (prev !== undefined && (NOT_A_STOP.test(prev) || (/;$/.test(prev) && CUE_ONLY.test(part)))) {
      out[out.length - 1] = `${prev} ${part}`;
    } else out.push(part);
  }
  return out;
}

/** Comma clauses of a sentence (", and / but / so / while …"). */
function summaryClausesOf(sentence: string): string[] {
  return sentence.split(/(?<=,)\s+(?=(?:and|but|so|while|whereas|though|aur|lekin)\b)/i);
}

/**
 * The sentence with its offending part removed ("" when it all goes). A clause that names the item and asks
 * goes on its own; when no single clause does but the sentence as a whole names the item and asks ("Ask
 * about it, and family income too"), the whole sentence goes: a leaked ask is worse than a lost record.
 */
function stripSentence(sentence: string, items: ReturnType<typeof doNotRaiseItems>, bulletAsks: boolean): string {
  if (doNotRaiseHit(sentence, items) === null) return sentence;
  if (bulletAsks) return "";
  const clauses = summaryClausesOf(sentence);
  if (clauses.length > 1) {
    const kept = clauses.filter((c) => !(doNotRaiseHit(c, items) !== null && asksIn(c)));
    if (kept.length < clauses.length) return kept.join(" ").replace(/,\s*$/, ".");
  }
  return asksIn(sentence) ? "" : sentence;
}

/**
 * ISS-t-039-1 (B18): the summary without the sentences that ask, or plan to ask, about a do-not-ask item.
 * A heading that carries an ask cue ("Follow up on:", "**Next steps**", "Next session:") makes each bullet
 * under it an ask; a heading that itself names the item and asks goes with all its bullets. Only the
 * offending clauses / sentences / bullets go (a heading whose bullets all went goes too); the rest of the
 * record stays. Deterministic (B6).
 */
export function stripDoNotAskAsks(summary: string, items: ReturnType<typeof doNotRaiseItems>): { summary: string; removed: number } {
  if (items.length === 0) return { summary, removed: 0 };
  const out: string[] = [];
  let removed = 0;
  let heading = -1; // index in `out` of the open heading line, -1 when none
  let headingAsks = false;
  let dropBullets = false; // the open heading itself was an ask about an item: its bullets go with it
  let headingRemoved = 0;
  let headingKept = 0;
  const closeHeading = () => {
    if (heading >= 0 && headingRemoved > 0 && headingKept === 0) out[heading] = GONE;
    heading = -1;
    headingAsks = false;
    dropBullets = false;
  };
  for (const line of summary.split(/\r?\n/)) {
    const isBullet = BULLET.test(line);
    if (!isBullet && line.trim().length > 0) closeHeading();
    if (isBullet && dropBullets) { removed++; out.push(GONE); continue; }
    if (!isBullet && isHeadingLine(line)) {
      if (doNotRaiseHit(line, items) !== null && asksIn(line)) { removed++; out.push(GONE); dropBullets = true; continue; }
      out.push(line);
      heading = out.length - 1;
      headingAsks = asksIn(line);
      headingRemoved = 0;
      headingKept = 0;
      continue;
    }
    if (line.trim().length === 0) { out.push(line); continue; }
    const marker = isBullet ? BULLET.exec(line)![0] : "";
    const kept: string[] = [];
    for (const sentence of sentencesOf(line.slice(marker.length))) {
      const left = stripSentence(sentence, items, isBullet && headingAsks);
      if (left !== sentence) removed++;
      if (left.length > 0) kept.push(left);
    }
    const bulletOfHeading = isBullet && heading >= 0;
    if (kept.length === 0) {
      if (bulletOfHeading) headingRemoved++;
      out.push(GONE);
      continue;
    }
    if (bulletOfHeading) headingKept++;
    const body = line.slice(marker.length);
    const joined = kept.join(" ");
    out.push(marker + (joined === body ? joined : joined.replace(/[;,]\s*$/, ".")));
  }
  closeHeading();
  if (removed === 0) return { summary, removed: 0 };
  return { summary: out.filter((l) => l !== GONE).join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed };
}

export async function summarizeSession(rawInput: unknown, deps: Omit<ScribeDeps, "db">): Promise<SummaryOutput> {
  const input = SummaryInputSchema.parse(rawInput);
  const skillPrompt = loadSkill(deps.skillsDir, "session-summary");
  const generated = await generateWithRetry(deps.provider, {
    skillName: "session-summary",
    skillPrompt,
    outputSchema: SummarySkillOutputSchema,
    input: { task: "generate", turns: input.turns, facts: input.facts, approvedContext: input.approvedContext },
    preflight: deps.preflight, signal: deps.signal,
  });
  if ("failedReason" in generated) {
    return SummaryOutputSchema.parse({ summary: "", failedReason: generated.failedReason });
  }
  const output = generated.output;
  // B1: a summary is a record, never a script. Judged as a statement-type text ("evidence"), so
  // only recital cues flag it, never the lack of a "?".
  if (isScriptLike(output.summary, "evidence")) {
    return SummaryOutputSchema.parse({
      summary: "",
      summaryWithheldReason:
        "The generated summary read as a script for the counsellor to recite (contract B1), so it was withheld.",
    });
  }
  // ISS-t-039-1 (B18): never a "still need to ask" line about a do-not-ask item (approved list plus any set
  // this session). Deterministic (B6). Only the offending sentences go, before the history check below.
  const stripped = stripDoNotAskAsks(output.summary, doNotRaiseItems([...input.approvedContext, ...input.facts]));
  if (stripped.removed > 0 && stripped.summary.length === 0) {
    return SummaryOutputSchema.parse({ summary: "", summaryWithheldReason: DO_NOT_ASK_SUMMARY_WITHHELD_REASON });
  }
  output.summary = stripped.summary;
  await deps.authorizeRelease?.();
  if (output.summary.length > 0 && input.approvedContext.length > 0) {
    const withhold = () => SummaryOutputSchema.parse({ summary: "", summaryWithheldReason:
      "The generated summary could not be verified against approved history, so it was withheld." });
    let verification;
    try {
      verification = await deps.provider.generate({ skillName: "session-summary", skillPrompt,
        outputSchema: ApprovedHistoryVerificationSchema, preflight: deps.preflight, signal: deps.signal,
        input: { task: "verify-approved-history", candidate: output.summary, approvedContext: input.approvedContext,
          turns: input.turns, facts: input.facts } });
    } catch (err) {
      if (isSchemaError(err)) return withhold();
      throw err;
    }
    const ids = new Set(input.approvedContext.map((fact) => fact.factId));
    if (verification.reviewedFactIds.length !== ids.size || new Set(verification.reviewedFactIds).size !== ids.size ||
        verification.reviewedFactIds.some((id) => !ids.has(id))) return withhold();
    let end = 0;
    for (const range of verification.reviewedRanges) {
      if (range.start !== end || range.end > output.summary.length) return withhold();
      end = range.end;
    }
    if (end !== output.summary.length) return withhold();
    if (verification.offendingSpans.some((span) => !ids.has(span.factId) || span.end > output.summary.length ||
        output.summary.slice(span.start, span.end) !== span.text)) return withhold();
    if (verification.verdict !== "clear" || verification.confidence < 0.95 || verification.offendingSpans.length !== 0) return withhold();
  }
  await deps.authorizeRelease?.();
  return SummaryOutputSchema.parse({ summary: output.summary });
}

// ---------------------------------------------------------------------------
// (e) profile diff — pure proposal, writes nothing
// ---------------------------------------------------------------------------

/**
 * Reads the student's OPEN facts (`active: true`, D-013) and diffs the session's facts against them
 * with @vc/db proposeFactChanges, which writes nothing.
 *
 * T-003b carry-forward: during another writer's retire->insert window a key can have ZERO open
 * facts. This read then proposes an "add" with no `before`. That is safe because nothing is written
 * on the strength of this read: applyApprovedDiff re-reads the open fact at write time, and a
 * genuine concurrent value surfaces as FactConflictError (status "conflict"), never a silent
 * overwrite.
 */
export async function proposeDiff(rawInput: unknown, deps: Pick<ScribeDeps, "db">): Promise<DiffOutput> {
  const input = DiffInputSchema.parse(rawInput);
  const existingFacts = await readActiveProfile(deps.db, input.studentId, SCRIBE_PURPOSE);
  const diff = proposeFactChanges({
    studentId: input.studentId,
    summary: input.summary,
    existingFacts,
    candidateFacts: input.facts,
  });
  const changedKeys = new Set(diff.changes.map((c) => c.key));
  const proposedFacts = input.facts.filter((f) => changedKeys.has(f.key));
  return DiffOutputSchema.parse({ diff, proposedFacts });
}

// ---------------------------------------------------------------------------
// (f) counsellor response -> CounsellorDecision
// ---------------------------------------------------------------------------

/**
 * T-008: a counsellor response that is schema-valid but does not fit the thread's proposal (a
 * per_fact response that misses a proposed fact, names an unknown key, or decides a key twice).
 * Thrown by decisionFromResponse, which resumeScribe runs BEFORE taking the claim, so nothing is
 * claimed or written and the thread stays open for a corrected response.
 */
export class ApprovalResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalResponseError";
  }
}

/** "string" | "number" | "boolean" for a scalar; "other" for anything else (object, array, null, ...). */
function scalarTypeOf(v: unknown): "string" | "number" | "boolean" | "other" {
  if (typeof v === "string") return "string";
  if (typeof v === "number") return "number";
  if (typeof v === "boolean") return "boolean";
  return "other";
}

/**
 * T-008 / ISS-t-013-rev-5: per-fact decisions -> the facts to write (approved as proposed, edited
 * with the counsellor's value, rejected ones left out). The decision approves when anything is
 * kept: at least one fact, or the summary.
 *
 * T-018 / ISS-t-008-c0-1: an edit's value must be the SAME scalar type as the proposed value it
 * replaces (a number stays a number, a string stays a string, a boolean stays a boolean). This is
 * checked here, not only in EditedValueSchema (schemas.ts), because only this function has BOTH
 * sides to compare — the schema alone can refuse a non-scalar edit value (cheap, no context
 * needed) but can not know what type the proposal itself was. A proposed value that is itself an
 * array or object (scalarTypeOf -> "other") can never match any scalar edit, so editing such a
 * fact is refused outright: the counsellor must reject it and add a new fact by hand instead
 * (same design choice as EditedValueSchema's own refusal, qa/manifests/t-008-approval-ui.md
 * residual 1). Checked in the SAME loop that validates keys, before any edit is applied, so a bad
 * response is refused before anything is claimed or written (B3), matching
 * ApprovalResponseError's existing contract.
 */
function perFactDecision(
  response: Extract<ApprovalResponse, { action: "per_fact" }>,
  proposedFacts: Fact[],
): ApprovalOutput {
  const proposedByKey = new Map(proposedFacts.map((f) => [f.key, f]));
  const seen = new Set<string>();
  for (const d of response.facts) {
    if (!proposedByKey.has(d.key)) throw new ApprovalResponseError(`per_fact: "${d.key}" is not a proposed fact of this thread`);
    if (seen.has(d.key)) throw new ApprovalResponseError(`per_fact: "${d.key}" is decided more than once`);
    seen.add(d.key);
    if (d.decision === "edit") {
      const proposed = proposedByKey.get(d.key)!;
      const proposedType = scalarTypeOf(proposed.value);
      const editedType = scalarTypeOf(d.value);
      if (editedType !== proposedType) {
        throw new ApprovalResponseError(
          `per_fact: "${d.key}" is edited with a ${editedType} value, but the proposed value is a ${proposedType} ` +
            `(an edited value must match the proposed value's type; reject the fact and add a new one instead)`,
        );
      }
    }
  }
  const missing = proposedFacts.filter((f) => !seen.has(f.key)).map((f) => f.key);
  if (missing.length > 0) throw new ApprovalResponseError(`per_fact: no decision for proposed fact(s) ${missing.join(", ")}`);

  const edits: Fact[] = [];
  const rejectedFacts: RejectedFact[] = [];
  for (const d of response.facts) {
    const proposed = proposedByKey.get(d.key)!;
    // ISS-t-007-rev-5: the consent purpose is never widened by an approval or an edit.
    if (d.decision === "approve") edits.push({ ...proposed, purposeTags: [SCRIBE_PURPOSE] });
    if (d.decision === "edit") edits.push({ ...proposed, value: d.value, purposeTags: [SCRIBE_PURPOSE] });
    if (d.decision === "reject") rejectedFacts.push({ key: d.key, ...(d.reason ? { reason: d.reason } : {}) });
  }
  const approve = edits.length > 0 || response.summary === "approve";
  return ApprovalOutputSchema.parse({
    decision: approve ? { approve: true, edits } : { approve: false },
    summaryDecision: response.summary,
    ...(rejectedFacts.length > 0 ? { rejectedFacts } : {}),
  });
}

export function decisionFromResponse(
  response: ApprovalResponse, proposedFacts: Fact[],
  approvalMetadata?: { counsellorId: string; editedAt: string },
): ApprovalOutput {
  let output: ApprovalOutput;
  switch (response.action) {
    case "per_fact": output = perFactDecision(response, proposedFacts); break;
    case "approve": return ApprovalOutputSchema.parse({ decision: { approve: true, edits: proposedFacts } });
    case "reject": return ApprovalOutputSchema.parse({ decision: { approve: false } });
    case "edit": output = ApprovalOutputSchema.parse({ decision: { approve: true, edits: response.facts } }); break;
  }
  if (!output.decision.approve) return output;
  const proposedByKey = new Map(proposedFacts.map((fact) => [fact.key, fact]));
  const seen = new Set<string>();
  const edits = output.decision.edits?.map((submitted) => {
    const proposed = proposedByKey.get(submitted.key);
    if (!proposed || seen.has(submitted.key)) throw new ApprovalResponseError("edit: unknown or duplicate proposal key");
    seen.add(submitted.key);
    const { value: submittedValue, purposeTags: ignoredSubmittedPurpose, ...submittedMetadata } = submitted;
    const { value: originalValue, purposeTags: ignoredOriginalPurpose, ...originalMetadata } = proposed;
    if (!isDeepStrictEqual(submittedMetadata, originalMetadata)) throw new ApprovalResponseError("edit: source or canonical metadata differs from the proposal");
    if (isDeepStrictEqual(submittedValue, originalValue)) return { ...proposed, purposeTags: [SCRIBE_PURPOSE] };
    if (typeof approvalMetadata?.counsellorId !== "string" || !approvalMetadata.counsellorId.trim() ||
        typeof approvalMetadata.editedAt !== "string" || !Number.isFinite(Date.parse(approvalMetadata.editedAt)) ||
        !FactSourceSchema.safeParse({ type: "counsellor-edit", ...approvalMetadata,
          editedFrom: proposed.source.type === "counsellor-edit" ? proposed.source.editedFrom : proposed.source }).success) {
      throw new ApprovalResponseError("edit: trusted counsellor actor and timestamp metadata are required");
    }
    const { citationMatch, ...authoritative } = proposed;
    return FactSchema.parse({ ...authoritative, value: submittedValue, purposeTags: [SCRIBE_PURPOSE],
      source: { type: "counsellor-edit", ...approvalMetadata,
        editedFrom: proposed.source.type === "counsellor-edit" ? proposed.source.editedFrom : proposed.source },
      needsReview: true, reviewReasons: [...new Set([...(proposed.reviewReasons ?? []), "counsellor-approved edit; the original citation does not verify the edited value"])] });
  });
  return ApprovalOutputSchema.parse({ ...output, decision: { approve: true, edits } });
}

// ---------------------------------------------------------------------------
// (g) write — only on approval (B3)
// ---------------------------------------------------------------------------

export interface WriteApprovedOptions {
  /** Trusted invocation-private row expectation, never parsed from the approval payload. */
  sessionIncarnation?: string | null;
  authorize?: (postCheck?: boolean) => Promise<void>;
  /**
   * ISS-t-016-c0-1 / D-016: the SAME absolute instant the outer run's lease (graph.ts newLease) is
   * derived from. recordApprovedSessionSummary and applyApprovedDiff each bind their OWN
   * WriterDeadline to the time remaining until THIS instant (recomputed fresh at each call site, so
   * neither call's deadline can outlive the other's) instead of independently defaulting to the
   * package's full FENCED_WRITER_DEADLINE_MS whenever the outer run shortened its own deadline —
   * closing the gap where a caller-shortened `writerDeadlineMs` left the lease's window shorter
   * than the write's own (driver-level `timeoutMS`-bound) internal bound. Absent (a graph invoked
   * outside start/resumeScribe, e.g. a test driving graph.invoke directly): both calls fall back to
   * their own package default, unchanged from before this fix.
   */
  writerDeadlineExpiresAt?: number;
}

/**
 * ISS-t-016-c0-1 / ISS-t-018-rev-2: ms remaining until `expiresAt`, recomputed fresh at each call
 * site (never cached across writes), floored at 1ms so an already-expired outer deadline still
 * yields a valid (if immediately-expiring) WriterDeadline rather than falling back to the full
 * default. Exported so graph.ts's approval node can bind recordRejectReasons' deadline to the same
 * run lease writeApproved's own inner writes already use (the ISS-t-016-c0-1 pattern).
 */
export function boundedDeadlineMs(expiresAt: number | undefined): number | undefined {
  if (expiresAt === undefined) return undefined;
  return Math.max(1, expiresAt - Date.now());
}

/**
 * Applies an approved decision with @vc/db applyApprovedDiff, passing the sessionId FROM STATE
 * (D-012: the contentHash includes it, so a checkpoint replay of this node is an idempotent no-op).
 * A non-approval writes nothing. A genuine conflicting writer becomes status "conflict" (on the first
 * fact) or "partial_conflict" (on fact 2+, ISS-t-007-rev-4: earlier facts are committed and reported
 * in `writtenFactIds`). Both are terminal: a retry would hit the same foreign fact forever. Every
 * other error, including a PartialApplyError with a non-conflict cause, propagates so LangGraph can
 * retry this node from its checkpoint (idempotent by D-012).
 *
 * T-016 / ISS-t-007-rev-7: on approval, the approved summary is stored on the session row FIRST
 * (recordApprovedSessionSummary: never upserts, so a row the erasure already purged is not
 * recreated, and it throws, so no facts are written for an erased session either). Replays re-set
 * the same value.
 *
 * ISS-t-017-rev-1: recordApprovedSessionSummary's own pre/post-check can only see a fence that
 * exists by the time ITS post-check runs. A fence confirmed strictly AFTER that (but before or
 * during the applyApprovedDiff call right below) is invisible to it — it already returned
 * successfully. So when applyApprovedDiff itself ends fenced (`StudentFencedError`, from either its
 * own pre-check or its own post-check), this function also undoes the summary write by the exact
 * `approvedAt` recordApprovedSessionSummary returned, via `undoApprovedSessionSummary` (the same
 * match-key compensation, invoked one level up). Only with this does the full two-write approval
 * path ever leave zero summary residue on a `fenced` outcome, whichever of the two writes actually
 * caught the fence — closing the window `packages/db/src/facts.ts`'s module docstring and
 * `undoApprovedSessionSummary`'s own docstring describe, and that this function's docstring and
 * `packages/engine/src/scribe/graph.ts`'s `invokeFenceAware` docstring both now reflect accurately.
 *
 * ISS-t-017-c1-2 (a narrower window `StudentFencedError` alone does not cover): applyApprovedDiff
 * can ALSO end `FencedWriterDeadlineError` — thrown only when its OWN post-check (compensateIfFenced)
 * found the student NOT fenced at that exact instant (a genuine fence there throws
 * `StudentFencedError` instead, the case already handled above). A deadline error alone is therefore
 * ambiguous: it could be a plain slow write with nothing to do with erasure (D-012's retry is
 * idempotent; the summary should stay), or it could be an erasure confirmed strictly AFTER
 * applyApprovedDiff's own post-check read ran clean — a race narrower than the one this function's
 * pre-check window covers, invisible to applyApprovedDiff itself for the same reason a
 * `StudentFencedError` there wouldn't be ambiguous. So this function re-checks the fence itself
 * (`isStudentFenced`, the same read `compensateIfFenced`'s own post-check uses) before deciding: if
 * the student is fenced now, or the fence state can not be read at all (fail-safe — the same
 * "unreadable counts as fenced" rule `compensateIfFenced` and `graph.ts`'s `fencedForPostCheck` both
 * already use), the summary is undone before rethrowing; an UNFENCED deadline error is left alone —
 * legitimate, self-healing via `resumeScribe(null)`'s idempotent retry (D-012), nothing to
 * compensate.
 */
export async function writeApproved(
  rawInput: unknown,
  deps: Pick<ScribeDeps, "db">,
  options: WriteApprovedOptions = {},
): Promise<ScribeResult> {
  const input = WriteInputSchema.parse(rawInput);
  if (!input.decision.approve) {
    return ScribeResultSchema.parse({ status: "rejected" });
  }
  await options.authorize?.();
  // T-008: a counsellor-withheld summary stores no text, only the reason.
  const withheld = input.summaryDecision === "withhold";
  const { approvedAt: summaryApprovedAt } = await recordApprovedSessionSummary(
    deps.db,
    {
      incarnation: options.sessionIncarnation,
      sessionId: input.sessionId,
      studentId: input.studentId,
      summary: withheld ? "" : input.summary,
      summaryWithheldReason: withheld ? COUNSELLOR_WITHHELD_SUMMARY_REASON : input.summaryWithheldReason,
    },
    { deadlineMs: boundedDeadlineMs(options.writerDeadlineExpiresAt) },
  );
  try {
    const applied = await applyApprovedDiff(deps.db, input.diff, input.decision, input.sessionId, {
      deadlineMs: boundedDeadlineMs(options.writerDeadlineExpiresAt),
      // ISS-authority-guard-P2: bind the fact and edge writes to the same session incarnation the
      // summary was written under, so a held write that outlives an erasure + regrant is undone.
      ...(options.sessionIncarnation === undefined ? {} : { incarnation: options.sessionIncarnation }),
    });
    await options.authorize?.();
    return ScribeResultSchema.parse({
      status: "written",
      writtenFactIds: applied.written.map((doc) => doc._id),
      supersededKeys: applied.supersededKeys,
    });
  } catch (err) {
    let lostAuthority: unknown;
    try { await options.authorize?.(true); } catch (refused) { lostAuthority = refused; }
    if (lostAuthority || err instanceof StudentFencedError || err instanceof SessionIncarnationLostError) {
      // Undo the owned summary on original-authority loss even if the fence was released.
      // ISS-t-017-rev-1: applyApprovedDiff caught the fence (its own pre-check or post-check) AFTER
      // recordApprovedSessionSummary's own post-check already ran clean. Undo the summary this call
      // wrote too, matched on its own approvedAt, so it can only ever remove THIS call's value.
      // If the undo itself throws, that error propagates instead (never a silently-masked residue),
      // matching compensateIfFenced's own documented contract.
      await undoApprovedSessionSummary(deps.db, {
        sessionId: input.sessionId,
        studentId: input.studentId,
        summaryApprovedAt,
        incarnation: options.sessionIncarnation,
      });
      throw lostAuthority ?? err;
    }
    if (err instanceof FencedWriterDeadlineError) {
      // ISS-t-017-c1-2: applyApprovedDiff's own post-check only found the student NOT fenced at the
      // instant it ran (a genuine fence there is StudentFencedError, handled above) — a fence
      // confirmed strictly AFTER that, in the narrow window before this deadline error surfaced, is
      // invisible to applyApprovedDiff itself. Re-check directly, right now, with the same read
      // compensateIfFenced's own post-check uses. An unreadable fence state fails safe (treated as
      // fenced), matching compensateIfFenced and graph.ts's fencedForPostCheck. An UNFENCED deadline
      // error (a plain slow write, nothing to do with erasure) leaves the summary alone: the retry is
      // idempotent under D-012, so there is nothing to compensate.
      let fencedNow: boolean;
      try {
        fencedNow = await isStudentFenced(deps.db, input.studentId, new Date(), { timeoutMS: FENCE_POSTCHECK_TIMEOUT_MS });
      } catch {
        fencedNow = true; // fail-safe: an unreadable fence state is treated as fenced
      }
      if (fencedNow) {
        await undoApprovedSessionSummary(deps.db, {
          sessionId: input.sessionId,
          studentId: input.studentId,
          summaryApprovedAt,
          incarnation: options.sessionIncarnation,
        });
      }
      throw err;
    }
    if (err instanceof FactConflictError) {
      return ScribeResultSchema.parse({ status: "conflict", key: err.key, message: err.message });
    }
    if (err instanceof PartialApplyError && err.cause instanceof FactConflictError) {
      return ScribeResultSchema.parse({
        status: "partial_conflict",
        key: err.failingKey,
        writtenFactIds: err.writtenIds,
        message: err.message,
      });
    }
    throw err;
  }
}
