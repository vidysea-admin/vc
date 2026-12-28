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
 *  - Preview stores nothing. It reads the student's own saved details (confirmed profile facts) and last question, drops anything that is a phone, email,
 *    parent detail or assessment result, and masks the rest with the chat's own redaction (redactPii).
 *  - Texts are in English, Hinglish and Hindi (@vc/schemas HANDOVER_TEXTS); none promises a time to answer.
 */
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
  redactPii,
  type HandoverLang,
  type HandoverPartKey,
} from "@vc/schemas";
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
  dbForTenant(tenantId: string): Db;
  /** From handoverTenantsFromEnv. Called with the verified tenant only. */
  enabledForTenant(tenantId: string): boolean;
  now?: () => Date;
  nowMs?: () => number;
  limitPerMinute?: number;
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
    ...(r.reply ? { reply: { text: r.reply.text, at: r.reply.at } } : {}),
    ...(r.helped === undefined ? {} : { helped: r.helped }),
    canWithdraw: r.status === "sent" || r.status === "seen",
    canMarkHelped: r.reply !== undefined && r.helped === undefined,
  };
}

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

const ASSESSMENT_OR_CONTACT = /parent|guardian|father|mother|family|income|score|assess|result|percentile|match|rank|phone|mobile|email|address|name|password/i;
const GOAL_KEY = /goal|aspiration|dream|career/i;
const COUNTRY_KEY = /countr|destination/i;
const COURSE_KEY = /course|programme|program|degree|stream|field|subject|major/i;

/** Masks phone numbers, emails and stated names with the chat's own rule, then cuts to the part's limit at a word edge. */
export function maskedPart(key: HandoverPartKey, raw: string): { value: string; masked: boolean } {
  const out = redactPii(raw.replace(/\s+/g, " ").trim());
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
    facts = (await listProfileFacts(db, { studentId, status: "confirmed", limit: 21 })).filter((f) => isEligibleMemoryFact(f.key) && !/parent|guardian|father|mother/i.test(f.key));
  } catch (err) {
    if (err instanceof StudentFencedError) throw err;
  }
  const joined = (re: RegExp) => facts.filter((f) => re.test(f.key) && !ASSESSMENT_OR_CONTACT.test(f.key.replace(re, ""))).map((f) => f.value).join(", ");
  add("goal", joined(GOAL_KEY));
  add("countries", joined(COUNTRY_KEY));
  add("course", joined(COURSE_KEY));
  const used = (k: string) => GOAL_KEY.test(k) || COUNTRY_KEY.test(k) || COURSE_KEY.test(k);
  const others = facts.filter((f) => !used(f.key) && !ASSESSMENT_OR_CONTACT.test(f.key)).slice(0, 3);
  others.forEach((f, i) => add(`point_${i + 1}` as HandoverPartKey, `${f.key.replace(/[_-]+/g, " ")}: ${f.value}`));
  return parts;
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
    // The token's student is the only student this token acts for; any other path looks like a missing resource.
    if (matched.params.studentId !== who.studentId) return fail(404, "not_found");
    const lang = langOf(url.searchParams);
    if (!deps.enabledForTenant(who.tenantId)) return fail(404, "not_available", { message: handoverTexts(lang).notAvailable });
    const verdict = limiter.check(`${who.tenantId}\u0000${who.studentId}`);
    if (!verdict.allowed) return fail(429, "rate_limited", {}, { "retry-after": String(verdict.retryAfterSec) });

    const db = deps.dbForTenant(who.tenantId);
    const now = deps.now ?? (() => new Date());
    switch (matched.id) {
      case "previewHandover": {
        const parts = await buildHandoverPreview(db, who.studentId);
        const open = (await listStudentHandovers(db, { studentId: who.studentId, limit: 5 })).find((r) => r.status === "sent" || r.status === "seen");
        return respond(200, { enabled: true, lang, parts, texts: handoverTexts(lang), ...(open ? { openRequest: studentView(open, lang) } : {}) });
      }
      case "listHandoverRequests": {
        const list = await listStudentHandovers(db, { studentId: who.studentId });
        return respond(200, { requests: list.map((r) => studentView(r, langOf(url.searchParams, r.lang))), texts: handoverTexts(lang) });
      }
      case "createHandoverRequest": {
        const body = await readJson(req);
        if (!body.ok) return body.res;
        const asked = HandoverCreateBodySchema.safeParse(body.value);
        if (!asked.success) return fail(400, "invalid_request");
        // The student's own words get the same masking as a chat turn before they are stored.
        const maskedKeys: string[] = [];
        const parts = asked.data.parts.map((p) => {
          const m = maskedPart(p.key, p.value);
          if (m.masked) maskedKeys.push(p.key);
          return { key: p.key, value: m.value || "-" };
        });
        const createLang = asked.data.lang ?? lang;
        await assertStudentNotFenced(db, who.studentId);
        const out = await createHandoverRequest(db, { studentId: who.studentId, requestKey: asked.data.requestKey, lang: createLang, parts }, { now });
        return respond(out.outcome === "created" ? 201 : 200, {
          outcome: out.outcome,
          request: studentView(out.request, createLang),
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
