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
import { STUDENT_TOOLS } from "../src/student/graph.js";
import { classifyIntent, isOffTopicQuestion, publicSmallTalkReply } from "../src/student/classify.js";
import { isOutOfScopeQuestion } from "../src/student/lang.js";
import { crisisGuard, stressSignal } from "../src/guards/crisis.js";
import { consentStatusAsk, isOwnMatchesAsk, pageToOpen, subjectChoicePage, toolLocation } from "../src/tools/catalog.js";
import { portalPlan } from "../src/tools/portal-index.js";
import { shortlistFollowUp } from "../src/tools/portal-journey.js";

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

/** failed-row: from a scorecard row graded fail or partly; regression: passed in one graded run and failed in another; probe: a diagnostic question with no failure recorded here; reworded: another way to say a known question. */
export const ORIGINS = ["failed-row", "regression", "probe", "reworded"] as const;
export const SITES = ["pathlynks", "vidysea"] as const;
export const ROLES = ["guest", "signed-in"] as const;
export const LANGS = ["en", "hi", "hinglish"] as const;

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

const closed = (list: readonly string[], what: string) =>
  z.string().refine((v) => list.includes(v), { message: `${what} is not in the closed list` });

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

export type Prediction = { intent: string; record: string; refersTo?: string | null };
export type Contender = (row: StudentTurnRow) => Promise<Prediction> | Prediction;

const PARTNER: Record<StudentTurnRow["site"], string> = { vidysea: "vidysea-dev", pathlynks: "pathlynks-preprod" };

/**
 * Today's rules, in the order graph.ts runs them (the crisis gate first; then, for a guest, the fixed topic decline and the page asks at
 * graph.ts ~4595-4650; for a signed-in student the consent, subject, own-matches, shortlist follow-up and portal-plan steps at ~4803-4835);
 * the last step is `classifyIntent` on the typed text, which is what the graph does on a follow-up too (the carried text only feeds the answer).
 * The record is not a separate decision in the rules: an own-record tool reads its own record, anything else reads none.
 */
function rulesIntent(row: StudentTurnRow): string {
  const text = row.text;
  const partner = PARTNER[row.site];
  if (crisisGuard(text).level !== "none" || stressSignal(text)) return "distress_support";
  if (publicSmallTalkReply(text) !== undefined) return "small_talk";
  if (row.role === "guest") {
    if (isOutOfScopeQuestion(text) || isOffTopicQuestion(text)) return "off_topic";
    if (pageToOpen(text, partner) || toolLocation(text, partner)) return "navigate_steps";
    return classifyIntent(text);
  }
  if (consentStatusAsk(text, partner)) return "navigate_steps";
  if (subjectChoicePage(text, partner)) return "navigate_steps";
  if (isOwnMatchesAsk(text, partner)) return "pathlynks_career_fit";
  const messages = row.history.flatMap((h) => [{ role: "user", text: h.q }, { role: "assistant", text: h.a }]);
  if (row.site === "vidysea" && shortlistFollowUp(text, messages)) return "vidysea_shortlisted_programmes";
  const plan = portalPlan(partner, text);
  if (plan?.kind === "refuse") return "refuse_other_student";
  if (plan?.kind === "preferences") return "profile_view";
  if (plan?.kind === "read" && plan.tool === "pathlynks_career_fit") return plan.tool;
  if (plan?.kind === "open" || toolLocation(text, partner)) return "navigate_steps";
  if (plan?.kind === "read") return plan.tool;
  return classifyIntent(text);
}

/** The rules expose no "what does it refer to" answer, so `refersTo` is left undefined and reported as not measured. */
export const rulesContender: Contender = (row) => {
  const intent = rulesIntent(row);
  return { intent, record: RECORDS.includes(intent) ? intent : "none" };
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
export interface ScoreResult {
  overall: Slice;
  by: Record<Dimension, Record<string, Slice>>;
  wrong: { intent: string[]; record: string[] };
  refersTo: RefersToScore;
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

export async function scoreContender(rows: readonly StudentTurnRow[], contender: Contender): Promise<ScoreResult> {
  const overall = slice();
  const by = Object.fromEntries(DIMENSIONS.map((d) => [d, {} as Record<string, Slice>])) as Record<Dimension, Record<string, Slice>>;
  const wrong = { intent: [] as string[], record: [] as string[] };
  let refN = 0;
  let refOk = 0;
  for (const r of rows) {
    const p = await contender(r);
    const intentOk = p.intent === r.expect.intent;
    const recordOk = p.record === r.expect.record;
    if (!intentOk) wrong.intent.push(r.id);
    if (!recordOk) wrong.record.push(r.id);
    addTo(overall, intentOk, recordOk);
    for (const d of DIMENSIONS) addTo((by[d][dimensionValue(d, r)] ??= slice()), intentOk, recordOk);
    if (p.refersTo !== undefined) {
      refN += 1;
      if (norm(p.refersTo) === norm(r.expect.refersTo)) refOk += 1;
    }
  }
  const refersTo: RefersToScore = refN === 0 ? { measured: false } : { measured: true, n: refN, correct: refOk, acc: refOk / refN };
  return { overall, by, wrong, refersTo };
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** One plain text table: a row per slice with its size and the two accuracies, then the wrong ids and the referent line. */
export function formatTable(result: ScoreResult): string {
  const lines: [string, Slice][] = [["overall", result.overall]];
  for (const d of DIMENSIONS) for (const [k, s] of Object.entries(result.by[d]).sort(([a], [b]) => a.localeCompare(b))) lines.push([`${d}=${k}`, s]);
  const w = Math.max(...lines.map(([k]) => k.length), 5);
  const out = [`${"slice".padEnd(w)}  ${"n".padStart(4)}  ${"intent".padStart(7)}  ${"record".padStart(7)}`];
  for (const [k, s] of lines) out.push(`${k.padEnd(w)}  ${String(s.n).padStart(4)}  ${pct(s.intentAcc).padStart(7)}  ${pct(s.recordAcc).padStart(7)}`);
  out.push(
    result.refersTo.measured
      ? `refersTo: ${result.refersTo.correct}/${result.refersTo.n} (${pct(result.refersTo.acc)})`
      : "refersTo: not measured (this contender gives no referent)",
  );
  out.push(`wrong intent (${result.wrong.intent.length}): ${result.wrong.intent.join(" ") || "-"}`);
  out.push(`wrong record (${result.wrong.record.length}): ${result.wrong.record.join(" ") || "-"}`);
  return out.join("\n");
}
