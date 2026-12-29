import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer } from "@vc/providers";
import { classifyIntent } from "../src/student/classify.js";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { matchSeveral, matchShortlist, namesAPick, refusesChange, shortlistChangeAsk, shortlistItem, shortlistNamesIn, shortlistRows } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const VY = "vidysea-dev", PL = "pathlynks-preprod";
const SELECT = "vidysea_shortlisted_programmes";
const PAGE = "/student/journey-details?section=shortlisted";
const ask = "Which university have I shortlisted?";
const record = {key:"shortlist",source:"vidysea" as const,value:"BSc Physics (at: Sample University, decision: pending)"};
type Fact = {key:string;source:"student-confirmed"|"pathlynks"|"vidysea";value:string};
type Message = {role:"assistant"|"user";text:string};
const after = (text:string):Message[]=>[{role:"user",text},{role:"assistant",text:"A previous answer mentions Outdated College."}];
type Options = { tenantId?:string; facts?:Fact[]; read?:()=>Promise<unknown>; messages?:Message[]; blocked?:boolean; emptyKb?:boolean; rankable?:boolean };
async function turn(text:string,{tenantId=VY,facts=[],read,messages=[],blocked=false,emptyKb=false,rankable=false}:Options={}) {
  const calls:string[] = [], kb = fakeKb(emptyKb?{search:{status:"ok",hits:[],dropped:0}}:{}),provider=studentProvider();
  const grounding=new MockGroundedAnswerer(async()=>({text:"Unknown",sources:[]}));
  const deps = { kb, provider,...(emptyKb?{grounding}:{}),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,
    hasPriorFlag:NO_PRIOR_FLAG,rankable,blockPortalJourney:blocked,pathlynksTimeoutMs:100,
    ...(read ? {vidysea:{getShortlistedProgrammes: async (id:string)=>{calls.push(id);return read();}}}:{}),
  } as unknown as StudentGraphDeps;
  const {response,selectedTool,livePortalResult} = await runStudentTurn(deps, {mode:"authenticated",auth:{role:"student",tenantId,studentId:"syn-owner"},
    threadId:"t",turnId:"r",text,memory:{revision:"rev",facts,messages}});
  return {calls,kb,provider,grounding,selectedTool,livePortalResult,ui:response.ui,sources:response.sources,message:response.message ?? ""};
}

test("T-055.9 shortlist comparison stays local even when public search would be empty",async()=>{
  const read=async()=>({ok:true,rows:[{programme_name:"MSc Astronomy",university_name:"Private College"}]});
  for(const input of [{read},{facts:[record]}]) for(const emptyKb of [false,true]){
    const out=await turn("Compare my shortlist",{...input,emptyKb});
    assert.deepEqual(out.kb.calls,[]);
    assert.deepEqual(out.provider.calls,[]);
    assert.deepEqual(out.grounding.calls,[]);
    assert.equal(out.selectedTool,SELECT);
    assert.equal(out.livePortalResult,"shortlist");
    assert.match(out.message,/Private College|Sample University/);
    assert.match(out.message,/one programme/i);
  }
  const pair=await turn("Compare my shortlist",{facts:[{...record,value:record.value+"; BSc Chemistry (at: Sample University)"}]});
  assert.match(pair.message,/2 programmes at the same university/i);
  assert.deepEqual(pair.kb.calls,[]);
});

test("T-055.9 a denied session never reads, returns, or routes existing shortlist evidence",async()=>{
  const read=async()=>({ok:true,rows:[{university_name:"Private College"}]});
  for(const text of [ask,"Compare my shortlist","Show my shortlist","Which university?"]) {
    for(const native of [false,true]){
      const out=await turn(text,{read:native?read:undefined,blocked:true,facts:[record],messages:after(ask)});
      assert.deepEqual(out.calls,[],text);
      assert.deepEqual(out.kb.calls,[],text);
      assert.equal(out.livePortalResult,undefined);
      assert.doesNotMatch(out.message,/Private College|Sample University/);
      assert.equal(out.ui,undefined);
    }
  }
  const denied=await turn("Compare my shortlist",{blocked:true,read,rankable:true});
  assert.notEqual(denied.selectedTool,"rank_options");
  const wrong=await turn("Compare my shortlist",{tenantId:PL,facts:[record]});
  assert.deepEqual(wrong.kb.calls,[]);
  assert.doesNotMatch(wrong.message,/Sample University/);
});

test("T-055.9 only positive portal reads carry internal retention labels",async()=>{
  assert.equal((await turn(ask,{facts:[record]})).livePortalResult,"shortlist");
  assert.equal((await turn(ask,{read:async()=>({ok:true,rows:[]})})).livePortalResult,undefined);
  assert.equal((await turn(ask)).livePortalResult,undefined);
  const linked="Which university have I shortlisted on Vidysea?";
  const facts=[{...record,key:"Vidysea shortlisted programmes"}];
  assert.equal((await turn(linked,{tenantId:PL,facts})).livePortalResult,"linked");
  assert.equal((await turn(linked,{tenantId:PL})).livePortalResult,undefined);
  assert.equal((await turn("What is my next activity?",{tenantId:PL,facts:[{source:"pathlynks",key:"quest_next_step",value:"Check cells"}]})).livePortalResult,"activity");
  assert.equal((await turn("What is my next activity?",{tenantId:PL})).livePortalResult,undefined);
});

test("T-055.9 weekly plan uses the same positive marker only for the signed pre-prod next step",async()=>{
  const text="What is the next step on my weekly plan?";
  const fact={source:"pathlynks" as const,key:"quest_next_step",value:"Review sample chapter"};
  const out=await turn(text,{tenantId:PL,facts:[fact]});
  assert.equal(out.selectedTool,"pathlynks_year_plan");
  assert.match(out.message,/Review sample chapter/);
  assert.equal(out.livePortalResult,"activity");
  for(const opts of [{tenantId:PL,facts:[{...fact,source:"student-confirmed" as const}]},
    {tenantId:PL,facts:[fact],blocked:true},{tenantId:VY,facts:[fact]}]) {
    const denied=await turn(text,opts);
    assert.doesNotMatch(denied.message,/Review sample chapter/);
    assert.equal(denied.livePortalResult,undefined);
  }
});

test("T-055.9 general advice keeps permitted careers and aggregate progress, excluding live rows",async()=>{
  const facts:Fact[]=[record,{key:"quest_next_step",source:"pathlynks",value:"Private Task"},
    {key:"Vidysea shortlisted programmes",source:"vidysea",value:"Private Programme"},
    {key:"Vidysea journey maps",source:"vidysea",value:"Private Journey"},
    {key:"PathLynks assessment status",source:"pathlynks",value:"3 assessments completed"},
    {key:"PathLynks saved careers",source:"pathlynks",value:"Permitted Career"}];
  const out=await turn("What does an engineer do?",{facts});
  assert.ok(out.provider.calls.length>0);
  assert.doesNotMatch(JSON.stringify(out.provider.calls),/Sample University|Private Task|Private Programme|Private Journey/);
  assert.match(JSON.stringify(out.provider.calls),/3 assessments completed/);
  assert.match(JSON.stringify(out.provider.calls),/Permitted Career/);
});

test("T-055.9 direct and inverted shortlist reads use the current signed rows without generic search",async()=>{
  for (const text of ["Show my shortlisted programmes.",ask,"What colleges have I shortlisted on Vidysea?",
    "Which universities did I shortlist?", "What have I shortlisted?", "Maine kaunsi university shortlist ki hai?",
    "Meri shortlist mein kaun si university hai?", "Maine Vidysea pe kaun se colleges shortlist kiye hain?",
    "Which universities are in my shortlist?", "Show my Vidysea shortlist.", "What is my shortlisted university?",
    "Mene kaunsa college shortlist kiya hai?", "मैंने कौन सी यूनिवर्सिटी शॉर्टलिस्ट की है?", "मेरी शॉर्टलिस्ट में कौन सी यूनिवर्सिटी है?"]) {
    assert.equal(classifyIntent(text),SELECT,text);
    const out = await turn(text,{facts:[record]});
    assert.equal(out.selectedTool,SELECT,text);
    assert.match(out.message,/Sample University/,text);
    assert.equal(out.kb.calls.length,0,text);
    assert.ok(out.sources.some(s=>s.url?.includes(PAGE)),text);
  }
});

test("T-055.9 native owner read wins over a signed copy, including empty and failure",async()=>{
  for (const text of [ask,"Show my shortlist","Compare my shortlist"]) {
    for (const [read,expected] of [
      [async()=>({ok:true,rows:[{programme_name:"BA",university_name:"Native College",private_note:"redacted"}]}),/Native College/],
      [async()=>({ok:true,rows:[]}),/no shortlisted programmes/i],
      [async()=>({ok:true,rows:[{private_note:"redacted"}]}),/can't read your Vidysea records/i],
      [async()=>({ok:false}),/can't read your Vidysea records/i],
      [async()=>{throw Error("redacted");},/can't read your Vidysea records/i],
    ] as const) {
      const out=await turn(text,{facts:[record],read});
      assert.deepEqual(out.calls,["syn-owner"],text);
      assert.match(out.message,expected,text);
      assert.doesNotMatch(out.message,/Sample University|redacted/,text);
      if (text===ask && out.message.includes("Native College")) assert.ok(out.sources.some(s=>s.url?.includes(PAGE)));
    }
  }
});

test("T-055.9 same-site fallback requires one valid signed list, never a chat or linked copy",async()=>{
  for (const facts of [[],[{...record,source:"student-confirmed" as const}],[{...record,source:"pathlynks" as const}],
    [{...record,key:"Vidysea shortlisted programmes"}],[record,record],[{...record,value:"  "}],
    [{...record,value:"+4 more; more not shown"}],[{...record,value:"BSc (at: Sample University https://invalid.example)"}]]) {
    for (const text of [ask,"Compare my shortlist"]) {
      const out=await turn(text,{facts});
      assert.match(out.message,/can't read your Vidysea records/i,text);
      assert.ok(out.sources.some(s=>s.url?.includes(PAGE)));
      assert.doesNotMatch(out.message,/Sample University|no shortlisted programmes|invalid.example/i);
    }
  }
  const cut = await turn(ask,{facts:[{...record,value:record.value+"; +3 more; more not shown"}]});
  assert.match(cut.message,/Showing 1 of at least 4\./);
  assert.match((await turn("Maine kaunsi university shortlist ki hai?")).message,/^Aapke Vidysea records abhi chat se padhe nahi ja sakte/);
});

test("T-055.9 short follow-up re-reads the list only after an immediate request for one's own shortlist",async()=>{
  for (const prior of ["Open my shortlist.","Show my shortlisted programmes.",ask,"Compare my shortlist."]) {
    for (const text of ["Which university?", "Kaunsi university?"]) {
      const out=await turn(text,{messages:after(prior),facts:[record]});
      assert.equal(out.selectedTool,SELECT,prior);
      assert.match(out.message,/Sample University/);
      assert.doesNotMatch(out.message,/Outdated College/);
    }
  }
  for (const messages of [[],after("Open my applications"),after("Show Ana's shortlisted universities"),
    [...after("Show my shortlist."),...after("Which programme is cheapest?")]]) {
    const out=await turn("Which university?",{messages,facts:[record]});
    assert.notEqual(out.selectedTool,SELECT);
  }
});

test("T-055.9 the same explicit request from PathLynks requires a switch or a verified linked source",async()=>{
  for(const text of ["Which university have I shortlisted on Vidysea?", "Maine Vidysea pe kaun se colleges shortlist kiye hain?"]) {
    const out=await turn(text,{tenantId:PL,facts:[record]});
    assert.equal(out.ui?.[0].createSurface.surfaceId,"vc_switch");
    assert.doesNotMatch(out.message,/Sample University/);
    const linked=await turn(text,{tenantId:PL,facts:[{...record,key:"Vidysea shortlisted programmes"}]});
    assert.match(linked.message,/Sample University/);
  }
  const wrong = await turn("Show my shortlisted programmes.",{tenantId:PL,facts:[record]});
  assert.doesNotMatch(wrong.message,/Sample University/);
});

test("T-055.9 other people, recommendations and change requests do not read this student's shortlist",async()=>{
  for(const text of ["Show Ana's shortlisted universities","Show my friend's shortlisted universities",
    "Show shortlisted programmes for student-541", "Show my shortlist for Ana","Which university should I shortlist?",
    "Which universities has Ana shortlisted?","Do not show my shortlist","Remove this from my shortlist",
    "Compare my shortlist for Ana"]) {
    const out=await turn(text,{read:async()=>({ok:true,rows:[{university_name:"Native College"}]})});
    assert.deepEqual(out.calls,[],text);
    assert.doesNotMatch(out.message,/Native College/,text);
    if (text.startsWith("Do not")) assert.doesNotMatch(out.message,/another student's/);
  }
});
test("23 Dec: 'their', a budget or 'I am a student' beside the own shortlist is not another student",async()=>{
  for(const text of ["Show my shortlisted programmes and their tuition fees","Which programmes are on my shortlist? Please show their names and universities.","my budget is 2500000, show my shortlist","I am a student in class 12, show my shortlist",
    "my budget is around 2500000, show my shortlist","I can spend 2000000, show my shortlist","my budget is under 2500000 so show my shortlist"]) {
    const out=await turn(text,{facts:[record]});
    assert.doesNotMatch(out.message,/another student/,text);
    assert.match(out.message,/Sample University/,text);
  }
  for(const text of ["Show my friend's shortlist","Show my shortlist and their marks for stu-42","List the names of my shortlisted programmes and their universities for another student.","Show Riya's shortlisted programmes and their universities"]) {
    const out=await turn(text,{facts:[record]});
    assert.doesNotMatch(out.message,/Sample University/,text);
  }
});

// 23 Dec (row 11): the words of an add ask, in three languages, and the site rows that fit them.
test("row 11: an add ask is read in English, Hinglish and Hindi, and what it names is found; a removal, a read and advice are no add", () => {
  for (const [text, item] of [
    ["add MSc Computer Science at University of Toronto to my shortlist", "MSc Computer Science at University of Toronto"],
    ["Please include MBA at McGill in my shortlist.", "MBA at McGill"],
    ["University of Toronto ka MSc Computer Science meri shortlist mein add karo", "University of Toronto ka MSc Computer Science"],
    ["meri shortlist mein McGill ka MBA daal do", "McGill ka MBA"],
    ["मेरी शॉर्टलिस्ट में टोरंटो का एमएससी जोड़ दो", "टोरंटो का एमएससी"],
    ["McGill का MBA मेरी शॉर्टलिस्ट में डाल दो", "McGill का MBA"],
  ] as const) {
    assert.equal(shortlistChangeAsk(text), "add", text);
    assert.equal(shortlistItem(text), item, text);
  }
  for (const text of ["show my shortlist", "मेरी शॉर्टलिस्ट दिखाओ", "remove McGill from my shortlist", "which university should I add to my shortlist?", "how many are on my shortlist"]) {
    assert.notEqual(shortlistChangeAsk(text), "add", text);
    assert.equal(shortlistItem(text), undefined, text);
  }
  for (const text of ["it", "this one", "the second one", "a good one", "isko", "इसे", "MSc"]) assert.equal(namesAPick(text), false, text);
  for (const text of ["McGill", "MBA", "टोरंटो", "data science"]) assert.equal(namesAPick(text), true, text);
  assert.ok(shortlistNamesIn("MSc Data Science Munich", "2. Data Science at Technical University of Munich"));
  assert.ok(!shortlistNamesIn("MSc Data Science Stanford", "2. Data Science at Technical University of Munich"));
});

test("row 11: only rows of the site's search with both ids are offered, only those that fit what was named, three at most", () => {
  const id = (n: number) => String(n).padStart(24, "b");
  const uni = (n: number, name: string, country: string, ...courses: string[]) => ({ id: id(n), name, country, courses: courses.map((course_name, i) => ({ course_id: id(n * 10 + i), course_name })) });
  const rows = shortlistRows({ data: { universities: [
    uni(1, "University of Toronto", "Canada", "MSc Computer Science", "BSc Computer Science"), uni(2, "York University", "Canada", "MSc Computer Science"),
    uni(3, "University of York", "United Kingdom", "MSc Computer Science"), uni(4, "Technical University of Munich", "Germany", "MSc Data Science"),
    { ...uni(5, "No Id University", "Canada", "MSc Computer Science"), id: "7" }, { ...uni(6, "Bad Course", "Canada"), courses: [{ course_id: "x", course_name: "MSc Physics" }] }, null, "x",
  ].filter((x) => x !== null && x !== "x") } })!;
  assert.equal(rows.length, 5);
  const found = (text: string) => matchShortlist(text, rows).map((r) => `${r.programme} / ${r.university}`);
  assert.deepEqual(found("MSc Computer Science at University of Toronto"), ["MSc Computer Science / University of Toronto"]);
  assert.deepEqual(found("MS in CS at UofT"), ["MSc Computer Science / University of Toronto"]);
  assert.deepEqual(found("MSc Computer Science at University of York"), ["MSc Computer Science / University of York"]);
  assert.deepEqual(found("data science at TUM"), ["MSc Data Science / Technical University of Munich"]);
  assert.equal(found("MSc Computer Science").length, 3);
  assert.deepEqual(found("MSc Computer Science in UK"), ["MSc Computer Science / University of York"]);
  for (const text of ["PhD Computer Science at University of Toronto", "MSc Physics at University of Toronto", "MSc Computer Science at Stanford", "it", ""]) assert.deepEqual(found(text), [], text);
  for (const bad of [undefined, null, {}, { data: {} }, { data: { universities: "x" } }]) assert.equal(shortlistRows(bad), undefined);
  assert.deepEqual(shortlistRows({ data: { universities: [] } }), []);
});

// 23 Dec (review of row 11): what a degree name, "IT", a pointing word and several programmes in one ask mean to the matcher.
const pid = (n: number) => String(n).padStart(24, "b");
const at = (n: number, name: string, city: string, country: string, ...courses: string[]) => ({ id: pid(n), name, city, country, courses: courses.map((course_name, i) => ({ course_id: pid(n * 100 + i), course_name })) });
const REPLY = shortlistRows({ data: { universities: [
  at(1, "University of Leeds", "Leeds", "United Kingdom", "MSc Data Science and Analytics", "MSc Computer Science", "LLM", "BSc Economics", "MBA", "Executive MBA", "MA English Literature", "MSc Information Technology"),
  at(2, "University of Toronto", "Toronto", "Canada", "Master of Science in Computer Science", "MSc Applied Computing", "Global MBA", "MSc Business Analytics", "MSc International Trade", "Master of Engineering"),
  at(3, "INSEAD", "Fontainebleau", "France", "MBA", "Executive MBA"),
  at(4, "University of Melbourne", "Melbourne", "Australia", "MBBS", "Bachelor of Science in Biomedicine", "MSc Data Analytics"),
  at(5, "London Business School", "London", "United Kingdom", "MSc Finance", "MSc Management"),
  at(6, "Technical University of Munich", "Munich", "Germany", "M.Sc. Informatics", "MSc Data Science", "MSc Data Science and Management", "MSc Management"),
  at(7, "Hong Kong University of Science and Technology", "Hong Kong", "Hong Kong", "MSc Information Technology", "MSc Finance"),
  at(8, "University of Law", "London", "United Kingdom", "Master of Laws (LLM)", "MSc Computing", "MA Law"),
] } })!;
const fit = (text: string, rows = REPLY) => matchShortlist(text, rows).map((r) => `${r.programme} / ${r.university}`);

test("row 11 review: a university named alone shows its programmes; a row printed as a bare degree is not the one named in full", () => {
  assert.deepEqual(fit("University of Leeds"), ["MSc Data Science and Analytics / University of Leeds", "MSc Computer Science / University of Leeds", "LLM / University of Leeds"]);
  assert.deepEqual(fit("MSc IT at University of Leeds"), ["MSc Information Technology / University of Leeds"]);
  assert.deepEqual(fit("MSc Computer Science at University of Leeds"), ["MSc Computer Science / University of Leeds"]);
  // The words of the university's own name are no subject.
  assert.equal(fit("University of Law").length, 3);
  assert.deepEqual(fit("MSc Marketing at London Business School"), []);
});

test("row 11 review: a degree is the same by its short and its full name, on both sides", () => {
  for (const [text, want] of [
    ["MBA at INSEAD", ["MBA / INSEAD"]], ["Master of Business Administration at INSEAD", ["MBA / INSEAD"]], ["M.B.A. at INSEAD", ["MBA / INSEAD"]],
    ["Executive MBA at INSEAD", ["Executive MBA / INSEAD"]], ["global MBA University of Toronto", ["Global MBA / University of Toronto"]], ["MBA at University of Leeds", ["MBA / University of Leeds"]],
    ["LLM at University of Leeds", ["LLM / University of Leeds"]], ["Master of Laws at University of Leeds", ["LLM / University of Leeds"]], ["LLM at University of Law", ["Master of Laws (LLM) / University of Law"]],
    ["MBBS at University of Melbourne", ["MBBS / University of Melbourne"]], ["Bachelor of Medicine, Bachelor of Surgery at University of Melbourne", ["MBBS / University of Melbourne"]],
    ["Master of Science in Data Analytics at University of Melbourne", ["MSc Data Analytics / University of Melbourne"]], ["MEng at University of Toronto", ["Master of Engineering / University of Toronto"]],
    ["business administration masters at INSEAD", ["MBA / INSEAD"]],
  ] as const) assert.deepEqual(fit(text), want, text);
  // Another degree is not it, whatever word it shares.
  assert.deepEqual(fit("MBA at University of Toronto", REPLY.filter((r) => r.programme !== "Global MBA")), []);
  for (const text of ["MBA at London Business School", "LLM at University of Melbourne", "MBBS at University of Leeds", "LLB at University of Leeds", "MEng at London Business School"]) assert.deepEqual(fit(text), [], text);
  // "MSc at ..." means the MSc programmes, not the first masters of the list.
  assert.deepEqual(fit("MA at University of Leeds"), ["MA English Literature / University of Leeds"]);
});

test("row 11 review: 'IT' is a subject, 'it' is not", () => {
  const noIt = REPLY.filter((r) => r.programme !== "MSc Information Technology");
  for (const text of ["MSc IT at University of Leeds", "msc it at university of leeds", "M.Sc. (IT), University of Leeds", "masters in it at University of Leeds", "IT at University of Leeds", "it masters at University of Leeds", "MSc I.T. University of Leeds", "University of Leeds MSc IT", "MSc आईटी University of Leeds"]) {
    assert.deepEqual(fit(text), ["MSc Information Technology / University of Leeds"], text);
    assert.deepEqual(fit(text, noIt), [], text);
  }
  assert.deepEqual(fit("MSc IT at University of Toronto"), []);
  assert.deepEqual(fit("MSc Information Technology at University of Leeds", shortlistRows({ data: { universities: [at(9, "University of Leeds", "Leeds", "United Kingdom", "MSc IT", "MBA")] } })!), ["MSc IT / University of Leeds"]);
  for (const text of ["it", "add it", "this one, it", "the MSc it offers"]) assert.equal(namesAPick(text), false, text);
  for (const text of ["IT", "msc it", "btech it", "masters in it"]) assert.equal(namesAPick(text), true, text);
  assert.equal(shortlistItem("ADD IT TO MY SHORTLIST"), "it");
  assert.equal(shortlistItem("ADD MSC IT AT UNIVERSITY OF LEEDS TO MY SHORTLIST"), "msc it at university of leeds");
  // The same for the other two-letter codes that are small words of these languages.
  const codes = shortlistRows({ data: { universities: [at(9, "University of Leeds", "Leeds", "United Kingdom", "MSc Mechanical Engineering", "MSc Software Engineering", "MSc Information Systems", "MSc Physics")] } })!;
  for (const [text, want] of [["MSc ME at University of Leeds", "Mechanical Engineering"], ["MS in SE at University of Leeds", "Software Engineering"], ["MSc IS at University of Leeds", "Information Systems"]] as const) assert.deepEqual(fit(text, codes), [`MSc ${want} / University of Leeds`], text);
});

test("row 11 review: a word that only points names nothing", () => {
  for (const text of ["these", "those two", "both", "both of them", "all", "all of them", "all three", "the first two", "1 and 2", "the 2nd one", "the last one", "the other one", "the ones you suggested", "everything you showed me above", "in dono", "in dono ko", "teeno", "sab", "ye sab", "inko", "unko", "pehla wala",
    "दोनों", "इन दोनों", "इन सबको", "ये सभी", "इनको", "इन्हें", "पहला वाला", "दूसरी वाली"]) assert.equal(namesAPick(text), false, text);
  for (const text of ["both MBA", "these at Leeds", "दोनों एमबीए"]) assert.equal(namesAPick(text), true, text);
});

test("row 11 review: several programmes in one ask are each looked for on their own, three at most", () => {
  const several = (text: string, rows = REPLY) => { const x = matchSeveral(text, rows); return x && { found: x.found.map((r) => `${r.programme} / ${r.university}`), missed: x.missed }; };
  const tum = "Technical University of Munich";
  for (const text of [`Informatics, Data Science ${tum}`, `Informatics; Data Science at ${tum}`, `MSc Informatics and MSc Data Science at ${tum}`, `${tum} Informatics aur Data Science`, `Informatics और Data Science ${tum}`, `Informatics at TUM and Data Science at TUM`,
    `Informatics Data Science ${tum}`, `Informatics, Data Science, ${tum}`])
    assert.deepEqual(several(text), { found: [`M.Sc. Informatics / ${tum}`, `MSc Data Science / ${tum}`], missed: [] }, text);
  assert.deepEqual(several("MSc Computer Science at University of Toronto and MBA at INSEAD"), { found: ["Master of Science in Computer Science / University of Toronto", "MBA / INSEAD"], missed: [] });
  assert.deepEqual(several("MBA and LLM at University of Leeds"), { found: ["MBA / University of Leeds", "LLM / University of Leeds"], missed: [] });
  // One of them is not there: it is named, and only a row named in full stands for the other.
  assert.deepEqual(several(`MSc Data Science and MSc Marine Biology at ${tum}`), { found: [`MSc Data Science / ${tum}`], missed: [`MSc Marine Biology at ${tum}`] });
  assert.deepEqual(several(`MSc Marine Biology and MSc Data Science at ${tum}`), { found: [`MSc Data Science / ${tum}`], missed: [`MSc Marine Biology, ${tum}`] });
  assert.deepEqual(several("MSc Computer and Marine Biology at University of Toronto")?.found, []);
  // Two universities: programmes of both; one programme at two universities: that programme at each.
  assert.deepEqual(several("University of Toronto and INSEAD")?.found, ["Master of Science in Computer Science / University of Toronto", "MBA / INSEAD", "MSc Applied Computing / University of Toronto"]);
  assert.deepEqual(several("MSc Computer Science at University of Toronto and University of Leeds")?.found, ["Master of Science in Computer Science / University of Toronto", "MSc Computer Science / University of Leeds"]);
  // Four are asked: three are shown.
  assert.equal(several("MBA, LLM, MSc Computer Science, MSc Information Technology at University of Leeds")?.found.length, 3);
  // One programme and its place, or an "and" of the university's own name, are not several.
  for (const text of ["MSc Marine Biology, University of Toronto", "MSc Marine Biology, Toronto, Canada", "MSc Finance, University of Nowhere", "MSc Marine Biology at Hong Kong University of Science and Technology", "it", ""]) assert.equal(several(text), undefined, text);
});

test("row 11 review: 'do not add' and 'do not remove' are no change ask", () => {
  for (const text of ["मेरी शॉर्टलिस्ट में INSEAD का MBA मत जोड़ो", "INSEAD का MBA मेरी शॉर्टलिस्ट में न जोड़ें", "मेरी शॉर्टलिस्ट में INSEAD का MBA नहीं जोड़ना", "meri shortlist mein INSEAD ka MBA mat add karo", "INSEAD ka MBA meri shortlist mein mat daalo", "INSEAD ka MBA meri shortlist mein mat daal", "meri shortlist mein INSEAD ka MBA nahi add karna",
    "McGill ko shortlist se mat hatao", "do not add MBA at INSEAD to my shortlist"]) {
    assert.equal(shortlistChangeAsk(text), undefined, text);
    assert.equal(shortlistItem(text), undefined, text);
  }
  for (const text of ["meri shortlist mein INSEAD ka MBA add karo", "मेरी शॉर्टलिस्ट में INSEAD का MBA जोड़ो"]) assert.equal(shortlistChangeAsk(text), "add", text);
  // "Why not add …" is a wish: the word rules leave it to the decide call, and its add is not refused.
  for (const [text, no] of [["why not add INSEAD MBA to my shortlist", false], ["do not add INSEAD MBA to my shortlist", true], ["add INSEAD MBA to my shortlist", false]] as const) assert.equal(refusesChange(text), no, text);
  assert.equal(shortlistChangeAsk("McGill ko shortlist se hatao"), "remove");
});

// 25 Dec (S-26, both graders): "computer science at TUM" offered three programmes, two of them other subjects.
test("25 Dec: a programme whose whole name was said wins over longer names that only hold those words", () => {
  const tum = shortlistRows({ data: { universities: [at(20, "Technical University of Munich", "Munich", "Germany", "Master of Science in Electrical and Computer Engineering", "Master of Computer Science in Automotive Software Engineering", "Master of Science in Computer Science")] } })!;
  assert.deepEqual(fit("computer science at TUM", tum), ["Master of Science in Computer Science / Technical University of Munich"]);
  assert.deepEqual(fit("computer science at TUM", tum.slice(0, 2)), ["Master of Science in Electrical and Computer Engineering / Technical University of Munich", "Master of Computer Science in Automotive Software Engineering / Technical University of Munich"], "no whole name: what fits is still shown");
});
