"use client";
/**
 * handover (28 Dec): the counsellor inbox. InboxList and RequestDetail are plain views (rendered statically in tests);
 * HandoverInbox holds the sign-in token in this tab only (sessionStorage) and talks to the same-origin proxy.
 * Every student word is rendered as text by React, so a reply or question can never inject markup.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createHandoverClient, type HandoverDetailView, type HandoverReason, type HandoverSummaryView } from "../_lib/client";

const REPLY_MAX = 1500;
const TOKEN_KEY = "vc-handover-token";

export function formatWaiting(minutes: number): string {
  if (minutes < 60) return `Waiting ${minutes} min`;
  if (minutes < 60 * 48) return `Waiting ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return `Waiting ${Math.floor(minutes / (60 * 24))} days`;
}

const REASON_TEXT: Record<HandoverReason, string> = {
  unauthorized: "Your sign-in was not accepted. Paste a fresh counsellor token.",
  forbidden: "This sign-in cannot open requests.",
  not_found: "That request was not found.",
  not_available: "Counsellor requests are not switched on for this site.",
  not_allowed_now: "This request has changed. Reload to see its current state.",
  invalid: "That was not accepted. Check what you typed.",
  down: "The service did not answer. Try again in a moment.",
};
export const reasonText = (r: HandoverReason) => REASON_TEXT[r];

export function InboxList({ items, onOpen }: { items: HandoverSummaryView[]; onOpen: (id: string) => void }) {
  if (items.length === 0) return <p data-testid="handover-empty">No requests yet.</p>;
  return (
    <ul className="handover-list" style={{ listStyle: "none", padding: 0 }}>
      {items.map((r) => (
        <li key={r.requestId} data-testid="handover-row">
          <button type="button" onClick={() => onOpen(r.requestId)} style={{ width: "100%", textAlign: "left", padding: "0.6rem", marginBottom: "0.4rem" }}>
            <strong>{r.status}</strong>
            {r.waitingMinutes !== undefined ? <span> · {formatWaiting(r.waitingMinutes)}</span> : null}
            <div>{r.excerpt}</div>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function RequestDetail(p: {
  request: HandoverDetailView;
  busy: boolean;
  onReply: (text: string) => void;
  onClose: () => void;
  onBack: () => void;
}) {
  const r = p.request;
  const [text, setText] = useState("");
  const canReply = r.status === "sent" || r.status === "seen";
  const canClose = r.status === "sent" || r.status === "seen" || r.status === "replied";
  return (
    <section data-testid="handover-detail">
      <button type="button" onClick={p.onBack}>Back to the list</button>
      <h2>Request ({r.status})</h2>
      {r.waitingMinutes !== undefined ? <p>{formatWaiting(r.waitingMinutes)}</p> : null}
      <h3>What the student chose to share</h3>
      <dl>
        {r.parts.map((part) => (
          <div key={part.key}>
            <dt>{part.key}</dt>
            <dd style={{ whiteSpace: "pre-wrap" }}>{part.value}</dd>
          </div>
        ))}
      </dl>
      {r.reply ? (
        <>
          <h3>Your reply</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{r.reply.text}</p>
          {r.helped === undefined ? null : <p>The student said it {r.helped ? "helped" : "did not help"}.</p>}
        </>
      ) : null}
      {canReply ? (
        <div data-testid="handover-reply-box">
          <label>
            Reply (plain text, up to {REPLY_MAX} characters)
            <textarea value={text} maxLength={REPLY_MAX} rows={6} onChange={(e) => setText(e.target.value)} style={{ display: "block", width: "100%" }} />
          </label>
          <button type="button" disabled={p.busy || text.trim().length === 0} onClick={() => p.onReply(text.trim())}>Send reply</button>
        </div>
      ) : null}
      {canClose ? <button type="button" data-testid="handover-close" disabled={p.busy} onClick={p.onClose}>Close request</button> : null}
    </section>
  );
}

export function HandoverInbox() {
  const [token, setToken] = useState("");
  const [draft, setDraft] = useState("");
  const [items, setItems] = useState<HandoverSummaryView[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [open, setOpen] = useState<HandoverDetailView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const client = useMemo(() => (token ? createHandoverClient({ fetch: (...a) => fetch(...a), token }) : null), [token]);

  useEffect(() => {
    const saved = window.sessionStorage.getItem(TOKEN_KEY);
    if (saved) setToken(saved);
  }, []);

  const load = useCallback(async (more?: string) => {
    if (!client) return;
    setBusy(true);
    const res = await client.list({ limit: 20, ...(more ? { cursor: more } : {}) });
    setBusy(false);
    if (!res.ok) {
      setError(reasonText(res.reason));
      if (res.reason === "unauthorized") window.sessionStorage.removeItem(TOKEN_KEY);
      return;
    }
    setError(null);
    setItems((prev) => (more && prev ? [...prev, ...res.data.requests] : res.data.requests));
    setCursor(res.data.nextCursor);
  }, [client]);
  useEffect(() => { void load(); }, [load]);

  const openOne = async (id: string) => {
    if (!client) return;
    setBusy(true);
    const res = await client.seen(id);
    setBusy(false);
    if (!res.ok) return setError(reasonText(res.reason));
    setError(null);
    setOpen(res.data.request);
  };
  const act = async (run: () => ReturnType<NonNullable<typeof client>["reply"]>) => {
    setBusy(true);
    const res = await run();
    setBusy(false);
    if (!res.ok) return setError(reasonText(res.reason));
    setError(null);
    setOpen(res.data.request);
    void load();
  };

  if (!token) {
    return (
      <form onSubmit={(e) => { e.preventDefault(); window.sessionStorage.setItem(TOKEN_KEY, draft.trim()); setToken(draft.trim()); setDraft(""); }}>
        <label>
          Counsellor sign-in token
          <input type="password" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} style={{ display: "block", width: "100%" }} />
        </label>
        <button type="submit" disabled={draft.trim().length < 10}>Open inbox</button>
        {error ? <p role="alert">{error}</p> : null}
      </form>
    );
  }
  return (
    <div>
      {error ? <p role="alert" data-testid="handover-error">{error}</p> : null}
      {open ? (
        <RequestDetail
          request={open}
          busy={busy}
          onBack={() => { setOpen(null); void load(); }}
          onReply={(t) => void act(() => client!.reply(open.requestId, t))}
          onClose={() => void act(() => client!.close(open.requestId))}
        />
      ) : items === null ? (
        <p>{busy ? "Loading..." : ""}</p>
      ) : (
        <>
          <InboxList items={items} onOpen={(id) => void openOne(id)} />
          {cursor ? <button type="button" disabled={busy} onClick={() => void load(cursor)}>Show more</button> : null}
        </>
      )}
      <p><button type="button" onClick={() => { window.sessionStorage.removeItem(TOKEN_KEY); setToken(""); setItems(null); setOpen(null); }}>Sign out</button></p>
    </div>
  );
}
