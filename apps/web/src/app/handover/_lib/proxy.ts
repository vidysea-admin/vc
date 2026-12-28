/**
 * handover (28 Dec): same-origin pass-through from /api/handover/* to the counsellor api /v1/handover/*.
 * Only the five counsellor shapes pass; the Authorization header is the only credential forwarded; unknown query keys are dropped;
 * upstream text is never echoed.
 */
export const HANDOVER_UPSTREAM_ENV = "VC_API_URL";
const SEG = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$/;
const BEARER = /^Bearer [A-Za-z0-9._~+/=-]{1,4096}$/;
const BODY_LIMIT = 8 * 1024;
const QUERY_KEYS = ["status", "limit", "cursor"];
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

export async function handoverProxy(req: Request, path: string[], deps: HandoverProxyDeps): Promise<Response> {
  const want = shape(path);
  if (!want) return reply(404, "not_found");
  if (req.method !== want) return reply(405, "method_not_allowed", { allow: want });
  const auth = req.headers.get("authorization") ?? "";
  if (!BEARER.test(auth)) return reply(401, "unauthorized", { "www-authenticate": 'Bearer realm="vc-api"' });
  if (!deps.upstreamBase) return reply(503, "unavailable");
  let body: string | undefined;
  if (want === "POST") {
    body = await req.text();
    if (body.length > BODY_LIMIT) return reply(413, "too_large");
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
    return new Response(await up.text(), { status: up.status, headers: JSON_HEADERS });
  } catch {
    return reply(503, "unavailable");
  }
}
