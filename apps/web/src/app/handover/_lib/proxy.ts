/**
 * handover (28 Dec): same-origin pass-through from /api/handover/* to the counsellor api /v1/handover/*.
 * Only the five counsellor shapes pass; the Authorization header is the only credential forwarded; unknown query keys are dropped;
 * upstream text is never echoed.
 * 28 Dec: the body size is checked from content-length first and then counted in bytes while it is read (Hindi text is 3 bytes a letter, so a character
 * count is not a size). An upstream body is passed on only when the answer is 2xx or a known error code in JSON; anything else becomes a fixed error.
 */
export const HANDOVER_UPSTREAM_ENV = "VC_API_URL";
const SEG = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$/;
const BEARER = /^Bearer [A-Za-z0-9._~+/=-]{1,4096}$/;
const BODY_LIMIT = 8 * 1024;
const QUERY_KEYS = ["status", "limit", "cursor"];
/** The error codes the counsellor api answers with; any other upstream error text is replaced by a fixed one. */
const KNOWN_ERRORS = new Set(["unauthorized", "forbidden", "not_found", "not_available", "not_allowed_now", "invalid_request", "method_not_allowed", "rate_limited", "body_too_large", "conflict", "student_fenced"]);
const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

export interface HandoverProxyDeps { upstreamBase: string | undefined; fetch: typeof fetch }

export function defaultHandoverProxyDeps(env: Record<string, string | undefined> = process.env): HandoverProxyDeps {
  const raw = env[HANDOVER_UPSTREAM_ENV]?.trim();
  return { upstreamBase: raw ? raw.replace(/\/+$/, "") : undefined, fetch: (...a) => fetch(...a) };
}

const reply = (status: number, error: string, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error }), { status, headers: { ...JSON_HEADERS, ...extra } });

/** The method each known shape accepts, or undefined when the path is not one of the five. */
function shape(path: string[]): "GET" | "POST" | undefined {
  if (!path.every((s) => SEG.test(s))) return undefined;
  if (path.length === 1 && path[0] === "requests") return "GET";
  if (path.length === 2 && path[0] === "requests") return "GET";
  if (path.length === 3 && path[0] === "requests" && ["seen", "reply", "close"].includes(path[2]!)) return "POST";
  return undefined;
}

/** Reads at most `limit` bytes of the request body; undefined when it is larger (the rest is not read). */
async function readLimited(req: Request, limit: number): Promise<string | undefined> {
  const declared = req.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) return undefined;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

export async function handoverProxy(req: Request, path: string[], deps: HandoverProxyDeps): Promise<Response> {
  const want = shape(path);
  if (!want) return reply(404, "not_found");
  if (req.method !== want) return reply(405, "method_not_allowed", { allow: want });
  const auth = req.headers.get("authorization") ?? "";
  if (!BEARER.test(auth)) return reply(401, "unauthorized", { "www-authenticate": 'Bearer realm="vc-api"' });
  if (!deps.upstreamBase) return reply(503, "unavailable");
  let body: string | undefined;
  if (want === "POST") {
    body = await readLimited(req, BODY_LIMIT);
    if (body === undefined) return reply(413, "too_large");
  }
  const q = new URLSearchParams();
  const incoming = new URL(req.url).searchParams;
  for (const k of QUERY_KEYS) {
    const v = incoming.get(k);
    if (v) q.set(k, v);
  }
  const url = `${deps.upstreamBase}/v1/handover/${path.join("/")}${q.size ? `?${q}` : ""}`;
  try {
    const up = await deps.fetch(url, {
      method: want,
      headers: { authorization: auth, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body } : {}),
      signal: AbortSignal.timeout(15_000),
      redirect: "manual",
    });
    const text = await up.text();
    if (up.status >= 200 && up.status < 300) return new Response(text, { status: up.status, headers: JSON_HEADERS });
    let code: unknown;
    try { code = (JSON.parse(text) as { error?: unknown } | null)?.error; } catch { code = undefined; }
    if (typeof code === "string" && KNOWN_ERRORS.has(code)) return reply(up.status, code);
    return reply(502, "unavailable");
  } catch {
    return reply(503, "unavailable");
  }
}
