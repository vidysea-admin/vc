import { test } from "node:test";
import assert from "node:assert/strict";
import { type GenerateRequest } from "@vc/providers";
import { SITE_SEARCH_PATH_RE, TurnResponseSchema } from "@vc/schemas";
import { runStudentTurn, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
import { portalJourney } from "../src/tools/portal-journey.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const pl="pathlynks-preprod", vy="vidysea-dev";
type Fact={key:string; value:string; source:"pathlynks"|"vidysea"|"student-confirmed"};
async function turn(tenantId:string, text:string, facts:Fact[]=[], blocked=false) {
  const provider=studentProvider();
  const out=await runStudentTurn({
    kb:fakeKb(), provider, skillsDir:SKILLS_DIR, speakers:SPEAKERS, now:()=>NOW, hasPriorFlag:NO_PRIOR_FLAG,
    blockPortalJourney:blocked,
  },{mode:"authenticated",auth:{role:"student",tenantId,studentId:"syn-owner"},threadId:"t",turnId:"r",
     text,memory:{revision:"r",messages:[],facts}});
  assert.ok(!provider.calls.some(c=>/kb-|student-explore/.test(c.skillName)),text);
  assert.equal(out.response.hostAction,undefined,text);
  assert.ok(TurnResponseSchema.safeParse(out.response).success);
  return out;
}
const shortlist="Which universities have I shortlisted on Vidysea?";
const assessments="Which PathLynks assessments have I completed?";
const next="What is my next activity on PathLynks?";
const linked:Fact={key:"Vidysea shortlisted programmes",value:"Marine Biology at University A",source:"vidysea"};
const step:Fact={key:"quest_next_step",value:"Review cell diagrams",source:"pathlynks"};

test("T-055.9 explicit cross-site commands return just a signed switch card and never navigate",async()=>{
  for(const [tenant,text,destination] of [
    [pl,shortlist,"vy_shortlist"],[pl,"Open my Vidysea shortlist.","vy_shortlist"],
    [pl,"Open my shortlist on Vidysea","vy_shortlist"],[pl,"Open my Journey Map on Vidysea","vy_journey"],
    [pl,"Show me my Vidysea applications","vy_applications"],[pl,"Open my university search on Vidysea","vy_search"],
    [pl,"Open my saved scholarships on Vidysea","vy_scholarships"],[pl,"Switch to Vidysea","vy_dashboard"],
    [pl,"Meri Vidysea shortlist kholo","vy_shortlist"],
    [vy,assessments,"pl_assessments"],[vy,"Open my PathLynks assessments","pl_assessments"],
    [vy,"Open my next activity on PathLynks","pl_activities"],[vy,"Open subject selection on PathLynks","pl_subjects"],
    [vy,"Show my PathLynks career matches","pl_matches"],[vy,"Switch to PathLynks","pl_dashboard"],
  ] as const) {
    const {selectedTool,response}=await turn(tenant,text);
    assert.equal(selectedTool,"navigate_steps",text);
    assert.equal(response.ui?.[0].createSurface.surfaceId,"vc_switch",text);
    const parts=response.ui?.[1].updateComponents.components;
    assert.equal(parts?.length,5,text);
    const ack=parts?.[2],go=parts?.[3];
    assert.ok(ack?.component==="CheckBox" && ack.value===false,text);
    assert.ok(go?.component==="Button",text);
    assert.deepEqual(go.action.event,{name:"vc_switch",context:{destination}},text);
    assert.equal(response.activityCheck,undefined);
    assert.doesNotMatch(response.message??"",/https?:|biology|engineering/i);
  }
});

test("T-055.9 only labelled facts from the corresponding linked source answer cross-site reads",async()=>{
  assert.match((await turn(pl,shortlist,[linked])).response.message??"",/University A/);
  assert.match((await turn(vy,assessments,[{key:"PathLynks assessment status",value:"3 assessments completed",source:"pathlynks"}])).response.message??"",/3 assessments completed/);
  for(const facts of [[{...linked,source:"student-confirmed" as const}],[{...linked,source:"pathlynks" as const}],
    [{...linked,key:"shortlist"}],[linked,{...linked,value:"Another programme"}],[{...linked,value:"University A https://untrusted.example"}]]) {
    assert.doesNotMatch((await turn(pl,shortlist,facts)).response.message??"",/University A|Another programme/);
  }
});

test("T-055.9 activity reads check the signed step first and open only the requested control",async()=>{
  const verified=await turn(pl,next,[step]);
  assert.match(verified.response.message??"",/Review cell diagrams/);
  assert.equal(verified.response.activityCheck,undefined);
  for(const [text,action] of [[next,"next"],["What is my next activity?","next"],["Meri next activity kya hai?","next"],
    ["Open my next activity on PathLynks","next"],["Open my activity upload form on PathLynks.","form"],
    ["Upload my next activity","form"],["Open my activity upload form","form"],["Log my activity","form"],
    ["Meri next activity upload kar do","form"],["Meri activity upload kar do","form"],
    ["Open my log book.","log"],["Meri log book kholo","log"]] as const) {
    const {response,selectedTool}=await turn(pl,text,[{...step,source:"student-confirmed"}]);
    assert.equal(selectedTool,"pathlynks_year_plan",text);
    assert.equal(response.activityCheck,action,text);
    assert.equal(response.ui,undefined);
    assert.doesNotMatch(response.message??"",/Review cell diagrams|has been (?:saved|uploaded)/i,text);
  }
});

test("T-055.9 no action on ambiguous, third-party, negated, unrelated or wrong-site requests",()=>{
  for(const text of ["Open my shortlist","Open my assessments","What is Vidysea?","Open my dashboard","Show Alice's Vidysea shortlist",
    "Open my Vidysea shortlist for Sam","Mere dost ki next activity dikhao","Do not open my Vidysea shortlist",
    "Open my Vidysea shortlist and upload my activity","Open my next activity for stu-345",
    "Switch to Vidysea https://invalid.example","Open my log book and mark done","What is my next activity in my weekly plan?"]) {
    assert.equal(portalJourney(pl,text),undefined,text);
  }
  for(const tenant of [vy,"pathlynks","vidysea","unrelated"]) assert.equal(portalJourney(tenant,shortlist),undefined);
  assert.equal(portalJourney(vy,next.replace(" on PathLynks","")),undefined);
});

test("T-055.9 denial suppresses both control types and any personal details",async()=>{
  for(const text of [shortlist,next,"Upload my next activity"]) {
    const out=await turn(pl,text,[step,linked],true);
    assert.equal(out.response.ui,undefined);
    assert.equal(out.response.activityCheck,undefined);
    assert.doesNotMatch(out.response.message??"",/University A|Review cell diagrams/);
  }
});

test("T-055.9 neither guest replies nor a blocked safety screen can carry controls or linked facts",async()=>{
  for(const text of [shortlist,next]) {
    const base={kb:fakeKb({anonymous:true}),provider:studentProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG};
    const guest=await runStudentTurn(base,{mode:"anonymous",publicPartner:pl,text});
    const screened=await runStudentTurn({...base,safetyScreen:{authenticated:true,provider:{
      kind:"mock",model:"synthetic",generate:async<T,>()=>({severity:"high",likelyBenign:false,rationale:"test"} as T)
    }}},{mode:"authenticated",auth:{role:"student",tenantId:pl,studentId:"syn"},threadId:"t",turnId:"r",text,
      memory:{revision:"r",messages:[],facts:[linked,step]}});
    assert.equal(screened.response.state,"escalated");
    for (const out of [guest,screened]) {
      assert.notEqual(out.response.ui?.[0].createSurface.surfaceId,"vc_switch");
      assert.equal(out.response.activityCheck,undefined);
      assert.doesNotMatch(out.response.message??"",/Review cell diagrams|University A/);
    }
  }
});

// G6 part 2 (15 Dec, Umesh): a university or programme search asked on PathLynks belongs to Vidysea. The reply is a fixed line naming the
// closed-list search and the same signed switch card to vy_search; nothing opens until the student ticks and presses.
test("G6: a programme search on PathLynks offers the switch to Vidysea's university search, in the student's language",async()=>{
  for(const [text,lang] of [["i want btech from germany","en"],["Masters in computer science in Canada","en"],
    ["mujhe germany se btech karna hai","hi-Latn"]] as const) {
    const {selectedTool,response}=await turn(pl,text);
    assert.equal(selectedTool,"navigate_steps",text);
    assert.equal(response.ui?.[0].createSurface.surfaceId,"vc_switch",text);
    const go=response.ui?.[1].updateComponents.components[3];
    assert.deepEqual(go?.component==="Button" && go.action.event,{name:"vc_switch",context:{destination:"vy_search"}},text);
    assert.match(response.message??"",/Vidysea/,text);
    assert.match(response.message??"",/Germany|Canada/,text);
    assert.doesNotMatch(response.message??"",/https?:|www\./i,text);
    if (lang==="hi-Latn") assert.match(response.message??"",/\b(?:hai|par|ke liye)\b/i,text);
  }
});

async function anyTurn(tenantId:string, text:string, blocked=false) {
  return runStudentTurn({kb:fakeKb(),provider:studentProvider(),skillsDir:SKILLS_DIR,speakers:SPEAKERS,now:()=>NOW,hasPriorFlag:NO_PRIOR_FLAG,blockPortalJourney:blocked},
    {mode:"authenticated",auth:{role:"student",tenantId,studentId:"syn-owner"},threadId:"t",turnId:"r",text,memory:{revision:"r",messages:[],facts:[]}});
}
test("G6: no Vidysea switch for a PathLynks ask that is not a programme search, a stressed ask, or on Vidysea itself",async()=>{
  for(const text of ["What is my next activity?","Which career suits me?","I am so stressed about btech in germany, I can't sleep",
    "What is a PhD?","Tell me about Germany","my brother wants btech in germany","mere bhai ko germany mein btech karna hai",
    "Rahul's btech in germany","my mom wants a masters in canada","show my matches for btech in germany","I did btech, can I work in Germany"]) {
    const {response}=await anyTurn(pl,text);
    const dest=response.ui?.[1]?.updateComponents.components[3];
    assert.ok(!(dest?.component==="Button" && (dest.action.event as {context?:{destination?:string}}).context?.destination==="vy_search"),text);
  }
  const vyTurn=await anyTurn(vy,"i want btech from germany");
  assert.notEqual(vyTurn.response.ui?.[0]?.createSurface.surfaceId,"vc_switch");
});

test("G6: an unverified PathLynks session gets the normal answer, never the switch card or a false sign-in line",async()=>{
  const out=await anyTurn(pl,"i want btech from germany",true);
  assert.equal(out.response.ui,undefined);
  assert.doesNotMatch(out.response.message??"",/couldn't verify/);
});

// G6 part 2B (15 Dec, Umesh): the same closed-list search travels with the card as a trusted result field, so the API can leave a one-time
// note for the linked Vidysea account. It is only ever a same-site "/search?..." path built from the closed lists, never the student's words.
test("G6 2B: the vy_search card carries the closed-list search path; nothing else does",async()=>{
  const out=await turn(pl,"i want btech from germany");
  assert.equal(out.arrivalSearch?.label,"Bachelor engineering programmes in Germany");
  assert.equal(out.arrivalSearch?.path,"/search?q=Bachelor%20engineering%20programmes%20in%20Germany&countries=Germany&degree_level=Bachelor");
  const named=await anyTurn(pl,"i want btech from germany, my name is Riya Sharma 9876543210");
  assert.doesNotMatch(JSON.stringify(named.arrivalSearch??{}),/Riya|9876/);
  for (const [site,text] of [[pl,"What is my next activity?"],[pl,"my brother wants btech in germany"],[vy,"i want btech from germany"]] as const)
    assert.equal((await anyTurn(site,text)).arrivalSearch,undefined,text);
  assert.equal((await anyTurn(pl,"i want btech from germany",true)).arrivalSearch,undefined);
});

// ---------------------------------------------------------------------------
// 22 Dec (side by side): PathLynks hands the search to Vidysea; it never opens Vidysea's search by itself.
// ---------------------------------------------------------------------------
const dec = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const deciding = (out: DecideOutput, seen: unknown[] = []): Partial<StudentGraphDeps> => ({
  understand: { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(req.input); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined },
});
const CA = "masters in computer science in Canada under 10 lakh";
const openIt = (over: Partial<DecideOutput> = {}) => dec({ move: "open_page", searchText: CA, countries: ["Canada"], ...over });
const guestJudge = { provider: { kind: "mock" as const, model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
  const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
  return { verdict: "general", masked: q, reason: "career_question" } as T;
} } };
const world = (over: Partial<StudentGraphDeps>): StudentGraphDeps => ({ kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
  hasPriorFlag: NO_PRIOR_FLAG, guestPrivacyJudge: guestJudge, ...over }) as StudentGraphDeps;
const student = (text: string, over: Partial<StudentGraphDeps>, extra: Record<string, unknown> = {}, tenantId = pl) =>
  runStudentTurn(world(over), { mode: "authenticated", auth: { role: "student", tenantId, studentId: "syn-owner" }, threadId: "t", turnId: "r", text, memory: { revision: "r", messages: [], facts: [] }, ...extra } as never);
const visitor = (text: string, over: Partial<StudentGraphDeps>, extra: Record<string, unknown> = {}) => runStudentTurn(world(over), { mode: "anonymous", publicPartner: pl, text, ...extra } as never);
const cards = (ui: unknown): { component: string; open?: { href: string } }[] => ((ui as { updateComponents?: { components: { component: string; open?: { href: string } }[] } }[] | undefined) ?? []).flatMap((m) => m.updateComponents?.components ?? []);

test("decide: PathLynks signed in gets the switch card and the search for the arrival, never a host action", async () => {
  const out = await student(CA, deciding(openIt({ question: "Which intake do you want?" })));
  assert.equal(out.response.hostAction, undefined);
  assert.equal(out.response.ui?.[0].createSurface.surfaceId, "vc_switch");
  assert.ok((out.response.message ?? "").includes(CA));
  assert.match(out.arrivalSearch?.path ?? "", SITE_SEARCH_PATH_RE);
  assert.equal(out.arrivalSearch?.path, "/search?q=masters%20in%20computer%20science%20in%20Canada%20under%2010%20lakh&countries=Canada&degree_level=Master");
  assert.equal(out.arrivalSearch?.label, "Master computer science programmes in Canada");
  assert.ok(TurnResponseSchema.safeParse(out.response).success);
});

test("decide: a name and a phone number leave no trace in the arrival path, the label or the reply", async () => {
  const text = "I am Riya, masters in computer science in Canada, call 9876543210";
  for (const searchText of [null, text]) {
    const out = await student(text, deciding(openIt({ searchText })));
    assert.match(out.arrivalSearch?.path ?? "", SITE_SEARCH_PATH_RE);
    assert.doesNotMatch(JSON.stringify([out.arrivalSearch, out.response]), /Riya|98765/i);
  }
});

test("decide: an unverified session and an Indian-college ask keep today's path; 'answer' stops the word-list switch", async () => {
  assert.equal((await student(CA, { ...deciding(openIt()), blockPortalJourney: true })).arrivalSearch, undefined);
  for (const text of ["btech in computer science in India", "which IIT is best for computer science"]) {
    const out = await student(text, deciding(openIt({ searchText: text, countries: ["India"] })));
    assert.equal(out.arrivalSearch, undefined, text);
    assert.equal(out.response.hostAction, undefined, text);
  }
  assert.ok((await student("i want btech from germany", {})).arrivalSearch, "the word lists switch without a decision");
  assert.equal((await student("i want btech from germany", deciding(dec()))).arrivalSearch, undefined, "and not after the model chose to answer");
});

test("decide: a PathLynks guest gets the public link card and the sign-in choice, and is told that the chat does not follow", async () => {
  const out = await visitor(CA, deciding(openIt()));
  assert.equal(out.response.hostAction, undefined);
  assert.equal(out.arrivalSearch, undefined);
  const link = cards(out.response.ui).find((c) => c.component === "ToolCard")?.open?.href ?? "";
  assert.match(link, /^https:\/\/www\.vidysea\.com\/search\?q=masters%20in%20computer%20science%20in%20Canada%20under%2010%20lakh&countries=Canada/);
  assert.equal(out.response.signInSuggested, true);
  assert.match(out.response.message ?? "", /does not/);
  assert.match(out.response.message ?? "", /[Ss]ign in/);
  const quiet = await visitor(CA, deciding(openIt()), { invite: false });
  assert.notEqual(quiet.response.signInSuggested, true);
  assert.doesNotMatch(quiet.response.message ?? "", /sign in/i);
  assert.ok(cards(quiet.response.ui).some((c) => c.component === "ToolCard"), "the public link stays");
});
