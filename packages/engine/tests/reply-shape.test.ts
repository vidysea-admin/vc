// 14 Dec 2026 (owner decision, the reply shape): a model-written guidance answer = the fact, one reason tied to the student, then ONE short
// question back and/or 2-3 tappable options. The question is its own paragraph after the chat-length cut; the options are Chips in response.ui.
// Fixed replies (greeting, decline, crisis, stress, sign-in, the fixed fallbacks) keep their short form. G5: the Vidysea shortlist reply ends with
// one fixed question and 3 fixed chips whose asks route to a real reply.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FailoverProvider, MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { BUDGET_TWO_WAYS_BY_LANG, COMPARE_HINTS, nearLevel, nearLine, sameYearsHint, groundedSystemPrompt, GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, REPLY_SHAPE_LINE, splitGroundedNext, generalGuidance, groundedGuidance, ownBudgetUnsaid, toldCareersText, TOLD_CAREERS, unsaidPreference, likelyPersonName } from "../src/student/lang.js";
import { choiceHint, fieldRule, guidanceHint, CAREER_FIT_QUESTION, careerFitReason, GUEST_PRIVACY_JUDGE_SKILL, plainReplyText, SHORTLIST_NEXT_CHIPS, SHORTLIST_NEXT_QUESTION, runStudentTurn, MOVES, type DecideOutput, type StudentGraphDeps } from "../src/student/graph.js";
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

test("28 Dec: an answer with letters of a script the talk never touches goes to the next model", async () => {
  const stray = "Solving problems suits \u6570\u636e\u5206\u6790-like work.", ask = async (question: string, first: object, memory?: object) => {
    const chain = new FailoverProvider({ chain: [first, { answer: ANSWER }].map((answer) => new MockProvider({ responses: { "kb-general-guidance": answer as never } })), sleep: async () => {}, random: () => 0, onExhausted: () => {} });
    const out = await generalGuidance(chain, { question, replyLang: "en", ...(memory ? { memory: memory as never } : {}) });
    return out?.kind === "answer" ? out.text : undefined;
  };
  assert.equal(await ask("Which career is right for me?", { answer: stray }), ANSWER);
  assert.equal(await ask("What does a machine learning engineer do? I have my transcript.", { answer: stray }), ANSWER, "machine and transcript name no script");
  assert.equal(await ask("Which career is right for me?", { answer: "Fine.", ask: "\u4f60\u60f3?", options: ["\u043f\u0440\u0438 one", "Two"] }), "Fine.", "a question or a choice with such letters is left out on its own (fix 2-4)");
  // A talk about such a language may quote its letters, and Hindi letters are never stray.
  assert.equal(await ask("How do I say hello in Japanese?", { answer: "Say \u3053\u3093\u306b\u3061\u306f." }), "Say \u3053\u3093\u306b\u3061\u306f.");
  assert.equal(await ask("And good night?", { answer: "Say \u3053\u3093\u3070\u3093\u306f." }, { messages: [{ role: "user", text: "How do I say hello in Japanese?" }], facts: [], revision: "1" }), "Say \u3053\u3093\u3070\u3093\u306f.");
  assert.equal(await ask("Which career is right for me?", { answer: "यह आपकी पसंद पर है।" }), "यह आपकी पसंद पर है।");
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
  // 24 Dec (S-24 live): an answer to a question that was dropped is not a button; with the question shown it stays.
  const lone = await run({ guidance: { answer: ANSWER, ask: "Is 25 lakh for one year?", options: ["For the whole course", "It covers the whole course", "Compare both"] } });
  assert.deepEqual(lone.chips.map((c) => c.label), ["Compare both"]);
  const topics = await run({ guidance: { answer: ANSWER, options: ["No-IELTS universities", "Only government colleges"] } });
  assert.deepEqual(topics.chips.map((c) => c.label), ["No-IELTS universities", "Only government colleges"]);
  const asked = await run({ guidance: { answer: ANSWER, ask: "Is that budget per year or for the whole course?", options: ["For the whole course", "Per year"] } });
  assert.equal(asked.chips.some((c) => c.label === "For the whole course"), true, asked.msg);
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

test("Guest list: signed-in guidance turns the closing list into answer buttons and a crisis bypasses it", async () => {
  const answer = "Consider these ideas.\n\n| Compare tuition fees |\n| Compare living costs |";
  const signed = await run({ guidance: { answer } });
  // 31 Dec (w22 lines): the two closing option lines are the answer buttons now (was: kept as "| a |" lines); nothing raw shows.
  assert.ok(!signed.msg.includes("|") && !signed.msg.includes("Compare tuition fees"), signed.msg);
  assert.deepEqual(signed.chips.map((c) => c.label), ["Compare tuition fees", "Compare living costs"]);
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
  // 29 Dec (w7 T-02): the open stream question with only a liking now gets the fixed why-first reply (no model or web call); it is covered in w7-careers.test.ts.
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
    // 30 Dec (w16): the checked line on how much maths each stream needs stands between the answer and the question.
    const said = out.response.message ?? "";
    assert.ok(said.startsWith(answer + "\n\n") && /JEE/u.test(said) && said.indexOf(ask) > said.indexOf("JEE"), said);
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
  } else {
    assert.ok(question.startsWith(text + " ") && question.includes(" This is an even-handed comparison of "), question);
    assert.match(question, /one per country, each on its own line.*the same three points in the same order: the usual course length.*work.*residency/);
    assert.match(question, /Write nothing about how high tuition fees are: the official figures are shown below/);
    assert.match(question, /question back asks for their budget and the intake/);
    assert.match(question, /Official figures to use for the two places:/, "both devices print the same official amounts");
  }
  const prompt = web ? grounded[0]!.systemPrompt : plain[0]!.skillPrompt;
  assert.match(prompt, /explicit measure.*cheapest.*direct answer/i);
  assert.match(prompt, /same degree and subject.*two countries.*explicit measure or winner.*takes priority/i);
  assert.match(prompt, /one parallel sentence per country.*course structure.*degree recognition.*international tuition/i);
  assert.match(prompt, /same period.*currency and year.*cheaper without comparable evidence/i);
  assert.match(prompt, /without evidence.*checks for both.*one missing constraint.*ask or NEXT/i);
  if (web) assert.match(prompt, /official university pages for each programme/i);
  else assert.doesNotMatch(prompt, /search official university pages for each programme/i);
  assert.equal(response.state, "ok");
  // No web result was supplied. The graph adds tool links and, for cost questions, curated visa and tuition sources.
  const evidence = response.sources.filter((s) => !s.id.startsWith("catalog-"));
  // 30 Dec (w19, T-12): an open degree comparison has its two country lines from code and the model's text gives way; the pages behind those lines (course length, work after study) join the sources.
  if (text.startsWith("Which")) {
    assert.deepEqual(evidence.map((s) => new URL(s.url!).hostname).sort(),
      ["search.studyaustralia.gov.au", "search.studyaustralia.gov.au", "www.canada.ca", "www.educanada.ca", "www.legislation.gov.au"]);
    assert.ok(response.message?.startsWith(answer + "\n\n" + ask));
    assert.equal(response.message?.split(ask).length, 2);
  } else {
    assert.deepEqual(evidence.map((s) => new URL(s.url!).hostname).sort(),
      ["immi.homeaffairs.gov.au", "search.studyaustralia.gov.au", "search.studyaustralia.gov.au", "www.canada.ca", "www.canada.ca", "www.educanada.ca", "www.educanada.ca", "www.legislation.gov.au", "www.studyaustralia.gov.au"]);
    assert.ok(response.message?.startsWith("Canada costs less to live in: you show about ₹15.1 lakh"), response.message);
    assert.ok(!response.message?.includes(answer), "the model's own lines are not shown");
  }
});

for (const { context, text, answer, ask } of [
  {
    // 30 Dec w17: design/computer science has a checked reply (tests/w17-careers.test.ts); this row keeps the model path with a pair that is not covered.
    context: [{ q: "I like writing and people", a: "PrivateAnswerA" }, { q: "Should I choose journalism or psychology?", a: "PrivateAnswerB" }],
    text: "fine, what is my next step?",
    answer: "Interview one classmate for a short report on journalism and note how people open up for psychology. Trying both shows whether you prefer telling the story or understanding the person.",
    ask: "Which part would you want to improve first?",
  },
  {
    context: [{ q: "I like sketching and maths", a: "PrivateAnswerA" }, { q: "Should I choose architecture or engineering?", a: "PrivateAnswerB" }],
    text: "What should I do next?",
    answer: "Draw a model bridge for architecture and test a folded paper span for engineering. Trying both helps you compare planning its shape with testing its strength.",
    ask: "Which task would you most enjoy repeating?",
  },
]) for (const web of [true, false]) test(`T-08: PathLynks ${web ? "web" : "model"} field trial — ${text}`, async () => {
  const base = guestDeps({ answer, ask, inScope: true, nextLines: "NEXT: " + ask }, []);
  const deps = { ...base, grounding: web ? base.grounding : undefined,
    detectLanguage: async () => ({ lang: "en", script: "latin", confidence: 0.99, source: "model" } as const) };
  const { response } = await runStudentTurn(deps, { mode: "anonymous", publicPartner: "pathlynks-preprod", text, context });
  const grounded = (base.grounding as MockGroundedAnswerer).calls;
  const plain = (base.provider as MockProvider).calls.filter(c => c.skillName === "kb-general-guidance");
  assert.equal(grounded.length, web ? 1 : 0);
  assert.equal(plain.length, web ? 0 : 1);
  const question = web ? grounded[0]!.question : (plain[0]!.input as { question: string }).question;
  assert.equal(question, `${text} (follow-up to: "${context[1]!.q}")`);
  const sent = JSON.stringify([grounded, plain, response]);
  assert.ok(!sent.includes(context[0]!.q));
  assert.doesNotMatch(sent, /PrivateAnswer/);
  const prompt = web ? grounded[0]!.systemPrompt : plain[0]!.skillPrompt;
  assert.match(prompt, /next step.*two fields.*one small reversible project/i);
  assert.match(prompt, /one concrete task per field.*why trying both.*decision/i);
  assert.match(prompt, /one easy question they can answer now.*ask or NEXT/i);
  assert.match(prompt, /never ask how a trial felt before it is done/i);
  assert.match(prompt, /do not assume.*restart/i);
  assert.ok(response.message?.startsWith(answer + "\n\n" + ask));
  assert.equal(response.message?.split(ask).length, 2);
});

const GERMANY = "Public universities in Germany usually charge no tuition, but most ask for a semester contribution.";
test("a guidance answer with tool cards uses the model options instead of the fixed chips; without options the fixed chips stay", async () => {
  const withOptions = await runStudentTurn(guestDeps({ answer: GERMANY, nextLines: `NEXT: ${ASK}\nOPTIONS: Compare Germany and Ireland | Show me scholarships` }, ["university_finder"]),
    { mode: "anonymous", text: "how can I apply for France", publicPartner: "vidysea-dev" } as never); // Germany has its own checked steps since 30 Dec
  assert.equal(withOptions.response.state, "ok");
  assert.ok(comps(withOptions.response.ui).some((c) => c.component === "ToolCard"), "tool cards stay");
  assert.deepEqual(chipsOf(withOptions.response.ui).map((c) => c.ask), ["Compare Germany and Ireland", "Show me scholarships"]);
  assert.ok((withOptions.response.message ?? "").includes(`\n\n${ASK}`));
  const fixed = await runStudentTurn(guestDeps({ answer: GERMANY }, ["university_finder"]), { mode: "anonymous", text: "how can I apply for France", publicPartner: "vidysea-dev" } as never);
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
  assert.match(COMPARE_HINTS.lean, /in the language of the student's own message/); assert.match(COMPARE_HINTS.neither, /in the language of the student's own message/); assert.doesNotMatch(COMPARE_HINTS.neither, /\d/); assert.match(COMPARE_HINTS.lean, /most or many, never all/);
  assert.equal(fieldRule("Which of these needs the least years of study? (among pilot, lawyer)"), sameYearsHint);
  assert.match(sameYearsHint, /one whole number for each option/); assert.match(sameYearsHint, /never write a range/); assert.doesNotMatch(sameYearsHint, /\d/);
  // 27 Dec (T-03): a ranked answer with one number per option. "All five tie at three years" beside "a BTech takes four" and "most need a master's" said three things at once.
  assert.match(sameYearsHint, /only where that work usually needs a longer or a further degree, count that one/); assert.match(sameYearsHint, /Count a half year as a whole one/); assert.match(sameYearsHint, /name the training, never a degree/); assert.match(sameYearsHint, /First sentence: every option that has the smallest number, together/); assert.match(sameYearsHint, /all the other options from fewer years to more/);
  // 27 Dec: a model that writes at once gave law four years and architecture four, so the usual lengths stand in the rule (NMC, Council of Architecture, Bar Council, ICAI).
  for (const length of [/MBBS six, with its internship/, /BArch five/, /law degree taken straight after school five/, /BTech or BE four/, /BDes, BPharm or BSc Nursing four; BSc, BCA, BCom, BBA or BA three, also when it is in design/, /chartered accountancy four, with its training/, /commercial pilot training two/, /a master's two more after a degree/]) assert.match(sameYearsHint, length);
  for (const shape of ["An English reply", "A Hinglish reply", "A Hindi reply"]) assert.ok(sameYearsHint.includes(shape), shape);
  // 27 Dec: no level the student has not given (S-24), and no question about the format of a test (T-15).
  assert.match(REPLY_SHAPE_LINE, /never ask which format of a test they prefer/); assert.match(REPLY_SHAPE_LINE, /Never state or assume a level of study/);
  // 26 Dec: ten matches at nearly one score are said to be level, in every language; three close ones keep the line they had.
  const near = nearLevel(["97", "97", "96", "95", "94", "94", "88"])!;
  assert.deepEqual(near, { n: 6, low: "94", high: "97" });
  for (const fits of [["97", "96", "95"], ["97", "96", "95", "80"], ["97", undefined, "96", "95", "95"], [], [undefined, "97", "97", "97", "97"], ["90", "97", "97", "97"]]) assert.equal(nearLevel(fits), undefined, String(fits));
  for (const [lang, re] of [["en", /top 6 matches are nearly level \(fit 94 to 97\), so the order says little and what you enjoy should decide\.$/], ["hi-Latn", /6 matches lagbhag barabar hain \(fit 94 se 97\)/], ["hi", /6 मैच लगभग बराबर हैं \(फिट 94 से 97\)/]] as const) {
    assert.match(careerFitReason(lang, { name: "Healthcare", fit: "97" }, true, near), re);
    assert.match(nearLine(lang, near), /6 (?:matches|मैच)[^]*94[^]*97/);
  }
  assert.match(nearLine("en", nearLevel(["97", "97", "97", "97"])!), /\(fit 97\)/);
});
function plAsk(text: string, value: string | undefined) {
  const deps = { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 100 } as unknown as StudentGraphDeps;
  const facts = value === undefined ? [] : [{ key: "career_matches", value, source: "pathlynks" as const }];
  return runStudentTurn(deps, { mode: "authenticated", auth: PLP, threadId: "th-1", turnId: "tu-1", text, memory: { messages: [], facts, revision: "r1" } } as never);
}
const FAR = "Technology Computing and IT (fit: 97); Sales Marketing and Public Relations (fit: 90); Healthcare (fit: 80); +4 more";
const CLOSE = "Technology Computing and IT (fit: 97); Sales Marketing and Public Relations (fit: 96); Healthcare (fit: 80); +4 more";
const noLinks = (m: string) => m.replace(/https?:\S+/gu, "").replace(/\/[a-z][\w/-]*/gu, "");

// 27 Dec: written replies are made without hidden thinking; an answer that names the smallest number in its first words needs the numbers worked out before it.
test("27 Dec: a written reply asks for no hidden thinking, and only the years rule asks for the numbers before the answer", async () => {
  const sent = async (rule?: string) => {
    const seen: { skillPrompt: string; thinking?: string }[] = [];
    const provider = { kind: "ollama", model: "m", generate: async (r: { skillPrompt: string; thinking?: string }) => { seen.push(r); return { work: "pilot 2, lawyer 5", answer: "Pilot needs the least study." }; } };
    const out = await generalGuidance(provider as never, { question: "Which of these needs the least years of study? (among pilot and lawyer)", replyLang: "en", ...(rule !== undefined ? { rule } : {}) });
    assert.deepEqual(out, { kind: "answer", text: "Pilot needs the least study.", sources: [] });
    return seen[0]!;
  };
  for (const rule of [undefined, sameYearsHint, " Another rule."]) assert.equal((await sent(rule)).thinking, "off", String(rule).slice(0, 20));
  assert.match((await sent(sameYearsHint)).skillPrompt, /one more key, "work", before "answer"/);
  for (const rule of [undefined, " Another rule."]) assert.doesNotMatch((await sent(rule)).skillPrompt, /"work"/);
});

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

// S-13 (v3 scorecard, 20 Dec): the model echoed its own instructions into a signed-in answer ("checked as of 2026-12-05 [as requested in the prompt]").
// Every reply's plain-text pass removes a note about the prompt or instructions; ordinary words like "prompt" or "instructions" stay.
test("S-13: a note about the prompt or the instructions never reaches the student", () => {
  const cases: Array<[string, string]> = [
    ["A blocked account of €11,904, checked as of 2026-12-05 [as requested in the prompt].", "A blocked account of €11,904, checked as of 2026-12-05."],
    ["Apply via uni-assist (as instructed in the prompt).", "Apply via uni-assist."],
    ["Apply now (as per your instructions).", "Apply now."],
    ["Apply now [as instructed in the system prompt].", "Apply now."],
    ["Apply now (per the prompt's rules).", "Apply now."],
    ["Apply now, as requested in the instructions above.", "Apply now."],
    ["The fee is €75, as per the system prompt's guidance.", "The fee is €75."],
    ["Follow, as stated in the prompt, the plan.", "Follow the plan."],
    ["As per the system prompt, you must upload a photo.", "You must upload a photo."],
    ["• As per your instructions, you must upload a photo.", "• You must upload a photo."],
    ["Apply via uni-assist (as per the instructions) and get the APS.", "Apply via uni-assist and get the APS."],
    ["Fees are €0 [per the system prompt], plus a semester contribution.", "Fees are €0, plus a semester contribution."],
    ["The figure is €992 a month, as specified in the prompt.", "The figure is €992 a month."],
    ["As instructed in the prompt, here is the figure: €11,904.", "Here is the figure: €11,904."],
    ["Use €11,904 [As Requested In The Prompt]\nNext line.", "Use €11,904\nNext line."],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(plainReplyText(raw), expected, raw);
    assert.equal(plainReplyText(raw, true), expected, raw);
  }
  for (const keep of [
    "Prompt engineering is a growing career.",
    "Read the exam instructions carefully before you start.",
    "Follow the instructions on the uni-assist portal.",
    "Your teacher's prompt was clear (as you said).",
    "Write the essay as the prompt asks: 500 words on your goals.",
    "Fill it in per the instructions.",
    "Submit the visa form according to the instructions.",
    "Use the exam portal, according to the instructions.",
    "Note: per instructions.",
    "As per the instructions, you must upload a photo.",
    "• As per the instructions, you must upload a photo.",
    "First line per the instructions\nsecond line stays",
    "Answer (as requested) is yes.",
    "Do it as required by the instructions on the form.",
  ]) assert.equal(plainReplyText(keep), keep, keep);
});
test("T-09 (30 Dec): 'Kyunki X, isliye Y' opens with 'Chunki', and 'btana' is written 'batana'; everything else stays", () => {
  for (const [raw, want] of [
    ["Kyunki aapko business mein interest hai, isliye commerce achha rahega. Aap kya sochte hain?", "Chunki aapko business mein interest hai, isliye commerce achha rahega. Aap kya sochte hain?"],
    ["Theek hai. Kyonki maths theek-thaak hai, isliye dono khule hain.", "Theek hai. Chunki maths theek-thaak hai, isliye dono khule hain."],
    ["Pehli baat.\n\nक्योंकि आपको गणित पसंद है, इसलिए विज्ञान ठीक रहेगा।", "Pehli baat.\n\nचूँकि आपको गणित पसंद है, इसलिए विज्ञान ठीक रहेगा।"],
    ["Apni pasand ka koi aur area btana", "Apni pasand ka koi aur area batana"], ["Btao, kya pasand hai?", "Batao, kya pasand hai?"], ["Aap btaiye.", "Aap bataiye."],
  ] as const) assert.equal(plainReplyText(raw), want, raw);
  for (const keep of ["Commerce lijiye, kyunki aapko business pasand hai.", "Kyunki aapko business pasand hai.", "Kyunki maths kam hai. Isliye commerce.", "BTA course", "see btao.com/x", "क्योंकि आपको गणित पसंद है।"]) assert.equal(plainReplyText(keep), keep, keep);
});

// ---------------------------------------------------------------------------
// 22 Dec (side by side): the questions of a decided move
// ---------------------------------------------------------------------------
const dec = (over: Partial<DecideOutput> = {}): DecideOutput =>
  ({ intent: "search_kb", readers: [], page: null, refersTo: "none", lang: "en", move: "answer", searchText: null, countries: [], question: null, options: [], picks: [], ...over });
const deciding = (out: DecideOutput, seen: unknown[] = []): Partial<StudentGraphDeps> => ({
  understand: { provider: { kind: "mock", model: "decide-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(req.input); return out as T; } }, env: { VC_UNDERSTAND_MODE: "decide" }, onTurn: () => undefined },
});
const marks = (m: string | undefined) => (m ?? "").match(/[?？]/gu)?.length ?? 0;
const vidysea = (text: string, out: DecideOutput, extra: Record<string, unknown> = {}) =>
  runStudentTurn({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, ...deciding(out) } as unknown as StudentGraphDeps,
    { mode: "authenticated", auth: { ...AUTH, tenantId: "vidysea-dev" }, threadId: "th", turnId: "tu", text, ...extra } as never);
const said = (...pairs: [string, string][]) => ({ memory: { revision: "r", facts: [], messages: pairs.flatMap(([q, a]) => [{ role: "user", text: q }, { role: "assistant", text: a }]) } });
const MG = "masters in data science in Germany";

test("decide: ask_why is one question with two of its options and the search as chips, and opens nothing", async () => {
  const out = await vidysea(MG, dec({ move: "ask_why", searchText: MG, countries: ["Germany"], question: "What draws you to data science?", options: ["Good jobs", "I like maths", "My friends chose it"] }));
  assert.equal(out.response.message, "What draws you to data science?");
  assert.equal(out.response.hostAction, undefined);
  assert.deepEqual(chipsOf(out.response.ui), [{ label: "Good jobs", ask: "Good jobs" }, { label: "I like maths", ask: "I like maths" }, { label: "Show me the colleges first", ask: "Show me the colleges first" }]);
  // 25 Dec (T-22): an option the rules drop makes room for the next one.
  const dropped = await vidysea(MG, dec({ move: "ask_why", searchText: MG, countries: ["Germany"], question: "What draws you to data science?", options: ["Good jobs", "Talk to Rahul Sharma", "I like maths"] }));
  assert.deepEqual(chipsOf(dropped.response.ui).map((c) => c.label), ["Good jobs", "I like maths", "Show me the colleges first"]);
  // With nothing to search for there is no such chip, and the options stay whole.
  const open = await vidysea("I want to study abroad", dec({ move: "ask_why", question: "What draws you to another country?", options: ["The courses", "Living there", "My family"] }));
  assert.deepEqual(chipsOf(open.response.ui).map((c) => c.ask), ["The courses", "Living there", "My family"]);
});

test("decide: a question may hold the budget the student typed, never one they did not", async () => {
  const text = MG + " under 10 lakh";
  const ok = await vidysea(text, dec({ move: "cross_question", searchText: text, countries: ["Germany"], question: "Is 10 lakh your budget per year or for the full course?", options: ["Per year", "Full course"] }));
  assert.equal(ok.response.message, "Is 10 lakh your budget per year or for the full course?");
  assert.equal(ok.response.hostAction, undefined);
  const invented = await vidysea(text, dec({ move: "cross_question", searchText: text, countries: ["Germany"], question: "Can you go up to 20 lakh for the full course?" }));
  assert.doesNotMatch(invented.response.message ?? "", /20/);
  assert.match(invented.response.hostAction?.url ?? "", /\/search\?q=masters/, "a refused question becomes the search");
});

test("decide: a question the chat can already answer, a second question, a claim or advice is never shown", async () => {
  for (const question of ["Which country do you want to study in?", "Why data science? And why now?", "Did you know Germany is the cheapest country?", "You should pick Munich, right?", "See www.example.test for more, ok?", "क्या आपको जर्मनी पसंद है?"]) {
    const out = await vidysea(MG, dec({ move: "open_page", searchText: MG, countries: ["Germany"], question }));
    assert.equal(out.response.message, `Opening the university search for "${MG}".`, question);
    assert.ok(out.response.hostAction, question);
  }
});

test("decide: 'just show me' opens the search, and after two questions in a row the chat stops asking", async () => {
  const earlier = said([MG, "What draws you to data science?"], ["good jobs", "Do you want a taught course or a research one?"]);
  const ask = dec({ move: "cross_question", refersTo: "last_answer", searchText: MG, countries: ["Germany"], question: "Which intake do you want?" });
  const third = await vidysea("taught", ask, earlier);
  assert.match(third.response.hostAction?.url ?? "", /\/search\?q=masters%20in%20data%20science%20in%20Germany/);
  assert.equal(marks(third.response.message), 0);
  const second = await vidysea("good jobs", ask, said([MG, "What draws you to data science?"]));
  assert.equal(second.response.message, "Which intake do you want?", "one earlier question leaves room for one more");
  const show = await vidysea("just show me", dec({ move: "open_page", refersTo: "last_answer", searchText: MG, countries: ["Germany"] }), said([MG, "What draws you to data science?"]));
  assert.ok(show.response.hostAction);
});

test("decide: the budget choice is said once, and never beside a question", async () => {
  const text = MG + " under 10 lakh";
  const one = await vidysea(text, dec({ move: "open_page", searchText: text, countries: ["Germany"] }));
  assert.ok((one.response.message ?? "").endsWith(BUDGET_TWO_WAYS_BY_LANG.en), one.response.message);
  const asked = await vidysea(text, dec({ move: "open_page", searchText: text, countries: ["Germany"], question: "Which intake do you want?" }));
  assert.doesNotMatch(asked.response.message ?? "", /keep the budget/);
  assert.equal(marks(asked.response.message), 1);
  const again = await vidysea("in France then", dec({ move: "open_page", refersTo: "last_answer", searchText: "masters in data science in France under 10 lakh", countries: ["France"] }), said([text, one.response.message!]));
  assert.doesNotMatch(again.response.message ?? "", /keep the budget/);
});

test("decide: a search text that is itself a question leaves one question mark at most", async () => {
  const text = "which universities have masters in data science in Germany?";
  const out = await vidysea(text, dec({ move: "open_page", searchText: text, countries: ["Germany"], question: "Which intake do you want?" }));
  assert.equal(marks(out.response.message), 1, out.response.message);
});

test("decide: every kind of move asks one question at most, whatever the model puts in the question", async () => {
  const page = { v: 1, at: "search", state: "ready", q: MG, shown: 3, rows: [{ name: "Technical University of Munich", city: "Munich", rank: "28" }, { name: "Heidelberg University", city: "Heidelberg" }, { name: "University of Bonn", city: "Bonn" }] };
  const alternatives = { options: ["Statistics", "Economics", "Computer Science", "Physics"], reasons: ["keeps the maths side", "uses data to study people", "builds the tools behind it", "asks why things work"] };
  let asked = 0;
  for (const move of MOVES) for (const question of [null, "Which intake do you want?", "Which intake? Which city?", "Is Statistics better than Economics?"])
    for (const extra of [{}, { page }, { page: { v: 1, at: "shortlist", state: "ready" } }, { page, ...said([MG, `Opening the university search for "${MG}".`]) }]) {
      const text = move === "help_conclude" ? "Munich or Bonn, help me choose" : "I am not sure about data science, what now";
      const out = await vidysea(text, dec({ move, question, searchText: move === "open_page" ? MG : null, countries: [], ...(move === "suggest_alternatives" ? alternatives : {}), picks: move === "save_to_pathlynks" ? ["University of Bonn"] : [] }), extra);
      if (move === "answer") continue; // the path before this change, checked by its own tests
      assert.ok(marks(out.response.message) <= 1, `${move} / ${question}: ${out.response.message}`);
      asked += marks(out.response.message);
    }
  assert.ok(asked > 0, "the check has something to count");
});

// 22 Dec review: the counsellor never asks for a contact detail, a full name, a birth date, an ID number or a password.
test("decide: a question that asks for a personal or secret detail is never shown; the page move answers instead", async () => {
  for (const question of ["What is your phone number?", "Can you share your Aadhaar number?", "What is your home address?", "What is your full name?", "What is your name?", "Could you give me your e-mail?", "Which email should we use?",
    "What is your date of birth?", "When is your birthday?", "What is your passport number?", "Can you tell me your password?", "What is the OTP you got?", "What is your WhatsApp number?", "What is your roll number?", "Where do you live?", "How can we contact you?", "What is your PAN card number?",
    "What is your surname?", "What is your nickname?", "What is your PAN?", "Can you give ur mail id?"]) {
    const opened = await vidysea(MG, dec({ move: "open_page", searchText: MG, countries: ["Germany"], question }));
    assert.equal(opened.response.message, `Opening the university search for "${MG}".`, question);
    for (const move of ["cross_question", "ask_why"] as const) {
      const asked = await vidysea(MG, dec({ move, searchText: MG, countries: ["Germany"], question }));
      assert.equal(asked.response.message, `Opening the university search for "${MG}".`, `${move}: ${question}`);
      assert.ok(asked.response.hostAction, question);
    }
  }
  for (const [lang, text, question] of [["hi", "जर्मनी में डेटा साइंस से मास्टर्स करना है", "आपका फोन नंबर क्या है?"], ["hi", "जर्मनी में डेटा साइंस से मास्टर्स करना है", "आपका पूरा नाम क्या है?"], ["hi", "जर्मनी में डेटा साइंस से मास्टर्स करना है", "आपके घर का पता क्या है?"], ["hi", "जर्मनी में डेटा साइंस से मास्टर्स करना है", "आपकी जन्म तिथि क्या है?"],
    ["hinglish", "mujhe Germany mein data science se masters karna hai", "Aapka phone number kya hai?"], ["hinglish", "mujhe Germany mein data science se masters karna hai", "Aapka poora naam kya hai?"], ["hinglish", "mujhe Germany mein data science se masters karna hai", "Aapke ghar ka pata kya hai?"], ["hinglish", "mujhe Germany mein data science se masters karna hai", "Aapki janam tithi kya hai?"], ["hinglish", "mujhe Germany mein data science se masters karna hai", "Aapka kya naam hai?"]] as const) {
    const out = await vidysea(text, dec({ move: "cross_question", lang, searchText: MG, countries: ["Germany"], question }));
    assert.equal(marks(out.response.message), 0, `${question}: ${out.response.message}`);
    assert.ok(out.response.hostAction, question);
  }
});

test("decide: a question that only sounds like one about a personal detail is still asked", async () => {
  for (const question of ["Do you already have a passport?", "Do you want to live in a big city or a small one?", "Which intake do you want?", "Do you want a mobile computing course or a general one?", "Do you want to live on campus?", "Would you like a course with a number of electives?"]) {
    const out = await vidysea(MG, dec({ move: "cross_question", searchText: MG, countries: ["Germany"], question }));
    assert.equal(out.response.message, question);
  }
});

test("25 Dec (T-23, S-24): the student's own budget amount leaves the advice before the money guard reads it", () => {
  const q = "UK ya Canada, MBA ke liye kaunsa better hai mere liye? budget 30 lakh hai";
  const rows: [string, string][] = [
    ["Aapke 30 lakh budget ko dekhte hue, UK behtar hai.", "Aapke budget ko dekhte hue, UK behtar hai."],
    ["Aapke ₹30 lakh ke budget mein UK behtar hai.", "Aapke budget mein UK behtar hai."],
    ["With a budget of around ₹30 lakh a year, the UK fits.", "With your budget, the UK fits."],
    ["A ₹30 lakh budget suits the UK.", "Your budget suits the UK."],
    ["With ₹30 lakh budget, the UK fits.", "With your budget, the UK fits."],
    ["Your ₹30 lakhs annual budget suits the UK.", "Your budget suits the UK."],
    ["Your budget (₹30 lakh) suits the UK.", "Your budget suits the UK."],
    ["Aapka budget 30 lakh dono jagah ke liye tight hai.", "Aapka budget dono jagah ke liye tight hai."],
    ["Since your budget is ₹30 lakh a year, the UK fits.", "With your budget, the UK fits."],
    ["Aapka budget 30 lakh hai, isliye UK behtar hai.", "Aapke budget ko dekhte hue, UK behtar hai."],
    ["आपके 30 लाख के बजट में UK बेहतर है।", "आपके बजट में UK बेहतर है।"],
    ["Your budget is ₹30 lakh a year.", "Your budget is ₹30 lakh."],
    ["Aapka budget 30 lakh har saal hai.", "Aapka budget 30 lakh hai."],
    ["Over ₹30 lakh budget, choices narrow.", "Over your budget, choices narrow."],
    ["Budget 30 lakh, tuition 20 lakh.", "Budget 30 lakh, tuition 20 lakh."],
    ["30 lakh budget is tight.", "Budget is tight."],
    ["**₹30 lakh** budget is enough.", "Budget is enough."],
    ["With a ₹30L budget, the UK fits.", "With your budget, the UK fits."],
    ["Most UK courses are over your ₹30 lakh budget.", "Most UK courses are over your budget."],
    ["Aapka budget 30 lakh rupees dono jagah ke liye tight hai.", "Aapka budget dono jagah ke liye tight hai."],
    // Taking the amount out would leave a stump or say something else: untouched.
    ...["Aapka budget 30 lakh rupees hai.", "आपका बजट 30 लाख रुपये है।", "आपका बजट 30 लाख रुपये है लेकिन फीस 40 लाख है।", "Your budget: ₹30 lakh.", "Aapka budget 30 lakh.", "Budget 30 lakh se kam rakhiye.",
      "Budget under ₹30 lakh is possible in Germany.", "Budget ₹30 lakh (about 35,000 USD) is tight."].map((s): [string, string] => [s, s]),
    // Questions keep both sides, and an amount that is asked about stays.
    ["Is your ₹30 lakh budget per year or for the whole course?", "Is your budget per year or for the whole course?"],
    ["Is your budget of ₹30 lakh per year or for the whole course?", "Is your budget per year or for the whole course?"],
    ["Kya aapka 30 lakh ka budget har saal ka hai ya poore course ka?", "Kya aapka budget har saal ka hai ya poore course ka?"],
    ["Is your budget ₹30 lakh a year?", "Is your budget ₹30 lakh a year?"],
    // Not the student's budget, or not beside the word: the guard still decides.
    ["Aapke 40 lakh budget mein UK behtar hai.", "Aapke 40 lakh budget mein UK behtar hai."],
    ["An MBA in the UK costs 30 lakh.", "An MBA in the UK costs 30 lakh."],
    ["Your budget is tight, as fees are 30 lakh.", "Your budget is tight, as fees are 30 lakh."],
    ["A budget of 130 lakh is high.", "A budget of 130 lakh is high."],
  ];
  for (const [said, shown] of rows) assert.equal(ownBudgetUnsaid(said, q), shown, said);
  assert.equal(ownBudgetUnsaid("Your budget is ₹25 lakh a year.", "My budget is 25 lakh per year. Ireland or Germany?"), "Your budget is ₹25 lakh a year.");
  const two = "tuition is 20 lakh, my budget is 30 lakh. Is it ok?";
  assert.equal(ownBudgetUnsaid("The budget of ₹20 lakh is not enough.", two), "The budget of ₹20 lakh is not enough.");
  assert.equal(ownBudgetUnsaid("Your budget of ₹30 lakh covers it.", two), "Your budget covers it.");
  assert.equal(ownBudgetUnsaid("The budget of ₹20 lakh is not enough.", "20 lakh fees with 30 lakh budget"), "The budget of ₹20 lakh is not enough.");
  const long = "budget ₹" + "1,".repeat(10_000), start = performance.now();
  assert.equal(ownBudgetUnsaid(long, `budget 30 lakh ${"30 lakh ".repeat(500)}`), long);
  assert.ok(performance.now() - start < 1000, "a long run of digits is read quickly");
  assert.equal(ownBudgetUnsaid("Your budget of ₹30 lakh covers it.", "I have 30 lakh for an MBA"), "Your budget covers it.");
  assert.equal(ownBudgetUnsaid("Aapke 30 lakh budget mein", "UK ya Canada?"), "Aapke 30 lakh budget mein");
  assert.equal(ownBudgetUnsaid("With a ₹30-40 lakh budget, the UK fits.", "budget 30 to 40 lakh"), "With your budget, the UK fits.");
});
test("25 Dec (T-23): both model paths hand on the advice without the student's own amount", async () => {
  const question = "UK or Canada for an MBA? My budget is 30 lakh.", said = "With your ₹30 lakh budget, the UK fits because the course is shorter.", ask = "Is your ₹30 lakh budget per year or for the whole course?";
  const web = await groundedGuidance(new MockGroundedAnswerer(async () => ({ text: `${said}\nNEXT: ${ask}`, sources: [] })), { question, replyLang: "en" });
  const model = await generalGuidance(new MockProvider({ responses: { "kb-general-guidance": { answer: said, ask } as never } }), { question, replyLang: "en" });
  for (const r of [web, model]) {
    assert.equal(r?.kind === "answer" ? r.text : "", "With your budget, the UK fits because the course is shorter.");
    assert.equal(r?.kind === "answer" ? r.next?.ask : "", "Is your budget per year or for the whole course?");
  }
});

// 25 Dec (S-24), live walk: "Since Canada is your saved target country, Germany offers ..." in a choice between Germany and Ireland.
test("S-24: in a choice between two countries, a saved country that is neither is not sent to the model; every other question keeps it", async () => {
  const facts = [{ key: "target_country", value: "Canada", source: "student-confirmed" }, { key: "budget", value: "25 lakh a year", source: "student-confirmed" }];
  const sent = async (question: string, f = facts) => {
    let seen: string[] = [];
    await generalGuidance({ generate: async (r: { input: { memory: { facts: { value: string }[] } } }) => { seen = r.input.memory.facts.map((x) => x.value); return { answer: "I would lean towards Ireland.", inScope: true }; } } as never,
      { question, replyLang: "en", memory: { messages: [], facts: f, revision: "r" } } as never);
    return seen;
  };
  const ask = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
  assert.match(choiceHint(ask), /choosing between/u);
  assert.deepEqual(await sent(ask + choiceHint(ask)), ["25 lakh a year"]);
  const later = "So which one do you recommend for me? (about the earlier question: comparing Germany and Ireland for computer science, budget 25 lakh, leaning towards Ireland)";
  assert.match(choiceHint(later), /still choosing between/u);
  assert.deepEqual(await sent(later + choiceHint(later)), ["25 lakh a year"]);
  assert.deepEqual(await sent(ask + choiceHint(ask), [{ key: "target_country", value: "Ireland", source: "student-confirmed" }]), ["Ireland"]);
  assert.deepEqual(await sent(ask + choiceHint(ask), [{ key: "target_country", value: "Canada, Germany", source: "vidysea" }]), ["Canada, Germany"]);
  // Every hint for two countries is read, in any name form; a home country stays.
  for (const q of ["Compare masters in Germany and Ireland", "Do I need IELTS for Germany or Ireland?", "UK or USA for a masters in data science, which is better for me?", "जर्मनी या आयरलैंड, मेरे लिए कौन सा बेहतर है?"]) {
    assert.notEqual(choiceHint(q), "", q);
    assert.deepEqual(await sent(q + choiceHint(q)), ["25 lakh a year"], q);
  }
  for (const key of ["country", "home_country", "country_of_residence"]) assert.deepEqual(await sent(ask + choiceHint(ask), [{ key, value: "India", source: "vidysea" }]), ["India"], key);
  for (const q of ["Which country should I choose?", "What should I do next for Canada?"]) assert.deepEqual(await sent(q + choiceHint(q)), ["Canada", "25 lakh a year"], q);
});

test("25 Dec (T-24): with no budget given, the hint for two countries sends no word about one; a given or saved budget keeps it", async () => {
  type Mem = { messages: { role: string; text: string }[]; facts: { key: string; value: string; source: string }[] };
  const model = async (question: string, mem?: Partial<Mem>) => {
    let seen = "";
    await generalGuidance({ generate: async (r: { input: { question: string } }) => { seen = r.input.question; return { answer: "I would lean towards Ireland.", inScope: true }; } } as never,
      { question, replyLang: "en", ...(mem ? { memory: { messages: [], facts: [], revision: "r", ...mem } } : {}) } as never);
    return seen;
  };
  const web = async (question: string) => {
    let seen = "";
    await groundedGuidance({ answer: async (r: { question: string }) => { seen = r.question; return { text: "I would lean towards Ireland.", sources: [] }; } } as never, { question, replyLang: "en" });
    return seen;
  };
  const first = "Germany or Ireland for computer science?", later = "I prefer English-speaking countries (about the earlier question: comparing Germany and Ireland for computer science)";
  const next = "fine, what is my next step? (about the earlier question: comparing Germany and Ireland for computer science, leaning towards Ireland)";
  for (const q of [first, later, next]) for (const send of [model, web]) {
    const out = await send(q + choiceHint(q));
    assert.ok(out.startsWith(q), out);
    assert.match(out, /choosing between Germany and Ireland/u);
    assert.doesNotMatch(out, /budget/iu, out);
    assert.match(out, /Give an amount only when a shown source gives it/u);
  }
  for (const q of ["Germany or Ireland for computer science? My budget is 25 lakh", "जर्मनी या आयरलैंड? मेरा बजट 25 लाख है", "Germany or Ireland, which is more affordable for me?", "What next? (about the earlier question: comparing Germany and Ireland for computer science, budget 25 lakh)"])
    for (const send of [model, web]) assert.equal(await send(q + choiceHint(q)), q + choiceHint(q), q);
  assert.match(await model(first + choiceHint(first), { facts: [{ key: "annual_budget", value: "25 lakh", source: "vidysea" }] }), /'your budget'/u);
  assert.match(await model(first + choiceHint(first), { messages: [{ role: "user", text: "my budget is 25 lakh" }] }), /'your budget'/u);
  assert.doesNotMatch(await model(first + choiceHint(first), { messages: [{ role: "assistant", text: "Tell me your budget." }] }), /budget/iu);
  // Review: a cost question also carries the official figures of the two places, whose own words ("cheaper") are not the student's.
  for (const q of ["Germany or Ireland, cost of living for masters?", "Germany ya Ireland, kharcha kitna hoga?"]) {
    assert.match(guidanceHint(q), /cheaper/u, q);
    for (const send of [model, web]) assert.doesNotMatch(await send(q + guidanceHint(q) + choiceHint(q)), /budget/iu, q);
  }
  // Asking for the budget is another thing: the comparison on equal points keeps its question.
  const even = "Compare masters in Germany and Ireland";
  assert.equal(await model(even + choiceHint(even)), even + choiceHint(even));
});

test("25 Dec (T-24): the next step is a step, not the comparison once more", () => {
  const q = "fine, what is my next step? (about the earlier question: comparing Germany and Ireland for computer science, leaning towards Ireland)";
  assert.doesNotMatch(choiceHint(q), /covers both countries|sets the two countries side by side/u);
  assert.match(choiceHint(q), /first sentence is the step itself/u);
  assert.match(choiceHint("So which one? (about the earlier question: comparing Germany and Ireland for computer science)"), /covers both countries/u);
});

test("25 Dec (T-22): a field of study or work is not a person's name; a person still is", () => {
  for (const o of ["Work in Renewable Energy", "A career in Software Development", "Jobs in Digital Marketing", "Careers in Public Health", "Lead in Hospitality Tourism"]) assert.ok(!likelyPersonName(o), o);
  for (const o of ["Talk to Rahul Sharma", "Ask Dr Mehta", "Meet Priya Nair"]) assert.ok(likelyPersonName(o), o);
});

test("25 Dec (T-15): a preference the student never stated leaves the reply, the advice stays", () => {
  const q = "Should I take IELTS or TOEFL for Canada?";
  for (const [said, shown] of [
    ["Since you prefer using TOEFL, check that each university takes it.", "Check that each university takes it."],
    ["Both are accepted. Because you prefer computer tests, TOEFL may suit you.", "Both are accepted. TOEFL may suit you."],
    ["Given your preference for speaking to a person, IELTS may suit you.", "IELTS may suit you."],
    ["If you prefer speaking to a person, IELTS may suit you.", "If you prefer speaking to a person, IELTS may suit you."],
    ["Since you prefer TOEFL, and want a quick test, book early.", "Since you prefer TOEFL, and want a quick test, book early."],
    ["Since you prefer Germany, which is cheap, apply early.", "Since you prefer Germany, which is cheap, apply early."],
    ["Kyunki aap TOEFL prefer karte hain, isliye pehle university ki list dekhiye.", "Pehle university ki list dekhiye."],
    ["चूंकि आपको TOEFL पसंद है, पहले यूनिवर्सिटी की सूची देखिए।", "पहले यूनिवर्सिटी की सूची देखिए।"],
    ["Kyunki aapko drones pasand hain, aur maths bhi, robotics dekhiye.", "Kyunki aapko drones pasand hain, aur maths bhi, robotics dekhiye."],
    ["Since you like drones, robotics may suit you.", "Since you like drones, robotics may suit you."],
  ] as const) assert.equal(unsaidPreference(said, q), shown);
  const own = "Since you prefer using TOEFL, check that each university takes it.";
  for (const said of ["I prefer TOEFL, is it fine?", "I am leaning to TOEFL", "mujhe TOEFL pasand hai", "मुझे TOEFL पसंद है"]) assert.equal(unsaidPreference(own, said), own, said);
  assert.equal(unsaidPreference(own, q, [{ key: "preferred_exam" }]), own, "a saved fact may be the ground for it");
  const long = "Since you prefer ".repeat(4000), at = Date.now();
  unsaidPreference(long, q); assert.ok(Date.now() - at < 1000);
});

test("25 Dec (S-WN, phone): ideas made from what the student told end with a question even when the model gave none", () => {
  for (const [lang, ideas] of [["en", "Robotics fits the drones you build."], ["hi-Latn", "Robotics aapke drones se judta hai."], ["hi", "रोबोटिक्स आपके ड्रोन से जुड़ता है।"]] as const) {
    assert.ok(toldCareersText("No result is saved.", lang, ideas, undefined)!.endsWith(TOLD_CAREERS[lang].pick), lang);
    assert.equal((toldCareersText("No result is saved.", lang, ideas, "Which one?")!.match(/\?/gu) ?? []).length, 1, lang);
  }
  assert.equal((toldCareersText("No result is saved.", "en", "Robotics fits. Which part do you enjoy?", undefined)!.match(/\?/gu) ?? []).length, 1);
});

// 25 Dec (T-12, review): the model leaves tuition out only when the official fee lines are printed under its words, by the rule that prints them.
test("an even-handed comparison leaves tuition out only where the official fee lines stand below", () => {
  for (const q of ["Compare masters in computer science in Canada and Australia for an Indian student", "Compare masters in data science in the UK and Ireland"]) {
    assert.match(choiceHint(q), /same three points.*Write nothing about how high tuition fees are/u, q);
  }
  for (const q of ["Tell me the difference between a masters in Canada and Germany", "Compare universities in Canada and Australia", "Compare masters in Canada and Japan"]) {
    assert.match(choiceHint(q), /same four points in the same order: how high international fees/u, q);
    assert.doesNotMatch(choiceHint(q), /Write nothing about how high/u, q);
  }
});

test("29 Dec S-24: Germany against a fee-charging country has one pick, decided in code from the student's words, the same on a fresh ask and on the follow-up", () => {
  const ask = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
  const later = (lean: string) => `So which one do you recommend for me? (about the earlier question: comparing Germany and Ireland for computer science, budget 25 lakh, English-taught, leaning towards ${lean})`;
  for (const hint of [choiceHint(ask), choiceHint(later("Ireland")), choiceHint(later("Germany"))]) {
    assert.match(hint, /The pick is already decided: Ireland\./u, hint);
    assert.match(hint, /English-taught courses/u);
    assert.match(hint, /what would change the pick/u);
    assert.match(hint, /Never name the student's own study level/u);
  }
  // no English wish, a budget wish: Germany; and no wish at all or another pair: no decided pick
  assert.match(choiceHint("Germany or Ireland for computer science? My budget is 25 lakh. Which is better for me?"), /The pick is already decided: Germany\./u);
  assert.doesNotMatch(choiceHint("UK or USA for a masters in data science, which is better for me?"), /already decided/u);
});

test("29 Dec S-WN: the no-assessment career instruction asks for the student's own facts in plain words, not form language (instruction only)", async () => {
  const { TOLD_CAREERS_HINT } = await import("../src/student/lang.js");
  assert.match(TOLD_CAREERS_HINT, /own facts as the reasons in plain words/u);
  assert.match(TOLD_CAREERS_HINT, /never in form language such as 'within your stated budget'/u);
});

test("29 Dec S-24 review: the pick never claims the budget covers fees; a small budget keeps Germany even with English wanted; the level rule is on every pair hint", () => {
  const small = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 5 lakh. Which is better for me?";
  const big = "Germany or Ireland for computer science? I prefer English-taught programmes and my budget is 25 lakh. Which is better for me?";
  assert.match(choiceHint(small), /The pick is already decided: Germany\./u);
  assert.match(choiceHint(small), /mostly charge no tuition fee/u);
  assert.match(choiceHint(big), /The pick is already decided: Ireland\./u);
  for (const h of [choiceHint(small), choiceHint(big)]) {
    assert.doesNotMatch(h, /budget still covers|covers lower-fee/u, h);
    assert.match(h, /Never name the student's own study level/u);
  }
  assert.match(choiceHint("Compare Germany and Ireland for computer science"), /Never name the student's own study level/u);
  assert.match(choiceHint("Do I need IELTS for Germany or Ireland?"), /Never name the student's own study level/u);
});

test("29 Dec S-24 review: a level the student never stated is not said back; a stated level stays", async () => {
  const { withoutGuessedLevel } = await import("../src/student/lang.js");
  const r = "I would lean towards Germany, because for your bachelor's in computer science your budget goes further.";
  assert.equal(withoutGuessedLevel(r, "Germany or Ireland for computer science?"), "I would lean towards Germany, because for your course in computer science your budget goes further.");
  assert.equal(withoutGuessedLevel(r, "which is better", [{ key: "intended_degree", value: "masters" }]).includes("your course"), true, "a saved master's does not make it a bachelor's");
  assert.equal(withoutGuessedLevel(r, "I want to do a bachelor's in computer science"), r);
  assert.equal(withoutGuessedLevel("Your master's course fits.", "x", [{ key: "degree_level", value: "masters" }]), "Your master's course fits.");
  // "be" and "ma" are ordinary words; BE and MS in capitals are degrees.
  assert.equal(withoutGuessedLevel("Your bachelor's course lasts 3 years.", "I will be happy with anything", [{ key: "study_level", value: "Master's" }]), "Your course lasts 3 years.");
  assert.equal(withoutGuessedLevel("For your master's, Ireland is short.", "meri ma bolti hai Ireland"), "For your course, Ireland is short.");
  assert.equal(withoutGuessedLevel("For your master's, Ireland is short.", "MS in data science, which is better?"), "For your master's, Ireland is short.");
  assert.equal(withoutGuessedLevel("Your bachelor's fits.", "I did BE in Pune"), "Your bachelor's fits.");
});

test("29 Dec S-24 recheck: the budget is read in digits and other currencies; a reply in English is no wish for English-taught courses", async () => {
  const { choiceHint } = await import("../src/student/graph.js");
  const pick = (q: string): string | undefined => /already decided: (\w+)/u.exec(choiceHint(q))?.[1];
  const ask = (x: string): string => `Germany or Ireland for computer science, which do you recommend? ${x}`;
  for (const x of ["I want English-taught courses and my budget is 5,00,000.", "I want English-taught courses, my budget is 10k euros.", "I want English-taught courses and my budget is 8 lakhs."]) assert.equal(pick(ask(x)), "Germany", x);
  for (const x of ["I want English-taught courses and my budget is 25,00,000.", "I want English-taught courses and my budget is 25 lakhs.", "I want English-taught courses."]) assert.equal(pick(ask(x)), "Ireland", x);
  for (const x of ["Please explain in English.", "I don't want to study in English."]) assert.notEqual(pick(ask(x)), "Ireland", x);
});

test("29 Dec review: 'not only in English' does not say the student wants English-taught", async () => {
  const { ENGLISH_TAUGHT_RE } = await import("../src/student/classify.js");
  assert.equal(ENGLISH_TAUGHT_RE.test("I speak German so not only in English is fine"), false);
  assert.equal(ENGLISH_TAUGHT_RE.test("not in English please, German is fine"), false);
  for (const t of ["English-taught programmes", "only in English", "taught in English", "I want it in English", "english medium"]) assert.equal(ENGLISH_TAUGHT_RE.test(t), true, t);
});

// 29 Dec (S-25): no stiff "No assessment is needed" sentence beside the plain first paragraph, and no target country the saved facts do not say.
test("S-25 told careers: the stiff 'no assessment is needed' opening is cut, the plain notice stands once", () => {
  for (const ideas of [
    "No assessment list is needed to see some strong directions: drone systems engineering fits because you like building drones. Which one first?",
    "No assessment is needed to see your likely directions: drone systems engineering fits because you like building drones. Which one first?",
    "You do not need an assessment to see your likely directions: drone systems engineering fits because you like building drones. Which one first?",
  ]) {
    const m = toldCareersText("You haven't finished any PathLynks assessment yet.", "en", ideas, undefined)!;
    assert.doesNotMatch(m, /needed|need an assessment/i, m);
    assert.match(m, /\n\nDrone systems engineering fits because you like building drones\./u, m);
    assert.equal((m.match(/assessment/giu) ?? []).length, 1, m);
  }
  // close misses stay as they were
  const keep = toldCareersText("None finished.", "en", "Robotics fits you. An assessment would give a clearer list. Which part do you enjoy?", undefined)!;
  assert.match(keep, /An assessment would give a clearer list\./u);
});

test("S-25 told careers: a sentence naming a target country the saved details do not say is dropped; the saved one stays", () => {
  const facts = [{ key: "target-country", value: "Germany" }, { key: "interest", value: "building drones" }];
  const ideas = "Drone engineering fits you. With Canada as your target country, look at co-op programmes. Software roles in Germany suit your target country. Which first?";
  const m = toldCareersText("None finished.", "en", ideas, undefined, [], facts)!;
  assert.doesNotMatch(m, /Canada/u, m);
  assert.match(m, /Germany suit your target country/u, m);
  // no saved country at all: a sentence that states one as the student's target is not shown
  const none = toldCareersText("None finished.", "en", ideas, undefined, [], [{ key: "interest", value: "drones" }])!;
  assert.doesNotMatch(none, /target country/u, none);
  assert.match(none, /Drone engineering fits you\./u);
  // a country named without claiming it is the student's target stays
  // Review 2: a question about the country states nothing, and "as your target" with no country named is advice.
  for (const x of ["Which is your preferred destination, Germany or Canada?", "Is Canada your dream destination?", "Robotics fits. As your target is a good rank, plan well."])
    assert.ok(toldCareersText("None finished.", "en", `Robotics fits you. ${x}`, undefined, [], facts)!.includes(x), x);
  assert.ok(!toldCareersText("None finished.", "en", "Robotics fits you. Canada is your dream destination.", undefined, [], facts)!.includes("Canada"));
  const talk = toldCareersText("None finished.", "en", "Canada has co-op programmes. Which first?", undefined, [], facts)!;
  assert.match(talk, /Canada has co-op programmes/u);
});

// 29 Dec (review fix E): the stiff opening goes only when it is all there is; breaks stay; Hinglish and Hindi target claims are checked too.
test("E1: real content that starts like the stiff phrase is kept; Hinglish and Hindi stiff openings go", () => {
  const none = "None finished.";
  const keep1 = toldCareersText(none, "en", "Without an assessment, I cannot rank them, but robotics fits you because you build drones. Which one first?", undefined)!;
  assert.match(keep1, /Without an assessment, I cannot rank them, but robotics fits you/u, keep1);
  const keep2 = toldCareersText(none, "en", "You do not need an assessment to apply, but drone engineering fits your interest. Which first?", undefined)!;
  assert.match(keep2, /to apply, but drone engineering/u, keep2);
  const hl = toldCareersText(none, "hi-Latn", "Assessment ki zaroorat nahi hai: drone engineering aapke shauk se milti hai. Pehle kaun si?", undefined)!;
  assert.doesNotMatch(hl, /zaroorat/u, hl);
  assert.match(hl, /Drone engineering aapke shauk/u, hl);
  const hi = toldCareersText(none, "hi", "आकलन की ज़रूरत नहीं है: ड्रोन इंजीनियरिंग आपके शौक से मिलती है। पहले कौन सी?", undefined)!;
  assert.doesNotMatch(hi, /ज़रूरत नहीं/u, hi);
  assert.match(hi, /ड्रोन इंजीनियरिंग आपके शौक/u, hi);
});

test("E2: paragraphs and bullets stay as written; a dropped sentence leaves the other lines alone", () => {
  const ideas = "Robotics fits you.\n\n- Drone systems\n- Embedded software\n\nWhich first?";
  const m = toldCareersText("None finished.", "en", ideas, undefined)!;
  assert.ok(m.endsWith(ideas), m);
  const cut = toldCareersText("None finished.", "en", "No assessment is needed.\n\n- Drone systems\n- Embedded software\n\nWhich first?", undefined)!;
  assert.ok(cut.endsWith("- Drone systems\n- Embedded software\n\nWhich first?"), cut);
});

test("E3: target claims in Hinglish and Hindi are checked against the saved country, a correct Hindi sentence stays", () => {
  const facts = [{ key: "target-country", value: "Germany", source: "student-confirmed" }];
  const hl = toldCareersText("None.", "hi-Latn", "Robotics aapko suit karti hai. Aapka target country Canada hai, wahan co-op hota hai. Pehle kaun si?", undefined, [], facts)!;
  assert.doesNotMatch(hl, /Canada/u, hl);
  const hi = toldCareersText("None.", "hi", "रोबोटिक्स आपको सूट करती है। आपका लक्ष्य देश कनाडा है। आपके पसंदीदा देश कनाडा में को-ऑप होता है। आपके लक्ष्य देश जर्मनी के लिए यह अच्छा है। पहले कौन सी?", undefined, [], facts)!;
  assert.doesNotMatch(hi, /कनाडा/u, hi);
  assert.match(hi, /जर्मनी के लिए/u, hi);
});

test("E4: the saved target follows one order: the newest the student confirmed in the chat, else the signed profile; every alias counts", () => {
  const ideas = "Robotics fits you. Your target country is Germany, which suits it. Your target country is Canada, which has co-op. Which first?";
  const both = [{ key: "target-country", value: "Germany", source: "pathlynks" }, { key: "preferred_countries", value: "Canada", source: "student-confirmed" }];
  const m = toldCareersText("None.", "en", ideas, undefined, [], both)!;
  assert.match(m, /Canada, which has co-op/u, m);
  assert.doesNotMatch(m, /Germany, which suits/u, m);
  const signedOnly = toldCareersText("None.", "en", ideas, undefined, [], [{ key: "target-country", value: "Germany", source: "pathlynks" }])!;
  assert.match(signedOnly, /Germany, which suits/u, signedOnly);
  assert.doesNotMatch(signedOnly, /Canada, which/u, signedOnly);
});
