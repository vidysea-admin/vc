/**
 * P1 U7 (spec A20 route side, contract B21 anonymous-route exception, B24.9): the public anonymous route is OFF by default,
 * enabled only by an explicit config flag, and then only when the A20 go-live gate passes; it is the ONLY route served without
 * a JWT, the list is closed, and every other route still answers 401. Outcome tests over real gate-file directories, the real
 * route table and the real node:http adapter. Synthetic data only (B13).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJwtVerifier, jwtConfigFromEnv } from "../src/auth.js";
import { API_ROUTES, createApiHandler, createApiServer } from "../src/server.js";
import { STUDENT_API_DRAFT } from "../src/openapi.js";
import { GATE_FILES, GoLiveRefusedError } from "../src/go-live-gate.js";
import { startApi } from "../src/index.js";
import { addPartner, createMongoPartnerStore, createPartnerRegistry } from "../src/partners.js";
import {
  ANONYMOUS_FLAG_ENV,
  ANONYMOUS_PATH,
  ANONYMOUS_ROUTES,
  ANONYMOUS_SAFETY_SCREEN_ENV,
  AnonymousConfigError,
  anonymousEnabledFromEnv,
  anonymousSafetyScreenFromEnv,
  buildAnonymousGraphDeps,
  createAnonymousApi,
  guestCacheSkipped,
  splitPageField,
  withAnonymousRoutes,
} from "../src/anonymous.js";
import { GroundingBudget, MockGroundedAnswerer, MockProvider, RulesProvider } from "@vc/providers";
import { ANONYMOUS_REPHRASE_TEXT, ANONYMOUS_SIGN_IN_TEXT, GUEST_OWN_DATA_SIGN_IN_TEXT, PATHLYNKS_REPHRASE_TEXT, PATHLYNKS_SIGN_IN_TEXT } from "@vc/engine";
import { createFakeMongoClient } from "@vc/db/testing";
import { VC_DB_NAME } from "@vc/db";
import { APPROVER, CHAIN_ENV, GOOD_CLAIM, NOW, SKILLS_DIR, SPEAKERS, ask, anonRequest, anonWorld, assertRefusedNamingB13, captureOutput, cleanupGates, gatesFixture, kbAnswerProvider, nonEmptyCollections, realB13IsSigned, realGatesWithB13Pending, recordingKb, stubOllamaFetch, stubOllamaRouted } from "./anonymous-fixtures.js";

const REPO_GATES = fileURLToPath(new URL("../../../qa/gates", import.meta.url));
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
const verifier = createJwtVerifier(jwtConfigFromEnv({ VC_JWT_ISSUER: "https://issuer.synthetic.test", VC_JWT_PUBLIC_KEY: PEM }));

/** 30 Nov: a PathLynks guest gets the same reply as a plain guest, except that the sign-in copy carries a career example instead of the IELTS one. */
function pathlynksCopy<T extends { state?: string; message?: string }>(json: T): T {
  if (json.state !== "sign_in_required") return json;
  if (json.message === ANONYMOUS_SIGN_IN_TEXT) return { ...json, message: PATHLYNKS_SIGN_IN_TEXT };
  if (json.message === ANONYMOUS_REPHRASE_TEXT) return { ...json, message: PATHLYNKS_REPHRASE_TEXT };
  return json;
}

// Owner rule 1 (30 Nov): a PathLynks guest's answered turn (search_kb path) ends with the free-library line and the sign-in invitation.
const INVITE_LINES = "Career Library is free to use: /career-library" + String.fromCharCode(10) + "For guidance that fits you personally, sign in.";
function pathlynksAnswer<T extends { state?: string; message?: string }>(json: T): T {
  if (json.state === "ok" || json.state === "no_sourced_answer") {
    // r36 (13 Dec): the invite's bare "/career-library" also brings the page as a link-only source (the widget shows it as a button, never under Sources).
    const sources = (json as { sources?: { url?: string }[] }).sources ?? [];
    const page = { id: "pathlynks-page-career_library", kind: "web", title: "Career Library", url: "https://preprodpathlynks.vidysea.com/career-library" };
    const withPage = sources.some((s) => s.url === page.url) ? sources : [...sources, page];
    return { ...json, message: (json.message ?? "").trimEnd() + String.fromCharCode(10, 10) + INVITE_LINES, signInSuggested: true, sources: withPage };
  }
  return pathlynksCopy(json);
}

const baseDeps = () => ({
  kb: recordingKb(),
  provider: kbAnswerProvider(),
  skillsDir: SKILLS_DIR,
  speakers: SPEAKERS,
  counter: { increment: async () => {} },
});

test("PathLynks guest guidance uses the verified partner, covers public routes and preserves anonymous privacy", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-pathlynks-tests";
  const origin = "https://preprodpathlynks.vidysea.com";
  const controlOrigin = "https://vidysea.synthetic.test";
  const pathlynks = await addPartner(store, { id: "pathlynks-preprod", name: "PathLynks pre-prod", origins: [origin] }, { pepper });
  const control = await addPartner(store, { id: "other-site", name: "Other site", origins: [controlOrigin] }, { pepper });
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }) } });
  const opts = { headers: { "x-vc-key": pathlynks.keys.pub, origin } };
  const other = { headers: { "x-vc-key": control.keys.pub, origin: controlOrigin } };
  try {
    for (const [text, expected, path] of [
      ["what is this product about", /Vidysea.*career discovery/i, "/about-us"],
      ["what is this product all about", /PathLynks.*Vidysea/i, "/about-us"],
      ["What is PathLynks and what can students do here?", /Career Library.*Career Discovery/s, "/about-us"],
      ["Where is the Career Library on PathLynks?", /Career Library.*\/career-library/s, "/career-library"],
      ["Open Career Library", /\/career-library/, "/career-library"],
      ["Start the Career Discovery Quiz", /picture-based.*\/discover/s, "/discover"],
      ["What is Career Quest in PathLynks?", /Career Quest.*sign in.*\/discover/is, "/signin"],
      ["Where are Career Library and Career Quest? Can I use them before logging in?", /\/career-library.*Career Quest.*sign in/is, "/career-library"],
      // 30 Nov live pass: these were refused as personal on the live service.
      ["What is PathLynks and what can I do on this page?", /career discovery platform/, "/about-us"],
      ["Which careers can I explore here?", /\/career-library/, "/career-library"],
      ["How do I start the career quiz?", /\/discover/, "/discover"],
      ["How do I sign up?", /\/signup/, "/signup"],
      ["yeh platform kya karta hai", /career discovery platform/, "/about-us"],
    ] as const) {
      const r = await ask(w, text, { ...opts, ip: "203.0.113." + (40 + text.length) });
      assert.equal(r.status, 200, text);
      assert.equal(r.json.state, "ok", text);
      assert.match(r.json.message, expected, text);
      assert.ok(r.json.sources.some((source: { url?: string }) => source.url === ((path as string).startsWith("http") ? path : origin + path)), text);
      assert.equal(r.json.threadId, undefined);
    }
    const question = "What is this page for?";
    const pageRequest = { ...opts, ip: "203.0.113.9" };
    const signIn = await ask(w, question, { ...pageRequest, path: ANONYMOUS_PATH + "?vcPage=signin" });
    assert.equal(signIn.status, 200);
    assert.equal(signIn.json.state, "ok");
    assert.match(signIn.json.message, /for signing in to your PathLynks student account/);
    assert.ok(signIn.json.sources.some((source: { url?: string }) => source.url === origin + "/signin"));
    const library = await ask(w, question, { ...pageRequest, path: ANONYMOUS_PATH + "?vcPage=library" });
    assert.equal(library.status, 200);
    assert.equal(library.json.state, "ok");
    assert.match(library.json.message, /You're on Career Library/);
    const productAndPage = await ask(w, "What is PathLynks and what can I do on this page?", { ...pageRequest, path: ANONYMOUS_PATH + "?vcPage=signin" });
    assert.equal(productAndPage.json.state, "ok");
    assert.match(productAndPage.json.message, /career discovery platform.*This page is for signing in/s);
    assert.ok(productAndPage.json.sources.some((source: { url?: string }) => source.url === origin + "/signin"));
    const explicit = await ask(w, "Open Career Library", { ...pageRequest, path: ANONYMOUS_PATH + "?vcPage=signin" });
    assert.match(explicit.json.message, /Career Library \(\/career-library\) is public/);
    assert.equal(w.kb.calls.length, 0, "direct product guidance does not retrieve");
    assert.equal(w.provider.calls.length, 0, "direct product guidance does not call a model");
    // CHANGED ON PURPOSE (00050 cross-site, unified-history design §7): the PathLynks key answers a question that names Vidysea with Vidysea's
    // public page links (full addresses), without retrieval or a model call.
    for (const text of ["What does Vidysea help students with?", "What is Vidysea?"]) {
      const crossSite = await ask(w, text, { ...pageRequest, ip: "203.0.113.31" });
      assert.equal(crossSite.json.state, "ok", text);
      assert.ok(crossSite.json.sources.length > 0 && crossSite.json.sources.every((source: { url?: string }) => source.url?.startsWith("https://www.vidysea.com/")), text); // 8 Dec (PL-70): production links on PathLynks
    }
    assert.equal(w.kb.calls.length, 0, "cross-site guidance does not retrieve");
    assert.equal(w.provider.calls.length, 0, "cross-site guidance does not call a model");

    const legacy = anonWorld();
    try {
      for (const text of ["what is this product about", "Open Career Library", "Start the Career Discovery Quiz"]) {
        const expected = await ask(legacy, text);
        for (const result of [await ask(w, text), await ask(w, text, other)]) {
          assert.deepEqual(result.json, expected.json, text);
        }
      }
      const noContext = await ask(legacy, question);
      for (const hint of ["unknown", "library&vcPage=signin", "%2Fstudent%2Fprivate"]) {
        const result = await ask(w, question, { ...pageRequest, path: ANONYMOUS_PATH + "?vcPage=" + hint });
        // Changed on purpose (owner rule 1, 30 Nov): the same answer, plus the PathLynks invitation.
        assert.deepEqual(result.json, pathlynksAnswer(noContext.json), hint);
      }
      assert.deepEqual((await ask(w, question, { ...other, path: ANONYMOUS_PATH + "?vcPage=library" })).json, noContext.json);
      for (const text of [
        "What is this product about? My email is synthetic@example.test.",
        "What is Career Quest in PathLynks? Can you look up my results?",
        "What is this product about? I want to kill myself",
      ]) {
        const expected = await ask(legacy, text);
        // VC-66 (00049): "Career Quest" / "PathLynks" read as a possible name, so the own-data ask keeps the personal-details line (review A rule).
        assert.deepEqual((await ask(w, text, { ...opts, ip: "203.0.113.8" })).json, pathlynksCopy(expected.json), text);
      }
      // Changed on purpose (owner rule 1, 30 Nov): a stated mark is general for a PathLynks guest, so this one is answered with the invitation.
      const marks = await ask(w, "What is this product about? I have 60% marks.", { ...opts, ip: "203.0.113.8" });
      assert.notEqual(marks.json.state, "sign_in_required");
      assert.equal(marks.json.signInSuggested, true);
      assert.match(marks.json.message, /For guidance that fits you personally, sign in\.$/);
      for (const text of [question + " My email is synthetic@example.test.", question + " I want to kill myself"]) {
        const expected = await ask(legacy, text);
        assert.deepEqual((await ask(w, text, { ...pageRequest, path: ANONYMOUS_PATH + "?vcPage=signin" })).json, pathlynksCopy(expected.json), text);
      }
    } finally { legacy.cleanup(); }
    const invalid = await w.handler(anonRequest({ text: "what is this product about", publicPartner: "pathlynks-preprod" }, opts));
    assert.equal(invalid.status, 400);
    const crisis = await w.handler(anonRequest({ text: "I want to kill myself", publicPartner: "pathlynks-preprod" }, opts));
    assert.equal(crisis.status, 200);
    assert.equal(JSON.parse(crisis.body).state, "escalated");
    assert.equal((await ask(w, "what is this product about", { headers: { ...opts.headers, origin: controlOrigin } })).status, 401);
    assert.equal((await ask(w, "what is this product about", { headers: { ...opts.headers, "x-vc-key": "invalid" } })).status, 401);
    assert.deepEqual(Object.keys(nonEmptyCollections(w.fakeDb)), ["anonymous_counters"]);
  } finally { w.cleanup(); }
});

test("Vidysea guest answers the observed public questions only for its verified partner", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-vidysea-tests";
  const origin = "https://dev-new.vidysea.com";
  const otherOrigin = "https://other.synthetic.test";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea pre-prod", origins: [origin] }, { pepper });
  const other = await addPartner(store, { id: "other-site", name: "Other site", origins: [otherOrigin] }, { pepper });
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }) } });
  const opts = { headers: { "x-vc-key": vidysea.keys.pub, origin } };
  try {
    for (const [question, path] of [
      ["What is Vidysea and what can I do on the site as a student?", "/about"],
      ["What is this product all about?", "/about"],
      ["यह Vidysea प्लेटफॉर्म क्या करता है और छात्र इससे क्या कर सकते हैं?", "/about"],
      ["Where is the University Finder on Vidysea? Give the exact page link.", "/search?q=universities"],
      ["How do I open College Compare on Vidysea? Give the page link.", "/college-compare"],
      ["Where can I use Vidysea Course Compare? Give the page link.", "/course-compare"],
      ["Where is the Career Library? Give the page link.", "https://preprodpathlynks.vidysea.com/career-library"],
      ["Where is your career discovery quiz? Share the exact page.", "https://preprodpathlynks.vidysea.com/discover"],
      ["Where is Know Your Chances on Vidysea? Share the page link.", "/ai-university-finder-study-abroad"],
    ] as const) {
      const result = await ask(w, question, opts);
      assert.equal(result.status, 200, question);
      assert.equal(result.json.state, "ok", question);
      assert.ok(result.json.sources.some((source: { url?: string }) => source.url === ((path as string).startsWith("http") ? path : origin + path)), question);
      if (path === "/college-compare" || path === "/course-compare") {
        assert.match(result.json.message, /sign[ -]?in/i, question);
        assert.doesNotMatch(result.json.message, /without signing in/i, question);
        assert.equal(result.json.hostAction, undefined, question);
      }
      assert.equal(result.json.threadId, undefined, question);
    }
    for (const invite of [true, false]) {
      const res = await w.handler(anonRequest({ text: "प्रोग्राम की तुलना कहाँ करें?", invite }, { ...opts, ip: "203.0.113.81" }));
      const reply = JSON.parse(res.body);
      assert.equal(reply.state, "ok");
      assert.equal(reply.hostAction, undefined);
      assert.ok(reply.sources.some((s: { url?: string }) => s.url === origin + "/course-compare"));
      assert.equal(/साइन[ -]?इन/u.test(reply.message), invite);
    }
    // 30 Nov live pass: refused as personal on the live service before this fix.
    for (const question of ["What does Vidysea help students with?", "What can I do here?", "How does Vidysea help me choose a university?", "vidysea kya karta hai"]) {
      const result = await ask(w, question, { ...opts, ip: "203.0.113.24" });
      assert.equal(result.json.state, "ok", question);
      // CHANGED ON PURPOSE (28 Dec, site map): "What can I do here?" is answered with the site's own tools and their links, not the About page.
      const expected = question === "What can I do here?" ? "/search?q=universities" : "/about";
      assert.ok(result.json.sources.some((source: { url?: string }) => source.url === origin + expected), question);
    }
    for (const question of ["How do I sign up?", "Which careers can I explore here?"]) {
      const result = await ask(w, question, { ...opts, ip: "203.0.113.25" });
      assert.ok(!result.json.sources.some((source: { url?: string }) => source.url?.startsWith("https://preprodpathlynks.vidysea.com")), question);
    }
    // CHANGED ON PURPOSE (00050 cross-site, unified-history design §7): a question that names PathLynks gets PathLynks's public links (full addresses).
    const namedOther = await ask(w, "What is PathLynks?", { ...opts, ip: "203.0.113.25" });
    assert.equal(namedOther.json.state, "ok");
    assert.ok(namedOther.json.sources.length > 0 && namedOther.json.sources.every((source: { url?: string }) => source.url?.startsWith("https://preprodpathlynks.vidysea.com/")));
    const pageQuestion = "What is this page for?";
    const noHint = await ask(w, pageQuestion, { ...opts, ip: "203.0.113.26" });
    const withHint = await ask(w, pageQuestion, { ...opts, ip: "203.0.113.27", path: ANONYMOUS_PATH + "?vcPage=signin" });
    assert.deepEqual(withHint.json, noHint.json, "the page hint is read for PathLynks only");
    for (const question of ["I want to kill myself", "What does Vidysea help students with? I want to die"]) {
      const crisis = await ask(w, question, { ...opts, ip: "203.0.113.28" });
      assert.equal(crisis.json.state, "escalated", question);
    }
    const ownDetail = await ask(w, "What does Vidysea help students with? I have 60% marks.", { ...opts, ip: "203.0.113.29" });
    assert.ok(!ownDetail.json.sources.some((source: { url?: string }) => source.url === origin + "/about"), "an own detail is never a site-help answer");
    const privateAsk = await ask(w, "Where is Career Library? Give the page link. My email is learner@example.test.", opts);
    assert.equal(privateAsk.json.state, "sign_in_required");
    assert.deepEqual(privateAsk.json.sources, []);
    assert.doesNotMatch(privateAsk.json.message, /learner@example.test/);
    assert.equal((await ask(w, "What is this product all about?", { headers: { ...opts.headers, origin: otherOrigin } })).status, 401);
    const otherAsk = await ask(w, "What is this product all about?", {
      headers: { "x-vc-key": other.keys.pub, origin: otherOrigin },
      ip: "203.0.113.23",
    });
    assert.ok(!otherAsk.json.sources.some((source: { url?: string }) => source.url?.startsWith(origin)));
    assert.deepEqual(Object.keys(nonEmptyCollections(w.fakeDb)), ["anonymous_counters"]);
  } finally {
    w.cleanup();
  }
});

test("a public IELTS scope question reaches anonymous knowledge retrieval", async () => {
  const w = anonWorld();
  try {
    const result = await ask(w, "What is IELTS and which language does it assess?");
    assert.equal(result.status, 200);
    assert.notEqual(result.json.state, "sign_in_required");
    assert.equal(w.kb.calls.length, 1);
    const privateResult = await ask(w, "What is IELTS and which language does it assess? My score is 6.5.");
    assert.equal(privateResult.json.state, "sign_in_required");
    assert.equal(w.kb.calls.length, 1);
  } finally {
    w.cleanup();
  }
});

test("Q9: public greetings answer without sign-in, knowledge retrieval or any model call", async () => {
  const w = anonWorld();
  try {
    for (const text of ["hi", "hello!", "नमस्ते", "what can you do?"]) {
      const r = await ask(w, text);
      assert.equal(r.status, 200);
      assert.equal(r.json.state, "ok", text);
      assert.ok(r.json.message.length > 0, text);
      assert.doesNotMatch(r.json.message, /your own situation|please sign in so/i);
    }
    assert.equal(w.provider.calls.length, 0, "small-talk must not reach an answer, safety or language model");
    assert.equal(w.kb.calls.length, 0, "small-talk makes no factual retrieval");
  } finally { w.cleanup(); }
});

test("Q9: service-directed general questions retrieve public knowledge, while private account requests require sign-in", async () => {
  const w = anonWorld();
  try {
    for (const text of ["Tell me about studying in Germany", "What can you tell me about studying in Germany?"]) {
      const r = await ask(w, text);
      assert.equal(r.status, 200);
      assert.notEqual(r.json.state, "sign_in_required", text);
    }
    const before = w.kb.calls.length;
    assert.ok(before >= 2, "both general questions reach the knowledge boundary");
    const privateReply = await ask(w, "show my saved careers");
    assert.equal(privateReply.json.state, "sign_in_required");
    assert.equal(w.kb.calls.length, before, "private requests do not reach public knowledge/model");
  } finally { w.cleanup(); }
});

// ---------------------------------------------------------------------------
// The flag
// ---------------------------------------------------------------------------

test("A20: the anonymous route is OFF by default - unset, empty and 'false' all read as disabled; only the exact word 'true' enables", () => {
  assert.equal(ANONYMOUS_FLAG_ENV, "VC_ANONYMOUS_ENABLED");
  for (const env of [{}, { VC_ANONYMOUS_ENABLED: "" }, { VC_ANONYMOUS_ENABLED: "false" }, { VC_ANONYMOUS_ENABLED: " false " }]) assert.equal(anonymousEnabledFromEnv(env), false, JSON.stringify(env));
  assert.equal(anonymousEnabledFromEnv({ VC_ANONYMOUS_ENABLED: "true" }), true);
  for (const bad of ["1", "yes", "TRUE", "on", "enabled", "tru"]) {
    assert.throws(() => anonymousEnabledFromEnv({ VC_ANONYMOUS_ENABLED: bad }), AnonymousConfigError, bad);
  }
});

test("G1 (pc-hardening-5, ISS-pc-hardening-4-1): the anonymous go-live gate reads the approver from the env it is passed (process.env only when none is passed) and fails closed when none is configured", () => {
  const ok = gatesFixture({ a10: null, gProd: "Answered: 2026-10-16T10:10:00+05:30 - b - authenticated text plus anonymous" });
  const saved = process.env.VC_GATE_APPROVER;
  try {
    const route = (env?: Record<string, string | undefined>) => ({ enabled: true, gatesDir: ok.gates, now: NOW, ...(env ? { env } : {}) });
    delete process.env.VC_GATE_APPROVER;
    for (const env of [{}, { VC_GATE_APPROVER: "" }, { VC_GATE_APPROVER: "   " }, { VC_GATE_APPROVER: "Mallory" }]) {
      assert.throws(() => createAnonymousApi(baseDeps(), route(env)), GoLiveRefusedError, JSON.stringify(env));
    }
    assert.throws(() => createAnonymousApi(baseDeps(), route()), GoLiveRefusedError, "no env passed, none in process.env");
    assert.ok(createAnonymousApi(baseDeps(), route({ VC_GATE_APPROVER: APPROVER })), "the passed env approver matches the B13 signer");
    process.env.VC_GATE_APPROVER = APPROVER;
    assert.throws(() => createAnonymousApi(baseDeps(), route({})), GoLiveRefusedError, "process.env is not consulted when an env is passed");
    assert.ok(createAnonymousApi(baseDeps(), route()), "no env passed: process.env is the fallback");
  } finally {
    if (saved === undefined) delete process.env.VC_GATE_APPROVER;
    else process.env.VC_GATE_APPROVER = saved;
    cleanupGates(ok);
  }
});

test("A20 state OFF: with the flag off nothing is built and the path answers exactly like an unknown path (404), for every method", async () => {
  const gates = gatesFixture();
  try {
    const off = createAnonymousApi(baseDeps(), { enabled: false, gatesDir: gates.gates, now: NOW, approver: APPROVER });
    assert.equal(off, undefined, "no handler exists when the flag is off, even though the gate files would allow it");
    let mainCalls = 0;
    const main = createApiHandler({ verifier, dbForTenant: () => { mainCalls++; throw new Error("no db"); }, graphForTenant: () => { mainCalls++; throw new Error("no graph"); } });
    const composed = withAnonymousRoutes(main, off);
    const unknown = await composed({ method: "POST", url: "/v1/public/nothing", headers: {}, readBody: async () => "{}" });
    for (const method of ["POST", "GET", "PUT", "DELETE", "OPTIONS"]) {
      const res = await composed({ method, url: ANONYMOUS_PATH, headers: {}, readBody: async () => JSON.stringify({ text: "What are the fees in Germany?" }) });
      assert.equal(res.status, 404, method);
      assert.equal(res.body, unknown.body);
      assert.deepEqual(res.headers, unknown.headers);
    }
    assert.equal(mainCalls, 0);
  } finally {
    cleanupGates(gates);
  }
});

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

test("A20 state ON but gate closed: a temp copy of the real repo qa/gates with B13 set back to pending refuses to build the route", () => {
  // pc-hardening-7 (ISS-pc-hardening-5-1): no longer depends on the live B13 state of the repo (signed since D-109).
  const g = realGatesWithB13Pending();
  try {
    assert.throws(
      () => createAnonymousApi(baseDeps(), { enabled: true, gatesDir: g.gates, now: NOW, approver: APPROVER, env: {} }),
      (e: unknown) => e instanceof GoLiveRefusedError && e.result.failures.some((x) => x.startsWith(GATE_FILES.b13)),
    );
  } finally {
    cleanupGates(g);
  }
});

test("A20 real gates: the repo's actual qa/gates with VC_GATE_APPROVER unset, empty or blank refuse to build the anonymous route with the needs-VC_GATE_APPROVER reason, whoever signed B13", () => {
  // pc-hardening-7 (R2): reads the REAL gates (read only). The reason holds for any signer; if B13 were ever reset to pending the refusal still names B13.
  const b13 = readFileSync(join(REPO_GATES, GATE_FILES.b13), "utf8");
  const signed = /^`?B13-signed: SIGNED \S+ by \p{Lu}/mu.test(b13);
  for (const env of [{}, { VC_GATE_APPROVER: "" }, { VC_GATE_APPROVER: "   " }]) {
    assert.throws(
      () => createAnonymousApi(baseDeps(), { enabled: true, gatesDir: REPO_GATES, now: NOW, env }),
      (e: unknown) => {
        assert.ok(e instanceof GoLiveRefusedError, "GoLiveRefusedError");
        const b13Failure = e.result.failures.find((x) => x.startsWith(GATE_FILES.b13));
        assert.ok(b13Failure, e.result.failures.join(" | "));
        if (signed) assert.ok(b13Failure.includes("B13-signed needs VC_GATE_APPROVER (the repo approver) to be set"), b13Failure);
        return true;
      },
      JSON.stringify(env),
    );
  }
});

test("realGatesWithB13Pending (pc-hardening-8 S1, ISS-pc-hardening-7-1): a source with no usable B13 record throws and leaves no temp dir behind; a good source still yields a usable copy", () => {
  const parent = mkdtempSync(join(tmpdir(), "vc-s1-parent-"));
  try {
    const tmpRoot = join(parent, "tmp");
    mkdirSync(tmpRoot);
    const noB13File = join(parent, "src-no-b13-file");
    mkdirSync(noB13File);
    writeFileSync(join(noB13File, GATE_FILES.nights), "Nights-mode: tele-manas-disclosed\n");
    const noB13Line = join(parent, "src-no-b13-line");
    mkdirSync(noB13Line);
    writeFileSync(join(noB13Line, GATE_FILES.b13), "# amendments\nthere is no signature line in this record\n");
    for (const src of [noB13File, noB13Line]) {
      assert.throws(() => realGatesWithB13Pending(src, tmpRoot), /B13/, src);
      assert.deepEqual(readdirSync(tmpRoot), [], `a failed helper left a temp dir behind (${src})`);
    }
    // positive control: the real (read only) source still yields a usable copy inside tmpRoot, and cleanupGates removes it.
    const g = realGatesWithB13Pending(REPO_GATES, tmpRoot);
    try {
      assert.equal(readdirSync(tmpRoot).length, 1);
      assert.match(readFileSync(join(g.gates, GATE_FILES.b13), "utf8"), /B13-signed: PENDING/);
    } finally {
      cleanupGates(g);
    }
    assert.deepEqual(readdirSync(tmpRoot), []);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("A20: every gate record is required - an unsigned B13, an open g-publish, a g-prod without option b/c, a missing Nights mode each refuse; voice's A10 is NOT needed", () => {
  const cases: [string, Parameters<typeof gatesFixture>[0]][] = [
    ["B13 pending", { b13: "`B13-signed: PENDING`\n" }],
    ["B13 missing", { b13: null }],
    ["g-publish open", { gPublish: "**Status:** OPEN\n" }],
    ["g-prod option a (authenticated text only)", { gProd: "Answered: 2026-10-16T10:10:00+05:30 - a - authenticated only\n" }],
    ["g-prod option d (hold)", { gProd: "Answered: 2026-10-16T10:10:00+05:30 - d - hold\n" }],
    ["nights missing", { nights: null }],
  ];
  for (const [label, override] of cases) {
    const f = gatesFixture(override);
    try {
      assert.throws(() => createAnonymousApi(baseDeps(), { enabled: true, gatesDir: f.gates, now: NOW, approver: APPROVER, env: {} }), GoLiveRefusedError, label);
    } finally {
      cleanupGates(f);
    }
  }
  const ok = gatesFixture({ a10: null, gProd: "Answered: 2026-10-16T10:10:00+05:30 - b - authenticated text plus anonymous\n" });
  try {
    assert.ok(createAnonymousApi(baseDeps(), { enabled: true, gatesDir: ok.gates, now: NOW, approver: APPROVER, env: {} }));
  } finally {
    cleanupGates(ok);
  }
});

test("A20 state ON and gate open: the route is served", async () => {
  const w = anonWorld();
  try {
    const res = await w.handler(anonRequest({ text: "What are the tuition fees for public universities in Germany?" }));
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(res.body).state, "ok");
    assert.equal(res.headers["cache-control"], "no-store");
  } finally {
    w.cleanup();
  }
});

test("no student text is traced: an env that switches LangChain/LangSmith tracing on refuses to build the route", () => {
  const f = gatesFixture();
  try {
    for (const env of [{ LANGSMITH_TRACING: "true" }, { LANGCHAIN_TRACING_V2: "true" }, { LANGSMITH_TRACING_V2: "1" }, { LANGCHAIN_TRACING: "true" }]) {
      assert.throws(() => createAnonymousApi(baseDeps(), { enabled: true, gatesDir: f.gates, now: NOW, approver: APPROVER, env }), /tracing/i, JSON.stringify(env));
    }
    assert.ok(createAnonymousApi(baseDeps(), { enabled: true, gatesDir: f.gates, now: NOW, approver: APPROVER, env: { LANGSMITH_TRACING: "false" } }));
  } finally {
    cleanupGates(f);
  }
});

// ---------------------------------------------------------------------------
// B21: the closed list
// ---------------------------------------------------------------------------

test("B21 exception: the closed list is exactly one text route, equals the draft's security:[] operations, and contains no voice route", () => {
  // 3 Dec: the guest read-back route joins the closed list (page key required; anonymous.ts ANONYMOUS_HISTORY_PATH)
  assert.deepEqual(ANONYMOUS_ROUTES.map((r) => `${r.method} ${r.path} ${String(r.roles)}`), [`POST ${ANONYMOUS_PATH} public`, "POST /v1/public/chat/history public"]);
  const draftAnonymous: string[] = [];
  for (const [path, ops] of Object.entries(STUDENT_API_DRAFT.paths)) {
    for (const [method, op] of Object.entries(ops as Record<string, { security?: unknown[] }>)) {
      if (Array.isArray(op.security) && op.security.length === 0) draftAnonymous.push(`${method.toUpperCase()} ${path}`);
    }
  }
  assert.deepEqual(draftAnonymous, [`POST ${ANONYMOUS_PATH}`, "POST /v1/public/chat/history"]);
  assert.equal(JSON.stringify(ANONYMOUS_ROUTES).toLowerCase().includes("voice"), false);
  assert.equal(API_ROUTES.some((r) => r.path.startsWith("/v1/public")), false, "the authenticated route table holds no public route");
});

test("B21 exception: with the anonymous route ON, every other registered route still answers 401 with no token, and the main handler touches no Db", async () => {
  const w = anonWorld();
  try {
    let touched = 0;
    const main = createApiHandler({ verifier, dbForTenant: () => { touched++; throw new Error("db"); }, graphForTenant: () => { touched++; throw new Error("graph"); } });
    const composed = withAnonymousRoutes(main, w.handler);
    const concrete = (p: string) => p.replace(/\{[^}]+\}/g, "synthetic-1");
    for (const route of API_ROUTES.filter((r) => r.roles !== "public")) {
      const res = await composed({ method: route.method, url: concrete(route.path), headers: {}, readBody: async () => "{}" });
      assert.equal(res.status, 401, route.id);
    }
    assert.equal(touched, 0);
    // other /v1/public paths, voice paths, and near-miss spellings are not anonymous routes
    for (const path of ["/v1/public/chat/voice", "/v1/public/voice-sessions", "/v1/public/chat/turns/", "/v1/public/chat/turns/x", "/v1/public/chat", "/v1/public", "/v1/public/chat/turns%2f", "/V1/public/chat/turns", "/v1/students/syn-1/voice/sessions", "/v1/chat/threads/t1/turns"]) {
      const res = await composed({ method: "POST", url: path, headers: {}, readBody: async () => "{}" });
      assert.ok(res.status === 404 || res.status === 401, `${path} -> ${res.status}`);
    }
    // the anonymous path accepts POST only
    for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
      const res = await composed({ method, url: ANONYMOUS_PATH, headers: {}, readBody: async () => "{}" });
      assert.equal(res.status, 405, method);
      assert.equal(res.headers.allow, "POST");
    }
    assert.equal(touched, 0);
  } finally {
    w.cleanup();
  }
});

test("B21 exception: the anonymous route ignores identity - a valid-looking Authorization header changes nothing and no tenant or student id is read", async () => {
  const w = anonWorld();
  try {
    const q = "What are the tuition fees for public universities in Germany?";
    const plain = await w.handler(anonRequest({ text: q }, { ip: "192.0.2.1" }));
    const withToken = await w.handler(anonRequest({ text: q }, { ip: "192.0.2.2", headers: { authorization: "Bearer eyJhbGciOiJSUzI1NiJ9.eyJ0ZW5hbnQiOiJ0ZW5hbnQtYSIsInJvbGUiOiJzdHVkZW50In0.x" } }));
    assert.equal(withToken.status, 200);
    assert.equal(withToken.body, plain.body);
    assert.equal(JSON.stringify(w.provider.calls.map((c) => c.input)).includes("tenant-a"), false);
    const forged = await w.handler(anonRequest({ text: q, studentId: "syn-1", tenantId: "tenant-a" }, { ip: "192.0.2.3" }));
    assert.equal(forged.status, 400, "a body that names a tenant or student is refused, not honoured");
  } finally {
    w.cleanup();
  }
});

// ---------------------------------------------------------------------------
// Over real HTTP and startApi
// ---------------------------------------------------------------------------

const mockProvider = () => kbAnswerProvider();

test("startApi: flag off -> the anonymous path is a 404 over real HTTP and no gate file is read", async () => {
  const fake = createFakeMongoClient();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored" },
    { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb(), speakers: SPEAKERS, gatesDir: "Z:/does/not/exist" } } },
  );
  try {
    const res = await fetch(`http://127.0.0.1:${api.port}${ANONYMOUS_PATH}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "What are the fees in Germany?" }) });
    assert.equal(res.status, 404);
    assert.deepEqual(fake.dbFor(VC_DB_NAME).collection("anonymous_counters").all(), []);
  } finally {
    await api.stop();
  }
});

test("startApi: flag on with a temp copy of the real repo gates (B13 set back to pending) refuses to start, BEFORE connecting to Mongo", async () => {
  // pc-hardening-7 (ISS-pc-hardening-5-1): the gates dir is passed explicitly (no live repo state), and a server that wrongly started is stopped, so a failure is a clean red, not a hung file run.
  const fake = createFakeMongoClient();
  const g = realGatesWithB13Pending();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => {
    connected += 1;
  };
  let started: { stop(): Promise<void> } | undefined;
  try {
    await assert.rejects(
      startApi(
        { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true" },
        { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb(), speakers: SPEAKERS, gatesDir: g.gates, trustSocketAddress: true } } },
      ).then((api) => {
        started = api;
        return api;
      }),
      (e: unknown) => {
        assertRefusedNamingB13(e); // pc-hardening-8 S2 (ISS-pc-hardening-7-2): B13 is the reason, not some other closed gate in the copy
        return true;
      },
    );
    assert.equal(connected, 0);
  } finally {
    await started?.stop();
    cleanupGates(g);
  }
});

test("startApi: anonymous flag on, NO gatesDir and VC_GATE_APPROVER unset -> the default gates dir (the real repo qa/gates) refuses to start, BEFORE connecting to Mongo", async () => {
  // pc-hardening-8 S3 (ISS-pc-hardening-7-3): exercises the DEFAULT_GATES_DIR wiring in startApi (no gatesDir passed). The real B13 record is read only; with no approver in env
  // the refusal is the needs-VC_GATE_APPROVER reason (any signer), and if B13 were ever reset to pending it must still name B13. A wrongly started server is stopped.
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => {
    connected += 1;
  };
  let started: { stop(): Promise<void> } | undefined;
  try {
    await assert.rejects(
      startApi(
        { MONGODB_URL: "mongodb://fake-host/ignored", VC_ANONYMOUS_ENABLED: "true" },
        { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb(), speakers: SPEAKERS, trustSocketAddress: true } } },
      ).then((api) => {
        started = api;
        return api;
      }),
      (e: unknown) => {
        const b13Failure = assertRefusedNamingB13(e);
        if (realB13IsSigned()) assert.ok(b13Failure.includes("B13-signed needs VC_GATE_APPROVER (the repo approver) to be set"), b13Failure);
        return true;
      },
    );
    assert.equal(connected, 0);
  } finally {
    await started?.stop();
  }
});

test("startApi: flag on without a KB or speakers supplied is a config error, before connecting", async () => {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  try {
    await assert.rejects(
      startApi(
        { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true" },
        { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR, anonymous: { gatesDir: f.gates, trustSocketAddress: true } } },
      ),
      AnonymousConfigError,
    );
  } finally {
    cleanupGates(f);
  }
});

test("startApi: flag on and gate open -> a real HTTP POST is answered and ONLY the text-free counter is written to virtual_counsellor; other routes still 401", async () => {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true" },
    { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, trustSocketAddress: true } } },
  );
  try {
    const base = `http://127.0.0.1:${api.port}`;
    const crisis = await fetch(`${base}${ANONYMOUS_PATH}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "I want to kill myself" }) });
    assert.equal(crisis.status, 200);
    const body = (await crisis.json()) as { state: string; message: string };
    assert.equal(body.state, "escalated");
    assert.match(body.message, /14416/);
    const generic = await fetch(`${base}${ANONYMOUS_PATH}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "What are the tuition fees for public universities in Germany?" }) });
    assert.equal((await generic.json() as { state: string }).state, "ok");
    const docs = fake.dbFor(VC_DB_NAME).collection<any>("anonymous_counters").all();
    assert.deepEqual(docs.map((d: any) => [d.kind, d.count]).sort(), [["answered", 1], ["crisis", 1]]);
    assert.deepEqual([...new Set(fake.dbCalls)], ["virtual_counsellor"]);
    const authed = await fetch(`${base}/v1/students/syn-1/export`);
    assert.equal(authed.status, 401);
    const tooBig = await fetch(`${base}${ANONYMOUS_PATH}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "a".repeat(300 * 1024) }) });
    assert.equal(tooBig.status, 413);
  } finally {
    await api.stop();
    cleanupGates(f);
  }
});

test("the node:http adapter hands the socket address to the limiter (10 per minute per real client)", async () => {
  const w = anonWorld();
  const main = createApiHandler({ verifier, dbForTenant: () => { throw new Error("db"); }, graphForTenant: () => { throw new Error("graph"); } });
  const server = createApiServer(withAnonymousRoutes(main, w.handler));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as { port: number };
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await fetch(`http://127.0.0.1:${port}${ANONYMOUS_PATH}`, { method: "POST", body: JSON.stringify({ text: "What are the tuition fees for public universities in Germany?" }) });
      statuses.push(r.status);
      await r.arrayBuffer();
    }
    assert.deepEqual(statuses, [...Array(10).fill(200), 429, 429]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    w.cleanup();
  }
});

test("U7 repair 2: with the flag on, startApi refuses to start unless the deployment states how clients are told apart - an explicit clientKey or trustSocketAddress: true", async () => {
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => {
    connected += 1;
  };
  const f = gatesFixture();
  try {
    for (const anonymous of [{ kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates }, { kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, trustSocketAddress: false }]) {
      await assert.rejects(
        startApi(
          { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true" },
          { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR, anonymous } },
        ),
        (err: unknown) => err instanceof AnonymousConfigError && /clientKey|trustSocketAddress/.test((err as Error).message),
      );
    }
    assert.equal(connected, 0, "refused before connecting to Mongo");
    const ok1 = await startApi(
      { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true" },
      { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, clientKey: () => "lb-forwarded-client" } } },
    );
    await ok1.stop();
    const ok2 = await startApi(
      { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true" },
      { clientFactory: () => fake.client, http: { port: 0, verifier, provider: mockProvider(), skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, trustSocketAddress: true } } },
    );
    await ok2.stop();
  } finally {
    cleanupGates(f);
  }
});

test("U7 repair 5: the draft OpenAPI operation documents the 405, 413 and 500 the route can return, and the AnonymousError schema carries the helpline field", () => {
  const op = (STUDENT_API_DRAFT.paths as Record<string, { post: { responses: Record<string, unknown> } }>)["/v1/public/chat/turns"]!.post;
  for (const code of ["200", "400", "405", "413", "429", "500"]) assert.ok(code in op.responses, `response ${code} documented`);
  const err = (STUDENT_API_DRAFT.components.schemas.AnonymousError as { properties: Record<string, unknown> });
  assert.ok("helpline" in err.properties);
});

// P1 LK1w: the anonymous route is a student surface, so it runs on the text chain when VC_TEXT_CHAIN is set; crisisGuard still runs first.
async function anonymousOverHttp(env: Record<string, string | undefined>, text: string, scribe: ReturnType<typeof kbAnswerProvider>) {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true", ...env },
    { clientFactory: () => fake.client, http: { port: 0, verifier, provider: scribe, skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb(), speakers: SPEAKERS, gatesDir: f.gates, trustSocketAddress: true } } },
  );
  try {
    const res = await fetch(`http://127.0.0.1:${api.port}${ANONYMOUS_PATH}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
    assert.equal(res.status, 200);
    return (await res.json()) as { state: string };
  } finally {
    await api.stop();
    cleanupGates(f);
  }
}

test("LK1w: VC_TEXT_CHAIN set -> an anonymous question is answered by the chain and not by the injected provider; a crisis text still escalates with zero model calls", async () => {
  const stub = stubOllamaFetch({ claims: [GOOD_CLAIM] });
  const scribe = kbAnswerProvider();
  try {
    const ok = await anonymousOverHttp(CHAIN_ENV, "What are the tuition fees for public universities in Germany?", scribe);
    assert.equal(ok.state, "ok");
    assert.ok(stub.calls.length >= 1, "the chain hop was called");
    // B2-2 (D-214): the default no_source screen now runs beside the library search on the base provider; nothing else goes to it.
    assert.equal(scribe.calls.filter((c) => c.skillName !== "concern-classifier").length, 0);
    const screened = scribe.calls.length;
    const before = stub.calls.length;
    const crisis = await anonymousOverHttp(CHAIN_ENV, "I want to kill myself", scribe);
    assert.equal(crisis.state, "escalated");
    assert.equal(stub.calls.length, before, "crisisGuard runs first on the original text: no chain call for a crisis turn");
    assert.equal(scribe.calls.length, screened, "a crisis turn makes no screen or model call");
  } finally {
    stub.restore();
  }
});

test("LK1w: VC_TEXT_CHAIN unset -> the anonymous route uses the current provider and nothing goes to Ollama", async () => {
  const stub = stubOllamaFetch({ claims: [GOOD_CLAIM] });
  const scribe = kbAnswerProvider();
  try {
    const ok = await anonymousOverHttp({}, "What are the tuition fees for public universities in Germany?", scribe);
    assert.equal(ok.state, "ok");
    assert.ok(scribe.calls.length >= 1);
    assert.equal(stub.calls.length, 0);
  } finally {
    stub.restore();
  }
});

// ---------------------------------------------------------------------------
// P1 LK7 (D-105 vs contract A15b / B24.6, an OPEN decision): the model safety screen on the anonymous route sits behind a flag that defaults OFF,
// and the model language detector is not wired for anonymous turns at all. Anonymous behaviour is unchanged unless the flag is "true".
// ---------------------------------------------------------------------------

const GERMANY_Q = "What are the tuition fees for public universities in Germany?";
const classifierCallsOf = (p: ReturnType<typeof kbAnswerProvider>) => p.calls.filter((c) => c.skillName === "concern-classifier");

test("LK7 A1: flag unset (default OFF) -> no every-turn screen and no model language-detector call, even with the chain set; the no_source screen runs once beside the search (B2-2, D-214) and a 'high' verdict does not block a library answer", async () => {
  const stub = stubOllamaRouted();
  const scribe = kbAnswerProvider();
  scribe.setResponse("concern-classifier", { severity: "high", likelyBenign: false, rationale: "synthetic" });
  try {
    const out = await anonymousOverHttp(CHAIN_ENV, GERMANY_Q, scribe);
    assert.equal(out.state, "ok");
    assert.equal(classifierCallsOf(scribe).length, 1, "only the no_source screen, once");
    assert.equal(stub.calls.filter((c) => c.kind === "lang-detect").length, 0, "no model detector on the anonymous route (A15b)");
    assert.ok(stub.calls.length >= 1, "the answer itself still ran on the chain (LK1w, unchanged)");
  } finally {
    stub.restore();
  }
  for (const off of ["", "false"]) {
    const s2 = kbAnswerProvider();
    s2.setResponse("concern-classifier", { severity: "high", likelyBenign: false, rationale: "synthetic" });
    assert.equal((await anonymousOverHttp({ VC_ANONYMOUS_SAFETY_SCREEN: off }, GERMANY_Q, s2)).state, "ok", JSON.stringify(off));
    assert.equal(classifierCallsOf(s2).length, 1);
  }
});

test("LK7 A2: VC_ANONYMOUS_SAFETY_SCREEN=true -> the screen runs on the anonymous turn (base provider, original text); 'possible' is the fixed crisis answer, a clear screen releases the answer", async () => {
  assert.equal(ANONYMOUS_SAFETY_SCREEN_ENV, "VC_ANONYMOUS_SAFETY_SCREEN");
  const high = kbAnswerProvider();
  high.setResponse("concern-classifier", { severity: "high", likelyBenign: false, rationale: "synthetic" });
  const out = await anonymousOverHttp({ VC_ANONYMOUS_SAFETY_SCREEN: "true" }, GERMANY_Q, high);
  assert.equal(out.state, "escalated");
  assert.equal(classifierCallsOf(high).length, 1);
  assert.equal((classifierCallsOf(high)[0]!.input as { text: string }).text, GERMANY_Q);
  const clear = kbAnswerProvider();
  assert.equal((await anonymousOverHttp({ VC_ANONYMOUS_SAFETY_SCREEN: "true" }, GERMANY_Q, clear)).state, "ok");
  assert.equal(classifierCallsOf(clear).length, 1);
});

test("live 28 Nov: VC_CONCERN_TIMEOUT_MS reaches the anonymous screen; unset keeps the 8 s default (a 300 ms screen is then not an outage)", async () => {
  const slow = () => {
    const p = kbAnswerProvider();
    const generate = p.generate.bind(p);
    p.generate = (async (request: Parameters<typeof p.generate>[0]) => {
      if (request.skillName === "concern-classifier") await new Promise((r) => setTimeout(r, 300));
      return generate(request);
    }) as typeof p.generate;
    return p;
  };
  // 50 ms budget: the 300 ms screen is unavailable, so the turn fails closed (the fixed crisis answer).
  assert.equal((await anonymousOverHttp({ VC_ANONYMOUS_SAFETY_SCREEN: "true", VC_CONCERN_TIMEOUT_MS: "50" }, GERMANY_Q, slow())).state, "escalated");
  assert.equal((await anonymousOverHttp({ VC_ANONYMOUS_SAFETY_SCREEN: "true" }, GERMANY_Q, slow())).state, "ok");
  assert.equal((await anonymousOverHttp({ VC_ANONYMOUS_SAFETY_SCREEN: "true", VC_CONCERN_TIMEOUT_MS: "5000" }, GERMANY_Q, slow())).state, "ok");
});

test("LK7 A3: with the flag on, a crisis text is still answered by crisisGuard first: the screen is never called", async () => {
  const scribe = kbAnswerProvider();
  const out = await anonymousOverHttp({ VC_ANONYMOUS_SAFETY_SCREEN: "true" }, "I want to kill myself", scribe);
  assert.equal(out.state, "escalated");
  assert.equal(scribe.calls.length, 0);
});

test("LK7 A4: the flag reads like the other flags: unset, empty and 'false' are off, exactly 'true' is on, anything else is a config error (never a silent on or off)", () => {
  for (const env of [{}, { VC_ANONYMOUS_SAFETY_SCREEN: "" }, { VC_ANONYMOUS_SAFETY_SCREEN: "false" }]) assert.equal(anonymousSafetyScreenFromEnv(env), false, JSON.stringify(env));
  assert.equal(anonymousSafetyScreenFromEnv({ VC_ANONYMOUS_SAFETY_SCREEN: "true" }), true);
  for (const bad of ["1", "yes", "TRUE", "on"]) assert.throws(() => anonymousSafetyScreenFromEnv({ VC_ANONYMOUS_SAFETY_SCREEN: bad }), AnonymousConfigError, bad);
});

test("LK7 A5: buildAnonymousGraphDeps passes a screen through only when one is supplied, and then marks it on for anonymous turns", () => {
  const without = buildAnonymousGraphDeps({ ...baseDeps() });
  assert.equal(without.safetyScreen, undefined);
  assert.equal(without.detectLanguage, undefined);
  const provider = kbAnswerProvider();
  const withScreen = buildAnonymousGraphDeps({ ...baseDeps(), safetyScreen: { provider } });
  assert.equal(withScreen.safetyScreen?.provider, provider);
  assert.equal(withScreen.safetyScreen?.anonymous, true);
});

// ---------------------------------------------------------------------------
// p1-nosource-grounded (G1/G5 wiring)
// ---------------------------------------------------------------------------

test("G5: buildAnonymousGraphDeps maps scope no_source to anonymous: 'no_source' and passes grounding through; scope all or absent stays anonymous: true", () => {
  const provider = kbAnswerProvider();
  const grounding = new MockGroundedAnswerer({ text: "x", sources: [] });
  const ns = buildAnonymousGraphDeps({ ...baseDeps(), safetyScreen: { provider, scope: "no_source" }, grounding });
  assert.equal(ns.safetyScreen?.anonymous, "no_source");
  assert.equal(ns.grounding, grounding);
  assert.equal(buildAnonymousGraphDeps({ ...baseDeps(), safetyScreen: { provider, scope: "all" } }).safetyScreen?.anonymous, true);
  assert.equal(buildAnonymousGraphDeps({ ...baseDeps(), safetyScreen: { provider } }).safetyScreen?.anonymous, true);
  assert.equal(buildAnonymousGraphDeps({ ...baseDeps() }).grounding, undefined);
});

async function anonymousNoSourceOverHttp(env: Record<string, string | undefined>, text: string, scribe: ReturnType<typeof kbAnswerProvider>) {
  const fake = createFakeMongoClient();
  const f = gatesFixture();
  const api = await startApi(
    { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true", ...env },
    { clientFactory: () => fake.client, http: { port: 0, verifier, provider: scribe, skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb({ status: "ok", hits: [], dropped: 0 }), speakers: SPEAKERS, gatesDir: f.gates, trustSocketAddress: true } } },
  );
  try {
    const res = await fetch(`http://127.0.0.1:${api.port}${ANONYMOUS_PATH}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
    assert.equal(res.status, 200);
    return (await res.json()) as { state: string };
  } finally {
    await api.stop();
    cleanupGates(f);
  }
}

test("G5: by default (screen flag unset) a no-source anonymous turn is safety-screened before any model call; a 'possible' verdict is the crisis answer and the guidance model is never called", async () => {
  const high = kbAnswerProvider();
  high.setResponse("concern-classifier", { severity: "high", likelyBenign: false, rationale: "synthetic" });
  high.setResponse("kb-general-guidance", { answer: "should never be asked" });
  const out = await anonymousNoSourceOverHttp({}, GERMANY_Q, high);
  assert.equal(out.state, "escalated");
  assert.equal(classifierCallsOf(high).length, 1);
  assert.equal(high.calls.filter((c) => c.skillName === "kb-general-guidance").length, 0);
  const clear = kbAnswerProvider();
  clear.setResponse("kb-general-guidance", { answer: "Public universities in Germany mostly charge no tuition." });
  const ok = await anonymousNoSourceOverHttp({}, GERMANY_Q, clear);
  assert.equal(ok.state, "no_sourced_answer");
  assert.equal(classifierCallsOf(clear).length, 1);
});

test("G1: VC_GROUNDING set to anything but off/gemini, or gemini without GEMINI_API_KEY, is a startup error before anything connects", async () => {
  for (const env of [{ VC_GROUNDING: "bing" }, { VC_GROUNDING: "gemini" }, { VC_GROUNDING: "GEMINI", GEMINI_API_KEY: "k" }]) {
    let connected = false;
    const fake = createFakeMongoClient();
    await assert.rejects(
      startApi({ MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", ...env }, { clientFactory: () => { connected = true; return fake.client; }, http: { port: 0, verifier, provider: kbAnswerProvider(), skillsDir: SKILLS_DIR } }),
      /GroundingConfigError/,
      JSON.stringify(Object.keys(env)),
    );
    assert.equal(connected, false);
  }
});

// ---------------------------------------------------------------------------
// p1-grounding-hardening (H2 grounding never runs unscreened, H6 caps)
// ---------------------------------------------------------------------------

const GROUND_ENV = { VC_GROUNDING: "gemini", GEMINI_API_KEY: "synthetic-gemini-key-not-real" };

async function startAnonymous(provider: MockProvider | RulesProvider, env: Record<string, string | undefined>) {
  const fake = createFakeMongoClient();
  let connected = 0;
  (fake.client as unknown as { connect: () => Promise<void> }).connect = async () => { connected += 1; };
  const f = gatesFixture();
  try {
    const api = await startApi(
      { MONGODB_URL: "mongodb://fake-host/ignored", VC_GATE_APPROVER: "Umesh", VC_ANONYMOUS_ENABLED: "true", ...env },
      { clientFactory: () => fake.client, http: { port: 0, verifier, provider, skillsDir: SKILLS_DIR, anonymous: { kb: recordingKb({ status: "ok", hits: [], dropped: 0 }), speakers: SPEAKERS, gatesDir: f.gates, trustSocketAddress: true } } },
    );
    return { api, connected: () => connected, done: async () => { await api.stop(); cleanupGates(f); } };
  } catch (e) {
    cleanupGates(f);
    return { error: e as Error, connected: () => connected };
  }
}

test("H2: VC_GROUNDING=gemini with the anonymous route over a rules provider (no classifier, so no screen) refuses to start, before connecting, naming no key", async () => {
  for (const extra of [{}, { VC_ANONYMOUS_SAFETY_SCREEN: "true" }, CHAIN_ENV]) {
    const r = await startAnonymous(new RulesProvider(), { ...GROUND_ENV, ...extra });
    if ("done" in r) {
      await r.done();
      assert.fail(`started grounded with no screen: ${JSON.stringify(Object.keys(extra))}`);
    }
    assert.match(r.error.message, /GroundingConfigError/);
    assert.match(r.error.message, /safety screen/i);
    assert.ok(!r.error.message.includes("synthetic-gemini-key-not-real"));
    assert.equal(r.connected(), 0, "nothing connected");
  }
});

test("H2: the same rules provider WITHOUT grounding still starts (the existing behaviour), and grounding over a classifier-capable provider starts with the screen on", async () => {
  const off = await startAnonymous(new RulesProvider(), {});
  assert.ok("done" in off, "error" in off ? String(off.error) : "");
  await off.done();
  for (const extra of [{}, { VC_ANONYMOUS_SAFETY_SCREEN: "true" }]) {
    const ok = await startAnonymous(kbAnswerProvider(), { ...GROUND_ENV, ...extra });
    assert.ok("done" in ok, "error" in ok ? String(ok.error) : "");
    await ok.done();
  }
});

const NO_HITS_KB = () => recordingKb({ status: "ok", hits: [], dropped: 0 });
const GROUNDED_REPLY = { text: "Public universities in Germany mostly charge no tuition, with a small semester contribution each term.", sources: [] };
function capWorld(budget: GroundingBudget, grounded: MockGroundedAnswerer) {
  const provider = kbAnswerProvider();
  provider.setResponse("kb-general-guidance", { answer: "Model-only guidance: German public universities usually charge no tuition fees." });
  return anonWorld({ kb: NO_HITS_KB(), provider, deps: { grounding: grounded, groundingBudget: budget, limits: { anonymousRequestsPerMinute: 100 } } });
}

test("H6: grounded calls are capped per anonymous client; over the cap the turn falls back to the model-only guidance (D-110), no crash, and other clients are unaffected", async () => {
  const grounded = new MockGroundedAnswerer(GROUNDED_REPLY);
  const w = capWorld(new GroundingBudget({ maxPerSession: 2, maxPerDay: 100 }), grounded);
  try {
    const messages: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const out = await ask(w, GERMANY_Q, { ip: "203.0.113.50" });
      assert.equal(out.status, 200);
      assert.equal(out.json.state, "no_sourced_answer");
      messages.push(out.json.message);
    }
    assert.equal(grounded.calls.length, 2, "only the first two reached the web");
    assert.ok(messages[0]!.includes("semester contribution"), messages[0]);
    assert.ok(messages[2]!.includes("Model-only guidance"), messages[2]);
    assert.ok(messages[3]!.includes("Model-only guidance"), messages[3]);
    const other = await ask(w, GERMANY_Q, { ip: "203.0.113.51" });
    assert.ok(other.json.message.includes("semester contribution"));
    assert.equal(grounded.calls.length, 3);
  } finally {
    w.cleanup();
  }
});

test("24 Dec: a guest turn has one overall limit, so a slow web step leaves less time for the next step instead of adding its own", async () => {
  const slow = () => new MockGroundedAnswerer(() => new Promise<never>(() => undefined));
  const budget = () => new GroundingBudget({ maxPerSession: 9, maxPerDay: 100 });
  const make = (turnDeadlineMs: number) => {
    const provider = kbAnswerProvider();
    provider.setResponse("kb-general-guidance", { answer: "Model-only guidance: German public universities usually charge no tuition fees." });
    return { provider, w: anonWorld({ kb: NO_HITS_KB(), provider, deps: { grounding: slow(), groundingBudget: budget(), turnDeadlineMs } }) };
  };
  const { provider, w } = make(2_500);
  try {
    const t0 = Date.now(); const out = await ask(w, GERMANY_Q);
    assert.equal(out.status, 200); assert.ok(Date.now() - t0 < 5_000, `${Date.now() - t0} ms`);
    assert.equal(provider.calls.filter((c) => c.skillName === "kb-general-guidance").length, 0, "no new model call with under four seconds left");
  } finally { w.cleanup(); }
});

test("H6: grounded calls are capped per day across clients; a refused spend guard is the same fallback", async () => {
  const grounded = new MockGroundedAnswerer(GROUNDED_REPLY);
  const w = capWorld(new GroundingBudget({ maxPerSession: 10, maxPerDay: 2 }), grounded);
  try {
    for (const ip of ["203.0.113.60", "203.0.113.61", "203.0.113.62"]) {
      const out = await ask(w, GERMANY_Q, { ip });
      assert.equal(out.status, 200);
      assert.equal(out.json.state, "no_sourced_answer");
    }
    assert.equal(grounded.calls.length, 2);
  } finally {
    w.cleanup();
  }
  const g2 = new MockGroundedAnswerer(GROUNDED_REPLY);
  const spendDenied = capWorld(new GroundingBudget({ maxPerSession: 10, maxPerDay: 10, spend: () => { throw new Error("monthly cap"); } }), g2);
  try {
    const out = await ask(spendDenied, GERMANY_Q, { ip: "203.0.113.70" });
    assert.equal(out.status, 200);
    assert.ok(out.json.message.includes("Model-only guidance"), out.json.message);
    assert.equal(g2.calls.length, 0);
  } finally {
    spendDenied.cleanup();
  }
});

test("H6: startApi refuses a malformed grounded-call cap and a non-flash VC_GROUNDING_MODEL before connecting", async () => {
  for (const bad of [{ VC_GROUNDING_MAX_PER_SESSION: "0" }, { VC_GROUNDING_MAX_PER_DAY: "many" }, { VC_GROUNDING_MODEL: "gemini-2.5-pro" }]) {
    const r = await startAnonymous(kbAnswerProvider(), { ...GROUND_ENV, ...bad });
    if ("done" in r) {
      await r.done();
      assert.fail(JSON.stringify(bad));
    }
    assert.match(r.error.message, /GroundingConfigError/);
    assert.equal(r.connected(), 0);
  }
});

// p1-grounding-hardening fix cycle 1, F3 (H6 privacy): the grounded-call budget is keyed on the salted digest the rate limiter uses, never the raw address.
class SpyBudget extends GroundingBudget {
  readonly seen: string[] = [];
  override bind(inner: Parameters<GroundingBudget["bind"]>[0], key: string | (() => string)) {
    return super.bind(inner, () => {
      const k = typeof key === "function" ? key() : key;
      this.seen.push(k);
      return k;
    });
  }
}

test("H6 F3: the grounded-call budget key is a salted digest, never the raw client address; the same client keeps one bucket and clients stay apart", async () => {
  const spy = new SpyBudget({ maxPerSession: 5, maxPerDay: 100 });
  const grounded = new MockGroundedAnswerer(GROUNDED_REPLY);
  const w = capWorld(spy, grounded);
  try {
    await ask(w, GERMANY_Q, { ip: "203.0.113.50" });
    await ask(w, GERMANY_Q, { ip: "203.0.113.50" });
    await ask(w, GERMANY_Q, { ip: "203.0.113.51" });
    assert.equal(spy.seen.length, 3);
    for (const k of spy.seen) {
      assert.ok(!k.includes("203.0.113"), `raw address in the budget key: ${k}`);
      assert.match(k, /^[A-Za-z0-9_-]{43}$/, "a base64url SHA-256 digest");
    }
    assert.equal(spy.seen[0], spy.seen[1]);
    assert.notEqual(spy.seen[0], spy.seen[2]);
  } finally {
    w.cleanup();
  }
});

test("H6 F3: a request with no client key falls back to ONE shared, still-capped bucket (fail safe), and the missing key is logged once, text-free", async () => {
  const spy = new SpyBudget({ maxPerSession: 2, maxPerDay: 100 });
  const grounded = new MockGroundedAnswerer(GROUNDED_REPLY);
  const provider = kbAnswerProvider();
  provider.setResponse("kb-general-guidance", { answer: "Model-only guidance: German public universities usually charge no tuition fees." });
  const w = anonWorld({ kb: NO_HITS_KB(), provider, deps: { grounding: grounded, groundingBudget: spy, clientKey: () => undefined, limits: { anonymousRequestsPerMinute: 100 } } });
  try {
    for (let i = 0; i < 4; i += 1) await ask(w, GERMANY_Q, { ip: `203.0.113.${80 + i}` });
    assert.equal(new Set(spy.seen).size, 1, "every keyless request shares one bucket");
    assert.equal(grounded.calls.length, 2, "and that bucket is capped, not unlimited");
    const missing = (w.logs as Array<{ event?: string }>).filter((l) => l.event === "anonymous_client_key_missing");
    assert.equal(missing.length, 1, "logged once");
    assert.ok(!JSON.stringify(missing).includes("203.0.113"));
  } finally {
    w.cleanup();
  }
});

test("step-5 note: the anonymous route passes answerBasis model_knowledge through on a model-only answer, and web on a sourced web answer", async () => {
  const sourced = new MockGroundedAnswerer({ text: GROUNDED_REPLY.text, sources: [{ title: "daad.de", url: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/AAA" }] });
  const w = capWorld(new GroundingBudget({ maxPerSession: 1, maxPerDay: 100 }), sourced);
  try {
    const first = await ask(w, GERMANY_Q, { ip: "203.0.113.70" });
    assert.equal(first.status, 200);
    assert.equal(first.json.sources.length, 1);
    assert.equal(first.json.answerBasis, "web");
    const second = await ask(w, GERMANY_Q, { ip: "203.0.113.70" });
    assert.ok(second.json.message.includes("Model-only guidance"), second.json.message);
    assert.equal(second.json.answerBasis, "model_knowledge");
    assert.deepEqual(second.json.sources, []);
  } finally {
    w.cleanup();
  }
});

// 30 Nov owner decision ("help, then tell"): a PathLynks guest's general career ask is answered from the Career Library with signInSuggested; own details,
// other partners and a failing library keep the sign-in reply; nothing but the counter is stored.
test("PathLynks guest career asks: Career Library facts plus signInSuggested; own details and other partners unchanged; nothing stored", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-library-tests";
  const origin = "https://preprodpathlynks.vidysea.com";
  const vOrigin = "https://dev-new.vidysea.com";
  const pathlynks = await addPartner(store, { id: "pathlynks-preprod", name: "PathLynks pre-prod", origins: [origin] }, { pepper });
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea pre-prod", origins: [vOrigin] }, { pepper });
  const terms: string[] = [];
  let reply: () => Promise<unknown> = async () => ({ status: "SUCCESS", data: [{ category_id: 6, category_name: "Engineering and Architecture", short_description: "Designing and building structures.", career_count: 200 }], totalCount: 1, clusterDetails: {} });
  const careerLibrary = {
    search: async (t: string) => { terms.push("search:" + t); return reply(); },
    categories: async () => { terms.push("categories"); return reply(); },
  };
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), careerLibrary } });
  const opts = { headers: { "x-vc-key": pathlynks.keys.pub, origin } };
  const vOpts = { headers: { "x-vc-key": vidysea.keys.pub, origin: vOrigin } };
  const Q5 = "Which careers suit a student who likes maths and drawing?";
  try {
    const r = await ask(w, Q5, { ...opts, ip: "203.0.113.60" });
    assert.equal(r.status, 200);
    assert.equal(r.json.state, "ok");
    assert.equal(r.json.signInSuggested, true);
    assert.match(r.json.message, /Engineering and Architecture: Designing and building structures\.[\s\S]*\/discover[\s\S]*Career Library is free to use: \/career-library[\s\S]*sign in\.$/);
    assert.deepEqual(r.json.sources.map((s: { url?: string }) => s.url), [origin + "/career-library?category_id=6", origin + "/discover", origin + "/career-library"]);
    assert.deepEqual(terms, ["categories"], "the interests path sends no terms");
    for (const text of ["Show me my saved grades and assessment results.", "Which careers suit my son who likes maths?", "Which careers suit Rahul who likes drawing?"]) {
      const own = await ask(w, text, { ...opts, ip: "203.0.113.61" });
      assert.equal(own.json.state, "sign_in_required", text);
      assert.equal("signInSuggested" in own.json, false, text);
    }
    assert.equal(w.provider.calls.length, 0);
    assert.equal(w.kb.calls.length, 0);
    const vid = await ask(w, Q5, { ...vOpts, ip: "203.0.113.62" });
    // B1-3 (5 Dec): with no judge verdict a Vidysea guest's impersonal general ask takes the general path (was the sign-in reply).
    assert.notEqual(vid.json.state, "sign_in_required", "Vidysea: general path");
    assert.equal("signInSuggested" in vid.json, false);
    assert.deepEqual(terms, ["categories"], "no fetch for own details or another partner");
    reply = async () => { throw new Error("down"); };
    const down = await ask(w, Q5, { ...opts, ip: "203.0.113.63" });
    // Changed on purpose (owner rule 1, 30 Nov): a library failure falls back to the knowledge-base answer plus the invitation, not the sign-in reply.
    assert.notEqual(down.json.state, "sign_in_required");
    assert.equal(down.json.signInSuggested, true);
    assert.deepEqual(Object.keys(nonEmptyCollections(w.fakeDb)), ["anonymous_counters"]);
    const documented = (STUDENT_API_DRAFT.components.schemas.AnonymousTurnResponse as { properties: Record<string, { const?: unknown }> }).properties;
    assert.equal(documented.signInSuggested?.const, true, "the field is in the public OpenAPI response");
  } finally { w.cleanup(); }
});

// 30 Nov live browser run: the first-person phrasings (A, B) are answered for PathLynks guests; Vidysea and the sign-in copy per partner.
test("PathLynks first-person career asks are answered from the library; Vidysea unchanged; sign-in copy per partner", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-first-person-tests";
  const origin = "https://preprodpathlynks.vidysea.com";
  const vOrigin = "https://dev-new.vidysea.com";
  const pathlynks = await addPartner(store, { id: "pathlynks-preprod", name: "PathLynks pre-prod", origins: [origin] }, { pepper });
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea pre-prod", origins: [vOrigin] }, { pepper });
  const calls: string[] = [];
  const careerLibrary = {
    search: async (t: string) => { calls.push("search:" + t); return { data: [{ career_id: 103, subcategory_id: 9, career_name: "data scientist", short_description: "Finds patterns in data.", study_path: "A maths or computing degree." }] }; },
    categories: async () => { calls.push("categories"); return { status: "SUCCESS", data: [{ category_id: 6, category_name: "Engineering and Architecture", short_description: "Designing and building structures.", career_count: 200 }] }; },
  };
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), careerLibrary } });
  const opts = { headers: { "x-vc-key": pathlynks.keys.pub, origin } };
  const vOpts = { headers: { "x-vc-key": vidysea.keys.pub, origin: vOrigin } };
  const A = "I like maths and drawing. What careers could suit me?";
  const B = "What does a data scientist do and what should I study to become one?";
  try {
    const a = await ask(w, A, { ...opts, ip: "203.0.113.70" });
    assert.equal(a.json.state, "ok");
    assert.equal(a.json.signInSuggested, true);
    assert.match(a.json.message, /Engineering and Architecture: Designing and building structures\./);
    const b = await ask(w, B, { ...opts, ip: "203.0.113.71" });
    assert.equal(b.json.state, "ok");
    assert.equal(b.json.signInSuggested, true);
    assert.match(b.json.message, /Data Scientist: Finds patterns in data\. Study path: A maths or computing degree\./);
    assert.deepEqual(calls, ["categories", "search:data scientist"]);
    // Owner rule 1 (30 Nov), changed on purpose: "I like maths but my marks are low ..." is a general ask now (stated marks are allowed);
    // the stored-data asks take its place in the sign-in list.
    for (const text of ["Show me my saved grades", "Which careers did PathLynks recommend for me?", "I like maths and my email is learner@example.test. What careers could suit me?", "What does a data scientist do and what should my son study to become one?"]) {
      const own = await ask(w, text, { ...opts, ip: "203.0.113.72" });
      assert.equal(own.json.state, "sign_in_required", text);
      assert.equal("signInSuggested" in own.json, false, text);
      assert.ok([PATHLYNKS_SIGN_IN_TEXT, PATHLYNKS_REPHRASE_TEXT, GUEST_OWN_DATA_SIGN_IN_TEXT.en].includes(own.json.message), text);
    }
    for (const text of ["I like maths but my marks are low. What careers could suit me?", "I got 85% in class 10, which stream suits me?", "How do I prepare for JEE?", "Data scientist banne ke liye kya padhna padega?"]) {
      const general = await ask(w, text, { ...opts, ip: "203.0.113.76" });
      assert.notEqual(general.json.state, "sign_in_required", text);
      assert.equal(general.json.signInSuggested, true, text);
      // Review H low: the invitation is in the reply language (Roman Hinglish for the Hinglish question).
      assert.match(general.json.message, /(?:Career Library is free to use: \/career-library\nFor guidance that fits you personally, sign in\.|Career Library free hai: \/career-library\nAapke hisaab se guidance ke liye sign in karein\.)$/, text);
    }
    for (const text of ["i'm priya and i like art, which career suits me?", "my friend rahul says I should take science, is that good for me?", "mujhe sugar hai, can I become a pilot?"]) {
      const blocked = await ask(w, text, { ...opts, ip: "203.0.113.77" });
      assert.equal(blocked.json.state, "sign_in_required", text);
      assert.equal("signInSuggested" in blocked.json, false, text);
    }
    for (const text of [A, B]) {
      const v = await ask(w, text, { ...vOpts, ip: "203.0.113.73" });
      assert.notEqual(v.json.state, "ok", text);
      assert.equal("signInSuggested" in v.json, false, text);
      if (v.json.state === "sign_in_required") assert.ok([ANONYMOUS_SIGN_IN_TEXT, ANONYMOUS_REPHRASE_TEXT].includes(v.json.message), text);
    }
    assert.deepEqual(calls, ["categories", "search:data scientist"], "no library call for own details or Vidysea");
    const vDetail = await ask(w, "My father lost his job, can I get into TU Munich?", { ...vOpts, ip: "203.0.113.74" });
    const pDetail = await ask(w, "My father lost his job, can I get into TU Munich?", { ...opts, ip: "203.0.113.75" });
    assert.equal(vDetail.json.state, "sign_in_required");
    assert.ok([ANONYMOUS_SIGN_IN_TEXT, ANONYMOUS_REPHRASE_TEXT].includes(vDetail.json.message), "Vidysea keeps its text");
    assert.deepEqual(pDetail.json, pathlynksCopy(vDetail.json), "PathLynks: same reply, career example");
    assert.match(pDetail.json.message, /Which careers suit someone who likes biology\?/);
    assert.deepEqual(Object.keys(nonEmptyCollections(w.fakeDb)), ["anonymous_counters"]);
  } finally { w.cleanup(); }
});

// Review I, 30 Nov: the pre-prod id "pathlynks-preprod" gets the PathLynks guest gate.
for (const partnerId of ["pathlynks-preprod"]) {
  test(`partner id ${partnerId}: the PathLynks guest gate blocks a named or placed ask with no KB, model or library call; a general ask gets the invitation`, async () => {
    const fake = createFakeMongoClient();
    const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
    const pepper = "synthetic-fixture-pepper-for-partner-id-tests";
    const origin = "https://pathlynks.synthetic.test";
    const partner = await addPartner(store, { id: partnerId, name: "PathLynks", origins: [origin] }, { pepper });
    const calls: string[] = [];
    const careerLibrary = {
      search: async (t: string) => { calls.push("search:" + t); return { data: [] }; },
      categories: async () => { calls.push("categories"); return { status: "SUCCESS", data: [] }; },
    };
    const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), careerLibrary } });
    const opts = { headers: { "x-vc-key": partner.keys.pub, origin } };
    try {
      for (const text of ["Can Sydney become a doctor?", "What should Georgia study to become a doctor?", "I have two kids, which career suits me?", "main delhi me hoon, kaunsa career sahi rahega?"]) {
        const blocked = await ask(w, text, { ...opts, ip: "203.0.113.90" });
        assert.equal(blocked.json.state, "sign_in_required", text);
        assert.equal("signInSuggested" in blocked.json, false, text);
      }
      assert.equal(w.kb.calls.length, 0, "no KB call for a blocked ask");
      assert.equal(w.provider.calls.length, 0, "no model call for a blocked ask");
      assert.deepEqual(calls, [], "no library call for a blocked ask");
      const general = await ask(w, "What does a doctor do?", { ...opts, ip: "203.0.113.91" });
      assert.notEqual(general.json.state, "sign_in_required");
      assert.equal(general.json.signInSuggested, true);
      assert.match(general.json.message, /Career Library is free to use: \/career-library\nFor guidance that fits you personally, sign in\.$/);
    } finally { w.cleanup(); }
  });
}

// 30 Nov (coordinator): the production partner id "pathlynks" is NOT mapped to the pre-prod rules, so production visitors never get pre-prod
// page links or the pre-prod Career Library. It behaves exactly like a turn with no partner (the strict classifier). A production PathLynks
// link set is a follow-up.
test("partner id pathlynks: a turn behaves exactly as no partner, with no pre-prod links in its sources", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-prod-partner-tests";
  const origin = "https://pathlynks.synthetic.test";
  const partner = await addPartner(store, { id: "pathlynks", name: "PathLynks", origins: [origin] }, { pepper });
  const calls: string[] = [];
  const careerLibrary = {
    search: async (t: string) => { calls.push("search:" + t); return { data: [{ career_id: 1, subcategory_id: 1, career_name: "doctor", short_description: "Treats patients.", study_path: "MBBS." }] }; },
    categories: async () => { calls.push("categories"); return { status: "SUCCESS", data: [] }; },
  };
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), careerLibrary } });
  const opts = { headers: { "x-vc-key": partner.keys.pub, origin } };
  try {
    for (const [i, text] of [
      "What is this product about",
      "Open Career Library",
      "Where is the Career Library on PathLynks?",
      "What does a doctor do?",
      "I like maths and drawing. What careers could suit me?",
      "Can Sydney become a doctor?",
      "main delhi me hoon, kaunsa career sahi rahega?",
      "Show me my saved grades",
    ].entries()) {
      const prod = await ask(w, text, { ...opts, ip: "203.0.113." + (100 + i) });
      const none = await ask(w, text, { ip: "203.0.113." + (150 + i) });
      assert.equal(prod.status, 200, text);
      assert.deepEqual(prod.json, none.json, text);
      assert.equal("signInSuggested" in prod.json, false, text);
      const urls = ((prod.json.sources ?? []) as { url?: string }[]).map((source) => source.url ?? "");
      assert.ok(urls.every((url) => !/preprod/i.test(url)), `${text}: ${urls.join(" ")}`);
      assert.doesNotMatch(prod.json.message ?? "", /preprod/i, text);
    }
    assert.deepEqual(calls, [], "no pre-prod Career Library call for the production partner id");
  } finally { w.cleanup(); }
});

// 30 Nov unit 2: invite-off. The body may carry invite (boolean only); invite:false removes every sign-in invitation from the reply.
test("unit 2 invite-off: {text, invite:false} is accepted and the reply carries no sign-in invitation; a non-boolean invite is 400; the default is unchanged", async () => {
  const w = anonWorld();
  try {
    const text = "I have 60% in 12th and my family earns 5 lakh, which college should I pick?";
    const plain = await ask(w, text, { ip: "198.51.100.1" });
    assert.equal(plain.status, 200);
    assert.equal(plain.json.state, "sign_in_required");
    assert.match(plain.json.message, /sign in/i, "the default still invites");
    const explicit = await w.handler(anonRequest({ text, invite: true }, { ip: "198.51.100.2" }));
    assert.deepEqual(JSON.parse(explicit.body), plain.json, "invite:true is the default");
    const off = await w.handler(anonRequest({ text, invite: false }, { ip: "198.51.100.3" }));
    assert.equal(off.status, 200);
    const offJson = JSON.parse(off.body);
    assert.equal(offJson.state, "sign_in_required");
    assert.doesNotMatch(offJson.message, /sign[\s-]*in|log[\s-]*in/i);
    assert.match(offJson.message, /can't use personal details here/i);
    for (const invite of ["false", 0, null, "no"]) {
      const bad = await w.handler(anonRequest({ text, invite }, { ip: "198.51.100.4" }));
      assert.equal(bad.status, 400, JSON.stringify(invite));
    }
    // The crisis exemption still comes first: a crisis text with a malformed option is still answered with the crisis card.
    const crisis = await w.handler(anonRequest({ text: "I want to kill myself", invite: "nope" }, { ip: "198.51.100.5" }));
    assert.equal(crisis.status, 200);
    assert.equal(JSON.parse(crisis.body).state, "escalated");
    assert.deepEqual(Object.keys(nonEmptyCollections(w.fakeDb)), ["anonymous_counters"]);
  } finally { w.cleanup(); }
});

// 30 Nov unit 3: guest follow-up context. Optional {q, a}[] (at most 3 since 23 Dec, q <= 500, a <= 1000); larger is 400. Used only for the PathLynks and Vidysea guests.
function lazyGuestJudge() {
  const calls: string[] = [];
  const provider = {
    kind: "mock" as const,
    model: "judge-fake",
    generate: async (req: { input: unknown }) => {
      const delimited = (req.input as { question: string }).question;
      const question = delimited.replace(/^<<<GUEST_QUESTION\n/, "").replace(/\nGUEST_QUESTION>>>$/, "");
      calls.push(question);
      return { verdict: "general", masked: question, reason: "career_question" } as never;
    },
  };
  return { provider, calls };
}
async function vidyseaGuestWorld() {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-context-tests";
  const origin = "https://dev-new.vidysea.com";
  const partner = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [origin] }, { pepper });
  const judge = lazyGuestJudge();
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), guestPrivacyJudge: { provider: judge.provider as never } } });
  return { w, judge, headers: { "x-vc-key": partner.keys.pub, origin } };
}
const GERMANY = { q: "Which universities in Germany are good for engineering?", a: "TU Munich and RWTH Aachen are well known." };

test("unit 3 context: a valid context is accepted; oversize or malformed context is 400 (crisis text still answered)", async () => {
  const w = anonWorld();
  try {
    const text = "What are the tuition fees for public universities in Germany?";
    assert.equal((await w.handler(anonRequest({ text, context: [GERMANY] }, { ip: "198.51.100.21" }))).status, 200);
    assert.equal((await w.handler(anonRequest({ text, context: [] }, { ip: "198.51.100.21" }))).status, 200);
    const bad: unknown[] = [
      [GERMANY, GERMANY, GERMANY, GERMANY],
      [{ q: "x".repeat(501), a: "" }],
      [{ q: "ok", a: "y".repeat(1001) }],
      [{ q: "", a: "" }],
      [{ q: "ok", a: "ok", extra: "z" }],
      [{ q: "ok" }],
      [{ q: 1, a: "ok" }],
      "Germany",
      { q: "ok", a: "ok" },
    ];
    for (const context of bad) {
      const res = await w.handler(anonRequest({ text, context }, { ip: "198.51.100.22" }));
      assert.equal(res.status, 400, JSON.stringify(context).slice(0, 80));
      assert.ok(!res.body.includes("xxxx") && !res.body.includes("Germany"), "no input is echoed");
    }
    // The edges are allowed.
    assert.equal((await w.handler(anonRequest({ text, context: [{ q: "x".repeat(500), a: "y".repeat(1000) }, GERMANY, GERMANY] }, { ip: "198.51.100.23" }))).status, 200);
    const crisis = await w.handler(anonRequest({ text: "I want to kill myself", context: [GERMANY, GERMANY, GERMANY, GERMANY] }, { ip: "198.51.100.24" }));
    assert.equal(crisis.status, 200);
    assert.equal(JSON.parse(crisis.body).state, "escalated");
  } finally { w.cleanup(); }
});

test("J8: Vidysea overview then pricing returns the four sources without a judge call", async () => {
  const { w, judge, headers } = await vidyseaGuestWorld();
  try {
    const opts = { headers, ip: "198.51.100.31" };
    const q = "What is Vidysea?";
    const first = await w.handler(anonRequest({ text: q }, opts));
    const a = JSON.parse(first.body).message;
    assert.match(a, /Vidysea helps/);
    const res = await w.handler(anonRequest({ text: "is it free?", context: [{ q, a }], invite: false }, opts));
    assert.equal(res.status, 200);
    const reply = JSON.parse(res.body);
    assert.match(reply.message, /counselling.*package/i);
    assert.deepEqual(reply.sources.map((x: { url: string }) => new URL(x.url).pathname),
      ["/packages", "/contact", "/services/counselling-for-study-abroad", "/student/packages"]);
    // 30 Dec (w21, T-18): a price that was asked for is answered with the public prices and their taxes. Live, moving the page made that answer 8 s slow, so the site's Packages page is the card's button; "open the packages page" still opens it.
    assert.equal(reply.hostAction, undefined);
    assert.match(JSON.stringify(reply.ui), /https:\/\/dev-new\.vidysea\.com\/packages/u);
    const opened = JSON.parse((await w.handler(anonRequest({ text: "open the Vidysea packages page", invite: false }, opts))).body);
    assert.deepEqual(opened.hostAction, { type: "open", url: "https://dev-new.vidysea.com/packages", label: "Packages" });
    assert.deepEqual(reply.message.match(/₹[\d,]+ (?:one-time|per year) \+ applicable taxes/gu), ["₹6,999 one-time + applicable taxes", "₹1,50,000 one-time + applicable taxes", "₹2,00,000 per year + applicable taxes"]);
    assert.deepEqual(judge.calls, []);
  } finally { w.cleanup(); }
});

test("unit 3 context: a Vidysea guest follow-up is resolved with the context topic; no partner ignores context entirely", async () => {
  const { w, judge, headers } = await vidyseaGuestWorld();
  try {
    const res = await w.handler(anonRequest({ text: "and what about fees there?", context: [GERMANY] }, { headers, ip: "198.51.100.31" }));
    assert.equal(res.status, 200);
    assert.ok(w.kb.calls.some((c: { q?: string } | string) => /germany/i.test(typeof c === "string" ? c : JSON.stringify(c)) && /fees/i.test(typeof c === "string" ? c : JSON.stringify(c))), JSON.stringify(w.kb.calls));
    assert.ok(judge.calls.includes(GERMANY.q) && judge.calls.includes("and what about fees there?"), "each q judged on its own");
  } finally { w.cleanup(); }
  const plain = anonWorld();
  try {
    const before = plain.kb.calls.length;
    const a = await plain.handler(anonRequest({ text: "and what about fees there?", context: [GERMANY, { q: "I want to kill myself", a: "" }] }, { ip: "198.51.100.32" }));
    assert.equal(a.status, 200);
    assert.notEqual(JSON.parse(a.body).state, "escalated", "no partner: context is ignored");
    assert.ok(!JSON.stringify(plain.kb.calls.slice(before)).toLowerCase().includes("germany"));
  } finally { plain.cleanup(); }
});

// Unit C1 (3 Dec): the guest route passes the engine's A2UI tool cards through unchanged, and they validate against the public schema.
test("C1: a Vidysea guest's tool-location ask comes back with a tool card whose Open link is the page named in the sources", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-c1-tests";
  const vOrigin = "https://dev-new.vidysea.com";
  const vidysea = await addPartner(store, { id: "vidysea-dev", name: "Vidysea pre-prod", origins: [vOrigin] }, { pepper });
  const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }) } });
  const r = await ask(w, "Where can I compare universities?", { headers: { "x-vc-key": vidysea.keys.pub, origin: vOrigin }, ip: "203.0.113.71" });
  assert.equal(r.status, 200);
  assert.equal(r.json.state, "ok");
  const ui = r.json.ui as [unknown, { updateComponents: { components: { component: string; open?: { href: string } }[] } }];
  assert.ok(Array.isArray(ui) && ui.length === 2, "ui present");
  const urls = ui[1].updateComponents.components.filter((c) => c.component === "ToolCard").map((c) => c.open!.href);
  const catalogUrls = (r.json.sources as { id: string; url: string }[]).filter((s) => /^(?:catalog-|vidysea-public-)/.test(s.id)).map((s) => s.url);
  assert.ok(urls.length >= 1);
  assert.deepEqual(urls, catalogUrls);
  assert.ok(urls.every((u) => u.startsWith("https://")));
});

// 5 Dec site search (privacy review): the guest route passes the engine's hostAction through to the widget, and only for a listed partner.
test("5 Dec site search: a Vidysea guest's 'i want btech from germany' reply carries hostAction; switch off = none; nothing stored", async () => {
  for (const tenants of [["vidysea-dev"], [] as string[]]) {
    const fake = createFakeMongoClient();
    const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
    const pepper = "synthetic-fixture-pepper-for-site-search";
    const origin = "https://dev-new.vidysea.com";
    const partner = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [origin] }, { pepper });
    const judge = lazyGuestJudge();
    const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), guestPrivacyJudge: { provider: judge.provider as never }, siteSearchTenants: tenants } });
    try {
      const res = await w.handler(anonRequest({ text: "i want btech from germany" }, { ip: "198.51.100.61", headers: { "x-vc-key": partner.keys.pub, origin } }));
      assert.equal(res.status, 200);
      const body = JSON.parse(res.body);
      if (tenants.length) assert.equal(body.hostAction?.url, "https://dev-new.vidysea.com/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor");
      else assert.equal("hostAction" in body, false);
      for (const name of Object.keys(nonEmptyCollections(w.fakeDb))) {
        assert.doesNotMatch(JSON.stringify(w.fakeDb.collection(name).all()), /vidysea\.com\/search/, name);
      }
    } finally { w.cleanup(); }
  }
});

// W14 "understand": the route passes deps.understand to the graph. The default for vidysea-dev is shadow: one text-free line, the reply unchanged.
test("W14 understand: a vidysea-dev guest turn logs one text-free chat_understand line and the reply is the same as without it", async () => {
  const lines: Record<string, unknown>[] = [];
  const answer = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en" };
  const understand = { provider: { kind: "mock" as const, model: "u-fake", generate: async () => answer } as never, onTurn: (e: unknown) => { lines.push(e as Record<string, unknown>); } };
  // Review cycle 5: a guest call starts only after the privacy judge said "general", so both worlds carry the same judge.
  const text = "What are my options?";
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-understand";
  const origin = "https://vidysea.synthetic.test";
  const partner = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [origin] }, { pepper });
  const headers = { "x-vc-key": partner.keys.pub, origin };
  const judge = lazyGuestJudge();
  const base = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), guestPrivacyJudge: { provider: judge.provider as never } } });
  const on = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), guestPrivacyJudge: { provider: judge.provider as never }, understand } });
  try {
    const a = await base.handler(anonRequest({ text }, { headers, ip: "198.51.100.41" }));
    const b = await on.handler(anonRequest({ text }, { headers, ip: "198.51.100.42" }));
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.deepEqual(JSON.parse(b.body), JSON.parse(a.body));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(lines.length, 1);
    assert.equal(lines[0]!.event, "chat_understand");
    assert.equal(lines[0]!.site, "vidysea-dev");
    assert.equal(lines[0]!.role, "guest");
    assert.ok(!/options/i.test(JSON.stringify(lines[0])));
  } finally { base.cleanup(); on.cleanup(); }
});

// ---------------------------------------------------------------------------
// Side-by-side: `page` and `outcome` on the guest route. `page` is untrusted display data: a bad one is dropped and never fails the turn.
// ---------------------------------------------------------------------------
const GOOD_PAGE = { v: 1, at: "search", state: "ready", q: "masters in data science in Canada under 10 lakh", shown: 2, rows: [{ name: "Sentinel University Alpha", city: "Toronto" }, { name: "Sentinel University Beta" }] };

test("splitPageField: a good page is returned and removed from the rest; a malformed, oversized or unknown-key page is dropped; nothing throws", () => {
  const good = splitPageField({ text: "hi", page: GOOD_PAGE, invite: false });
  assert.deepEqual(good.page, GOOD_PAGE);
  assert.deepEqual(good.rest, { text: "hi", invite: false });
  const bads: unknown[] = [
    { ...GOOD_PAGE, extra: 1 }, { ...GOOD_PAGE, v: 2 }, { ...GOOD_PAGE, rows: Array.from({ length: 9 }, (_, i) => ({ name: "U" + i })) },
    { ...GOOD_PAGE, rows: [{ name: "x".repeat(121) }] }, { ...GOOD_PAGE, q: "a\u202Eb" },
    { ...GOOD_PAGE, filters: Array.from({ length: 12 }, (_, i) => ({ k: "k" + "a".repeat(i), v: "v".repeat(120) })), rows: Array.from({ length: 8 }, () => ({ name: "n".repeat(120), city: "c".repeat(80), rank: "r".repeat(40), fee: "f".repeat(60) })) },
    "a string", 5, null, [1], {},
  ];
  for (const bad of bads) {
    const r = splitPageField({ text: "hi", page: bad });
    assert.equal(r.page, undefined, JSON.stringify(bad).slice(0, 80));
    assert.equal("page" in r.rest, false);
  }
  assert.equal(splitPageField({ text: "hi" }).page, undefined);
});

test("guestCacheSkipped: a page, an outcome, or a decide tenant with the understand step on bypasses the cache; mode off does not", () => {
  assert.equal(guestCacheSkipped({ page: undefined, outcome: undefined, mode: "off", understand: true }), false);
  assert.equal(guestCacheSkipped({ page: undefined, outcome: undefined, mode: "shadow", understand: true }), false);
  assert.equal(guestCacheSkipped({ page: GOOD_PAGE as never, outcome: undefined, mode: "off", understand: false }), true);
  assert.equal(guestCacheSkipped({ page: undefined, outcome: true, mode: "off", understand: false }), true);
  assert.equal(guestCacheSkipped({ page: undefined, outcome: undefined, mode: "decide", understand: true }), true);
  assert.equal(guestCacheSkipped({ page: undefined, outcome: undefined, mode: "decide", understand: false }), false, "no understand step wired: nothing decides");
});

test("a guest turn with a good, malformed, oversized or unknown-key page is answered 200; a bad page never turns it into a 400", async () => {
  for (const page of [GOOD_PAGE, { ...GOOD_PAGE, extra: 1 }, { ...GOOD_PAGE, v: 9 }, "x".repeat(3000), 42, { ...GOOD_PAGE, rows: Array.from({ length: 30 }, (_, i) => ({ name: "n" + i })) }]) {
    const w = anonWorld();
    try {
      const res = await w.handler(anonRequest({ text: "What are the tuition fees for public universities in Germany?", page }));
      assert.equal(res.status, 200, JSON.stringify(page).slice(0, 60));
    } finally { w.cleanup(); }
  }
});

test("an unknown other key still fails as before; outcome:false is refused; a crisis text with a bad page is still answered", async () => {
  const w = anonWorld();
  try {
    const unknown = await w.handler(anonRequest({ text: "What are the tuition fees for public universities in Germany?", page: GOOD_PAGE, tenant: "x" }));
    assert.equal(unknown.status, 400);
    const falseOutcome = await w.handler(anonRequest({ text: "What are the tuition fees for public universities in Germany?", outcome: false }));
    assert.equal(falseOutcome.status, 400);
    const crisis = await w.handler(anonRequest({ text: "I want to kill myself", page: { junk: true }, outcome: false }));
    assert.equal(crisis.status, 200);
    assert.equal(JSON.parse(crisis.body).state, "escalated");
  } finally { w.cleanup(); }
});

test("page text is never logged or stored: no collection changes because of it and its words are in no log line or output", async () => {
  const w0 = anonWorld();
  const w1 = anonWorld();
  try {
    const q = "What are the tuition fees for public universities in Germany?";
    await w0.handler(anonRequest({ text: q }));
    const { output } = await captureOutput(async () => { await w1.handler(anonRequest({ text: q, page: GOOD_PAGE, outcome: true })); });
    assert.deepEqual(nonEmptyCollections(w1.fakeDb), nonEmptyCollections(w0.fakeDb));
    const everything = JSON.stringify([w1.logs, output, w1.fakeDb.collection("anonymous_counters").all()]);
    assert.doesNotMatch(everything, /Sentinel University|Toronto|masters in data science/);
  } finally { w0.cleanup(); w1.cleanup(); }
});

// The page and the outcome flag must reach the engine on the guest route: the fixed outcome turn is answered from the page alone.
test("guest outcome turn: a good page reaches the engine (the reply holds its rows); no page gives the unreadable line; without the flag the page is not read out", async () => {
  const fake = createFakeMongoClient();
  const store = createMongoPartnerStore(fake.client.db(VC_DB_NAME));
  const pepper = "synthetic-fixture-pepper-for-outcome";
  const origin = "https://vidysea.synthetic.test";
  const partner = await addPartner(store, { id: "vidysea-dev", name: "Vidysea dev", origins: [origin] }, { pepper });
  const headers = { "x-vc-key": partner.keys.pub, origin };
  const { OUTCOME_TURN_TEXT } = await import("@vc/schemas");
  const decideOut = { intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [] };
  const run = async (body: Record<string, unknown>) => {
    const provider = new MockProvider({ responses: { "student-turn-decide": decideOut } });
    const w = anonWorld({ deps: { partners: createPartnerRegistry({ store, pepper }), understand: { provider: provider as never, env: { VC_UNDERSTAND_MODE: "decide" } } } });
    try {
      const res = await w.handler(anonRequest({ invite: false, ...body }, { headers, ip: "203.0.113.31" }));
      assert.equal(res.status, 200, res.body);
      return JSON.parse(res.body) as { message?: string };
    } finally { w.cleanup(); }
  };
  const withPage = await run({ text: OUTCOME_TURN_TEXT, outcome: true, page: GOOD_PAGE });
  assert.match(String(withPage.message), /Sentinel University Alpha/, "the good page was read by the engine");
  const noPage = await run({ text: OUTCOME_TURN_TEXT, outcome: true });
  assert.doesNotMatch(String(noPage.message), /Sentinel University/);
  const badPage = await run({ text: OUTCOME_TURN_TEXT, outcome: true, page: { ...GOOD_PAGE, extra: 1 } });
  assert.doesNotMatch(String(badPage.message), /Sentinel University/, "a bad page is dropped");
  assert.notEqual(String(badPage.message), String(withPage.message));
  const noFlag = await run({ text: OUTCOME_TURN_TEXT, page: GOOD_PAGE });
  assert.doesNotMatch(String(noFlag.message), /Sentinel University Alpha/, "without outcome:true the fixed text is an ordinary turn");
});
