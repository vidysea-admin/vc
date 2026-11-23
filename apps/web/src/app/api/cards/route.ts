/**
 * T-072 (B25): POST the recent live window, get the counsellor reference screen's cards view.
 * Thin wiring over src/server/cards-service.ts (Zod in and out, B5). Next.js route handler only.
 * Every response, success and error, is `no-store`.
 */
import { requestCards } from "../../../server/cards-service";
import { getRuntime } from "../../../server/runtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "cache-control": "no-store" };

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ state: "invalid", issues: ["(body): not valid JSON"] }, { status: 400, headers: noStore });
  }
  const reply = await requestCards(await getRuntime(), body);
  return Response.json(reply.body, { status: reply.status, headers: noStore });
}
