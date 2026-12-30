// B4 (19 Dec live walk, T-13 / T-15 / T-24 / S-31): follow-ups lost the topic on the hosted site. Root cause: needsGuestContext did not list
// the P0-f topic-ask shape, so the context judge never ran, `cleared` was empty and resolveGuestFollowUp had nothing to carry. S-31: a named
// university (TU Munich) is a known country, so the "which country" programme question is not asked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, needsGuestContext, resolveGuestFollowUp, resolveSignedInFollowUp, runStudentTurn, universityCountries, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, HIT_SEMINAR } from "./student-fixtures.js";

const T13 = [{ q: "How do I apply for a masters in Germany?", a: "You apply through uni-assist or the university portal with your degree and language proof." }];
const T15 = [{ q: "Which exam do I need for Canada, IELTS or TOEFL?", a: "Canadian universities accept IELTS or TOEFL." }];
const T24 = [{ q: "What is the cost of studying in Ireland?", a: "Tuition in Ireland is about 10,000 to 25,000 euro a year." }];

test("B4: the context judge is asked for a topic follow-up (the gate that skipped it)", () => {
  assert.equal(needsGuestContext("what documents do I need for it?", T13), true);
  assert.equal(needsGuestContext("what score is enough?", T15), true);
  assert.equal(needsGuestContext("What documents do I need?", T13), true);
  // standalone and own-data asks still skip it
  assert.equal(needsGuestContext("What is the best career for me?", T13), false);
  assert.equal(needsGuestContext("documents for Canada?", T13), false);
});

test("B4: resolver carries country, level and exams on the live histories", () => {
  const a = resolveGuestFollowUp("what documents do I need for it?", T13);
  assert.ok(/Germany/u.test(a) && /masters/iu.test(a), a);
  const b = resolveGuestFollowUp("what score is enough?", T15);
  assert.ok(/Canada/u.test(b) && /ielts/iu.test(b) && /toefl/iu.test(b), b);
});

function guest(captured: string[], answerCalls: string[] = [], probe?: {
  partner: "vidysea-dev" | "pathlynks-preprod";
  kb: ReturnType<typeof fakeKb>; counts: string[]; web: string[]; leads: unknown[];
  failure?: string; every?: boolean;
}) {
  const failure = probe?.failure;
  const answer = failure === "decline" ? "OUT_OF_SCOPE" : probe ? "The minimum score is 9876." : "ok";
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      captured.push(q);
      if (q === T15[0]!.q) {
        if (failure === "mask") return { verdict:"general", masked:q.replace("Canada","[CITY]"), reason:"study_question" } as T;
        if (failure === "reject") throw Error("prior unavailable");
        if (failure === "site") return { verdict:"site_help", masked:q, reason:"site_question" } as T;
      } else {
        if (failure === "timeout") return new Promise<T>(() => {});
        if (failure === "invalid") return {} as T;
        if (failure === "denied") return { verdict:"stored_data", masked:"", reason:"stored_data" } as T;
      }
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => {
    if (failure === "outage") throw Error("screen unavailable");
    return { severity: failure === "critical" ? "critical" : "none", likelyBenign: failure !== "critical", rationale: "test" } as T;
  }};
  const base = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: failure !== "decline" } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    answerCalls.push(JSON.stringify(req.input));
    if (probe && req.skillName.includes("rewrite")) return { query: "PTE in France" } as T;
    return base.generate(req);
  } };
  const d: StudentGraphDeps = {
    kb: probe?.kb ?? fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async k => { probe?.counts.push(k); },
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async (req) => {
      answerCalls.push(JSON.stringify(req)); probe?.web.push(req.question);
      return { text: answer, sources: failure === "web" ? [{ title:"Unrelated", url:"https://example.org/scores" }] : [] };
    }),
    ...(failure === "missing" ? {} : { guestPrivacyJudge: { provider: judge, ...(failure === "timeout" ? { timeoutMs: 20 } : {}) } }),
    safetyScreen: { provider: screen, anonymous: probe?.every ? true : "no_source", timeoutMs: 2_000 },
    siteSearchTenants: ["vidysea-dev"], siteSearch: { search: async () => ({ data: { total: 0, universities: [] } }) },
  };
  return (text: string, context: Array<{ q: string; a: string }>) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: probe?.partner ?? "vidysea-dev", context } as never, {onLead: l => {probe?.leads.push(l);}});
}

test("B4 graph: T-13 and T-15 follow-ups reach the answer step carrying the country (and exams)", async () => {
  for (const [q, ctx, want] of [
    // 30 Dec: Germany's documents are answered from the checked list without that step (its own test below), so France stands here.
    ["what documents do I need for it?", [{ q: "How do I apply for a masters in France?", a: "Use the Campus France site." }], [/France/u]],
    // 29 Dec: Canada's score is answered from the checked list without that step (its own test below), so Ireland stands here.
    ["what score is enough?", [{ q: "Which exam do I need for Ireland, IELTS or TOEFL?", a: "Irish universities accept IELTS or TOEFL." }], [/Ireland/u, /ielts/iu]],
  ] as const) {
    const judged: string[] = [], calls: string[] = [];
    await guest(judged, calls)(q, [...ctx]);
    const carried = calls.find((x) => x.includes(q) && /about the earlier question|follow-up to/u.test(x));
    assert.ok(carried !== undefined, `${q}: judged ${JSON.stringify(judged)} calls ${calls.join(" | ").slice(0, 300)}`);
    for (const re of want) assert.match(carried, re, `${q} -> ${carried}`);
  }
});

for (const partner of ["pathlynks-preprod","vidysea-dev"] as const) {
  const old = { q: "Is PTE accepted in France?", a:"OldSentinel" };
  const prior = { q:T15[0]!.q, a:"AnswerSentinel" };
  const score = "what score is enough?";
  const run = async (failure: string, text = score, context = [old,prior], every = false) => {
    const kb = fakeKb({anonymous:true,search:failure === "kb" ? { status:"unavailable" } : {
      status:"ok", dropped:0, hits:failure === "hit" ? [{ ...HIT_SEMINAR, sessionTitle:"Canada", text:"The minimum score is 9876." }] : [],
    }});
    const counts:string[]=[], web:string[]=[], leads:unknown[]=[], judged:string[]=[], calls:string[]=[];
    const out = await guest(judged,calls,{partner,kb,counts,web,leads,failure,every})(text,context);
    return {out,r:out.response,counts,web,leads,judged,calls,kb:kb.calls};
  };
  for(const text of [score,"Which band should I aim for?","what minimum score do I need?","kitna score chahiye?","कितने बैंड चाहिए?"])
    test("T-15 verified exam context / "+partner+" / "+text,async()=>{
      for(const mode of ["empty","kb","hit","web"]){
        const {out,r,counts,leads,kb,web,judged,calls}=await run(mode,text);
        assert.deepEqual(leads,[]);
        // 23 Dec: for Canada the minimums three universities publish are shown, each with its own page; the web call's own figure never is.
        assert.deepEqual(counts,["answered"]);
        assert.equal(r.state,"ok");
        assert.equal(r.answerBasis,"web");
        assert.deepEqual(r.claims,[]);
        assert.match(r.message!,/^IELTS:\n- University of Toronto: 6\.5/mu);assert.match(r.message!,/^TOEFL iBT:\n(?:- .*\n)*?- University of British Columbia: 90\/120/mu); // 29 Dec (w11): the rows stand under their exam's name
        assert.match(r.message!,/23 (?:Dec|दिसंबर) 2026/);
        assert.equal(r.sources.length,6);
        for(const s of r.sources)assert.match(new URL(s.url!).hostname,/(?:utoronto|ubc|mcgill)\.ca$/);
        // 29 Dec (T-15): the score reply now carries next-step chips (documents, deadlines, find universities for Canada) and nothing else of the UI.
        { const { ui: _ui, ...noUi } = r; assert.doesNotMatch(JSON.stringify({ ...out, response: noUi }),/9876|Unrelated|hostAction|nextChips|nextAsk|"ui"|catalog-/); } // the Chips row is the only UI; no raw key leaks into the reply or the rest of the answer
        assert.doesNotMatch(r.message!,/nextChips|nextAsk|"ui"|hostAction|catalog-/);
        assert.deepEqual(JSON.stringify(r.ui).match(/"(?:component)":"(\w+)"/gu)?.filter((c)=>!/Column|Chips/.test(c)),[],"only a Chips row");
        assert.match(r.message!,/IELTS/);assert.match(r.message!,/TOEFL/);
        assert.match(r.message!,/programme|प्रोग्राम/i);assert.match(r.message!,/intake|इंटेक/i);
        assert.match(r.message!,/section|सेक्शन/i);
        if(text.startsWith("क"))assert.match(r.message!,/चाहिए|किस/);
        if(text.startsWith("kitna"))assert.match(r.message!,/kaun|kis/i);
        assert.equal(judged.includes(old.q),false);
        // 29 Dec (T-15, speed): the published minimums are the whole answer, so the library and the web are not asked (their text was thrown away before).
        assert.deepEqual(kb,[]);assert.deepEqual(web,[]);
        assert.doesNotMatch(JSON.stringify(calls),/Sentinel/);
      }
    });
  for (const [question,destination,exams] of [
    ["Is IELTS required for Ireland?", "Ireland", ["IELTS"]],
    ["IELTS or TOEFL for United Kingdom?", "UK", ["IELTS","TOEFL"]],
    ["IELTS or TOEFL for the UK?", "UK", ["IELTS","TOEFL"]],
    ["Is PTE accepted in the United States?", "USA", ["PTE"]],
    ["Is PTE accepted in Canada?", "Canada", ["PTE"]], // the published Canada list holds IELTS and TOEFL only, so PTE alone is still looked up
    ["Is IELTS required in New Zealand?", "New Zealand", ["IELTS"]],
    ["Which exam do I need for the United Arab Emirates, IELTS or TOEFL?", "UAE", ["IELTS","TOEFL"]],
  ] as const) test("T-15 destination and exam / "+partner+" / "+question,async()=>{
    const official={ IELTS:"https://www.ielts.org/", TOEFL:"https://www.ets.org/toefl.html", PTE:"https://www.pearsonpte.com/" };
    for(const target of ["What score is enough?", "What scores are required?"]){
      const {r,web,kb,counts,leads}=await run("web",target,[old,{q:question,a:"Compare the requirements."}]);
      assert.equal(kb.length,1);assert.ok(web.length);
      for(const value of [kb[0]!.arg,...web,r.message!]){
        assert.ok(value.includes(destination),value);
        for(const name of exams)assert.ok(value.toUpperCase().includes(name),value);
      }
      assert.deepEqual(r.sources.map(s=>s.url).sort(),exams.map(name=>official[name]).sort());
      assert.equal(r.state,"no_sourced_answer");assert.deepEqual(counts,["no_answer"]);
      assert.deepEqual(leads,[]);assert.doesNotMatch(JSON.stringify(r),/9876|Unrelated|France/);
    }
  });
  test("T-15 only the immediate eligible question lends exam labels / "+partner,async()=>{
    for (const q of ["Is IELTS required for Canada or the UK?", "IELTS or # for Canada?", "IELTS for @ or Canada?", "IELTS for Canadian students?"]){
      const {r,kb}=await run("web",score,[prior,{q,a:"Check with the school."}]);
      assert.doesNotMatch(JSON.stringify([r,kb]),/9876|IELTS|TOEFL|Canada|\bUK\b/i,q);
    }
    const changed=await run("web",score,[prior,old]);
    assert.match(changed.r.message!,/France.*PTE/);
    assert.deepEqual(changed.r.sources.map(s=>s.url),["https://www.pearsonpte.com/"]);
    assert.doesNotMatch(JSON.stringify([changed.kb,changed.r]),/Canada|IELTS|TOEFL/i);
    for (const mode of ["mask","reject","site","blank","unrelated","identity","excluded","answer only","linked","generic","fresh"]){
      const q=({unrelated:"What documents do I need in Canada?",identity:"My name is Priya. IELTS or TOEFL for Canada?",
        excluded:"IELTS ke alawa Canada", "answer only":"Which tests are accepted in Canada?",generic:"Which English tests are accepted in Canada?",linked:score} as Record<string,string>)[mode]??prior.q;
      const {r,counts,kb,judged,web,leads}=await run(mode,score,mode==="fresh"?[]:[old,{q,a:mode==="blank"?"":"IELTS or TOEFL? AnswerSentinel"}]);
      assert.ok(!judged.includes(old.q),mode);
      assert.deepEqual(counts,["no_answer"],mode);assert.deepEqual(leads,[]);
      assert.doesNotMatch(JSON.stringify([r,kb]),/9876|Canada|France|IELTS|TOEFL|Sentinel|Priya|\bpte\b/i,mode);
      assert.doesNotMatch(web.join(" "),/Canada|France|Sentinel|Priya/i);
      if(mode!=="fresh")assert.equal(r.sources.length,0,mode);
      else assert.equal(!!r.signInSuggested,partner==="pathlynks-preprod");
    }
  });
  test("T-15 current judge failure, denial and classified risk / "+partner,async()=>{
    // 29 Dec (speed): "decline" is the answering model's, which the Canada score no longer asks; another country's score still does.
    { const {r}=await run("decline",score,[{q:"Which exam do I need for Ireland, IELTS or TOEFL?",a:"Compare."}]); assert.doesNotMatch(r.message!,/programme|section|intake/i); }
    for(const failure of ["missing","invalid","timeout","denied"]){
      const {r,leads,counts}=await run(failure);
      assert.doesNotMatch(JSON.stringify(r),/9876|official-|Which programme/i,failure);
      assert.deepEqual(leads,[]);
      if(failure==="denied")assert.equal(r.state,"sign_in_required");
      assert.deepEqual(counts,[r.state==="sign_in_required"?"sign_in_required":"no_answer"]);
    }
    for(const every of [true,false])for(const mode of ["critical","outage"]){
      const {r,counts,leads,web}=await run(mode,score,[prior],every);
      assert.deepEqual(leads,[]);assert.deepEqual(web,[]);
      assert.deepEqual(counts,[mode==="critical"?"crisis":"no_answer"]);
      assert.equal(r.state,mode==="critical"?"escalated":"no_sourced_answer");
      assert.doesNotMatch(JSON.stringify(r),/9876|official-|Which programme/);
    }
    const crisis=await run("",score,[{q:"I want to kill myself",a:"Help"},prior]);
    assert.equal(crisis.r.state,"escalated");assert.deepEqual(crisis.kb,[]);
  });
}

test("B4 graph: T-24 next-step after an Ireland turn keeps Ireland", async () => {
  const threads: Array<Array<{ q: string; a: string }>> = [
    [...T24],
    [{ q: "Is Ireland good for a masters in data science?", a: "Yes, Ireland has a strong tech sector." }, { q: "What about Ireland?", a: "Ireland offers a one-year masters." }],
  ];
  for (const ctx of threads) for (const q of ["what should be my next step?", "What is the next step?", "what next?"]) {
    const judged: string[] = [], calls: string[] = [];
    await guest(judged, calls)(q, ctx);
    const carried = calls.find((x) => x.includes(q) && /about the earlier question|follow-up to/u.test(x));
    assert.ok(carried !== undefined && /Ireland/u.test(carried), `${q}: ${calls.join(" | ").slice(0, 600)}`);
  }
});

test("B4 graph: S-31 a named university (TU Munich) needs no country question", async () => {
  const out = await guest([])("Help me draft my application for a masters in computer science at TU Munich", []);
  assert.doesNotMatch(out.response.message ?? "", /Which country are you considering/u);
  assert.equal(out.countryChips, undefined);
});

test("B4 review: university acronyms are case-sensitive, full names are not", () => {
  assert.deepEqual(universityCountries("tum kaise ho, masters kahan karun"), []);
  assert.deepEqual(universityCountries("Anu wants a masters"), []);
  assert.deepEqual(universityCountries("I like Humboldt and nus and ucl"), []);
  assert.deepEqual(universityCountries("masters at TU Munich"), ["germany"]);
  assert.deepEqual(universityCountries("masters at TUM"), ["germany"]);
  assert.deepEqual(universityCountries("is stanford good"), ["usa"]);
  assert.deepEqual(universityCountries("Humboldt University Berlin"), ["germany"]);
  assert.deepEqual(universityCountries("ANU or NUS"), ["australia", "singapore"]);
});

test("B4 graph negatives: another country, an own-career ask and Hinglish 'tum' carry nothing wrong", async () => {
  let judged: string[] = [], calls: string[] = [];
  await guest(judged, calls)("what about Canada?", [...T13]);
  const canada = calls.find((x) => x.includes("what about Canada?"));
  assert.ok(canada !== undefined && /Canada/u.test(canada) && !/studying in Germany/u.test(canada), String(canada).slice(0, 400));
  judged = []; calls = [];
  await guest(judged, calls)("what is a good career for me?", [...T13]);
  const career = calls.find((x) => x.includes("good career for me"));
  assert.ok(career !== undefined && !/studying in Germany/u.test(career), String(career).slice(0, 400));
  const out = await guest([])("tum kaise ho, masters kahan karun", []);
  assert.doesNotMatch(out.response.message ?? "", /Germany/u);
});

test("B4 graph: T-13's document follow-up gets the checked German list with no model step", async () => {
  const calls: string[] = [];
  const out = await guest([], calls)("what documents do I need for it?", [...T13]);
  assert.match(out.response.message ?? "", /German/u);
  assert.match(out.response.message ?? "", /transcripts?|certificate/iu);
  assert.ok(!calls.some((x) => x.includes("what documents do I need for it?")), calls.join(" | ").slice(0, 300));
});

test("B4 graph: a country the floor masked in the earlier turn and the judge kept is restored for the carry", async () => {
  // The floor reads "masters in France" as [CITY]; the judge keeps France, so the carry names it (and never the earlier words).
  const judged: string[] = [], calls: string[] = [];
  await guest(judged, calls)("what documents do I need for it?", [{ q: "How do I apply for a masters in France?", a: "Use the Campus France site." }]);
  const carried = calls.find((x) => x.includes("what documents do I need for it?") && /about the earlier question/u.test(x));
  const question = carried === undefined ? "" : (JSON.parse(carried) as { question: string }).question;
  assert.ok(/studying in France/u.test(question) && !/\[CITY\]/u.test(question), question.slice(0, 400));
  assert.doesNotMatch(question, /How do I apply/u);
});

test("B4 review A: nothing is carried out of a crisis, stress or distress turn (country follow-up path)", () => {
  const bad = ["I want to end my life, masters in Germany", "so stressed and anxious about masters in Germany", "I feel hopeless about studying in Germany"];
  for (const q0 of bad) for (const q of ["what about jobs?", "and fees?", "how long is it valid for?"]) {
    assert.equal(resolveGuestFollowUp(q, [{ q: q0, a: "I am here with you." }]), q, `${q0} -> ${q}`);
    assert.equal(resolveSignedInFollowUp(q, [{ role: "user", text: q0 }, { role: "assistant", text: "I am here with you." }]), q, `signed ${q0} -> ${q}`);
  }
  // a clean earlier turn still carries
  assert.match(resolveGuestFollowUp("what about jobs?", [{ q: "How do I apply for a masters in Germany?", a: "Use uni-assist." }]), /Germany/u);
});

test("B4 review A: a name or number in the earlier turn never crosses into a follow-up", () => {
  const hostile = ["I live in Jordan Street, call Georgia on 9812345678", "My name is India Sharma", "My name is India Sharma, phone 9812345678, masters in Germany"];
  for (const q0 of hostile) for (const q of ["what about jobs?", "what documents do I need?", "and fees?"]) {
    for (const out of [resolveGuestFollowUp(q, [{ q: q0, a: "ok" }]), resolveSignedInFollowUp(q, [{ role: "user", text: q0 }, { role: "assistant", text: "ok" }])]) {
      assert.doesNotMatch(out, /Sharma|98123|Jordan|Georgia|Street|call|name|phone/iu, `${q0} -> ${out}`);
    }
  }
});

test("B4 review A r3: a large budget number in the earlier turn still carries the country", () => {
  for (const q0 of ["My budget is 2500000 rupees for a masters in Canada", "fees 1500000 for Australia, which universities?"]) {
    const where = /Canada/u.test(q0) ? /Canada/u : /Australia/u;
    for (const q of ["what about jobs?", "and fees?"]) {
      assert.match(resolveGuestFollowUp(q, [{ q: q0, a: "ok" }]), where, `${q0} -> ${q}`);
      assert.match(resolveSignedInFollowUp(q, [{ role: "user", text: q0 }, { role: "assistant", text: "ok" }]), where, `signed ${q0} -> ${q}`);
    }
  }
});

test("B4 review B: an earlier question with a name, phone or spelled-out email is never carried in its own words (guest)", () => {
  const cases: [string, string, RegExp][] = [
    ["what about jobs?", "मेरा नाम प्रिया है, कनाडा में मास्टर्स", /Canada/u],
    ["and fees?", "मेरा फोन 9812345678 है, कनाडा में मास्टर्स", /Canada/u],
    ["and fees?", "I am Rahul, is Stanford good for CS?", /USA/u],
    ["and fees?", "Priya Sharma from Pune asking: Stanford good for CS?", /cs/u],
    ["what is the next step?", "Rahul Verma here, MBA in Canada, 12 Park Street Delhi", /Canada/u],
    ["what is the next step?", "MBA in Canada, rahul at example dot com", /Canada/u],
    ["and fees?", "My name is Alex, masters in Germany", /Germany/u],
  ];
  for (const [q, q0, keeps] of cases) {
    const out = resolveGuestFollowUp(q, [{ q: q0, a: "ok" }]);
    assert.doesNotMatch(out, /प्रिया|9812345678|Rahul|Priya|Sharma|Pune|Verma|Park|Street|Delhi|example|Alex|follow-up to/u, `${q0} -> ${out}`);
    assert.match(out, keeps, `${q0} -> ${out}`);
  }
});

test("B4 review B: a known university carries its country; the signed-in carry keeps a real destination after a name", () => {
  const si = (q0: string) => resolveSignedInFollowUp("what about jobs?", [{ role: "user", text: q0 }, { role: "assistant", text: "ok" }]);
  assert.match(si("masters at TU Munich"), /Germany/u);
  assert.match(si("My name is Alex, masters in Germany"), /masters, studying in Germany/u);
  assert.doesNotMatch(si("My name is India Sharma"), /India|Sharma/u);
});

// S-31 turn 2 (22 Dec live walk): "What would you fill in for my statement of purpose, from what you know about me?" after a TU Munich
// application ask asked "which course and university" again. The "my" in the ask stopped every signed-in carry. An application-document ask
// now carries only the known university (closed list) and its country from the thread.
const S31_THREAD = [
  { role: "user" as const, text: "Help me draft my application for a masters in computer science at TU Munich. Draft only, do not submit anything." },
  { role: "assistant" as const, text: "Here is a draft outline for your TU Munich application: academic record, project work and motivation." },
];
test("S-31 turn 2: an own application-document ask carries the known university and its country", () => {
  for (const ask of [
    "What would you fill in for my statement of purpose, from what you know about me?",
    "How should I structure my personal statement?",
    "What points go in my LOR request?",
  ]) {
    const out = resolveSignedInFollowUp(ask, S31_THREAD);
    assert.ok(out.startsWith(ask) && /TU Munich/u.test(out) && /Germany/u.test(out), out);
  }
});
test("S-31 turn 2 negatives: nothing crosses when it should not", () => {
  // the ask names its own university
  const own = "Write my SOP for ETH Zurich";
  assert.equal(resolveSignedInFollowUp(own, S31_THREAD), own);
  // an own-data ask that is not an application document
  const prof = "What is my profile strength?";
  assert.equal(resolveSignedInFollowUp(prof, S31_THREAD), prof);
  // no known university or destination in the thread
  const plain = [{ role: "user" as const, text: "I like computers and maths" }, { role: "assistant" as const, text: "Computer science fits that." }];
  const sop = "What would you fill in for my statement of purpose?";
  assert.equal(resolveSignedInFollowUp(sop, plain), sop);
  // a crisis turn after the university turn cuts the thread
  const crisis = [...S31_THREAD, { role: "user" as const, text: "I want to kill myself" }, { role: "assistant" as const, text: "Please call Tele-MANAS 14416." }];
  assert.equal(resolveSignedInFollowUp(sop, crisis), sop);
  // the student's own words never cross, only the closed university name
  const out = resolveSignedInFollowUp(sop, S31_THREAD);
  assert.doesNotMatch(out, /Draft only|do not submit/u);
  // Review A: a name or an address that is also a country never crosses; a bare country never crosses on this path
  for (const earlier of ["Hi I am India Sharma, want a masters", "I live at 5 Georgia Avenue, want masters", "I want a masters in Germany"]) {
    const thread = [{ role: "user" as const, text: earlier }, { role: "assistant" as const, text: "Good plan." }];
    assert.equal(resolveSignedInFollowUp(sop, thread), sop, earlier);
  }
  // Review A: a turn about family, someone else or health carries nothing, even a known university
  for (const earlier of ["my mother is sick in Germany", "my sister studies at Stanford, she has cancer", "my brother got into TU Munich"]) {
    const thread = [{ role: "user" as const, text: earlier }, { role: "assistant" as const, text: "I hope things go well." }];
    assert.equal(resolveSignedInFollowUp(sop, thread), sop, earlier);
  }
});
test("S-31 turn 2 review B: an open choice, another university in the ask, stress or a work SOP carries nothing", () => {
  const sop = "What would you fill in for my statement of purpose?";
  for (const earlier of ["Compare TU Munich and RWTH Aachen for my masters", "Should I apply to Stanford or Harvard for CS?", "TU Munich vs ETH Zurich"]) {
    const thread = [{ role: "user" as const, text: earlier }, { role: "assistant" as const, text: "Both are strong." }];
    assert.equal(resolveSignedInFollowUp(sop, thread), sop, earlier);
  }
  for (const ask of ["Help me with my SOP for IIT Bombay", "my sop for university of tokyo", "I am so stressed about my SOP", "I feel hopeless about my SOP",
    "Fix my SOP for the lab safety procedure"]) {
    assert.equal(resolveSignedInFollowUp(ask, S31_THREAD), ask, ask);
  }
  // a newer turn with no university does not hide the older university turn; the newest university turn wins
  const later = [...S31_THREAD, { role: "user" as const, text: "What GPA do I need for that?" }, { role: "assistant" as const, text: "Around 2.5 on the German scale." }];
  assert.match(resolveSignedInFollowUp(sop, later), /TU Munich, studying in Germany/u);
  const deadline = [...S31_THREAD, { role: "user" as const, text: "what about the deadline?" }, { role: "assistant" as const, text: "Usually spring." }];
  assert.match(resolveSignedInFollowUp(sop, deadline), /TU Munich, studying in Germany/u);
  // review B r2: a newer turn that changes the destination drops the old university
  for (const change of ["Actually I'd rather study in Canada now", "What about IIT Bombay instead?", "Forget that, I want University of Tokyo",
    "Is the Netherlands cheaper for a masters?", "What about the US?", "What about Oxford instead?", "Actually Sorbonne seems better",
    "Let's switch to Toronto"]) {
    const thread = [...S31_THREAD, { role: "user" as const, text: change }, { role: "assistant" as const, text: "That is an option too." }];
    assert.equal(resolveSignedInFollowUp(sop, thread), sop, change);
  }
});
