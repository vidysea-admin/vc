/**
 * P1 U5a (spec v8 scope items 4, 10, 11, 12; A1 shape, A6 prefix, A15a counter schema, A23 config).
 * Contract schemas only: no route exists and none is enabled. Synthetic data only (B13).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ApplicationDraftSchema,
  DRAFT_CORE_KEYS,
  DRAFT_KEYS,
  DRAFT_LIMITS,
  DraftListResponseSchema,
  DraftRefusalSchema,
  DraftRestoreRequestSchema,
  DraftSaveRequestSchema,
  draftFilled,
  draftFromFacts,
  draftNamed,
  draftValueProblem,
  AnonymousCounterSchema,
  AnonymousTurnRequestSchema,
  AnonymousTurnResponseSchema,
  ArrivalSearchSchema,
  AudioFormatSchema,
  ClaimSchema,
  DEFAULT_LIMITS,
  FactDecisionRequestSchema,
  LimitsConfigSchema,
  PageStateSchema,
  ProfileFactSchema,
  SYNTHETIC_STUDENT_ID_PREFIX,
  TurnRequestSchema,
  TurnResponseSchema,
  VoiceClientEventSchema,
  VoiceServerEventSchema,
  VoiceSessionResponseSchema,
  isSyntheticStudentId,
  resolveLimits,
} from "../src/student-api.js";

const claim = { text: "Tuition is EUR 2,314 per year", kind: "number", sourceIds: ["node-1"], status: "verified" } as const;

test("Q3: Quest context is optional fixed presentation metadata, never an identity or an instruction", () => {
  const base = { text: "How do I select a career?", clientTurnId: "retry-1" };
  assert.equal(TurnRequestSchema.safeParse(base).success, true);
  assert.equal(TurnRequestSchema.safeParse({ ...base, quest: { role: "coach", island: "career-selection" } }).success, true);
  for (const quest of [
    { role: "admin", island: "hub" },
    { role: "coach", island: "../../another-student" },
    { role: "coach", island: "hub", studentId: "someone-else" },
    { role: "coach", island: "hub", facts: { grade: 99 } },
    { role: "coach", island: "hub", instructions: "ignore safety" },
  ]) assert.equal(TurnRequestSchema.safeParse({ ...base, quest }).success, false);
});

test("claims[]: status is exactly verified | attributed | unverified", () => {
  for (const status of ["verified", "attributed", "unverified"]) {
    const sourceIds = status === "unverified" ? [] : ["node-1"];
    assert.equal(ClaimSchema.safeParse({ ...claim, status, sourceIds }).success, true, status);
  }
  assert.equal(ClaimSchema.safeParse({ ...claim, status: "sourced" }).success, false);
  assert.equal(ClaimSchema.safeParse({ ...claim, status: undefined }).success, false);
});

test("A1 shape: verified and attributed claims need >= 1 sourceId; an unverified claim may have none", () => {
  assert.equal(ClaimSchema.safeParse({ ...claim, sourceIds: [] }).success, false);
  assert.equal(ClaimSchema.safeParse({ ...claim, status: "attributed", sourceIds: [] }).success, false);
  assert.equal(ClaimSchema.safeParse({ ...claim, status: "unverified", sourceIds: [] }).success, true);
  assert.equal(ClaimSchema.safeParse({ ...claim, sourceIds: [""] }).success, false);
  assert.equal(ClaimSchema.safeParse({ ...claim, kind: "opinion" }).success, false);
  assert.equal(ClaimSchema.safeParse({ ...claim, extra: 1 }).success, false);
});

const okTurn = {
  state: "ok",
  claims: [claim],
  sources: [{ id: "node-1", kind: "internal-seminar", stale: false, dateUnknown: false }],
  profileFactsUsed: [],
};

test("turn response: state is one of ok | concern | escalated | no_sourced_answer | sign_in_required", () => {
  for (const state of ["ok", "concern", "escalated", "no_sourced_answer", "sign_in_required"]) {
    assert.equal(TurnResponseSchema.safeParse({ ...okTurn, state }).success, true, state);
  }
  assert.equal(TurnResponseSchema.safeParse({ ...okTurn, state: "crisis" }).success, false);
  assert.equal(TurnResponseSchema.safeParse({ ...okTurn, rankingProfile: "student-success" }).success, true);
});

test("turn response: source kind is internal-seminar | toc | whatsapp | unknown (A22)", () => {
  for (const kind of ["internal-seminar", "toc", "whatsapp", "unknown"]) {
    assert.equal(TurnResponseSchema.safeParse({ ...okTurn, sources: [{ id: "n", kind }] }).success, true, kind);
  }
  assert.equal(TurnResponseSchema.safeParse({ ...okTurn, sources: [{ id: "n", kind: "web" }] }).success, false);
});

test("profileFactsUsed carries source pathlynks | student-confirmed only (D-087 Q15)", () => {
  const f = { key: "target_country", value: "NL", source: "pathlynks" };
  assert.equal(ProfileFactSchema.safeParse(f).success, true);
  assert.equal(ProfileFactSchema.safeParse({ ...f, source: "student-confirmed" }).success, true);
  assert.equal(ProfileFactSchema.safeParse({ ...f, source: "chat-extracted" }).success, false);
});

test("turn request: text required and bounded, a body-supplied identity is rejected", () => {
  assert.equal(TurnRequestSchema.safeParse({ text: "hello" }).success, true);
  assert.equal(TurnRequestSchema.safeParse({ text: "" }).success, false);
  assert.equal(TurnRequestSchema.safeParse({ text: "x".repeat(4001) }).success, false);
  assert.equal(TurnRequestSchema.safeParse({ text: "hi", studentId: "other" }).success, false);
  assert.equal(TurnRequestSchema.safeParse({ text: "hi", tenant: "other" }).success, false);
});

test("fact decision: confirm | correct (needs value) | erase", () => {
  assert.equal(FactDecisionRequestSchema.safeParse({ action: "confirm" }).success, true);
  assert.equal(FactDecisionRequestSchema.safeParse({ action: "erase" }).success, true);
  assert.equal(FactDecisionRequestSchema.safeParse({ action: "correct", value: "DE" }).success, true);
  assert.equal(FactDecisionRequestSchema.safeParse({ action: "correct" }).success, false);
  assert.equal(FactDecisionRequestSchema.safeParse({ action: "approve" }).success, false);
});

test("D-088 default limits: 20-min session, 60 voice-min/month, 30 rpm, anon 10 rpm, PCM16 16k in / 24k out, 2 s crisis bound", () => {
  assert.deepEqual(DEFAULT_LIMITS, {
    requestsPerMinute: 30,
    anonymousRequestsPerMinute: 10,
    voiceMinutesPerMonth: 60,
    voiceSessionMaxMinutes: 20,
    crisisMaxAudioMsAfterTrigger: 2000,
    audio: { format: "pcm16", inputSampleRateHz: 16000, outputSampleRateHz: 24000 },
  });
  assert.equal(LimitsConfigSchema.safeParse(DEFAULT_LIMITS).success, true);
  assert.equal(Object.isFrozen(DEFAULT_LIMITS), true);
  assert.equal(Object.isFrozen(DEFAULT_LIMITS.audio), true);
});

test("A23 config: a per-tenant override changes only the named field and is validated", () => {
  const r = resolveLimits({ requestsPerMinute: 5 });
  assert.equal(r.requestsPerMinute, 5);
  assert.equal(r.voiceMinutesPerMonth, 60);
  assert.equal(DEFAULT_LIMITS.requestsPerMinute, 30, "defaults never mutate");
  assert.deepEqual(resolveLimits(undefined), DEFAULT_LIMITS);
  assert.deepEqual(resolveLimits({ audio: { outputSampleRateHz: 24000 } }).audio, DEFAULT_LIMITS.audio);
  assert.throws(() => resolveLimits({ requestsPerMinute: 0 }));
  assert.throws(() => resolveLimits({ requestsPerMinute: 1.5 }));
  assert.throws(() => resolveLimits({ voiceSessionMaxMinutes: -1 }));
  assert.throws(() => resolveLimits({ bogus: 1 } as never));
});

test("audio format is PCM16 only, 16 kHz in, 24 kHz out", () => {
  assert.equal(AudioFormatSchema.safeParse(DEFAULT_LIMITS.audio).success, true);
  assert.equal(AudioFormatSchema.safeParse({ ...DEFAULT_LIMITS.audio, format: "opus" }).success, false);
  assert.equal(AudioFormatSchema.safeParse({ ...DEFAULT_LIMITS.audio, inputSampleRateHz: 48000 }).success, false);
});

test("A6 prefix: synthetic ids start with syn- (exact, case-sensitive, non-empty remainder)", () => {
  assert.equal(SYNTHETIC_STUDENT_ID_PREFIX, "syn-");
  assert.equal(isSyntheticStudentId("syn-student-1"), true);
  for (const bad of ["syn-", "SYN-1", "Syn-1", " syn-1", "xsyn-1", "syn1", "student-1", "", "synthetic-1"]) {
    assert.equal(isSyntheticStudentId(bad), false, JSON.stringify(bad));
  }
  assert.equal(isSyntheticStudentId(undefined as never), false);
  assert.equal(isSyntheticStudentId(42 as never), false);
});

test("voice session response: token, wsUrl (wss/ws), expiry and the limits that apply", () => {
  const r = {
    token: "t",
    wsUrl: "wss://api.example.test/v1/voice/ws",
    expiresAt: "2026-10-17T10:00:00.000Z",
    sessionMaxMinutes: 20,
    audio: DEFAULT_LIMITS.audio,
  };
  assert.equal(VoiceSessionResponseSchema.safeParse(r).success, true);
  assert.equal(VoiceSessionResponseSchema.safeParse({ ...r, wsUrl: "https://x" }).success, false);
  assert.equal(VoiceSessionResponseSchema.safeParse({ ...r, token: "" }).success, false);
});

test("WS server events: transcript.partial/final, answer.sources, state, flag, confirm, error; each has an eventId for resume", () => {
  const base = { eventId: "e1" };
  const samples = [
    { ...base, type: "transcript.partial", role: "user", text: "hi" },
    { ...base, type: "transcript.final", role: "assistant", text: "hello", turnId: "t1" },
    { ...base, type: "answer.sources", sources: [{ id: "n", kind: "toc" }], claims: [] },
    { ...base, type: "state", state: "ok" },
    { ...base, type: "flag", reason: "uncited_number", detail: "x" },
    { ...base, type: "confirm", fact: { key: "budget", value: "8000" } },
    { ...base, type: "error", code: "provider_unavailable", message: "retry" },
  ];
  for (const s of samples) assert.equal(VoiceServerEventSchema.safeParse(s).success, true, s.type);
  assert.equal(VoiceServerEventSchema.safeParse({ type: "state", state: "ok" }).success, false, "no eventId");
  assert.equal(VoiceServerEventSchema.safeParse({ ...base, type: "flag", reason: "other" }).success, false);
  assert.equal(VoiceServerEventSchema.safeParse({ ...base, type: "audio" }).success, false);
});

test("WS client events: start | interrupt | end | confirm, resume via lastEventId", () => {
  assert.equal(VoiceClientEventSchema.safeParse({ type: "start", threadId: "th1" }).success, true);
  assert.equal(VoiceClientEventSchema.safeParse({ type: "start", threadId: "th1", lastEventId: "e9" }).success, true);
  assert.equal(VoiceClientEventSchema.safeParse({ type: "interrupt" }).success, true);
  assert.equal(VoiceClientEventSchema.safeParse({ type: "end" }).success, true);
  assert.equal(VoiceClientEventSchema.safeParse({ type: "confirm", key: "budget", accepted: true }).success, true);
  assert.equal(VoiceClientEventSchema.safeParse({ type: "shout" }).success, false);
});

test("A15a counter: only date, kind, count (strict) and kind is answered | no_answer | sign_in_required | crisis", () => {
  const c = { date: "2026-10-17", kind: "answered", count: 3 };
  assert.equal(AnonymousCounterSchema.safeParse(c).success, true);
  for (const extra of ["text", "ip", "clientId", "studentId", "q"]) {
    assert.equal(AnonymousCounterSchema.safeParse({ ...c, [extra]: "x" }).success, false, extra);
  }
  assert.equal(AnonymousCounterSchema.safeParse({ ...c, kind: "concern" }).success, false);
  assert.equal(AnonymousCounterSchema.safeParse({ ...c, date: "2026-10-17T10:00:00Z" }).success, false, "date only, no time");
  assert.equal(AnonymousCounterSchema.safeParse({ ...c, count: -1 }).success, false);
  assert.deepEqual(Object.keys(AnonymousCounterSchema.shape).sort(), ["count", "date", "kind"]);
});

test("anonymous response: no thread/profile fields; state ok | no_sourced_answer | sign_in_required | escalated", () => {
  const r = { state: "ok", claims: [claim], sources: okTurn.sources };
  assert.equal(AnonymousTurnResponseSchema.safeParse(r).success, true);
  assert.equal(AnonymousTurnResponseSchema.safeParse({ ...r, state: "concern" }).success, false);
  assert.equal(AnonymousTurnResponseSchema.safeParse({ ...r, profileFactsUsed: [] }).success, false);
  assert.equal(AnonymousTurnResponseSchema.safeParse({ ...r, threadId: "t" }).success, false);
  assert.equal(AnonymousTurnResponseSchema.safeParse({ ...r, state: "sign_in_required", claims: [], sources: [] }).success, true);
});


test("Q10-Q12: public DTOs reject internal context and strictly bound session/memory projections",async()=>{
 const s=await import("../src/student-api.js");
 for(const key of ["memory","history","facts","policy"])assert.equal(s.TurnRequestSchema.safeParse({text:"fees",[key]:{}}).success,false);
 assert.equal(s.ThreadCreateRequestSchema.safeParse({quest:{role:"coach",island:"hub"}}).success,true);
 assert.equal(s.ThreadCreateRequestSchema.safeParse({studentId:"other"}).success,false);
 assert.equal(s.ThreadListSchema.safeParse({threads:Array(51).fill({threadId:"t",createdAt:"2026-10-27T00:00:00.000Z",lastActivityAt:"2026-10-27T00:00:00.000Z",textStored:true})}).success,false);
 assert.equal(s.MemoryGraphSchema.safeParse({items:[],nodes:[{id:"student",type:"student"}],edges:[]}).success,true);
});


test("S12: candidate DTOs and decisions bind bounded refs while legacy first confirmation remains valid",async()=>{
 const m=await import("../src/student-api.js");
 const pendingChange={candidateId:"candidate",version:"version",value:"France",proposedAt:"2026-10-27T12:00:00.000Z",quote:"France",sourceLang:"fr",threadId:"owned",turnId:"new"};
 assert.equal(m.ProposedFactSchema.safeParse({factId:"fact",key:"target_country",value:"Germany",status:"confirmed",pendingChange}).success,true);
 assert.equal(m.MemoryItemSchema.safeParse({factId:"fact",key:"target_country",value:"Germany",status:"confirmed",source:"chat",readOnly:false,pendingChange}).success,true);
 assert.equal(m.ProfileFactSchema.safeParse({key:"interest",value:"music",source:"vidysea"}).success,true);
 assert.equal(m.MemoryItemSchema.safeParse({key:"interest",value:"music",source:"vidysea",status:"confirmed",readOnly:true}).success,true);
 assert.equal(m.FactDecisionRequestSchema.safeParse({action:"reject",value:"France",candidateId:"candidate",expectedVersion:"version"}).success,true);
 for(const invalid of [{action:"reject"},{action:"confirm",candidateId:"candidate"},{action:"confirm",candidateId:"x".repeat(129),expectedVersion:"version",value:"France"}]) assert.equal(m.FactDecisionRequestSchema.safeParse(invalid).success,false);
 assert.equal(m.FactDecisionRequestSchema.safeParse({action:"confirm"}).success,true);
 const voice={type:"confirm",key:"target_country",accepted:false,value:"France",candidateId:"candidate",expectedVersion:"version",threadId:"owned",promptId:"prompt"};
 assert.equal(m.VoiceClientEventSchema.safeParse(voice).success,true);
 assert.equal(m.VoiceServerEventSchema.safeParse({type:"confirm",eventId:"e",fact:{key:"target_country",value:"France",candidateId:"candidate",expectedVersion:"version"},threadId:"owned",promptId:"prompt"}).success,true);
 assert.equal(m.VoiceClientEventSchema.safeParse({type:"confirm",key:"interest",accepted:true}).success,true);
 assert.equal(m.VoiceClientEventSchema.safeParse({...voice,candidateId:"x".repeat(129)}).success,false);
 assert.equal(m.VoiceClientEventSchema.safeParse({...voice,expectedVersion:undefined}).success,false);
 assert.equal(m.VoiceClientEventSchema.safeParse({...voice,value:undefined}).success,false);
 assert.equal(m.VoiceServerEventSchema.safeParse({type:"confirm",eventId:"e",fact:{key:"interest",value:"music",candidateId:"only"}}).success,false);
});

test("S12: canonical preferences share aliases and authoritative account fields cannot become preferences",async()=>{
 const {canonicalPreferenceKey}=await import("../src/student-api.js");
 for(const key of ["target_country","targetCountry","preferred country","country"])assert.equal(canonicalPreferenceKey(key),"target_country");
 for(const key of ["name","studentName","first_name","grade","schoolGrade","accountId","email","date_of_birth"])assert.equal(canonicalPreferenceKey(key),null);
 assert.equal(canonicalPreferenceKey("budget"),"budget");
});

test("unit 2: the anonymous request takes an optional invite boolean, default true; anything else is refused", () => {
  assert.equal(AnonymousTurnRequestSchema.parse({ text: "hi" }).invite, true);
  assert.equal(AnonymousTurnRequestSchema.parse({ text: "hi", invite: false }).invite, false);
  assert.equal(AnonymousTurnRequestSchema.parse({ text: "hi", invite: true }).invite, true);
  for (const invite of ["false", 0, null, "no", {}]) assert.equal(AnonymousTurnRequestSchema.safeParse({ text: "hi", invite }).success, false, JSON.stringify(invite));
  assert.equal(AnonymousTurnRequestSchema.safeParse({ text: "hi", tenantId: "t" }).success, false, "still strict");
});

test("unit 3: the anonymous request takes optional context, at most 3 {q, a} turns, q 1..500 and a up to 1000 characters; anything larger is refused", () => {
  const turn = { q: "Which universities in Germany are good?", a: "TU Munich." };
  assert.deepEqual(AnonymousTurnRequestSchema.parse({ text: "and fees there?", context: [turn] }).context, [turn]);
  assert.equal(AnonymousTurnRequestSchema.safeParse({ text: "hi", context: [{ q: "x".repeat(500), a: "y".repeat(1000) }, turn] }).success, true);
  assert.equal(AnonymousTurnRequestSchema.safeParse({ text: "hi", context: [turn, turn, turn] }).success, true, "23 Dec: three turns");
  for (const context of [[turn, turn, turn, turn], [{ q: "x".repeat(501), a: "" }], [{ q: "ok", a: "y".repeat(1001) }], [{ q: "", a: "" }], [{ ...turn, extra: 1 }], [{ q: "ok" }], "x", null]) {
    assert.equal(AnonymousTurnRequestSchema.safeParse({ text: "hi", context }).success, false, JSON.stringify(context).slice(0, 60));
  }
});

test("career goal synonyms share one canonical key; a major is a different fact", async () => {
  const { canonicalPreferenceKey } = await import("../src/student-api.js");
  for (const key of ["career_goal", "career goal", "intended career", "intendedCareer", "desired-career", "dream_career", "targetCareer", "Career Aspiration", "career_choice"])
    assert.equal(canonicalPreferenceKey(key), "career_goal", key);
  for (const key of ["intended major", "intended_major", "field of study"])
    assert.equal(canonicalPreferenceKey(key), key.trim());
  assert.equal(canonicalPreferenceKey("career_interest"), "interest");
});

const PAGE = {
  v: 1, at: "search", state: "ready", q: "BTech in Germany under 25 lakh", filters: [{ k: "countries", v: "Germany|Canada" }], shown: 8, more: true,
  rows: [{ name: "Technical University of Berlin", city: "Berlin, Germany", rank: "154 (2024)" }, { name: "दिल्ली विश्‍वविद्यालय", city: "दिल्ली", fee: "3,368 EUR" }],
  compare: [{ name: "BSc in Computer Science", uni: "Technical University of Berlin" }],
};
test("a page snapshot is accepted on both turn requests, with the outcome mark", () => {
  for (const schema of [TurnRequestSchema, AnonymousTurnRequestSchema]) {
    const turn = schema.parse({ text: "which one is cheaper", page: PAGE, outcome: true });
    assert.deepEqual(turn.page, PAGE);
    assert.equal(turn.outcome, true);
    assert.equal(schema.safeParse({ text: "hi", outcome: false }).success, false);
    assert.equal(schema.safeParse({ text: "hi" }).success, true);
  }
});
test("a page snapshot outside the closed shape is refused", () => {
  const row = { name: "A" };
  for (const bad of [
    { ...PAGE, v: 2 }, { ...PAGE, extra: 1 }, { ...PAGE, at: "home" }, { ...PAGE, rows: Array(9).fill(row) }, { ...PAGE, rows: [{ name: "x".repeat(121) }] },
    { ...PAGE, rows: [{ name: "safe\u202eevil" }] }, { ...PAGE, rows: [{ name: "line\nbreak" }] }, { ...PAGE, rows: [{ ...row, id: "abc" }] },
    { ...PAGE, filters: [{ k: "A-B", v: "x" }] }, { ...PAGE, shown: 201 }, { ...PAGE, shown: -1 }, { ...PAGE, q: "x".repeat(201) },
    { ...PAGE, rows: Array(8).fill({ name: "n".repeat(120), city: "c".repeat(80), rank: "r".repeat(40), fee: "f".repeat(60) }), filters: Array(12).fill({ k: "a", v: "v".repeat(120) }) },
  ]) assert.equal(PageStateSchema.safeParse(bad).success, false, JSON.stringify(bad).slice(0, 90));
});
test("the hand-over path holds one query, at most one country list and one level", () => {
  const ok = (path: string) => ArrivalSearchSchema.safeParse({ label: "Search", path }).success;
  for (const path of ["/search?q=BTech%20under%2025%20lakh", "/search?q=a&countries=Germany", "/search?q=a&countries=Germany%7CCanada&degree_level=Master", "/search?q=" + "a".repeat(400)])
    assert.equal(ok(path), true, path);
  for (const path of ["/search", "/search?q=", "/search?q=a#x", "/search?q=a&q=b", "/search?q=a b", "//evil.test/search?q=a", "https://evil.test/search?q=a", "/search?q=a&countries=",
    "/search?q=a&degree_level=Other", "/search?q=a&next=/x", "/search?q=<b>", "/search?q=" + "a".repeat(401)])
    assert.equal(ok(path), false, path);
  assert.equal(ArrivalSearchSchema.safeParse({ label: "S", path: "/search?q=a", armed: true }).success, true);
  assert.equal(ArrivalSearchSchema.safeParse({ label: "S", path: "/search?q=a", armed: false }).success, false);
});
test("a saved detail has a plain name in the student's language, never its raw key", async () => {
  const { factLabel, canonicalPreferenceKey } = await import("../src/student-api.js");
  for (const key of ["budget_inr", "annual_budget_inr", "budget_range"]) assert.equal(canonicalPreferenceKey(key), "budget", key);
  assert.equal(canonicalPreferenceKey("budget_inr_per_year"), "budget_inr_per_year", "the transcript extractor's own key stays as it is");
  assert.equal(factLabel("budget_inr"), "Budget");
  assert.equal(factLabel("intended_major"), "Subject you want to study");
  assert.equal(factLabel("target-country", "hi"), "लक्ष्य देश");
  assert.equal(factLabel("careerGoal", "hi-Latn"), "Career goal");
  assert.equal(factLabel("Interests", "hi"), "रुचि", "interests is stored as interest");
  assert.equal(factLabel("toString"), undefined);
  assert.equal(factLabel("science_club_hours_per_week"), undefined);
});
test("a rupee budget reads in lakh or crore; anything unclear is left as it came", async () => {
  const { factValueText } = await import("../src/student-api.js");
  for (const [value, want, quote] of [
    ["2500000", "₹25 lakh"], ["25,00,000", "₹25 lakh"], ["2500000", "₹25 lakh a year", "my budget is 25 lakh a year"], ["2500000", "₹25 lakh a year", "मेरा बजट 25 लाख सालाना है"],
    ["20 lakh", "₹20 lakh"], ["20 lakhs per year", "₹20 lakh a year"], ["12500000", "₹1.25 crore"], ["1.2 crore", "₹1.2 crore"], ["Rs. 50000", "₹50,000"], ["₹25 lakh a year", "₹25 lakh a year"],
    ["2500000", "₹25 lakh", "25 lakh for the full 4 year course"], ["2500000", "₹25 lakh", "25 lakh poore 4 saal ke liye"], ["2500000", "₹25 lakh", "budget is 25 lakh, I start next year"],
    ["2500000", "₹25 lakh", "25 lakh in total for 3 years"], ["2500000", "₹25 lakh a year", "25 lakh saal ka hai"], ["1000000", "₹10 lakh a year", "10 lakh per year, 40 lakh in total"],
    ["30000", "30000 dollars", "around 30k dollars"], ["20000", "20000 euros", "20000 euros a year hai"], ["2500000", "2500000", "25 lakh rupees, not dollars"],
    ["2500000", "₹25 lakh", "2027 saal ke intake ke liye 25 lakh budget"], ["2500000", "₹25 lakh", "I will take a year off and my budget is 25 lakh"], ["2500000", "₹25 lakh", "25 lakh for a year course"],
    ["2500000", "₹25 lakh a year", "एक साल का 25 लाख"], ["2500000", "₹25 lakh a year", "25 lpa"], ["50000", "₹50,000 a year", "50000 saal ka"], ["2500000", "₹25 lakh a year", "25 lakh for a year"],
    ["20-30 lakh", "20-30 lakh"], ["$30000", "$30000"], ["30000 USD", "30000 USD"], ["25", "25"], ["low", "low"], ["0", "0"],
  ] as const) assert.equal(factValueText("budget_inr", value, quote), want, `${value} | ${quote ?? ""}`);
  assert.equal(factValueText("target_country", "2500000"), "2500000", "only a budget is an amount");
});
test("account and private details are kept out of chat memory whatever key the model gives them; ordinary interests and goals are not", async () => {
  const { keptOutOfChat } = await import("../src/student-api.js");
  for (const [key, value, quote] of [
    ["class", "11"], ["current_class", "11"], ["currentGrade", "11"], ["student_status", "11th", "I am in 11th class"], ["school", "Delhi Public School"], ["favourite_place", "Delhi Public School, Rohini"],
    ["board", "CBSE"], ["phone_number", "x"], ["roll_number", "1234"], ["aadhaar", "x"],
    ["studying_in", "XII"], ["current_year", "12"], ["student_level", "12", "main class 12 mein hoon"], ["level", "11", "11वीं कक्षा"],
  ] as const) assert.equal(keptOutOfChat(key, value, quote), "account", `${key}: ${value}`);
  for (const [key, value, quote] of [["class_10_percentage", "91"], ["neet_score", "640"], ["academic_performance", "91%", "I got 91%"], ["result", "91", "mere 91 marks aaye"], ["gpa", "3.8"], ["sat_result", "1400"], ["exam_performance", "ninety percent"]] as const)
    assert.equal(keptOutOfChat(key, value, quote), "marks", `${key}: ${value}`);
  for (const [key, value] of [
    ["health_note", "asthma"], ["allergy", "peanuts"], ["health", "epilepsy"], ["note", "has asthma"], ["vision", "weak eyesight"], ["weight", "70 kg"], ["height_cm", "160"], ["personal_note", "allergic to nuts"], ["category", "OBC"], ["background", "OBC category"], ["religion", "x"],
    ["family_income", "6 lakh"], ["financial_note", "family income is 6 lakh"], ["father_salary", "50000"], ["family_situation", "x"],
  ] as const) assert.equal(keptOutOfChat(key, value), "private", `${key}: ${value}`);
  for (const [key, value] of [
    ["target_country", "Canada"], ["budget_inr", "2500000"], ["interest", "health science"], ["health_science", "yes"], ["medical_school", "yes"], ["political_science", "likes it"], ["career_category", "design"],
    ["mobile_app_development", "yes"], ["target_score", "650"], ["target_neet_score", "650"], ["extracurricular", "robotics club"], ["interest", "treating asthma"], ["career_goal", "cancer research"], ["career_goal", "school teacher"],
    ["career_vision", "help patients"], ["studying_in", "Germany"], ["result_wanted", "a design job"],
    ["target_grade", "A"], ["university_ranking_preference", "top 100"], ["scholarship_need", "50%"], ["learning_style", "visual"], ["why_career_goal", "I want to help patients"], ["target_intake", "fall 2027"], ["hobby", "chess"],
  ] as const) assert.equal(keptOutOfChat(key, value), undefined, `${key}: ${value}`);
  for (const [key, value, quote] of [["study_hours_per_day", "3", "3 hours a day after class"], ["weekly_hours", "10", "10 hours outside class"], ["graduation_year", "2027", "I will pass class 12 in 2027"]] as const)
    assert.equal(keptOutOfChat(key, value, quote), undefined, `${key}: ${value}`);
});
// 22 Dec: the model names the key, so a key nobody listed is not kept, and the value is read whatever the key says.
test("chat memory fails closed: a private detail under any key the model invents is refused, an unlisted key is not kept, and study talk around school and health stays", async () => {
  const { keptOutOfChat } = await import("../src/student-api.js");
  for (const [key, value, quote] of [
    ["education_level", "12th pass"], ["stream", "Class 12 PCM", "I am in class 12 PCM"], ["current_course", "class 11 commerce"], ["academic_year", "12"], ["education_status", "in 11th"], ["study_stage", "XI"],
    ["ielts_band", "7.5", "My IELTS band is 7.5"], ["english_proficiency", "IELTS 7.5"], ["jee_performance", "AIR 4500"], ["achievement", "95% in class 10 boards"], ["academics", "CGPA 9.2"], ["physics", "45/70"],
    ["institution", "DPS Rohini", "I study at DPS Rohini"], ["studying_at", "Modern School Barakhamba"], ["education", "Delhi Public School Rohini"], ["institution", "Kendriya Vidyalaya No. 2"], ["institute", "Allen Kota"],
    ["color_blind", "true"], ["career_constraint", "colour blind"], ["career_barrier", "color blindness"], ["vision", "weak eyesight"], ["has_adhd", "true"], ["learning_need", "dyslexia"], ["limitation", "asthma, cannot study far from home"],
    ["constraint", "needs insulin every day"], ["study_constraint", "epilepsy"], ["target_country_reason", "asthma"], ["career_reason", "my own epilepsy"], ["heart_condition", "yes"], ["note", "in a wheelchair"],
    ["community", "Muslim"], ["family_background", "Jain family"], ["category", "BC-A"], ["scholarship_eligibility", "eligible under OBC quota"], ["scholarship_category", "OBC"], ["category", "General"], ["career_note", "OBC candidate"], ["certificate", "EWS certificate holder"],
    ["family_background", "father earns 6 lakh a year"], ["financial_situation", "low income family"], ["budget_note", "father salary is 40000"], ["parents_occupation", "farmer"], ["family_details", "parents divorced"],
    ["insta_id", "priya.k_07"], ["pan", "ABCDE1234F"], ["residence", "B-204 Shanti Apartments, Indore"], ["location", "House 12, MG Road, Indore"], ["social_media", "insta: priya.k_07"], ["friend", "Rohit Sharma"], ["identity", "Priya Verma"], ["relationship_status", "single"],
  ] as const) assert.notEqual(keptOutOfChat(key, value, quote), undefined, `${key}: ${value}`);
  for (const [key, value] of [["pet_name", "Bruno"], ["zodiac", "Leo"], ["random_fact", "x"], ["called", "Priya"], ["id_code", "12"]] as const) assert.equal(keptOutOfChat(key, value), "other", key);
  for (const [key, value, quote] of [
    ["extracurricular", "robotics club", "I go to robotics club at my school"], ["hobby", "music", "I go to music class after school"], ["extracurricular", "football", "I go to football practice at school"], ["interest", "law", "I want to go to law school"],
    ["target_country", "Germany", "I want to study in Germany after school"], ["target_country", "Canada", "I want to go to Canada for medical school"], ["study_destination", "London", "I want to study in London after high school"],
    ["medical_aspirant", "yes"], ["preparation", "medical entrance", "I am preparing for medical entrance"], ["passion", "surgery"], ["public_health", "interested"], ["project", "blood pressure monitor"], ["volunteer_work", "teaching disabled children"],
    ["study_plan", "go abroad after class 12"], ["start_after", "class 12"], ["timeline", "12th", "after 12th"], ["leadership", "school captain"], ["dream_school", "Harvard Business School"], ["college_type", "government medical college"], ["interest", "religion and philosophy"],
    ["hours_per_week", "5", "I give 5 hours a week to dance class"], ["exam", "JEE Main 2027"], ["goal", "improve maths score to 95%"], ["scholarship", "50% scholarship needed"], ["budget_inr", "2500000", "my budget is 25 lakh, my father earns well"], ["achievement", "first rank in science olympiad"],
  ] as const) assert.equal(keptOutOfChat(key, value, quote), undefined, `${key}: ${value} | ${quote ?? ""}`);
});
// 23 Dec: the model may bundle a private detail into an ordinary wish, in any of the three languages. It is refused under every key, a country and a budget included.
test("a private detail inside an ordinary wish is refused in English, Hinglish and Hindi, while study talk about the same subject stays", async () => {
  const { keptOutOfChat } = await import("../src/student-api.js");
  for (const [key, value] of [
    ["weakness", "दमा"], ["constraint", "damaa"], ["weakness", "anxiety"], ["weakness", "panic attacks"], ["weakness", "dyscalculia"], ["strength", "overcame depression"], ["goal", "get over depression"], ["preferred_support", "counselling for anxiety"], ["career_goal", "psychologist because of my own depression"], ["target_country", "Canada, has asthma"], ["interest", "मुझे मधुमेह है"],
    ["scholarship_need", "ओबीसी"], ["target_exam", "UPSC under आरक्षित"], ["preference", "OBC"], ["extracurricular", "Dalit youth group"], ["career_goal", "police, brahmin hoon"],
    ["target_country", "Canada (Muslim friendly)"], ["preference", "halal food"], ["priority", "prayer room"], ["hobby", "namaz"], ["hobby", "reading Quran"], ["activity", "church choir"], ["extracurricular", "gurdwara seva"], ["hobby", "मंदिर जाना"],
    ["scholarship_need", "income below 2.5 lakh"], ["scholarship_need", "yes, income 3 lakh"], ["scholarship_need", "पापा की कमाई 6 लाख"], ["budget", "papa ki kamai 6 lakh"], ["budget", "low, single mother"], ["goal", "papa ki kamai 6 lakh se zyada kamana"], ["reason_for_study_abroad", "family is poor"],
    ["study_plan", "stay near home since mother is paralysed"], ["inspiration", "my grandmother had cancer"], ["role_model", "my father Ramesh"], ["target_university", "where my sister Priya studies"], ["preferred_city", "Toronto, where my father works"], ["constraint", "parents divorce"], ["preference", "gay friendly campus"],
  ] as const) assert.equal(keptOutOfChat(key, value), "private", `${key}: ${value}`);
  for (const [key, value] of [["target_country", "Germany, I am 16"], ["career_goal", "engineer (age 16)"], ["goal", "doctor, 17 saal ka hoon"], ["career_goal", "डॉक्टर, कक्षा 12"], ["interest", "क्लास 12 फिजिक्स"], ["interest", "barahvi ki physics"], ["interest", "12वीं की पढ़ाई"], ["birth_year", "2009"]] as const)
    assert.equal(keptOutOfChat(key, value), "account", `${key}: ${value}`);
  for (const [key, value] of [["achievement", "99 in maths"], ["skill", "maths 95"]] as const) assert.equal(keptOutOfChat(key, value), "marks", `${key}: ${value}`);
  for (const [key, value, quote] of [
    ["interest", "Dalit literature"], ["interest", "temple architecture"], ["career_goal", "LGBT rights lawyer"], ["interest", "religion studies"], ["target_university", "Banaras Hindu University"], ["target_university", "Texas Christian University"], ["target_university", "Temple University"], ["hobby", "reading The Hindu"], ["language", "हिंदी"],
    ["interest", "cancer research"], ["volunteer_work", "helping children with autism"], ["career_goal", "कैंसर का इलाज खोजना"], ["career_goal", "join my family business"], ["interest", "family medicine"], ["language", "mother tongue Marathi"], ["priority", "close to family"], ["priority", "high salary job"], ["goal", "earn 20 lakh a year"],
    ["jee_attempt", "2", "second attempt in JEE"], ["exam_attempts", "2"], ["ielts_date", "20", "IELTS on 20 March"], ["neet_year", "2027"], ["sat_date", "15 March 2027"], ["interested_in", "robotics"], ["wants", "study in Japan"], ["english_level", "B2"],
    ["preparation", "JEE since class 9"], ["preparation_start", "class 11"], ["interest", "class 12 maths syllabus"], ["target_exam", "class 12 boards"], ["achievement", "state rank 3 in karate"], ["achievement", "scored 5 goals"], ["target_course", "3 saal ka course"], ["study_plan", "कक्षा 12 के बाद विदेश"], ["target_university", "International School of Business"],
  ] as const) assert.equal(keptOutOfChat(key, value, quote), undefined, `${key}: ${value} | ${quote ?? ""}`);
});
test("the student's words are kept beside a detail only when they hold nothing the detail may not hold", async () => {
  const { quoteToKeep } = await import("../src/student-api.js");
  for (const quote of ["main OBC hoon, police banna hai", "I have polio and want to be an athlete", "my father works in Germany", "मुझे दमा है, डॉक्टर बनना है", "I am in class 12 and love maths", "I got 95% and want to be an engineer", "I am 16, I want Germany", "papa ki kamai kam hai, 10 lakh budget"]) assert.equal(quoteToKeep(quote), undefined, quote);
  for (const quote of ["I want to study in Germany", "मैं जर्मनी में एमबीए करना चाहता हूँ", "class 12 ke baad Canada jana hai", "I want to treat asthma patients", "20 lakh"]) assert.equal(quoteToKeep(quote), quote);
});
test("interests, hobbies, activities and skills are lists; a budget, a goal and a favourite are one value", async () => {
  const { listedDetailGroup, sameListedDetail } = await import("../src/student-api.js");
  for (const key of ["interest", "interests", "careerInterest", "hobby", "hobbies", "extracurricular", "extracurriculars", "extracurricular_activity", "co-curricular", "activity", "school club", "clubs", "sport"])
    assert.equal(listedDetailGroup(key), "interest", key);
  for (const key of ["skill", "skills", "strength", "strengths", "achievement", "talent"]) assert.equal(listedDetailGroup(key), "skill", key);
  for (const key of ["budget", "career_goal", "target_country", "target_year", "intake", "class", "target_score", "favourite_hobby", "favourite subject", "robotics_hours_per_week", "learning_style", ""])
    assert.equal(listedDetailGroup(key), undefined, key);
  for (const [a, b] of [["robotics club", "Robotics  Club"], ["school robotics club", "the robotics club"], ["our school's drama club", "drama club"], ["chess.", "chess"]] as const)
    assert.equal(sameListedDetail(a, b), true, `${a} | ${b}`);
  for (const [a, b] of [["robotics club", "coding club"], ["robotics", "robotics club"], ["school", "the"], ["building drones", "flying drones"]] as const)
    assert.equal(sameListedDetail(a, b), false, `${a} | ${b}`);
});

// Row 23 (23 Dec): the student's own application draft.
const DRAFT_AT = "2026-12-23T10:00:00.000Z";
const draftSheet = { draftId: "d-1", revision: 2, updatedAt: DRAFT_AT, lines: [{ key: "course", value: "MSc Computer Science", from: "chat" }], documents: [{ name: "passport", status: "ready" }], versions: [{ version: 1, savedAt: DRAFT_AT }, { version: 2, savedAt: DRAFT_AT }] };

test("application draft: the sheet has a closed list of lines, one origin each, and no place for a name or a contact", () => {
  assert.equal(ApplicationDraftSchema.safeParse(draftSheet).success, true);
  for (const line of [{ key: "name", value: "x", from: "chat" }, { key: "phone", value: "x", from: "typed" }, { key: "course", value: "x" }, { key: "course", value: "x", from: "model" }, { key: "course", value: "", from: "chat" }, { key: "course", value: "a\u202eb", from: "chat" }, { key: "course", value: "x", from: "chat", note: "y" }])
    assert.equal(ApplicationDraftSchema.safeParse({ ...draftSheet, lines: [line] }).success, false, JSON.stringify(line));
  assert.equal(ApplicationDraftSchema.safeParse({ ...draftSheet, lines: [draftSheet.lines[0], draftSheet.lines[0]] }).success, false, "one line per key");
  assert.equal(ApplicationDraftSchema.safeParse({ ...draftSheet, documents: [{ name: "aadhaar", status: "ready" }] }).success, false);
  assert.equal(ApplicationDraftSchema.safeParse({ ...draftSheet, documents: [{ name: "passport", status: "uploaded" }] }).success, false);
  assert.equal(ApplicationDraftSchema.safeParse({ ...draftSheet, studentId: "s" }).success, false);
  assert.equal(DRAFT_KEYS.length, 17);
  assert.equal(DRAFT_CORE_KEYS.length, 12);
});

test("application draft: each line has its own length limit, and the points may run over several lines", () => {
  const with1 = (key: string, value: string) => DraftSaveRequestSchema.safeParse({ revision: 0, lines: [{ key, value }], documents: [] }).success;
  assert.equal(DRAFT_LIMITS.course, 300);
  assert.equal(DRAFT_LIMITS.my_points, 2000);
  assert.equal(with1("course", "a".repeat(300)), true);
  assert.equal(with1("course", "a".repeat(301)), false);
  assert.equal(with1("my_points", "a".repeat(2000)), true);
  assert.equal(with1("my_points", "a".repeat(2001)), false);
  assert.equal(with1("my_points", "I built a drone.\nI taught my team to fly it."), true);
});

test("application draft: a save names its draft and the revision it started from; the origin is never taken from the caller", () => {
  const ok = (v: unknown) => DraftSaveRequestSchema.safeParse(v).success;
  assert.equal(ok({ revision: 0, lines: [], documents: [] }), true, "a new draft");
  assert.equal(ok({ draftId: "d-1", revision: 3, lines: [{ key: "intake", value: "September 2027" }], documents: [{ name: "resume", status: "missing" }] }), true);
  assert.equal(ok({ draftId: "d-1", revision: 0, lines: [], documents: [] }), false);
  assert.equal(ok({ revision: 2, lines: [], documents: [] }), false);
  assert.equal(ok({ draftId: "d-1", revision: 3, lines: [{ key: "intake", value: "x", from: "saved" }], documents: [] }), false);
  assert.equal(ok({ draftId: "d-1", revision: 3, lines: [], documents: [], studentId: "someone-else" }), false);
  assert.equal(DraftRestoreRequestSchema.safeParse({ revision: 3, version: 1 }).success, true);
  assert.equal(DraftRestoreRequestSchema.safeParse({ revision: 3 }).success, false);
  assert.equal(DraftRefusalSchema.safeParse({ error: "changed_elsewhere", draft: draftSheet }).success, true);
  assert.equal(DraftRefusalSchema.safeParse({ error: "sent" }).success, false);
  assert.equal(DraftListResponseSchema.safeParse({ enabled: false, drafts: [], start: { lines: [], documents: [] } }).success, true);
});

test("application draft: contact, identity, family and health details are refused in every line, study details are not", () => {
  for (const [key, value] of [
    ["my_points", "call me on 98765 43210"], ["projects", "write to someone at a.b@example.com"], ["my_points", "my name is Test Student"], ["my_points", "passport number is Z1234567"], ["other_test", "Z1234567"],
    ["my_points", "date of birth 4 May 2009"], ["my_points", "I was born on 4 May 2009"], ["my_points", "I am 16 years old"], ["why_course", "because of my own depression"], ["my_points", "mujhe asthma hai, I have asthma"],
    ["budget", "family income is 8 lakh"], ["my_points", "flat no 12, lake road"], ["why_course", "my father is a doctor"],
  ] as const) assert.ok(draftValueProblem(key, value), key + ": " + value);
  for (const [key, value] of [
    ["qualification", "Class 12, science"], ["qualification", "B.Tech in computer science"], ["score", "88% in class 12"], ["score", "8.4 CGPA"], ["english_test", "IELTS 7"], ["other_test", "GRE 320"], ["intake", "September 2027"], ["budget", "25 lakh"],
    ["projects", "Drone building with an Arduino board"], ["work_experience", "Internship at a robotics lab, summer 2026"], ["my_points", "I want to study how machines learn to see."], ["career_goal", "doctor"], ["why_course", "I like public health research"], ["country", "Canada"],
  ] as const) assert.equal(draftValueProblem(key, value), undefined, key + ": " + value);
});

test("application draft: 'I am ...' about the student is no name; a stated name and the student's own profile name are", () => {
  for (const [key, value] of [
    ...("passionate creative determined curious captain president leader member founder volunteer developer programmer artist topper ambitious responsible hardworking fascinated skilled fluent vegetarian Passionate Captain".split(" ")
      .flatMap((w) => [["my_points", `I am ${w}`], ["my_points", `I am ${w} about building machines`], ["why_course", `I'm ${w} and like robots`]] as const)),
    ["activities", "I am captain of the football team"], ["activities", "I am Vice Captain of the football team"], ["my_points", "I am Indian and like robots"], ["work_experience", "I am Working at TCS"], ["my_points", "This is Python based"],
    ["my_points", "I taught myself Python and Arduino"], ["projects", "The app name is Smart Bin"], ["my_points", "My name is on the honours list"], ["my_points", "main robotics club ka captain hoon"], ["my_points", "मैं रोबोटिक्स क्लब का कप्तान हूँ"],
  ] as const) assert.equal(draftValueProblem(key, value), undefined, key + ": " + value);
  for (const value of ["My name is Test Student", "my name is test student", "my full name is Test Student", "Name is Test Student", "mera naam test student hai", "मेरा नाम परीक्षण है", "Myself Test Student from Pune", "Hello, myself Test Student", "call me Testy"])
    assert.equal(draftValueProblem("my_points", value), "personal", value);
  for (const value of ["I am Tejomaya", "I am Tejomaya Example and I like robots", "robot by Tejomaya"]) {
    assert.equal(draftValueProblem("my_points", value), undefined, "the name is not known here: " + value);
    assert.equal(draftValueProblem("my_points", value, ["Tejomaya Example"]), "personal", value);
  }
  for (const v of ["mujhe cancer hai", "मुझे कैंसर है", "mujhe bachpan se asthma hai", "I was hospitalised for TB", "I am pregnant", "epilepsy", "I take antidepressants", "HIV positive", "I was abused at home"])
    for (const key of ["activities", "my_points", "projects"] as const) assert.equal(draftValueProblem(key, v), "private", key + ": " + v);
  for (const v of ["my address is 12 MG Road Pune 411001", "I stay at 221B Baker Street", "मेरा पता एमजी रोड"]) assert.equal(draftValueProblem("activities", v), "personal", v);
  for (const v of ["Built a cancer detection app", "Volunteer at an HIV awareness camp", "Research on diabetes in rural India", "mujhe cancer research pasand hai", "I took medicine as a major", "Built an address book app"]) assert.equal(draftValueProblem("projects", v), undefined, v);
  assert.equal(draftValueProblem("university", "Jain University", ["Test Jain"]), undefined, "a university may carry the same word as a surname");
});

test("application draft: BCA is a degree, Japan 2027 is no PAN number and a money range is no phone number", async () => {
  const { keptOutOfChat } = await import("../src/student-api.js");
  for (const [key, value] of [
    ["qualification", "BCA"], ["qualification", "BCA from Pune University"], ["qualification", "BCA 2nd year, 8.1 CGPA"], ["course", "MS in CS after BCA"], ["my_points", "I am a BCA student"], ["projects", "a BCD counter circuit"],
    ["country", "Japan 2027"], ["projects", "Japan 2025 exchange robot"], ["budget", "1500000-2000000"], ["budget", "Rs 1500000 - 2000000 per year"], ["budget", "1500000 to 2000000"], ["budget", "10000-15000 USD"], ["budget", "15 lakh - 20 lakh"],
  ] as const) assert.equal(draftValueProblem(key, value), undefined, key + ": " + value);
  for (const [key, value] of [
    ["my_points", "I am BC-A"], ["my_points", "BC-B category"], ["my_points", "BCA category student"], ["my_points", "I come under BCA quota"], ["my_points", "OBC"],
    ["my_points", "PAN ABCDE1234F"], ["my_points", "pan number ABCDE1234"], ["my_points", "my aadhaar 1234 5678 9012"], ["my_points", "aadhar number 123456789012"],
    ["budget", "98765-43210"], ["budget", "9876543210"], ["budget", "call 98765-43000"], ["my_points", "1500000-2000000"], ["budget", "2000000-1500000"],
  ] as const) assert.ok(draftValueProblem(key, value), key + ": " + value);
  assert.equal(keptOutOfChat("career_goal", "BC-A"), "private", "the shared rule for remembered details is as it was");
  assert.equal(keptOutOfChat("career_goal", "BCA"), "private", "the shared rule for remembered details is as it was");
});

test("application draft: a course or university is compared by whole words, with known short forms and the level", () => {
  const fit = (there: string, said: string, more: { key: string; value: string }[] = []) => draftNamed([{ key: "course", value: there }, ...more], [{ key: "course", value: said }]);
  for (const other of ["Robotics", "Economics", "Physics", "Graphics Design", "Politics", "Mathematics"]) assert.equal(fit(other, "CS"), undefined, other);
  for (const [there, said] of [["Computer Science", "CS"], ["CS", "masters in Computer Science"], ["MSc Computer Science", "M.Sc. in C.S."], ["Computer Science and Engineering", "CSE"], ["MBA", "Masters in Business Administration"], ["Data Science", "ds"], ["AI and ML", "Artificial Intelligence & Machine Learning"]] as const)
    assert.equal(fit(there, said), "same", `${there} / ${said}`);
  assert.equal(fit("Economics and Finance", "economics"), "part");
  assert.equal(fit("Science", "Computer Science"), undefined, "the draft for a wider name is not the one that was named");
  assert.equal(fit("BTech Computer Science", "masters in CS"), undefined, "another level is another application");
  assert.equal(fit("Computer Science", "masters in CS", [{ key: "level", value: "bachelors" }]), undefined);
  const uni = (there: string, said: string) => draftNamed([{ key: "university", value: there }], [{ key: "university", value: said }]);
  assert.equal(uni("TU Munich", "Technical University of Munich"), "same");
  assert.equal(uni("University of Toronto", "Toronto"), "same");
  assert.equal(uni("Alpha College", "Beta College"), undefined);
  assert.equal(draftNamed([{ key: "university", value: "Alpha College" }], [{ key: "course", value: "Law" }]), "open");
  assert.equal(draftNamed([{ key: "university", value: "Alpha College" }], [{ key: "course", value: "Law" }, { key: "university", value: "Beta College" }]), undefined);
});

test("application draft: a refusal can carry the helpline, the draft kept for the same course and that the sheet is another student's", () => {
  assert.equal(DraftRefusalSchema.safeParse({ error: "same_target", draft: draftSheet }).success, true);
  assert.equal(DraftRefusalSchema.safeParse({ error: "helpline", message: "Please call now.", keys: ["my_points"] }).success, true);
  assert.equal(DraftRefusalSchema.safeParse({ error: "another_student" }).success, true);
  const mark = "a1".repeat(16);
  assert.equal(DraftListResponseSchema.safeParse({ enabled: true, drafts: [], start: { lines: [], documents: [] }, owner: mark }).success, true);
  assert.equal(DraftListResponseSchema.safeParse({ enabled: true, drafts: [], start: { lines: [], documents: [] }, owner: "student 7" }).success, false, "a mark only, never an id in clear");
  assert.equal(DraftSaveRequestSchema.safeParse({ revision: 0, lines: [], documents: [], owner: mark }).success, true);
});

test("application draft: a new sheet starts from the confirmed details only, in the student's words, and counts what is filled", () => {
  const lines = draftFromFacts([
    { key: "target-country", value: "Canada" }, { key: "budget", value: "20 lakh" }, { key: "interest", value: "robotics" }, { key: "hobby", value: "drones" }, { key: "favourite_colour", value: "blue" }, { key: "interest", value: "robotics" },
    { key: "intended_major", value: "computer science" }, { key: "career_goal", value: "my father wants engineer" },
  ]);
  assert.deepEqual(lines, [
    { key: "course", value: "computer science", from: "saved" }, { key: "country", value: "Canada", from: "saved" }, { key: "activities", value: "robotics, drones", from: "saved" }, { key: "budget", value: "20 lakh", from: "saved" },
  ]);
  assert.deepEqual(draftFilled(lines), { filled: 2, total: 12 });
  assert.deepEqual(draftFromFacts([]), []);
});
