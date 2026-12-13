import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MEMORY_POLICY } from "../src/partners.js";
import { GERMANY_QUESTION, adult, call, chatWorld, newThread, studentToken, threadsPath, turnsPath } from "./chat-fixtures.js";

const VID = "11111111-aaaa-bbbb-cccc-000000000001";
const PL = "pl-student-9001";
const VT = "vidysea-dev";
const PT = "pathlynks-preprod";

// The profile read precedes both the redaction and the memory passes of a turn.
async function linkedWorld() {
  const state = {
    linked:true, revokeBeforeProvider:false, checks:0, mine: 20, theirs: 20, error: false, reads: 0, profileReads: 0,
    duringRead: async () => {}, onProfile: () => {},
  };
  const w = chatWorld({ deps: {
    persons: {
      vidyseaTenantId: VT, pathlynksTenantId: PT,
      pairing: {
        getPathlynksPairing: async () => ({ok:true, rows:state.linked?[{pathlynksStudentId:PL}]:[]}),
        getVidyseaPairing: async () => ({ok:true, rows:state.linked?[{vidyseaUserId:VID}]:[]}),
      }
    },
    memoryPolicyForTenant: async tenant => {
      if (tenant === PT && state.error) throw new Error("synthetic policy outage");
      if(tenant===PT)state.checks++;
      if(state.revokeBeforeProvider && tenant===VT && state.checks>=4)state.theirs=0;
      const maxFacts = tenant === PT ? state.theirs : state.mine;
      return {...DEFAULT_MEMORY_POLICY, longTermEnabled:maxFacts > 0, maxFacts};
    },
    profile: { facts: async () => {
      state.profileReads++;
      state.onProfile();
      return [];
    }},
    platformForTenant: tenant => tenant !== PT ? undefined : { pathlynks: {
      getStudentProfile: async () => ({status:"unavailable"}),
      getCompareList: async () => ({status:"unavailable"}),
      getAssessmentStatus: async () => ({status:"ok", data:{status:"completed",completed:3, inProgress:0}}),
      getSavedCareers: async id => {
        assert.equal(id, PL);
        state.reads++;
        await state.duringRead();
        return {status:"ok",data:[{career_name:"Marine Biologist"}]};
      }
    }},
  }});
  const token = await studentToken(adult(VID,VT));
  const thread = await newThread(w,token,VID);
  let n=0;
  async function ask(useSeparateThread = false) {
    w.clock.ms += 100;
    const target = useSeparateThread ? await newThread(w,token,VID) : thread;
    const start=w.provider.calls.length;
    const res = await call(w, "POST", turnsPath(VID,target), {token,body:{text:GERMANY_QUESTION,clientTurnId:"cache-"+(++n)}});
    assert.equal(res.status,200);
    const sent=w.provider.calls.slice(start).filter(c=>c.skillName==="kb-answer").at(-1);
    assert.ok(sent);
    const input=sent.input as {memory?:{facts:{source:string}[]}};
    return input.memory?.facts.filter(f=>f.source==="pathlynks").length ?? 0;
  }
  const post=()=>call(w,"POST",turnsPath(VID,thread),{token,body:{text:GERMANY_QUESTION,clientTurnId:"probe-1"}});
  return {state,w,token,thread,post,ask,cleanup:w.cleanup};
}

test("linked cache: withdrawing policy evicts facts even inside the 60 second TTL",async()=>{
  const {state,ask,cleanup}=await linkedWorld();
  try {
    assert.equal(await ask(),2);
    state.theirs=0;
    assert.equal(await ask(),0);
    state.theirs=20;
    assert.equal(await ask(),2);
    assert.equal(state.reads,2);
  } finally { cleanup(); }
});

test("linked cache: cap reductions and policy failure apply to warm facts",async()=>{
  const {state,ask,cleanup}=await linkedWorld();
  try {
    assert.equal(await ask(),2);
    state.theirs=1;
    assert.equal(await ask(),1);
    state.error=true;
    assert.equal(await ask(),0);
  } finally { cleanup(); }
});

test("linked cache: disabled local policy causes no partner fact reads",async()=>{
  const {state,ask,cleanup}=await linkedWorld();
  try {
    state.mine=0;
    assert.equal(await ask(),0);
    assert.equal(state.reads,0);
  } finally { cleanup(); }
});

test("linked cache: policy changing during the port read discards its response",async()=>{
  const {state,ask,cleanup}=await linkedWorld();
  try {
    state.duringRead=async()=>{state.theirs=0};
    assert.equal(await ask(),0);
    state.duringRead=async()=>{};
    state.theirs=20;
    assert.equal(await ask(),2);
    assert.equal(state.reads,2);
  } finally { cleanup(); }
});

test("linked cache: a turn cannot reuse a redaction-pass result after withdrawal",async()=>{
  const {state,ask,cleanup}=await linkedWorld();
  try {
    state.onProfile=()=>{if(state.profileReads===2)state.theirs=0};
    assert.equal(await ask(),0);
    assert.ok(state.profileReads>=2);
  } finally { cleanup(); }
});

test("linked cache: a suspended read cannot repopulate an evicted entry after re-enable",async()=>{
  const {state,ask,cleanup}=await linkedWorld();
  try {
    let blocked!:()=>void, unblock!:()=>void;
    const started=new Promise<void>(resolve=>{blocked=resolve});
    const held=new Promise<void>(resolve=>{unblock=resolve});
    state.duringRead=async()=>{blocked();await held};
    const pending=ask();
    await started;
    try {
      state.theirs=0;
      assert.equal(await ask(true),0);
      state.duringRead=async()=>{};
      state.theirs=20;
    } finally {unblock();}
    await pending;
    assert.equal(await ask(),2);
    assert.equal(state.reads,2,"re-enabled account fetched a fresh pair of facts");
  } finally {cleanup();}
});
test("T077: partner policy revoked before provider prevents sending linked facts",async()=>{
  const {state,w,post,cleanup}=await linkedWorld();
  try {
    state.revokeBeforeProvider=true;
    const r=await post();
    assert.ok([200,409].includes(r.status));
    assert.ok(!w.provider.calls.some(c=>JSON.stringify(c.input).includes("Marine Biologist")));
  }finally{cleanup()}
});
test("T077: revocation during model call prevents publication",async()=>{
  const {state,w,post,cleanup}=await linkedWorld();
  try {
    const generate=w.provider.generate.bind(w.provider);
    w.provider.generate=async req=>{if(req.skillName==="kb-answer")state.theirs=0;return generate(req)};
    const res=await post();
    assert.equal(state.theirs,0);
    assert.equal(res.status,409);
  }finally{cleanup()}
});
test("T077: revoke after success blocks turn replay",async()=>{
  const {state,post,cleanup}=await linkedWorld();
  try {
    assert.equal((await post()).status,200);
    state.theirs=0;
    assert.equal((await post()).status,409);
  }finally{cleanup()}
});
test("T077: unlink stops cross-site history immediately",async()=>{
  const {state,w,token,cleanup}=await linkedWorld();
  try {
    const other=await newThread(w,await studentToken(adult(PL,PT)),PL);
    const read=()=>call(w,"GET",threadsPath(VID)+"/"+other,{token});
    assert.equal((await read()).status,200);
    state.linked=false;
    w.clock.ms+=1000;
    assert.equal((await read()).status,404);
  }finally{cleanup()}
});
test("T077: previous linked replies cannot re-enter history or model context after withdrawal", async()=>{
  const {state,w,token,thread,post,ask,cleanup}=await linkedWorld();
  try {
    assert.equal((await post()).status,200);
    const history=()=>call(w,"GET",threadsPath(VID)+"/"+thread,{token});
    assert.equal((await history()).json.turns.length,2);
    state.theirs=0;
    assert.equal((await ask()),0);
    const last=w.provider.calls.filter(c=>c.skillName==="kb-answer").at(-1)!.input as {memory:{messages:unknown[]}};
    assert.deepEqual(last.memory.messages,[]);
    const page=await history();
    assert.equal(page.json.turns.length,2);
    assert.ok(page.json.turns.every((r:{turnId:string})=>r.turnId!=="probe-1"));
  } finally {cleanup()}
});
