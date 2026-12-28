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

/** 28 Dec: what any failed call does to the screen. A refused sign-in (401) always returns to the token form, whichever call it came from. */
export const failureEffect = (reason: HandoverReason): { message: string; backToSignIn: boolean } => ({ message: reasonText(reason), backToSignIn: reason === "unauthorized" });

/** 28 Dec: plain words for the part keys the student's draft uses (never "point_1" on screen). */
const PART_LABELS: Record<string, string> = { question: "Question", goal: "Goal", countries: "Countries", course: "Course or field", point_1: "Point 1", point_2: "Point 2", point_3: "Point 3" };
export const partLabel = (key: string): string => PART_LABELS[key] ?? "Detail";

export function InboxList({ items, onOpen }: { items: HandoverSummaryView[]; onOpen: (id: string) => void }) {
  if (items.length === 0) return <p data-testid="handover-empty">No requests yet.</p>;
  return (
    <ul className="handover-list" style={{ listStyle: "none", padding: 0 }}>
      {items.map((r) => (
        <li key={r.requestId} data-testid="handover-row">
          <button type="button" onClick={() => onOpen(r.requestId)} style={{ width: "100%", textAlign: "left", padding: "0.6rem", marginBottom: "0.4rem" }}>
            {r.urgent ? <strong data-testid="handover-urgent" style={{ color: "#b00020" }}>Urgent · </strong> : null}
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
      <h2>Request ({r.status}){r.urgent ? " · Urgent" : ""}</h2>
      {r.waitingMinutes !== undefined ? <p>{formatWaiting(r.waitingMinutes)}</p> : null}
      <h3>What the student chose to share</h3>
      <dl>
        {r.parts.map((part) => (
          <div key={part.key}>
            <dt>{partLabel(part.key)}</dt>
            <dd style={{ whiteSpace: "pre-wrap" }}>{part.value}</dd>
          </div>
        ))}
      </dl>
      {r.additions && r.additions.length > 0 ? (
        <>
          <h3>Added later by the student</h3>
          {r.additions.map((add) => (
            <div key={add.at} data-testid="handover-addition">
              <p>Added later, {add.at.slice(0, 16).replace("T", " ")}</p>
              <dl>
                {add.parts.map((part) => (
                  <div key={part.key}>
                    <dt>{partLabel(part.key)}</dt>
                    <dd style={{ whiteSpace: "pre-wrap" }}>{part.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </>
      ) : null}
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
  const [booted, setBooted] = useState(false);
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
    setBooted(true);
  }, []);

  // 28 Dec: every failure goes through here. A refused sign-in (401) anywhere, on load, open or an action, returns to the token form with the message.
  const failed = useCallback((reason: HandoverReason) => {
    const effect = failureEffect(reason);
    setError(effect.message);
    if (effect.backToSignIn) {
      window.sessionStorage.removeItem(TOKEN_KEY);
      setToken("");
      setItems(null);
      setOpen(null);
      setCursor(undefined);
    }
  }, []);

  const load = useCallback(async (more?: string) => {
    if (!client) return;
    setBusy(true);
    const res = await client.list({ limit: 20, ...(more ? { cursor: more } : {}) });
    setBusy(false);
    if (!res.ok) return failed(res.reason);
    setError(null);
    setItems((prev) => (more && prev ? [...prev, ...res.data.requests] : res.data.requests));
    setCursor(res.data.nextCursor);
  }, [client, failed]);
  useEffect(() => { void load(); }, [load]);

  const openOne = async (id: string) => {
    if (!client) return;
    setBusy(true);
    const res = await client.seen(id);
    setBusy(false);
    if (!res.ok) return failed(res.reason);
    setError(null);
    setOpen(res.data.request);
  };
  const act = async (run: () => ReturnType<NonNullable<typeof client>["reply"]>) => {
    if (!client || !open) return;
    const id = open.requestId;
    setBusy(true);
    const res = await run();
    if (!res.ok) {
      // A 409 means someone moved it first: read it again so the screen shows what it is now.
      if (res.reason === "not_allowed_now") {
        const now = await client.detail(id);
        if (now.ok) setOpen(now.data.request);
        else if (!now.ok && now.reason === "unauthorized") { setBusy(false); return failed("unauthorized"); }
      }
      setBusy(false);
      return failed(res.reason);
    }
    setBusy(false);
    setError(null);
    setOpen(res.data.request);
    void load();
  };

  const message = !booted || (token && items === null && !error) ? "Loading..." : error;
  let body;
  if (!booted) body = null;
  else if (!token) {
    body = (
      <form onSubmit={(e) => { e.preventDefault(); window.sessionStorage.setItem(TOKEN_KEY, draft.trim()); setError(null); setToken(draft.trim()); setDraft(""); }}>
        <label>
          Counsellor sign-in token
          <input type="password" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} style={{ display: "block", width: "100%" }} />
        </label>
        <button type="submit" disabled={draft.trim().length < 10}>Open inbox</button>
      </form>
    );
  } else {
    body = (
      <div>
        {open ? (
          <RequestDetail
            request={open}
            busy={busy}
            onBack={() => { setOpen(null); void load(); }}
            onReply={(t) => void act(() => client!.reply(open.requestId, t))}
            onClose={() => void act(() => client!.close(open.requestId))}
          />
        ) : items === null ? null : (
          <>
            <InboxList items={items} onOpen={(id) => void openOne(id)} />
            {cursor ? <button type="button" disabled={busy} onClick={() => void load(cursor)}>Show more</button> : null}
          </>
        )}
        <p><button type="button" onClick={() => { window.sessionStorage.removeItem(TOKEN_KEY); setToken(""); setItems(null); setOpen(null); setError(null); }}>Sign out</button></p>
      </div>
    );
  }
  // One polite live region for every message (loading, errors); it is always in the page so a screen reader hears changes.
  return (
    <div>
      <div role="status" aria-live="polite" data-testid="handover-status">{message}</div>
      {body}
    </div>
  );
}
