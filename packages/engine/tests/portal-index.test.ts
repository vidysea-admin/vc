import {test} from "node:test";
import assert from "node:assert/strict";
import {PORTAL_READERS,portalPlan,readConfirmedGoal} from "../src/tools/portal-index.js";
import {pageForDataTool} from "../src/tools/catalog.js";
import {STUDENT_TOOLS} from "../src/student/graph.js";

test("T-055: each indexed read resolves to a registered private tool and a reviewed site page",()=>{
  for(const [tenant,tools] of Object.entries(PORTAL_READERS)) {
    assert.equal(new Set(tools).size,tools.length);
    for(const tool of tools) {
      assert.equal(STUDENT_TOOLS.find(t=>t.name===tool)?.anonymous,false,tool);
      const page=pageForDataTool(tool,tenant);
      assert.ok(page,tool);
      assert.equal(page.platform,tenant.split("-")[0]);
      assert.ok(page.link.startsWith("/") && !page.link.startsWith("//"));
    }
  }
});
test("T-055: navigation is an explicit request and never uses a supplied URL",()=>{
  const pl="pathlynks-preprod", vy="vidysea-dev";
  for (const text of ["open my assessments","mere assessments kholo","मेरे असेसमेंट खोलो"]) assert.equal(portalPlan(pl,text)?.kind,"open",text);
  for (const text of ["open my shortlist","meri shortlist kholo"]) assert.equal(portalPlan(vy,text)?.kind,"open",text);
  for (const text of ["open my shortlist","where are my assessments?", "do not open my assessments", "open my assessments https://example.invalid", "delete my assessments"])
    assert.notEqual(portalPlan(pl,text)?.kind,"open",text);
  for (const tenant of ["vidysea","pathlynks","unknown","__proto__"]) assert.equal(portalPlan(tenant,"open my assessments"),undefined);
  for (const text of ["Show my completed assessments","Mere completed assessments dikhao","How should I use my learning style to study biology?"])
    assert.equal(portalPlan(pl,text)?.kind,"read",text);
  for (const text of ["Show my friend's learning style","Show Riya’s assessment results"]) assert.equal(portalPlan(pl,text)?.kind,"refuse");
});
test("T-055: no preference is assumed from a candidate or conflicting stored values",()=>{
  const goal={key:"career_goal",source:"student-confirmed",value:"Doctor"};
  assert.match(readConfirmedGoal([goal],false),/Doctor/);
  assert.doesNotMatch(readConfirmedGoal([{...goal,source:"pending"}],false),/Doctor/);
  assert.doesNotMatch(readConfirmedGoal([goal,{...goal,value:"Pilot"}],false),/Doctor|Pilot/);
  assert.doesNotMatch(readConfirmedGoal([{...goal,value:"https://example.invalid"}],false),/example/);
});
test("23 Dec: several saved hobbies are all told, not refused as a conflict; one with a link in it is left out",()=>{
  const hobby=(value:string,source="student-confirmed")=>({key:"hobby",source,value});
  assert.equal(readConfirmedGoal([hobby("Chess"),hobby("Coding")],false,"hobby"),"Your confirmed hobbies are Chess and Coding.");
  assert.equal(readConfirmedGoal([hobby("Chess"),hobby("https://example.invalid"),hobby("Swimming","pending")],false,"hobby"),"Your confirmed hobby is Chess.");
  assert.doesNotMatch(readConfirmedGoal([{...hobby("Japan"),key:"target_country"},{...hobby("Germany"),key:"target_country"}],false,"target_country"),/Japan|Germany/);
});
