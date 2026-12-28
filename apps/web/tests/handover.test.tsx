/**
 * handover (28 Dec): the counsellor inbox. Static renders show what a counsellor sees (list, detail, empty, error, safe reply text);
 * the client and the same-origin proxy run against fake fetches. No network, no database, no token of any real person.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createHandoverClient, type HandoverSummaryView } from "../src/app/handover/_lib/client";
import { handoverProxy, HANDOVER_UPSTREAM_ENV } from "../src/app/handover/_lib/proxy";
import { InboxList, RequestDetail, formatWaiting } from "../src/app/handover/_components/HandoverInbox";

const item = (over: Record<string, unknown> = {}): HandoverSummaryView => ({
  requestId: "r-1", studentId: "s-1", status: "sent" as const, createdAt: "2026-12-28T10:00:00.000Z", updatedAt: "2026-12-28T10:00:00.000Z",
  waitingMinutes: 95, excerpt: "Which country is good for nursing?", hasReply: false, ...over,
});

test("list: shows status, waiting time and the excerpt for each request", () => {
  const html = renderToStaticMarkup(<InboxList items={[item(), item({ requestId: "r-2", status: "replied", hasReply: true, waitingMinutes: undefined })]} onOpen={() => undefined} />);
  assert.match(html, /Which country is good for nursing\?/);
  assert.match(html, /Waiting 1 h 35 min/);
  assert.match(html, /sent/);
  assert.match(html, /replied/);
  assert.equal((html.match(/data-testid="handover-row"/g) ?? []).length, 2);
});

test("list: empty state says there is nothing waiting", () => {
  const html = renderToStaticMarkup(<InboxList items={[]} onOpen={() => undefined} />);
  assert.match(html, /No requests yet/);
});

test("waiting time is plain: minutes, then hours, then days", () => {
  assert.equal(formatWaiting(4), "Waiting 4 min");
  assert.equal(formatWaiting(95), "Waiting 1 h 35 min");
  assert.equal(formatWaiting(60 * 49), "Waiting 2 days");
});

test("detail: shared parts are listed, a reply box shows only while a reply is allowed, text is escaped", () => {
  const detail = {
    ...item({ status: "seen" }),
    lang: "en",
    parts: [{ key: "question", value: "<script>alert(1)</script> help me" }, { key: "goal", value: "Become a nurse" }],
    history: [{ to: "sent", at: "2026-12-28T10:00:00.000Z", role: "student" }],
  };
  const html = renderToStaticMarkup(<RequestDetail request={detail as never} busy={false} onReply={() => undefined} onClose={() => undefined} onBack={() => undefined} />);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /Become a nurse/);
  assert.match(html, /data-testid="handover-reply-box"/);
  const replied = renderToStaticMarkup(<RequestDetail request={{ ...detail, status: "replied", reply: { text: "Hello <b>there</b>", at: "2026-12-28T11:00:00.000Z" } } as never} busy={false} onReply={() => undefined} onClose={() => undefined} onBack={() => undefined} />);
  assert.doesNotMatch(replied, /data-testid="handover-reply-box"/);
  assert.match(replied, /Hello &lt;b&gt;there&lt;\/b&gt;/);
  assert.match(replied, /data-testid="handover-close"/);
  const closed = renderToStaticMarkup(<RequestDetail request={{ ...detail, status: "closed" } as never} busy={false} onReply={() => undefined} onClose={() => undefined} onBack={() => undefined} />);
  assert.doesNotMatch(closed, /data-testid="handover-close"/);
});

test("client: list, detail, reply and close go to the proxy with the bearer, and answers are mapped", async () => {
  const seen: { url: string; method: string; auth: string | null; body: string | null }[] = [];
  const fake: typeof fetch = async (url, init) => {
    seen.push({ url: String(url), method: init?.method ?? "GET", auth: new Headers(init?.headers).get("authorization"), body: (init?.body as string) ?? null });
    return new Response(JSON.stringify({ requests: [item()], nextCursor: null }), { status: 200 });
  };
  const c = createHandoverClient({ fetch: fake, token: "tok.en.value" });
  const res = await c.list({ status: "sent", limit: 20 });
  assert.equal(res.ok, true);
  assert.equal(seen[0]!.url, "/api/handover/requests?status=sent&limit=20");
  assert.equal(seen[0]!.auth, "Bearer tok.en.value");
  await c.reply("r-1", "Thanks for writing.");
  assert.equal(seen[1]!.url, "/api/handover/requests/r-1/reply");
  assert.equal(seen[1]!.method, "POST");
  assert.deepEqual(JSON.parse(seen[1]!.body!), { text: "Thanks for writing." });
  await c.close("r-1");
  assert.equal(seen[2]!.url, "/api/handover/requests/r-1/close");
  await c.seen("r-1");
  assert.equal(seen[3]!.url, "/api/handover/requests/r-1/seen");
});

test("client: errors become fixed reasons, never raw upstream text", async () => {
  const mk = (status: number, body: unknown) => createHandoverClient({ fetch: async () => new Response(JSON.stringify(body), { status }), token: "t" });
  assert.deepEqual(await mk(401, { error: "unauthorized" }).list({}), { ok: false, reason: "unauthorized" });
  assert.deepEqual(await mk(403, {}).list({}), { ok: false, reason: "forbidden" });
  assert.deepEqual(await mk(404, { error: "not_available" }).list({}), { ok: false, reason: "not_available" });
  assert.deepEqual(await mk(404, { error: "not_found" }).detail("r-1"), { ok: false, reason: "not_found" });
  assert.deepEqual(await mk(409, { error: "not_allowed_now", status: "closed" }).reply("r-1", "x"), { ok: false, reason: "not_allowed_now" });
  assert.deepEqual(await mk(400, { error: "invalid_request" }).reply("r-1", ""), { ok: false, reason: "invalid" });
  assert.deepEqual(await mk(500, { error: "SECRET stack" }).list({}), { ok: false, reason: "down" });
  const thrown = createHandoverClient({ fetch: async () => { throw new Error("boom"); }, token: "t" });
  assert.deepEqual(await thrown.list({}), { ok: false, reason: "down" });
});

test("client: an id that is not a plain segment is refused before any call", async () => {
  let calls = 0;
  const c = createHandoverClient({ fetch: async () => { calls++; return new Response("{}"); }, token: "t" });
  assert.deepEqual(await c.detail("../admin"), { ok: false, reason: "invalid" });
  assert.equal(calls, 0);
});

test("proxy: forwards only the known counsellor shapes, with the bearer, to the configured api", async () => {
  const seen: { url: string; method: string; auth: string | null }[] = [];
  const deps = { upstreamBase: "https://api.example.test", fetch: (async (url: unknown, init?: RequestInit) => {
    seen.push({ url: String(url), method: init?.method ?? "GET", auth: new Headers(init?.headers).get("authorization") });
    return new Response('{"requests":[]}', { status: 200 });
  }) as typeof fetch };
  const ask = (path: string[], method = "GET", search = "", auth: string | null = "Bearer abc.def.ghi", body?: string) =>
    handoverProxy(new Request(`http://web.test/api/handover/${path.join("/")}${search}`, { method, headers: auth ? { authorization: auth, "content-type": "application/json" } : {}, body }), path, deps);
  assert.equal((await ask(["requests"], "GET", "?status=sent&limit=5&evil=1")).status, 200);
  assert.equal(seen[0]!.url, "https://api.example.test/v1/handover/requests?status=sent&limit=5", "unknown query keys are dropped");
  assert.equal(seen[0]!.auth, "Bearer abc.def.ghi");
  assert.equal((await ask(["requests", "r-1", "reply"], "POST", "", "Bearer abc.def.ghi", '{"text":"hi"}')).status, 200);
  assert.equal(seen[1]!.url, "https://api.example.test/v1/handover/requests/r-1/reply");
  const n = seen.length;
  assert.equal((await ask(["requests", "r-1", "delete"], "POST")).status, 404);
  assert.equal((await ask(["admin", "api"], "GET")).status, 404);
  assert.equal((await ask(["requests", "..", "x"], "GET")).status, 404);
  assert.equal((await ask(["requests"], "DELETE")).status, 405);
  assert.equal((await ask(["requests"], "GET", "", null)).status, 401);
  assert.equal((await ask(["requests"], "GET", "", "Basic abc")).status, 401);
  assert.equal(seen.length, n, "none of the refused calls reached the api");
});

test("proxy: not configured and upstream down give fixed codes", async () => {
  const req = () => new Request("http://web.test/api/handover/requests", { headers: { authorization: "Bearer abc.def.ghi" } });
  const off = await handoverProxy(req(), ["requests"], { upstreamBase: undefined, fetch });
  assert.equal(off.status, 503);
  assert.equal(HANDOVER_UPSTREAM_ENV, "VC_API_URL");
  const down = await handoverProxy(req(), ["requests"], { upstreamBase: "https://api.example.test", fetch: async () => { throw new Error("secret detail"); } });
  assert.equal(down.status, 503);
  assert.doesNotMatch(await down.text(), /secret detail/);
});
