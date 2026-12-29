import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGuestFollowUp } from "../src/student/graph.js";
import { careerFieldNamesIn, rankClaimContradicts, yearsReplyFixed } from "../src/student/career-facts.js";

const FEW = "Which of these needs the least years of study?";
const Q1 = "careers for someone who likes maths";

test("29 Dec w7 T-03: careers named as fields, persons, plurals, Hindi and Hinglish all carry as table careers", () => {
  assert.deepEqual(careerFieldNamesIn("data science, actuarial science, financial analysis and software engineering"), ["data scientist", "actuary", "financial analyst", "software developer"]);
  assert.deepEqual(careerFieldNamesIn("Data scientists, actuaries and cryptography"), ["data scientist", "actuary", "cryptographer"]);
  assert.deepEqual(careerFieldNamesIn("डेटा साइंस, एक्चुअरी और सॉफ्टवेयर इंजीनियर"), ["data scientist", "actuary", "software developer"]);
  assert.deepEqual(careerFieldNamesIn("I like cooking"), []);
});

test("29 Dec w7 T-03: a reply that names fields gets the same code-made answer as one that names careers", () => {
  const A = "Good fits are data science, actuarial science, financial analysis and software engineering.";
  const q = resolveGuestFollowUp(FEW, [{ q: Q1, a: A }]);
  assert.match(q, /\(among data scientist, actuary, financial analyst, software developer\)$/u, q);
  const en = yearsReplyFixed(q, "Software needs the least at 4 years, then actuarial at 3 years.", "en");
  assert.match(en, /^Counting the years after class 12/u, en);
  assert.match(en, /about the same|needs the least/u);
  assert.doesNotMatch(en, /software needs the least at 4/iu);
  assert.equal((en.match(/Counting the years/gu) ?? []).length, 1);
});

test("29 Dec w7 T-03: a career with no figure is named as such, never dropped silently", () => {
  const q = `${FEW} (among data scientist, actuary, ethical hacking)`;
  const en = yearsReplyFixed(q, "x", "en");
  assert.match(en, /ethical hacking/u, en);
  assert.match(en, /No year figure/u, en);
  assert.match(yearsReplyFixed(q, "x", "hi-Latn"), /ethical hacking ke liye/u);
  assert.match(yearsReplyFixed(q, "x", "hi"), /ethical hacking के लिए/u);
  assert.equal(yearsReplyFixed(`${FEW} (among actuary, beekeeper)`, "kept", "en"), "kept");
});

test("29 Dec w7 T-03: a least claim that its own figures contradict is refused", () => {
  assert.equal(rankClaimContradicts("Software engineering needs the least study at 4 years, and then actuary at 3 years."), true);
  assert.equal(rankClaimContradicts("Actuary needs the least study at 3 years, then software engineering at 4 years."), false);
  assert.equal(rankClaimContradicts("Doctor takes the longest at 5 years, engineer 4 years."), false);
  assert.equal(rankClaimContradicts("Engineer takes the longest at 4 years, doctor 5 years."), true);
  assert.equal(rankClaimContradicts("Lawyers need the least reading."), false);
});

test("29 Dec w7 T-03: with no carried list, a contradicting model reply is replaced by the table answer for the careers it names", () => {
  const bad = "Software developer needs the least study at 4 years, and then actuary at 3 years.";
  const out = yearsReplyFixed(FEW, bad, "en");
  assert.match(out, /^Counting the years after class 12/u, out);
  assert.doesNotMatch(out, /needs the least study at 4/u);
  assert.equal(yearsReplyFixed(FEW, "Software developer needs the least study at 3 years, then actuary at 5 years.", "en"), "Software developer needs the least study at 3 years, then actuary at 5 years.");
});

import { MockGroundedAnswerer, MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

test("29 Dec w7 T-05: a Hindi greeting gets three starter buttons in Hindi; thanks gets none", async () => {
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: new MockGroundedAnswerer(async () => ({ text: "x", sources: [] })),
  };
  const ask = (text: string, publicPartner: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner } as never);
  for (const [text, site, re] of [["नमस्ते, क्या आप मदद कर सकते हैं?", "pathlynks-preprod", /[\u0900-\u097F]/u], ["hello", "vidysea-dev", /countries/u], ["namaste", "pathlynks-preprod", /ruchi/u]] as const) {
    const out = await ask(text, site);
    const json = JSON.stringify(out.response.ui ?? null);
    assert.equal((json.match(/"ask"/gu) ?? []).length, 3, `${text}: ${json}`);
    assert.match(json, re, text);
  }
  assert.equal((await ask("धन्यवाद", "pathlynks-preprod")).response.ui, undefined);
});
