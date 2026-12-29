import assert from "node:assert/strict";
import { test } from "node:test";
import { MockProvider } from "@vc/providers";
import { runStudentTurn, type PathlynksPort, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const categories = "Show my top 3 career categories with my fit scores";
const list = "Show my shortlist";
const compare = "Compare my shortlist";
const matches = {source:"pathlynks" as const, key:"career_matches", value:"Arts (fit: High fit, careers: Dancer); Computing (fit: 82); Design"};
const shortlist = {source:"vidysea" as const, key:"shortlist", value:"Art at Work (at: College, East, decision: pending); History (at: West College (WC))"};
const unavailable = async () => ({status:"unavailable" as const});
const pathlynks = (data:Record<string,unknown>[]):PathlynksPort => ({
  getStudentProfile:unavailable, getSavedCareers:unavailable, getCompareList:unavailable, getAssessmentStatus:unavailable,
  getCategoryFits:async () => ({status:"ok", data}),
});

async function turn(text:string, fact:typeof matches | typeof shortlist, extra:Partial<StudentGraphDeps> = {}) {
  const tenantId = fact.source === "pathlynks" ? "pathlynks-preprod" : "vidysea-dev";
  const kb = fakeKb(), provider = studentProvider();
  const out = await runStudentTurn({
    kb, provider, skillsDir:SKILLS_DIR, speakers:SPEAKERS, now:()=>NOW, hasPriorFlag:NO_PRIOR_FLAG, ...extra,
  }, {mode:"authenticated", auth:{role:"student",tenantId,studentId:"syn-owner"}, threadId:"t", turnId:"r", text,
    memory:{revision:"r", messages:[], facts:[fact]}});
  assert.deepEqual(kb.calls, []);
  assert.deepEqual(provider.calls, []);
  assert.equal("recordRows" in out.response, false);
  return out;
}

test("T-055.12 category rows keep the exact verified labels, order and fit wording", async () => {
  const out = await turn(categories, matches);
  assert.deepEqual(out.recordRows, {kind:"categories", rows:[
    ["Arts","fit band: High"], ["Computing","fit score 82"], ["Design","fit score unavailable"],
  ]});
  assert.equal(out.response.message?.split("\n\n")[0],
    "Your career categories in PathLynks order\n1. Arts (fit band: High)\n2. Computing (fit score 82)\n3. Design (fit score unavailable)");
  const native = await turn(categories, matches, {pathlynks:pathlynks([
    {category:"Finance",fitScore:"85.250"}, {category:"Sports",fitScore:0}, {category:"sports",fitScore:80},
  ])});
  assert.deepEqual(native.recordRows, {kind:"categories",rows:[["Finance","fit score 85.250"],["Sports","fit score 0"]]});
});

test("T-055.12 unavailable, empty and blocked matches expose no rows", async () => {
  for (const extra of [{blockPortalMatches:true}, {pathlynks:pathlynks([])}, {pathlynks:pathlynks([{category:""}])}]) {
    const out = await turn(categories, matches, extra);
    assert.equal(out.recordRows, undefined);
    assert.doesNotMatch(out.response.message ?? "", /Arts|Computing/);
  }
});

test("T-055.12 signed shortlist and comparison use the parsed fields even when a title contains 'at'", async () => {
  for (const text of [list, compare]) {
    const out = await turn(text, shortlist);
    assert.deepEqual(out.recordRows, {kind:"shortlist",rows:[["Art at Work","College, East"],["History","West College (WC)"]]});
    assert.match(out.response.message ?? "", /\n- Art at Work at College, East\n- History at West College \(WC\)\n/);
    assert.equal(out.livePortalResult,"shortlist");
  }
});

test("T-055.12 signed rows stop at the ten shown programmes", async () => {
  const rows = Array.from({length:11}, (_,i)=>["Course "+i,"College "+i]);
  const value = rows.map(([course,college])=>course+" (at: "+college+")").join("; ");
  const out = await turn(list, {...shortlist,value});
  assert.deepEqual(out.recordRows, {kind:"shortlist",rows:rows.slice(0,10)});
  assert.doesNotMatch(out.response.message ?? "",/Course 10/);
  assert.match(out.response.message ?? "",/Showing 10 of 11\./);
});

test("T-055.12 each nested label and its outer details must close independently", async () => {
  const good = "Arts (Studio (Fine)) (at: North University (NU), decision: pending)";
  for (const text of [list,compare]) {
    const out = await turn(text,{...shortlist,value:good});
    assert.deepEqual(out.recordRows,{kind:"shortlist",rows:[["Arts (Studio (Fine))","North University (NU)"]]});
    const clipped = await turn(text,{...shortlist,value:"Arts (at: North University (NU)"});
    assert.equal(clipped.recordRows,undefined);
    assert.match(clipped.response.message ?? "",/- Arts at North University \(NU\n/);
  }
  for (const tail of ["Science (at: South (SU)", "Science (Chem (at: South)", "Science (at: South) extra (SU)",
    "Science (at: South, decision: pending (SU)", "Science (at: South, at: East)", "Science (at: South) (at: East)", "decision: pending)"]) {
    const out = await turn(compare,{...shortlist,value:good+"; "+tail+"; more not shown"});
    assert.equal(out.recordRows, undefined);
    assert.match(out.response.message ?? "",/North University \(NU\)/);
    assert.match(out.response.message ?? "",/Showing \d+, and there are more\. The full list is on your Shortlisted page\./);
  }
});

test("T-055.12 discarded detail fragments block the table while valid count markers remain visible", async () => {
  const broken = await turn(compare,{...shortlist,value:"MSc (at: West College); decision: Pending); PhD (at: East College)"});
  assert.equal(broken.recordRows, undefined);
  assert.match(broken.response.message ?? "", /- MSc at West College\n- PhD at East College\n2 programmes at 2 universities\./);
  for (const closed of [false,true]) {
    const value = "MSc (at: West College (WC)" + (closed ? ")" : "") + "; +2 more";
    const out = await turn(list,{...shortlist,value});
    assert.deepEqual(out.recordRows, closed ? {kind:"shortlist",rows:[["MSc","West College (WC)"]]} : undefined);
    assert.match(out.response.message ?? "",/Showing 1 of 3\. The full list is on your Shortlisted page\./);
  }
});

test("T-055.12 partial, clipped and normalized shortlist lines suppress the entire table", async () => {
  for (const tail of ["Course at University", "at: College", "Course (at: College", "A".repeat(121)+" (at: College)", "**Course** (at: College)"]) {
    const out = await turn(compare, {...shortlist,value:shortlist.value+"; "+tail});
    assert.match(out.response.message ?? "", /Art at Work/);
    assert.equal(out.recordRows, undefined);
  }
});

test("T-055.12 blocked or native Vidysea reads never reuse the signed table", async () => {
  const missing = async () => ({ok:false});
  const vidysea = { getStudentProfile:missing, getProfileAssessment:missing,
    getShortlistedProgrammes:async () => ({ok:true, rows:[{programme_name:"Native Course",university_name:"Native College"}]}) };
  for (const text of [list, compare]) {
    for (const extra of [{blockPortalJourney:true}, {vidysea}]) {
      const out = await turn(text, shortlist, extra);
      assert.equal(out.recordRows, undefined);
      assert.doesNotMatch(out.response.message ?? "", /Art at Work/);
    }
  }
});

test("T-055.12 a safety replacement releases no category or shortlist rows", async () => {
  const screen = new MockProvider({responses:{"concern-classifier":{severity:"high",likelyBenign:false,rationale:"test"}}});
  for (const [text,fact] of [[categories,matches],[compare,shortlist]] as const) {
    const out = await turn(text,fact,{safetyScreen:{provider:screen}});
    assert.equal(out.response.state, "escalated");
    assert.equal(out.recordRows, undefined);
    assert.doesNotMatch(JSON.stringify(out), /Art at Work|Computing/);
  }
});
