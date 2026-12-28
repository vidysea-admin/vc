// 28 Dec (signed): level read from the student, one-line asks, a documents list that names APS, no repeated paragraphs, class and board used.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";
import { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, asksOneLine } from "../src/student/lang.js";
import { apsInDocuments, askWithLevel, degreeLevelOf, withoutAssumedLevel, withoutSaidParagraphs } from "../src/tools/catalog.js";

test("the level is read from this message, then the talk, then the saved facts; none known stays unknown", () => {
  assert.equal(degreeLevelOf(["Germany or Ireland for a master's in CS?", "earlier: bachelor"], []), "master");
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?", "I want to do my masters abroad"], []), "master");
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?"], [{ key: "intended_degree", value: "Master of Science" }]), "master");
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?"], [{ key: "class", value: "Class 12" }]), "bachelor");
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?"], [{ key: "interest", value: "bachelor of robots" }]), undefined);
  assert.equal(degreeLevelOf(["Germany or Ireland for CS?"], []), undefined);
});
test("a level the student did not give is dropped as a claim about what they will study, and a level is never swapped", () => {
  const said = "I would lean towards Ireland for your bachelor's in computer science, since it is taught in English.";
  assert.equal(withoutAssumedLevel(said), "I would lean towards Ireland for computer science, since it is taught in English.");
  assert.equal(withoutAssumedLevel("Fees are lower in Germany at your bachelor's level[1]."), "Fees are lower in Germany[1].");
  assert.equal(withoutAssumedLevel("For your master's in Germany, tuition is low."), "For Germany, tuition is low.");
  // A known level changes nothing in the text; a degree held or a document is never touched.
  assert.equal(withoutAssumedLevel(said, "master"), said);
  for (const t of ["Documents: your bachelor's degree certificate and transcripts.", "Bring your bachelor's.", "If your bachelor's is in CS you can apply.", "Send your bachelor's degree for the master's.",
    "your bachelor's, then your master's later.", "| Item | for your bachelor's in CS |", "> \"for your bachelor's in CS\" [1]"]) assert.equal(withoutAssumedLevel(t), t, t);
  for (const k of ["bachelor", "master"] as const) assert.doesNotMatch(withoutAssumedLevel("Documents: your bachelor's degree certificate.", k), /master/);
});
test("a brother's or friend's level is not the student's; a held bachelor's means the master's is next", () => {
  assert.equal(degreeLevelOf(["Germany or Ireland?", "My brother is doing his masters in Canada."], []), undefined);
  assert.equal(degreeLevelOf(["mera bhai masters kar raha hai"], []), undefined);
  assert.equal(degreeLevelOf(["मेरा भाई मास्टर्स कर रहा है"], []), undefined);
  assert.equal(degreeLevelOf(["I have a bachelor's, now Germany or Ireland?"], []), "master");
  assert.equal(degreeLevelOf(["I want a bachelor's in Canada", "My friend wants masters"], []), "bachelor");
});
test("the fee lines follow the level the student gave, never the model's guess", () => {
  const reply = "I would lean towards Ireland for your bachelor's in computer science.";
  assert.equal(askWithLevel("Germany or Ireland for CS?", reply, "master"), "Germany or Ireland for CS? (master's)");
  assert.equal(askWithLevel("Germany or Ireland for CS?", reply), "Germany or Ireland for CS?");
  assert.equal(askWithLevel("Germany or Ireland for a master's?", reply, "bachelor"), "Germany or Ireland for a master's?");
});
test("in one line is recognised in the three languages", () => {
  for (const t of ["So which one do you recommend for me, in one line, and why?", "in one sentence please", "ek line mein batao", "एक लाइन में बताइए", "in short, which one?", "Briefly please", "just one line", "sankshep mein batao", "chhota jawab do", "संक्षेप में बताइए"]) assert.ok(asksOneLine(t), t);
  for (const t of ["Write one line of my SOP", "one line of advice for my SOP", "Tell me about Germany"]) assert.equal(asksOneLine(t), false, t);
});
test("a Germany documents list always names the APS certificate, once", () => {
  const out = apsInDocuments("What documents do I need to study in Germany?", "You need transcripts, a language score and a passport.", "en");
  assert.match(out?.message ?? "", /APS certificate/);
  assert.equal(out?.sources[0]?.url, "https://aps-india.de/aps-process/");
  assert.equal(apsInDocuments("What documents do I need to study in Germany?", "Bring transcripts and the APS certificate.", "en"), undefined);
  assert.equal(apsInDocuments("What documents do I need to study in Canada?", "Bring transcripts.", "en"), undefined);
  assert.equal(apsInDocuments("How do I apply in Germany?", "Pick a course.", "en"), undefined);
});
test("a paragraph our own earlier reply said is not said again; new ones stay; a repeat ask gets everything", () => {
  const aps = "APS certificate: Indian applicants have their academic documents checked by APS India, and it takes at least two weeks.";
  assert.equal(withoutSaidParagraphs(`${aps}\n\nAlso bring a passport copy.`, [`Steps:\n\n${aps}`]), "Also bring a passport copy.");
  assert.equal(withoutSaidParagraphs(aps, [aps]), aps);
  assert.equal(withoutSaidParagraphs("Short.\n\nOther.", ["Short.\n\nOther."]), "Short.\n\nOther.");
  for (const ask of ["repeat the documents list", "say that again", "dobara batao", "फिर से बताइए"]) assert.equal(withoutSaidParagraphs(`${aps}\n\nAlso bring a passport copy.`, [aps], ask), `${aps}\n\nAlso bring a passport copy.`, ask);
  // Source and fixed lines stay.
  assert.equal(withoutSaidParagraphs(`${aps}\n\nhttps://aps-india.de/aps-process/`, [aps, "https://aps-india.de/aps-process/"]), "https://aps-india.de/aps-process/");
});
test("a near-copy of our earlier reply is dropped; a warning, correction or safety line naming the same fact never is", () => {
  const first = "APS certificate: APS India checks Indian academic documents before the visa. It takes at least two weeks and is part of the visa papers.";
  const near = "APS certificate: APS India checks Indian academic documents before the visa. It takes at least two weeks, and is part of your visa papers.";
  assert.equal(withoutSaidParagraphs(`${near}\n\nBring your passport and a language score.`, [first]), "Bring your passport and a language score.");
  assert.match(withoutSaidParagraphs(`The APS fee is 18,000 rupees.\n\nBring your passport.`, [first]), /18,000/);
  assert.match(withoutSaidParagraphs(`${near}\n\nBring your passport.`, [first], "again please"), /APS certificate/);
  for (const w of ["APS does not apply to you, never pay anyone for it.", "APS is not needed if you studied in Nepal, so skip that paragraph about the visa papers.", "If you feel unsafe, call the helpline; APS can wait, it takes at least two weeks anyway."]) {
    assert.match(withoutSaidParagraphs(`${w}\n\nBring your passport.`, [`${w}\n\n${first}`]), /APS/, w);
  }
});
test("less is better: a level claim is cut only when a whole sentence is left", () => {
  for (const t of ["For your bachelor's degree in Germany, fees are low.", "At your master's level you need a 2-year course.", "Aapke master's ke liye IELTS 6.5 chahiye.", "आपके बैचलर्स के लिए फीस कम है।",
    "Apply at your bachelor's level or higher.", "Is it for your bachelor's?", "It is cheaper for your master's in Ireland than in the UK."]) assert.equal(withoutAssumedLevel(t), t, t);
});
test("Hinglish and Hindi word order for a degree already done: the next level is the master's", () => {
  for (const t of ["main bachelors kar chuka hun", "मैंने बीटेक कर लिया है", "btech ho gaya, ab Germany?"]) assert.equal(degreeLevelOf([t], []), "master", t);
});
test("negated and unrelated short asks are not one-line asks", () => {
  for (const t of ["short answer questions in IELTS", "Is a topic in short supply?", "एक लाइन में नहीं, पूरा समझाओ", "not in one line please", "give me a short answer"]) assert.equal(asksOneLine(t), false, t);
});
test("no APS line for a student schooled outside India", () => {
  const ask = "What documents do I need to study in Germany?";
  assert.ok(apsInDocuments(ask, "Bring transcripts.", "en", "class: 12"));
  assert.equal(apsInDocuments(ask, "Bring transcripts.", "en", "I am from Nepal"), undefined);
  assert.equal(apsInDocuments(ask, "Bring transcripts.", "en", "school_country: Nepal"), undefined);
  assert.ok(apsInDocuments(ask, "Bring transcripts.", "en", "I am from India"));
  assert.ok(apsInDocuments(ask, "Bring transcripts.", "en", "I need documents from Germany for the visa"));
});
test("both model prompts carry the level, class and already-said rules", () => {
  for (const p of [GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT]) {
    assert.match(p, /never write "your bachelor's" or "your master's"/);
    assert.match(p, /class or board, use it in plain words/);
    assert.match(p, /already told the student/);
  }
});

// ---- through runStudentTurn: a signed-in turn with a mock model, as the API runs it ----
type Msg = { role: "user" | "assistant"; text: string };
async function turn(text: string, guidance: Record<string, unknown>, messages: Msg[] = [], facts: { key: string; value: string; source: string }[] = []) {
  const provider = new MockProvider({ responses: { "kb-general-guidance": guidance as never } });
  const deps = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, rankable: false } as never;
  const out = await runStudentTurn(deps, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-9", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text, memory: { messages, facts, revision: "r1" } } as never);
  return { response: out.response, calls: provider.calls };
}
const GUIDE = { answer: "Ireland, because it is taught in English and fits your 25 lakh budget. It also has a shorter master's. Germany is cheaper though.", ask: "Which matters more to you?", options: ["Fees", "Visa"] };

test("graph: in one line gives one sentence, no question back and no chips; the same ask without it keeps them", async () => {
  const plain = await turn("Which one do you recommend for me, and why?", GUIDE);
  assert.match(JSON.stringify(plain.response.ui ?? []) + (plain.response.message ?? ""), /Which matters more|Fees/);
  for (const ask of ["So which one do you recommend for me, in one line, and why?", "which one, briefly?", "ek line mein batao kaunsa better hai", "संक्षेप में बताइए कौन सा बेहतर है"]) {
    const r = (await turn(ask, GUIDE)).response;
    assert.doesNotMatch(r.message ?? "", /\?/u, ask);
    assert.doesNotMatch(r.message ?? "", /It also has a shorter/u, ask);
    assert.doesNotMatch(JSON.stringify(r.ui ?? []), /Chips|Fees|Visa/u, ask);
  }
});
test("graph: the level said earlier in the thread goes to the model and is never swapped in the text; the student's brother counts for nothing", async () => {
  const said = [{ role: "user", text: "I want to do my masters abroad" }, { role: "assistant", text: "Which country?" }] as Msg[];
  const mine = await turn("Germany or Ireland, which costs less for me?", { answer: "Documents: your bachelor's degree certificate and transcripts count for Germany." }, said);
  assert.match(mine.calls.map((c) => JSON.stringify(c)).join("\n"), /level of study, from their own words: master's/);
  assert.match(mine.response.message ?? "", /your bachelor's degree certificate/);
  assert.doesNotMatch(mine.response.message ?? "", /your master's/);
  const brother = await turn("Germany or Ireland, which costs less for me?", { answer: "Germany is cheaper for tuition at your bachelor's level." }, [{ role: "user", text: "My brother is doing his masters in Canada." }, { role: "assistant", text: "Nice." }]);
  assert.doesNotMatch(brother.calls.map((c) => JSON.stringify(c)).join("\n"), /level of study, from their own words/);
  assert.doesNotMatch(brother.response.message ?? "", /your bachelor's level/);
});
test("graph: a documents list for Germany names the APS certificate; not for a student from Nepal; a repeat ask repeats", async () => {
  const docs = { answer: "Bring your transcripts, passport and a language score." };
  const r = await turn("What documents do I need for Germany?", docs);
  assert.match(r.response.message ?? "", /APS certificate/);
  assert.ok(r.response.sources.some((x) => /aps-india/.test(x.url ?? "")));
  const nepal = await turn("What documents do I need for Germany?", docs, [], [{ key: "school_country", value: "Nepal", source: "student-confirmed" }]);
  assert.doesNotMatch(nepal.response.message ?? "", /APS certificate/);
  const said = "Bring your transcripts, passport and a language score for your application to a German university this year.";
  const again = await turn("repeat the documents list for Germany", { answer: said }, [{ role: "user", text: "documents for Germany" }, { role: "assistant", text: said }]);
  assert.match(again.response.message ?? "", /Bring your transcripts/);
});
test("graph: the saved class and board reach the model in the prompt", async () => {
  const r = await turn("which stream should I take", { answer: "Since you are in Class 10, think about science if you like maths." }, [], [{ key: "class", value: "Class 10", source: "student-confirmed" }, { key: "board", value: "CBSE", source: "student-confirmed" }]);
  const sent = r.calls.map((c) => JSON.stringify(c)).join("\n");
  assert.match(sent, /Class 10/); assert.match(sent, /CBSE/); assert.match(sent, /class or board, use it in plain words/);
});
test("graph: a fees question with no level known gets one short question back, and none once the level is known", async () => {
  const fees = { answer: "Germany public universities charge little or no tuition fee." };
  assert.match((await turn("Compare the cost of studying in Germany and Ireland", fees)).response.message ?? "", /Bachelor's or master's\?$/);
  assert.doesNotMatch((await turn("Compare the cost of a master's in Germany and Ireland", fees)).response.message ?? "", /Bachelor's or master's\?/);
});
test("graph: no level question for a school student or a PathLynks student, and only once per talk", async () => {
  const fees = { answer: "Germany public universities charge little or no tuition fee." };
  const cmp = "Compare the cost of studying in Germany and Ireland";
  const cls = [{ key: "class", value: "Class 10", source: "student-confirmed" }];
  for (const ask of [cmp, "Germany aur Ireland ki cost compare karo", "जर्मनी और आयरलैंड की लागत compare करो"]) assert.doesNotMatch((await turn(ask, fees, [], cls)).response.message ?? "", /\?$/u, ask);
  assert.doesNotMatch((await turn(`${cmp}, I am in class 11`, fees)).response.message ?? "", /Bachelor's or master's\?/);
  const asked = await turn(cmp, fees, [{ role: "user", text: "fees?" }, { role: "assistant", text: "Fees differ.\n\nBachelor's or master's?" }]);
  assert.doesNotMatch(asked.response.message ?? "", /Bachelor's or master's\?/);
});
