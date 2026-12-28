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
    history: [{ status: "sent", at: "2026-12-28T10:00:00.000Z", role: "student" }],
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

// 28 Dec fix round
import { HandoverInbox, partLabel } from "../src/app/handover/_components/HandoverInbox";

test("list: an urgent request is tagged Urgent; part keys read as plain labels", () => {
  const html = renderToStaticMarkup(<InboxList items={[item({ urgent: true })]} onOpen={() => undefined} />);
  assert.match(html, /Urgent/);
  assert.equal(partLabel("point_1"), "Point 1");
  assert.equal(partLabel("countries"), "Countries");
  const detail = { ...item({ status: "seen" }), lang: "en", parts: [{ key: "point_2", value: "budget: 20 lakh" }], history: [] };
  const d = renderToStaticMarkup(<RequestDetail request={detail as never} busy={false} onReply={() => undefined} onClose={() => undefined} onBack={() => undefined} />);
  assert.match(d, /Point 2/);
  assert.doesNotMatch(d, /point_2/);
});

test("inbox: the first render says Loading inside one polite live region", () => {
  const html = renderToStaticMarkup(<HandoverInbox />);
  assert.match(html, /Loading/);
  assert.equal((html.match(/aria-live="polite"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /role="alert"/);
});

test("proxy: a body is counted in bytes (Hindi is 3 bytes a letter) and content-length is checked first", async () => {
  let calls = 0;
  const deps = { upstreamBase: "https://api.example.test", fetch: (async () => { calls++; return new Response("{}", { status: 200 }); }) as typeof fetch };
  const post = (body: string, headers: Record<string, string> = {}) =>
    handoverProxy(new Request("http://web.test/api/handover/requests/r-1/reply", { method: "POST", headers: { authorization: "Bearer abc.def.ghi", ...headers }, body }), ["requests", "r-1", "reply"], deps);
  const hindi = "क".repeat(3000); // 3000 characters, 9000 bytes
  assert.ok(hindi.length < 8 * 1024);
  assert.equal((await post(JSON.stringify({ text: hindi }))).status, 413);
  assert.equal(calls, 0);
  assert.equal((await post("{}", { "content-length": "99999" })).status, 413);
  assert.equal(calls, 0);
  assert.equal((await post(JSON.stringify({ text: "क".repeat(500) }))).status, 200);
});

test("proxy: an upstream body passes on 2xx or a known error code; anything else becomes a fixed error", async () => {
  const via = (status: number, body: string) =>
    handoverProxy(new Request("http://web.test/api/handover/requests", { headers: { authorization: "Bearer abc.def.ghi" } }), ["requests"], { upstreamBase: "https://api.example.test", fetch: (async () => new Response(body, { status })) as typeof fetch });
  assert.equal(await (await via(200, '{"requests":[]}')).text(), '{"requests":[]}');
  const known = await via(409, '{"error":"not_allowed_now","status":"closed","leak":"stack"}');
  assert.equal(known.status, 409);
  assert.doesNotMatch(await known.text(), /stack/);
  const odd = await via(500, '{"error":"Mongo password is hunter2"}');
  assert.equal(odd.status, 502);
  assert.doesNotMatch(await odd.text(), /hunter2/);
  const html = await via(502, "<html>upstream gateway trace</html>");
  assert.equal(html.status, 502);
  assert.doesNotMatch(await html.text(), /trace/);
});

test("a refused sign-in (401) from load, open or an action returns to the token form with the message; other failures stay where they are", async () => {
  const { failureEffect, reasonText } = await import("../src/app/handover/_components/HandoverInbox");
  assert.deepEqual(failureEffect("unauthorized"), { message: reasonText("unauthorized"), backToSignIn: true });
  for (const r of ["forbidden", "not_found", "not_allowed_now", "invalid", "down", "not_available"] as const) assert.equal(failureEffect(r).backToSignIn, false, r);
  // the client turns a 401 from a reply or a close into that same reason
  const c = createHandoverClient({ fetch: async () => new Response("{}", { status: 401 }), token: "t" });
  assert.deepEqual(await c.reply("r-1", "hi"), { ok: false, reason: "unauthorized" });
  assert.deepEqual(await c.close("r-1"), { ok: false, reason: "unauthorized" });
  assert.deepEqual(await c.seen("r-1"), { ok: false, reason: "unauthorized" });
});

test("detail: later urgent additions are listed with their date, as text", () => {
  const detail = { ...item({ status: "sent", urgent: true }), lang: "en", parts: [{ key: "question", value: "q" }], history: [], additions: [{ at: "2026-12-28T12:00:00.000Z", parts: [{ key: "question", value: "<b>new</b> words" }] }] };
  const html = renderToStaticMarkup(<RequestDetail request={detail as never} busy={false} onReply={() => undefined} onClose={() => undefined} onBack={() => undefined} />);
  assert.match(html, /Added later/);
  assert.match(html, /2026-12-28/);
  assert.match(html, /&lt;b&gt;new&lt;\/b&gt; words/);
});
