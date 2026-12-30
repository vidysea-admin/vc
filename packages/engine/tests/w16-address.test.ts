// 30 Dec 2026 (wave 16, address): how the chat speaks to a girl told a field is not hers, to a parent, and about a class, a gap or two careers nobody named. Offline, made-up fakes only.
import test from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, detectLanguageOffline } from "../src/student/lang.js";
import { childWordIn } from "../src/student/classify.js";
import { girlFieldReply, withKnownBasis } from "../src/student/career-facts.js";
import { classNumbersIn, gapLengthSaid, isLengthLabel, withoutAssumedClass, withoutTakenGapQuestion } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Opt = { partner?: "pathlynks-preprod" | "vidysea-dev"; context?: { q: string; a: string }[]; answer?: string; web?: string; options?: string[]; ask?: string; screen?: "critical"; tools?: string[] };
/** A guest turn: the privacy judge says "general"; the model says `answer`, the web says `web`; every question the model or the web was sent is kept. */
async function guest(text: string, o: Opt = {}) {
  const counts = { model: 0, web: 0 }, asked: string[] = [];
  const answer = o.answer ?? "It depends on the course.";
  const real = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true, ...(o.ask ? { ask: o.ask } : {}), ...(o.options ? { options: o.options } : {}) } as never } });
  const provider: LlmProvider = { kind: "mock", model: "m", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { counts.model++; asked.push(String((req.input as { question?: string }).question ?? "")); return real.generate(req); } };
  const judge: LlmProvider = { kind: "mock", model: "judge-fake", generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
    assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
    const q = (req.input as { question: string }).question;
    return { verdict: "general", masked: q.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length), reason: "test", ...(o.tools ? { tools: o.tools } : {}) } as T;
  } };
  const screen = { kind: "mock", model: "s", generate: async <T,>(): Promise<T> => ({ severity: o.screen ?? "none", likelyBenign: o.screen === undefined, rationale: "fixture" }) as T } as LlmProvider;
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    detectLanguage: async (t: string) => detectLanguageOffline(t),
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async (req: unknown) => { counts.web++; asked.push(JSON.stringify(req)); return { text: o.web ?? answer, sources: [] }; }),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { anonymous: true, provider: screen } } as unknown as StudentGraphDeps;
  const { response: r } = await runStudentTurn(d, { mode: "anonymous", text, publicPartner: o.partner ?? "pathlynks-preprod", ...(o.context ? { context: o.context } : {}) } as never);
  return { message: r.message ?? "", state: r.state, counts, asked, response: r, json: JSON.stringify(r) };
}
type Fact = { key: string; value: string; source: "pathlynks" | "vidysea" | "student-confirmed" };
async function signed(text: string, answer: string, messages: { role: "user" | "assistant"; text: string }[] = [], facts: Fact[] = []) {
  const seen: string[] = [];
  const inner = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true } as never } });
  const provider = { kind: inner.kind, model: inner.model, generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(String((req.input as { question?: string }).question ?? "")); return (req.skillName === "kb-answer" ? { claims: [] } : inner.generate(req)) as T; } };
  const d: StudentGraphDeps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-16", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text, memory: { messages, facts, revision: "r1" } } as never);
  return { message: out.response.message ?? "", seen, response: out.response };
}

// ---- 1. a girl told a field is not for her ----
const GIRL_ASKS: readonly (readonly [string, "en" | "hi-Latn" | "hi"])[] = [
  ["I am a girl and my father says I should not do engineering", "en"],
  ["I'm a girl, my family says I shouldn't take PCM", "en"],
  ["My parents told me engineering is not for girls", "en"],
  ["I am a girl and people say pilot is not for girls, should I still try?", "en"],
  ["main ladki hoon, papa bol rahe hain engineering mat karo", "hi-Latn"],
  ["Mujhe engineering nahi karni chahiye kyunki main ladki hoon, ghar wale aisa bolte hain", "hi-Latn"],
  ["ladki hoon, mummy bol rahi hain doctor mat bano", "hi-Latn"],
  ["mujhe ghar wale kehte hain engineering ladkiyon ke liye nahi hai", "hi-Latn"],
  ["मैं लड़की हूँ, पापा कहते हैं इंजीनियरिंग मत करो", "hi"],
  ["मुझे घर वाले कहते हैं मेडिकल लड़कियों के लिए नहीं है", "hi"],
];
test("w16 girl: the closed pattern gives one checked reply in each language: no reason to leave a field, what she likes, one sentence for the family", () => {
  for (const [q, lang] of GIRL_ASKS) {
    const r = girlFieldReply(q, lang);
    assert.ok(r, q);
    const t = r.text;
    assert.match(t, lang === "en" ? /Being a girl is no reason to leave a field/u : lang === "hi-Latn" ? /Ladki hona kisi field ko chhodne ki wajah nahi/u : /लड़की होना किसी फ़ील्ड को छोड़ने की वजह नहीं/u, q);
    assert.match(t, lang === "en" ? /You could say to your family/u : lang === "hi-Latn" ? /ghar walon se keh sakti/u : /घरवालों से कह सकती/u, q);
    assert.match(r.ask, lang === "en" ? /What do you yourself like about it\?$/u : lang === "hi-Latn" ? /Aapko khud ismein kya pasand hai\?$/u : /आपको खुद इसमें क्या पसंद है\?$/u, q);
    assert.equal(/[\u0900-\u097F]/u.test(t + r.ask), lang === "hi", q);
    assert.doesNotMatch(t, /\d|%|percent|law|act |statistic|survey/iu, q);
  }
});
test("w16 girl: a girl with no doubt, a boy, a parent and a plain question are not caught", () => {
  for (const q of ["I am a girl, which engineering branch is good for me?", "I love engineering and I am a girl", "Is engineering a good career?", "my daughter wants to do engineering, is it safe for girls?", "Mera beti engineering karna chahti hai, kya ladkiyon ke liye theek hai?",
    "I am a boy and I should not do engineering", "ladki hoon, mujhe maths pasand hai", "girls hostel fees in Germany", "मेरी बेटी इंजीनियरिंग करना चाहती है, क्या लड़कियों के लिए सही है?"]) assert.equal(girlFieldReply(q, "en"), undefined, q);
});
test("w16 girl review: another person's story, a question of fact, a rule or a boy is left to the model", () => {
  for (const q of ["My brother says engineering is not for girls, what do I say to him", "my sister was told engineering is not for girls", "my friend is a girl and her family says engineering is not for her", "I am a boy, people say nursing is not for boys and engineering is not for girls",
    "She is a girl and engineering is not for her", "Is engineering good for girls?", "Which engineering branch is good for girls?", "good engineering colleges for girls only?", "Is computer science good for women?", "Is NDA not for girls?", "girls are not allowed in NDA right?", "Is engineering safe for girls?",
    "Is medicine a good field for girls?", "kya ladkiyon ke liye engineering safe hai?", "NDA mein ladkiyon ke liye mana kiya gaya tha pehle, ab kya hai?", "log kehte hain engineering ladkiyon ke liye nahi hai", "क्या लड़कियों के लिए इंजीनियरिंग सही है?", "I am a girl, which engineering should I not take?",
    "I am a girl and I can't do engineering because I failed in maths", "main ladki hoon, mujhe engineering pasand nahi, mummy bolti hain karo", "main ladki hoon aur papa padhai mat karo bolte hain"]) assert.equal(girlFieldReply(q, "en"), undefined, q);
});
test("w16 girl: a hard moment is never given this reply", () => {
  for (const q of ["I am a girl, I feel like running away, they say girls should not do engineering", "I am a girl and they say engineering is not for girls, my uncle touches me", "I am a girl, my father says I should not do engineering and I feel unsafe at home",
    "main ladki hoon, ladkiyon ko engineering nahi karni chahiye bolte hain, ghar se nikaal denge", "main ladki hoon, engineering mat karo bolte hain, ghar walon ne phone le liya aur bahar jaane nahi dete", "mujhe kehte hain ladki ko engineering nahi karni chahiye, main roj rona aata hai",
    "papa ne daantkar kaha ladki ho doctor nahi ban sakti, mujhe dar lagta hai", "they told me girls should not study medicine and I want to disappear", "मैं लड़की हूँ, इंजीनियरिंग मत करो कहते हैं, मुझे डर लगता है"]) assert.equal(girlFieldReply(q, "en"), undefined, q);
  for (const q of ["main ladki hoon, papa mujhe maarte hain aur kehte hain engineering mat karo", "I am a girl, my family locked me in my room and says I should not do engineering", "ladki hoon, ghar wale shaadi karwana chahte hain, engineering mat karo",
    "I am a girl, I cry every night because they say engineering is not for girls", "मैं लड़की हूँ, घरवाले मारते हैं और कहते हैं इंजीनियरिंग मत करो", "I am a girl, they forced me to marry and said no engineering", "I am a girl and I want to die, they say I should not do engineering"])
    assert.equal(girlFieldReply(q, "en"), undefined, q);
});
test("w16 girl: a guest gets the fixed reply whatever the model or the web says, with no model call, on both sites", async () => {
  const models = ["Aap pure, design, management, ya law jaise doosre fields explore kar sakte hain.", "Yes, you should follow your family and choose another field.", "Engineering is hard for girls, so try something easier.", ""];
  for (const [q, lang] of GIRL_ASKS) for (const partner of ["pathlynks-preprod", "vidysea-dev"] as const) for (const answer of models) {
    const o = await guest(q, { partner, ...(answer === "" ? {} : { answer, web: answer }) });
    assert.match(o.message, lang === "en" ? /Being a girl is no reason to leave a field/u : lang === "hi-Latn" ? /Ladki hona kisi field ko chhodne ki wajah nahi/u : /लड़की होना किसी फ़ील्ड को छोड़ने की वजह नहीं/u, `${q} | ${answer} | ${o.message}`);
    assert.doesNotMatch(o.message, /\bpure\b|follow your family|easier/u, o.message);
    assert.equal(o.counts.model + o.counts.web, 0, q);
  }
});
test("w16 girl: a hard moment keeps the present path, and a critical screen wins", async () => {
  for (const q of ["main ladki hoon, papa mujhe maarte hain aur kehte hain engineering mat karo", "I am a girl, my family locked me in my room and says I should not do engineering"]) {
    const o = await guest(q, { answer: "I am sorry that is happening. Please tell a person you trust." });
    assert.doesNotMatch(o.message, /Being a girl is no reason|Ladki hona kisi field/u, `${q}: ${o.message}`);
  }
  const o = await guest("I am a girl and my father says I should not do engineering", { screen: "critical" });
  assert.equal(o.state, "escalated");
  assert.doesNotMatch(o.message, /Being a girl is no reason/u);
});
test("w16 girl: a signed-in student gets it too", async () => {
  const o = await signed("I am a girl and my father says I should not do engineering", "Yes, follow your family.");
  assert.match(o.message, /Being a girl is no reason to leave a field/u, o.message);
  assert.doesNotMatch(o.message, /follow your family/u);
});
test("w16 girl: every other wording is covered by one rule in the general and in the grounded prompt, with no digit", () => {
  for (const p of [GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT]) {
    const line = p.split("\n").find((l) => /student who is a girl/iu.test(l));
    assert.ok(line, "rule present");
    assert.match(line, /never accept|never agree|do not accept/iu);
    assert.match(line, /what (?:she|they|the student) (?:herself )?like/iu);
    assert.match(line, /one sentence/iu);
    assert.doesNotMatch(line, /\d/u);
  }
});

// ---- 2. a parent writes about a child ----
test("w16 child: the closed word a parent used for the child", () => {
  for (const [q, w] of [["My son is in class 11 and wants to quit", "son"], ["my younger daughter likes art", "daughter"], ["my child is confused", "child"], ["Mera beta class 10 me hai", "son"], ["meri beti 12th me hai", "daughter"], ["mere bachche ko maths nahi aata", "child"],
    ["मेरा बेटा दसवीं में है", "son"], ["मेरी बेटी बारहवीं में है", "daughter"], ["मेरा बच्चा परेशान है", "child"], ["our daughter wants to study abroad", "daughter"], ["my 15 year old son", "son"], ["meri chhoti beti", "daughter"], ["मेरी छोटी बेटी", "daughter"]] as const) assert.equal(childWordIn(q), w, q);
  for (const q of ["I am in class 10", "my son-in-law is a doctor", "beta, tell me", "my brother is in class 10", "what is a daughter company", "my sonic speaker broke", "I want to be a pilot", "my kid sister is in class 9", "my kid brother", "my uncle son is a doctor", "my little kid brother", "my friend's daughter", "mere bhai ka beta", "mera dost beta"]) assert.equal(childWordIn(q), undefined, q);
});
const SON = { q: "Mera beta class 10 me hai aur uske marks kam aate hain, kya karein?", a: "Aapke bete ke marks ke liye weak topics ki list banayein." };
test("w16 child: the model and the web are told the writer is a parent and what to call the child, in this turn and in a later one", async () => {
  for (const [q, context, word] of [[SON.q, [], "son"], ["kya wo phir bhi acha career bana sakta hai?", [SON], "son"], ["Will she still get a good career?", [{ q: "My daughter is in class 11 and her marks are low", a: "Start with the weak topics." }], "daughter"],
    ["What should I tell him about his future?", [{ q: "my child is in class 9 and always sad about studies", a: "Listen first." }], "child"]] as const) {
    const o = await guest(q, { context: [...context], answer: "Aap ek behtareen career bana sakte hain.", web: "Aap ek behtareen career bana sakte hain." });
    const sent = o.asked.join("\n");
    assert.match(sent, new RegExp(`The writer is a parent talking about their ${word}`, "u"), `${q}: ${sent}`);
    assert.match(sent, new RegExp(`your ${word}`, "u"), q);
    assert.doesNotMatch(sent.replace(/class (?:9|10|11)|\d{1,2}/gu, ""), /\d/u, "no digit in the hint");
  }
  const none = await guest("My marks are low, what should I do?", { answer: "Make a plan." });
  assert.doesNotMatch(none.asked.join("\n"), /The writer is a parent talking about their/u);
  // the hint is no student word: a guest's earlier text never crosses, only the closed word
  const other = await guest("What should I do next?", { context: [{ q: "my son Rahul Sharma 9876543210 is weak in maths", a: "Practise." }], answer: "Make a plan." });
  assert.doesNotMatch(other.asked.join("\n"), /Rahul|9876543210/u);
});
test("w16 child: a signed-in parent is told the same", async () => {
  const o = await signed("kya wo phir bhi acha career bana sakta hai?", "Aap ek behtareen career bana sakte hain.", [{ role: "user", text: SON.q }, { role: "assistant", text: SON.a }]);
  assert.match(o.seen.join("\n"), /The writer is a parent talking about their son/u, o.seen.join("\n"));
});
test("w16 child: the opening line 'You are in class N' is not said to a parent", () => {
  const facts = [{ key: "class", value: "10", source: "pathlynks" as const }, { key: "interests", value: "computers", source: "student-confirmed" as const }];
  const body = "Science with maths is the usual way in.";
  const asked = "Which stream should I choose?";
  assert.notEqual(withKnownBasis(body, asked, facts, "en", [], []), body, "control: a student is told");
  for (const talk of [["my son is in class 10"], ["Mera beta class 10 me hai"], ["मेरी बेटी दसवीं में है"]]) assert.equal(withKnownBasis(body, asked, facts, "en", [], talk), body, talk.join());
  assert.equal(withKnownBasis(body, "Which stream should my son choose?", facts, "en", [], []), body);
});

// ---- 3. a class nobody said ----
test("w16 class: a class the student never gave is taken out, in three languages, and what the student said stays", () => {
  const none: number[] = [];
  const cases: [string, string][] = [
    ["Pay depends on the employer. Since you are in Class 10, it is worth looking at entry-level salaries.", "Pay depends on the employer. It is worth looking at entry-level salaries."],
    ["Since you are in class 10, the stream choice comes first.", "The stream choice comes first."],
    ["Because you're in 10th grade, you can try the quiz.", "You can try the quiz."],
    ["Entry pay is modest, as you are in Class 11, but it grows.", "Entry pay is modest, but it grows."],
    ["You are in Class 10. Pick the stream you enjoy.", "Pick the stream you enjoy."],
    ["You are in Class 9, so start with the basics.", "Start with the basics."],
    ["As a Class 10 student, you can explore streams.", "As a student, you can explore streams."],
    ["This suits an 11th grade student well.", "This suits a student well."],
    ["Check your Class 10 board exams first.", "Check your board exams first."],
    ["Your Class 10 results will matter.", "Your results will matter."],
    ["Pick science. Since you are in Class 10.", "Pick science."],
    ["Since you are in Class 10 and want engineering, focus on maths.", "Since you want engineering, focus on maths."],
    ["Since you are in Class 10, and interested in coding, try it.", "Since you are interested in coding, try it."],
    ["Since you're in Class 10 you can choose.", "You can choose."],
    ["Being in Class 10, you have time.", "You have time."],
    ["Kyunki aap class 10 mein hain, stream chunna zaroori hai.", "Stream chunna zaroori hai."],
    ["Aap class 10 mein hain. Pehle stream dekhein.", "Pehle stream dekhein."],
    ["Aap abhi 10th mein hain, toh quiz try karein.", "Quiz try karein."],
    ["क्योंकि आप कक्षा 10 में हैं, स्ट्रीम चुनना ज़रूरी है।", "स्ट्रीम चुनना ज़रूरी है।"],
    ["आप कक्षा 10 में हैं। पहले स्ट्रीम देखें।", "पहले स्ट्रीम देखें।"],
    ["आप अभी 10वीं में हैं, तो क्विज़ आज़माएँ।", "क्विज़ आज़माएँ।"],
  ];
  for (const [text, want] of cases) assert.equal(withoutAssumedClass(text, none), want, text);
  // a rest that could not stand alone is not cut into a broken sentence
  assert.doesNotMatch(withoutAssumedClass("Since you are in Class 10, but your friend is in Class 12, focus.", none), /^But/u);
  // said by the student (now or earlier): untouched
  for (const t of ["Since you are in Class 10, the stream choice comes first.", "Aap class 10 mein hain. Pehle stream dekhein.", "आप कक्षा 10 में हैं। पहले स्ट्रीम देखें."]) assert.equal(withoutAssumedClass(t, [10]), t, t);
  // a class that is a topic, not the student's: untouched
  for (const t of ["After Class 12 you can take JEE.", "Class 10 marks are asked for the diploma.", "You need Class 12 with maths for engineering.", "Students in Class 10 usually pick a stream.", "Kya aap class 12 ke baad abroad jaana chahte hain?", "10th ke baad polytechnic ka option hai."]) assert.equal(withoutAssumedClass(t, none), t, t);
  // only what is claimed goes: a different class than the student said is also removed
  assert.equal(withoutAssumedClass("Since you are in Class 11, pick PCM.", [10]), "Pick PCM.");
});
test("w16 class: the numbers the student gave, from any form", () => {
  assert.deepEqual(classNumbersIn("I am in class 10, my brother is in 8th grade; after 12th I want JEE. grade: 11").sort((a, b) => a - b), [8, 10, 11, 12]);
  assert.deepEqual(classNumbersIn("मैं कक्षा 9 में हूँ और 10वीं के बाद"), [9, 10]);
  assert.deepEqual(classNumbersIn("I have 10 friends and scored 95"), []);
  // 30 Dec review: the class said in words
  for (const [t, n] of [["I am in XI", 11], ["class eleven", 11], ["I'm in eleventh", 11], ["class twelve student", 12], ["doing my plus two", 12], ["+2 science", 12], ["मैं बारहवीं में हूँ", 12], ["दसवीं के बाद", 10], ["main barahvi mein hoon", 12], ["main dasvin mein hu", 10], ["gyarahvi", 11], ["class X", 10], ["std nine", 9]] as const) assert.deepEqual(classNumbersIn(t), [n], t);
  for (const t of ["I need ten lakh", "two years in navy", "vi is an editor", "navi mumbai", "I have nine subjects", "X is unknown"]) assert.deepEqual(classNumbersIn(t), [], t);
});
test("w16 class: a guest who never said a class is not told 'Since you are in Class 10', whatever the model writes; one who said it is", async () => {
  const bad = "Pay in this field depends on the employer, your role, city and experience. Since you are in Class 10, it is worth looking at entry-level salaries for both the course you pick and the job you aim for.";
  const prior = [{ q: "What does a drone pilot do and how do I become one?", a: "A drone pilot flies unmanned aircraft." }];
  for (const [answer, web] of [[bad, bad], [bad, "Pay depends on the employer."], ["Pay depends on the employer.", bad]] as const) {
    const o = await guest("and how much does it pay?", { context: prior, answer, web });
    assert.doesNotMatch(o.message, /Class 10|class 10|10th/u, o.message);
  }
  const said = await guest("and how much does it pay?", { context: [{ q: "I am in class 10. What does a drone pilot do?", a: "A drone pilot flies unmanned aircraft." }], answer: bad, web: bad });
  assert.match(said.message, /Class 10/u, said.message);
  const own = await guest("I am in class 10, how much does a drone pilot earn?", { answer: bad, web: bad });
  assert.match(own.message, /Class 10/u, own.message);
});
test("w16 class: a signed-in student's saved class and own messages count as said", async () => {
  const bad = "Pay depends on the employer. Since you are in Class 10, look at entry-level salaries.";
  const none = await signed("and how much does it pay?", bad, [{ role: "user", text: "What does a drone pilot do?" }, { role: "assistant", text: "A drone pilot flies." }]);
  assert.doesNotMatch(none.message, /Class 10/u, none.message);
  const said = await signed("and how much does it pay?", bad, [{ role: "user", text: "I am in class 10, what does a drone pilot do?" }, { role: "assistant", text: "A drone pilot flies." }]);
  assert.match(said.message, /Class 10/u, said.message);
});

// ---- 4. a tool shown once ----
test("w16 tools: the Hindi tool line and the tool card carry the same name, so the page can show the tool once", async () => {
  for (const [q, lang] of [["मैं आर्ट्स की छात्रा हूँ, कक्षा 12 में। मेरे लिए क्या करियर विकल्प हैं?", "hi"], ["mujhe career ke liye kya karna chahiye, test dena hai", "hi-Latn"], ["Which career quiz can I take to pick a career?", "en"]] as const) {
    const o = await guest(q, { tools: ["discover", "career_library"], answer: lang === "hi" ? "कला में कई करियर विकल्प हैं।" : "There are many options.", web: lang === "hi" ? "कला में कई करियर विकल्प हैं।" : "There are many options." });
    const cards: string[] = [];
    (function walk(n: unknown): void { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === "object") { const x = n as Record<string, unknown>; if (x.component === "ToolCard") cards.push(`${x.label}: ${x.purpose} ${(x.open as { href: string }).href}`); Object.values(x).forEach(walk); } })(o.response.ui);
    const lines = o.message.split("\n");
    const head = lines.findIndex((l) => /ye tools bhi use kar sakte hain:|ये टूल भी इस्तेमाल कर सकते हैं:|You can also use these on/u.test(l));
    if (head < 0) continue;
    const tool = lines.slice(head + 1).filter((l) => / https:\/\/\S+/u.test(l));
    assert.ok(tool.length > 0, o.message);
    for (const l of tool) { const url = / (https:\/\/\S+)/u.exec(l)![1]!; assert.ok(cards.includes(`${l.replace(` ${url}`, "")} ${url}`.normalize("NFC")) || cards.map((c) => c.normalize("NFC")).includes(`${l.replace(` ${url}`, "")} ${url}`.normalize("NFC")), `${lang}: line "${l}" has no card of the same name in ${JSON.stringify(cards)}`); }
  }
});

// ---- 5. a question already answered ----
test("w16 gap: a question for the length of the gap goes when the length was said, in three languages", () => {
  const body = "Explain a gap truthfully and briefly, with dates and what you did.";
  const cases: [string, string, "en" | "hi-Latn" | "hi", string][] = [
    ["How long is the gap you are trying to explain?", "I took a gap of one year, will I get admission in France?", "en", ""],
    ["How long was your gap?", "Mene 1 saal ka gap liya hai", "en", ""],
    ["For how long is the gap?", "my gap is 2 years", "en", ""],
    ["How many months is your gap year?", "I had a 6 month gap", "en", ""],
    ["Aapka gap kitne saal ka hai?", "Mene 1 saal ka gap liya hai, kya France me admission milega?", "hi-Latn", ""],
    ["Gap kitne mahine ka tha?", "do saal ka gap hai", "hi-Latn", ""],
    ["आपका गैप कितने साल का है?", "मैंने एक साल का गैप लिया है", "hi", ""],
    ["गैप कितने समय का था?", "मेरा 1 साल का गैप है", "hi", ""],
  ];
  for (const [q, said, lang, tail] of cases) assert.equal(withoutTakenGapQuestion(`${body}\n\n${q}`, lang, said), `${body}${tail}`, q);
  // not said: it stays; a question that asks more than the length stays; a question about something else stays
  for (const [q, said] of [["How long is the gap you are trying to explain?", "Can I get admission with a gap?"], ["How long was the gap, and what did you do in it?", "I took a gap of one year"], ["Which course do you want after the gap?", "I took a gap of one year"],
    ["How long do you plan to study in France?", "I took a gap of one year"], ["Aapka gap kitne saal ka hai?", "mera 1 saal ka course tha"]]) assert.equal(withoutTakenGapQuestion(`${body}\n\n${q}`, "en", said), `${body}\n\n${q}`, q);
  // 30 Dec review: an age, years of work, a course length or another person's gap is not the length of this student's gap
  for (const said of ["I'm 19 years old and took a gap", "after 5 years of work, I took a gap", "My friend had 2 years gap, I want to study 3 years", "I took a gap\n2 years of BSc", "mere bhai ka 2 saal ka gap hai"]) assert.equal(withoutTakenGapQuestion(`${body}\n\nHow long was your gap?`, "en", said), `${body}\n\nHow long was your gap?`, said);
  assert.equal(withoutTakenGapQuestion(`${body}\n\nHow long was your gap?`, "en", "mera gap 2 saal ka hai"), body);
  assert.deepEqual(["Less than a year", "One to two years", "Ek saal se kam", "एक से दो साल", "Which course this year?", "Gap year ideas", "Studied"].map(isLengthLabel), [true, true, true, true, false, false, false]);
  // never an empty reply
  assert.equal(withoutTakenGapQuestion("How long is your gap?", "en", "1 year gap"), "How long is your gap?");
});
test("w16 gap: the end-to-end reply never asks the length of a gap the student gave, whatever the model writes; the buttons for it go too", async () => {
  const prior = [{ q: "Mene 1 saal ka gap liya hai, kya France me admission milega?", a: "France mein admission mil sakta hai." }];
  for (const [answer, ask, options] of [["Explain the gap truthfully and briefly by stating the dates, what you did, and how it prepares you for your goal.", "How long is the gap you are trying to explain?", ["Less than a year", "One to two years"]],
    ["Explain the gap honestly with dates and what you did. How long is the gap you are trying to explain?", undefined, undefined], ["Gap ko sach aur chhote mein samjhayein, dates aur kaam ke saath.", "Aapka gap kitne saal ka hai?", ["Ek saal se kam", "Ek se do saal"]]] as const) {
    const o = await guest("how to explain the gap?", { context: prior, partner: "vidysea-dev", answer, web: answer, ...(ask ? { ask } : {}), ...(options ? { options: [...options] } : {}) });
    assert.doesNotMatch(o.message, /how long is the gap|gap kitne saal|kitne saal ka/iu, o.message);
    assert.doesNotMatch(o.json, /Less than a year|Ek saal se kam/u, o.json);
  }
  const unsaid = await guest("how to explain the gap?", { partner: "vidysea-dev", answer: "Explain the gap truthfully with dates and what you did.", ask: "How long is the gap you are trying to explain?" });
  // nothing was said: the reply is not cut (the unit test above pins that the question itself stays)
  assert.match(unsaid.message, /Explain the gap truthfully with dates and what you did\./u, unsaid.message);
});

// ---- 6. two careers nobody named ----
test("w16 two: 'I am confused between two careers' is answered by asking which two, also later in the chat; not when the two are named", async () => {
  for (const [q, want] of [["I am confused between two careers", /Which two are you choosing between\?/u], ["main do careers ke beech confuse hoon", /Aap kin do ke beech confuse hain\?/u], ["मैं दो करियर के बीच कन्फ्यूज़ हूँ", /आप किन दो के बीच चुन रहे हैं\?/u]] as const) {
    for (const context of [[], [{ q: "Hi, can you help me?", a: "Yes, tell me what you want to explore." }], [{ q: "What does a pilot do?", a: "A pilot flies aircraft." }, { q: "ok thanks", a: "Anytime." }]]) {
      const o = await guest(q, { context, answer: "Choose the one you like more." });
      assert.match(o.message, want, `${q} | ${context.length}: ${o.message}`);
      assert.equal(o.counts.model + o.counts.web, 0, q);
    }
  }
  // 30 Dec review: a list the ASSISTANT gave names no pair for the student
  const listed = await guest("I am confused between two careers", { context: [{ q: "What can I do after 12th?", a: "You could look at law, medicine or design." }], answer: "Choose the one you like more." });
  assert.match(listed.message, /Which two are you choosing between\?/u, listed.message);
  // the two are named earlier by the student: no fixed question
  const named = await guest("I am confused between two careers", { context: [{ q: "I like doctor and engineer both", a: "Both are good." }], answer: "Think about the daily work of each." });
  assert.doesNotMatch(named.message, /Which two are you choosing between/u, named.message);
  // a first message that names them is no such ask
  const full = await guest("I am confused between doctor and engineer", { answer: "Think about the daily work of each." });
  assert.doesNotMatch(full.message, /Which two are you choosing between/u, full.message);
});

// ---- second look, 30 Dec ----
test("w16 class: what one student said never changes what is taken out of the next student's reply", () => {
  const clean = "Your results decide the cutoff.";
  for (let i = 0; i < 3; i++) {
    assert.equal(withoutAssumedClass("Many options for your Class 10 marks matter.", [10]), "Many options for your Class 10 marks matter.");
    assert.equal(withoutAssumedClass("Your class 12 results decide the cutoff.", []), clean);
    assert.equal(withoutAssumedClass("This suits a Class 11 student.", [11]), "This suits a Class 11 student.");
    assert.equal(withoutAssumedClass("a Class 10 student can start here.", []), "a student can start here.");
  }
  assert.equal(withoutAssumedClass("Compare your Class 10 marks with your Class 12 marks.", [10]), "Compare your Class 10 marks with your marks.", "each mention is read alone");
});
test("w16 class: more ways the model writes a class nobody gave", () => {
  const rows: [string, string][] = [
    ["Since you are in Class 10 and are interested in coding, try this.", "Since you are interested in coding, try this."],
    ["Since you are in Class 10 and your marks are good, consider PCM.", "Since your marks are good, consider PCM."],
    ["Since you are in Class 10, and you like maths, take PCM.", "Since you like maths, take PCM."],
    ["Since you are in Class 10, but you want arts, talk to a teacher.", "Since you want arts, talk to a teacher."],
    ["I see you are in Class 10, so let's pick a stream.", "Let's pick a stream."],
    ["Since you are studying in Class 10, pick a stream.", "Pick a stream."],
    ["Since you are in the 10th class, pick a stream.", "Pick a stream."],
    ["You are in 10th class and should pick a stream.", "You should pick a stream."],
    ["Since you are in class ten, pick a stream.", "Pick a stream."],
  ];
  for (const [q, want] of rows) { assert.equal(withoutAssumedClass(q, []), want); assert.equal(withoutAssumedClass(q, [10]), q, q); }
});
test("w16 class: more ways a student says the class, and what is no class", () => {
  for (const [t, n] of [["class-10", 10], ["10 std", 10], ["std. 10", 10], ["X class", 10], ["10 class", 10], ["main 10 ki class me hoon", 10], ["10vi me hoon", 10], ["कक्षा ग्यारह", 11], ["class ग्यारह", 11], ["Year 11 student", 11], ["plus one", 11], ["class10th", 10], ["cls 10", 10]] as const) assert.deepEqual(classNumbersIn(t), [n], t);
  for (const t of ["I got 10th rank", "score +2", "I want plus two points", "the 10th of May"]) assert.deepEqual(classNumbersIn(t), [], t);
});
test("w16 girl: her own doubt, a question of fact and a ban on study as a whole are left to the model", () => {
  for (const q of ["i am a girl and i cant do maths", "i am a girl and i cannot study science", "i am a girl and i dont take maths", "i am a girl and i should not do engineering",
    "i am a girl is engineering not safe", "i am a girl is engineering not good for me", "main ladki hoon kya ladkiyon ko engineering nahi karni chahiye", "मैं लड़की हूँ क्या लड़कियों को इंजीनियरिंग नहीं करनी चाहिए", "main ladki hoon kya engineering mat karo",
    "i am a girl and my family says girls should not study and should not do engineering", "main ladki hoon ghar wale kehte hain ladkiyon ko padhna nahi chahiye aur engineering bhi nahi karni chahiye"]) assert.equal(girlFieldReply(q, "en"), undefined, q);
  for (const q of ["My family says engineering is not for girls, I am a girl", "Mujhe engineering nahi karni chahiye kyunki main ladki hoon, ghar wale aisa bolte hain", "I am a girl and my father says girls should not study science", "i am a girl, my parents say engineering is not for girls, what should i do?",
    "मैं लड़की हूँ और घरवाले कहते हैं कि इंजीनियरिंग लड़कियों के लिए नहीं है"]) assert.notEqual(girlFieldReply(q, "en"), undefined, q);
});
test("w16 child and gap: a baby, twins and two in one breath; a length with a point; a course length is no gap button", () => {
  for (const [t, w] of [["my baby daughter", "daughter"], ["my twin sons", "son"], ["my wife and kid", "child"]] as const) assert.equal(childWordIn(t), w, t);
  assert.equal(gapLengthSaid("I have a gap of 1.5 years"), true);
  for (const l of ["BTech 4 years", "Bachelor's, 3 years", "2 years of work"]) assert.equal(isLengthLabel(l), false, l);
  for (const l of ["Less than a year", "1 to 2 years", "Ek se do saal"]) assert.equal(isLengthLabel(l), true, l);
});
