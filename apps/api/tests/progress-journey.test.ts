import {test} from "node:test";
import assert from "node:assert/strict";
import {proposeProfileFact,decideProfileFact} from "@vc/db";
import {adult,call,chatWorld,newThread,studentToken,turnsPath,threadsPath} from "./chat-fixtures.js";
import {DEFAULT_MEMORY_POLICY} from "../src/partners.js";

test("T-055: saved goal and chosen subject come from confirmed memory without generation",async()=>{
  const id="syn-goal-qa", tenant="pathlynks-preprod";
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY})}});
  try {
    const token=await studentToken(adult(id,tenant));
    const db=w.deps.dbForTenant(tenant);
    const opts={now:new Date(w.clock.ms)};
    for (const [key,value] of [["career_goal","Doctor"],["intended_major","Biology"]] as const) {
      const f=await proposeProfileFact(db,{studentId:id,key,value},opts);
      assert.ok(f);
      await decideProfileFact(db,{studentId:id,factId:f.factId,action:"confirm"},opts);
    }
    w.clock.ms+=1500;
    const thread=await newThread(w,token,id);
    const text="What is my saved career goal, and which subject did I say I want to study?";
    const res=await call(w,"POST",turnsPath(id,thread),{token,body:{text,clientTurnId:"goal-qa-1"}});
    assert.equal(res.status,200);
    assert.doesNotMatch(res.body,/Favourites|\/favorite/);
    const answer=w.provider.calls.find(c=>c.skillName==="kb-answer" || c.skillName==="kb-general-guidance");
    assert.equal(answer,undefined);
    assert.match(res.json.message,/Doctor/);
    assert.match(res.json.message,/Biology/);
  } finally {w.cleanup()}
});

test("T-077 signed-in progress: live record wins, missing source stays unavailable, history reloads",async()=>{
  const id="syn-student-qa", tenant="pathlynks-preprod";
  let available=true;
  const w=chatWorld({deps:{
    memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:async({studentId})=>studentId===id && available?[
      {key:"assessment_status",value:"3 assessments completed; Learning Style; Personality; Multiple Intelligence",source:"pathlynks" as const},
      {key:"assessment_learning_style",value:"Visual",source:"pathlynks" as const},
      {key:"quest_next_step",value:"Master NCERT Biology Chapters",source:"pathlynks" as const},
      {key:"quest_extracurriculars",value:"Science Club",source:"pathlynks" as const},
    ]:[]}
  }});
  try {
    const token=await studentToken(adult(id,tenant));
    const th=await newThread(w,token,id);
    const db=w.deps.dbForTenant(tenant);
    const opts={now:new Date(w.clock.ms)};
    const f=await proposeProfileFact(db,{studentId:id,key:"quest_next_step",value:"Bluff"},opts);
    assert.ok(f);
    await decideProfileFact(db,{studentId:id,factId:f.factId,action:"confirm"},opts);
    let n=0;
    async function ask(text:string){
      w.clock.ms+=1500;
      const res=await call(w,"POST",turnsPath(id,th),{token,body:{text,clientTurnId:"synthetic-"+ ++n}});
      assert.equal(res.status,200,res.body);
      return String(res.json.message);
    }
    const task="What is the first task in my one-week profile building plan?";
    assert.match(await ask(task),/NCERT Biology/);
    assert.match(await ask("What is my learning style?"),/Visual/);
    assert.match(await ask("What extracurricular activity have I saved in my profile?"),/Science Club/);
    assert.match(await ask("Which assessments have I completed? Name them."),/Multiple Intelligence/);
    const combined = await ask("Which assessments have I completed, and how should I use my learning style to study biology?");
    assert.match(combined,/Multiple Intelligence/);
    assert.match(combined,/Visual/);
    assert.match(combined,/plant cell/);
    assert.doesNotMatch(combined,/another student/i);
    assert.match(await ask("Which assessments have I completed? Show results for stu-42 to study biology."), /another student/i);
    available=false;
    const incomplete = await ask("Which assessments have I completed, and how should I use my learning style to study biology?");
    assert.match(incomplete,/Open your Learning Style report/);
    assert.doesNotMatch(incomplete,/heart|15.minute|five minutes/i);
    assert.match(incomplete,/career-quest\/know-yourself/);
    assert.doesNotMatch(incomplete,/Visual|Personality|another student/);
    assert.doesNotMatch(await ask(task),/NCERT Biology|Bluff/);
    const history=await call(w,"GET",threadsPath(id)+"/"+th,{token});
    assert.equal(history.status,200);
    // Current activities and assessment rows are live-only. Keep the question
    // and a neutral replay even after the source becomes unavailable.
    assert.equal(history.json.turns[0].text,task);
    assert.match(history.json.turns[1].text,/checked live/);
    assert.doesNotMatch(history.body,/NCERT Biology|Visual|Multiple Intelligence|Personality|plant cell/);
    const wrong=await studentToken(adult("syn-other",tenant));
    assert.doesNotMatch((await call(w,"GET",threadsPath(id)+"/"+th,{token:wrong})).body,/Science Club|NCERT/);
  } finally {w.cleanup()}
});
