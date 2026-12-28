/**
 * 28 Dec, golive: the real-site switch, prepared and LEFT OFF. The two real sites (PathLynks, Vidysea) each have one rollout setting with
 * four steps: off, guest, team, students. Unset, empty or any other value is off (fail closed). Each step can be undone by lowering the one setting.
 *   guest    = the public chat only (a page key), nothing signed in
 *   team     = guest, plus signed-in students on the hashed allow-list or carrying the team group in their signed token
 *   students = the whole site, including a server key
 * The test sites and every other partner are not governed here and behave exactly as before. This module only decides; it holds no secret,
 * touches no database and reads no file.
 */
import { createHash } from "node:crypto";
import { decodeJwt } from "jose";
import { bearerToken, type StudentAuthContext, type StudentJwtVerifier } from "./auth.js";
import { evaluateGoLive } from "./go-live-gate.js";
import { PARTNER_KEY_HEADER, isStudentChatPath, normalizeOrigin, singleHeader, type PartnerRegistry } from "./partners.js";
import { respond, type ApiHandler, type ApiResponse } from "./server.js";

export const ROLLOUT_STEPS = ["off", "guest", "team", "students"] as const;
export type RolloutStep = (typeof ROLLOUT_STEPS)[number];

export interface RealSite {
  tenantId: string;
  /** The rollout setting. */
  rolloutEnv: string;
  /** Comma list of allowed browser origins (https://host). Empty or unset = the partner record's own list decides. */
  originsEnv: string;
  /** Comma list of sha256 hex (see `teamHash`) for the team step. */
  teamEnv: string;
  /** Where VC reads a student's profile from. Not built for real ids yet: the preflight says so. */
  profileUrlEnv: string;
}

export const REAL_SITES: readonly RealSite[] = [
  { tenantId: "pathlynks", rolloutEnv: "VC_ROLLOUT_PATHLYNKS", originsEnv: "VC_PATHLYNKS_ORIGINS", teamEnv: "VC_ROLLOUT_PATHLYNKS_TEAM", profileUrlEnv: "VC_PATHLYNKS_PROFILE_URL" },
  { tenantId: "vidysea", rolloutEnv: "VC_ROLLOUT_VIDYSEA", originsEnv: "VC_VIDYSEA_ORIGINS", teamEnv: "VC_ROLLOUT_VIDYSEA_TEAM", profileUrlEnv: "VC_VIDYSEA_PROFILE_URL" },
];

type Env = Record<string, string | undefined>;
/** Case and width folded (a token saying "PathLynks" is still the real site). */
const siteOf = (tenantId: string): RealSite | undefined => { const t = tenantId.normalize("NFKC").toLowerCase(); return REAL_SITES.find((s) => s.tenantId === t); };

/** The step of a real site; off for anything not exactly one of the four words. A tenant that is not a real site has no step (undefined by use of `siteOf`). */
export function rolloutOf(env: Env, tenantId: string): RolloutStep {
  const site = siteOf(tenantId);
  const raw = site ? env[site.rolloutEnv] : undefined;
  return (ROLLOUT_STEPS as readonly string[]).includes(raw ?? "") ? (raw as RolloutStep) : "off";
}

/** What goes in the team list: a one-way hash, so the setting never holds a student id. */
export function teamHash(tenantId: string, studentId: string): string {
  return createHash("sha256").update(`${tenantId}:${studentId}`).digest("hex");
}

export type RolloutDecision = { allowed: true } | { allowed: false; reason: string };
export interface RolloutAsk {
  tenantId: string;
  /** guest = public chat with a page key; student = a verified student or a server key; server = a server key (the whole site). */
  surface: "guest" | "student" | "server";
  context?: StudentAuthContext;
}

export function decideRollout(env: Env, ask: RolloutAsk): RolloutDecision {
  const site = siteOf(ask.tenantId);
  if (!site) return { allowed: true };
  const step = rolloutOf(env, ask.tenantId);
  const no = (reason: string): RolloutDecision => ({ allowed: false, reason });
  if (step === "off") return no("site is off");
  if (ask.surface === "guest") return { allowed: true };
  if (step === "guest") return no("only guest chat is on");
  if (ask.surface === "server") return step === "students" ? { allowed: true } : no("a server key needs the students step");
  if (step === "students") return { allowed: true };
  const ctx = ask.context;
  if (!ctx || siteOf(ctx.tenantId) !== site) return no("no verified student of this site");
  if ((ctx as { team?: boolean }).team === true) return { allowed: true };
  const listed = (env[site.teamEnv] ?? "").split(",").map((h) => h.trim().toLowerCase()).filter((h) => /^[0-9a-f]{64}$/.test(h));
  return listed.includes(teamHash(site.tenantId, ctx.studentId)) ? { allowed: true } : no("not on the team");
}

const originsOf = (env: Env, site: RealSite): string[] => (env[site.originsEnv] ?? "").split(",").map((o) => o.trim()).filter((o) => o !== "");

/** The site's configured origins in normal form. An entry that cannot be normalised is dropped here (the preflight reports it). */
const normalOrigins = (env: Env, site: RealSite): string[] => {
  const out: string[] = [];
  for (const o of originsOf(env, site)) { try { out.push(normalizeOrigin(o)); } catch { /* reported by the preflight */ } }
  return out;
};

const refuse = (): ApiResponse => respond(403, { error: "site_not_live", message: "VC is not switched on for this site yet." }, { "cache-control": "no-store" });
const unauthorized = (): ApiResponse => respond(401, { error: "unauthorized" }, { "www-authenticate": 'Bearer realm="vc-api"' });

export interface RolloutGateDeps {
  env: Env;
  registry?: PartnerRegistry;
  /** The same student verifier the chat routes use (partner keys first, then the guarded global one). */
  studentTokens?: StudentJwtVerifier;
  /** One text-free line per refusal. Default: a JSON line on stderr. */
  log?: (line: Record<string, unknown>) => void;
}

/** The partner id a key names in its own text (`vck_<scope>_<partnerId>_<secret>`); used only when the registry cannot be read. */
const KEY_SHAPE = /^vck_(pub|srv)_(.+)_[A-Za-z0-9_-]{43}$/;

/**
 * Wraps the public and student chat routes. EVERY credential in the request is looked at (bearer token or key, and x-vc-key); if any one names a real
 * site, that site's step must allow it, else the request is refused. On a student route the handlers use only the bearer, and x-vc-key counts as a guest
 * credential only; on a public route x-vc-key and a bearer key are the guest credentials. A request that names no real site (test sites, other partners, other
 * paths, preflights) goes straight to `inner`, also when the key registry cannot be read. A real-site credential that cannot be checked is a refusal, never a pass.
 */
export function withRolloutGate(inner: ApiHandler, deps: RolloutGateDeps): ApiHandler {
  return async (req) => {
    let pathname: string;
    try { pathname = new URL(req.url, "http://vc-api.invalid").pathname; } catch { return inner(req); }
    if (req.method.toUpperCase() === "OPTIONS") return inner(req);
    // the student chat routes (chat, drafts, profile, handover, thread voice) and the public routes; counsellor routes under /v1/students/ (scribe ...) use counsellor tokens and are not ours
    const studentRoute = isStudentChatPath(pathname);
    if (!studentRoute && !pathname.startsWith("/v1/public/")) return inner(req);

    // One Origin header, in normal form, on the site's list. No Origin (not a browser) passes; a repeated one never does.
    const origin = singleHeader(req.headers, "origin");
    const originOk = (tenantId: string): boolean => {
      const site = siteOf(tenantId);
      if (origin === null) return false;
      if (origin === undefined) return true;
      // a set list with any entry that does not normalise is never "no list": every browser request is refused until it is fixed
      if (site && originsOf(deps.env, site).some((o) => { try { normalizeOrigin(o); return false; } catch { return true; } })) return false;
      const list = site ? normalOrigins(deps.env, site) : [];
      if (list.length === 0) return true;
      try { return list.includes(normalizeOrigin(origin)); } catch { return false; }
    };
    const deny = (tenantId: string, res: ApiResponse = refuse()): ApiResponse => {
      const site = siteOf(tenantId);
      const line = { event: "rollout_refused", site: site?.tenantId ?? "unknown", step: rolloutOf(deps.env, site?.tenantId ?? ""), route: studentRoute ? "student" : "public" };
      try { (deps.log ?? ((l) => console.error(JSON.stringify(l))))(line); } catch { /* a log never changes the answer */ }
      return res;
    };
    const allow = (tenantId: string, ask: Omit<RolloutAsk, "tenantId">): boolean =>
      !siteOf(tenantId) || (decideRollout(deps.env, { tenantId, ...ask }).allowed && originOk(tenantId));

    /** Which tenant a key belongs to: the registry's answer, else (registry unreadable) the id the key itself names. */
    const keyTenant = async (key: string): Promise<string | undefined> => {
      const scope = key.startsWith("vck_srv_") ? "srv" : "pub";
      try { return (await deps.registry?.authenticate(key, scope))?.partnerId; } catch { return KEY_SHAPE.exec(key)?.[2]; }
    };

    const headerKey = singleHeader(req.headers, PARTNER_KEY_HEADER);
    const authorization = singleHeader(req.headers, "authorization");
    const bearer = typeof authorization === "string" ? bearerToken(authorization) : undefined;
    const bearerKey = bearer?.startsWith("vck_") ? bearer : undefined;
    const bearerJwt = bearer !== undefined && bearerKey === undefined ? bearer : undefined;
    const xKey = typeof headerKey === "string" && headerKey.trim() !== "" ? headerKey.trim() : undefined;

    // x-vc-key: a guest credential (a server key there needs the full step)
    if (xKey !== undefined) {
      const t = await keyTenant(xKey);
      if (t !== undefined && siteOf(t)) {
        if (!allow(t, { surface: xKey.startsWith("vck_srv_") ? "server" : "guest" })) return deny(t);
        // the student handlers ignore x-vc-key, so a real-site key alone on a student route is no credential there
        if (studentRoute && bearer === undefined) return deny(t);
      }
    }
    // a key as the bearer: a server key is the whole site; a page key is never a student
    if (bearerKey !== undefined) {
      const t = await keyTenant(bearerKey);
      if (t !== undefined && siteOf(t)) {
        const srv = bearerKey.startsWith("vck_srv_");
        if (studentRoute && !srv) return deny(t);
        if (!allow(t, { surface: srv ? "server" : "guest" })) return deny(t);
      }
    }
    // a student token
    if (bearerJwt !== undefined) {
      let context: StudentAuthContext | undefined;
      const claimedOf = (): string | undefined => { try { const c = decodeJwt(bearerJwt).tenant; return typeof c === "string" ? c : undefined; } catch { return undefined; } };
      try {
        if (studentRoute && deps.studentTokens) context = await deps.studentTokens.verify(bearerJwt);
      } catch {
        // a stale or bad token that names a real site stops here; any other goes on to the usual check
        const claimed = claimedOf();
        if (claimed !== undefined && siteOf(claimed)) return deny(claimed, unauthorized());
      }
      if (context !== undefined) {
        if (!allow(context.tenantId, { surface: "student", context })) return deny(context.tenantId);
      } else if (studentRoute && !deps.studentTokens) {
        // nothing here can check the token, so one that names a real site is not passed on
        const claimed = claimedOf();
        if (claimed !== undefined && siteOf(claimed)) return deny(claimed);
      } else if (!studentRoute) {
        const claimed = claimedOf();
        if (claimed !== undefined && siteOf(claimed) && !allow(claimed, { surface: "guest" })) return deny(claimed);
      }
    }
    return inner(req);
  };
}

// ---------------------------------------------------------------------------
// The preflight: read-only, no database, no network. It reads the settings it is given and the gate records through the gate module.
// It prints setting NAMES and yes/no, never a value.
// ---------------------------------------------------------------------------

export interface PreflightStep { step: Exclude<RolloutStep, "off">; ready: boolean; reasons: string[] }
export interface SitePreflight { tenantId: string; current: RolloutStep; steps: PreflightStep[]; /** Notes about the setting itself (names only, never a value). */ warnings: string[] }

export function rolloutPreflight(env: Env, gatesDir: string, now: Date = new Date()): SitePreflight[] {
  const on = (name: string): boolean => env[name] === "true";
  const set = (name: string): boolean => (env[name] ?? "").trim() !== "";
  const gate = (target: "anonymous" | "student-routes"): string[] => {
    const r = evaluateGoLive(gatesDir, target, now, env.VC_GATE_APPROVER);
    return r.allowed ? [] : [`go-live gate "${target}" refuses: ${r.failures.join("; ")}`];
  };
  const common = (site: RealSite): string[] => {
    const out: string[] = [];
    if (!set("VC_PARTNER_KEY_PEPPER")) out.push("VC_PARTNER_KEY_PEPPER is not set (partner keys are off)");
    const origins = originsOf(env, site);
    if (origins.length === 0) out.push(`${site.originsEnv} is not set (list the site's https origins)`);
    // the gate compares in normal form, so an entry that is not already in it (upper case, trailing slash, http, a path) is reported
    for (const o of origins) { try { if (normalizeOrigin(o) !== o || !o.startsWith("https://")) throw new Error("form"); } catch { out.push(`${site.originsEnv} has an entry that is not a plain lower-case https origin (https://host[:port], no path)`); break; } }
    const reserved = (env.VC_RESERVED_TENANT_IDS ?? "").split(/[\s,]+/).filter(Boolean);
    if (reserved.includes(site.tenantId) && !(env.VC_PARTNER_OWN_TENANTS ?? "").split(/[\s,]+/).includes(`${site.tenantId}:${site.tenantId}`)) out.push(`VC_RESERVED_TENANT_IDS lists ${site.tenantId} but VC_PARTNER_OWN_TENANTS does not bind it`);
    return out;
  };
  return REAL_SITES.map((site) => {
    const guest = [...common(site)];
    if (!on("VC_ANONYMOUS_ENABLED")) guest.push("VC_ANONYMOUS_ENABLED is not true");
    guest.push(...gate("anonymous"));
    // team students are read by the same profile reader as everyone, so team carries the profile reasons too
    const profile: string[] = [];
    if (!set(site.profileUrlEnv)) profile.push(`${site.profileUrlEnv} is not set (the site's student profile address)`);
    profile.push("no signed profile reader for this site's real student ids is built yet (only the test sites' ids are read); the owner must supply the id format first");
    const team = [...common(site)];
    if (!on("VC_CHAT_ENABLED")) team.push("VC_CHAT_ENABLED is not true");
    team.push(...gate("student-routes"));
    const raw = (env[site.teamEnv] ?? "").split(",").map((h) => h.trim()).filter(Boolean);
    if (raw.length === 0) team.push(`the team list ${site.teamEnv} is empty (or give team students the group in their signed token and set one hash)`);
    else if (raw.some((h) => !/^[0-9a-fA-F]{64}$/.test(h))) team.push(`the team list ${site.teamEnv} has an entry that is not a 64-character hash`);
    const students = [...team.filter((r) => !/team list/.test(r)), ...profile];
    team.push(...profile);
    const steps: PreflightStep[] = [guest, team, students].map((reasons, i) => ({ step: (["guest", "team", "students"] as const)[i]!, ready: reasons.length === 0, reasons }));
    const warnings: string[] = [];
    const rawStep = env[site.rolloutEnv];
    if (rawStep !== undefined && !(ROLLOUT_STEPS as readonly string[]).includes(rawStep)) warnings.push(`${site.rolloutEnv} is set to a value that is not one of ${ROLLOUT_STEPS.join(", ")}; it counts as off`);
    return { tenantId: site.tenantId, current: rolloutOf(env, site.tenantId), steps, warnings };
  });
}

export function formatPreflight(sites: SitePreflight[]): string {
  const lines: string[] = [];
  for (const s of sites) {
    lines.push(`${s.tenantId}: rollout is now "${s.current}"`);
    for (const w of s.warnings) lines.push(`  WARNING: ${w}`);
    for (const st of s.steps) {
      lines.push(`  ${st.step}: ${st.ready ? "READY" : "NOT READY"}`);
      for (const r of st.reasons) lines.push(`    - ${r}`);
    }
  }
  return lines.join("\n");
}
