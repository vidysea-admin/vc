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
const siteOf = (tenantId: string): RealSite | undefined => REAL_SITES.find((s) => s.tenantId === tenantId);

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
  if (!ctx || ctx.tenantId !== ask.tenantId) return no("no verified student of this site");
  if ((ctx as { team?: boolean }).team === true) return { allowed: true };
  const listed = (env[site.teamEnv] ?? "").split(",").map((h) => h.trim().toLowerCase()).filter((h) => /^[0-9a-f]{64}$/.test(h));
  return listed.includes(teamHash(ask.tenantId, ctx.studentId)) ? { allowed: true } : no("not on the team");
}

const originsOf = (env: Env, site: RealSite): string[] => (env[site.originsEnv] ?? "").split(",").map((o) => o.trim()).filter((o) => o !== "");

const refuse = (): ApiResponse => respond(403, { error: "site_not_live", message: "VC is not switched on for this site yet." }, { "cache-control": "no-store" });
const unauthorized = (): ApiResponse => respond(401, { error: "unauthorized" }, { "www-authenticate": 'Bearer realm="vc-api"' });

export interface RolloutGateDeps {
  env: Env;
  registry?: PartnerRegistry;
  /** The same student verifier the chat routes use (partner keys first, then the guarded global one). */
  studentTokens?: StudentJwtVerifier;
}

/**
 * Wraps the public and student chat routes. A request whose tenant is a real site is let through only when its step allows it; every other request
 * (test sites, other partners, other paths, preflights) goes straight to `inner`. A failed lookup of a real site's credential is a refusal, never a pass.
 */
export function withRolloutGate(inner: ApiHandler, deps: RolloutGateDeps): ApiHandler {
  return async (req) => {
    let pathname: string;
    try { pathname = new URL(req.url, "http://vc-api.invalid").pathname; } catch { return inner(req); }
    if (req.method.toUpperCase() === "OPTIONS") return inner(req);
    // the student chat routes (chat, drafts, profile, handover, thread voice) and the public routes; counsellor routes under /v1/students/ (scribe ...) use counsellor tokens and are not ours
    const studentRoute = isStudentChatPath(pathname);
    if (!studentRoute && !pathname.startsWith("/v1/public/")) return inner(req);

    const origin = singleHeader(req.headers, "origin");
    const originOk = (tenantId: string): boolean => {
      const site = siteOf(tenantId);
      const list = site ? originsOf(deps.env, site) : [];
      return list.length === 0 || typeof origin !== "string" || list.includes(origin);
    };
    const check = (tenantId: string, ask: Omit<RolloutAsk, "tenantId">): ApiResponse | undefined => {
      if (!siteOf(tenantId)) return undefined;
      return decideRollout(deps.env, { tenantId, ...ask }).allowed && originOk(tenantId) ? undefined : refuse();
    };

    // 1. a partner key: a page key in the header (guest chat), or a key as the bearer
    const headerKey = singleHeader(req.headers, PARTNER_KEY_HEADER);
    const authorization = singleHeader(req.headers, "authorization");
    const bearer = typeof authorization === "string" ? bearerToken(authorization) : undefined;
    const key = typeof headerKey === "string" && headerKey.trim() !== "" ? headerKey.trim() : bearer?.startsWith("vck_") ? bearer : undefined;
    if (key !== undefined) {
      const scope = key.startsWith("vck_srv_") ? "srv" : "pub";
      let partnerId: string | undefined;
      try { partnerId = (await deps.registry?.authenticate(key, scope))?.partnerId; } catch { return refuse(); }
      if (partnerId === undefined || !siteOf(partnerId)) return inner(req);
      // a page key is public: it opens guest chat and nothing signed in
      return check(partnerId, { surface: studentRoute ? (scope === "pub" ? "guest" : "server") : "guest" }) ?? (studentRoute && scope === "pub" ? refuse() : inner(req));
    }

    // 2. a student token
    if (studentRoute && bearer !== undefined && deps.studentTokens) {
      let context: StudentAuthContext | undefined;
      try {
        context = await deps.studentTokens.verify(bearer);
      } catch {
        // a stale or bad token that names a real site stops here; any other goes on to the usual check
        let claimed: unknown;
        try { claimed = decodeJwt(bearer).tenant; } catch { claimed = undefined; }
        return typeof claimed === "string" && siteOf(claimed) ? unauthorized() : inner(req);
      }
      return check(context.tenantId, { surface: "student", context }) ?? inner(req);
    }
    return inner(req);
  };
}

// ---------------------------------------------------------------------------
// The preflight: read-only, no database, no network. It reads the settings it is given and the gate records through the gate module.
// It prints setting NAMES and yes/no, never a value.
// ---------------------------------------------------------------------------

export interface PreflightStep { step: Exclude<RolloutStep, "off">; ready: boolean; reasons: string[] }
export interface SitePreflight { tenantId: string; current: RolloutStep; steps: PreflightStep[] }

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
    for (const o of origins) { try { normalizeOrigin(o); if (!o.startsWith("https://")) throw new Error("http"); } catch { out.push(`${site.originsEnv} has an origin that is not a plain https origin`); break; } }
    const reserved = (env.VC_RESERVED_TENANT_IDS ?? "").split(/[\s,]+/).filter(Boolean);
    if (reserved.includes(site.tenantId) && !(env.VC_PARTNER_OWN_TENANTS ?? "").split(/[\s,]+/).includes(`${site.tenantId}:${site.tenantId}`)) out.push(`VC_RESERVED_TENANT_IDS lists ${site.tenantId} but VC_PARTNER_OWN_TENANTS does not bind it`);
    return out;
  };
  return REAL_SITES.map((site) => {
    const guest = [...common(site)];
    if (!on("VC_ANONYMOUS_ENABLED")) guest.push("VC_ANONYMOUS_ENABLED is not true");
    guest.push(...gate("anonymous"));
    const team = [...common(site)];
    if (!on("VC_CHAT_ENABLED")) team.push("VC_CHAT_ENABLED is not true");
    team.push(...gate("student-routes"));
    const raw = (env[site.teamEnv] ?? "").split(",").map((h) => h.trim()).filter(Boolean);
    if (raw.length === 0) team.push(`the team list ${site.teamEnv} is empty (or give team students the group in their signed token and set one hash)`);
    else if (raw.some((h) => !/^[0-9a-fA-F]{64}$/.test(h))) team.push(`the team list ${site.teamEnv} has an entry that is not a 64-character hash`);
    const students = [...team.filter((r) => !/team list/.test(r))];
    if (!set(site.profileUrlEnv)) students.push(`${site.profileUrlEnv} is not set (the site's student profile address)`);
    students.push("no signed profile reader for this site's real student ids is built yet (only the test sites' ids are read); the owner must supply the id format first");
    const steps: PreflightStep[] = [guest, team, students].map((reasons, i) => ({ step: (["guest", "team", "students"] as const)[i]!, ready: reasons.length === 0, reasons }));
    return { tenantId: site.tenantId, current: rolloutOf(env, site.tenantId), steps };
  });
}

export function formatPreflight(sites: SitePreflight[]): string {
  const lines: string[] = [];
  for (const s of sites) {
    lines.push(`${s.tenantId}: rollout is now "${s.current}"`);
    for (const st of s.steps) {
      lines.push(`  ${st.step}: ${st.ready ? "READY" : "NOT READY"}`);
      for (const r of st.reasons) lines.push(`    - ${r}`);
    }
  }
  return lines.join("\n");
}
