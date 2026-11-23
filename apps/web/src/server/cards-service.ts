/**
 * T-072 (B25): the counsellor reference screen's server side. Framework-free, like
 * session-service.ts (the Next.js route in src/app/api/cards/route.ts is thin wiring over it), so it
 * is tested offline (tests/cards-api.test.ts). It holds no card logic: the engine's live-cards graph
 * decides every card. It turns the engine's result into a VIEW (contracts.ts CardsViewSchema) and
 * refuses, never trims, a result that does not fit it. Every body is parsed with CardsViewSchema
 * before it is returned (B5).
 *
 * New file (new functionality): session-service.ts is scribe-only (its runtime type, replies and
 * error map belong to scribe sessions); the cards panel needs its own.
 */
import { ZodError } from "zod";
import { LiveCardsResultSchema, type LiveCardsParsedInput } from "@vc/engine/cards/schemas";
import { CardsRequestSchema, CardsViewSchema, type CardsView } from "./contracts";
import type { Reply } from "./session-service";

/** What apps/web/demo/seed.ts (demo) implements. The live runtime has no cards path (B25.9). */
export interface CardsRuntime {
  /** What comes back is untrusted until LiveCardsResultSchema parses it (the view is built from the parse). */
  liveCards?(input: LiveCardsParsedInput): Promise<unknown>;
}

function issuesOf(err: ZodError): string[] {
  return err.issues.map((i) => `${i.path.length > 0 ? i.path.join(".") : "(body)"}: ${i.message}`);
}

/** Errors come from other bundled copies of @vc/db, @vc/providers and the DOM, so they are checked by name. */
function errorName(err: unknown): string | undefined {
  const name = (err as { name?: unknown } | null)?.name;
  return typeof name === "string" ? name : undefined;
}

function reply(status: number, body: CardsView): Reply<CardsView> {
  return { status, body: CardsViewSchema.parse(body) };
}
const unavailable = () => reply(503, { state: "cards_unavailable" });
const refusedConsent = () => reply(403, { state: "consent_required" });

/** The engine's result as a view, or `null` when it does not fit (the caller refuses it whole). */
function toView(raw: unknown): Reply<CardsView> | null {
  const parsed = LiveCardsResultSchema.safeParse(raw);
  if (!parsed.success) return null;
  const result = parsed.data;
  if (result.status === "refused") return refusedConsent();
  if (result.status === "escalated") {
    // Only the level and the flagged turn leave the server: `message` and `matched` are dropped here.
    return reply(200, { state: "escalated", level: result.escalation.level, turnId: result.escalation.turnId });
  }
  if (result.status !== "ok") return null; // ai_unavailable and planner_failed: no card is shown (B25.5)
  const view = CardsViewSchema.safeParse({
    state: "cards",
    status: "ok",
    cards: result.cards,
    held: result.held,
    suppressedByQuiet: result.suppressedByQuiet,
    droppedCount: result.droppedCount,
    knowledge: result.knowledge,
    quiet: result.quiet,
    preBrief: result.preBrief,
  });
  return view.success ? reply(200, view.data) : null;
}

export async function requestCards(rt: CardsRuntime, rawBody: unknown): Promise<Reply<CardsView>> {
  const parsed = CardsRequestSchema.safeParse(rawBody);
  if (!parsed.success) return reply(400, { state: "invalid", issues: issuesOf(parsed.error) });
  if (typeof rt.liveCards !== "function") return unavailable();
  let result: unknown;
  try {
    result = await rt.liveCards(parsed.data);
  } catch (err) {
    const name = errorName(err);
    if (name === "ConsentRequiredError") return refusedConsent();
    if (name === "ProviderAuthorizationRefusedError" || name === "StudentFencedError") return reply(403, { state: "authorization_refused" });
    if (name === "AbortError" || name === "AiUnavailableError") return unavailable();
    throw err; // an unknown error is a genuine 500; nothing of it goes into a body
  }
  return toView(result) ?? unavailable();
}
