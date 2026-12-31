/**
 * Placeholder for the LangGraph.js StateGraph (ARCHITECTURE.md H1/H2, D-002).
 * No graph or LLM calls live here yet — this package exists so the
 * workspace shape (pnpm-workspace.yaml) is real ahead of the unit that builds
 * SignalExtractor / ExplorationPlanner / Verifier / ProfileSynthesizer.
 *
 * T-005 adds the two pieces of the "portable core" (H5/D-005) that don't need
 * a graph to exist: the skill loader (`skills/*.ts`) and the hard-rule code
 * guards (`guards/*.ts`) those future nodes will call.
 */
export function engineStatus(): string {
  return "@vc/engine: not yet implemented (scaffold only, see T-002)";
}

export * from "./skills/loader.js";
export * from "./guards/index.js";
export * from "./scribe/index.js";
export * from "./webhooks/index.js";

export * from "./cards/index.js";

// P1 U6 student turn graph (repair R9: re-exported for the API layer, U8).
export * from "./student/graph.js";
export * from "./student/claims.js";
export * from "./student/classify.js";
export * from "./student/rank.js";
// LK4 (D-105): language detection, allow-list and catalogs. The fixed texts moved to lang.ts and are re-exported by graph.js above.
export {
  CRISIS_MESSAGES,
  DEFAULT_REPLY_LANGS,
  FIXED_TEXTS,
  HELPLINE_GLOSS,
  HELPLINE_LINE_EN_HI,
  LANG_DETECT_SKILL,
  LANG_DETECT_TIMEOUT_MS,
  QUERY_REWRITE_SKILL,
  QUERY_REWRITE_TIMEOUT_MS,
  countriesInLocalized,
  crisisMessageFor,
  createModelLanguageDetector,
  detectLanguageOffline,
  providerApologyFor,
  detectScript,
  fixedText,
  isNonEnglish,
  isOutsideAllowList,
  localizedClaimText,
  isFactualSentence,
  splitSentences,
  parseReplyLangs,
  replyLangIs,
  replyScript,
  resolveReplyLang,
  lineFor,
  REMEMBER_LINES,
  DRAFT_LINES,
  toldParts,
  DRAFT_FORM_LINES,
  DRAFT_LABELS,
  DRAFT_DOCUMENT_STATUS,
  DRAFT_ASK_ORDER,
  DRAFT_QUESTIONS,
  rewriteToEnglishQuery,
  STRESS_CHECK_IN_BY_LANG,
  STRESS_OPEN_ASK,
  TELE_MANAS_LINE_HI_LATN,
  TELE_MANAS_LINE_HI,
  CAREER_RECEIPT,
  asksOneLine,
  type CrisisCatalog,
  type CrisisEntry,
  type DetectedLanguage,
  type FixedTextKey,
  type FixedTexts,
  type LanguageDetector,
  type ModelLanguageDetectorOptions,
  type ReplyLang,
  type Script,
} from "./student/lang.js";
export { mayQuoteBack } from "./student/career-facts.js";

// vc-admin-control: the ingest side (spec S4, sync path only; chat never imports it) and the navigate_steps tool (S6).
export * from "./ingest/index.js";
export * from "./tools/navigate.js";

// 29 Dec: the chat API draws two or three fixed answer buttons (which draft, change the country) with the same Chips surface the engine uses.
export { chipsOnlyUi, degreeLevelOf, settledCountry } from "./tools/catalog.js";
