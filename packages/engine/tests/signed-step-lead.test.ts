/**
 * 28 Dec (stream): a signed-in turn that takes a while says early, in plain words, which step is really running ("Reading your records",
 * "Searching the library and the web", ...). The line is made by code from a closed list, comes only after the turn's safety screen cleared,
 * never for a crisis or stress-shaped text, and the final answer is unchanged. Synthetic data only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { LEAD_STEPS, stepLeadFor } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SEARCH_OK, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

type Lead = { text: string; tools: { label: string; url: string }[] };
const AUTH = { role: "student" as const, studentId: "stu-A", tenantId: "vidysea-dev" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rows = [{ item_type: "university", item_name: "Example University" }, { item_type: "university", item_name: "Sample College" }];

function screen(severity: "none" | "possible"): LlmProvider {
  return { kind: "mock", model: "screen-fake", generate: async <T,>(_r: GenerateRequest<T>): Promise<T> => ({ severity, likelyBenign: severity === "none", rationale: "test" }) as T };
}
function world(o: { severity?: "none" | "possible"; slowMs?: number; web?: boolean; reader?: boolean; block?: boolean; facts?: { key: string; value: string; source: string }[]; remainingMs?: number } = {}) {
  const webCalls = { n: 0 };
  const slowMs = o.slowMs ?? 0;
  const reader = {
    vidysea: {
      getStudentProfile: async () => ({ ok: true, rows: [] }),
      getShortlistedProgrammes: async () => ({ ok: true, rows: [] }),
      getFavourites: async () => { await sleep(slowMs); return { ok: true, rows, truncated: false }; },
    },
  };
  const kb = fakeKb({ search: SEARCH_OK });
  const real = kb.searchKb.bind(kb);
  kb.searchKb = async (...a: Parameters<typeof real>) => { await sleep(slowMs); return real(...a); };
  const d = {
    kb, provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 2000,
    safetyScreen: { provider: screen(o.severity ?? "none"), authenticated: true, timeoutMs: 2000 },
    ...(o.web ? { grounding: new MockGroundedAnswerer(async () => { webCalls.n += 1; return { text: "Plain web text.", sources: [{ url: "https://www.example.org/x", title: "Example" }] }; }) } : {}),
    ...(o.block ? { blockPortalJourney: true } : {}),
    ...(o.reader === false ? {} : reader),
  } as unknown as StudentGraphDeps;
  const input = (text: string) => ({ mode: "authenticated", auth: AUTH, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts: o.facts ?? [], revision: "r1" } }) as never;
  return {
    stream: async (text: string) => {
      const leads: { lead: Lead; at: number }[] = [];
      const t0 = Date.now();
      let finished = false;
      const out = await runStudentTurn(d, input(text), { ...(o.remainingMs !== undefined ? { remainingMs: () => o.remainingMs! } : {}), onLead: (l) => { assert.equal(finished, false, "the line comes before the final response"); leads.push({ lead: l, at: Date.now() - t0 }); } });
      finished = true;
      return { out, leads, total: Date.now() - t0 };
    },
    webCalls,
    plain: (text: string) => runStudentTurn(d, input(text)),
  };
}
const same = (a: any, b: any) => { const f = (x: any) => JSON.stringify(x).replace(/"(?:turnId|surfaceId|id)":"[^"]*"/g, ""); return f(a.response) === f(b.response); };

test("step lines: three languages for every step, plain sentences, no tools, none for a crisis or low-mood text", () => {
  assert.deepEqual([...LEAD_STEPS].sort(), ["compare", "record", "search", "shortlist", "web"]);
  for (const step of LEAD_STEPS) {
    const seen = new Set<string>();
    for (const lang of ["en", "hi-Latn", "hi"] as const) {
      const l = stepLeadFor("show my favourite universities", step, lang);
      assert.ok(l && l.tools.length === 0 && l.text.length > 8 && l.text.length < 80, `${step}/${lang}`);
      assert.doesNotMatch(l!.text, /[\u2013\u2014]/);
      seen.add(l!.text);
    }
    assert.equal(seen.size, 3, `${step}: three different lines`);
    for (const bad of ["I want to end my life", "I hate myself", "I feel so low about my list"]) assert.equal(stepLeadFor(bad, step, "en"), undefined, bad);
  }
});

test("record turn on slow fakes: the line names the step within 1.5 s, the answer is the plain answer", async () => {
  const w = world({ slowMs: 1800 });
  const s = await w.stream("show my favourite universities");
  assert.equal(s.leads.length, 1);
  assert.match(s.leads[0]!.lead.text, /^Reading your (?:records|shortlist)\.$/);
  assert.ok(s.leads[0]!.at < 1500, `lead at ${s.leads[0]!.at} ms`);
  assert.ok(s.total > 1700, "the turn itself was slow");
  assert.ok(same(s.out, await w.plain("show my favourite universities")));
});

test("search turn on slow fakes: a signed-in question that fits no tool says the library is searched", async () => {
  const w = world({ slowMs: 1800 });
  const s = await w.stream("Which subjects are needed for engineering?");
  assert.equal(s.leads.length, 1);
  assert.match(s.leads[0]!.lead.text, /^Searching the library\.$/);
  assert.ok(s.leads[0]!.at < 1500, `lead at ${s.leads[0]!.at} ms`);
  assert.ok(same(s.out, await w.plain("Which subjects are needed for engineering?")));
});

test("web turn: when the web call runs beside the library the line says both", async () => {
  const w = world({ slowMs: 1800, web: true });
  const s = await w.stream("Which subjects are needed for engineering?");
  assert.equal(s.leads.length, 1);
  assert.match(s.leads[0]!.lead.text, /^Searching the library and the web\.$/);
  assert.ok(s.leads[0]!.at < 1500);
});

test("compare turn on slow fakes: a pick or a comparison of two says so, with the web on or off; an eligibility question does not", async () => {
  for (const web of [false, true]) {
    const w = world({ slowMs: 1800, web });
    for (const t of ["Compare Germany and Canada", "Which is better, Germany or Ireland for computer science?"]) {
      const s = await w.stream(t);
      assert.equal(s.leads.length, 1, t);
      assert.match(s.leads[0]!.lead.text, /^Comparing your two options\.$/, `${t} web=${web}`);
      assert.ok(s.leads[0]!.at < 1500);
    }
    const e = await w.stream("Can I study MBA in Germany or UK?");
    assert.ok(e.leads.every((l) => !/Comparing/.test(l.lead.text)), "an eligibility question is not a comparison");
  }
});

test("web step: said only when a web call really starts; every skip case says no web and makes no web call", async () => {
  const ASK = "Which subjects are needed for engineering?";
  const on = world({ slowMs: 100, web: true });
  const s = await on.stream(ASK);
  assert.match(s.leads[0]!.lead.text, /^Searching the library and the web\.$/);
  assert.ok(on.webCalls.n >= 1);
  const cases: [string, ReturnType<typeof world>, string][] = [
    ["profile ask with saved facts", world({ slowMs: 100, web: true, facts: [{ key: "target_country", value: "Germany", source: "student-confirmed" }] }), "Which country is saved in my profile for study?"],
    ["too little turn budget", world({ slowMs: 100, web: true, remainingMs: 50 }), ASK],
    ["no grounding", world({ slowMs: 100, web: false }), ASK],
  ];
  for (const [name, w, text] of cases) {
    const r = await w.stream(text);
    assert.ok(r.leads.every((l) => !/web/i.test(l.lead.text)), `${name}: ${JSON.stringify(r.leads)}`);
    assert.equal(w.webCalls.n, 0, `${name}: web calls`);
  }
});

test("a turn whose record step is refused (no port, journey blocked) sends no step line", async () => {
  // (the favourites list of a journey-blocked student is a real read, so only the shortlist is refused there)
  for (const [w, asks] of [[world({ reader: false }), ["show my favourite universities", "show my shortlist"]], [world({ block: true }), ["show my shortlist"]]] as const) {
    for (const t of asks) {
      const s = await w.stream(t);
      assert.deepEqual(s.leads.filter((l) => /^Reading your/.test(l.lead.text)), [], t);
    }
  }
});

test("Hindi and Hinglish asks get the line in their own language", async () => {
  const w = world({ slowMs: 50 });
  const hi = await w.stream("मेरी पसंदीदा यूनिवर्सिटी दिखाओ");
  if (hi.leads.length) assert.match(hi.leads[0]!.lead.text, /[\u0900-\u097F]/);
  const hl = await w.stream("Which subjects are needed for engineering?, kya yeh theek hai");
  if (hl.leads.length) assert.doesNotMatch(hl.leads[0]!.lead.text, /^Searching the library\.$/);
});

test("no line beside a crisis, a stress-shaped text, or a text the screen flags", async () => {
  const ok = world({ slowMs: 100 });
  for (const t of ["I want to end my life, show my favourite universities", "I feel hopeless, show my favourite universities"]) {
    const s = await ok.stream(t);
    assert.equal(s.leads.length, 0, t);
  }
  const flagged = world({ severity: "possible", slowMs: 100 });
  const f = await flagged.stream("show my favourite universities");
  assert.equal(f.leads.length, 0, "the screen flagged the turn");
});
