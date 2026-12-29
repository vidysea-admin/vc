import assert from "node:assert/strict";
import { test } from "node:test";
import { COLLECTION_NAMES, markChatThreadTextNotStored } from "@vc/db";
import type { StudentTurnResult } from "@vc/engine";
import { MockProvider } from "@vc/providers";
import type { ChatApiDeps, TurnUsageSink } from "../src/chat.js";
import { DEFAULT_MEMORY_POLICY, NO_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, CRISIS_TEXT, everythingStored, minor, newThread, settle, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const id = "preprod.11111111-1111-4111-8111-111111111111";
const pl = {
  tenant: "pathlynks-preprod",
  text: "What are my top 3 career categories and their fit scores?",
  fact: { key: "career_matches", source: "pathlynks" as const, value: "Synthetic A (fit: 82.5); Synthetic B (fit: High); Synthetic C" },
  table: { kind: "categories", rows: [["Synthetic A", "fit score 82.5"], ["Synthetic B", "fit band: High"], ["Synthetic C", "fit score unavailable"]] },
};
const vy = {
  tenant: "vidysea-dev",
  text: "Show my shortlisted programmes.",
  fact: { key: "shortlist", source: "vidysea" as const, value: "Synthetic MSc (at: Sample College, decision: pending); Synthetic BSc (at: Other University)" },
  table: { kind: "shortlist", rows: [["Synthetic MSc", "Sample College"], ["Synthetic BSc", "Other University"]] },
};
const privateData = /liveTable|recordRows|Synthetic [A-Z]|Sample College|Other University/;

function world(site: typeof pl | typeof vy, deps: Partial<ChatApiDeps> = {}) {
  return chatWorld({ deps: {
    profile: { facts: async () => [site.fact] },
    memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY }),
    ...deps,
  } });
}

for (const site of [pl, vy]) {
  test("T-055.12 " + site.tenant + " delivers the signed list once and replays only a neutral receipt", async () => {
    const extracted: unknown[] = [];
    const w = world(site, { extractFacts: async t => { extracted.push(t.response); return []; } });
    try {
      const token = await studentToken(adult(id, site.tenant)), thread = await newThread(w, token, id);
      const ask = () => call(w, "POST", turnsPath(id, thread), { token, body: { text: site.text, clientTurnId: "live" } });
      const fresh = await ask();
      assert.equal(fresh.status, 200, fresh.body);
      assert.deepEqual(fresh.json.liveTable, site.table, fresh.body);
      assert.equal(fresh.json.recordRows, undefined);
      assert.equal(fresh.json.ui?.[0].createSurface.surfaceId, "vc_tools");
      const lines = site.table.rows.map(([a, b], i) => site === pl ? (i + 1) + ". " + a + " (" + b + ")" : "- " + a + " at " + b);
      assert.deepEqual(fresh.json.message.split("\n").slice(1, lines.length + 1), lines);
      await settle();
      assert.deepEqual(extracted, []);
      assert.doesNotMatch(everythingStored(w.fakeDb), privateData);
      assert.doesNotMatch(JSON.stringify([w.logs, w.provider.calls]), privateData);
      const turns = w.fakeDb.collection<{ _id: string; role: string; response?: Record<string, unknown> }>(COLLECTION_NAMES.chat_turns);
      const row = turns.all().find(t => t.role === "assistant");
      assert.ok(row?.response);
      for (const liveTable of [undefined, site.table, { rows: "malformed" }]) {
        if (liveTable) await turns.updateOne({ _id: row._id }, { $set: { response: { ...row.response, liveTable } } });
        const replay = await ask();
        assert.equal(replay.status, 200, replay.body);
        assert.match(replay.json.message, /checked live/);
        assert.doesNotMatch(replay.body, privateData);
        const history = await call(w, "GET", threadsPath(id) + "/" + thread, { token });
        assert.equal(history.status, 200);
        assert.doesNotMatch(history.body, privateData);
      }
    } finally { w.cleanup(); }
  });

  test("T-055.12 " + site.tenant + " needs the verified owner and consent, including on the host proxy", async () => {
    const w = world(site, { partners: { authenticate: async () => ({ partnerId: site.tenant, name: "Test", allowedOrigins: [] }) } });
    try {
      for (const [owner, consent] of [[id, true], [id, false], [id.slice(8), true]] as const) {
        const headers = { "x-vc-student-id": owner, "x-vc-student-age": "15", "x-vc-guardian-consent": String(consent) };
        const post = (path: string, body: object) => call(w, "POST", path, { token: "vck_synthetic", headers, body });
        const thread = await post(threadsPath(owner), {});
        assert.equal(thread.status, 201);
        const reply = await post(turnsPath(owner, thread.json.threadId), { text: site.text });
        assert.equal(reply.status, 200);
        assert.deepEqual(reply.json.liveTable, owner === id && consent ? site.table : undefined, reply.body);
      }
      const token = await studentToken(adult(id, site.tenant)), thread = await newThread(w, token, id);
      const path = turnsPath(id, thread);
      const wrong = await studentToken(adult("syn-elsewhere", site.tenant));
      assert.equal((await call(w, "POST", path, { token: wrong, body: { text: site.text } })).status, 404);
      assert.equal((await call(w, "POST", path, { token, body: { text: site.text, liveTable: site.table } })).status, 400);
      for (const [claims, text] of [
        [minor(id, site.tenant), site.text], [adult(id, site.tenant), "I'm stressed. " + site.text],
        [adult(id, site.tenant), CRISIS_TEXT + " " + site.text], [adult(id, site.tenant), "Don't " + site.text],
        [adult(id, site.tenant.split("-")[0]), site.text],
      ] as const) {
        const auth = await studentToken(claims), own = await newThread(w, auth, id);
        const res = await call(w, "POST", turnsPath(id, own), { token: auth, body: { text } });
        assert.equal(res.status, 200, res.body);
        assert.equal(res.json.liveTable, undefined, res.body);
      }
    } finally { w.cleanup(); }
  });
}

// 22 Dec: "remember ..." beside a live record. The rows, their receipt and their check stay word for word as they were; the note comes after them.
const ASK_AND_REMEMBER = { [pl.tenant]: ["Show my career matches.", "Remember that I want to study in Canada, and show my career matches."], [vy.tenant]: [vy.text, vy.text + " Also remember that I want to study in Canada."] } as Record<string, [string, string]>;
for (const site of [pl, vy]) {
  test("remember on a live record turn, " + site.tenant + ": the table and its stored receipt are unchanged and the note follows it", async () => {
    const provider = new MockProvider({ responses: { "student-turn-decide": { intent: "guidance", about: "remember_too", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [] } as never } });
    const heard: string[] = [];
    const deps = { graph: { understand: { provider, env: {}, onTurn: () => undefined } }, extractFacts: async (t: { text: string }) => { heard.push(t.text); return [{ key: "target_country", value: "Canada" }]; } } as never;
    const w = world(site, deps), plain = world(site);
    try {
      const token = await studentToken(adult(id, site.tenant)), thread = await newThread(w, token, id), other = await newThread(plain, token, id);
      const [ask, text] = ASK_AND_REMEMBER[site.tenant]!;
      const without = await call(plain, "POST", turnsPath(id, other), { token, body: { text: ask } });
      const res = await call(w, "POST", turnsPath(id, thread), { token, body: { text, clientTurnId: "live" } });
      assert.equal(res.status, 200, res.body);
      assert.deepEqual(res.json.liveTable, without.json.liveTable);
      assert.equal(res.json.liveTable !== undefined, site === vy, "the plain PathLynks matches come as text and chips, the Vidysea shortlist as a table");
      assert.deepEqual(heard, [text]);
      const note = "\n\nI also noted this:\n\u2022 Target country: Canada\n\nIt is not saved yet. Press Save on the card to keep it.";
      assert.equal(res.json.message, without.json.message + note, "the note is the last thing, with its own bullet");
      assert.equal(res.json.memoryConfirmation?.value, "Canada");
      await settle();
      const stored = (x: typeof w) => x.fakeDb.collection<{ role: string; response?: { message?: string } }>(COLLECTION_NAMES.chat_turns).all().find((t) => t.role === "assistant")?.response?.message;
      assert.equal(stored(w), stored(plain), "the stored receipt is the one of the plain question");
      assert.doesNotMatch(everythingStored(w.fakeDb), privateData);
    } finally { w.cleanup(); plain.cleanup(); }
  });
}

// Exercise the API boundary independently of graph validation by altering an
// actual graph return in the existing in-process usage wrapper.
function intercept(change: (result: StudentTurnResult) => void, record: TurnUsageSink["record"] = async () => {}): TurnUsageSink {
  return { record, async scope(run) {
    const result = await run({ inputTokens: 0, outputTokens: 0, costUsd: 0 });
    change(result as StudentTurnResult);
    return result;
  } };
}

// Ordinary matches can carry names in plain text and option chips without
// producing table rows. Verify the API boundary for both ways of reading them.
for (const source of ["signed", "direct", "careers-only"]) {
  for (const mode of ["live", "missing", "malformed", "withdrawn"]) {
    test("SH16 plain matches " + source + " / " + mode, async t => {
      const extracted: unknown[] = [], readers: string[] = [];
      const blocked = /Engineering|Design|Civil Engineer|Spatial reasoning|Synthetic B|fit: 82|fit: 71/i;
      let category = "Engineering", usage = 0, thread = "", reportReads = 0, profileReads = 0;
      const unavailable = async () => ({status:"unavailable" as const});
      const w = world(pl, {
        profile:{facts:async()=>{
          profileReads++;
          return [{...pl.fact,value:category+" (fit: 82); Synthetic B (fit: 71)"}];
        }},
        ...(source==="signed" ? {} : {
          pathlynksTenantId:pl.tenant,
          pathlynks:{
            getStudentProfile:unavailable, getSavedCareers:unavailable, getCompareList:unavailable,
            getAssessmentStatus:unavailable, getCombinedReportSummary:async()=>{ reportReads++; return unavailable(); },
            getCategoryFits:async (owner:string)=>{
              readers.push(owner);
              return {status:"ok" as const,data:source==="careers-only" ? [] : [{category,fitScore:82}]};
            },
            getCareerFits:async (owner:string)=>{
              readers.push(owner);
              return {status:"ok" as const,data:[{topCareers:[category==="Engineering"?"Civil Engineer":"Product Designer"]}]};
            },
            getTraitScores:async (owner:string)=>{
              readers.push(owner);
              return {status:"ok" as const,data:[{trait:"Spatial reasoning",level:"High"}]};
            },
          },
        }),
        extractFacts:async turn=>{extracted.push(turn.response);return [];},
        usage:intercept(result=>{
          assert.equal(result.recordRows,undefined);
          if (mode==="missing") delete result.liveCareerRanking;
          if (mode==="malformed") Object.assign(result,{liveCareerRanking:"yes"});
        },async()=>{
          usage++;
          if (mode==="withdrawn") await markChatThreadTextNotStored(w.deps.dbForTenant(pl.tenant),{studentId:id,threadId:thread});
        }),
      });
      t.after(w.cleanup);
      const token = await studentToken(adult(id,pl.tenant));
      thread = await newThread(w,token,id);
      const ask = (clientTurnId:string) => call(w,"POST",turnsPath(id,thread),{
        token,body:{text:"Show my career matches.",clientTurnId},
      });
      const fresh = await ask("match-one");
      const expected = source==="signed" ? [] : [id,id,id];
      assert.deepEqual(readers,expected);
      if (mode==="live") {
        assert.equal(fresh.status,200);
        assert.match(fresh.json.message,source==="careers-only" ? /Civil Engineer/ : /Engineering.*82/);
        if (source==="signed") {
          assert.match(JSON.stringify(fresh.json.ui ?? []),/Chips.*Engineering/);
          assert.ok(fresh.json.sources.length>0);
        } else assert.match(fresh.json.message,/Spatial reasoning.*[\s\S]*Sources: Pathlynks/);
        category="Design";
        const readsBeforeRetry = profileReads;
        const replay = await ask("match-one");
        assert.equal(replay.status,200);
        assert.equal(profileReads,readsBeforeRetry);
        assert.match(replay.json.message,/checked live/);
        assert.doesNotMatch(replay.body,blocked);
        assert.deepEqual(readers,expected);
        assert.equal(usage,1);
        w.clock.ms+=1500;
        const updated = await ask("match-two");
        assert.equal(updated.status,200);
        assert.ok(profileReads>readsBeforeRetry);
        assert.match(updated.json.message,/Design/);
        assert.doesNotMatch(updated.body,/Engineering|Civil Engineer/);
        assert.deepEqual(readers,[...expected,...expected]);
        assert.equal(usage,2);
      } else {
        assert.equal(fresh.status,mode==="withdrawn" ? 409 : 404);
        assert.doesNotMatch(fresh.body,blocked);
        assert.equal(usage,mode==="withdrawn" ? 1 : 0);
      }
      await settle();
      assert.equal(reportReads,0);
      assert.deepEqual(extracted,[]);
      const history = await call(w,"GET",threadsPath(id)+"/"+thread,{token});
      assert.equal(history.status,200);
      if (mode==="live") assert.match(history.body,/checked live/);
      assert.doesNotMatch(history.body+everythingStored(w.fakeDb)+JSON.stringify(w.logs),blocked);
    });
  }
}

test("T-055.12 a response field cannot issue a table, including on retryable responses", async () => {
  for (const [retryable, liveTable] of [[false, pl.table], [false, { bad: true }], [true, pl.table]] as const) {
    const extracted: unknown[] = [];
    const w = world(pl, {
      usage: intercept(result => {
        result.retryable = retryable;
        Object.assign(result.response, { liveTable });
      }),
      extractFacts: async t => { extracted.push(t.response); return []; },
    });
    try {
      const token = await studentToken(adult(id, pl.tenant)), thread = await newThread(w, token, id);
      const reply = await call(w, "POST", turnsPath(id, thread), { token, body: { text: "Hello" } });
      assert.equal(reply.status, 200, reply.body);
      assert.equal(reply.json.liveTable, undefined);
      await settle();
      assert.equal(extracted.length, retryable ? 0 : 1);
      assert.doesNotMatch(JSON.stringify(extracted) + everythingStored(w.fakeDb), /liveTable/);
    } finally { w.cleanup(); }
  }
});

for (const site of [pl, vy]) test("T-055.12 " + site.tenant + " rejects inconsistent live results before any disclosure", async () => {
  const changes: ((result: StudentTurnResult) => void)[] = [
    r => { if (site === pl) delete r.liveCareerRanking; else delete r.livePortalResult; },
    r => { r.selectedTool = "search_kb"; },
    r => { Object.assign(r, { recordRows: site === pl ? vy.table : pl.table }); },
    r => { r.response.hostAction = { type: "open", label: "Open", url: "https://example.test" }; },
    r => { r.response.matchCheck = "categories"; },
    r => { r.retryable = true; },
    r => { r.response.state = "no_sourced_answer"; },
  ];
  for (const change of changes) {
    const extracted: unknown[] = [];
    const w = world(site, {
      usage: intercept(change),
      extractFacts: async t => { extracted.push(t.response); return []; },
    });
    try {
      const token = await studentToken(adult(id, site.tenant)), thread = await newThread(w, token, id);
      const ask = () => call(w, "POST", turnsPath(id, thread), { token, body: { text: site.text, clientTurnId: "inconsistent" } });
      for (const result of [await ask(), await ask()]) {
        assert.equal(result.status, 404, String(change));
        assert.doesNotMatch(result.body, privateData);
      }
      await settle();
      assert.deepEqual(extracted, []);
      const history = await call(w, "GET", threadsPath(id) + "/" + thread, { token });
      assert.equal(history.status, 200);
      assert.doesNotMatch(history.body + everythingStored(w.fakeDb), privateData);
    } finally { w.cleanup(); }
  }
});

test("T-055.12 require a complete contiguous block of rows", async () => {
  const changes: ((result: StudentTurnResult) => void)[] = [
    r => { r.response.message = r.response.message!.replace(/^[^\n]+/, "I cannot show these records."); },
    r => { r.response.message = r.response.message!.replace(/^[^\n]+/, "I can verify 2 of the 10 requested career categories on PathLynks."); },
    r => { r.response.message = r.response.message!.replace("82.5", "82"); },
    r => { r.response.message = r.response.message!.replace("\n2.", "\nextra\n2."); },
    r => { r.response.message = r.response.message!.split("\n3.")[0]; },
    r => { r.response.message += "\n4. Extra (fit score 100)"; },
    r => { Object.assign(r, { recordRows: { ...pl.table, rows: pl.table.rows.slice(0, 2) } }); },
    r => { Object.assign(r, { recordRows: { ...pl.table, extra: true } }); },
  ];
  for (const change of changes) {
    const w = world(pl, { usage: intercept(change) });
    try {
      const token = await studentToken(adult(id, pl.tenant)), thread = await newThread(w, token, id);
      const reply = await call(w, "POST", turnsPath(id, thread), { token, body: { text: pl.text } });
      assert.equal(reply.status, 200, reply.body);
      assert.equal(reply.json.liveTable, undefined, String(change));
    } finally { w.cleanup(); }
  }
});

test("T-055.12 withdrawal while the neutral receipt is being counted withholds personal rows", async () => {
  for (const site of [pl, vy]) {
    let revoked = false;
    const w = world(site, {
      memoryPolicyForTenant: async () => ({ ...(revoked ? NO_MEMORY_POLICY : DEFAULT_MEMORY_POLICY) }),
      usage: intercept(() => {}, async () => { revoked = true; }),
    });
    try {
      const token = await studentToken(adult(id, site.tenant)), thread = await newThread(w, token, id);
      const res = await call(w, "POST", turnsPath(id, thread), { token, body: { text: site.text } });
      assert.equal(res.status, 409, res.body);
      assert.equal(res.json.error, "memory_changed");
      assert.doesNotMatch(res.body + everythingStored(w.fakeDb), privateData);
    } finally { w.cleanup(); }
  }
});

for (const site of [pl, { ...vy, text: "Compare my shortlist.", fact: { ...vy.fact, value: "Arts (at: North); Science" } }]) {
  test("T-055.12 " + site.tenant + " also rechecks a plain personal answer without a table", async () => {
    for (const withdrawal of ["none", "policy", "thread"]) {
      let revoked = false, threadId = "";
      const w = world(site, {
        memoryPolicyForTenant: async () => ({ ...(revoked ? NO_MEMORY_POLICY : DEFAULT_MEMORY_POLICY) }),
        usage: intercept(result => {
          // Simulate an older ranking reader with no table. The incomplete
          // signed shortlist reaches the fallback through the real parser.
          if (site === pl) delete result.recordRows;
          assert.equal(result.recordRows, undefined);
        }, async () => {
          if (withdrawal === "policy") revoked = true;
          if (withdrawal === "thread") await markChatThreadTextNotStored(w.deps.dbForTenant(site.tenant), { studentId: id, threadId });
        }),
      });
      try {
        const token = await studentToken(adult(id, site.tenant));
        threadId = await newThread(w, token, id);
        const reply = await call(w, "POST", turnsPath(id, threadId), { token, body: { text: site.text } });
        const names = site === pl ? /Synthetic A/ : /Arts at North|Science/;
        assert.doesNotMatch(everythingStored(w.fakeDb), names);
        assert.equal(reply.json.liveTable, undefined);
        if (withdrawal === "none") {
          assert.equal(reply.status, 200, reply.body);
          assert.match(reply.json.message, names);
        } else {
          assert.equal(reply.status, 409, reply.body);
          assert.equal(reply.json.error, "memory_changed");
          assert.doesNotMatch(reply.body, names);
        }
      } finally { w.cleanup(); }
    }
  });
}

// 28 Dec (unit next): the "what should I do next" plans state what the student's records say (counts, near dates, saved careers). They are delivered once and stored as a receipt only.
// 29 Dec: the same for the own test scores (Vidysea) and the assessments that are left (PathLynks), both answered beside a page button.
for (const [site, tool, grant] of [[vy, "vidysea_progress", "vidysea_list"], [pl, "navigate_steps", "activity"], [vy, "navigate_steps", "vidysea_list"], [pl, "navigate_steps", "assessment"]] as const) {
  test(`28 Dec next-plan ${site.tenant} ${tool} ${grant}: the plan is shown once and only a neutral receipt is stored and replayed`, async () => {
    const extracted: unknown[] = [];
    const w = world(site, {
      usage: intercept(result => { result.selectedTool = tool; Object.assign(result, { livePortalResult: grant }); result.response.message = "1. SECRET-PLAN-STEP: your shortlist is empty."; }),
      extractFacts: async t => { extracted.push(t.response); return []; },
    });
    try {
      const token = await studentToken(adult(id, site.tenant)), thread = await newThread(w, token, id);
      const ask = () => call(w, "POST", turnsPath(id, thread), { token, body: { text: "What should I do next?", clientTurnId: "plan" } });
      const fresh = await ask();
      assert.equal(fresh.status, 200, fresh.body);
      assert.match(fresh.json.message, /SECRET-PLAN-STEP/);
      await settle();
      assert.deepEqual(extracted, []);
      assert.doesNotMatch(everythingStored(w.fakeDb), /SECRET-PLAN-STEP|shortlist is empty/);
      const replay = await ask();
      assert.equal(replay.status, 200, replay.body);
      assert.match(replay.json.message, /checked live/);
      assert.doesNotMatch(replay.body, /SECRET-PLAN-STEP/);
      const history = await call(w, "GET", threadsPath(id) + "/" + thread, { token });
      assert.doesNotMatch(history.body + everythingStored(w.fakeDb), /SECRET-PLAN-STEP/);
    } finally { w.cleanup(); }
  });
}
test("28 Dec next-plan: the grant is refused on the wrong tool or the wrong site", async () => {
  for (const [site, tool, grant, open] of [[vy, "search_kb", "vidysea_list"], [pl, "search_kb", "activity"], [pl, "vidysea_progress", "vidysea_list"],
    [pl, "navigate_steps", "vidysea_list"], [vy, "navigate_steps", "assessment"], [vy, "navigate_steps", "activity"], [pl, "search_kb", "assessment"], [vy, "navigate_steps", "vidysea_list", "https://dev-new.vidysea.com/student/tests"], [pl, "navigate_steps", "assessment", "https://preprodpathlynks.vidysea.com/assessments"]] as const) {
    const w = world(site, { usage: intercept(result => { result.selectedTool = tool; Object.assign(result, { livePortalResult: grant }); result.response.message = "SECRET-PLAN-STEP"; if (open) result.response.hostAction = { type: "open", url: open, label: "Open" }; }) });
    try {
      const token = await studentToken(adult(id, site.tenant)), thread = await newThread(w, token, id);
      const r = await call(w, "POST", turnsPath(id, thread), { token, body: { text: "What should I do next?", clientTurnId: "bad" } });
      assert.equal(r.status, 404, r.body);
      assert.doesNotMatch(r.body + everythingStored(w.fakeDb), /SECRET-PLAN-STEP/);
    } finally { w.cleanup(); }
  }
});
