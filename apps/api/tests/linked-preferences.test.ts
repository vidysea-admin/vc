import assert from "node:assert/strict";
import { test } from "node:test";
import { decideProfileFact, markChatThreadTextNotStored, proposeProfileFact } from "@vc/db";
import { devPairingFromEnv } from "../src/dev-pairing.js";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { adult, call, chatWorld, GERMANY_QUESTION, minor, newThread, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const vt = "vidysea-dev", pt = "pathlynks-preprod";
const vid = "preprod.11111111-1111-4111-8111-111111111111";
const pl = "preprod.22222222-2222-4222-8222-222222222222";
const goal = "What is my saved career goal, and which subject did I say I want to study?";
const goalOnly = "What is my saved career goal?";

async function fixture() {
  const persons = devPairingFromEnv({
    VC_TEST_PAIRING_CONFIRMED_SAME_PERSON: "1",
    VC_TEST_VIDYSEA_DEV_SUBJECT: vid, VC_TEST_PATHLYNKS_PREPROD_SUBJECT: pl,
  }, new Map())!;
  const settings = { linked: true, mine: 20, theirs: 20, onCheck: async () => {} };
  const w = chatWorld({ deps: {
    persons: { ...persons, pairing: { ...persons.pairing,
      getPathlynksPairing: async id => settings.linked
        ? persons.pairing.getPathlynksPairing(id) : { ok:true, rows:[] },
    } },
    partners: { authenticate: async () => ({ partnerId: vt, name: "Synthetic", allowedOrigins: [] }) },
    memoryPolicyForTenant: async tenant => {
      if (tenant === pt) await settings.onCheck();
      const maxFacts = tenant === pt ? settings.theirs : settings.mine;
      return { ...DEFAULT_MEMORY_POLICY, maxFacts, longTermEnabled: maxFacts > 0 };
    },
  } });
  const v = await studentToken(adult(vid, vt)), p = await studentToken(adult(pl, pt));
  const vThread = await newThread(w, v, vid), pThread = await newThread(w, p, pl);
  async function save(key: string, value: string, site = pt, at = w.clock.ms, confirmed = true, additional = false) {
    const db = w.deps.dbForTenant(site), studentId = site === pt ? pl : vid;
    const threadId = site === pt ? pThread : vThread;
    const now = new Date(at);
    const fact = await proposeProfileFact(db, { studentId, key, value, threadId, quote: "PRIVATE QUOTE", sourceLang: "en", ...(additional ? {additional} : {}) }, {now});
    assert.ok(fact);
    if (confirmed) await decideProfileFact(db, { studentId, factId: fact.factId, action: "confirm",
      candidateId: fact.pendingChange!.candidateId, expectedVersion: fact.pendingChange!.version, value }, {now});
    return fact.factId;
  }
  const ask = (text: string, clientTurnId: string, site = vt, token?: string, headers?: Record<string,string>) =>
    call(w, "POST", site === pt ? turnsPath(pl,pThread) : turnsPath(vid,vThread),
      { token: token ?? (site === pt ? p : v), body: { text, clientTurnId }, ...(headers ? {headers} : {}) });
  return { w, settings, v, vThread, pThread, save, ask };
}

test("linked preferences come from the latest confirmation, stay out of providers, delivery history and replay", async t => {
  const {w, save, ask, v, vThread} = await fixture();
  t.after(w.cleanup);
  await save("career_goal","Architect", vt, w.clock.ms - 1000);
  await save("career_goal","Doctor");
  await save("intended_major","Biology");
  const res = await ask(goal,"goal");
  assert.equal(res.status,200);
  assert.match(res.json.message,/Doctor.*PathLynks.*2026-11-01/);
  assert.match(res.json.message,/Biology/);
  assert.doesNotMatch(res.body,/Architect|PRIVATE QUOTE/);
  assert.equal(res.json.liveRecord,"linked");
  const replay = await ask(goal,"goal");
  const history = await call(w,"GET",threadsPath(vid)+"/"+vThread,{token:v});
  assert.equal(history.status,200);
  await ask(GERMANY_QUESTION,"general");
  assert.doesNotMatch(JSON.stringify([replay.json,history.json,w.provider.calls,w.logs]),/Doctor|Biology|PRIVATE QUOTE/);
  w.clock.ms += 1000;
  await save("career_goal","Teacher",vt);
  const updated = await ask(goal,"updated",pt);
  assert.match(updated.json.message,/Teacher.*Vidysea/);
  assert.doesNotMatch(updated.body,/Doctor|Architect/);
});

test("direct preference reads are scoped by key, status, source thread, freshness and both caps", async t => {
  const {w, save, ask, settings, pThread} = await fixture();
  t.after(w.cleanup);
  await save("hobby","Travelling",pt,w.clock.ms - 366*86400000);
  await save("target_country","Japan",pt,w.clock.ms - 1000);
  await save("intended_degree","Masters");
  await save("career_goal","Unconfirmed",pt,w.clock.ms,false);
  assert.match((await ask("What is my saved target country?","a")).json.message,/Japan.*PathLynks/);
  assert.match((await ask("What is my intended degree?","b")).json.message,/Masters.*PathLynks/);
  assert.doesNotMatch((await ask("What is my favourite hobby?","c")).body,/Travelling/);
  assert.doesNotMatch((await ask(goal,"d")).body,/Unconfirmed|Japan|Masters/);
  await save("hobby","Coding");
  assert.match((await ask("Meri favourite hobby kya hai?","e")).json.message,/Coding/);
  settings.theirs = 1;
  assert.doesNotMatch((await ask("What is my target country?","f")).body,/Japan/);
  settings.theirs = 20;
  settings.mine = 0;
  assert.doesNotMatch((await ask("What is my intended degree?","g")).body,/Masters/);
  settings.mine = 20;
  await markChatThreadTextNotStored(w.deps.dbForTenant(pt), {studentId:pl,threadId:pThread});
  const withdrawn = await ask("What is my intended degree?","h");
  assert.equal(withdrawn.status,200);
  assert.doesNotMatch(withdrawn.body,/Masters/);
});

test("no cross-site read for proxy, third-party request, unsigned link, guardian withdrawal or disabled partner", async t => {
  const {w, save, ask, settings} = await fixture();
  t.after(w.cleanup);
  await save("career_goal","Surgeon");
  assert.doesNotMatch((await ask(goal,"proxy",vt,"vck_synthetic",{"x-vc-student-id":vid})).body,/Surgeon/);
  assert.doesNotMatch((await ask("What is my friend's career goal?","foreign")).body,/Surgeon/);
  settings.linked = false;
  assert.doesNotMatch((await ask(goal,"unlinked")).body,/Surgeon/);
  settings.linked = true;
  settings.theirs = 0;
  assert.doesNotMatch((await ask(goal,"disabled")).body,/Surgeon/);
  settings.theirs = 20;
  assert.doesNotMatch((await ask(goal,"minor",vt,await studentToken(minor(vid,vt)))).body,/Surgeon/);
});

test("equally recent conflicting decisions need confirmation and a partner erasure during publication invalidates the answer", async t => {
  const {w, save, ask, settings} = await fixture();
  t.after(w.cleanup);
  await save("career_goal","Teacher", vt);
  await save("career_goal","Dentist");
  const tied = await ask(goal,"tied");
  assert.match(tied.json.message,/conflict|different/i);
  assert.doesNotMatch(tied.body,/Teacher|Dentist/);
  w.clock.ms += 1000;
  const factId = await save("career_goal","Surgeon");
  let count = 0;
  settings.onCheck = async () => {
    if (++count === 2) await decideProfileFact(w.deps.dbForTenant(pt),{studentId:pl,factId,action:"erase"});
  };
  const changed = await ask(goal,"revoked");
  assert.equal(changed.status,409);
  assert.equal(changed.json.error,"memory_changed");
  assert.doesNotMatch(changed.body,/Surgeon/);
});

test("a late unlink, policy change, or withdrawal on either thread suppresses a positive answer", async t => {
  for (const action of ["unlink","policy","partner","local"] as const) {
    const {w, save, ask, settings, pThread, vThread} = await fixture();
    t.after(w.cleanup);
    await save("intended_major","Biology");
    let count = 0;
    settings.onCheck = async () => {
      if (++count !== 3) return;
      if (action === "unlink") settings.linked = false;
      else if (action === "policy") settings.theirs = 0;
      else if (action === "partner") await markChatThreadTextNotStored(w.deps.dbForTenant(pt),{studentId:pl,threadId:pThread});
      else await markChatThreadTextNotStored(w.deps.dbForTenant(vt),{studentId:vid,threadId:vThread});
    };
    const read = await ask("What is my intended major?","withdraw");
    assert.ok(count >= 3, action);
    assert.equal(read.status,409,action);
    assert.doesNotMatch(read.body,/Biology/);
  }
});

test("a newer partner preference outside the cap cannot revive an older local preference", async t => {
  const {w, save, ask, settings} = await fixture();
  t.after(w.cleanup);
  await save("career_goal","Architect",vt,w.clock.ms - 5000);
  await save("career_goal","Doctor",pt,w.clock.ms - 4000);
  await save("hobby","Chess",pt,w.clock.ms - 3000);
  settings.theirs = 1;
  const read = await ask(goalOnly,"capped");
  assert.equal(read.status,200);
  assert.doesNotMatch(read.body,/Doctor|Architect|Chess/);
  settings.theirs = 20;
  assert.match((await ask(goalOnly,"restored")).json.message,/Doctor/);
});

test("23 Dec: several hobbies saved on one site are all told, and one of them with a link in it is left out", async t => {
  const {w, save, ask} = await fixture();
  t.after(w.cleanup);
  await save("hobby","Chess",pt,w.clock.ms - 2000);
  await save("hobby","Coding",pt,w.clock.ms - 1000,true,true);
  assert.match((await ask("What is my hobby?","two")).json.message,/^Your hobbies are Coding and Chess \(confirmed on PathLynks, 2026-11-01\)\.$/);
  await save("hobby","see example.invalid/x",pt,w.clock.ms,true,true);
  const read = await ask("What is my hobby?","three");
  assert.match(read.json.message,/Your hobbies are Coding and Chess/);
  assert.doesNotMatch(read.body,/example/);
});

test("a future partner decision cannot reveal an older local hobby", async t => {
  const {w, save, ask} = await fixture();
  t.after(w.cleanup);
  await save("hobby","Swimming",vt,w.clock.ms - 1000);
  await save("hobby","Travelling",pt,w.clock.ms + 1000);
  const read = await ask("What is my hobby?","future");
  assert.equal(read.status,200);
  assert.doesNotMatch(read.body,/Swimming|Travelling/);
});

for (const action of ["unlink","policy","local","revision"] as const) {
  test(`final partner validation racing local ${action} cannot publish a linked preference`, async t => {
    const {w, save, ask, settings, vThread} = await fixture();
    t.after(w.cleanup);
    await save("career_goal","Doctor");
    let count = 0;
    settings.onCheck = async () => {
      if (++count !== 8) return;
      if (action === "unlink") settings.linked = false;
      else if (action === "policy") settings.mine = 0;
      else if (action === "revision") await save("hobby","Coding",vt);
      else await markChatThreadTextNotStored(w.deps.dbForTenant(vt),{studentId:vid,threadId:vThread});
    };
    const read = await ask(goalOnly,"last-check");
    assert.ok(count >= 8);
    assert.equal(read.status,409);
    assert.doesNotMatch(read.body,/Doctor/);
  });
}

test("23 Dec: a save that threw once on the other site hides its preferences for minutes, not for good", async t => {
  const {w, save, ask} = await fixture();
  t.after(w.cleanup);
  await save("career_goal","Surgeon");
  await w.deps.dbForTenant(pt).collection("student_usage").updateOne({_id:"memory:"+pl,studentId:pl} as never,
    {$set:{pendingDecisions:1,pendingSince:new Date(w.clock.ms).toISOString()}} as never);
  w.clock.ms += 60_000;
  assert.doesNotMatch((await ask(goalOnly,"soon")).body,/Surgeon/);
  w.clock.ms += 9 * 60_000;
  assert.match((await ask(goalOnly,"later")).json.message,/Surgeon/);
});
