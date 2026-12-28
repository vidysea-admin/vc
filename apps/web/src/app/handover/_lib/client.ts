/**
 * handover (28 Dec): browser-side calls for the counsellor inbox. They go to the same-origin proxy (api/handover) with the counsellor's bearer.
 * Upstream wording is never shown: every failure becomes one fixed reason the page words itself.
 */
export type HandoverReason = "unauthorized" | "forbidden" | "not_found" | "not_available" | "not_allowed_now" | "invalid" | "down";
export type HandoverResult<T> = { ok: true; data: T } | { ok: false; reason: HandoverReason };

export interface HandoverSummaryView {
  requestId: string;
  studentId: string;
  status: "sent" | "seen" | "replied" | "closed" | "withdrawn";
  createdAt: string;
  updatedAt: string;
  waitingMinutes?: number;
  excerpt: string;
  hasReply: boolean;
  /** 28 Dec: crisis words were found; the list shows it first with an "Urgent" tag. */
  urgent?: boolean;
}
export interface HandoverDetailView extends HandoverSummaryView {
  lang: string;
  parts: { key: string; value: string }[];
  history: { status: string; at: string; role: string; actorRole?: string }[];
  reply?: { text: string; at: string };
  helped?: boolean;
  /** 28 Dec: urgent text the student confirmed later while this request was open (newest 3). */
  additions?: { at: string; parts: { key: string; value: string }[] }[];
}
export interface HandoverList { requests: HandoverSummaryView[]; nextCursor?: string }

const ID = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$/;
const BASE = "/api/handover";

export function createHandoverClient(opts: { fetch: typeof fetch; token: string; base?: string }) {
  const base = opts.base ?? BASE;
  async function call<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<HandoverResult<T>> {
    let res: Response;
    try {
      res = await opts.fetch(`${base}${path}`, {
        method,
        headers: { authorization: `Bearer ${opts.token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: "no-store",
      });
    } catch {
      return { ok: false, reason: "down" };
    }
    if (res.ok) {
      try {
        return { ok: true, data: (await res.json()) as T };
      } catch {
        return { ok: false, reason: "down" };
      }
    }
    if (res.status === 401) return { ok: false, reason: "unauthorized" };
    if (res.status === 403) return { ok: false, reason: "forbidden" };
    if (res.status === 400) return { ok: false, reason: "invalid" };
    if (res.status === 409) return { ok: false, reason: "not_allowed_now" };
    if (res.status === 404) {
      const code = await res.json().then((j: { error?: unknown }) => j?.error, () => undefined);
      return { ok: false, reason: code === "not_available" ? "not_available" : "not_found" };
    }
    return { ok: false, reason: "down" };
  }
  const withId = <T>(id: string, rest: string, method: "GET" | "POST", body?: unknown) =>
    ID.test(id) ? call<T>(`/requests/${id}${rest}`, method, body) : Promise.resolve<HandoverResult<T>>({ ok: false, reason: "invalid" });
  return {
    list(q: { status?: string; limit?: number; cursor?: string }) {
      const p = new URLSearchParams();
      if (q.status) p.set("status", q.status);
      if (q.limit) p.set("limit", String(q.limit));
      if (q.cursor) p.set("cursor", q.cursor);
      const s = p.toString();
      return call<HandoverList>(`/requests${s ? `?${s}` : ""}`, "GET");
    },
    detail: (id: string) => withId<{ request: HandoverDetailView }>(id, "", "GET"),
    seen: (id: string) => withId<{ request: HandoverDetailView }>(id, "/seen", "POST"),
    reply: (id: string, text: string) => withId<{ request: HandoverDetailView }>(id, "/reply", "POST", { text }),
    close: (id: string) => withId<{ request: HandoverDetailView }>(id, "/close", "POST"),
  };
}
export type HandoverClient = ReturnType<typeof createHandoverClient>;
