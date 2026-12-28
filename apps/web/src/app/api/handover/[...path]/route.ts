/** handover (28 Dec): thin Next wiring over _lib/proxy.ts. */
import { defaultHandoverProxyDeps, handoverProxy } from "../../../handover/_lib/proxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ path: string[] }> };
const handle = async (req: Request, ctx: Ctx) => handoverProxy(req, (await ctx.params).path, defaultHandoverProxyDeps());
export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const PUT = handle;
export const PATCH = handle;
