"use client";
/**
 * T-072 (B25): the counsellor reference screen's panel (a port of the web part of T-010, a252ce11).
 * - at most 3 cards, each with its type, prompt, confidence and its sources open on first render (B2),
 *   a check-in first; held / hidden / dropped counts are numbers only;
 * - the pre-brief: already known, still open, do not ask (B18);
 * - a quiet toggle (opens unticked, never stored) and one Refresh button. No feedback control: card
 *   feedback is T-050 and the engine refuses it.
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
import { useRef, useState } from "react";
import type { Card } from "@vc/schemas";
import { CardsViewSchema, type CardsRequest, type CardsView } from "../server/contracts";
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

function CardList({ view, d }: { view: Shown; d: Dictionary }) {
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

function StateBlock({ view, d }: { view: CardsView; d: Dictionary }) {
  switch (view.state) {
    case "cards":
      return <CardList view={view} d={d} />;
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
}

export function CardsPanel({ request, initialView, initialLocale = "en" }: CardsPanelProps) {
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
        <h2 id="cards-h">{d.labels.sectionCards}</h2>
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
          <StateBlock view={view} d={d} />
        </div>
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
