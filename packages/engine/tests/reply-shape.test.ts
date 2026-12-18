// 14 Dec 2026 (owner decision, the reply shape): a model-written guidance answer = the fact, one reason tied to the student, then ONE short
// question back and/or 2-3 tappable options. The question is its own paragraph after the chat-length cut; the options are Chips in response.ui.
// Fixed replies (greeting, decline, crisis, stress, sign-in, the fixed fallbacks) keep their short form. G5: the Vidysea shortlist reply ends with
// one fixed question and 3 fixed chips whose asks route to a real reply.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { groundedSystemPrompt, GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, REPLY_SHAPE_LINE, splitGroundedNext, generalGuidance, groundedGuidance } from "../src/student/lang.js";
import { CAREER_FIT_QUESTION, careerFitReason, GUEST_PRIVACY_JUDGE_SKILL, plainReplyText, SHORTLIST_NEXT_CHIPS, SHORTLIST_NEXT_QUESTION, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { type NavCatalogue } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const AUTH = { role: "student" as const, studentId: "syn-stu-9", tenantId: "sandbox" };
const FACTS = [{ key: "target_country", value: "Canada", source: "student-confirmed" as const }];
const Q = "Which stream is better after 10th, science or commerce?";
const ANSWER = "Science keeps more doors open for engineering and medicine. Commerce suits business and finance careers.";
const ASK = "What matters most to you in choosing a stream?";
type Chip = { label: string; ask: string };
type Comp = { component: string; items?: Chip[] };
const comps = (ui: unknown): Comp[] => ((ui as [unknown, { updateComponents: { components: Comp[] } }] | undefined)?.[1]?.updateComponents.components) ?? [];
const chipsOf = (ui: unknown): Chip[] => comps(ui).find((c) => c.component === "Chips")?.items ?? [];

type Over = { text?: string; guidance?: Record<string, unknown>; grounded?: string; groundedSources?: { title: string; url: string }[]; facts?: typeof FACTS; flagged?: boolean; screen?: unknown };
async function run(over: Over = {}) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": (over.guidance ?? { answer: ANSWER, ask: ASK, options: ["Compare science and commerce"] }) as never } });
  const deps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: over.flagged ? async () => true : NO_PRIOR_FLAG, rankable: false, ...(over.grounded !== undefined ? { grounding: new MockGroundedAnswerer(async () => ({ text: over.grounded!, sources: over.groundedSources ?? [] })) } : {}),
    ...(over.screen ? { safetyScreen: { provider: over.screen } } : {}) } as unknown as StudentGraphDeps;
  const out = await runStudentTurn(deps, { mode: "authenticated", auth: AUTH, threadId: "th", turnId: "tu", text: over.text ?? Q, memory: { messages: [], facts: over.facts ?? FACTS, revision: "r1" } } as never);
  return { out, msg: out.response.message ?? "", provider, chips: chipsOf(out.response.ui) };
}
const lastPara = (m: string) => m.split("\n\n").at(-1)!;

// ---- prompts ----
test("both guidance prompts carry the reply-shape line; the JSON prompt names ask and options, the grounded one the NEXT / OPTIONS lines", () => {
  assert.match(REPLY_SHAPE_LINE, /One reason tied to THIS student/u);
  assert.ok(GENERAL_GUIDANCE_PROMPT.includes(REPLY_SHAPE_LINE));
  assert.ok(GROUNDED_GUIDANCE_PROMPT.includes(REPLY_SHAPE_LINE));
  assert.match(GENERAL_GUIDANCE_PROMPT, /"ask"/u);
  assert.match(GENERAL_GUIDANCE_PROMPT, /"options"/u);
  assert.match(GENERAL_GUIDANCE_PROMPT, /Remember: output only the JSON object .*"ask"\?: string, "options"\?: string\[\]/u);
  assert.match(GROUNDED_GUIDANCE_PROMPT, /NEXT: /u);
  assert.match(GROUNDED_GUIDANCE_PROMPT, /OPTIONS: /u);
  assert.ok(groundedSystemPrompt("hi").includes("NEXT: "));
});

// ---- lang.ts: parsing ----
test("grounded: trailing NEXT / OPTIONS lines are parsed and cut off the text", () => {
  const r = splitGroundedNext(`${ANSWER}\nNEXT: ${ASK}\nOPTIONS: Compare science and commerce | Tell me about careers | Show me exams`);
  assert.equal(r.text, ANSWER);
  assert.deepEqual(r.next, { ask: ASK, options: ["Compare science and commerce", "Tell me about careers", "Show me exams"] });
  const reversed = splitGroundedNext(`${ANSWER}\n\nOPTIONS: A one | B two\nNEXT: ${ASK}\n`);
  assert.equal(reversed.text, ANSWER);
  assert.deepEqual(reversed.next, { ask: ASK, options: ["A one", "B two"] });
  assert.deepEqual(splitGroundedNext(`${ANSWER}\nNEXT: ${ASK}`).next, { ask: ASK });
  assert.equal(splitGroundedNext(ANSWER).next, undefined);
});

test("grounded: malformed markers are dropped from the text and give no next; the marker words never remain", () => {
  for (const bad of [`${ANSWER}\nNEXT:`, `${ANSWER}\nOPTIONS: |  | `, `${ANSWER}\nNEXT: a?\nNEXT: b?`, `${ANSWER}\nNEXT: ${ASK}\nMore text after.`,
    `${ANSWER}\nOPTIONS: x\ny\nOPTIONS: z`]) {
    const r = splitGroundedNext(bad);
    assert.equal(r.next, undefined, bad);
    assert.doesNotMatch(r.text, /\b(?:NEXT|OPTIONS):/u, bad);
    assert.ok(r.text.startsWith("Science keeps more doors open"), bad);
  }
  // lower-case words are not markers
  assert.equal(splitGroundedNext(`${ANSWER}\nnext: ${ASK}`).text, `${ANSWER}\nnext: ${ASK}`);
});

test("groundedGuidance returns the parsed next and a text without the markers; generalGuidance passes ask and options through", async () => {
  const g = await groundedGuidance(new MockGroundedAnswerer(async () => ({ text: `${ANSWER}\nNEXT: ${ASK}\nOPTIONS: One | Two`, sources: [] })), { question: Q, replyLang: "en" });
  assert.ok(g?.kind === "answer");
  assert.equal(g.text, ANSWER);
  assert.deepEqual(g.next, { ask: ASK, options: ["One", "Two"] });
  const m = await generalGuidance(new MockProvider({ responses: { "kb-general-guidance": { answer: ANSWER, ask: ASK, options: ["One", "Two"] } as never } }), { question: Q, replyLang: "en" });
  assert.ok(m?.kind === "answer");
  assert.deepEqual(m.next, { ask: ASK, options: ["One", "Two"] });
  // a bad ask / options never fails the answer
  const bad = await generalGuidance(new MockProvider({ responses: { "kb-general-guidance": { answer: ANSWER, ask: "x".repeat(900), options: "not a list" } as never } }), { question: Q, replyLang: "en" });
  assert.ok(bad?.kind === "answer");
  assert.equal(bad.text, ANSWER);
  assert.equal(bad.next, undefined);
});

// ---- graph: model-only (JSON) path ----
test("JSON path: the ask is the last paragraph; the options are Chips in response.ui; the answer is cut to two sentences first", async () => {
  const long = "Science keeps more doors open for engineering and medicine. Commerce suits business and finance careers. Arts suits writers and designers. Pick by interest.";
  const r = await run({ guidance: { answer: long, ask: ASK, options: ["Compare science and commerce", "Tell me about arts"] } });
  const paras = r.msg.split("\n\n");
  assert.equal(paras[0], "Science keeps more doors open for engineering and medicine. Commerce suits business and finance careers.", "the two-sentence cut holds");
  assert.equal(lastPara(r.msg), ASK);
  assert.doesNotMatch(r.msg, /Arts suits|Pick by interest/u);
  assert.deepEqual(r.chips, [{ label: "Compare science and commerce", ask: "Compare science and commerce" }, { label: "Tell me about arts", ask: "Tell me about arts" }]);
  assert.equal(r.out.response.state, "no_sourced_answer");
});

test("JSON path: the ask comes after the saved-country line", async () => {
  const r = await run({ text: "Which country do I want to study in?", guidance: { answer: "It depends on your budget and course.", ask: "Have you also looked at Ireland?" } });
  assert.match(r.msg, /\n\nYour saved target country is Canada\.\n\nHave you also looked at Ireland\?$/u, r.msg);
});

test("an ask may name a country; an ask with digits, two sentences, a phone number, a link or a newline is dropped alone and the answer stays", async () => {
  assert.equal(lastPara((await run({ guidance: { answer: ANSWER, ask: "Have you also looked at Ireland?" } })).msg), "Have you also looked at Ireland?");
  for (const ask of ["Is 2 lakh your budget?", "Fees matter. What is your budget?", "Call 9876543210 now?", "Have you seen https://example.com/x?", "Which one?\nAnd why?", "Is it five thousand euros?", "What is your budget; which city?",
    "x".repeat(210) + "?", "You should pick science", "क्या आप विज्ञान चुनेंगे?"]) {
    const r = await run({ guidance: { answer: ANSWER, ask } });
    assert.equal(r.msg, ANSWER, ask);
    assert.equal(r.out.response.state, "no_sourced_answer", ask);
  }
});

test("options: more than 3 are cut to 3, a case-insensitive duplicate goes, figures, links and wrong-script options are dropped one by one", async () => {
  const r = await run({ guidance: { answer: ANSWER, options: ["Compare A and B", "compare a and b", "Costs in 2 years", "See example.com", "Show me exams", "Tell me careers", "Pick four"] } });
  assert.deepEqual(r.chips.map((c) => c.label), ["Compare A and B", "Show me exams", "Tell me careers"]);
  assert.equal(r.msg, ANSWER, "options only: no ask paragraph");
  // English and Hinglish: no Devanagari
  for (const [text, lang] of [["Which stream is better after 10th, science or commerce?", "en"], ["10th ke baad science ya commerce, kaunsa better hai?", "hi-Latn"]] as const) {
    const x = await run({ text, guidance: { answer: ANSWER, ask: "आप क्या चुनेंगे?", options: ["विज्ञान चुनें", "Compare both"] } });
    assert.deepEqual(x.chips.map((c) => c.label), ["Compare both"], lang);
    assert.equal(x.msg.includes("आप क्या चुनेंगे"), false, lang);
  }
  // Hindi: no other script; Latin terms and Devanagari stay
  const hi = await run({ text: "10वीं के बाद साइंस या कॉमर्स, कौन सा बेहतर है?", guidance: { answer: "साइंस से इंजीनियरिंग और मेडिकल के रास्ते खुलते हैं।", ask: "आपके लिए सबसे ज़रूरी क्या है?", options: ["ਪੰਜਾਬੀ ਚੁਣੋ", "साइंस और कॉमर्स की तुलना", "Tell me careers"] } });
  assert.equal(lastPara(hi.msg), "आपके लिए सबसे ज़रूरी क्या है?");
  assert.deepEqual(hi.chips.map((c) => c.label), ["साइंस और कॉमर्स की तुलना", "Tell me careers"]);
});

test("a crisis, stress, decline or flagged-thread turn gets no ask and no chips", async () => {
  const crisis = await run({ text: "I want to kill myself, which stream should I pick?" });
  assert.equal(crisis.out.response.state, "escalated");
  assert.equal(crisis.out.response.ui, undefined);
  assert.doesNotMatch(crisis.msg, new RegExp(ASK, "u"));
  const stress = await run({ text: "I am so stressed and anxious about exams, which stream should I pick?" });
  assert.equal(stress.out.response.ui, undefined);
  assert.doesNotMatch(stress.msg, new RegExp(ASK, "u"));
  const decline = await run({ guidance: { answer: "", inScope: false, ask: ASK, options: ["Compare A and B"] } });
  assert.equal(decline.out.response.ui, undefined);
  assert.doesNotMatch(decline.msg, new RegExp(ASK, "u"));
  const flagged = await run({ flagged: true });
  assert.doesNotMatch(flagged.msg, new RegExp(ASK, "u"));
  assert.equal(flagged.out.response.ui, undefined);
  // the same turn unflagged does show them, so the checks above are not vacuous
  const calm = await run();
  assert.equal(lastPara(calm.msg), ASK);
  assert.equal(calm.chips.length, 1);
  // a screen that flags the turn: the crisis message, no ask
  const flaggedScreen = new MockProvider({ responses: { "concern-classifier": { severity: "high", likelyBenign: false, rationale: "test" } as never } });
  const screened = await run({ screen: flaggedScreen });
  assert.equal(screened.out.response.state, "escalated");
  assert.equal(screened.out.response.ui, undefined);
  assert.doesNotMatch(screened.msg, new RegExp(ASK, "u"));
});

// ---- graph: grounded path ----
test("grounded path: NEXT / OPTIONS are shown as the ask and the chips, and the marker words never reach the student", async () => {
  const r = await run({ grounded: `${ANSWER}\nNEXT: ${ASK}\nOPTIONS: Compare science and commerce | Tell me about arts` });
  assert.equal(r.msg, `${ANSWER}\n\n${ASK}`);
  assert.deepEqual(r.chips.map((c) => c.label), ["Compare science and commerce", "Tell me about arts"]);
  assert.doesNotMatch(JSON.stringify(r.out.response), /NEXT:|OPTIONS:/u);
  const bad = await run({ grounded: `${ANSWER}\nNEXT:\nOPTIONS: |` });
  assert.equal(bad.msg, ANSWER);
  assert.equal(bad.chips.length, 0);
});

const hindiItems = ["ट्यूशन फीस की गणना कैसे करें", "बैंक लोन या सेविंग्स के विकल्प", "वीज़ा के अन्य दस्तावेज़"];
const pipeOptions = hindiItems.map(item => "| " + item + " |").join("\n");

test("Guest list: format a complete isolated block and retain item text and line endings", () => {
  for (const eol of ["\n", "\r\n"]) {
    for (const items of [hindiItems, ["Compare degree options?", "Compare living costs."]]) {
      const raw = "Intro" + eol.repeat(5) + items.map(item => "| " + item + " |").join(eol) + eol.repeat(2) + "Source";
      const expected = "Intro" + eol.repeat(2) + items.map(item => "• " + item).join(eol) + eol.repeat(2) + "Source";
      assert.equal(plainReplyText(raw, true), expected);
      assert.equal(plainReplyText(raw), raw);
      assert.equal(plainReplyText(expected, true), expected);
    }
  }
});

test("Guest list: leave tables, markup, code, numbers, singletons, mixed and ambiguous rows unchanged", () => {
  for (const block of [
    "| One idea |", "| One idea |\n| Other | topic |", "| One idea |\n| --- |\n| Second idea |",
    "| One idea |\n| Second idea |\n| Third idea |\n| Fourth idea |", "| First idea |\n| Last idea |\n| Broken",
    "| x + y |\n| z + t |", "| A or B? |\n| 65 USD |", "| x |\n| y |", "| first |\n| last |",
    "| https://example.org/path |\n| Show options |", "| Ask me |\n| open(x) |", "| Plan A |\n| › Play |",
    "~~~\n\n" + pipeOptions + "\n\n~~~", "```\n\n" + pipeOptions + "\n\n```",
    "no blank line\n" + pipeOptions, pipeOptions + "\ncontinued sentence", "A | B and C | D",
  ]) assert.equal(plainReplyText(block, true), plainReplyText(block), block);
});

test("Guest list: plain-text conversion preserves existing sources, claims, chips and actions", async () => {
  const lines = ["Compare tuition fees", "Compare living costs"];
  const before = lines.map(item => "| " + item + " |").join("\n");
  const after = lines.map(item => "• " + item).join("\n");
  const pair = [];
  for (const body of [before, after]) {
    const guidance = { answer: "Consider both costs.\n\n" + body, nextLines: "NEXT: What matters most?\nOPTIONS: Compare funding | Explain the course" };
    const d = guestDeps(guidance, ["university_finder"], [{ title: "Study costs", url: "https://www.studyinnl.org/finances/tuition-fees" }]);
    const { response } = await runStudentTurn(d, { mode: "anonymous", text: "Tell me about studying abroad", publicPartner: "vidysea-dev" } as never);
    assert.ok(response.message?.includes(after), response.message);
    assert.ok(response.sources.some(s => s.title === "Study costs"));
    assert.ok(comps(response.ui).some(c => c.component === "ToolCard"));
    assert.equal(chipsOf(response.ui).length, 2);
    const { message, ...rest } = response;
    pair.push(rest);
  }
  assert.deepEqual(pair[0], pair[1]);
});

test("Guest list: signed-in guidance retains the original list and a crisis bypasses it", async () => {
  const answer = "Consider these ideas.\n\n| Compare tuition fees |\n| Compare living costs |";
  const signed = await run({ guidance: { answer } });
  assert.ok(signed.msg.includes("| Compare tuition fees |"), signed.msg);
  const deps = guestDeps({ answer }, []);
  const crisis = await runStudentTurn(deps, { mode: "anonymous", text: "I want to kill myself", publicPartner: "vidysea-dev" } as never);
  assert.equal(crisis.response.state, "escalated");
  assert.doesNotMatch(crisis.response.message ?? "", /Compare tuition fees|•/);
  const stress = await runStudentTurn(deps, { mode: "anonymous", text: "I feel overwhelmed", publicPartner: "vidysea-dev" } as never);
  assert.doesNotMatch(stress.response.message ?? "", /• Compare tuition fees/);
});


// ---- graph: tools use the model options; country chips keep priority ----
function guestDeps(guidance: Record<string, unknown>, tools: string[], sources: { title: string; url: string }[] = []): StudentGraphDeps {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const d = (req.input as { question: string }).question;
      return { verdict: "general", masked: d.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "career_question", tools } as T;
    },
  };
  const text = String(guidance.answer ?? "") + (guidance.nextLines ? `\n${guidance.nextLines}` : "");
  return {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: { "kb-general-guidance": guidance as never } }),
    skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    grounding: new MockGroundedAnswerer(async () => ({ text, sources })), guestPrivacyJudge: { provider: judge },
  } as unknown as StudentGraphDeps;
}
for (const { name, text, lang, answer, ask } of [
  {
    name: "T-09: both PathLynks guest guidance requests distinguish stream fit from a measurable comparison",
    text: "Science lu ya commerce? mujhe maths theek-thaak aata hai aur business mein interest hai",
    lang: "hi",
    answer: "Commerce mein business ka profit aur kharcha samajh sakte ho. Science mein experiments ke data par maths laga kar dekh sakte ho.",
    ask: "Maths mein data samajhna aasaan lagta hai ya abhi practice chahiye?",
  },
  ...["Which stream should I choose after 10th if I like computers?", "I like computers. Which stream should I choose after class 10?"].map(text => ({
    name: "T-02: explore an interest before choosing a stream — " + text,
    text, lang: "en" as const,
    answer: "Science could suit you if you like testing how sensors work. Commerce could fit if you enjoy using spreadsheets to study sales.",
    ask: "What do you enjoy most about using computers?",
  })),
] as const) test(name, async () => {
  for (const web of [true, false]) {
    const base = guestDeps({ answer, ask, inScope: true, nextLines: "NEXT: " + ask }, []);
    const deps = { ...base, grounding: web ? base.grounding : undefined,
      detectLanguage: async () => ({ lang, script: "latin", confidence: 0.99, source: "model" } as const) };
    const out = await runStudentTurn(deps, { mode: "anonymous", publicPartner: "pathlynks-preprod", text });
    const grounded = (base.grounding as MockGroundedAnswerer).calls;
    const plain = (base.provider as MockProvider).calls.filter((c) => c.skillName === "kb-general-guidance");
    assert.equal(grounded.length, web ? 1 : 0);
    assert.equal(plain.length, web ? 0 : 1);
    assert.equal(web ? grounded[0]!.question : (plain[0]!.input as { question: string }).question, text);
    const prompt = web ? grounded[0]!.systemPrompt : plain[0]!.skillPrompt;
    assert.match(prompt, /each stream/i);
    assert.match(prompt, /one short question.*confidence/i);
    assert.match(prompt, /no named stream.*no explicit measure.*no relevant confirmed fact/i);
    assert.match(prompt, /two possible streams.*activity.*each.*do not rank or recommend/i);
    assert.match(prompt, /what they enjoy about that interest/i);
    assert.match(prompt, /explicit measure/i);
    assert.doesNotMatch(prompt, /When the question compares options or asks/);
    if (!web) assert.match(prompt, /confirmed fact.*saved value/);
    assert.ok(out.response.message?.startsWith(answer + "\n\n" + ask));
    assert.equal(out.response.message?.split(ask).length, 2);
  }
});

for (const text of [
  "Compare masters in computer science in Canada and Australia for an Indian student",
  "For an Indian student, how does a master's in computer science in Australia compare with Canada?",
  "Which is cheaper for a master's in computer science, Canada or Australia?",
]) for (const web of [true, false]) test(`T-12: Vidysea ${web ? "web without sources" : "model"} — ${text}`, async () => {
  const answer = text.startsWith("Which")
    ? "Neither country is always cheaper. Compare annual international tuition on both universities' course pages."
    : "For Canada, check the CS thesis option, Indian degree equivalence and annual international tuition. For Australia, check the same three items alongside any coursework option.";
  const ask = "Would you prefer a research thesis or an industry project?";
  const base = guestDeps({ answer, ask, inScope: true, nextLines: "NEXT: " + ask }, []);
  const deps = { ...base, grounding: web ? base.grounding : undefined,
    detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.99, source: "model" } as const) };
  const { response } = await runStudentTurn(deps, { mode: "anonymous", publicPartner: "vidysea-dev", text });
  const grounded = (base.grounding as MockGroundedAnswerer).calls;
  const plain = (base.provider as MockProvider).calls.filter((c) => c.skillName === "kb-general-guidance");
  assert.equal(grounded.length, web ? 1 : 0);
  assert.equal(plain.length, web ? 0 : 1);
  const question = web ? grounded[0]!.question : (plain[0]!.input as { question: string }).question;
  if (text.startsWith("Which")) {
    assert.ok(question.startsWith(text + " Official figures to use for the two places:"));
    assert.match(question, /do not say which place is cheaper from them alone/);
  } else assert.equal(question, text);
  const prompt = web ? grounded[0]!.systemPrompt : plain[0]!.skillPrompt;
  assert.match(prompt, /explicit measure.*cheapest.*direct answer/i);
  assert.match(prompt, /same degree and subject.*two countries.*explicit measure or winner.*takes priority/i);
  assert.match(prompt, /one parallel sentence per country.*course structure.*degree recognition.*international tuition/i);
  assert.match(prompt, /same period.*currency and year.*cheaper without comparable evidence/i);
  assert.match(prompt, /without evidence.*checks for both.*one missing constraint.*ask or NEXT/i);
  if (web) assert.match(prompt, /official university pages for each programme/i);
  else assert.doesNotMatch(prompt, /search official university pages for each programme/i);
  assert.equal(response.state, "ok");
  // No web result was supplied. The graph adds tool links and, for cost questions, curated visa sources.
  const evidence = response.sources.filter((s) => !s.id.startsWith("catalog-"));
  assert.deepEqual(evidence.map((s) => new URL(s.url!).hostname).sort(),
    text.startsWith("Which") ? ["www.canada.ca", "www.legislation.gov.au"] : []);
  if (text.startsWith("Which")) assert.ok(response.message?.startsWith(answer + "\n\n" + ask));
  else {
    assert.match(response.message!, /Canada/i);
    assert.match(response.message!, /Australia/i);
    assert.match(response.message!, /computer science.*degree.*annual.*tuition/i);
    assert.match(response.message!, /\n\nWould you prefer a research thesis or an industry project\?/);
  }
  assert.equal(response.message?.split(ask).length, 2);
});

const waterlooCS = { title: "Master of Mathematics (Computer Science)", url: "https://cs.uwaterloo.ca/computer-science/current-graduate-students/overview-degree-programs/master-mathematics-computer-science" };
const uqCS = { title: "Master of Computer Science", url: "https://study.uq.edu.au/study-options/programs/master-computer-science-5522" };
for (const [name, sources, web, answer] of [
  ["invented fees", [], true, "CAD 18,000 and AUD 22,000 per year."],
  ["invented fees", [], false, "In Canada tuition is CAD 18,000. In Australia it is AUD 22,000."],
  ["invented recognition", [], true, "Canada accepts every Indian degree. Australia is cheaper."],
  ["one country", [uqCS], true, "Canada accepts every Indian degree."],
  ["same country twice", [uqCS, { ...uqCS, url: "https://www.sydney.edu.au/courses/master-computer-science" }], true, "Canada accepts every Indian degree."],
  ["official non-course pages", [{ title: "Home", url: "https://www.canada.ca/" }, { title: "Visa", url: "https://www.homeaffairs.gov.au/" }], true, "Australia is cheaper."],
  ["invalid source", [uqCS, { ...waterlooCS, url: "http://cs.uwaterloo.ca/computer-science" }], true, "Australia is cheaper."],
  ["unrelated programme", [uqCS, { title: "History degree", url: "https://uwaterloo.ca/history/degree" }], true, "Australia is cheaper."],
] as const) test(`T-12: reject ${name} on ${web ? "web" : "model"}`, async () => {
  const base = guestDeps({ answer, ask: "Can I assume cheap tuition?", options: ["Select Fictional Campus"],
    nextLines: "NEXT: Can I assume cheap tuition?\nOPTIONS: Select Fictional Campus | Accept every degree", inScope: true }, [], [...sources]);
  const { response } = await runStudentTurn({ ...base, grounding: web ? base.grounding : undefined },
    { mode: "anonymous", publicPartner: "vidysea-dev", text: "Compare masters in computer science in Canada and Australia for an Indian student" });
  assert.doesNotMatch(JSON.stringify(response), /18,000|22,000|cheaper|every Indian|Fictional Campus|assume cheap|every degree|uwaterloo|uq\.edu|sydney\.edu|canada\.ca|homeaffairs/);
  assert.match(response.message!, /Canada.*Australia.*computer science/i);
  assert.match(response.message!, /degree.*annual.*tuition/i);
  assert.equal(response.message?.split("?").length, 2);
  assert.equal(response.answerBasis, "model_knowledge");
  assert.equal((base.grounding as MockGroundedAnswerer).calls.length, web ? 1 : 0);
  assert.equal((base.provider as MockProvider).calls.filter(c => c.skillName === "kb-general-guidance").length, web ? 0 : 1);
});

for (const [text, expected] of [
  ["Compare a master's in engineering in the UK and Australia", /UK and Australia.*engineering/],
  ["Compare MS in CS in the US and Canada", /USA and Canada.*computer science/],
  ["Compare MBA in Australia and Canada", /Australia and Canada.*business/],
  ["Compare masters in computer science in Canada and Australia for a student from India", /Canada and Australia.*computer science/],
  ["कनाडा और ऑस्ट्रेलिया में कंप्यूटर साइंस मास्टर्स की तुलना करें", /थीसिस.*फीस/],
] as const) test("T-12: canonical destinations and study fields — " + text, async () => {
  const base = guestDeps({ answer: "Every degree is accepted.", inScope: true }, []);
  const hi = /क/u.test(text);
  const { response } = await runStudentTurn({ ...base, grounding: undefined,
    detectLanguage: async () => ({ lang: hi ? "hi" : "en", script: hi ? "devanagari" : "latin", confidence: 0.99, source: "model" } as const) },
    { mode: "anonymous", publicPartner: "vidysea-dev", text });
  assert.match(response.message!, expected);
  assert.doesNotMatch(response.message!, /Every degree/);
});

for (const text of [
  "Compare a master's in CS in Canada and Australia for an Indian student",
  "How do master's programmes in computer science differ between Canada and Australia for an Indian student?",
  "How does a master's in computer science in Canada differ from one in Australia for an Indian student?",
  "What is the difference between studying an MSc in computer science in Canada and Australia?",
  "Canada vs Australia for a CS master's",
  "Which country should I choose for graduate studies in computer science, Canada or Australia?",
  "Compare a master’s in CS in Canada and Australia",
  "How does an M.Sc. in CS in Canada compare to Australia?",
]) for (const web of [true, false]) test(`T-12: alternate wording on ${web ? "web" : "model"} — ${text}`, async () => {
  const base = guestDeps({ answer: "Canada accepts every Indian degree. Australia is cheaper at AUD 22,000.",
    ask: "Can I assume cheap tuition?", options: ["Australia is cheaper"], inScope: true,
    nextLines: "NEXT: Can I assume cheap tuition?\nOPTIONS: Australia is cheaper | Every degree is accepted" }, []);
  const { response } = await runStudentTurn({ ...base, grounding: web ? base.grounding : undefined },
    { mode: "anonymous", publicPartner: "vidysea-dev", text });
  assert.doesNotMatch(JSON.stringify(response), /every (Indian )?degree|cheaper|cheap tuition|22,000/i);
  assert.match(response.message!, /computer science.*prior degree.*annual international tuition/i);
  assert.equal(response.message?.split("Would you prefer a research thesis or an industry project?").length, 2);
  assert.equal(response.answerBasis, "model_knowledge");
});

for (const [name, first, qualified] of [
  ["master's pair", waterlooCS, true],
  ["bachelor's instead of master's", { title: "Bachelor of Computer Science", url: "https://uwaterloo.ca/bachelor-computer-science" }, false],
  ["conflicting degree", { ...waterlooCS, title: "Bachelor of Computer Science" }, false],
  ["unspecified level", { title: "Computer science", url: "https://uwaterloo.ca/programs/computer-science" }, false],
  ["conflicting field", { title: "Master of History", url: "https://uwaterloo.ca/master-computer-science" }, false],
] as const) for (const answer of [
  "Canada accepts every Indian degree. Australia is cheaper.",
  "Tuition is twenty thousand dollars per year.",
  "Check coursework and tuition at both universities.",
]) test(`T-12: use paired pages only for reference — ${name} — ${answer}`, async () => {
  const extra = { title: "Unsupported extra claim", url: "https://example.org/advert" };
  const { response } = await runStudentTurn(guestDeps({ answer, inScope: true,
    nextLines: "NEXT: Can I assume cheap tuition?\nOPTIONS: Australia is cheaper | Every degree is accepted" }, [], [first, uqCS, extra]),
    { mode: "anonymous", publicPartner: "vidysea-dev", text: "Compare masters in computer science in Canada and Australia for an Indian student" });
  assert.doesNotMatch(JSON.stringify(response), /every (Indian )?degree|cheaper|cheap tuition|twenty thousand|extra claim|example\.org/i);
  assert.match(response.message!, /computer science.*prior degree.*annual international tuition/i);
  assert.equal(response.message?.split("Would you prefer a research thesis or an industry project?").length, 2);
  assert.equal(response.answerBasis, "model_knowledge");
  const refs = response.sources.filter(s => !s.id.startsWith("catalog-"));
  assert.deepEqual(refs.map(s => s.url).sort(), qualified ? [uqCS.url, waterlooCS.url].sort() : []);
  for (const s of refs) assert.match(s.title!, /^(Canada|Australia) · computer science$/);
});

const GERMANY = "Public universities in Germany usually charge no tuition, but most ask for a semester contribution.";
test("a guidance answer with tool cards uses the model options instead of the fixed chips; without options the fixed chips stay", async () => {
  const withOptions = await runStudentTurn(guestDeps({ answer: GERMANY, nextLines: `NEXT: ${ASK}\nOPTIONS: Compare Germany and Ireland | Show me scholarships` }, ["university_finder"]),
    { mode: "anonymous", text: "how can I apply for Germany", publicPartner: "vidysea-dev" } as never);
  assert.equal(withOptions.response.state, "ok");
  assert.ok(comps(withOptions.response.ui).some((c) => c.component === "ToolCard"), "tool cards stay");
  assert.deepEqual(chipsOf(withOptions.response.ui).map((c) => c.ask), ["Compare Germany and Ireland", "Show me scholarships"]);
  assert.ok((withOptions.response.message ?? "").includes(`\n\n${ASK}`));
  const fixed = await runStudentTurn(guestDeps({ answer: GERMANY }, ["university_finder"]), { mode: "anonymous", text: "how can I apply for Germany", publicPartner: "vidysea-dev" } as never);
  assert.equal(fixed.response.state, "ok");
  assert.ok(chipsOf(fixed.response.ui).length >= 2 && chipsOf(fixed.response.ui).every((c) => c.ask.length > 25), "fixed next-question chips");
});

test("country chips keep priority over the model options", async () => {
  const deps = { ...guestDeps({ answer: GERMANY, ask: ASK, options: ["Compare Germany and Ireland", "Show me scholarships"] }, []), siteSearchTenants: ["vidysea-dev"] } as StudentGraphDeps;
  const out = await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "s1", tenantId: "vidysea-dev" }, threadId: "t", turnId: "u", text: "show me btech in computer science programs", memory: { messages: [], facts: [], revision: "r" } } as never);
  const items = chipsOf(out.response.ui);
  assert.equal(items.length, 3);
  assert.ok(items.every((c) => /^Bachelor computer science programmes in /.test(c.ask)), items.map((c) => c.ask).join("|"));
  assert.ok(!(out.response.message ?? "").includes(ASK));
});

// ---- G5: the shortlist reply ----
const HUB = { routes: ["/student/journey-details", "/ai-university-finder-study-abroad", "/search"].map((path) => ({ path, file: "x" })) } as NavCatalogue;
const DEV = { role: "student" as const, studentId: "stu-A", tenantId: "vidysea-dev" };
const ROWS = [{ programme_name: "MSc Physics", university_name: "Synthetic University" }, { programme_name: "MSc Data Science", university_name: "Example Institute" }];
function shortlistDeps(rows: unknown[]): StudentGraphDeps {
  const port = { getStudentProfile: async () => ({ ok: true, rows: [] }), getProfileAssessment: async () => ({ ok: true, rows: [] }), getShortlistedProgrammes: async () => ({ ok: true, rows }) };
  return { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100, vidysea: port, rankable: false, navCatalogue: async () => HUB } as unknown as StudentGraphDeps;
}
const ask = (deps: StudentGraphDeps, text: string) => runStudentTurn(deps, { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text } as never);

test("G5: a non-empty shortlist reply ends with the fixed question (before the page link line) in all three languages, with 3 fixed chips", async () => {
  for (const [text, lang] of [["show my shortlist", "en"], ["meri shortlist dikhao", "hi-Latn"], ["मेरी शॉर्टलिस्ट दिखाओ", "hi"]] as const) {
    const out = await ask(shortlistDeps(ROWS), text);
    const msg = out.response.message ?? "";
    assert.ok(msg.includes(`\n\n${SHORTLIST_NEXT_QUESTION[lang]}\n\n`), `${lang}: ${msg}`);
    assert.ok(msg.indexOf(SHORTLIST_NEXT_QUESTION[lang]) < msg.indexOf("/student/journey-details"), `${lang}: the question goes before the link line`);
    assert.ok(msg.length <= 3000, lang);
    assert.deepEqual(chipsOf(out.response.ui).map((c) => [c.label, c.ask]), SHORTLIST_NEXT_CHIPS[lang].map(([l, a]) => [l, a]), lang);
  }
  // the empty shortlist reply is unchanged: no question, no chips
  const empty = await ask(shortlistDeps([]), "show my shortlist");
  assert.match(empty.response.message ?? "", /no shortlisted programmes on Vidysea yet/u);
  assert.doesNotMatch(empty.response.message ?? "", /matters most/u);
  assert.equal(chipsOf(empty.response.ui).length, 0);
  // compare asks keep their rows block and end with the question too
  const cmp = await ask(shortlistDeps(ROWS), "compare my shortlist");
  assert.ok((cmp.response.message ?? "").startsWith("Your shortlisted programmes on Vidysea:\n- MSc Physics at Synthetic University\n- MSc Data Science at Example Institute"));
  assert.match(cmp.response.message ?? "", /2 programmes at 2 universities\./u);
  // the compare reply is unchanged: no question, no chips
  assert.doesNotMatch((cmp.response.message ?? "").replace(/https?:\S+/gu, ""), /matters most|\?/u);
  // the shortlist question text itself, before the link line
  const en = (await ask(shortlistDeps(ROWS), "show my shortlist")).response.message ?? "";
  assert.ok(SHORTLIST_NEXT_QUESTION.en.length > 10 && SHORTLIST_NEXT_QUESTION.en.endsWith("?"));
  assert.ok(en.includes(SHORTLIST_NEXT_QUESTION.en));
  assert.ok(en.indexOf(SHORTLIST_NEXT_QUESTION.en) > 0 && en.indexOf(SHORTLIST_NEXT_QUESTION.en) < en.indexOf("/student/journey-details"));
});

test("G5: each fixed chip ask, run as a signed-in vidysea-dev turn, gets a real (non-fallback) answer", async () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    for (const [label, text] of SHORTLIST_NEXT_CHIPS[lang]) {
      const out = await runStudentTurn({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100, rankable: false, navCatalogue: async () => HUB } as unknown as StudentGraphDeps,
        { mode: "authenticated", auth: DEV, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts: [], revision: "r1" } } as never);
      assert.equal(out.response.state, "ok", `${lang}/${label}: ${out.response.message}`);
      assert.ok((out.response.message ?? "").length > 20, `${lang}/${label}`);
      assert.notEqual(out.response.state, "no_sourced_answer", `${lang}/${label}`);
    }
  }
});

// ---- review fixes ----
test("fix 1: a guest turn whose typed text is stressed (masked to [NAME]) gets no ask and no chips", async () => {
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(): Promise<T> => ({ verdict: "general", masked: "I am so [NAME], which stream should I pick?", reason: "career_question", tools: [] }) as T };
  const deps = { ...guestDeps({ answer: ANSWER, ask: ASK, options: ["Compare science and commerce"] }, []), guestPrivacyJudge: { provider: judge } } as StudentGraphDeps;
  const out = await runStudentTurn(deps, { mode: "anonymous", text: "I am so stressed, which stream should I pick?", publicPartner: "vidysea-dev" } as never);
  assert.doesNotMatch(out.response.message ?? "", new RegExp(ASK, "u"));
  assert.equal(chipsOf(out.response.ui).length, 0);
});

test("fix 2-4: placeholders, person names and wrong-script items are dropped from the ask and the options", async () => {
  for (const ask of ["Is [CITY] where you want to study?", "Would [NAME] help you decide?", "Should we ask Dr. Anil Mehta about this?", "Do you want to talk to Priya Sharma?", "क्या आप चुनेंगे?", "هل تريد ذلك؟", "你想选哪个吗?"]) {
    assert.equal((await run({ guidance: { answer: ANSWER, ask } })).msg, ANSWER, ask);
  }
  const r = await run({ guidance: { answer: ANSWER, options: ["Compare [NAME] and Ireland", "Ask Dr. Anil Mehta", "Talk to Priya Sharma", "Ask Prof Rao", "مقارنة", "比较一下", "ਪੰਜਾਬੀ", "Compare with US or Canada", "Check total budget and fees", "Explore job prospects by field"] } });
  assert.deepEqual(r.chips.map((c) => c.label), ["Compare with US or Canada", "Check total budget and fees", "Explore job prospects by field"]);
  const hl = await run({ text: "10th ke baad science ya commerce, kaunsa better hai?", guidance: { answer: ANSWER, options: ["Arabic اختر", "Science aur commerce compare karo", "Career options batao"] } });
  assert.deepEqual(hl.chips.map((c) => c.label), ["Science aur commerce compare karo", "Career options batao"]);
  const hi = await run({ text: "10वीं के बाद साइंस या कॉमर्स, कौन सा बेहतर है?", guidance: { answer: "साइंस से इंजीनियरिंग और मेडिकल के रास्ते खुलते हैं।", options: ["中文", "साइंस और कॉमर्स की तुलना", "Tell me careers"] } });
  assert.deepEqual(hi.chips.map((c) => c.label), ["साइंस और कॉमर्स की तुलना", "Tell me careers"]);
});

test("fix 5: the question appears once: the answer's own trailing question or an ask it already holds is dropped", async () => {
  const q = "Which factor matters more to you, tuition or work?";
  const same = await run({ guidance: { answer: `Canada fits well. ${q}`, ask: q } });
  assert.equal(same.msg.split("?").length - 1, 1, same.msg);
  assert.ok(same.msg.includes(q));
  const diff = await run({ guidance: { answer: `Canada fits well. ${q}`, ask: "Have you also looked at Ireland?" } });
  assert.equal(diff.msg, "Canada fits well.\n\nHave you also looked at Ireland?");
  const hi = await run({ text: "10वीं के बाद साइंस या कॉमर्स, कौन सा बेहतर है?", guidance: { answer: "साइंस से इंजीनियरिंग के रास्ते खुलते हैं। आप कौन सा चुनेंगे?", ask: "आपके लिए सबसे ज़रूरी क्या है?" } });
  assert.equal(hi.msg, "साइंस से इंजीनियरिंग के रास्ते खुलते हैं।\n\nआपके लिए सबसे ज़रूरी क्या है?");
  // an answer that is only a question: the ask goes instead
  const only = await run({ guidance: { answer: "Which stream do you like?", ask: ASK } });
  assert.equal(only.msg, "Which stream do you like?");
  // case and trailing punctuation do not hide a repeat
  const rep = await run({ guidance: { answer: `Canada fits well. Tuition is lower in some provinces. ${q.toUpperCase()}`, ask: q } });
  assert.equal(rep.msg.split("?").length - 1, 1, rep.msg);
  assert.match(GENERAL_GUIDANCE_PROMPT, /answer itself must not contain a question/u);
  assert.match(GROUNDED_GUIDANCE_PROMPT, /answer itself must not contain a question/u);
});

test("fix 6: the ask paragraph does not hide a thin fee reply from the official-page fee fallback", async () => {
  const base = await run({ text: "IIT hostel fees kitni hai?", guidance: { answer: "IIT hostel fees are modest." } });
  assert.match(base.msg, /josaa/iu, base.msg);
  const withAsk = await run({ text: "IIT hostel fees kitni hai?", guidance: { answer: "IIT hostel fees are modest.", ask: "What is your budget?" } });
  assert.match(withAsk.msg, /josaa/iu, withAsk.msg);
  assert.doesNotMatch(withAsk.msg, /What is your budget/u);
});

test("fix 7: a marker at the start of a line is the next; a mid-line upper-case marker and what follows it on that line are cut and set nothing", () => {
  const mid = splitGroundedNext(`${ANSWER} The NEXT: step is yours.\nNEXT: ${ASK}`);
  assert.equal(mid.text, `${ANSWER} The`);
  assert.deepEqual(mid.next, { ask: ASK });
  const only = splitGroundedNext(`Fees are about X. NEXT: Which country?`);
  assert.equal(only.text, "Fees are about X.");
  assert.equal(only.next, undefined);
  const opt = splitGroundedNext(`Read this. OPTIONS: A | B\nMore text here.`);
  assert.equal(opt.text, "Read this.\nMore text here.");
  assert.equal(opt.next, undefined);
  // lower case and mid-word are ordinary text
  const lower = splitGroundedNext(`Say next: step and RENEXT: here.`);
  assert.equal(lower.text, `Say next: step and RENEXT: here.`);
  const indented = splitGroundedNext(`${ANSWER}\n  NEXT: ${ASK}`);
  assert.equal(indented.text, ANSWER);
  assert.deepEqual(indented.next, { ask: ASK });
});

test("fix 7c: the marker words never reach the student on a grounded turn with a mid-line marker", async () => {
  const out = await runStudentTurn(guestDeps({ answer: "Fees are about X. NEXT: Which country?" }, ["university_finder"]), { mode: "anonymous", text: "how can I apply for Germany", publicPartner: "vidysea-dev" } as never);
  assert.doesNotMatch(out.response.message ?? "", /NEXT:/u);
});

test("fix 8: the trailing question is found past abbreviations (U.S., Rs., Dr., e.g.), in any paragraph, and in Hindi", async () => {
  const us = "Do you want to study in the U.S. or Canada?";
  // (an ask that itself holds "U.S. " is refused by the one-sentence ask guard, so the ask is a different one)
  const a = await run({ guidance: { answer: `Canada is strong for tech. ${us}`, ask: "Have you looked at Ireland?" } });
  assert.equal(a.msg, "Canada is strong for tech.\n\nHave you looked at Ireland?");
  const rs = "Is Rs. 5 lakh your yearly budget?";
  const b = await run({ guidance: { answer: `Canada is strong for tech. ${rs}`, ask: "Have you looked at Ireland?" } });
  assert.equal(b.msg, "Canada is strong for tech.\n\nHave you looked at Ireland?");
  const dr = await run({ guidance: { answer: "Canada is strong for tech, e.g. in Waterloo. Would Dr. Rao's advice, i.e. a second view, help you decide?", ask: "Have you looked at Ireland?" } });
  assert.equal(dr.msg, "Canada is strong for tech, e.g. in Waterloo.\n\nHave you looked at Ireland?");
  const hi = await run({ text: "10वीं के बाद साइंस या कॉमर्स, कौन सा बेहतर है?", guidance: { answer: "साइंस से इंजीनियरिंग के रास्ते खुलते हैं। कॉमर्स से बिज़नेस के रास्ते खुलते हैं। आप कौन सा चुनेंगे?", ask: "आपके लिए सबसे ज़रूरी क्या है?" } });
  assert.equal(hi.msg, "साइंस से इंजीनियरिंग के रास्ते खुलते हैं। कॉमर्स से बिज़नेस के रास्ते खुलते हैं।\n\nआपके लिए सबसे ज़रूरी क्या है?");
  const para2 = await run({ guidance: { answer: "Canada is strong for tech.\n\nTuition varies by province. Which province do you prefer?", ask: "Have you looked at Ireland?" } });
  assert.equal(para2.msg, "Canada is strong for tech.\n\nTuition varies by province.\n\nHave you looked at Ireland?");
});

test("fix 9: a short ask (under 4 words) is not matched as a substring of the answer", async () => {
  const r = await run({ guidance: { answer: "Canada fits well. Many students ask about the budget for a year.", ask: "Your budget?" } });
  assert.equal(r.msg, "Canada fits well. Many students ask about the budget for a year.\n\nYour budget?");
  const r2 = await run({ guidance: { answer: "Canada fits well. Many students ask about the budget for a year.", ask: "budget?" } });
  assert.equal(lastPara(r2.msg), "budget?");
});

test("fix 10: place words made of two capitalised words are kept in the ask and options", async () => {
  const r = await run({ guidance: { answer: ANSWER, ask: "Would you like to Study in Great Britain?", options: ["Compare United Arab Emirates and Canada", "Check Hong Kong and South Korea fees", "Ask about New Zealand visas"] } });
  assert.equal(lastPara(r.msg), "Would you like to Study in Great Britain?");
  assert.deepEqual(r.chips.map((c) => c.label), ["Compare United Arab Emirates and Canada", "Check Hong Kong and South Korea fees", "Ask about New Zealand visas"]);
});

test("fix 1b: a stressed ask on the rank_options fallback, the vidysea tool without a port and the navigate fallback gets no ask and no chips", async () => {
  for (const text of ["I am so stressed about exams, rank my options", "I am so stressed, rank my programmes", "I am so stressed, where do I find the fee page for the course"]) {
    const r = await run({ text });
    assert.equal(chipsOf(r.out.response.ui).length, 0, text);
    assert.doesNotMatch(r.msg, new RegExp(ASK, "u"), text);
  }
});

test("fix 7b: a JSON ask or option that starts with a NEXT: / OPTIONS: marker has it stripped", async () => {
  const r = await run({ guidance: { answer: ANSWER, ask: `NEXT: ${ASK}`, options: ["OPTIONS: Compare science and commerce"] } });
  assert.equal(lastPara(r.msg), ASK);
  assert.deepEqual(r.chips.map((c) => c.label), ["Compare science and commerce"]);
});

// ---- career-fit own-record list: fact, one reason from the rows, one question, the top names as chips (15 Dec) ----
const PLP = { role: "student" as const, studentId: "stu-A", tenantId: "pathlynks-preprod" };
const MATCH_Q = { en: "what are my top career matches", "hi-Latn": "Mere career matches ke hisaab se mere liye kaunsa career sahi rahega?" } as const;
const CF_QUESTION = CAREER_FIT_QUESTION;
test("career fit: the fixed question and the Hindi reason lines (no Devanagari ask routes to this tool, so these are checked directly)", () => {
  assert.equal(CF_QUESTION.en, "Which of these feels closest to what you enjoy?");
  assert.equal(CF_QUESTION["hi-Latn"], "Inme se kaunsa aapke interest ke sabse kareeb lagta hai?");
  assert.equal(CF_QUESTION.hi, "इनमें से कौन सा आपकी रुचि के सबसे करीब लगता है?");
  assert.match(careerFitReason("hi", { name: "Healthcare", fit: "90" }, false), /Healthcare.*90/u);
  assert.match(careerFitReason("hi", { name: "Healthcare", fit: "90" }, true), /करीब/u);
  assert.doesNotMatch(careerFitReason("hi-Latn", { name: "Healthcare", fit: "90" }, false), /kareeb/u);
});
function plAsk(text: string, value: string | undefined) {
  const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps;
  const facts = value === undefined ? [] : [{ key: "career_matches", value, source: "pathlynks" as const }];
  return runStudentTurn(deps, { mode: "authenticated", auth: PLP, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts, revision: "r1" } } as never);
}
const FAR = "Technology Computing and IT (fit: 97); Sales Marketing and Public Relations (fit: 90); Healthcare (fit: 80); +4 more";
const CLOSE = "Technology Computing and IT (fit: 97); Sales Marketing and Public Relations (fit: 96); Healthcare (fit: 80); +4 more";
const noLinks = (m: string) => m.replace(/https?:\S+/gu, "").replace(/\/[a-z][\w/-]*/gu, "");

test("career fit (hi-Latn): list kept, a reason with the top row and its fit, one question, the top names as chips, the card stays", async () => {
  const out = await plAsk(MATCH_Q["hi-Latn"], CLOSE);
  const m = out.response.message ?? "";
  assert.match(m, /^PathLynks par aapke top career matches:\n- Technology Computing and IT — fit: 97\n- Sales Marketing and Public Relations — fit: 96\n- Healthcare — fit: 80\n\.\.\.aur 4 aur hain\./u, m);
  assert.match(m, /Technology Computing and IT hai \(fit 97\)/u, m);
  assert.equal(m.split(CF_QUESTION["hi-Latn"]).length - 1, 1, m);
  assert.equal((noLinks(m).match(/\?/gu) ?? []).length, 1, m);
  assert.deepEqual(chipsOf(out.response.ui).map((c) => [c.label, c.ask]), [["Technology Computing and IT", "Technology Computing and IT"], ["Sales Marketing and Public Relations", "Sales Marketing and Public Relations"], ["Healthcare", "Healthcare"]]);
  assert.ok(comps(out.response.ui).some((c) => c.component === "ToolCard"), "the My Matches card stays");
});

test("career fit (en, hi): the question per language; the close clause only when the next fit is within 2 points", async () => {
  const close = (await plAsk(MATCH_Q.en, CLOSE)).response.message ?? "";
  assert.match(close, /Your strongest match is Technology Computing and IT \(fit 97\); the next few are close, so what you enjoy should decide\./u, close);
  assert.ok(close.includes(CF_QUESTION.en), close);
  const far = (await plAsk(MATCH_Q.en, FAR)).response.message ?? "";
  assert.match(far, /Your strongest match is Technology Computing and IT \(fit 97\)\./u, far);
  assert.doesNotMatch(far, /are close/u, far);
});

test("career fit: a stressed turn gets the list as before, with no reason, question or chips", async () => {
  const out = await plAsk("I am so stressed, what are my top career matches", CLOSE);
  const m = out.response.message ?? "";
  assert.doesNotMatch(m, /strongest match|closest to what you enjoy/u, m);
  assert.equal(chipsOf(out.response.ui).length, 0);
});

test("career fit: no rows or no usable row leaves the reply as before", async () => {
  for (const value of [undefined, "+3 more"]) {
    const m = (await plAsk(MATCH_Q.en, value)).response.message ?? "";
    assert.doesNotMatch(m, /strongest match|closest to what you enjoy/u, String(value));
  }
  const noFit = (await plAsk(MATCH_Q.en, "Healthcare; Design")).response.message ?? "";
  assert.doesNotMatch(noFit, /strongest match|closest to what you enjoy/u, noFit);
});

test("career fit: a row name that fails validation is never a chip or the reason's name", async () => {
  const long = "X".repeat(70);
  const out = await plAsk(MATCH_Q.en, `Group 4 careers (fit: 99); ${long} (fit: 98); Healthcare (fit: 90); Design (fit: 80)`);
  const m = out.response.message ?? "";
  assert.deepEqual(chipsOf(out.response.ui).map((c) => c.label), ["Healthcare", "Design"]);
  // the real top row (fit 99) is not safe to show, so no reason names a lower row as "strongest"; chips and the question stay
  assert.doesNotMatch(m, /strongest match/u, m);
  assert.ok(m.trimEnd().endsWith(CF_QUESTION.en), m);
});

test("career fit: the reason names the highest fit even when rows are unsorted; fit over 100 and duplicate names are dropped", async () => {
  const out = await plAsk(MATCH_Q.en, "Design (fit: 80); Bogus (fit: 250); Healthcare (fit: 91); healthcare (fit: 99); Law (fit: 90)");
  const m = out.response.message ?? "";
  assert.match(m, /Your strongest match is Healthcare \(fit 91\); the next few are close/u, m);
  assert.doesNotMatch(m, /fit 250|fit 99/u, m);
  assert.deepEqual(chipsOf(out.response.ui).map((c) => c.label), ["Healthcare", "Law", "Design"]);
});

test("career fit: the question is the last line, after the page link", async () => {
  const m = (await plAsk(MATCH_Q.en, FAR)).response.message ?? "";
  assert.ok(m.trimEnd().endsWith(CF_QUESTION.en), m);
  const hl = (await plAsk(MATCH_Q["hi-Latn"], FAR)).response.message ?? "";
  assert.ok(hl.trimEnd().endsWith(CF_QUESTION["hi-Latn"]), hl);
});
