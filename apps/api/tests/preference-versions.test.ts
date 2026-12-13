import { test } from "node:test";
import assert from "node:assert/strict";
import { createFakeDb } from "@vc/db/testing";
import { tenantScopedDb, createChatThread, proposeProfileFact, decideProfileFact, listProfileFacts } from "@vc/db";
import { loadStudentMemoryContext } from "../src/chat.js";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";

const studentId = "synthetic-1";
const grade10 = new Date("2024-06-01T00:00:00Z");
const grade12 = new Date("2026-06-01T00:00:00Z");
async function setup(tenant: string) {
  const { db } = createFakeDb();
  const site = tenantScopedDb(db, tenant);
  const {threadId} = await createChatThread(site, { studentId, textStored: true });
  const context = (now: Date, maxFacts = 20) => loadStudentMemoryContext(site, {
    studentId, threadId, policy: {...DEFAULT_MEMORY_POLICY, maxFacts}, before: now.toISOString()
  });
  async function change(key: string, value: string, now: Date) {
    const row = (await proposeProfileFact(site, { studentId, key, value, threadId }, {now}))!;
    const candidate = row.pendingChange!;
    return (action: "confirm"|"reject") => decideProfileFact(site, {
      studentId, threadId, factId: row.factId, action, candidateId: candidate.candidateId,
      expectedVersion: candidate.version, value
    }, {now});
  }
  return { site, change, context };
}

for (const tenant of ["pathlynks-preprod", "vidysea-dev"]) {
  test(tenant + ": Grade 10 travelling -> Grade 12 coding, only after confirmation", async () => {
    const {site,change,context} = await setup(tenant);
    const first = await (await change("hobby", "travelling", grade10))("confirm");
    assert.equal((await context(grade10)).facts[0]?.value,"travelling");
    const confirm = await change("hobby","coding",grade12);
    assert.deepEqual((await context(grade12)).facts,[]);
    const current = await confirm("confirm");
    assert.equal(current?.factId, first?.factId);
    assert.equal(current?.valueVersion,2);
    assert.deepEqual(current?.previousValues,[{version:1,value:"travelling",from:grade10.toISOString(),until:grade12.toISOString()}]);
    const input = await context(grade12);
    assert.deepEqual(input.facts,[{key:"hobby",value:"coding",source:"student-confirmed"}]);
    assert.ok(!JSON.stringify(input).includes("travelling"));
    await assert.rejects(confirm("confirm"),/ProfileFactChanged/);
    const corrected = await decideProfileFact(site,{studentId,factId:current!.factId,action:"correct",value:"robotics"},{now:grade12});
    assert.equal(corrected?.valueVersion,3);
    assert.ok(!JSON.stringify(corrected).match(/coding|travelling/));
    await decideProfileFact(site,{studentId,factId:current!.factId,action:"erase"});
    assert.deepEqual(await listProfileFacts(site,{studentId}),[]);
  });
}
test("rejecting a change cannot refresh an old hobby, while stable goals remain",async()=>{
  const {change,context}=await setup("pathlynks-preprod");
  await (await change("career_goal","Doctor",grade10))("confirm");
  await (await change("hobby","travelling",grade10))("confirm");
  await (await change("hobby","coding",grade12))("reject");
  assert.deepEqual((await context(grade12)).facts.map(f=>f.value),["Doctor"]);
});
test("a tight budget selects the newest fact before truncating by id",async()=>{
  const {change,context}=await setup("vidysea-dev");
  for (const [i,key] of ["music","sport","hobby"].entries()) {
    const now=new Date(+grade12+i*1000);
    await (await change(key,"value"+i,now))("confirm");
    assert.equal((await context(now,1)).facts[0]?.key,key);
  }
});

test("different spellings are one evolving favourite, plural hobbies remain independent", async () => {
  const {change,context,site}=await setup("vidysea-dev");
  await (await change("favoriteHobby","travelling",grade10))("confirm");
  const next=await (await change("favourite_hobby","coding",grade12))("confirm");
  assert.equal(next?.valueVersion,2);
  await (await change("hobbies","reading",grade12))("confirm");
  assert.deepEqual((await context(grade12)).facts.map(f=>f.value).sort(),["coding","reading"]);
  await decideProfileFact(site,{studentId,factId:next!.factId,action:"erase"});
  assert.deepEqual((await context(grade12)).facts.map(f=>f.value),["reading"]);
});

test("legacy alias rows cannot reappear after forget, including on another thread",async()=>{
  const {site,context}=await setup("pathlynks-preprod");
  for (const [id,key,value,day] of [["legacy1","favoriteHobby","travelling",1],["legacy2","favourite_hobby","coding",2]] as const) {
    const at = new Date(+grade12+day*86400000).toISOString();
    await site.collection("profile_facts").insertOne({_id:id, factId:id, studentId, key,value,proposedAt:at,decidedAt:at,status:"confirmed",source:"chat"} as never);
  }
  const now = new Date(+grade12+3*86400000);
  assert.deepEqual((await context(now)).facts.map(f=>f.value),["coding"]);
  await decideProfileFact(site,{studentId,factId:"legacy2",action:"erase"},{now});
  const second=await createChatThread(site,{studentId,textStored:true});
  const fresh=await loadStudentMemoryContext(site,{studentId,threadId:second.threadId,policy:{...DEFAULT_MEMORY_POLICY},before:now.toISOString()});
  assert.deepEqual(fresh.facts,[]);
  assert.deepEqual(await listProfileFacts(site,{studentId}),[]);
});

test("stale hobbies can be reconfirmed without inventing a new version",async()=>{
  const {change,context}=await setup("vidysea-dev");
  await (await change("hobby","travelling",grade10))("confirm");
  const pending=await change("hobby","travelling",grade12);
  assert.deepEqual((await context(grade12)).facts,[]);
  assert.equal((await pending("confirm"))?.valueVersion,1);
  assert.equal((await context(grade12)).facts[0]?.value,"travelling");
});
