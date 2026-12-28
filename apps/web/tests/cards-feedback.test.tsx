/**
 * T-050 (28 Dec): the thumbs on a live card. The panel shows "saved" only after the server confirmed, says plainly when saving failed,
 * and shows the saved thumb after a reload. Static markup and a controller driven with fake promises (apps/web has no DOM setup).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { CardsPanel, ThumbsLoadLine, createFeedbackController, createThumbsLoader, loadCardFeedback, sendCardFeedback, type FeedbackEntry } from "../src/components/CardsPanel";
import { requestCardFeedback, requestCardFeedbackList } from "../src/server/cards-service";
import * as localeLabels from "../src/components/labels";
import * as seed from "../demo/seed";
import { POST as feedbackPost, GET as feedbackGet } from "../src/app/api/cards/feedback/route";
import { setRuntimeForTests } from "../src/server/runtime";

type Dict = { labels: Record<string, string> };
const dict = (l: "en" | "hi"): Dict => (localeLabels as unknown as { getDictionary(l: "en" | "hi"): Dict }).getDictionary(l);

const SRC = { type: "transcript", id: "t1", quote: "computer science" };
const card = (id: string, type: string, prompt: string) => ({ id, type, prompt, sources: [SRC], confidence: 0.7 });
const PRE_BRIEF = { knownFacts: [], openQuestions: [], doNotAsk: [] };
const VIEW = { state: "cards", status: "ok", cards: [card("card_w", "widen", "Has the student looked at Ireland too?"), card("card_c", "compare", "Compare option a with option b")], held: 0, suppressedByQuiet: 0, droppedCount: 0, knowledge: "ok", quiet: false, preBrief: PRE_BRIEF };
const REQUEST = { sessionId: "demo-s1", studentId: "demo-student-5", quiet: false, turns: [{ turnId: "t1", speaker: "student" as const, lang: "en", text: "I like computer science.", translatedText: "I like computer science.", ts: 1 }] };
const html = (initialFeedback?: Record<string, FeedbackEntry>, locale: "en" | "hi" = "en") =>
  renderToStaticMarkup(<CardsPanel request={REQUEST} initialView={VIEW} initialLocale={locale} thumbsEnabled {...(initialFeedback ? { initialFeedback } : {})} />);
const button = (out: string, testid: string) => out.match(new RegExp(`<button[^>]*data-testid="${testid}"[^>]*>`))?.[0] ?? "";

test("each card has two quiet buttons with aria-pressed; nothing says saved before a press", () => {
  const out = html();
  for (const id of ["card_w", "card_c"]) {
    for (const which of ["up", "down"]) {
      const b = button(out, `thumb-${which}-${id}`);
      assert.ok(b.includes('aria-pressed="false"'), `${which} ${id}: ${b}`);
      assert.ok(b.includes('type="button"'));
    }
  }
  assert.equal((out.match(/<button/g) ?? []).length, 1 + 4, "refresh plus two per card");
  assert.equal(out.includes(dict("en").labels.thumbSaved!), false);
});

test("after a reload the saved thumb is shown as pressed (en and hi)", () => {
  for (const locale of ["en", "hi"] as const) {
    const out = html({ card_w: { value: "down", status: "idle" } }, locale);
    assert.ok(button(out, "thumb-down-card_w").includes('aria-pressed="true"'));
    assert.ok(button(out, "thumb-up-card_w").includes('aria-pressed="false"'));
    assert.ok(button(out, "thumb-up-card_c").includes('aria-pressed="false"'));
    assert.match(out, new RegExp(dict(locale).labels.thumbDown!));
  }
});

test("saved text appears only for a confirmed press; failed text for a failed one", () => {
  const d = dict("en").labels;
  const saved = html({ card_w: { value: "up", status: "saved" } });
  assert.ok(saved.includes(`>${d.thumbSaved}<`));
  const failed = html({ card_w: { value: null, status: "failed" } });
  assert.ok(failed.includes(`>${d.thumbFailed}<`));
  assert.equal(failed.includes(`>${d.thumbSaved}<`), false);
  assert.ok(button(failed, "thumb-up-card_w").includes('aria-pressed="false"'), "a failed press is not shown as pressed");
});

function drive(send: (cardId: string, cardKind: string, action: string) => Promise<"saved" | "removed" | "failed">) {
  const state: Record<string, FeedbackEntry> = {};
  const history: string[] = [];
  const c = createFeedbackController(send as never, { set: (id, e) => { state[id] = e; history.push(`${id}:${e.value}:${e.status}`); } });
  return { c, state, history };
}

test("a press is 'saving' first and 'saved' only after the server confirmed; the thumb is pressed only once confirmed", async () => {
  let release!: (v: "saved") => void;
  const { c, state, history } = drive(() => new Promise((r) => { release = r as never; }));
  const p = c.press("card_w", "widen", "up");
  assert.deepEqual(state.card_w, { value: null, status: "saving" }, "not pressed, not saved yet");
  release("saved");
  await p;
  assert.deepEqual(state.card_w, { value: "up", status: "saved" });
  assert.deepEqual(history, ["card_w:null:saving", "card_w:up:saved"]);
});

test("a failed save never shows saved and keeps the old confirmed value", async () => {
  const results: ("saved" | "failed")[] = ["saved", "failed"];
  const { c, state } = drive(async () => results.shift()!);
  await c.press("card_w", "widen", "up");
  await c.press("card_w", "widen", "down");
  assert.deepEqual(state.card_w, { value: "up", status: "failed" });
});

test("pressing the pressed thumb again removes it; a second press while saving is ignored", async () => {
  const sent: string[] = [];
  let release!: (v: "saved" | "removed") => void;
  const { c, state } = drive((id, kind, action) => { sent.push(action); return new Promise((r) => { release = r as never; }); });
  const first = c.press("card_w", "widen", "up");
  void c.press("card_w", "widen", "down");
  assert.deepEqual(sent, ["up"], "the second press during saving sent nothing");
  release("saved");
  await first;
  const second = c.press("card_w", "widen", "up");
  assert.deepEqual(sent, ["up", "remove"]);
  release("removed");
  await second;
  assert.deepEqual(state.card_w, { value: null, status: "removed" }, "taking a rating back never says Saved");
});

test("the status line under a removed rating says it was removed, in both languages", () => {
  for (const l of ["en", "hi"] as const) {
    const out = renderToStaticMarkup(<CardsPanel request={REQUEST} initialView={VIEW} initialLocale={l} thumbsEnabled initialFeedback={{ card_w: { value: null, status: "removed" } }} />);
    const line = out.match(/data-testid="thumb-status-card_w"[^>]*>([^<]*)</)?.[1];
    assert.equal(line, dict(l).labels.thumbRemoved);
    assert.notEqual(line, dict(l).labels.thumbSaved);
  }
});

test("a failed read of the saved thumbs can be tried again; the message goes away once it works", async () => {
  const replies: (Record<string, "up" | "down"> | null | Error)[] = [null, new Error("down"), { card_w: "up" }];
  const states: string[] = [];
  const hydrated: unknown[] = [];
  let calls = 0;
  const loader = createThumbsLoader(async () => { calls++; const r = replies.shift()!; if (r instanceof Error) throw r; return r; }, { hydrate: (s) => { hydrated.push(s); }, setState: (s) => { states.push(s); } });
  await loader.run();
  assert.deepEqual(states, ["loading", "failed"]);
  const second = loader.run();
  void loader.run();
  await second;
  assert.equal(calls, 2, "a press while it is loading sends nothing");
  await loader.run();
  assert.deepEqual(states, ["loading", "failed", "retrying", "failed", "retrying", "loaded"]);
  assert.deepEqual(hydrated, [{ card_w: "up" }]);
});

test("a loader stopped while reading (another session) changes nothing", async () => {
  let release!: (v: Record<string, "up">) => void;
  const seen: unknown[] = [];
  const loader = createThumbsLoader(() => new Promise((r) => { release = r; }), { hydrate: (s) => { seen.push(s); }, setState: (s) => { seen.push(s); } });
  const p = loader.run();
  loader.stop();
  release({ card_w: "up" });
  await p;
  assert.deepEqual(seen, ["loading"]);
});

test("the load line: text and button after a failure, button kept (not pressable) while retrying, neither otherwise", () => {
  const line = (state: "loading" | "loaded" | "failed" | "retrying") => renderToStaticMarkup(<ThumbsLoadLine state={state} d={dict("en") as never} onRetry={() => {}} />);
  assert.ok(line("failed").includes(dict("en").labels.thumbsLoadFailed!) && line("failed").includes('aria-disabled="false"'));
  assert.ok(line("retrying").includes('aria-disabled="true"') && !line("retrying").includes(dict("en").labels.thumbsLoadFailed!));
  for (const s of ["loading", "loaded"] as const) assert.equal(line(s).includes("<button"), false, s);
});

test("hydrate fills saved thumbs without overwriting a card the counsellor already touched", async () => {
  const { c, state } = drive(async () => "saved");
  await c.press("card_c", "compare", "down");
  c.hydrate({ card_w: "down", card_c: "up" });
  assert.deepEqual(state.card_w, { value: "down", status: "idle" });
  assert.deepEqual(state.card_c, { value: "down", status: "saved" });
});

test("sendCardFeedback and loadCardFeedback: only a parsed saved/removed reply counts; anything else is failed or null", async () => {
  const reply = (status: number, body: unknown) => (async () => ({ ok: status < 300, status, json: async () => body }) as Response) as typeof fetch;
  assert.equal(await sendCardFeedback(reply(200, { state: "saved" }), REQUEST, "card_w", "widen", "up"), "saved");
  assert.equal(await sendCardFeedback(reply(200, { state: "removed" }), REQUEST, "card_w", "widen", "remove"), "removed");
  assert.equal(await sendCardFeedback(reply(200, { state: "saved" }), REQUEST, "card_w", "widen", "remove"), "failed", "a reply that does not match the press");
  assert.equal(await sendCardFeedback(reply(503, { state: "failed" }), REQUEST, "card_w", "widen", "up"), "failed");
  assert.equal(await sendCardFeedback(reply(200, { oops: 1 }), REQUEST, "card_w", "widen", "up"), "failed");
  assert.equal(await sendCardFeedback((async () => { throw new Error("offline"); }) as typeof fetch, REQUEST, "card_w", "widen", "up"), "failed");
  assert.deepEqual(await loadCardFeedback(reply(200, { state: "ok", feedback: [{ cardId: "card_w", value: "up" }] }), REQUEST), { card_w: "up" });
  assert.equal(await loadCardFeedback(reply(503, { state: "failed" }), REQUEST), null);
});

test("service: the runtime's confirmed reply is passed on; no writer, a throw, or a wrong reply is failed (never saved)", async () => {
  const body = { studentId: "s1", sessionId: "x1", cardId: "card_w", cardKind: "widen", action: "up" };
  assert.deepEqual((await requestCardFeedback({ cardFeedback: async () => ({ status: "saved" }) }, body)).body, { state: "saved" });
  assert.deepEqual((await requestCardFeedback({ cardFeedback: async () => ({ status: "removed" }) }, { ...body, action: "remove" })).body, { state: "removed" });
  for (const rt of [{}, { cardFeedback: async () => { throw new Error("db"); } }, { cardFeedback: async () => ({ status: "removed" }) }, { cardFeedback: async () => null }]) {
    const res = await requestCardFeedback(rt, body);
    assert.deepEqual(res.body, { state: "failed" });
    assert.notEqual(res.status, 200);
  }
  const consent = await requestCardFeedback({ cardFeedback: async () => { throw Object.assign(new Error("x"), { name: "ConsentRequiredError" }); } }, body);
  assert.equal(consent.status, 403);
  for (const bad of [{ ...body, cardKind: "x" }, { ...body, counsellorId: "other" }, { ...body, action: "love" }, null]) {
    assert.equal((await requestCardFeedback({ cardFeedback: async () => ({ status: "saved" }) }, bad)).status, 400);
  }
  const list = await requestCardFeedbackList({ listCardFeedback: async () => [{ cardId: "card_w", value: "up", reason: "unclear", counsellorId: "c1" }] }, { studentId: "s1", sessionId: "x1" });
  assert.deepEqual(list.body, { state: "ok", feedback: [{ cardId: "card_w", value: "up" }] }, "only card id and value leave the service");
  assert.equal((await requestCardFeedbackList({}, { studentId: "s1", sessionId: "x1" })).status, 503);
  assert.equal((await requestCardFeedbackList({ listCardFeedback: async () => "nope" }, { studentId: "s1", sessionId: "x1" })).status, 502);
});

test("new labels exist in both dictionaries, hi is Devanagari, short, no full stop", () => {
  for (const key of ["thumbGroup", "thumbUp", "thumbDown", "thumbSaving", "thumbSaved", "thumbRemoved", "thumbFailed", "thumbsLoadFailed", "thumbsRetry"]) {
    for (const l of ["en", "hi"] as const) {
      const t = dict(l).labels[key];
      assert.ok(t && t.split(/\s+/).length <= 6 && !/[.!]$/.test(t), `${l}.${key}`);
      if (l === "hi") assert.match(t!, /[ऀ-ॿ]/);
    }
  }
});

test("without a counsellor identity on the server the panel shows no thumbs and reads nothing", () => {
  const out = renderToStaticMarkup(<CardsPanel request={REQUEST} initialView={VIEW} />);
  assert.equal((out.match(/<button/g) ?? []).length, 1, "only refresh");
  assert.equal(out.includes("thumb-"), false);
  assert.equal(out.includes("thumbs-load-failed"), false);
});

test("the load-failed line is always mounted (empty) so a screen reader announces it when it fills", () => {
  const out = html();
  const el = out.match(/<p[^>]*data-testid="thumbs-load-failed"[^>]*>[^<]*<\/p>/)?.[0] ?? "";
  assert.ok(el.includes('role="status"'), el);
  assert.equal(el.includes(dict("en").labels.thumbsLoadFailed!), false, "empty until a load fails");
});

test("demo runtime: the thumb is saved under the server's demo counsellor, never one from the request; it reads back; it is in the db", async () => {
  const rt = (await seed.createDemoRuntime()) as Awaited<ReturnType<typeof seed.createDemoRuntime>> & { cardFeedback?: (i: never) => Promise<unknown>; listCardFeedback?: (i: never) => Promise<unknown> };
  assert.equal(typeof rt.cardFeedback, "function");
  assert.equal(typeof rt.listCardFeedback, "function");
  setRuntimeForTests(rt as never);
  const ids = { studentId: rt.liveDemo.studentId, sessionId: rt.liveDemo.sessionId };
  const body = { ...ids, cardId: "card_w", cardKind: "widen", action: "up" };
  const post = (b: unknown) => feedbackPost(new Request("http://x/api/cards/feedback", { method: "POST", body: JSON.stringify(b) }));
  const ok = await post(body);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { state: "saved" });
  assert.equal((await post({ ...body, counsellorId: "someone-else" })).status, 400, "no counsellor id from the body");
  const list = await feedbackGet(new Request(`http://x/api/cards/feedback?studentId=${ids.studentId}&sessionId=${ids.sessionId}`));
  assert.deepEqual(await list.json(), { state: "ok", feedback: [{ cardId: "card_w", value: "up" }] });
  assert.equal(JSON.stringify(await (await feedbackGet(new Request(`http://x/api/cards/feedback?studentId=${ids.studentId}&sessionId=${ids.sessionId}`))).json()).includes("counsellor"), false);
  const removed = await post({ ...body, action: "remove" });
  assert.deepEqual(await removed.json(), { state: "removed" });
});

test("a runtime with no feedback writer answers failed (the page then shows no thumbs)", async () => {
  setRuntimeForTests({ mode: "live" } as never);
  const res = await feedbackPost(new Request("http://x/api/cards/feedback", { method: "POST", body: JSON.stringify({ studentId: "s1", sessionId: "x1", cardId: "card_w", cardKind: "widen", action: "up" }) }));
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { state: "failed" });
});
