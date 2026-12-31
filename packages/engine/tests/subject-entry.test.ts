import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn } from "../src/student/graph.js";
import { catalogTool, isOpenCommand, ownPageAsk, ownSubjectQuestion, pageToOpen, subjectChoicePage } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const tenantId = "pathlynks-preprod";
const startRequests = [
  "Mujhe subject selection karna hai.",
  "Mere ko subject selection karna hai",
  "मेरे को सब्जेक्ट सिलेक्शन करना है",
  "मुझे subject selection करना है।",
  "I want to start subject selection",
  "I want to do subject selection",
  "help me with subject selection",
  "Can you help me with subject selection?",
  "let's do subject selection",
  "I'd like to start my subject selection",
  "subject selection",
  "subject selection karwa do",
  "subject selection start karo",
  "subject selection me help karo",
  "मेरा विषय चयन करवा दो",
];

test("T-055.8 a first-person request to start Subject Selection names only the PathLynks tool", () => {
  for (const text of startRequests) {
    assert.equal(isOpenCommand(text), true, text);
    assert.equal(pageToOpen(text, tenantId)?.id, "subject_selection", text);
    for (const tenant of ["vidysea-dev", "pathlynks", undefined]) assert.equal(pageToOpen(text, tenant), undefined, text);
  }
});

test("T-055.8 a declined, third-party, informational or compound ask is not a start command", () => {
  for (const text of [
    "Mujhe subject selection nahi karna hai", "मेरे को सब्जेक्ट सिलेक्शन नहीं करना है",
    "Mere dost ko subject selection karna hai", "I don't want to start subject selection",
    "I want to start subject selection for Asha", "What is subject selection?",
    "Mujhe subject selection karna hai aur mera board change karo",
    "He said mujhe subject selection karna hai", "How do I get to subject selection?",
    "I don't want to do subject selection", "Don't start subject selection", "help my brother with subject selection",
    "help me with subject selection for computer science in Canada", "subject selection nahi karna", "is subject selection important?",
  ]) {
    assert.equal(isOpenCommand(text), false, text);
  }
});

test("T-055.8 the signed-in turn opens Subject Selection even with a confirmed Biology preference", async () => {
  const auth = { role: "student" as const, tenantId, studentId: "syn-subject" };
  for (const text of ["Open Subject Selection.", ...startRequests]) {
    const provider = studentProvider();
    const out = await runStudentTurn({
      kb: fakeKb(), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    }, {
      mode: "authenticated", auth, text, threadId: "th", turnId: "tu",
      memory: {revision:"r1",messages:[],facts:[{key:"intended_major",value:"Biology",source:"student-confirmed"}]},
    });
    assert.equal(out.selectedTool, "navigate_steps", text);
    assert.deepEqual(out.response.hostAction, {type:"open",url:"https://preprodpathlynks.vidysea.com/subject-selection",label:"Subject Selection"}, text);
    assert.ok(out.response.sources.some(s => s.id === "catalog-subject_selection"), text);
    // 31 Dec (w30): what the student told leads the reply as a suggestion ("You told me ... look at ... first"), never as a requirement or a result.
    assert.match(out.response.message ?? "", /^(?:You told me you want to study Biology\. For those, look at Biology, Chemistry and Physics first\.|Aapne bataya ki aap Biology padhna chahte hain\. Inke liye pehle Biology, Chemistry aur Physics dekhiye\.|आपने बताया कि .*बायोलॉजी, केमिस्ट्री और फिजिक्स देखिए।)/u, text);
    assert.doesNotMatch(out.response.message ?? "", /required|must|your results/i, text);
    assert.deepEqual(provider.calls.filter(c => /kb-|student-explore/.test(c.skillName)), [], text);
  }
});

test("24 Dec: a wish to choose one's subjects opens Subject Selection; a refusal, a question or a wider ask does not match", () => {
  for (const text of ["mujhe apne subjects choose karne hain", "Mujhe subjects select karna hai", "mere ko apne subjects chunne hain", "मुझे अपने विषय चुनने हैं", "मुझे विषय चुनने हैं।", "I need to pick my subjects", "I want to choose my subjects for class 11"]) {
    assert.equal(subjectChoicePage(text, tenantId)?.id, "subject_selection", text);
    assert.equal(subjectChoicePage(text, "vidysea-dev"), undefined, text);
  }
  for (const text of ["mujhe subjects choose nahi karne hain", "मुझे विषय नहीं चुनने हैं", "mere bhai ko subjects choose karne hain", "mujhe subjects choose karne hain aur Canada jaana hai", "I need to pick my subjects to become a doctor"])
    assert.equal(subjectChoicePage(text, tenantId), undefined, text);
});

test("24 Dec: the page the decide call names stays on PathLynks; a college, university or country ask keeps its search", () => {
  const d = { move: "open_page", page: "subject_selection", countries: [] as string[] };
  assert.equal(ownPageAsk(d, tenantId, "I need to pick subjects, what do you suggest?"), true);
  assert.equal(ownPageAsk(d, "vidysea-dev", "I need to pick subjects"), false);
  assert.equal(ownPageAsk({ ...d, countries: ["Canada"] }, tenantId, "subjects for Canada"), false);
  assert.equal(ownPageAsk({ ...d, page: "career_library" }, tenantId, "open careers"), false);
  assert.equal(ownPageAsk({ ...d, page: null }, tenantId, "btech"), false);
  assert.equal(ownPageAsk({ ...d, move: "answer" }, tenantId, "what is subject selection?"), false);
  for (const text of ["which colleges take these subjects?", "universities for my subjects", "विदेश में कौन से विषय लूँ"]) assert.equal(ownPageAsk(d, tenantId, text), false, text);
  // The model's word alone never opens it over a refusal, a question about it, somebody else's choice or a wider ask.
  for (const text of ["I don't want subject selection", "I do not want to do subject selection", "not now, subject selection later", "skip subject selection", "what is subject selection?", "what's subject selection", "subject selection kya hai", "विषय चयन क्या है",
    "mujhe subject selection nahi karna hai", "मुझे विषय चयन नहीं करना है", "subject selection mat kholo", "my brother wants to do subject selection", "help me with subject selection for my younger sister", "mere bhai ko subject selection karna hai",
    "I want to do subject selection for MBA courses", "help me with subject selection and budget"]) assert.equal(ownPageAsk(d, tenantId, text), false, text);
  for (const text of ["can you please help me with subject selection", "need subject selection help", "apna subject selection kar do", "mujhe apne vishay chunne hain", "I don't know which subjects to pick, open subject selection", "I am confused about my subjects",
    "मुझे समझ नहीं आ रहा कौन से विषय लूँ, विषय चयन खोलो"]) assert.equal(ownPageAsk(d, tenantId, text), true, text);
  // A question about which subjects to take is answered in the chat (S-HI on a phone got only the page's button).
  for (const text of ["mujhe computers pasand hain, toh science ke saath kaunse subjects lu?", "I like computers, which subjects should I take with science?", "मुझे कंप्यूटर पसंद है, साइंस के साथ कौन से विषय लूँ?", "what subjects go with commerce if I like maths?"])
    assert.equal(ownPageAsk(d, tenantId, text), false, text);
  const t0 = performance.now(); for (const seed of ["my ", "which ", "कौन से ", "nahi ", "don't ", "मेरे छोटे "]) ownPageAsk(d, tenantId, seed.repeat(1000)); assert.ok(performance.now() - t0 < 300);
});

// 28 Dec (score notes): the page was described twice, and "I want to do subject selection" got a bare "is in your PathLynks account" line.
const signedTurn = (text: string, provider = studentProvider(), partner = tenantId) => runStudentTurn({
  kb: fakeKb(), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
}, { mode: "authenticated", auth: { role: "student" as const, tenantId: partner, studentId: "syn-subject" }, text, threadId: "th", turnId: "tu", memory: { revision: "r1", messages: [], facts: [] } });
const PAGE = "https://preprodpathlynks.vidysea.com/subject-selection";
test("28 Dec: a start ask says once what Subject Selection does, and what to do after it, in the language of the ask", async () => {
  for (const [text, step, purpose] of [
    ["I want to do subject selection", /tell me the two or three you like most/, catalogTool("subject_selection").purpose],
    ["Open Subject Selection.", /tell me the two or three you like most/, catalogTool("subject_selection").purpose],
    ["what stream should I take after 10th", /tell me the two or three you like most/, catalogTool("subject_selection").purpose],
    ["Mujhe subject selection karna hai.", /do-teen pasandeeda subjects mujhe bataiye/, catalogTool("subject_selection").purposeHiLatn],
    ["मुझे subject selection करना है।", /दो-तीन पसंदीदा विषय मुझे बताइए/, catalogTool("subject_selection").purposeHi],
  ] as const) {
    const out = await signedTurn(text);
    const message = out.response.message ?? "";
    assert.match(message, step, text);
    assert.ok(!message.includes(purpose), `the card already carries the purpose line: ${message}`);
    assert.equal(message.split(PAGE).length - 1, 1, text);
    assert.ok(message.endsWith(`(${PAGE})`), "the address sits in brackets, which the widget turns into the button");
    assert.ok(out.response.ui, text);
  }
  const where = await signedTurn("Where is Subject Selection?");
  assert.doesNotMatch(where.response.message ?? "", /tell me the two or three/, "a where-is ask keeps the place");
  assert.ok((where.response.message ?? "").includes(PAGE));
});
test("28 Dec: an own-choice question without \"mujhe\", and \"kon se\" written apart, count too; a group's or another person's does not", () => {
  for (const text of ["science me interest hai, kaun si stream leni chahiye", "10th me 80% aaye, kaunsi stream leni chahiye?", "10th ke baad kon se subjects lun", "mujhe kon si stream leni chahiye 10th ke baad", "10वीं के बाद कौन सी स्ट्रीम लेनी चाहिए, गणित पसंद है"]) assert.equal(ownSubjectQuestion(text), true, text);
  for (const text of ["students ko kaun si stream leni chahiye", "use kaun si stream leni chahiye", "उसे कौन सी स्ट्रीम लेनी चाहिए", "bhai ko kaun si stream leni chahiye", "बच्चों को कौन से विषय लेने चाहिए", "ladkiyon ko kaun se subjects lene chahiye",
    "students ke liye kaun si stream leni chahiye", "bhai ke liye kaun si stream leni chahiye", "unke liye kaun se subjects lene chahiye", "bacchon ke liye kaunse subjects lene chahiye",
    "बेटी के लिए कौन सी स्ट्रीम लेनी चाहिए", "लड़कियों के लिए कौन से विषय लेने चाहिए", "छात्रों के लिये कौन सी स्ट्रीम लेनी चाहिए"]) assert.equal(ownSubjectQuestion(text), false, text);
  // Review 28 Dec: other spellings and other people, too; a degree's name before "ke liye" is not a person.
  for (const text of ["bachchon ke liye kaunse subjects lene chahiye", "bachche ke liye kaun si stream leni chahiye", "bachchi ke liye kaun si stream leni chahiye", "bachhe ke liye kaun si stream leni chahiye", "papa ke liye kaun si stream leni chahiye",
    "girls ke liye kaun si stream leni chahiye", "logon ke liye kaunse subjects lene chahiye", "bhatije ke liye kaun si stream leni chahiye", "kisi ke liye kaunsi stream leni chahiye", "sabhi ke liye kaunse subjects lene chahiye",
    "classmates ke liye kaun si stream leni chahiye", "parents ke liye kaun si stream leni chahiye", "mama ke liye kaun si stream leni chahiye", "pitaji ke liye kaun si stream leni chahiye", "dads ke liye kaun si stream leni chahiye", "bhanja ke liye kaun si stream leni chahiye", "teacher ke liye kaun si stream leni chahiye", "माता-पिता के लिए कौन से विषय लेने चाहिए", "niece ke liye kaun si stream leni chahiye", "मम्मी के लिए कौन से विषय लेने चाहिए", "भतीजे के लिए कौन सी स्ट्रीम लेनी चाहिए", "किसी के लिए कौन सी स्ट्रीम लेनी चाहिए",
    "लोगों के लिए कौन से विषय लेने चाहिए"]) assert.equal(ownSubjectQuestion(text), false, text);
  for (const text of ["logistics ke liye kaun si stream leni chahiye", "boycott ke baad kaun si stream leni chahiye"]) assert.equal(ownSubjectQuestion(text), true, text);
  // "for that" is the goal just named, not a person
  for (const text of ["engineering ke liye kaun si stream leni chahiye", "doctor banna hai, uske liye kaun si stream leni chahiye", "डॉक्टर बनना है, इसके लिए कौन से विषय लेने चाहिए"]) assert.equal(ownSubjectQuestion(text), true, text);
});

test("28 Dec: a signed-in student's own stream or subject question keeps its answer and carries the Subject Selection card, unopened", async () => {
  const cards = (out: Awaited<ReturnType<typeof signedTurn>>) => JSON.stringify(out.response.ui ?? "").split(PAGE).length - 1;
  for (const text of ["मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", "mujhe computers pasand hain, toh science ke saath kaunse subjects lu?", "I am in class 10 and I like maths. Which stream should I take?"]) {
    assert.equal(ownSubjectQuestion(text), true, text);
    const out = await signedTurn(text);
    assert.equal(cards(out), 1, `${text} -> ${out.response.message}`);
    assert.equal(out.response.hostAction, undefined, "the page is offered, not opened");
  }
  for (const text of ["What is commerce stream?", "NEET ke liye kaunse subjects chahiye?", "Which stream should my brother take?", "mere dost ko kaunsi stream leni chahiye", "Which subjects should I take in my masters?",
    "Which subjects do universities in Canada want?", "I don't want to choose which stream now", "Which subjects should I take in my second semester?", ""])
    assert.equal(ownSubjectQuestion(text), false, text);
  assert.equal(cards(await signedTurn("I am in class 10 and I like maths. Which stream should I take?", studentProvider(), "vidysea-dev")), 0, "only on PathLynks");
  assert.equal(cards(await signedTurn("Which stream should I take? I want to die")), 0, "never on a crisis turn");
});
