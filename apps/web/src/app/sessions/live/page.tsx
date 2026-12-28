import { cookies } from "next/headers";
import { CardsPanel } from "../../../components/CardsPanel";
import { normalizeUiLocale, UI_LOCALE_COOKIE } from "../../../components/labels";
import { requestCards } from "../../../server/cards-service";
import { getRuntime } from "../../../server/runtime";

export const dynamic = "force-dynamic";

/**
 * T-072 (B25): the counsellor reference screen over the demo's synthetic live window. The first view
 * comes through the same service as POST /api/cards, so the 403 and 503 states share one path; the
 * panel re-requests on refresh and on the quiet toggle. In live mode there is no demo window and no
 * cards path, so the panel shows "Cards unavailable" and reads nothing. Not the production UI (B21).
 *
 * New file (new functionality): no existing route is /sessions/live.
 */
export default async function LiveSessionPage() {
  const locale = normalizeUiLocale((await cookies()).get(UI_LOCALE_COOKIE)?.value);
  const rt = await getRuntime();
  const request = rt.liveDemo ?? null;
  const view = request ? (await requestCards(rt, request)).body : ({ state: "cards_unavailable" } as const);
  // Thumbs only when the server has a counsellor identity and a writer (the demo runtime); the live runtime has neither.
  const thumbsEnabled = typeof rt.cardFeedback === "function" && typeof rt.listCardFeedback === "function";
  return <CardsPanel request={request} initialView={view} initialLocale={locale} thumbsEnabled={thumbsEnabled} />;
}
