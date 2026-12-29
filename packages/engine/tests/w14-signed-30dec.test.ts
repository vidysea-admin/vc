// 30 Dec 2026 (wave 14, signed-in replies): a career's reason never invents subjects or marks; "which stream suits me" uses what is saved; Hindi stream names in Devanagari.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider, type GenerateRequest } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { streamKnownHint, withoutOwnedSubjects, asksStreamFit } from "../src/student/career-facts.js";
import { withHindiStreamNames } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Fact = { key: string; value: string; source: "pathlynks" | "vidysea" | "student-confirmed" };
const AUTH = { role: "student" as const, studentId: "syn-stu-14", tenantId: "sandbox" };
const GOAL: Fact[] = [{ key: "career_goal", value: "pilot", source: "student-confirmed" }, { key: "class", value: "12", source: "pathlynks" }];

/** One signed-in turn whose model answer is `answer`; returns the shown message and every question the model saw. */
async function turn(text: string, facts: Fact[], answer: string, messages: { role: "user" | "assistant"; text: string }[] = [], lang?: "hi") {
  const seen: string[] = [];
  const inner = new MockProvider({ responses: { "kb-general-guidance": { answer, inScope: true } as never } });
  const provider = { kind: inner.kind, model: inner.model, generate: async <T,>(req: GenerateRequest<T>): Promise<T> => { seen.push(String((req.input as { question?: string }).question ?? "")); return (req.skillName === "kb-answer" ? { claims: [] } : inner.generate(req)) as T; } };
  const d: StudentGraphDeps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 } }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false,
    ...(lang ? { detectLanguage: async () => ({ lang: "hi", script: "devanagari", confidence: 0.9, source: "model" }) } : {}) } as never;
  const out = await runStudentTurn(d, { mode: "authenticated", auth: AUTH, threadId: "th", turnId: "tu", text, memory: { messages, facts, revision: "r1" } } as never);
  return { message: out.response.message ?? "", seen };
}

// ---- Fix 3: never state a school subject or mark the student did not give ----
test("w14 fix 3: 'your maths' and 'your marks' that nobody gave become needs or are dropped; given subjects and interests stay", () => {
  const none = ["class 12", "pilot"];
  assert.equal(withoutOwnedSubjects("Because your maths and physics in Class 12 and your computer science interest give you the base, it fits.", ["computer science"]),
    "Because maths and physics in Class 12 and your computer science interest give you the base, it fits.");
  assert.equal(withoutOwnedSubjects("Your physics and maths in class 12 matter here.", none), "Physics and maths in class 12 matter here.");
  assert.equal(withoutOwnedSubjects("Pilots need focus. Your marks in physics are strong. It takes years.", none), "Pilots need focus. It takes years.");
  assert.equal(withoutOwnedSubjects("Pilots need focus. Your strong biology helps. It takes years.", none), "Pilots need focus. Strong biology helps. It takes years.");
  // given by the student, by a saved fact or in a message: stays
  assert.equal(withoutOwnedSubjects("Your maths and physics help.", ["I like maths and physics"]), "Your maths and physics help.");
  assert.equal(withoutOwnedSubjects("Your strong biology helps.", ["subject: biology"]), "Your strong biology helps.");
  assert.equal(withoutOwnedSubjects("Your marks in maths are strong.", ["I got 92% marks in maths"]), "Your marks in maths are strong.");
  // one subject given, one not: the run is neutral
  assert.equal(withoutOwnedSubjects("Your maths and chemistry help.", ["maths"]), "Maths and chemistry help.");
  // a liking is not a school record
  assert.equal(withoutOwnedSubjects("Medicine suits your biology interest.", none), "Medicine suits your biology interest.");
  // an exam name or a test score is no claim of marks
  assert.equal(withoutOwnedSubjects("Your NEET score decides the college.", none), "Your NEET score decides the college.");
  // a need said as a need is untouched
  const need = "A pilot needs maths and physics in class 12.";
  assert.equal(withoutOwnedSubjects(need, none), need);
  // not a subject: untouched
  assert.equal(withoutOwnedSubjects("Your goal is to be a pilot and your interest is drones.", none), "Your goal is to be a pilot and your interest is drones.");
});

test("w14 fix 3: ordinary advice about marks, tests and choices is not a claim and keeps every word", () => {
  for (const keep of ["Upload your marks card and passport.", "Your marks sheet is needed for the visa.", "Your marks in the board exam will be asked at admission.", "Your percentage in class 12 must be above 75%.",
    "Keep your grades up.", "Don't worry about your marks. Many pilots start modestly.", "Based on your marks and interests, Science fits.", "If your marks are good, apply early.", "Make sure your grades are high in class 12.",
    "Take your maths test early.", "Is your maths strong? Tell me.", "If your maths is weak, try Commerce.", "Look at your science stream options.", "Talk to your physics teacher.", "Improve your English for IELTS.", "Your history of helping others counts.",
    "आपके बोर्ड के अंक काम आएंगे।", "अगर आपके अंक अच्छे हैं तो आवेदन करें।", "Agar aapke marks achhe hain to apply karein."]) assert.equal(withoutOwnedSubjects(keep, ["class: 12", "career goal: pilot"]), keep, keep);
  // list lines keep their marks and their layout
  assert.equal(withoutOwnedSubjects("Two reasons:\n1. Your maths: used every day.\n- Your physics helps.\n\nWhich first?", ["pilot"]), "Two reasons:\n1. Maths: used every day.\n- Physics helps.\n\nWhich first?");
});

test("w14 fix 3: what counts as given: a saved fact with its name, whole words only", () => {
  const claim = "Pilots need focus. Your marks are good.";
  assert.equal(withoutOwnedSubjects(claim, ["class_12_percentage: 85"]), claim);
  assert.equal(withoutOwnedSubjects(claim, ["I scored 85 in my boards"]), claim);
  for (const none of ["I am in grade 10", "my goal is a high score in IELTS", "grade: 10"]) assert.equal(withoutOwnedSubjects(claim, [none]), "Pilots need focus.", none);
  assert.equal(withoutOwnedSubjects("Pilots need focus. Your maths score is high.", ["pilot"]), "Pilots need focus.");
  assert.equal(withoutOwnedSubjects("Your science helps.", ["interest: computer science"]), "Science helps.");
  assert.equal(withoutOwnedSubjects("Your maths helps.", ["I live in Mathura"]), "Maths helps.");
  assert.equal(withoutOwnedSubjects("Your maths and physics help.", ["I have PCM"]), "Your maths and physics help.");
});

test("w14 fix 3: Hinglish and Hindi", () => {
  assert.equal(withoutOwnedSubjects("Aapki maths aur physics class 12 mein kaam aayegi.", ["pilot"]), "Maths aur physics class 12 mein kaam aayegi.");
  assert.equal(withoutOwnedSubjects("आपकी गणित और भौतिकी कक्षा 12 में काम आएगी।", ["pilot"]), "गणित और भौतिकी कक्षा 12 में काम आएगी।");
  assert.equal(withoutOwnedSubjects("आपके विज्ञान में अच्छे अंक हैं। पायलट के लिए अभ्यास चाहिए।", ["pilot"]), "पायलट के लिए अभ्यास चाहिए।");
  assert.equal(withoutOwnedSubjects("आपकी गणित अच्छी है।", ["मुझे गणित पसंद है"]), "आपकी गणित अच्छी है।");
  assert.equal(withoutOwnedSubjects("Aapki marks achhe hain. Pilot ke liye physics chahiye.", ["pilot"]), "Pilot ke liye physics chahiye.");
});

test("w14 fix 3: a signed-in 'why does the first one fit me?' reply drops the subjects the model made up, and the prompt says needs are needs", async () => {
  const invented = "Pilot fits you because your maths and physics in Class 12 and your computer science interest give you the base. Pilot training needs maths and physics at school. Which part first?";
  const facts: Fact[] = [...GOAL, { key: "interest", value: "computer science", source: "student-confirmed" }];
  const r = await turn("Why does the first one fit me?", facts, invented, [{ role: "user", text: "Which careers match me best?" }, { role: "assistant", text: "Pilot." }]);
  assert.doesNotMatch(r.message, /your maths|your physics/iu, r.message);
  assert.match(r.message, /maths and physics in Class 12/u, r.message);
  assert.match(r.message, /your computer science interest/u, r.message);
  assert.match(r.message, /Pilot training needs maths and physics at school\./u);
  // the student did give maths in an earlier message: it stays
  const said = await turn("Why does the first one fit me?", facts, invented, [{ role: "user", text: "I am good at maths and physics" }, { role: "assistant", text: "Pilot." }]);
  assert.match(said.message, /your maths and physics in Class 12/u, said.message);
  const { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT } = await import("../src/student/lang.js");
  for (const p of [GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT]) assert.match(p, /said as a need \(\\?"an architect needs maths in class 12\\?"\), never as the student's own/u);
});

// ---- Fix 4: which stream suits me ----
test("w14 fix 4a: the stream-fit ask is read in three languages; the hint needs a saved like or goal and holds no digit", () => {
  for (const q of ["Which stream suits me?", "mere liye kaun si stream sahi rahegi?", "मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?"]) assert.equal(asksStreamFit(q), true, q);
  for (const q of ["Compare all the streams", "What is the fee of Commerce?", "Tell me about my class", "what is the best stream of the Ganga river", "which stream fits a pilot", "is science the right stream for my brother", "Which stream suits my sister?", "मेरे भाई के लिए कौन सी स्ट्रीम सही रहेगी?"]) assert.equal(asksStreamFit(q), false, q);
  const facts = [{ key: "career_goal", value: "pilot" }, { key: "interest", value: "building drones" }, { key: "subject", value: "computer science" }];
  const hint = streamKnownHint("मैं 10वीं में हूँ। मेरे लिए कौन सी स्ट्रीम सही रहेगी?", facts);
  assert.match(hint, /name one or two of those saved facts/u); assert.doesNotMatch(hint, /\d/u); assert.doesNotMatch(hint, /pilot|drones/u);
  assert.equal(streamKnownHint("Which stream suits me?", []), "");
  assert.equal(streamKnownHint("Which stream suits me?", [{ key: "target_country", value: "Canada" }, { key: "class", value: "10" }]), "");
  assert.equal(streamKnownHint("What is the fee in Canada?", facts), "");
  assert.equal(streamKnownHint("Which stream suits me?", [{ key: "budget_goal", value: "20 lakh" }, { key: "subject_marks", value: "80" }]), "", "a budget goal or marks say no liking");
});

test("w14 fix 4a: the model is told to use the saved goal and interest on a signed-in stream-fit ask; with nothing saved there is no such hint", async () => {
  const facts: Fact[] = [{ key: "career_goal", value: "pilot", source: "student-confirmed" }, { key: "interest", value: "building drones", source: "student-confirmed" }, { key: "subject", value: "computer science", source: "student-confirmed" }];
  const ask = "मेरे लिए कौन सी स्ट्रीम सही रहेगी?"; // 30 Dec (w16): with "मैं 10वीं में हूँ" the reply is code-written (w16-told.test.ts), so this one keeps the model path
  const a = await turn(ask, facts, "आपने बताया है कि आपको ड्रोन बनाना पसंद है और आप पायलट बनना चाहते हैं। इन दोनों के लिए साइंस सबसे ज़्यादा रास्ते खुले रखती है। क्या आपको गणित पसंद है?", [], "hi");
  assert.ok(a.seen.some((q) => /name one or two of those saved facts/u.test(q)), a.seen.join("\n---\n").slice(0, 600));
  const b = await turn(ask, [{ key: "class", value: "10", source: "pathlynks" }], "साइंस में प्रयोग और गणित, कॉमर्स में हिसाब, आर्ट्स में समाज। आपको क्या पसंद है?", [], "hi");
  assert.ok(!b.seen.some((q) => /name one or two of those saved facts/u.test(q)), "nothing saved: today's reply");
  const guest = await turn("Which stream suits me?", [], "Science, Commerce or Arts, it depends. What do you like?");
  assert.ok(!guest.seen.some((q) => /name one or two of those saved facts/u.test(q)));
});

test("w14 fix 4b: stand-alone stream names in a Devanagari reply are written in Devanagari; courses, degrees, tools and other languages keep their names", () => {
  assert.equal(withHindiStreamNames("Science में प्रयोग और गणित, Commerce में हिसाब, Arts में समाज, Humanities में इतिहास।"), "साइंस में प्रयोग और गणित, कॉमर्स में हिसाब, आर्ट्स में समाज, ह्यूमैनिटीज़ में इतिहास।");
  assert.equal(withHindiStreamNames("आप Science या Commerce ले सकते हैं।"), "आप साइंस या कॉमर्स ले सकते हैं।");
  for (const keep of ["Computer Science में बीटेक करें।", "आप Data Science पढ़ सकते हैं।", "Master of Arts की डिग्री मिलती है।", "Bachelor of Science एक डिग्री है।", "यह Political Science का कोर्स है।", "देखिए (Science Career Library) टूल।", "Science Fiction किताबें पढ़िए।", "वेबसाइट example.com/science देखिए।", "आपके लिए सबसे अच्छी Fine Arts है।"]) assert.equal(withHindiStreamNames(keep), keep, keep);
  // lists, labels and "stream" take the Devanagari form too; a college, a web address and a possessive keep their own
  for (const [a, b] of [["आप Science/Commerce में से चुनें, दोनों ठीक हैं।", "आप साइंस/कॉमर्स में से चुनें, दोनों ठीक हैं।"], ["Science: प्रयोग और गणित का रास्ता।", "साइंस: प्रयोग और गणित का रास्ता।"], ["आपके लिए Science stream सही रह सकती है।", "आपके लिए साइंस स्ट्रीम सही रह सकती है।"],
    ["आप Science (PCM) या Science (गणित के साथ) ले सकते हैं।", "आप साइंस (PCM) या साइंस (गणित के साथ) ले सकते हैं।"], ["सबसे खुला रास्ता है Science.", "सबसे खुला रास्ता है साइंस."]] as const) assert.equal(withHindiStreamNames(a), b, a);
  for (const keep of ["यह Arts & Science College अच्छा कॉलेज है।", "पूरी जानकारी science.org पर देखिए।", "यह Science's वाला लेख पढ़ सकते हैं।", "यह AI/Science वाला कोर्स अलग होता है।", "Science (Hons) की डिग्री तीन साल की है।", "College of Arts & Science में दाखिला लीजिए।"]) assert.equal(withHindiStreamNames(keep), keep, keep);
  // English and Hinglish replies are never touched
  for (const keep of ["Science, Commerce and Arts are the three streams.", "Aap Science ya Commerce le sakte hain."]) assert.equal(withHindiStreamNames(keep), keep, keep);
});

test("w14 fix 4b: the shown Hindi reply has the stream names in Devanagari", async () => {
  const r = await turn("मेरे लिए कौन सी स्ट्रीम सही रहेगी?", [{ key: "class", value: "10", source: "pathlynks" }], "Science में प्रयोग और गणित, Commerce में हिसाब और Arts में समाज पढ़ते हैं। आपको क्या पसंद है?", [], "hi");
  assert.doesNotMatch(r.message, /Science|Commerce|Arts/u, r.message);
  assert.match(r.message, /साइंस.*कॉमर्स.*आर्ट्स/u, r.message);
});
