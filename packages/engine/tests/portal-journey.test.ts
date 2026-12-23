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

// 22 Dec review: the arrival address and the guest's public link hold no home city, name, phone number or statement about the student.
test("decide: a home city, a name, a phone number or a health statement never reaches the arrival path or the public link; a destination city does", async () => {
  for (const [text, searchText, country, want, never] of [
    ["I am from Delhi, engineering student, want masters in Germany", null, "Germany", "Master engineering programmes in Germany", /Delhi/i],
    ["I live in Jaipur computer science student and I want masters in Canada", null, "Canada", "Master computer science programmes in Canada", /Jaipur/i],
    ["Riya Sharma masters in Canada", "masters in Canada", "Canada", "masters in Canada", /Riya|Sharma/i],
    ["my number 98765/43210 masters in canada", null, "Canada", "Master programmes in Canada", /98765|43210/],
    ["I have epilepsy, MS in CS in UK", "masters in computer science in UK", "United Kingdom", "masters in computer science in UK", /epilepsy/i],
    ["masters in London", null, "United Kingdom", "masters in London in United Kingdom", /\[CITY\]/],
  ] as const) {
    const move = openIt({ searchText, countries: [country] });
    const mine = await student(text, deciding(move));
    assert.match(mine.arrivalSearch?.path ?? "", SITE_SEARCH_PATH_RE, text);
    assert.equal(new URL(mine.arrivalSearch!.path, "https://www.example.test").searchParams.get("q"), want, text);
    assert.equal(new URL(mine.arrivalSearch!.path, "https://www.example.test").searchParams.get("countries"), country, text);
    assert.doesNotMatch(JSON.stringify([mine.arrivalSearch, mine.response]), never, text);
    const theirs = await visitor(text, deciding(move));
    assert.doesNotMatch(JSON.stringify(theirs.response), never, `guest: ${text}`);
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

// ---------------------------------------------------------------------------
// 22 Dec (side by side): a save to PathLynks. The card names only a university the student named or shortlisted; the tick and the press are the student's.
// ---------------------------------------------------------------------------
const WARNING = "Adding this means your roadmap has to be built again.";
const LIST_ASK = "Add my Vidysea shortlist here";
/** The linked shortlist in the shape the site's signed profile sends it. */
const LISTED = "MSc Computer Science (at: University of Toronto, decision: interested, fit: reach); MSc Data Science (at: McGill University); "
  + "MEng (at: Indian Institute of Science (IISc), fit: match); MSc AI (at: University of Alberta); +2 more; more not shown";
const holding = (value: string, messages: { role: string; text: string }[] = []) => ({ memory: { revision: "r", messages, facts: [{ ...linked, value }] } });
const saving = (picks: string[], over: Partial<DecideOutput> = {}) => dec({ intent: "navigate_steps", move: "save_to_pathlynks", picks, ...over });
type Confirm = { component: string; title?: string; fields?: { label: string; value: string }[]; tickBox?: string; button?: { label: string; action: unknown }; items?: { label: string; ask: string }[] };
const confirmIn = (ui: unknown) => (cards(ui) as Confirm[]).find((c) => c.component === "ConfirmCard");
const chipItems = (ui: unknown) => (cards(ui) as Confirm[]).find((c) => c.component === "Chips")?.items ?? [];

test("save card only for a known name: in the linked shortlist or in the student's own words", async () => {
  for (const [text, picks, extra, name] of [
    ["add University of Toronto to my list here", ["University of Toronto"], {}, "University of Toronto"],
    ["add monash university here please", ["Monash University"], {}, "Monash University"],
    ["add National University of Singapore here", ["National University of Singapore"], {}, "National University of Singapore"],
    ["add the canadian one here", ["university of toronto"], holding(LISTED), "University of Toronto"],
    ["add McGill here", ["McGill"], holding(LISTED), "McGill University"],
    ["add the first and the IISc one here", ["Oxford Brookes University", "Indian Institute of Science (IISc)"], holding(LISTED), "Indian Institute of Science (IISc)"],
    ["add it here", ["University A"], holding(linked.value), "University A"],
    ["add it here", ["University of Bonn"], holding("programme name: MSc Physics, university name: University of Bonn, verification status: verified, application started: false"), "University of Bonn"],
    ["yes add that one here", ["University of Leeds"], { memory: { revision: "r", facts: [], messages: [{ role: "user", text: "tell me about University of Leeds" }, { role: "assistant", text: "It is in England." }] } }, "University of Leeds"],
  ] as const) {
    const out = await student(text, deciding(saving([...picks])), extra);
    const card = confirmIn(out.response.ui);
    assert.ok(card, text);
    assert.deepEqual(card.fields, [{ label: "University", value: name }], text);
    assert.deepEqual(card.button?.action, { type: "act", id: "pl.university.add", inputs: { university_name: name } }, text);
    assert.equal(card.tickBox, WARNING);
    assert.equal(out.response.message, WARNING);
    assert.equal(out.response.hostAction, undefined);
    assert.ok(TurnResponseSchema.safeParse(out.response).success);
  }
  // Anything else gets no card: a name nobody gave, a word that is no name, a country, a subject, a programme of the list, a name the list holds twice.
  const twice = "MSc (at: University of Toronto); MBA (at: Toronto Metropolitan University)";
  for (const [text, picks, extra] of [
    ["add a university here", ["Harvard University"], {}], ["add a university here", ["university"], {}], ["add my shortlist here", ["my shortlist"], {}],
    ["add a university in Canada here", ["university in Canada"], {}], ["add Canada here", ["Canada"], {}], ["add computer science here", ["computer science"], {}],
    ["add Data Science here", ["Data Science"], holding(LISTED)], ["add Toronto here", ["Toronto"], holding(twice)], ["add one here", [], holding(LISTED)],
    ["add it here", ["University of Oxford"], { memory: { revision: "r", facts: [], messages: [{ role: "user", text: "which one?" }, { role: "assistant", text: "University of Oxford is one." }] } }],
  ] as const) {
    const out = await student(text, deciding(saving([...picks])), extra);
    assert.equal(confirmIn(out.response.ui), undefined, text);
    assert.match(out.response.message ?? "", /Which university should be added/, text);
    assert.equal((out.response.message ?? "").split("?").length - 1, 1, text);
  }
});

test("save: without a name it asks which one, with up to three names of the linked shortlist; a pressed chip brings the card, with no decide call", async () => {
  // The model may also name the shortlist reader: the ask is still a save.
  for (const [ask, over] of [["add my shortlist here", deciding(saving([], { readers: ["vidysea_shortlisted_programmes"] }))], [LIST_ASK, deciding(dec())]] as const) {
    const out = await student(ask, over, holding(LISTED));
    assert.deepEqual(chipItems(out.response.ui).map((c) => c.label), ["University of Toronto", "McGill University", "Indian Institute of Science (IISc)"], ask);
    assert.equal(confirmIn(out.response.ui), undefined);
    for (const chip of chipItems(out.response.ui)) {
      const seen: unknown[] = [];
      const pressed = await student(chip.ask, deciding(dec(), seen), holding(LISTED));
      assert.equal(confirmIn(pressed.response.ui)?.fields?.[0]?.value, chip.label);
      assert.equal(seen.length, 0, "the chip says what it does");
    }
  }
  // The two names a word fits come first.
  const near = await student("add Toronto here", deciding(saving(["Toronto"])), holding("MA (at: McGill University); MA (at: University of Bonn); MA (at: University of Leeds); MA (at: University of Toronto); MA (at: Toronto Metropolitan University)"));
  assert.deepEqual(chipItems(near.response.ui).map((c) => c.label), ["University of Toronto", "Toronto Metropolitan University", "McGill University"]);
  // No list, a cut row, a list from another source, or one with a link in it: no names from it.
  const facts = (fact: Record<string, string>) => ({ memory: { revision: "r", messages: [], facts: [{ ...linked, ...fact }] } });
  for (const extra of [{}, facts({ value: "MSc (at: University of Tor..." }), facts({ value: LISTED, source: "student-confirmed" }), facts({ value: "MSc (at: University of Bonn https://untrusted.example)" }), facts({ value: "Private Programme" })]) {
    const out = await student(LIST_ASK, deciding(dec()), extra);
    assert.deepEqual(chipItems(out.response.ui), []);
    assert.equal(confirmIn(out.response.ui), undefined);
    assert.match(out.response.message ?? "", /Which university should be added/);
    assert.match(out.response.message ?? "", /can be seen here/);
  }
});

test("save: Hindi and Hinglish asks get the warning, the card and the question in their own language", async () => {
  const reads = (lang: "hi" | "hi-Latn"): Partial<StudentGraphDeps> => ({ detectLanguage: async () => ({ lang, script: lang === "hi" ? "devanagari" : "latin", confidence: 1, source: "model" }) as never });
  for (const [lang, ask, warning, question] of [
    ["hi", "मेरी शॉर्टलिस्ट यहाँ जोड़ दो", "इसे जोड़ने पर आपका रोडमैप दोबारा बनाना पड़ेगा।", /कौन सी यूनिवर्सिटी/],
    ["hi-Latn", "mujhe apni shortlist yahan add karni hai", "Isse jodne par aapka roadmap dobara banana padega.", /Kaun si university/],
  ] as const) {
    const named = await student(`${ask} University of Toronto`, { ...deciding(saving(["University of Toronto"])), ...reads(lang) });
    assert.deepEqual([named.response.message, confirmIn(named.response.ui)?.tickBox], [warning, warning]);
    const asked = await student(ask, { ...deciding(saving([])), ...reads(lang) }, holding(LISTED));
    assert.match(asked.response.message ?? "", question);
    // The chip was written in that language, so its card is too, whatever the detector makes of a university name in Latin letters.
    const pressed = await student(chipItems(asked.response.ui)[0]!.ask, deciding(dec()), holding(LISTED));
    assert.equal(confirmIn(pressed.response.ui)?.fields?.[0]?.value, "University of Toronto");
    assert.deepEqual([pressed.response.message, pressed.replyLang], [warning, lang]);
  }
});

test("save: asked as 'my PathLynks' it is a save, not a read of the profile; a read stays a read", async () => {
  const text = "Add the University of Alberta to my PathLynks";
  assert.equal(confirmIn((await student(text, deciding(saving(["University of Alberta"])))).response.ui)?.fields?.[0]?.value, "University of Alberta");
  const today = await student(text, {});
  const read = await student(text, deciding(dec()));
  assert.deepEqual([read.selectedTool, read.response.message], [today.selectedTool, today.response.message]);
  const blocked = await student(text, { ...deciding(saving(["University of Alberta"])), blockPortalJourney: true });
  assert.deepEqual([blocked.selectedTool, blocked.response.message], [today.selectedTool, (await student(text, { blockPortalJourney: true })).response.message]);
});

test("save: on Vidysea it is the switch to PathLynks and says it is added there; never a card that would write", async () => {
  const out = await student("save University of Toronto in PathLynks", deciding(saving(["University of Toronto"])), {}, vy);
  assert.equal(out.response.ui?.[0].createSurface.surfaceId, "vc_switch");
  const go = out.response.ui?.[1].updateComponents.components.find((c) => c.component === "Button");
  assert.deepEqual(go?.component === "Button" && go.action, { event: { name: "vc_switch", context: { destination: "pl_dashboard" } } });
  assert.match(out.response.message ?? "", /added .*on PathLynks itself/);
  assert.equal(confirmIn(out.response.ui), undefined);
  assert.equal(out.response.hostAction, undefined);
});

test("save: an unverified session, a guest and the older modes get no save card", async () => {
  const text = "add University of Toronto to my list here", save = deciding(saving(["University of Toronto"]));
  for (const tenant of [pl, vy]) {
    const blocked = await student(text, { ...save, blockPortalJourney: true }, holding(LISTED), tenant);
    assert.equal(confirmIn(blocked.response.ui), undefined, tenant);
    assert.notEqual(blocked.response.ui?.[0].createSurface.surfaceId, "vc_switch", tenant);
  }
  const guest = await visitor("add University of Toronto to my list here", save);
  assert.equal(confirmIn(guest.response.ui), undefined);
  assert.equal(guest.response.signInSuggested, true);
  assert.match(guest.response.message ?? "", /saving need you to sign in first/);
  const quiet = await visitor("add University of Toronto to my list here", save, { invite: false });
  assert.equal(confirmIn(quiet.response.ui), undefined);
  assert.notEqual(quiet.response.signInSuggested, true);
  for (const ask of [text, LIST_ASK]) {
    const today = await student(ask, {}, holding(LISTED));
    for (const mode of ["shadow", "off"]) {
      const old = await student(ask, { understand: { ...save.understand!, env: { VC_UNDERSTAND_MODE: mode } } }, holding(LISTED));
      assert.deepEqual(old.response, today.response, `${mode}: ${ask}`);
      assert.equal(confirmIn(old.response.ui), undefined);
    }
  }
});

test("save: stress words come before the save", async () => {
  const out = await student("I am so stressed, just add University of Toronto here", deciding(saving(["University of Toronto"])));
  assert.equal(confirmIn(out.response.ui), undefined);
});

// ---------------------------------------------------------------------------
// 22 Dec (side by side): "take me back to PathLynks" is asked by meaning, in any words, on either site.
// ---------------------------------------------------------------------------
const switching = (over: Partial<DecideOutput> = {}) => dec({ intent: "navigate_steps", move: "switch_site", ...over });
const goesTo = (ui: unknown) => (cards(ui) as { component: string; action?: { event?: { context?: { destination?: string } } } }[]).find((c) => c.component === "Button")?.action?.event?.context?.destination;

test("switch site: the student is offered the other site in any words, on both sites; nothing opens by itself", async () => {
  for (const [tenant, text, over, dest, site] of [
    [vy, "take me to where my career plan is", {}, "pl_dashboard", "PathLynks"],
    [vy, "I want to return to PathLynks now", { intent: "off_topic" }, "pl_dashboard", "PathLynks"],
    [vy, "mujhe PathLynks par wapas jana hai", { lang: "hinglish", readers: ["pathlynks_profile"] }, "pl_dashboard", "PathLynks"],
    [vy, "वापस PathLynks ले चलो", { lang: "hi" }, "pl_dashboard", "PathLynks"],
    [pl, "Vidysea par wapas le chalo", { lang: "hinglish" }, "vy_dashboard", "Vidysea"],
    [vy, "send me to PathLynks", {}, "pl_dashboard", "PathLynks"],
    [vy, "मुझे पाथलिंक्स चाहिए", { lang: "hi" }, "pl_dashboard", "PathLynks"],
    [pl, "I want to see Vidysea", {}, "vy_dashboard", "Vidysea"],
    [pl, "Vidysea pe bhejo", { lang: "hinglish", readers: ["pathlynks_profile"] }, "vy_dashboard", "Vidysea"],
  ] as const) {
    const out = await student(text, deciding(switching(over as Partial<DecideOutput>)), {}, tenant);
    assert.equal(out.response.ui?.[0].createSurface.surfaceId, "vc_switch", text);
    assert.equal(goesTo(out.response.ui), dest, text);
    assert.ok((out.response.message ?? "").includes(site), text);
    assert.equal(out.response.hostAction, undefined, text);
    assert.equal(out.arrivalSearch, undefined, text);
    assert.ok(TurnResponseSchema.safeParse(out.response).success, text);
  }
  assert.match((await student("वापस PathLynks ले चलो", deciding(switching({ lang: "hi" })), {}, vy)).response.message ?? "", /[\u0900-\u097F]/u);
});

test("switch site: a wrong pick of the model for a text that asks to go nowhere makes no card", async () => {
  for (const [tenant, text, over] of [[vy, "save my shortlist to PathLynks", {}], [vy, "show my PathLynks profile", { readers: ["pathlynks_profile"] }], [pl, "which course is cheapest", {}], [pl, "hello", { intent: "off_topic" }],
    [pl, "मेरा शहर जयपुर है", { lang: "hi" }]] as const) {
    const out = await student(text, deciding(switching(over as Partial<DecideOutput>)), {}, tenant);
    assert.notEqual(goesTo(out.response.ui), tenant === vy ? "pl_dashboard" : "vy_dashboard", text);
  }
});

test("switch site: a text that names only the site it is on is told so, and the other site is still offered", async () => {
  for (const [tenant, text, here, dest] of [[pl, "take me to the PathLynks site please", "PathLynks", "vy_dashboard"], [vy, "Vidysea se bahar le chalo", "Vidysea", "pl_dashboard"]] as const) {
    const out = await student(text, deciding(switching()), {}, tenant);
    assert.match(out.response.message ?? "", new RegExp(`(?:You are on|Aap abhi) ${here}`), text);
    assert.equal(goesTo(out.response.ui), dest, text);
  }
});

test("switch to Vidysea: the topic of the talk goes along, as closed-list words only", async () => {
  const talked = (...turns: [string, string?][]) => ({ memory: { revision: "r", facts: [], messages: turns.flatMap(([q, a]) => [{ role: "user", text: q }, { role: "assistant", text: a ?? "Here is what I found." }]) } });
  const go = async (memory: Record<string, unknown>, text = "take me to the site for studying abroad", tenant: string = pl) => await student(text, deciding(switching()), memory, tenant);
  for (const [memory, label, countries] of [
    // Two countries side by side, the field said a turn earlier or later.
    [talked(["Should I choose Canada or Ireland for a masters in data science?"], ["which one is cheaper?"]), "Master data science programmes in Canada and Ireland", "Canada|Ireland"],
    // One country only, its field in another turn, a small-talk turn between.
    [talked(["I want to do a bachelors in computer science"], ["maybe in Germany"], ["thank you"]), "Bachelor computer science programmes in Germany", "Germany"],
    // The newest field and country win.
    [talked(["show me bachelors in law in Canada"], ["no, I want a masters in data science in Ireland"]), "Master data science programmes in Ireland", "Ireland"],
    [talked(["documents for a master's in Germany?"]), "Master programmes in Germany", "Germany"],
    // 23 Dec review: Hindi level words, and another person said beside the student's own wish.
    [talked(["मुझे जर्मनी में मास्टर्स करना है"]), "Master programmes in Germany", "Germany"],
    [talked(["I want a masters in data science in Ireland, my brother is there already"]), "Master data science programmes in Ireland", "Ireland"],
    [talked(["my parents want me to do a masters in Canada"]), "Master programmes in Canada", "Canada"],
    // A homework question or a disliked subject does not take over the field; a new field with the wish does.
    [talked(["I want a masters in data science in Canada"], ["explain photosynthesis for my biology homework"]), "Master data science programmes in Canada", "Canada"],
    [talked(["I want a masters in data science in Canada"], ["what is machine learning"]), "Master data science programmes in Canada", "Canada"],
    [talked(["I want a masters in data science in Canada"], ["I hate physics, never physics"]), "Master data science programmes in Canada", "Canada"],
    [talked(["I want to do a masters in Canada"], ["computer science"]), "Master computer science programmes in Canada", "Canada"],
    [talked(["masters in Canada"], ["Canada ke bajay Ireland mein masters karna hai"]), "Master programmes in Ireland", "Ireland"],
    [talked(["masters in Canada"], ["I am from Delhi, masters in Germany"]), "Master programmes in Germany", "Germany"],
    // Turning down one country keeps the rest of the talk.
    [talked(["I want a masters in data science in Canada or Ireland"], ["I don't want to study in Canada"]), "Master data science programmes in Ireland", "Ireland"],
  ] as const) {
    for (const text of ["take me to the site for studying abroad", "Switch to Vidysea"]) {
      const out = await go(memory, text);
      assert.equal(goesTo(out.response.ui), "vy_dashboard", text);
      assert.equal(out.arrivalSearch?.talk, true, `${text}: ${label}`);
      assert.equal(out.arrivalSearch?.label, label, text);
      const path = out.arrivalSearch?.path ?? "";
      assert.match(path, SITE_SEARCH_PATH_RE);
      assert.equal(new URLSearchParams(path.split("?")[1]).get("countries"), countries, text);
      assert.equal(new URLSearchParams(path.split("?")[1]).get("q"), label, "the student's own sentence never crosses");
    }
  }
});

test("switch to Vidysea: nothing goes along without a study topic, after a crisis, for India, or from Vidysea", async () => {
  const talked = (...turns: string[]) => ({ memory: { revision: "r", facts: [], messages: turns.flatMap((q) => [{ role: "user", text: q }, { role: "assistant", text: "Here is what I found." }]) } });
  for (const memory of [
    talked(), talked("hi", "show my report"), talked("I like physics"), talked("my father works in Canada"),
    talked("bachelors in engineering colleges in India"),
    talked("I want a masters in data science in Canada", "I want to kill myself"),
    // 23 Dec review: another person's study is not the student's topic, and a later "no" to going abroad drops it.
    talked("my brother studies masters in Canada"), talked("my cousin did a bachelors in Germany, I like physics"),
    talked("मेरा भाई कनाडा में मास्टर्स कर रहा है"),
    talked("I want a masters in data science in Canada", "actually I don't want to go abroad"),
    talked("I want a masters in data science in Canada", "mujhe videsh nahi jana"),
    // 23 Dec review B: a refused country, a move to India or a refused subject is not offered.
    talked("I want a masters in data science in Canada", "I am not interested in Canada anymore"),
    talked("masters in Canada", "I dropped the idea of Canada"), talked("masters in Canada", "Canada is no longer an option"),
    talked("masters in Canada", "I can't afford Canada"), talked("masters in Canada", "Canada ka plan cancel"),
    talked("masters in Canada", "no, not Canada. what is your suggestion?"),
    talked("masters in Canada", "actually I want to do it in India"), talked("masters in Canada", "India me hi padhna hai mujhe"),
    talked("masters in Canada", "now show me colleges in Delhi for masters"),
    talked("masters in Canada", "not anymore Canada"), talked("masters in Canada", "I changed my mind about Canada"), talked("masters in Canada", "sab chhod dena chahta hu"),
    // The reply that pointed at help resets the talk, whatever the question looked like.
    { memory: { revision: "r", facts: [], messages: [{ role: "user", text: "I want a masters in data science in Canada" }, { role: "assistant", text: "Sure." }, { role: "user", text: "ok" }, { role: "assistant", text: "Please call Tele-MANAS on 14416." }] } },
  ]) for (const text of ["take me to the site for studying abroad", "Switch to Vidysea"]) {
    const out = await student(text, deciding(switching()), memory, pl);
    assert.equal(out.arrivalSearch, undefined, JSON.stringify(memory));
  }
  for (const text of ["take me to where my career plan is", "Switch to PathLynks"]) {
    const back = await student(text, deciding(switching()), talked("I want a masters in data science in Canada"), vy);
    assert.equal(goesTo(back.response.ui), "pl_dashboard");
    assert.equal(back.arrivalSearch, undefined, "only PathLynks leaves a note");
  }
  const list = await student("Open my shortlist on Vidysea", deciding(switching()), talked("I want a masters in data science in Canada"), pl);
  assert.equal(goesTo(list.response.ui), "vy_shortlist");
  assert.equal(list.arrivalSearch, undefined, "the student asked for one page there");
});

test("switch site: an unverified session and a stressed student get no card", async () => {
  const blocked = await student("take me back to my career plan site", { ...deciding(switching()), blockPortalJourney: true }, {}, vy);
  assert.equal(blocked.response.ui, undefined);
  assert.match(blocked.response.message ?? "", /sign in again/);
  const low = await student("I feel hopeless, take me back to PathLynks", deciding(switching()), {}, vy);
  assert.notEqual(low.response.ui?.[0].createSurface.surfaceId, "vc_switch");
});

test("switch site: a guest gets the open page of the other site as a card and is told that the chat does not go along", async () => {
  for (const [partner, text, host, site] of [[vy, "take me back to PathLynks", "preprodpathlynks.vidysea.com", "PathLynks"], [pl, "take me to the site for studying abroad", "vidysea.com", "Vidysea"]] as const) {
    const out = await visitor(text, deciding(switching()), { publicPartner: partner });
    const link = cards(out.response.ui).find((c) => c.component === "ToolCard")?.open?.href ?? "";
    assert.ok(link !== "" && new URL(link).hostname.endsWith(host), `${text}: ${link}`);
    assert.ok((out.response.message ?? "").includes(site) && /does not/.test(out.response.message ?? ""), text);
    assert.equal(out.response.signInSuggested, true, text);
    assert.notEqual(out.response.ui?.[0].createSurface.surfaceId, "vc_switch", text);
    const quiet = await visitor(text, deciding(switching()), { publicPartner: partner, invite: false });
    assert.notEqual(quiet.response.signInSuggested, true, text);
    assert.doesNotMatch(quiet.response.message ?? "", /sign in/i, text);
  }
});

test("switch site: a guest whose ask the privacy judge calls site help still gets the card; other site questions keep the site's own answer", async () => {
  const siteHelpJudge = { provider: { kind: "mock" as const, model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "site_help", masked: q, reason: "site_question" } as T;
  } } };
  for (const [partner, text, lang, host, said] of [
    [vy, "take me back to PathLynks", "en", "preprodpathlynks.vidysea.com", /does not move there/],
    [pl, "Vidysea par le chalo", "hinglish", "vidysea.com", /saath nahi jaati/],
    [pl, "मुझे Vidysea पर ले चलो", "hi", "vidysea.com", /साथ नहीं जाती/],
  ] as const) {
    const out = await visitor(text, { ...deciding(switching({ lang })), guestPrivacyJudge: siteHelpJudge }, { publicPartner: partner });
    const link = cards(out.response.ui).find((c) => c.component === "ToolCard")?.open?.href ?? "";
    assert.ok(link !== "" && new URL(link).hostname.endsWith(host), `${text}: ${link}`);
    assert.match(out.response.message ?? "", said, text);
  }
  // The move decided is not a change of site, no going word, or a phone number in the text: the reply is the site help of before.
  for (const [text, over] of [["how do I open the PathLynks career library?", { move: "answer" }], ["how do I open the PathLynks career library?", { move: "open_page", searchText: "career library" }],
    ["what is PathLynks?", {}], ["take me to PathLynks, my number is 98765 43210", {}]] as const) {
    const out = await visitor(text, { ...deciding(switching(over as Partial<DecideOutput>)), guestPrivacyJudge: siteHelpJudge }, { publicPartner: vy });
    assert.doesNotMatch(out.response.message ?? "", /does not move there/, text);
    assert.match(out.response.message ?? "", /PathLynks/, text);
  }
  // The judge masked something in it: the raw text goes to no further model.
  const asked: unknown[] = [];
  const watching = deciding(switching(), asked);
  for (const masked of ["[name] says take me back to PathLynks", ""]) { // an empty mask is no answer about the text, so it counts as masked
    const masking = { provider: { ...siteHelpJudge.provider, generate: async <T,>(): Promise<T> => ({ verdict: "site_help", masked, reason: "masked_name" }) as T } };
    const out = await visitor("Kavya says take me back to PathLynks", { ...watching, guestPrivacyJudge: masking }, { publicPartner: vy });
    assert.deepEqual(asked, [], masked);
    assert.doesNotMatch(out.response.message ?? "", /does not move there/, masked);
  }
  // The safety screen holds this reply too: nothing is offered when it says "possible".
  const screened = await visitor("take me back to PathLynks", { ...deciding(switching()), guestPrivacyJudge: siteHelpJudge, safetyScreen: { anonymous: "no_source", provider: {
    kind: "mock", model: "synthetic", generate: async <T,>() => ({ severity: "high", likelyBenign: false, rationale: "test" } as T) } } }, { publicPartner: vy });
  assert.equal(screened.response.ui, undefined);
  assert.doesNotMatch(screened.response.message ?? "", /does not move there/);
});

test("switch site: the plain 'back to' words need no model, on both sites", () => {
  for (const lead of ["take me back to ", "go back to ", "switch back to ", "please take me back to "]) {
    assert.deepEqual(portalJourney(vy, `${lead}PathLynks.`), { kind: "switch", destination: "pl_dashboard", read: false }, lead);
    assert.deepEqual(portalJourney(pl, `${lead}Vidysea`), { kind: "switch", destination: "vy_dashboard", read: false }, lead);
    assert.equal(portalJourney(vy, `${lead}Vidysea`), undefined, lead);
  }
  assert.equal(portalJourney(vy, "take me back to PathLynks and delete my list"), undefined);
});
