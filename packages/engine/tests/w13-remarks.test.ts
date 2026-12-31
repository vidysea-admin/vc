// 29 Dec 2026 (wave 13, the last scoring round's remarks): short texts a student could not act on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { isForumSource } from "../src/student/classify.js";
import { analystPay, noResultsLine, toldCareersText, TOLD_CAREERS } from "../src/student/lang.js";
import { IRELAND_SCHOLARSHIPS, IRELAND_SCHOLARSHIP_SOURCES } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const LANGS = ["en", "hi-Latn", "hi"] as const;

test("S-25: with no assessment finished the reply names the one to start with", () => {
  for (const [lang, re] of [["en", /Start with Career Interest/u], ["hi-Latn", /Career Interest se shuru/u], ["hi", /Career Interest से शुरू/u]] as const) {
    assert.match(noResultsLine(lang, undefined), re, lang);
    assert.doesNotMatch(noResultsLine(lang, { count: 2 }), /Career Interest/u, `${lang}: started ones are finished first`);
  }
});

test("S-25: 'You haven't finished any assessment' is not said again when the reply before it said so", () => {
  const ideas = "Drone engineering fits you because you like building drones. Which part first?";
  for (const lang of LANGS) {
    const none = noResultsLine(lang, undefined), first = none.slice(0, 30);
    assert.ok(toldCareersText(none, lang, ideas, undefined, [])!.startsWith(first), `${lang}: the first time it is said`);
    const receipt = [{ role: "user", text: "Show my assessment results" }, { role: "assistant", text: "Your portal records are checked live." }];
    for (const earlier of [receipt, [{ role: "user", text: "My results?" }, { role: "assistant", text: none }]]) {
      const m = toldCareersText(none, lang, ideas, undefined, earlier)!;
      assert.ok(m.startsWith(TOLD_CAREERS[lang].from), `${lang}: ${m}`);
      assert.ok(!m.includes(first), m);
    }
    // Another record was read before: nothing about assessments was told yet.
    assert.ok(toldCareersText(none, lang, ideas, undefined, [{ role: "user", text: "Show my shortlist" }, { role: "assistant", text: "Your portal records are checked live." }])!.startsWith(first), lang);
  }
});

const signed = (text: string, waiting: { key: string; value: string }[]) => {
  const d = { kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG } as unknown as StudentGraphDeps;
  return runStudentTurn(d, { mode: "authenticated", auth: { role: "student", studentId: "syn-stu-13", tenantId: "sandbox" }, threadId: "th", turnId: "tu", text, memory: { messages: [], facts: [], revision: "r1" }, waitingFacts: waiting } as never).then((o) => o.response.message ?? "");
};
test("S-28: the details that wait for a yes say where they come from and what the yes does", async () => {
  const two = await signed("What do you remember about me?", [{ key: "study_plan", value: "science" }, { key: "interest", value: "computers" }]);
  assert.match(two, /2 points wait for your OK: .*science.*computers\. You told me these in chat, and they are saved only if you confirm them under the "What I remember" button\./u, two);
  const hindi = await signed("तुम्हें मेरे बारे में क्या याद है?", [{ key: "interest", value: "computers" }]);
  assert.match(hindi, /यह आपने चैट में बताई थी; "What I remember" बटन में पुष्टि करने पर ही सेव होगी/u, hindi);
  const one = await signed("What do you remember about me?", [{ key: "interest", value: "computers" }]);
  assert.match(one, /You told me this in chat, and it is saved only if you confirm it under the "What I remember" button\./u, one);
});

test("T-14: three options in Ireland, each open to Indian students, with the official page of each", () => {
  for (const [lang, open] of [["en", /all open to Indian students/u], ["hi-Latn", /teeno Indian students ke liye khule/u], ["hi", /तीनों भारतीय छात्रों के लिए खुले/u]] as const) {
    const t = IRELAND_SCHOLARSHIPS[lang], lines = t.split("\n");
    assert.match(lines[0]!, open, lang);
    assert.deepEqual(lines.filter((l) => /^\d\. /u.test(l)).map((l) => l[0]), ["1", "2", "3"], lang);
    for (const fact of ["DCU", "€4,400", "€5,000", "€2,000", { en: "offers you a place", "hi-Latn": "offer milne par", hi: "ऑफ़र मिलने पर" }[lang]]) assert.ok(t.includes(fact), `${lang}: ${fact}`);
  }
  assert.ok(IRELAND_SCHOLARSHIP_SOURCES.some((s) => new URL(s.url!).hostname === "www.dcu.ie"));
});

test("T-17: the India figure says which years its salaries are from", () => {
  assert.match(analystPay({ market: "India", both: false }).message, /459 salaries from job postings between December 2023 and December 2026/u);
});

test("S-HI: a page of uploaded documents is not a source", () => {
  for (const url of ["https://www.scribd.com/document/1/Class-11-subjects", "https://in.scribd.com/doc/2", "https://www.slideshare.net/x/y", "https://www.studocu.com/in/document/x", "https://www.coursehero.com/file/1"]) assert.equal(isForumSource({ url, title: "Class 11 subjects" }), true, url);
  for (const url of ["https://www.cbse.gov.in/subjects", "https://describd.com/x"]) assert.equal(isForumSource({ url, title: "Class 11 subjects" }), false, url);
});
