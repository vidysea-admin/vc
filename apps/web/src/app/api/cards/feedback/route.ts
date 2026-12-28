/**
 * T-050: the thumbs on a live card. POST saves, replaces or removes one; GET returns the counsellor's saved thumbs for a session.
 * Thin wiring over src/server/cards-service.ts (Zod in and out). Every response is `no-store`.
 */
import { requestCardFeedback, requestCardFeedbackList } from "../../../../server/cards-service";
import { getRuntime } from "../../../../server/runtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "cache-control": "no-store" };

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ state: "failed" }, { status: 400, headers: noStore });
  }
  const reply = await requestCardFeedback(await getRuntime(), body);
  return Response.json(reply.body, { status: reply.status, headers: noStore });
}

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const reply = await requestCardFeedbackList(await getRuntime(), { studentId: q.get("studentId"), sessionId: q.get("sessionId") });
  return Response.json(reply.body, { status: reply.status, headers: noStore });
}
