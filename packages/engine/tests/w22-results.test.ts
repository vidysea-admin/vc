// 31 Dec 2026 (w22 results, S-25): a signed-in PathLynks student with no finished assessment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { mayQuoteBack, privateValue } from "../src/student/career-facts.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const auth = { role: "student" as const, studentId: "stu-none", tenantId: "pathlynks-preprod" };
const deps = (): StudentGraphDeps => ({ kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, pathlynksTimeoutMs: 50 });
type Msg = { role: "user" | "assistant"; text: string };
const told = (pairs: [string, string][]) => pairs.map(([key, value]) => ({ key, value, source: "student-confirmed" as const }));
const FACTS = told([["career_goal", "pilot"], ["interest", "building drones"], ["extracurricular_activity", "coding club"], ["preferred_subject", "computer science"]]);
// the buttons live in the A2UI "Chips" component of the reply
const chipsOf = (ui: unknown): { label: string; ask: string }[] => {
  const comps = ((ui as { updateComponents?: { components?: { component?: string; items?: { label: string; ask: string }[] }[] } }[] | undefined) ?? []).flatMap((u) => u.updateComponents?.components ?? []);
  return comps.filter((c) => c.component === "Chips").flatMap((c) => c.items ?? []);
};
async function turn(text: string, facts: { key: string; value: string; source: string }[], messages: Msg[] = []) {
  const out = await runStudentTurn(deps(), { mode: "authenticated" as const, auth, threadId: "th-1", turnId: "tu-1", text, memory: { revision: "r", messages, facts: [{ key: "assessment_status", value: "0 assessments completed", source: "pathlynks" as const }, ...facts] } } as never);
  return { m: out.response.message ?? "", chips: chipsOf((out.response as { ui?: unknown }).ui), sources: out.response.sources ?? [] };
}
const Q1 = "What do my PathLynks records say about me? List my assessment results and what they mean for my career choice.";
const ASK = /Shall I suggest careers|Kya main aapki batayi baaton se careers|क्या मैं आपकी बताई बातों से करियर/u;
const L = [
  ["en", Q1, "Show my assessment results"],
  ["hi-Latn", "Mere PathLynks records mere baare mein kya kehte hain? Mere assessment results dikhao.", "mere assessment results dikhao"],
  ["hi", "मेरे PathLynks रिकॉर्ड मेरे बारे में क्या कहते हैं? मेरे असेसमेंट के नतीजे दिखाओ।", "मेरे असेसमेंट के नतीजे दिखाओ"],
] as const;
test("w28 S-25 turn 1: no results, then the ONE next step with its page, one line of what was told, no list of careers, one question (en, hi-Latn, hi)", async () => {
  const OPEN = { en: "You haven't finished any PathLynks assessment yet, so there are no results to show. Start with Career Interest: it shows which kinds of work you would enjoy. ",
    "hi-Latn": "Aapne abhi koi PathLynks assessment poora nahi kiya hai, isliye dikhane ke liye results nahi hain. Career Interest se shuru karein: ", hi: "आपने अभी कोई PathLynks असेसमेंट पूरा नहीं किया है, इसलिए दिखाने के लिए नतीजे नहीं हैं। Career Interest से शुरू करें: " } as const;
  for (const [lang, q] of L) {
    const a = await turn(q, FACTS);
    assert.ok(a.m.startsWith(OPEN[lang]), `${lang}\n${a.m}`);
    assert.match(a.m, lang === "en" ? /appear under Know Yourself once your school assigns them/u : lang === "hi-Latn" ? /School ke assign karne par/u : /स्कूल के असाइन करने पर/u, a.m);
    // the page address (the widget turns it into the card) stands right under the step, before what the student told
    assert.deepEqual(a.m.split("\n\n").map((p, i) => i === 1 ? /^https:\/\/\S+\/know-yourself$/u.test(p) : p.includes("know-yourself")), [false, true, false, false], a.m);
    assert.doesNotMatch(a.m, /^- /mu, a.m);
    assert.doesNotMatch(a.m, /robotics|रोबोटिक्स|software|सॉफ्टवेयर/iu, a.m);
    assert.doesNotMatch(a.m, /assigned to you|has assigned|match(?:es)?\b/iu, a.m);
    const words = a.m.replace(/https:\S+/gu, "").trim().split(/\s+/u).length;
    assert.ok(words <= (lang === "en" ? 75 : 90), `${lang}: ${words} words\n${a.m}`);
    assert.equal((a.m.match(/\?/gu) ?? []).length, 1, a.m);
    assert.match(a.m, ASK, a.m);
    assert.equal(a.sources.length, 1);
    assert.equal(a.chips.length, 1, JSON.stringify(a.chips));
    if (lang === "en") { assert.match(a.m, /\n\nSo far you told me: your goal is pilot, you like building drones, /u, a.m); assert.equal(a.chips[0]!.ask, "Which careers match me best?"); }
  }
});
test("w22 S-25 turn 1: no told facts keeps today's words and no list; one matching career only keeps the old question", async () => {
  const none = await turn(Q1, []);
  assert.doesNotMatch(none.m, /^- /mu, none.m);
  assert.doesNotMatch(none.m, /not results/u, none.m);
  const one = await turn(Q1, told([["career_goal", "pilot"]]));
  assert.doesNotMatch(one.m, /^- /mu, one.m);
  assert.match(one.m, /Shall I suggest careers/u, one.m);
});
test("w22 S-25 turn 1: an unsafe or health fact is never said back", async () => {
  const bad = told([["career_goal", "pilot"], ["interest", "building drones"], ["interest", "I want to hurt myself and die"]]);
  const a = await turn(Q1, bad);
  assert.doesNotMatch(a.m, /hurt|die/iu, a.m);
  assert.match(a.m, /you like building drones/u, a.m);
  const stressed = await turn("I feel hopeless. " + Q1, FACTS);
  assert.doesNotMatch(stressed.m, /pilot/iu, stressed.m);
});
test("w22 S-25 turn 2: the repeat is short, has no question back, and carries one button that says what it opens (en, hi-Latn, hi)", async () => {
  for (const [lang, q, again] of L) {
    const first = await turn(q, FACTS);
    const b = await turn(again, FACTS, [{ role: "user", text: q }, { role: "assistant", text: "Your portal records are checked live." }]);
    assert.doesNotMatch(b.m, ASK, `${lang}\n${b.m}`);
    assert.doesNotMatch(b.m, /^- /mu, b.m);
    assert.match(b.m, /know-yourself|Know Yourself/u, b.m);
    assert.ok(b.m.length < first.m.length, `${lang} shorter`);
    assert.equal(b.chips.length, 1, `${lang}: ${JSON.stringify(b.chips)}`);
    assert.match(b.chips[0]!.label, /Know Yourself/u);
    assert.equal(b.sources.length, 0, "w24: the button, not the page card as well");
  }
});

// ---- 31 Dec, review repairs ----
test("w22 S-25 review: a health fact, a relative's wish and a hard moment are never repeated; the told line speaks the chat's language", async () => {
  for (const [lang, q] of L) {
    const a = await turn(q, told([["career_goal", "pilot"], ["interest", "building drones"], ["interest", "I have diabetes"], ["interest", "my father wants me to be a doctor"], ["extracurricular_activity", "stopped football after my surgery"]]));
    assert.doesNotMatch(a.m, /diabetes|father|doctor|surgery/iu, `${lang}\n${a.m}`);
    if (lang === "hi") assert.match(a.m, /[\u0900-\u097F]/u, a.m);
  }
});
test("w22 S-25 review: the button of the second answer opens the page in every language", async () => {
  for (const [lang, q, again] of L) {
    const b = await turn(again, FACTS, [{ role: "user", text: q }, { role: "assistant", text: "Your portal records are checked live." }]);
    const out = await runStudentTurn(deps(), { mode: "authenticated" as const, auth, threadId: "th-2", turnId: "tu-2", text: b.chips[0]!.ask, memory: { revision: "r", messages: [], facts: [] } } as never);
    assert.match(JSON.stringify([(out.response as { hostAction?: unknown }).hostAction ?? null, (out.response as { ui?: unknown }).ui ?? null]), /know-yourself|\/know/u, `${lang} ${b.chips[0]!.ask}: ${out.response.message}`);
  }
});
test("w22 S-25 review: an own injury or illness is private, an interest in surgery as work is not", () => {
  for (const v of ["stopped football after my surgery", "cricket till I had an accident", "knee injury ke baad chess", "dance, operation ke baad", "मेरी चोट के बाद शतरंज", "mental health club", "I was in hospital for two months", "spent three weeks in the hospital", "अस्पताल में भर्ती", "मेरी सर्जरी के बाद कैरम", "going to the mandir", "मंदिर जाना", "depression", "adhd", "autistic", "bimari", "कैंसर"]) assert.equal(privateValue(v), true, v);
  for (const v of ["heart surgery and robotics", "surgeon", "football", "building drones", "coding club", "road accident data project", "my hospitality dream", "after hospitality management", "सर्जरी में करियर", "volunteering in a hospital", "army bharti"]) assert.equal(privateValue(v), false, v);
  for (const v of ["My father is ill and I want to earn money soon", "I was in hospital so the work stopped", "I feel like a failure after it broke"]) assert.equal(mayQuoteBack(v), false, v);
  for (const v of ["The battery died after 2 minutes, so I used a lighter frame", "we met every Friday after the last class", "motor garam ho raha tha isliye chhota gear lagaya", "बैटरी दो मिनट ही चली, इसलिए मैंने हल्का फ्रेम इस्तेमाल किया"]) assert.equal(mayQuoteBack(v), true, v);
});

test("w30 S-25: three wordings of the results question: reply 1 has the page card first, replies 2 and 3 are shorter and each adds a new idea", async () => {
  const qs = ["What do my results say about me?", "So what do my assessment results tell about me?", "Please show me what my assessment results say about me."];
  const messages: Msg[] = [];
  const outs: { m: string; chips: { label: string; ask: string }[]; sources: unknown[] }[] = [];
  for (const q of qs) { const a = await turn(q, FACTS, messages); outs.push(a); messages.push({ role: "user", text: q }, { role: "assistant", text: a.m }); }
  assert.equal(outs[0]!.sources.length, 1, outs[0]!.m);
  assert.ok(outs[0]!.m.indexOf("know-yourself") >= 0 && outs[0]!.m.indexOf("know-yourself") < outs[0]!.m.indexOf("So far you told me"), outs[0]!.m);
  for (const i of [1, 2]) { assert.ok(outs[i]!.m.length < outs[0]!.m.length, `reply ${i + 1} shorter\n${outs[i]!.m}`); assert.notEqual(outs[i]!.m, outs[i - 1]!.m); }
  assert.notEqual(outs[2]!.m, outs[1]!.m, outs.map((o) => o.m).join("\n---\n"));
  // w30: the page card stood in reply 1, so reply 2 offers the one new thing there is: careers from what the student told
  assert.equal(outs[1]!.chips.length, 1, JSON.stringify(outs[1]!.chips)); assert.equal(outs[1]!.chips[0]!.ask, "Which careers match me best?");
  assert.match(outs[2]!.m, /careers from what you told me/u, outs[2]!.m); assert.equal((outs[2]!.m.match(/\?/gu) ?? []).length, 0, outs[2]!.m);
  assert.equal(outs[2]!.chips.length, 1); assert.match(outs[2]!.chips[0]!.label, /Know Yourself/u);

});
