import assert from "node:assert/strict";
import { test } from "node:test";
import { COLLECTION_NAMES } from "@vc/db";
import { devPairingFromEnv } from "../src/dev-pairing.js";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import {
  adult, call, chatWorld, CRISIS_TEXT, everythingStored, minor, newThread, settle,
  studentToken, threadsPath, turnsPath,
} from "./chat-fixtures.js";

const pl = "pathlynks-preprod", vy = "vidysea-dev";
const id = "syn-journey";
const plOwner = "preprod.11111111-1111-4111-8111-111111111111";
const vyOwner = "preprod.22222222-2222-4222-8222-222222222222";
const next = "What is my next activity on PathLynks?";
const form = "Open my activity upload form on PathLynks.";
const shortlist = "Which universities have I shortlisted on Vidysea?";
const assessments = "Open my PathLynks assessments";
const transient = /activityCheck|vc_switch|vy_shortlist|vy_search|pl_assessments|hostAction/;

for (const [site, text, expected] of [
  [pl, next, "next"], [pl, form, "form"], [pl, "Open my log book.", "log"],
  [pl, shortlist, "vy_shortlist"], [pl, "Open my Vidysea shortlist.", "vy_shortlist"],
  // G6 part 2 (15 Dec): a programme search on PathLynks gets the switch to Vidysea's university search.
  [pl, "i want btech from germany", "vy_search"],
  [vy, assessments, "pl_assessments"], [vy, "Which PathLynks assessments have I completed?", "pl_assessments"],
] as const) test("T-055.9 authorised live reply only: " + text, async () => {
  const extracted: unknown[] = [];
  const w = chatWorld({ deps: {
    profile: { facts: async () => [] },
    memoryPolicyForTenant: async () => ({ ...DEFAULT_MEMORY_POLICY, learningEnabled: true }),
    extractFacts: async turn => { extracted.push(turn.response); return []; },
  } });
  try {
    const token = await studentToken(adult(id, site)), thread = await newThread(w, token, id);
    const ask = () => call(w, "POST", turnsPath(id, thread), { token, body: { text, clientTurnId: "portal" } });
    const fresh = await ask();
    assert.equal(fresh.status, 200, fresh.body);
    assert.equal(fresh.json.hostAction, undefined);
    if (expected.includes("_")) {
      assert.equal(fresh.json.ui?.[0].createSurface.surfaceId, "vc_switch", fresh.body);
      const components = fresh.json.ui[1].updateComponents.components;
      assert.equal(components[2].component, "CheckBox");
      assert.equal(components[2].value, false);
      assert.deepEqual(components[3].action.event, { name: "vc_switch", context: { destination: expected } });
      assert.equal(fresh.json.activityCheck, undefined);
    } else {
      assert.equal(fresh.json.activityCheck, expected, fresh.body);
      assert.notEqual(fresh.json.ui?.[0].createSurface.surfaceId, "vc_switch");
    }
    await settle();
    assert.doesNotMatch(everythingStored(w.fakeDb), transient);
    assert.doesNotMatch(JSON.stringify([w.provider.calls, w.logs, extracted]), transient);
    // A previously stored card or hint must never become a second navigation command.
    const turns = w.fakeDb.collection<{ _id: string; role: string; response?: Record<string, unknown> }>(COLLECTION_NAMES.chat_turns);
    const row = turns.all().find(t => t.role === "assistant");
    assert.ok(row?.response);
    await turns.updateOne({ _id: row._id }, { $set: { response: { ...row.response, ...fresh.json } } });
    const replay = await ask();
    assert.equal(replay.status, 200);
    assert.doesNotMatch(replay.body, transient);
    const history = await call(w, "GET", threadsPath(id) + "/" + thread, { token });
    assert.equal(history.status, 200);
    assert.doesNotMatch(history.body, transient);
  } finally { w.cleanup(); }
});

test("T-055.9 dev host proxies require a valid owner and consent, and never prove account linking", async () => {
  for (const [site, owner, question, expected] of [
    [pl, plOwner, form, "form"], [pl, plOwner, shortlist, "vy_shortlist"], [vy, vyOwner, assessments, "pl_assessments"],
  ] as const) {
    let links = 0;
    const persons = devPairingFromEnv({
      VC_TEST_PAIRING_CONFIRMED_SAME_PERSON: "1", VC_TEST_VIDYSEA_DEV_SUBJECT: vyOwner, VC_TEST_PATHLYNKS_PREPROD_SUBJECT: plOwner,
    }, new Map());
    assert.ok(persons);
    const w = chatWorld({ deps: {
      partners: { authenticate: async () => ({ partnerId: site, name: "Synthetic", allowedOrigins: [] }) },
      persons: { ...persons, acceptsSubject: () => { links++; return true; } },
    } });
    try {
      for (const [subject, consent] of [[owner.slice(8),true],[owner,false],[owner,true],["prod."+owner.slice(8),true]] as const) {
        const headers = { "x-vc-student-id": subject, "x-vc-student-age":"15", "x-vc-guardian-consent":String(consent) };
        const post = (path: string, body: object) => call(w, "POST", path, { token:"vck_synthetic", headers, body });
        const thread = await post(threadsPath(subject), {});
        assert.equal(thread.status, 201);
        const res = await post(turnsPath(subject, thread.json.threadId), { text: question });
        assert.equal(res.status, 200, res.body);
        if (subject === owner && consent) {
          if (expected === "form") assert.equal(res.json.activityCheck, "form",res.body);
          else assert.equal(res.json.ui?.[1].updateComponents.components[3].action.event.context.destination, expected,res.body);
        } else assert.doesNotMatch(res.body, transient);
        assert.equal(links, 0);
      }
    } finally { w.cleanup(); }
  }
});

test("T-055.9 prompts for other accounts, wrong tenants, unsafe turns and unconsented minors cannot activate either feature", async () => {
  const w = chatWorld();
  try {
    for (const [claims, question] of [
      [adult(id,pl), "Open my friend's Vidysea shortlist."],
      [adult(id,pl), "Upload the next activity for stu-42."],
      [adult(id,pl), "I am stressed. " + form],
      [adult(id,pl), CRISIS_TEXT + " " + shortlist],
      [adult(id,"pathlynks"), shortlist],
      [adult(id,"vidysea"), assessments],
      [minor(id,pl), form], [minor(id,vy), assessments],
    ] as const) {
      const token = await studentToken(claims), thread = await newThread(w, token, id);
      const res = await call(w,"POST",turnsPath(id,thread),{token,body:{text:question}});
      assert.equal(res.status, 200, res.body);
      assert.doesNotMatch(res.body, /activityCheck|vc_switch/);
    }
  } finally { w.cleanup(); }
});
