/**
 * 28 Dec, feature 21: the student side of "ask a human counsellor". A signed-in student sees a draft of exactly what would be shared, edits or removes
 * parts, and confirms once; the request is saved in VC's own database (packages/db handover.ts). Nothing leaves the system: no email, SMS, WhatsApp, no call
 * to either site. The counsellor side is in server.ts (counsellor token, same tenant only).
 *
 * New file, on purpose: chat.ts is the chat turn and is already 2900 lines; these are five separate student paths under /handover, with their own switch.
 *
 *  - Off by default, per site: VC_HANDOVER_TENANTS lists the tenant ids that have it. Everything else answers 404 `not_available`
 *    (the widget then keeps today's links). Checked after the token, so the site is the verified one.
 *  - Identity is the verified token (a student JWT, or a partner server key with the student headers, as in chat.ts). The path student must match it; the body
 *    never carries a student or a site.
 *  - Preview stores nothing. It reads the student's own saved details (confirmed profile facts) and last question. 28 Dec: the details come from an
 *    ALLOW-LIST of keys (goal, country, course, level, intake, budget, city), never a block-list, so a key we did not think of is left out. Everything is
 *    masked with the chat's own redaction (redactPii). What the student types themselves is masked the same way but is theirs to remove (the text says so).
 *  - 28 Dec: crisis words in the confirmed text keep the request (stored, marked urgent, listed first) and the answer carries chat's crisis message and helpline.
 *    A partner's server-key student has no counsellor to read it (404), the sandbox site takes synthetic students only (as chat), a site that is off answers 404 first.
 *  - Texts are in English, Hinglish and Hindi (@vc/schemas HANDOVER_TEXTS); none promises a time to answer.
 */
import { createHash } from "node:crypto";
import {
  StudentFencedError,
  FencedWriterDeadlineError,
  HandoverMoveError,
  HandoverNotFoundError,
  assertStudentNotFenced,
  createHandoverRequest,
  listChatThreads,
  listChatTurns,
  listProfileFacts,
  listStudentHandovers,
  markHandoverHelped,
  moveHandover,
  type HandoverRequest,
  type tenantScopedDb,
} from "@vc/db";
import {
  HANDOVER_LANGS,
  HANDOVER_PART_LIMITS,
  HandoverCreateBodySchema,
  HandoverHelpedBodySchema,
  handoverTexts,
  isSyntheticStudentId,
  redactPii,
  type HandoverLang,
  type HandoverPartKey,
} from "@vc/schemas";
import { STUDENT_CRISIS_MESSAGE, crisisGuard, crisisMessageFor, detectLanguageOffline } from "@vc/engine";
import { AnonymousRateLimiter } from "./anonymous.js";
import { AuthError, bearerToken, type StudentAuthContext, type StudentJwtVerifier } from "./auth.js";
import { isEligibleMemoryFact } from "./chat.js";
import { PartnerRegistryUnavailableError, isPartnerKeyToken, partnerStudentFromHeaders, type PartnerRegistry } from "./partners.js";
import { BodyTooLargeError, respond, type ApiHandler, type ApiRequest, type ApiResponse, type ApiRoute } from "./server.js";

type Db = ReturnType<typeof tenantScopedDb>;

export const HANDOVER_TENANTS_ENV = "VC_HANDOVER_TENANTS";
export const MAX_HANDOVER_BODY_BYTES = 8 * 1024;
export const HANDOVER_LIMIT_PER_MINUTE = 30;

/** The sites that have the feature: a comma list of tenant ids in VC_HANDOVER_TENANTS. Unset or empty = none (off by default). */
export function handoverTenantsFromEnv(env: Record<string, string | undefined>): (tenantId: string) => boolean {
  const listed = new Set((env[HANDOVER_TENANTS_ENV] ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  return (tenantId) => listed.has(tenantId);
}

export const HANDOVER_STUDENT_ROUTES: readonly ApiRoute[] = Object.freeze(
  (
    [
      ["previewHandover", "GET", "/v1/students/{studentId}/handover/preview"],
      ["createHandoverRequest", "POST", "/v1/students/{studentId}/handover/requests"],
      ["listHandoverRequests", "GET", "/v1/students/{studentId}/handover/requests"],
      ["withdrawHandoverRequest", "POST", "/v1/students/{studentId}/handover/requests/{handoverId}/withdraw"],
      ["markHandoverHelped", "POST", "/v1/students/{studentId}/handover/requests/{handoverId}/helped"],
    ] as const
  ).map(([id, method, path]) => ({ id, method, path, roles: "student" }) as unknown as ApiRoute),
);

const SEG = "([A-Za-z0-9][A-Za-z0-9._-]{0,127})";
const MATCHERS = HANDOVER_STUDENT_ROUTES.map((r) => ({
  id: r.id,
  method: r.method,
  names: [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!),
  re: new RegExp(`^${r.path.replace(/\{\w+\}/g, SEG)}$`),
}));
const HANDOVER_PREFIX = /^\/v1\/students\/[^/]+\/handover(\/|$)/;
const pathOf = (req: ApiRequest): string | undefined => {
  try {
    return new URL(req.url, "http://vc-api.invalid").pathname;
  } catch {
    return undefined;
  }
};

/** Sends the handover paths to `handover` (when built) and everything else to the main handler untouched. */
export function withHandoverRoutes(main: ApiHandler, handover: ApiHandler | undefined): ApiHandler {
  if (!handover) return main;
  return (req) => {
    const p = pathOf(req);
    return p !== undefined && HANDOVER_PREFIX.test(p) ? handover(req) : main(req);
  };
}

export interface HandoverApiDeps {
  verifier: StudentJwtVerifier;
  partners?: Pick<PartnerRegistry, "authenticate">;
  /** 28 Dec: true when the tenant id is a partner's (no counsellor reads a partner's students here). Throws are treated as true (fail closed). */
  isPartnerTenant?: (tenantId: string) => Promise<boolean>;
  /** 28 Dec: the sandbox site takes synthetic students only (same rule as chat.ts). */
  sandboxTenantId?: string;
  dbForTenant(tenantId: string): Db;
  /** From handoverTenantsFromEnv. Called with the verified tenant only. */
  enabledForTenant(tenantId: string): boolean;
  now?: () => Date;
  nowMs?: () => number;
  limitPerMinute?: number;
}

/** 28 Dec: a short opaque tag of the signed-in student. Preview and list answers carry it; a create must send it back, so words read for one student are never stored for another (409 owner_changed). */
export function handoverOwnerTag(tenantId: string, studentId: string): string {
  return createHash("sha256").update(`vc-handover-owner:v1\0${tenantId}\0${studentId}`).digest("hex").slice(0, 16);
}

const fail = (status: number, error: string, extra: Record<string, unknown> = {}, headers?: Record<string, string>): ApiResponse => respond(status, { error, ...extra }, headers);
const langOf = (q: URLSearchParams, fallback?: HandoverLang): HandoverLang => {
  const v = q.get("lang");
  return (HANDOVER_LANGS as readonly string[]).includes(v ?? "") ? (v as HandoverLang) : (fallback ?? "en");
};

/** What the student's screen shows for one request. The counsellor's id and the one-time key are never in it. */
export function studentView(r: HandoverRequest, lang: HandoverLang) {
  const t = handoverTexts(lang);
  return {
    requestId: r.requestId,
    status: r.status,
    statusText: t.status[r.status],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    parts: r.parts,
    ...(r.urgent ? { urgent: true as const } : {}),
    ...(r.reply ? { reply: { text: r.reply.text, at: r.reply.at } } : {}),
    ...(r.helped === undefined ? {} : { helped: r.helped }),
    canWithdraw: r.status === "sent" || r.status === "seen",
    canMarkHelped: r.reply !== undefined && r.helped === undefined,
  };
}

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

/**
 * 28 Dec: the ONLY saved details that may enter the draft, by their normal key (lower case, letters and digits joined with "_"). Marks, percentage, grade,
 * cgpa, health, caste, religion, income and anything about a parent are not here, so they can never get in, and a new kind of key stays out until it is added.
 */
const SAFE_KEYS: Record<string, HandoverPartKey | "point"> = {
  career_goal: "goal", goal: "goal", aspiration: "goal", dream_career: "goal", intended_career: "goal", target_career: "goal", career_aspiration: "goal",
  target_country: "countries", preferred_country: "countries", country: "countries", study_country: "countries", destination_country: "countries", country_preference: "countries",
  course_interest: "course", course: "course", intended_course: "course", intended_major: "course", field_of_study: "course", programme_interest: "course", preferred_course: "course",
  study_level: "point", level_of_study: "point", degree_level: "point", intake: "point", preferred_intake: "point", intake_year: "point", budget: "point", budget_band: "point",
  city_preference: "point", preferred_city: "point",
};
const POINT_LABELS: Record<string, string> = { study_level: "level", level_of_study: "level", degree_level: "level", preferred_intake: "intake", intake_year: "intake", budget_band: "budget", city_preference: "city", preferred_city: "city" };
const normKey = (key: string): string => key.trim().replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Zero-width and other invisible format characters hide digits and words from the masking ("98765\u200b43210"), so they are removed first. */
const stripInvisible = (s: string): string => s.replace(/\p{Cf}/gu, "");

/**
 * Masks phone numbers, emails and stated names with the chat's own rule, then cuts to the part's limit at a word edge.
 * 28 Dec: invisible characters are stripped first. Spelled-out emails ("a at gmail dot com") are NOT recognised by redactPii (it has no option for them), so
 * they are not masked here either; the draft text tells the student to remove anything of that kind they typed.
 */
export function maskedPart(key: HandoverPartKey, raw: string): { value: string; masked: boolean } {
  const plain = stripInvisible(raw).replace(/\s+/g, " ").trim();
  // 28 Dec: the masking looks at the NFKC form (fullwidth digits "９８７６５..." are digits too); the student's visible text is kept as typed when nothing was masked.
  const out = redactPii(plain.normalize("NFKC"));
  if (out.counts.email + out.counts.phone + out.counts.name === 0) out.text = plain;
  const max = HANDOVER_PART_LIMITS[key];
  let value = out.text;
  if (value.length > max) {
    value = value.slice(0, max);
    const edge = value.lastIndexOf(" ");
    if (edge > max * 0.6) value = value.slice(0, edge);
  }
  return { value: value.trim(), masked: out.counts.email + out.counts.phone + out.counts.name > 0 };
}

/** The draft for this student from what VC already holds. Reads only; nothing is stored. A reading that fails leaves that part out, never the whole draft. */
export async function buildHandoverPreview(db: Db, studentId: string): Promise<Array<{ key: HandoverPartKey; value: string; maxLength: number }>> {
  await assertStudentNotFenced(db, studentId);
  const parts: Array<{ key: HandoverPartKey; value: string; maxLength: number }> = [];
  const add = (key: HandoverPartKey, raw: string | undefined) => {
    if (!raw || parts.some((p) => p.key === key)) return;
    const { value } = maskedPart(key, raw);
    if (value) parts.push({ key, value, maxLength: HANDOVER_PART_LIMITS[key] });
  };
  try {
    const thread = (await listChatThreads(db, { studentId, limit: 1 })).items[0];
    if (thread?.textStored) {
      const turns = await listChatTurns(db, { studentId, threadId: thread.threadId });
      const last = [...turns].reverse().find((r) => r.role === "user" && r.status === "done" && r.publication !== "invalidated" && r.publication !== "pending");
      add("question", last?.text);
    }
  } catch (err) {
    if (err instanceof StudentFencedError) throw err;
  }
  let facts: Awaited<ReturnType<typeof listProfileFacts>> = [];
  try {
    facts = (await listProfileFacts(db, { studentId, status: "confirmed", limit: 21 })).filter((f) => isEligibleMemoryFact(f.key) && SAFE_KEYS[normKey(f.key)] !== undefined);
  } catch (err) {
    if (err instanceof StudentFencedError) throw err;
  }
  const joined = (part: HandoverPartKey) => facts.filter((f) => SAFE_KEYS[normKey(f.key)] === part).map((f) => f.value).join(", ");
  add("goal", joined("goal"));
  add("countries", joined("countries"));
  add("course", joined("course"));
  // Only three "point" slots exist, so the most useful come first: level, intake, budget, then city.
  const POINT_ORDER = ["level", "intake", "budget", "city"];
  const rank = (k: string): number => { const i = POINT_ORDER.indexOf(POINT_LABELS[k] ?? k); return i < 0 ? POINT_ORDER.length : i; };
  facts.filter((f) => SAFE_KEYS[normKey(f.key)] === "point").sort((x, y) => rank(normKey(x.key)) - rank(normKey(y.key))).slice(0, 3).forEach((f, i) => {
    const k = normKey(f.key);
    add(`point_${i + 1}` as HandoverPartKey, `${POINT_LABELS[k] ?? k.replace(/_/g, " ")}: ${f.value}`);
  });
  return parts;
}

/** Hinglish crisis words the offline language check reads as English ("khudkushi karunga"), so the reply is still in the student's language. */
const HINGLISH_CRISIS_WORDS = /\b(?:khud\s*kush|khatam\s+kar|mar\s+ja|marna\s+chah|jeena\s+nahi|jina\s+nahi|zindagi\s+(?:khatam|nahi))/i;

/**
 * 28 Dec: crisis words in the confirmed text, by the check chat uses. Urgent is set the moment the guard says crisis; only the message lookup is guarded
 * (a failure there gives the fixed English line with the helpline). A guard that itself throws returns "not urgent" and never loses the request.
 * Language: the offline detection when it says hi or hi-Latn, else Hinglish crisis words, else the request's language when it is hi or hi-Latn, else English.
 */
export function crisisInParts(
  parts: ReadonlyArray<{ value: string }>,
  lang?: HandoverLang,
  fns: { messageFor?: typeof crisisMessageFor; detect?: typeof detectLanguageOffline } = {},
): { urgent: boolean; message?: string } {
  let text: string;
  try {
    text = stripInvisible(parts.map((p) => p.value).join("\n")).normalize("NFKC");
    if (crisisGuard(text).level !== "crisis") return { urgent: false };
  } catch {
    return { urgent: false };
  }
  try {
    const detected = (fns.detect ?? detectLanguageOffline)(text).lang;
    const use = detected === "hi" || detected === "hi-Latn" ? detected : HINGLISH_CRISIS_WORDS.test(text) ? "hi-Latn" : lang === "hi" || lang === "hi-Latn" ? lang : "en";
    return { urgent: true, message: (fns.messageFor ?? crisisMessageFor)(use, "student") };
  } catch {
    return { urgent: true, message: STUDENT_CRISIS_MESSAGE };
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

function mapError(err: unknown): ApiResponse | null {
  if (err instanceof StudentFencedError) return fail(409, "student_fenced");
  if (err instanceof FencedWriterDeadlineError) return fail(503, "writer_deadline");
  if (err instanceof HandoverNotFoundError) return fail(404, "not_found");
  if (err instanceof HandoverMoveError) return fail(409, "not_allowed_now", { status: err.current });
  return null;
}

export function createHandoverApi(deps: HandoverApiDeps): ApiHandler {
  const nowMs = deps.nowMs ?? Date.now;
  const limiter = new AnonymousRateLimiter({ limit: deps.limitPerMinute ?? HANDOVER_LIMIT_PER_MINUTE, windowMs: 60_000, maxKeys: 100_000, nowMs });

  async function authenticate(req: ApiRequest): Promise<StudentAuthContext | ApiResponse> {
    const header = req.headers.authorization;
    const token = bearerToken(typeof header === "string" ? header : undefined);
    const unauthorized = () => respond(401, { error: "unauthorized" }, { "www-authenticate": 'Bearer realm="vc-api"' });
    if (token === undefined) return unauthorized();
    if (isPartnerKeyToken(token)) {
      let partner: Awaited<ReturnType<PartnerRegistry["authenticate"]>>;
      try {
        partner = deps.partners ? await deps.partners.authenticate(token, "srv") : undefined;
      } catch (err) {
        if (err instanceof PartnerRegistryUnavailableError) return fail(503, "partner_registry_unavailable");
        throw err;
      }
      if (!partner) return unauthorized();
      const student = partnerStudentFromHeaders(req.headers);
      if (!student.ok) return fail(400, "invalid_request");
      return { tenantId: partner.partnerId, studentId: student.studentId, role: "student", minor: student.minor, guardianConsent: student.guardianConsent };
    }
    try {
      return await deps.verifier.verify(token);
    } catch (err) {
      if (!(err instanceof AuthError)) throw err;
      return err.reason === "role" ? fail(403, "forbidden") : unauthorized();
    }
  }

  async function readJson(req: ApiRequest): Promise<{ ok: true; value: unknown } | { ok: false; res: ApiResponse }> {
    let raw: string;
    try {
      raw = await req.readBody(MAX_HANDOVER_BODY_BYTES);
    } catch (err) {
      if (err instanceof BodyTooLargeError) return { ok: false, res: fail(413, "body_too_large") };
      throw err;
    }
    if (Buffer.byteLength(raw) > MAX_HANDOVER_BODY_BYTES) return { ok: false, res: fail(413, "body_too_large") };
    try {
      return { ok: true, value: raw.trim() === "" ? {} : JSON.parse(raw) };
    } catch {
      return { ok: false, res: fail(400, "invalid_request") };
    }
  }

  async function handle(req: ApiRequest): Promise<ApiResponse> {
    const url = (() => {
      try {
        return new URL(req.url, "http://vc-api.invalid");
      } catch {
        return undefined;
      }
    })();
    if (!url) return fail(400, "invalid_request");
    const method = req.method.toUpperCase();
    let matched: { id: string; params: Record<string, string> } | undefined;
    let pathSeen = false;
    for (const m of MATCHERS) {
      const hit = m.re.exec(url.pathname);
      if (!hit) continue;
      pathSeen = true;
      if (m.method !== method) continue;
      matched = { id: m.id, params: Object.fromEntries(m.names.map((n, i) => [n, hit[i + 1]!])) };
      break;
    }
    if (!matched) return pathSeen ? fail(405, "method_not_allowed") : fail(404, "not_found");

    const who = await authenticate(req);
    if ("status" in who) return who;
    const tokenHeader = req.headers.authorization;
    const viaPartnerKey = isPartnerKeyToken(bearerToken(typeof tokenHeader === "string" ? tokenHeader : undefined) ?? "");
    // The token's student is the only student this token acts for; any other path looks like a missing resource.
    if (matched.params.studentId !== who.studentId) return fail(404, "not_found");
    const lang = langOf(url.searchParams);
    // 28 Dec: the site switch is checked before the body is read. A partner's own student has no counsellor to read the request, so it is "not available" too.
    const notAvailable = () => fail(404, "not_available", { message: handoverTexts(lang).notAvailable });
    if (!deps.enabledForTenant(who.tenantId)) return notAvailable();
    if (viaPartnerKey) return notAvailable();
    try {
      if (deps.isPartnerTenant && (await deps.isPartnerTenant(who.tenantId))) return notAvailable();
    } catch {
      return notAvailable();
    }
    if (deps.sandboxTenantId !== undefined && who.tenantId === deps.sandboxTenantId && !isSyntheticStudentId(who.studentId)) return fail(403, "sandbox_synthetic_only");
    const verdict = limiter.check(`${who.tenantId}\u0000${who.studentId}`);
    if (!verdict.allowed) return fail(429, "rate_limited", {}, { "retry-after": String(verdict.retryAfterSec) });

    const db = deps.dbForTenant(who.tenantId);
    const now = deps.now ?? (() => new Date());
    switch (matched.id) {
      case "previewHandover": {
        const parts = await buildHandoverPreview(db, who.studentId);
        const open = (await listStudentHandovers(db, { studentId: who.studentId, limit: 5 })).find((r) => r.status === "sent" || r.status === "seen");
        return respond(200, { enabled: true, owner: handoverOwnerTag(who.tenantId, who.studentId), lang, parts, texts: handoverTexts(lang), ...(open ? { openRequest: studentView(open, lang) } : {}) });
      }
      case "listHandoverRequests": {
        const list = await listStudentHandovers(db, { studentId: who.studentId });
        return respond(200, { owner: handoverOwnerTag(who.tenantId, who.studentId), requests: list.map((r) => studentView(r, langOf(url.searchParams, r.lang))), texts: handoverTexts(lang) });
      }
      case "createHandoverRequest": {
        const body = await readJson(req);
        if (!body.ok) return body.res;
        const asked = HandoverCreateBodySchema.safeParse(body.value);
        if (!asked.success) return fail(400, "invalid_request");
        // 28 Dec: before the words are masked, counted or checked for crisis, they must belong to this token's student (the host session may have changed under the page).
        if (asked.data.owner !== handoverOwnerTag(who.tenantId, who.studentId)) return fail(409, "owner_changed");
        // The student's own words get the same masking as a chat turn before they are stored.
        const maskedKeys: string[] = [];
        const parts = asked.data.parts.map((p) => {
          const m = maskedPart(p.key, p.value);
          if (m.masked) maskedKeys.push(p.key);
          return { key: p.key, value: m.value || "-" };
        });
        const createLang = asked.data.lang ?? lang;
        await assertStudentNotFenced(db, who.studentId);
        const crisis = crisisInParts(asked.data.parts, createLang); // the words as typed, before masking
        const out = await createHandoverRequest(db, { studentId: who.studentId, requestKey: asked.data.requestKey, lang: createLang, parts, urgent: crisis.urgent }, { now });
        return respond(out.outcome === "created" ? 201 : 200, {
          outcome: out.outcome,
          request: studentView(out.request, createLang),
          ...(crisis.urgent && crisis.message ? { crisisMessage: crisis.message } : {}),
          ...(out.outcome === "created" && maskedKeys.length ? { maskedKeys } : {}),
          ...(out.outcome === "already_open" ? { message: handoverTexts(createLang).tooManyOpen } : {}),
        });
      }
      case "withdrawHandoverRequest": {
        const r = await moveHandover(db, { requestId: matched.params.handoverId!, to: "withdrawn", role: "student", studentId: who.studentId }, { now });
        return respond(200, { request: studentView(r, lang) });
      }
      case "markHandoverHelped": {
        const body = await readJson(req);
        if (!body.ok) return body.res;
        const asked = HandoverHelpedBodySchema.safeParse(body.value);
        if (!asked.success) return fail(400, "invalid_request");
        const r = await markHandoverHelped(db, { requestId: matched.params.handoverId!, studentId: who.studentId, helped: asked.data.helped }, { now });
        return respond(200, { request: studentView(r, lang), thanks: handoverTexts(lang).helpedThanks });
      }
    }
    return fail(404, "not_found");
  }

  return async (req) => {
    try {
      return await handle(req);
    } catch (err) {
      const mapped = mapError(err);
      if (mapped) return mapped;
      if ((err as { code?: unknown } | null)?.code === 11000) return fail(409, "conflict");
      return fail(500, "internal");
    }
  };
}
