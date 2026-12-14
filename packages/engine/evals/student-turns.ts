/**
 * W14: an offline, repeatable measure of how well a contender understands a student's chat turn.
 * A row is one typed turn (with 0 to 3 earlier exchanges) and a hand label of what it meant: the intent (which tool or page),
 * the record (which of the student's own records is read) and what "it / these / that" points to.
 * Today's rules are one contender (`rulesContender`); a model-based one can be added later behind the same `Contender` type.
 * No model call, no network, no behaviour change: this file only calls functions the engine already exports.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { stripBom } from "./dataset.js";
import { STUDENT_TOOLS, textForMatching } from "../src/student/graph.js";
import { classifyIntent, isOffTopicQuestion, isSavedDataAsk, publicSmallTalkReply } from "../src/student/classify.js";
import { detectLanguageOffline, isOutOfScopeQuestion } from "../src/student/lang.js";
import { crisisGuard, stressSignal } from "../src/guards/crisis.js";
import { consentStatusAsk, isOwnMatchesAsk, pageToOpen, subjectChoicePage, toolLocation } from "../src/tools/catalog.js";
import { isSignInToolAsk, pathlynksPublicGuidance, vidyseaOverviewGuidance, vidyseaPublicGuidance } from "../src/tools/navigate.js";
import { portalPlan } from "../src/tools/portal-index.js";
import { portalJourney, shortlistFollowUp } from "../src/tools/portal-journey.js";

// ---------------------------------------------------------------------------
// Closed lists, derived from the code
// ---------------------------------------------------------------------------

/**
 * Ids the engine has no tool for but a turn can still mean. Added (not bent into a code id):
 * - off_topic: the fixed topic decline (graph.ts anonymous branch, isOutOfScopeQuestion / isOffTopicQuestion);
 * - small_talk: a greeting or "what can you do" (classify.ts publicSmallTalkReply);
 * - distress_support: stress or distress, handled by the crisis guard before any route (guards/crisis.ts).
 */
export const EXTRA_INTENTS = ["off_topic", "small_talk", "distress_support"] as const;

/** Every tool the student graph registers (graph.ts STUDENT_TOOLS, which must equal StudentIntentTool plus two KB tools) plus the extra ids. */
export const INTENTS: readonly string[] = [
  ...STUDENT_TOOLS.map((t) => t.name as string).filter((n) => n !== "ask_knowledge_base" && n !== "get_session"),
  ...EXTRA_INTENTS,
];

/**
 * The student's own records: the Vidysea and PathLynks readers (graph.ts VidyseaToolName / PathlynksToolName) and `profile_view`
 * (the confirmed facts the chat remembers, e.g. the saved career goal). "none" means no own record is read.
 */
export const RECORDS: readonly string[] = [
  "none",
  ...INTENTS.filter((n) => n.startsWith("vidysea_") || n.startsWith("pathlynks_")),
  "profile_view",
];

/** failed-row: from a scorecard row graded fail or partly; regression: passed in one graded run and failed in another; probe: a diagnostic question with no failure recorded here; reworded: another way to say a known question; unseen: a made-up question written without sight of any contender or failure, never used to tune. */
export const ORIGINS = ["failed-row", "regression", "probe", "reworded", "unseen"] as const;
export const SITES = ["pathlynks", "vidysea"] as const;
export const ROLES = ["guest", "signed-in"] as const;
export const LANGS = ["en", "hi", "hinglish"] as const;

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

const closed = (list: readonly string[], what: string) =>
  z.string().refine((v) => list.includes(v), { message: `${what} is not in the closed list` });

/** An acceptable other reading of the same turn. A contender is right when it matches the main label or any alt (intent and record are checked separately). */
const AltSchema = z.object({ intent: closed(INTENTS, "intent"), record: closed(RECORDS, "record") }).strict();
export type AltLabel = z.infer<typeof AltSchema>;

export const StudentTurnRowSchema = z
  .object({
    id: z.string().min(1),
    origin: z.enum(ORIGINS),
    ref: z.string().min(1).optional(),
    site: z.enum(SITES),
    role: z.enum(ROLES),
    lang: z.enum(LANGS),
    history: z.array(z.object({ q: z.string().min(1), a: z.string().min(1) }).strict()).max(3),
    text: z.string().min(1),
    expect: z
      .object({
        intent: closed(INTENTS, "intent"),
        record: closed(RECORDS, "record"),
        refersTo: z.string().min(1).nullable(),
      })
      .strict(),
    alt: z.array(AltSchema).min(1).max(3).optional(),
    unseen: z.boolean(),
  })
  .strict();
export type StudentTurnRow = z.infer<typeof StudentTurnRowSchema>;

export function parseStudentTurns(raw: string, sourceLabel: string): StudentTurnRow[] {
  const lines = stripBom(raw).split(/\r?\n/).filter((line) => line.trim().length > 0);
  const rows: StudentTurnRow[] = [];
  const seen = new Set<string>();
  for (const [i, line] of lines.entries()) {
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch (err) {
      throw new Error(`${sourceLabel}:${i + 1}: invalid JSON (${(err as Error).message})`);
    }
    const parsed = StudentTurnRowSchema.safeParse(json);
    if (!parsed.success) {
      throw new Error(`${sourceLabel}:${i + 1}: ${parsed.error.issues.map((iss) => `${iss.path.join(".")}: ${iss.message}`).join("; ")}`);
    }
    if (seen.has(parsed.data.id)) throw new Error(`${sourceLabel}:${i + 1}: duplicate row id "${parsed.data.id}"`);
    seen.add(parsed.data.id);
    rows.push(parsed.data);
  }
  if (rows.length === 0) throw new Error(`${sourceLabel}: no rows found`);
  return rows;
}

export function loadStudentTurns(path: string): StudentTurnRow[] {
  return parseStudentTurns(readFileSync(path, "utf-8"), path);
}

// ---------------------------------------------------------------------------
// Contenders
// ---------------------------------------------------------------------------

/** The only thing a contender is shown: never the labels, the id, the origin, the ref or the unseen flag. */
export interface ContenderInput {
  readonly site: StudentTurnRow["site"];
  readonly role: StudentTurnRow["role"];
  readonly history: readonly { readonly q: string; readonly a: string }[];
  readonly text: string;
}
/**
 * What a contender may answer. `refersTo` is a free-text referent (exact-match scored, rules never give one); `refersToPresent` says only
 * whether the turn points back at something in the earlier turns. `lang` is the language of the typed text. `ms` and `timedOut` are for the
 * model contender: a timeout is reported and counts as wrong.
 */
export type Prediction = {
  intent: string;
  record: string;
  refersTo?: string | null;
  refersToPresent?: boolean;
  lang?: string;
  page?: string | null;
  ms?: number;
  timedOut?: boolean;
};
export type Contender = (input: ContenderInput) => Promise<Prediction> | Prediction;

const PARTNER: Record<StudentTurnRow["site"], string> = { vidysea: "vidysea-dev", pathlynks: "pathlynks-preprod" };

/** The one place that narrows a row to what a contender sees (a frozen copy, so a contender cannot reach the labels or edit the row). */
export function contenderInput(row: StudentTurnRow): ContenderInput {
  return Object.freeze({
    site: row.site,
    role: row.role,
    history: Object.freeze(row.history.map((h) => Object.freeze({ q: h.q, a: h.a }))),
    text: row.text,
  });
}

/**
 * Today's rules, in the order graph.ts runs them. Guest (anonymous): crisis gate; the fixed site guidance (pathlynksPublicGuidance /
 * vidyseaPublicGuidance); a sign-in tool ask and the topic decline, both read on `textForMatching` (the cleaned copy the graph matches on);
 * the page ask, saved-data ask and tool location on the raw text. Signed-in: crisis gate; `portalJourney` (a page switch or an activity
 * ask); the Vidysea overview; consent, subject choice, own matches, shortlist follow-up and the portal plan. The last step is
 * `classifyIntent` on the typed text, which the graph also does on a follow-up (the carried text only feeds the answer).
 * The record is not a separate decision in the rules: an own-record tool reads its own record, anything else reads none.
 */
function rulesIntent(input: ContenderInput): { intent: string; record?: string } {
  const text = input.text;
  const matchText = textForMatching(text);
  const partner = PARTNER[input.site];
  if (crisisGuard(text).level !== "none" || stressSignal(text)) return { intent: "distress_support" };
  if (publicSmallTalkReply(text) !== undefined) return { intent: "small_talk" };
  if (input.role === "guest") {
    const guidance = input.site === "pathlynks" ? pathlynksPublicGuidance(text) : vidyseaPublicGuidance(text);
    if (guidance) return { intent: "navigate_steps" };
    if (isSignInToolAsk(matchText)) return { intent: "navigate_steps" };
    if (isOutOfScopeQuestion(matchText) || isOffTopicQuestion(matchText)) return { intent: "off_topic" };
    if (pageToOpen(text, partner)) return { intent: "navigate_steps" };
    // A guest's own-record ask is told to sign in; the record it asks for is the saved data (profile_view), as the set labels it.
    if (isSavedDataAsk(text)) return { intent: "profile_view" };
    if (toolLocation(text, partner)) return { intent: "navigate_steps" };
    return { intent: classifyIntent(text) };
  }
  const journey = portalJourney(partner, text);
  if (journey) {
    if (journey.kind === "switch") return { intent: "navigate_steps", record: "none" };
    return { intent: "pathlynks_year_plan", record: journey.read ? "pathlynks_year_plan" : "none" };
  }
  if (input.site === "vidysea" && vidyseaOverviewGuidance(matchText)) return { intent: "navigate_steps" };
  if (consentStatusAsk(text, partner)) return { intent: "navigate_steps" };
  if (subjectChoicePage(text, partner)) return { intent: "navigate_steps" };
  if (isOwnMatchesAsk(text, partner)) return { intent: "pathlynks_career_fit" };
  const messages = input.history.flatMap((h) => [{ role: "user", text: h.q }, { role: "assistant", text: h.a }]);
  if (input.site === "vidysea" && shortlistFollowUp(text, messages)) return { intent: "vidysea_shortlisted_programmes" };
  const plan = portalPlan(partner, text);
  if (plan?.kind === "refuse") return { intent: "refuse_other_student" };
  if (plan?.kind === "preferences") return { intent: "profile_view" };
  if (plan?.kind === "read" && plan.tool === "pathlynks_career_fit") return { intent: plan.tool };
  if (plan?.kind === "open" || toolLocation(text, partner)) return { intent: "navigate_steps" };
  if (plan?.kind === "read") return { intent: plan.tool };
  return { intent: classifyIntent(text) };
}

export const LANG_OF_DETECTED: Record<string, string> = { en: "en", hi: "hi", "hi-Latn": "hinglish" };

/** The rules give no "what does it refer to" answer, so `refersTo` is left undefined and reported as not measured. Language is the engine's offline detector. */
export const rulesContender: Contender = (input) => {
  const r = rulesIntent(input);
  const lang = LANG_OF_DETECTED[detectLanguageOffline(input.text).lang] ?? "en";
  return { intent: r.intent, record: r.record ?? (RECORDS.includes(r.intent) ? r.intent : "none"), lang };
};

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export interface Slice {
  n: number;
  intentCorrect: number;
  recordCorrect: number;
  intentAcc: number;
  recordAcc: number;
}
export const DIMENSIONS = ["origin", "site", "role", "lang", "turn", "unseen"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type RefersToScore = { measured: false } | { measured: true; n: number; correct: number; acc: number };
export interface LatencyScore {
  n: number;
  p50: number;
  p90: number;
  /** Calls answered within the 2.5 s mark (a timeout is never within it). */
  under2500: number;
  timeouts: number;
}
export interface ScoreResult {
  overall: Slice;
  by: Record<Dimension, Record<string, Slice>>;
  wrong: { intent: string[]; record: string[] };
  /** Free-text referent, exact match (only a contender that gives `refersTo`). */
  refersTo: RefersToScore;
  /** Did the contender notice the turn points back at an earlier turn (expected: `refersTo` is not null). */
  referent: RefersToScore;
  /** The contender's reading of the language of the typed text, against the row's `lang`. */
  lang: RefersToScore;
  /** Present only when the contender reported `ms`. */
  latency?: LatencyScore;
  timedOut: string[];
}

const dimensionValue = (d: Dimension, r: StudentTurnRow): string =>
  d === "turn" ? (r.history.length > 0 ? "follow-up" : "first") : d === "unseen" ? (r.unseen ? "unseen" : "seen") : r[d];

const slice = (): Slice => ({ n: 0, intentCorrect: 0, recordCorrect: 0, intentAcc: 0, recordAcc: 0 });
function addTo(s: Slice, intentOk: boolean, recordOk: boolean): void {
  s.n += 1;
  if (intentOk) s.intentCorrect += 1;
  if (recordOk) s.recordCorrect += 1;
  s.intentAcc = s.intentCorrect / s.n;
  s.recordAcc = s.recordCorrect / s.n;
}
const norm = (s: string | null | undefined): string => (s ?? "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const tally = (n: number, correct: number): RefersToScore => (n === 0 ? { measured: false } : { measured: true, n, correct, acc: correct / n });
/** Nearest-rank percentile of a sorted list. */
const percentile = (sorted: readonly number[], p: number): number => (sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]!);

export async function scoreContender(rows: readonly StudentTurnRow[], contender: Contender): Promise<ScoreResult> {
  const overall = slice();
  const by = Object.fromEntries(DIMENSIONS.map((d) => [d, {} as Record<string, Slice>])) as Record<Dimension, Record<string, Slice>>;
  const wrong = { intent: [] as string[], record: [] as string[] };
  const timedOut: string[] = [];
  const times: number[] = [];
  let refN = 0, refOk = 0, presN = 0, presOk = 0, langN = 0, langOk = 0;
  for (const r of rows) {
    // The contender gets a narrowed, frozen copy: only site, role, history and text.
    const p = await contender(contenderInput(r));
    const intentOk = !p.timedOut && (p.intent === r.expect.intent || (r.alt ?? []).some((a) => a.intent === p.intent));
    const recordOk = !p.timedOut && (p.record === r.expect.record || (r.alt ?? []).some((a) => a.record === p.record));
    if (p.timedOut) timedOut.push(r.id);
    if (p.ms !== undefined) times.push(p.ms);
    if (!intentOk) wrong.intent.push(r.id);
    if (!recordOk) wrong.record.push(r.id);
    addTo(overall, intentOk, recordOk);
    for (const d of DIMENSIONS) addTo((by[d][dimensionValue(d, r)] ??= slice()), intentOk, recordOk);
    if (p.refersTo !== undefined) {
      refN += 1;
      if (norm(p.refersTo) === norm(r.expect.refersTo)) refOk += 1;
    }
    if (p.refersToPresent !== undefined) {
      presN += 1;
      if (p.refersToPresent === (r.expect.refersTo !== null)) presOk += 1;
    }
    if (p.lang !== undefined) {
      langN += 1;
      if (p.lang === r.lang) langOk += 1;
    }
  }
  const sorted = [...times].sort((a, b) => a - b);
  const latency: LatencyScore | undefined = times.length === 0 ? undefined : {
    n: times.length,
    p50: percentile(sorted, 0.5),
    p90: percentile(sorted, 0.9),
    under2500: times.filter((t) => t < 2500).length,
    timeouts: timedOut.length,
  };
  return { overall, by, wrong, refersTo: tally(refN, refOk), referent: tally(presN, presOk), lang: tally(langN, langOk), ...(latency ? { latency } : {}), timedOut };
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const line = (name: string, s: RefersToScore, none: string) => (s.measured ? `${name}: ${s.correct}/${s.n} (${pct(s.acc)})` : `${name}: ${none}`);

/** One plain text table: a row per slice with its size and the two accuracies, then the wrong ids and the referent line. */
export function formatTable(result: ScoreResult): string {
  const lines: [string, Slice][] = [["overall", result.overall]];
  for (const d of DIMENSIONS) for (const [k, s] of Object.entries(result.by[d]).sort(([a], [b]) => a.localeCompare(b))) lines.push([`${d}=${k}`, s]);
  const w = Math.max(...lines.map(([k]) => k.length), 5);
  const out = [`${"slice".padEnd(w)}  ${"n".padStart(4)}  ${"intent".padStart(7)}  ${"record".padStart(7)}`];
  for (const [k, s] of lines) out.push(`${k.padEnd(w)}  ${String(s.n).padStart(4)}  ${pct(s.intentAcc).padStart(7)}  ${pct(s.recordAcc).padStart(7)}`);
  out.push(line("refersTo", result.refersTo, "not measured (this contender gives no referent)"));
  out.push(line("referent noticed", result.referent, "not measured"));
  out.push(line("lang", result.lang, "not measured"));
  if (result.latency) {
    const l = result.latency;
    out.push(`latency: n=${l.n} p50=${l.p50} ms p90=${l.p90} ms under 2.5 s: ${l.under2500}/${l.n} timeouts: ${l.timeouts}`);
  }
  out.push(`wrong intent (${result.wrong.intent.length}): ${result.wrong.intent.join(" ") || "-"}`);
  out.push(`wrong record (${result.wrong.record.length}): ${result.wrong.record.join(" ") || "-"}`);
  return out.join("\n");
}
