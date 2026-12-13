import {test} from "node:test";
import assert from "node:assert/strict";
import {adult,call,chatWorld,newThread,studentToken,turnsPath,threadsPath} from "./chat-fixtures.js";

for (const [tenant,command,question,url] of [
  ["pathlynks-preprod","Open my assessments","Show my completed assessments","https://preprodpathlynks.vidysea.com/career-quest/know-yourself"],
  ["vidysea-dev","Open my shortlist","Show my shortlist","https://dev-new.vidysea.com/student/journey-details?section=shortlisted"]
] as const) test("T-055: "+tenant+" opens only a live explicit command, not a read or replay",async()=>{
  const w=chatWorld();
  try {
    const id="syn-portal", token=await studentToken(adult(id,tenant));
    const thread=await newThread(w,token,id);
    const ask=(text:string,clientTurnId:string)=>call(w,"POST",turnsPath(id,thread),{token,body:{text,clientTurnId}});
    const opened=await ask(command,"open-screen");
    assert.equal(opened.status,200);
    assert.equal(opened.json.hostAction?.type,"open");
    assert.equal(opened.json.hostAction?.url,url);
    const replay=await ask(command,"open-screen");
    assert.equal(replay.json.hostAction,undefined);
    w.clock.ms+=2000;
    const read=await ask(question,"read-result");
    assert.equal(read.status,200);
    assert.equal(read.json.hostAction,undefined);
    assert.ok(!w.provider.calls.some(c=>c.skillName==="kb-answer"||c.skillName==="kb-general-guidance"));
    const history=await call(w,"GET",threadsPath(id)+"/"+thread,{token});
    assert.equal(history.status,200);
    assert.doesNotMatch(history.body,/hostAction/);
  } finally {w.cleanup()}
});
