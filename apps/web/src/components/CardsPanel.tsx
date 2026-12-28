"use client";
/**
 * T-072 (B25): the counsellor reference screen's panel (a port of the web part of T-010, a252ce11).
 * - at most 3 cards, each with its type, prompt, confidence and its sources open on first render (B2),
 *   a check-in first; held / hidden / dropped counts are numbers only;
 * - the pre-brief: already known, still open, do not ask (B18);
 * - a quiet toggle (opens unticked, never stored) and one Refresh button;
 * - T-050 (28 Dec): two quiet thumb buttons per card (aria-pressed). A thumb shows as pressed and "saved" only after the server confirmed
 *   it; a failed save says so plainly and keeps the last confirmed value. The saved thumbs are read back on load, so a reload shows them.
 *
 * B1: the panel never writes a sentence of its own. Every word it writes is a label or an enum label
 * (labels.ts, English and Hindi); every sentence on screen is data (a card prompt, a quote, a fact).
 * The panel parses the same CardsViewSchema as the route before it renders, and refuses a view that
 * fails it (it never cuts a 4-card result down to 3). An escalation shows the level and the turn id
 * only: the view carries no engine message or matched term.
 *
 * New file (new functionality): ApprovalScreen.tsx is the post-session scribe approval screen with its
 * own state; the live panel is a different screen and a different data shape.
 */
import { useEffect, useRef, useState } from "react";
import type { Card } from "@vc/schemas";
import { CardFeedbackListReplySchema, CardFeedbackReplySchema, CardsViewSchema, type CardsRequest, type CardsView } from "../server/contracts";
import { getDictionary, type UiLocale } from "./labels";
import { useUiLocale } from "./ApprovalScreen";

type Dictionary = ReturnType<typeof getDictionary>;
type Shown = Extract<CardsView, { state: "cards" }>;

const UNAVAILABLE: CardsView = { state: "cards_unavailable" };

/** The same parse the route does. Anything that fails it is the unavailable state, never a partial render. */
export function cardsViewToPanel(raw: unknown): CardsView {
  const parsed = CardsViewSchema.safeParse(raw);
  return parsed.success ? parsed.data : UNAVAILABLE;
}

/** The request the panel sends: the demo window with the toggle's value (the page never stores it). */
export function buildCardsRequest(request: CardsRequest, quiet: boolean): CardsRequest {
  return { ...request, quiet };
}

/** A check-in card first; the rest keep the order the engine gave them. */
export function orderCards(cards: readonly Card[]): Card[] {
  return [...cards.filter((c) => c.type === "check-in"), ...cards.filter((c) => c.type !== "check-in")];
}

/** The panel's one network call: a same-origin POST to /api/cards. It fails closed to the unavailable state. */
export async function loadCards(fetchFn: typeof fetch, request: CardsRequest, quiet: boolean): Promise<CardsView> {
  try {
    const res = await fetchFn("/api/cards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(buildCardsRequest(request, quiet)),
    });
    return cardsViewToPanel(await res.json());
  } catch {
    return UNAVAILABLE;
  }
}

/** What the controller changes on screen. The component hands it its three state setters. */
export interface PanelSink { setView(view: CardsView): void; setBusy(busy: boolean): void; setQuiet(quiet: boolean): void }

/**
 * The panel's behaviour, apart from React so a test can drive it (apps/web has no DOM test setup).
 * - The LATEST request wins: every call takes a number, and an answer that is not the latest is ignored
 *   (it neither shows a view nor ends the busy state). A quick tick and untick can never leave the box
 *   showing one setting and the cards another.
 * - Refresh is ignored while a request is in flight; a toggle always starts a request.
 * - A load that throws ends as the unavailable state, never as a stuck busy panel.
 */
export function createPanelController(load: (quiet: boolean) => Promise<CardsView>, sink: PanelSink) {
  let quiet = false;
  let latest = 0;
  let inFlight = false;
  const run = async (q: boolean): Promise<void> => {
    const id = ++latest;
    inFlight = true;
    sink.setBusy(true);
    let next: CardsView;
    try {
      next = await load(q);
    } catch {
      next = UNAVAILABLE;
    }
    if (id !== latest) return;
    inFlight = false;
    sink.setView(next);
    sink.setBusy(false);
  };
  return {
    toggle(next: boolean): Promise<void> {
      quiet = next;
      sink.setQuiet(next);
      return run(next);
    },
    press(): Promise<void> {
      return inFlight ? Promise.resolve() : run(quiet);
    },
  };
}

/**
 * The Refresh button never uses `disabled` for "busy": a button that becomes disabled while it has focus
 * drops keyboard focus to the page. It says busy with aria-disabled and the controller ignores the press.
 * `disabled` is only for "there is no request to send", which never changes while the page is open.
 */
export function refreshButtonProps(busy: boolean, hasRequest: boolean): { disabled: boolean; "aria-disabled": boolean } {
  return { disabled: !hasRequest, "aria-disabled": busy || !hasRequest };
}

// ---- T-050: the thumbs ----

export type ThumbValue = "up" | "down";
export type SendResult = "saved" | "removed" | "failed";
/** What one card's thumbs show. `value` is the last value the SERVER confirmed; `saving` and `failed` never change it. */
export interface FeedbackEntry { value: ThumbValue | null; status: "idle" | "saving" | "saved" | "removed" | "failed" }

/** One press to the server. Only a parsed reply of the right kind is a success; anything else (a throw, a 503, a wrong body) is `failed`. */
export async function sendCardFeedback(
  fetchFn: typeof fetch,
  request: Pick<CardsRequest, "studentId" | "sessionId">,
  cardId: string,
  cardKind: string,
  action: ThumbValue | "remove",
): Promise<SendResult> {
  try {
    const res = await fetchFn("/api/cards/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studentId: request.studentId, sessionId: request.sessionId, cardId, cardKind, action }),
    });
    const parsed = CardFeedbackReplySchema.safeParse(await res.json());
    if (!res.ok || !parsed.success || parsed.data.state === "failed") return "failed";
    return parsed.data.state === (action === "remove" ? "removed" : "saved") ? parsed.data.state : "failed";
  } catch {
    return "failed";
  }
}

/** The saved thumbs of this session by card id, or null when they could not be read. */
export async function loadCardFeedback(fetchFn: typeof fetch, request: Pick<CardsRequest, "studentId" | "sessionId">): Promise<Record<string, ThumbValue> | null> {
  try {
    const q = new URLSearchParams({ studentId: request.studentId, sessionId: request.sessionId });
    const res = await fetchFn(`/api/cards/feedback?${q}`, { headers: { accept: "application/json" } });
    const parsed = CardFeedbackListReplySchema.safeParse(await res.json());
    if (!res.ok || !parsed.success || parsed.data.state !== "ok") return null;
    return Object.fromEntries(parsed.data.feedback.map((f) => [f.cardId, f.value]));
  } catch {
    return null;
  }
}

/**
 * The thumbs' behaviour, apart from React so a test can drive it.
 * - A press on the pressed thumb takes it back (`remove`); a press on the other one changes the mind.
 * - While one card is saving, a second press on it is ignored.
 * - `value` changes only when the server confirmed. A failure keeps the old value and says `failed`.
 */
export function createFeedbackController(
  send: (cardId: string, cardKind: string, action: ThumbValue | "remove") => Promise<SendResult>,
  sink: { set(cardId: string, entry: FeedbackEntry): void },
  initial: Record<string, FeedbackEntry> = {},
) {
  const entries: Record<string, FeedbackEntry> = { ...initial };
  const put = (id: string, e: FeedbackEntry) => {
    entries[id] = e;
    sink.set(id, e);
  };
  return {
    async press(cardId: string, cardKind: string, which: ThumbValue): Promise<void> {
      const before = entries[cardId] ?? { value: null, status: "idle" as const };
      if (before.status === "saving") return;
      put(cardId, { value: before.value, status: "saving" });
      const result = await send(cardId, cardKind, before.value === which ? "remove" : which);
      if (result === "failed") put(cardId, { value: before.value, status: "failed" });
      else put(cardId, { value: result === "removed" ? null : which, status: result });
    },
    /** Saved thumbs read from the server; a card the counsellor already touched keeps what it has. */
    hydrate(saved: Record<string, ThumbValue>): void {
      for (const [id, value] of Object.entries(saved)) if (!entries[id]) put(id, { value, status: "idle" });
    },
  };
}

/** `retrying`: a read after a failed one, so the "Try again" button can stay on screen (and keep focus) while it runs. */
export type ThumbsLoadState = "loading" | "loaded" | "failed" | "retrying";

/**
 * Reads the saved thumbs, and reads them again on "Try again". Apart from React so a test can drive it.
 * A press while a read is running does nothing; a stopped loader (another session, page closed) changes nothing.
 */
export function createThumbsLoader(
  load: () => Promise<Record<string, ThumbValue> | null>,
  sink: { hydrate(saved: Record<string, ThumbValue>): void; setState(state: ThumbsLoadState): void },
) {
  let state: ThumbsLoadState | null = null;
  let stopped = false;
  const put = (next: ThumbsLoadState) => {
    state = next;
    sink.setState(next);
  };
  return {
    async run(): Promise<void> {
      if (stopped || state === "loading" || state === "retrying") return;
      put(state === "failed" ? "retrying" : "loading");
      const saved = await load().catch(() => null);
      if (stopped) return;
      if (saved !== null) sink.hydrate(saved);
      put(saved === null ? "failed" : "loaded");
    },
    stop(): void {
      stopped = true;
    },
  };
}

/** The line under the cards when the saved thumbs could not be read, with a button that reads them again. */
export function ThumbsLoadLine({ state, d, onRetry }: { state: ThumbsLoadState; d: Dictionary; onRetry: () => void }) {
  return (
    <>
      {/* Always mounted, so a screen reader announces the text when it fills in (and again after a second failure). */}
      <p className="muted" role="status" data-testid="thumbs-load-failed">{state === "failed" ? d.labels.thumbsLoadFailed : ""}</p>
      {state === "failed" || state === "retrying" ? (
        <button type="button" className="btn btn-quiet" data-testid="thumbs-retry" aria-disabled={state === "retrying"} onClick={onRetry}>
          {d.labels.thumbsRetry}
        </button>
      ) : null}
    </>
  );
}

function display(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

function PreBrief({ brief, d }: { brief: Shown["preBrief"]; d: Dictionary }) {
  return (
    <section data-testid="pre-brief" aria-labelledby="pre-brief-h">
      <h2 id="pre-brief-h">{d.labels.sectionPreBrief}</h2>
      <dl className="meta">
        <dt>{d.labels.preBriefKnown}</dt>
        <dd>
          {brief.knownFacts.length > 0 ? (
            <ul className="plain" data-testid="pre-brief-known">
              {brief.knownFacts.map((f) => (
                <li key={f.key}>
                  <span className="mono">{f.key}</span> {display(f.value)}
                </li>
              ))}
            </ul>
          ) : null}
        </dd>
        <dt>{d.labels.preBriefOpen}</dt>
        <dd>
          {brief.openQuestions.length > 0 ? (
            <ul className="plain" data-testid="pre-brief-open">
              {brief.openQuestions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          ) : null}
        </dd>
        <dt>{d.labels.preBriefDoNotAsk}</dt>
        <dd>
          {brief.doNotAsk.length > 0 ? (
            <ul className="plain" data-testid="pre-brief-dna">
              {brief.doNotAsk.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : null}
        </dd>
      </dl>
    </section>
  );
}

function kindLabel(type: string, d: Dictionary): string {
  const kinds = d.enums.sourceKind as Record<string, string>;
  return kinds[type] ?? type;
}

function Thumbs({ card, entry, d, enabled, onPress }: { card: Card; entry: FeedbackEntry; d: Dictionary; enabled: boolean; onPress: (which: ThumbValue) => void }) {
  const busy = entry.status === "saving";
  const props = (which: ThumbValue) => ({
    type: "button" as const,
    className: "btn btn-quiet",
    "data-testid": `thumb-${which}-${card.id}`,
    "aria-pressed": entry.value === which,
    // Not `disabled` while saving: a button that disables under focus drops keyboard focus (same reason as Refresh).
    "aria-disabled": busy || !enabled,
    disabled: !enabled,
    onClick: () => onPress(which),
  });
  return (
    <div className="thumbs" role="group" aria-label={d.labels.thumbGroup} data-testid={`thumbs-${card.id}`}>
      <button {...props("up")}>{d.labels.thumbUp}</button> <button {...props("down")}>{d.labels.thumbDown}</button>{" "}
      <span className="muted" role="status" data-testid={`thumb-status-${card.id}`}>
        {entry.status === "saving" ? d.labels.thumbSaving : entry.status === "saved" ? d.labels.thumbSaved : entry.status === "removed" ? d.labels.thumbRemoved : entry.status === "failed" ? d.labels.thumbFailed : null}
      </span>
    </div>
  );
}

function CardList({ view, d, feedback, canRate, thumbsEnabled, onThumb }: { view: Shown; d: Dictionary; feedback: Record<string, FeedbackEntry>; canRate: boolean; thumbsEnabled: boolean; onThumb: (card: Card, which: ThumbValue) => void }) {
  const types = d.enums.cardType as Record<string, string>;
  const cards = orderCards(view.cards);
  return (
    <div data-testid="cards" data-status={view.status}>
      {cards.length === 0 ? <p className="muted">{d.labels.cardsNone}</p> : null}
      {cards.length > 0 ? (
        <ol className="facts cards" aria-label={d.labels.sectionCards}>
          {cards.map((card) => (
            <li key={card.id} className={`fact card card-${card.type}`} data-card-id={card.id} data-card-type={card.type}>
              <div className="fact-head">
                <span className="chip">{types[card.type]}</span>
                <span className="conf" style={{ ["--conf" as string]: String(card.confidence) }}>
                  {`${Math.round(card.confidence * 100)}%`}
                </span>
              </div>
              <p className="card-prompt">{card.prompt}</p>
              <details open>
                <summary className="muted">{d.labels.cardSources}</summary>
                <ul className="plain">
                  {card.sources.map((s) => (
                    <li key={`${s.type}:${s.id}`}>
                      <span className="chip">{kindLabel(s.type, d)}</span> <span className="mono">{s.id}</span>
                      {s.type === "transcript" && s.quote ? <blockquote className="quote">{s.quote}</blockquote> : null}
                    </li>
                  ))}
                </ul>
              </details>
              {thumbsEnabled ? <Thumbs card={card} entry={feedback[card.id] ?? { value: null, status: "idle" }} d={d} enabled={canRate} onPress={(which) => onThumb(card, which)} /> : null}
            </li>
          ))}
        </ol>
      ) : null}
      <dl className="meta" data-testid="card-counts">
        <dt>{d.labels.cardsHeld}</dt>
        <dd data-testid="count-held">{view.held}</dd>
        <dt>{d.labels.cardsSuppressed}</dt>
        <dd data-testid="count-suppressed">{view.suppressedByQuiet}</dd>
        <dt>{d.labels.cardsDropped}</dt>
        <dd data-testid="count-dropped">{view.droppedCount}</dd>
      </dl>
    </div>
  );
}

function StateBlock({ view, d, feedback, canRate, thumbsEnabled, onThumb }: { view: CardsView; d: Dictionary; feedback: Record<string, FeedbackEntry>; canRate: boolean; thumbsEnabled: boolean; onThumb: (card: Card, which: ThumbValue) => void }) {
  switch (view.state) {
    case "cards":
      return <CardList view={view} d={d} feedback={feedback} canRate={canRate} thumbsEnabled={thumbsEnabled} onThumb={onThumb} />;
    case "escalated":
      return (
        <div className="banner banner-bad" data-state="escalated" data-testid="escalation-block" role="alert">
          <span>{d.labels.stateEscalated}</span>
          <span className="chip">{(d.enums.escalationLevel as Record<string, string>)[view.level]}</span>
          <span className="mono">{view.turnId}</span>
        </div>
      );
    case "consent_required":
      return <p className="banner banner-bad" data-state="consent_required" role="status">{d.labels.stateConsentRequired}</p>;
    case "authorization_refused":
      return <p className="banner banner-bad" data-state="authorization_refused" role="status">{d.labels.stateAccessRefused}</p>;
    case "cards_unavailable":
      return <p className="banner banner-warn" data-state="cards_unavailable" role="status">{d.labels.stateCardsUnavailable}</p>;
    case "invalid":
      return (
        <div className="banner banner-bad" data-state="invalid" role="status">
          <span>{d.labels.stateInvalid}</span>
          <ul className="plain">
            {view.issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      );
  }
}

export interface CardsPanelProps {
  /** The request the panel re-sends on refresh and on the quiet toggle (the demo window). Null: nothing to send. */
  request: CardsRequest | null;
  /** The server's first view, parsed again here before it renders. */
  initialView: unknown;
  initialLocale?: UiLocale;
  /** Saved thumbs the page already knows (the panel also reads them from the server on load). */
  initialFeedback?: Record<string, FeedbackEntry>;
  /** The server has a counsellor identity and a feedback writer. When false (the default) the card shows no thumbs and none are read. */
  thumbsEnabled?: boolean;
}

export function CardsPanel({ request, initialView, initialLocale = "en", initialFeedback, thumbsEnabled = false }: CardsPanelProps) {
  const [locale] = useUiLocale(initialLocale);
  const d = getDictionary(locale);
  // The toggle is never stored and never read from the request: the page always opens unticked.
  const [quiet, setQuiet] = useState(false);
  const [view, setView] = useState<CardsView>(() => cardsViewToPanel(initialView));
  const [busy, setBusy] = useState(false);
  const requestRef = useRef(request);
  requestRef.current = request;
  const [controller] = useState(() =>
    createPanelController((q) => (requestRef.current ? loadCards(fetch, requestRef.current, q) : Promise.resolve(UNAVAILABLE)), { setView, setBusy, setQuiet }),
  );

  const [feedback, setFeedback] = useState<Record<string, FeedbackEntry>>(initialFeedback ?? {});
  const [thumbsLoad, setThumbsLoad] = useState<ThumbsLoadState>("loading");
  const thumbsLoader = useRef<ReturnType<typeof createThumbsLoader> | null>(null);
  const cardsHeading = useRef<HTMLHeadingElement>(null);
  const [thumbs] = useState(() =>
    createFeedbackController(
      (cardId, cardKind, action) => (requestRef.current ? sendCardFeedback(fetch, requestRef.current, cardId, cardKind, action) : Promise.resolve("failed" as const)),
      { set: (id, entry) => setFeedback((prev) => ({ ...prev, [id]: entry })) },
      initialFeedback,
    ),
  );
  // A reload shows the thumbs the server holds. If they cannot be read, say so (the buttons still work).
  const studentId = request?.studentId;
  const sessionId = request?.sessionId;
  useEffect(() => {
    if (!thumbsEnabled || !studentId || !sessionId) return;
    const loader = createThumbsLoader(() => loadCardFeedback(fetch, { studentId, sessionId }), {
      hydrate: (saved) => {
        thumbs.hydrate(saved);
        // "Try again" goes away when the read works: focus on it moves to the cards heading instead of dropping to the page.
        if (document.activeElement?.getAttribute("data-testid") === "thumbs-retry") cardsHeading.current?.focus();
      },
      setState: setThumbsLoad,
    });
    thumbsLoader.current = loader;
    void loader.run();
    return () => loader.stop();
  }, [thumbsEnabled, studentId, sessionId, thumbs]);
  return (
    <main className="shell">
      <header className="head">
        <h1>{d.labels.liveTitle}</h1>
        <p>
          <span className="chip">{d.labels.referenceScreen}</span> <span className="chip chip-warn">{d.labels.referenceDemoData}</span>
        </p>
        {request ? (
          <dl className="meta">
            <dt>{d.labels.student}</dt>
            <dd>{request.studentId}</dd>
            <dt>{d.labels.session}</dt>
            <dd>{request.sessionId}</dd>
          </dl>
        ) : null}
      </header>
      {view.state === "cards" ? <PreBrief brief={view.preBrief} d={d} /> : null}
      <section aria-labelledby="cards-h" data-testid="cards-panel" aria-busy={busy}>
        <h2 id="cards-h" ref={cardsHeading} tabIndex={-1}>{d.labels.sectionCards}</h2>
        <div className="choices">
          <label>
            <input
              type="checkbox"
              data-testid="quiet-toggle"
              checked={quiet}
              disabled={!request}
              onChange={(e) => void controller.toggle(e.currentTarget.checked)}
            />{" "}
            {d.labels.quietMode}
          </label>
          <button type="button" className="btn btn-quiet" data-testid="refresh-cards" {...refreshButtonProps(busy, request !== null)} onClick={() => void controller.press()}>
            {d.labels.refreshCards}
          </button>
        </div>
        <div aria-live="polite" data-testid="cards-live">
          <StateBlock view={view} d={d} feedback={feedback} canRate={request !== null} thumbsEnabled={thumbsEnabled} onThumb={(card, which) => void thumbs.press(card.id, card.type, which)} />
        </div>
        {thumbsEnabled && view.state === "cards" ? <ThumbsLoadLine state={thumbsLoad} d={d} onRetry={() => void thumbsLoader.current?.run()} /> : null}
      </section>
      {request && view.state !== "escalated" ? (
        <section aria-labelledby="transcript-h">
          <h2 id="transcript-h">{d.labels.sectionTranscript}</h2>
          <table className="grid">
            <thead>
              <tr>
                <th>{d.labels.colTurn}</th>
                <th>{d.labels.colTranscriptText}</th>
              </tr>
            </thead>
            <tbody>
              {request.turns.map((t) => (
                <tr key={t.turnId}>
                  <td className="mono">{t.turnId}</td>
                  <td>{t.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </main>
  );
}
