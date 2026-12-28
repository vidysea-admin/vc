import {test} from "node:test";
import assert from "node:assert/strict";
import {proposeProfileFact,decideProfileFact,markChatThreadTextNotStored} from "@vc/db";
import {adult,minor,call,chatWorld,newThread,studentToken,turnsPath,threadsPath} from "./chat-fixtures.js";
import {recordingKb} from "./anonymous-fixtures.js";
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

// 25 Dec (S-25, live re-walk): the first answer is saved only as a neutral line, and the second question still must not print the same block.
test("S-25: results asked again in the same saved chat, with none finished: a short reply, not the whole block twice",async()=>{
  const id="syn-none-qa", tenant="pathlynks-preprod";
  const w=chatWorld({deps:{memoryPolicyForTenant:async()=>({...DEFAULT_MEMORY_POLICY}),
    profile:{facts:async()=>[{key:"assessment_status",value:"0 assessments completed",source:"pathlynks" as const}]}}});
  try {
    const token=await studentToken(adult(id,tenant)), th=await newThread(w,token,id);
    const said:string[]=[];
    for (const text of ["What do my PathLynks records say about me? List my assessment results and what they mean for my career choice.","Show my assessment results","Show my assessment results"]) {
      w.clock.ms+=1500;
      const res=await call(w,"POST",turnsPath(id,th),{token,body:{text,clientTurnId:"none-"+said.length}});
      assert.equal(res.status,200,res.body);
      said.push(String(res.json.message));
    }
    assert.match(said[0]!,/^You haven't finished any PathLynks assessment yet/);
    // 29 Dec: a different ask gets the plain short line; "since I last checked" is only for the very same question asked again.
    assert.match(said[1]!,/^No assessment is finished yet, so there are no results to show\./);
    assert.match(said[2]!,/^Nothing has changed since I last checked/);
    for (const again of said.slice(1)) { assert.match(again,/Know Yourself/); assert.ok(again.length<said[0]!.length); }
    const history=await call(w,"GET",threadsPath(id)+"/"+th,{token});
    assert.match(history.json.turns[1].text,/checked live/);
  } finally {w.cleanup()}
});

// Exercise persisted messages through the HTTP handler. The model's reply is
// synthetic. The assertions about continuity use what it actually received.
for (const tenant of ["pathlynks-preprod", "vidysea-dev"]) {
  test("T-077.3 activity follow-ups respect the selected thread and current permission on " + tenant, async t => {
    let enabled = true, serial = 0;
    const w = chatWorld({
      kb: recordingKb({status:"ok", hits:[], dropped:0}),
      deps: {memoryPolicyForTenant: async () => ({
        ...DEFAULT_MEMORY_POLICY, shortTermEnabled:enabled, longTermEnabled:enabled, learningEnabled:enabled,
      })},
    });
    t.after(w.cleanup);
    const id = "syn-poster-A", otherId = "syn-poster-B";
    const token = await studentToken(adult(id,tenant)), other = await studentToken(adult(otherId,tenant));
    const first = "I like learning through diagrams and have two hours a week for Science Club. Suggest one biology activity related to my career goal.";
    const poster = "Draw and label the heart and blood flow as an anatomy poster.";
    const split = "Can you break that into two sessions of one hour each?";
    const shorter = "Aur agar mere paas sirf 30 minutes ho toh usi activity mein kya karun?";
    const plan = "Spend one hour drawing the heart and one hour adding labels.";
    const brief = "Spend thirty minutes adding labels.";
    const clarify = "Which activity do you mean?";
    // The answer to a Hinglish ask is in Hinglish: a whole English sentence there is asked for again (26 Dec).
    const clarifyHinglish = "Kis activity ki baat hai?";
    async function ask(thread:string, text:string, answer:string, expected:"carry"|"isolated"|"plain", second=false) {
      w.clock.ms += 1500;
      w.provider.setResponse("kb-general-guidance",{answer});
      const before = w.provider.calls.length, kbBefore = w.kb.calls.length;
      const r = await call(w,"POST",turnsPath(second ? otherId : id,thread),{
        token:second ? other : token, body:{text,clientTurnId:"poster-"+(++serial)},
      });
      assert.equal(r.status,200);
      assert.equal(r.json.message,answer);
      const calls = w.provider.calls.slice(before);
      const guidance = calls.filter(c => c.skillName==="kb-general-guidance");
      assert.equal(guidance.length,1);
      const input = guidance[0]!.input as {question:string; memory?:{messages:unknown[]}};
      const searches = w.kb.calls.slice(kbBefore).filter(c => c.tool==="search_kb");
      assert.ok(searches.length>0);
      for (const query of [input.question,...searches.map(c => String(c.arg[0]))]) {
        if (expected==="carry") {
          assert.ok(query.startsWith(text));
          assert.match(query,/poster.*heart/i);
          assert.doesNotMatch(query,/Science Club|career goal|anatomy poster|one hour drawing/i);
        } else assert.equal(query,text);
      }
      if (expected==="isolated") {
        assert.deepEqual(input.memory?.messages ?? [],[]);
        assert.doesNotMatch(JSON.stringify(calls.map(c=>c.input)),/Science Club|anatomy poster|blood flow|heart/i);
      }
    }
    const a = await newThread(w,token,id);
    await ask(a,first,poster,"plain");
    await ask(a,split,plan,"carry");
    const history = await call(w,"GET",threadsPath(id)+"/"+a,{token});
    assert.equal(history.status,200);
    assert.deepEqual(history.json.turns.map((row:{text:string})=>row.text),[first,poster,split,plan]);
    await ask(a,shorter,brief,"carry");
    enabled=false;
    await ask(a,split,clarify,"isolated");
    enabled=true;
    await ask(await newThread(w,token,id),split,clarify,"isolated");
    const denied = await call(w,"GET",threadsPath(id)+"/"+a,{token:other});
    assert.equal(denied.status,404);
    assert.doesNotMatch(denied.body,/poster|heart/i);
    await ask(await newThread(w,other,otherId),shorter,clarifyHinglish,"isolated",true);

    const b = await newThread(w,token,id);
    await ask(b,first,poster,"plain");
    await ask(b,split,plan,"carry");
    await ask(b,"How can I plan a history essay?","Read about the topic first.","plain");
    // Q11 allows history inside this thread. The new query must not resolve
    // the pronoun to the superseded activity.
    await ask(b,shorter,clarifyHinglish,"plain");

    for (const boundary of ["no-text","no-consent"]) {
      const thread = await newThread(w,token,id);
      await ask(thread,first,poster,"plain");
      await ask(thread,split,plan,"carry");
      if (boundary==="no-text") {
        await markChatThreadTextNotStored(w.deps.dbForTenant(tenant),{studentId:id,threadId:thread});
        await ask(thread,shorter,clarifyHinglish,"isolated");
      } else {
        w.clock.ms+=1500;
        const before = w.provider.calls.length, kbBefore = w.kb.calls.length;
        const r = await call(w,"POST",turnsPath(id,thread),{
          token:await studentToken(minor(id,tenant)),body:{text:shorter,clientTurnId:"consent-denied"},
        });
        assert.equal(r.status,200);
        assert.match(r.json.message,/guardian.*consent/i);
        assert.doesNotMatch(r.body,/poster|heart/i);
        assert.equal(w.provider.calls.length,before);
        assert.equal(w.kb.calls.length,kbBefore);
      }
    }
    assert.deepEqual(w.escalations,[]);
  });
}
