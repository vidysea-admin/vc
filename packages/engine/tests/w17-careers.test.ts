// 30 Dec (w17 careers): guest career answers on PathLynks. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { detectLanguageOffline } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";
import { withoutAssumedClass } from "../src/tools/catalog.js";
import { guestFixedReply, nextStepReply } from "../src/student/career-facts.js";
import { yearsReplyFixed, CAREERS, yearsComparison } from "../src/student/career-facts.js";

type Opt = { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; modelFails?: boolean; text?: string; screen?: "critical" };
type Out = { message: string; json: string; state: string; chips: string[]; sources: string[]; counts: Record<string, number>; response: Awaited<ReturnType<typeof runStudentTurn>>["response"] };
/** A guest turn with counted calls: the privacy judge answers "general"; the model and the web say a vague line (or fail). */
async function guest(text: string, o: Opt = {}): Promise<Out> {
  const counts: Record<string, number> = { judge: 0, model: 0, web: 0, kb: 0, screen: 0 };
  const kbBase = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const kb = new Proxy(kbBase, { get: (t, k, r) => { const v = Reflect.get(t, k, r); return typeof v === "function" ? (...a: unknown[]) => { counts.kb!++; return (v as (...x: unknown[]) => unknown).apply(t, a); } : v; } });
  const real: LlmProvider = new MockProvider({ responses: { "kb-general-guidance": { answer: "It depends on the course.", inScope: true } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    counts.model!++;
    if (o.modelFails) throw new Error("model down");
    if (o.text !== undefined) return { answer: o.text, inScope: true } as T;
    return real.generate(req);
  } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    counts.judge!++;
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test" } as T;
  } };
  const screenProvider = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => { counts.screen!++; return { severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" } as T; } } as LlmProvider;
  const d = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => { counts.web!++; if (o.modelFails) throw new Error("web down"); return { text: "Tuition varies by university.", sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screenProvider } } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "pathlynks-preprod", ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", json: JSON.stringify(r), state: r.state, chips: chipsOf(r.ui), sources: r.sources.map((x) => x.url ?? ""), counts, response: r };
}
/** The labels of the next-step chips the widget shows (the `Chips` component of the reply's surface). */
const chipsOf = (ui: unknown): string[] => (JSON.stringify(ui ?? []).match(/"component":"Chips","items":(\[[^\]]*\])/u) ? (JSON.parse(/"component":"Chips","items":(\[[^\]]*\])/u.exec(JSON.stringify(ui))![1]!) as { label: string }[]).map((c) => c.label) : []);

const FEW = "Which of these needs the least years of study?";
const lead = (t: string): string => t.split("\n")[0]!;
const rows = (t: string): string[] => t.split("\n").filter((x) => x.startsWith("- "));
const low = (row: string): number => Number(/: (?:about )?(\d+)/u.exec(row)?.[1]);

test("w17 point 1: the lead never contradicts the order of the list (maths set)", () => {
  const q = `${FEW} (among software developer, financial analyst, data scientist, actuary)`;
  for (const [lang, word] of [["en", /Financial analyst needs the least study, usually 3 years; software developer can also take 3, or up to 4\./u], ["hi-Latn", /Financial analyst aur software developer/u], ["hi", /Financial analyst और software developer|फाइनेंशियल/u]] as const) {
    const t = yearsReplyFixed(q, "x", lang);
    const r = rows(t);
    assert.equal(r.length, 4, t);
    // the table is sorted by years, shortest first, and the lead names exactly the rows of the lowest figure
    assert.ok(/Financial analyst/u.test(r[0]!), t);
    assert.ok(/Software developer/u.test(r[1]!), t);
    assert.ok(/Data scientist/u.test(r[2]!), t);
    assert.ok(/Actuary/u.test(r[3]!), t);
    assert.doesNotMatch(lead(t), /[Dd]ata scientist/u, `data scientist (4 years) is not among the shortest: ${t}`);
    assert.doesNotMatch(lead(t), /[Aa]ctuary/u, t);
    if (lang === "en") assert.match(lead(t), new RegExp(word.source, "iu"), t);
  }
});
test("w17 point 1: the actuary line names the 3-year start beside the full qualification", () => {
  const q = `${FEW} (among software developer, financial analyst, data scientist, actuary)`;
  const en = yearsReplyFixed(q, "x", "en");
  assert.match(en, /- Actuary: 5 to 8 years to qualify fully/u, en);
  assert.match(en, /- Actuary:[^\n]*3-year degree to start/u, en);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /- Actuary:[^\n]*3 saal ki degree se shuru/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /- (?:Actuary|एक्चुअरी):[^\n]*3 साल की डिग्री से शुरू/u);
});
test("w17 point 1: ties and other sets keep lead and list in step", () => {
  const sets: string[][] = [["data analyst", "financial analyst", "journalist"], ["pilot", "software developer", "journalist"], ["doctor", "engineer", "lawyer", "designer"], ["animator", "data scientist", "actuary"], ["software developer", "financial analyst", "data analyst"]];
  for (const set of sets) {
    const opts = set.map((n) => ({ career: CAREERS.find((c) => c.name === n)!, label: n }));
    const t = yearsComparison(opts, "en");
    const r = rows(t);
    assert.equal(r.length, set.length, t);
    // rows in non-decreasing order of their first figure
    const figs = r.map(low);
    assert.deepEqual(figs, [...figs].sort((a, b) => a - b), t);
    // the careers named in the lead are the first rows of the list, never a later one
    const flags = r.map((x) => lead(t).toLowerCase().includes(x.slice(2, x.indexOf(":")).toLowerCase()));
    assert.ok(flags[0], t);
    assert.deepEqual(flags, [...flags].sort((x, y) => Number(y) - Number(x)), t);
    const firstTop = Math.max(...[...t.matchAll(/^- [^\n:]+: (?:about )?\d+(?: and a half)?(?: to (\d+))?/gmu)].slice(0, 1).map((m) => Number(m[1] ?? low(r[0]!))));
    for (const [i, row] of r.entries()) if (!flags[i]) assert.ok(low(row) >= firstTop, `${row} is later than the shortest range: ${t}`);
  }
});

test("w17 point 4: a general Class 12 is a step of the path and is never cut; no cut leaves a broken sentence", () => {
  const sentences = [
    "After completing your Class 12 with Physics, Chemistry and Biology, you take NEET.",
    "You need your Class 12 with Physics and Maths before JEE.",
    "Finish your Class 12 in the science stream first.",
    "Your Class 12 marks matter for the cutoffs.",
    "Pass your Class 12 from a recognised board, then apply.",
    "Class 12 ke baad aap apni Class 12 PCB ke saath NEET dete hain.",
    "12वीं में भौतिकी, रसायन और जीव विज्ञान के साथ आप नीट देते हैं।",
    "Since you are in Class 12, you can prepare now.",
    "You are in Class 10, so choose a stream.",
    "As a Class 9 student you can still choose any stream.",
  ];
  for (const t of sentences) {
    const out = withoutAssumedClass(t, []);
    assert.doesNotMatch(out, /\byour\s+(?:with|in|and|or|from|then|before|after|marks?\s*$)\b/iu, `${t} -> ${out}`);
    assert.doesNotMatch(out, /^\s*$/u, t);
  }
  assert.equal(withoutAssumedClass(sentences[0]!, []), sentences[0]);
  assert.equal(withoutAssumedClass(sentences[1]!, []), sentences[1]);
  assert.equal(withoutAssumedClass(sentences[2]!, []), sentences[2]);
  assert.match(withoutAssumedClass(sentences[5]!, []), /Class 12 PCB/u);
  assert.equal(withoutAssumedClass(sentences[6]!, []), sentences[6]);
  // a class the student never gave is still removed as a claim about them
  assert.doesNotMatch(withoutAssumedClass(sentences[8]!, []), /Class 10/u);
  assert.doesNotMatch(withoutAssumedClass(sentences[7]!, []), /Class 12,/u);
});

test("w17 point 3: the drone pilot ask gets both parts from the rules, in three languages", () => {
  const q = "What does a drone pilot do and how do I become one?";
  for (const [lang, q2, steps] of [["en", q, /18 to 65[\s\S]*Class 10[\s\S]*authorised remote pilot training organisation[\s\S]*Remote Pilot Certificate/u], ["hi-Latn", "Drone pilot kya kaam karta hai aur kaise banu?", /18 se 65[\s\S]*10th pass[\s\S]*Remote Pilot Certificate/u], ["hi", "ड्रोन पायलट क्या काम करता है और कैसे बनूँ?", /18 से 65[\s\S]*10वीं पास[\s\S]*रिमोट पायलट सर्टिफ़िकेट/u]] as const) {
    const r = guestFixedReply(q2, lang)!;
    assert.ok(r !== undefined, q2);
    assert.match(r.text, steps, r.text);
    assert.ok(r.sources.some((x) => /egazette/u.test(x.url ?? "")), "official source");
    assert.doesNotMatch(r.text, /₹|lakh|rs\.?\s*\d/iu);
  }
  assert.equal(guestFixedReply("Tell me about dogs", "en"), undefined);
});

test("w17 point 3: live guest turn: the drone ask is the checked text whatever the model says", async () => {
  for (const text of ["It is a fun job.", "A drone pilot earns 50000 a month.", ""]) {
    const o = await guest("What does a drone pilot do and how do I become one?", { text });
    assert.match(o.message, /18 to 65/u, o.message);
    assert.match(o.message, /Remote Pilot Certificate/u, o.message);
    assert.doesNotMatch(o.message, /50000|fun job/u, o.message);
    assert.equal(o.counts.model, 0, "no model call");
  }
});

// ---- point 2: a checked next step for a guest who has settled on, or is choosing between, fields the chat knows ----
const T08 = [{ q: "I like computers and drawing", a: "Here are a few nearby options. - Game Design - Animation and VFX - Graphic Design" }, { q: "should I pick design or computer science?", a: "Design could be a good fit. Computer science could also suit you well." }];
test("w17 point 2: T-08 turn 3 on PathLynks is the checked next step: one project touching both fields, a school check, the Career Library, one question; no model, no web call", async () => {
  const same: string[] = [];
  for (const text of ["Try a small project.", "Design focuses on visual layouts while computer science deals with logic.", "I cannot say."]) {
    const o = await guest("fine, what is my next step?", { context: T08, text });
    assert.match(o.message, /This week:[^\n]*web page[^\n]*paper/u, o.message);
    assert.match(o.message, /At school:[^\n]*Computer Science/u, o.message);
    assert.match(o.message, /Career Library/u);
    assert.match(o.message, /Which part did you enjoy more/u);
    assert.equal(o.counts.model, 0, "no model call");
    assert.equal(o.counts.web, 0, "no web call");
    assert.doesNotMatch(o.message, /Google|YouTube|Udemy|Coursera|Canva|Figma|Scratch|W3Schools|Khan/iu);
    assert.ok(/Career Library/u.test(o.json) && /"component":"ToolCard"/u.test(o.json), `the site's tool cards stay: ${o.json.slice(0, 600)}`);
    same.push(o.message);
  }
  assert.equal(new Set(same).size, 1, "the same on every device");
  const hl = await guest("mera next step kya hai?", { context: [{ q: "I like computers and drawing", a: "x" }, { q: "design ya computer science?", a: "y" }], text: "x" });
  assert.match(hl.message, /Is hafte:/u, hl.message);
});
test("w17 point 2: not on Vidysea, not for study abroad, not for a choice with one unknown side", async () => {
  const v = await guest("fine, what is my next step?", { partner: "vidysea-dev", context: T08, text: "Model words." });
  assert.doesNotMatch(v.message, /This week:/u, v.message);
  const abroad = await guest("fine, what is my next step?", { context: [{ q: "Germany or Ireland for computer science?", a: "Both have options." }], text: "Model words." });
  assert.doesNotMatch(abroad.message, /This week:/u, abroad.message);
  assert.equal(nextStepReply('what should I do next? (follow-up to: "Should I choose architecture or engineering?")', "en"), undefined);
  assert.equal(nextStepReply('what should I do next? (follow-up to: "Should I study computer science in Germany?")', "en"), undefined);
  assert.equal(nextStepReply('what should I do next? (follow-up to: "design ya doctor?")', "en"), undefined);
});
test("w17 point 2: the same in Hinglish and Hindi, and one field alone", () => {
  const two = '(follow-up to: "should I pick design or computer science?")';
  const hl = nextStepReply(`mera next step kya hai? (follow-up to: "design ya computer science?")`, "hi-Latn")!;
  assert.match(hl.text, /Is hafte:[^\n]*(?:web page|website)/u, hl.text);
  const hi = nextStepReply(`अगला कदम क्या है? (follow-up to: "डिज़ाइन या कंप्यूटर साइंस?")`, "hi")!;
  assert.match(hi.text, /इस हफ़्ते:/u, hi.text);
  const en = nextStepReply(`what is my next step? ${two}`, "en")!;
  assert.ok(en.text.includes("This week:"));
  const doc = nextStepReply('what should I do next? (follow-up to: "I want to become a doctor")', "en")!;
  assert.match(doc.text, /Biology/u, doc.text);
  assert.doesNotMatch(doc.text, /web ?page/iu);
  for (const f of ["law", "sports", "teacher", "commerce", "data science", "animation", "engineering", "civil services"]) {
    const r = nextStepReply(`what is my next step? (follow-up to: "I like ${f}")`, "en");
    assert.ok(r !== undefined && /This week:/u.test(r.text) && /At school:/u.test(r.text) && /Career Library/u.test(r.text), f);
  }
});
test("w17 point 2: no field word, a pure next-step ask of another topic, or free text gives the normal way", () => {
  assert.equal(nextStepReply('what is my next step? (follow-up to: "which country is cheaper for a masters")', "en"), undefined);
  assert.equal(nextStepReply('what is my next step? (follow-up to: "I feel hopeless about my future, maybe design")', "en"), undefined);
  assert.equal(nextStepReply("what is my next step?", "en"), undefined);
  assert.equal(nextStepReply('what is my next step for the IELTS exam? (follow-up to: "design or computer science?")', "en"), undefined);
  // three fields open: nothing is guessed
  assert.equal(nextStepReply('what is my next step? (follow-up to: "law or sports or design?")', "en"), undefined);
});

// ---- point 5: the chips of a career answer on Vidysea name the career ----
import { siteFollowUps } from "../src/tools/catalog.js";
test("w17 point 5: chips of a career answer name the career in all three languages; without a career they are unchanged", async () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const named = siteFollowUps("What does an actuary do?", "vidysea-dev", lang, true, [], "actuary")!;
    assert.equal(named.length, 3);
    for (const c of named) { assert.match(c.label, /^Actuary: /u, c.label); assert.match(c.ask, /Actuary|actuary/u, c.ask); }
    const plain = siteFollowUps("What does an actuary do?", "vidysea-dev", lang, true)!;
    assert.equal(plain.length, 3);
    assert.doesNotMatch(plain[0]!.label, /Actuary/u);
  }
  const en = siteFollowUps("x", "vidysea-dev", "en", true, [], "actuary")!;
  assert.equal(en[0]!.ask, "Which degree do I need to become an actuary?");
  assert.equal(siteFollowUps("x", "vidysea-dev", "en", true, [], "data scientist")![1]!.ask, "How many years of study does it take to become a data scientist?");
  const o = await guest("What does an actuary do?", { partner: "vidysea-dev", text: "An actuary works with risk." });
  assert.ok(o.chips.some((c) => /^Actuary: /u.test(c)), o.chips.join("|"));
});

test("w17 point 6: a closing 'since you are in Class 11 commerce' that repeats the same words in one sentence is dropped", () => {
  const t = "For your bachelor's degree after Class 11 commerce, you can explore a BCA or a BSc in Data Science, since you are in Class 11 commerce.";
  for (const given of [[11], []] as const) {
    const out = withoutAssumedClass(t, given);
    assert.equal((out.match(/Class 11 commerce/gu) ?? []).length, 1, out);
    assert.match(out, /BSc in Data Science\.$/u, out);
  }
  // a single mention, or a different class, is left to the older rules
  assert.equal(withoutAssumedClass("Since you are in Class 11 commerce, look at BCom.", [11]), "Since you are in Class 11 commerce, look at BCom.");
  assert.match(withoutAssumedClass("After Class 12 commerce you can join BCom, since you are in Class 11 commerce.", [11, 12]), /Class 12 commerce[\s\S]*Class 11 commerce/u);
});

// ---- review repairs (30 Dec) ----
import { dronePilotReply } from "../src/student/career-facts.js";
test("w17 point 2 review: a field the student turns down, one others want, a younger child or a graduate gets no fixed next step; plain doubt still does", () => {
  const of = (before: string, own = "what is my next step?") => nextStepReply(`${own} (follow-up to: "${before}")`, "en");
  for (const before of ["I do not want to become a doctor", "I don't like computers", "I don\u2019t like computers", "mujhe engineering nahi karni", "मुझे डॉक्टर नहीं बनना", "I hate commerce", "I am scared of engineering", "my parents want me to become a doctor",
    "papa chahte hain ki main engineer banu", "मेरे पापा चाहते हैं कि मैं डॉक्टर बनूँ", "I am in class 6 and I like computers", "I am in 7th and I like sports", "I am a graduate, I like design", "I am working in commerce", "I am in second year of law"]) assert.equal(of(before), undefined, before);
  for (const before of ["I am not sure, design or computer science?", "I can't decide between design and computer science", "samajh nahi aa raha, design ya computer science?", "I am in class 10 and I like computers", "I am in 11th and I like law", "I want to become a doctor", "I like computers"]) assert.ok(of(before), before);
});
test("w17 point 1 review: a drone pilot ask that also wants the pay or the cost is not answered by the fixed text", () => {
  assert.ok(dronePilotReply("What does a drone pilot do and how do I become one?", "en"));
  for (const q of ["What does a drone pilot do, how do I become one and how much does it pay?", "What does a drone pilot do and how can I become one, what are the fees?", "drone pilot kya karta hai, kaise bane aur salary kitni hai?"]) assert.equal(dronePilotReply(q, "en"), undefined, q);
});
test("w17 point 4 review: no cut leaves 'your you' behind; the class step stays", () => {
  assert.equal(withoutAssumedClass("After your Class 12 you apply.", []), "After your Class 12 you apply.");
  assert.equal(withoutAssumedClass("After your Class 10 you choose a stream.", []), "After Class 10 you choose a stream.");
  assert.equal(withoutAssumedClass("Your Class 10 is the base.", []), "Class 10 is the base.");
  assert.equal(withoutAssumedClass("Look at your Class 10 marks first.", []), "Look at your marks first.");
  assert.equal(withoutAssumedClass("After your Class 10 you choose a stream.", [10]), "After your Class 10 you choose a stream.");
});
test("w18 T-03 review: only a career with one fixed figure is named as the shortest over a wider one, with its own figure words", () => {
  const row = (name: string, years: number, high?: number) => ({ career: { name, re: /x/u, years, ...(high === undefined ? {} : { high }), route: "b3" }, label: name }) as never;
  const lead = (t: string): string => t.split("\n")[0]!;
  // 3 to 4 years beside 3 to 5 years: the first can also take 4, so nothing is "usually 3 years"
  const wide = lead(yearsComparison([row("alpha", 3, 4), row("beta", 3, 5)], "en"));
  assert.doesNotMatch(wide, /usually 3 years/u, wide);
  assert.match(wide, /about the same study/u, wide);
  assert.match(lead(yearsComparison([row("alpha", 1), row("beta", 1, 2)], "en")), /alpha needs the least study, usually 1 year; beta/u);
  assert.match(lead(yearsComparison([row("alpha", 3.5), row("beta", 3.5, 5)], "en")), /alpha needs the least study, usually about 3 and a half years; beta/u);
  assert.match(lead(yearsComparison([row("alpha", 3), row("beta", 3, 4)], "en")), /alpha needs the least study, usually 3 years; beta can also take 3, or up to 4\./u);
});
