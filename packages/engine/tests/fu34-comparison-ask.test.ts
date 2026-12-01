// Scorecard 1 Dec (FU-3, FU-4): a guest follow-up that asks which option is shortest, easiest or cheapest got a general overview, because its
// web query is a bag of topic words ("commerce arts law design easiest"). A query that carries an ask term and two or more subjects is now framed
// as a comparison, from fixed template words and the query's own allow-listed tokens only. The answer prompt asks for the comparison first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pathlynksComparisonQuestion } from "../src/student/classify.js";
import { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT } from "../src/student/lang.js";
import { guestWebQuestion } from "../src/student/graph.js";
import { pathlynksTopicQuery } from "../src/student/classify.js";

test("FU-3/FU-4: an ask term with two or more subjects becomes a comparison question", () => {
  assert.equal(pathlynksComparisonQuestion("course engineering management bba mba law ba llb design shortest duration"),
    "Compare engineering, management, bba, mba, law, ba degree, llb, design: which takes the shortest time to complete? Start with the one that comes out on top.");
  assert.equal(pathlynksComparisonQuestion("commerce arts ca finance business law design psychology easiest"),
    "Compare commerce, arts, ca chartered accountancy, finance, business, law, design, psychology: which is the easiest? Start with the one that comes out on top.");
  assert.equal(pathlynksComparisonQuestion("engineering management bba law design salary better"),
    "Compare engineering, management, bba, law, design: which pays the most? Start with the one that comes out on top.");
  assert.equal(pathlynksComparisonQuestion("course commerce arts law cheapest"), "Compare commerce, arts, law: which is the cheapest to study? Start with the one that comes out on top.");
  assert.equal(pathlynksComparisonQuestion("design law easiest other than engineering"),
    "Compare design, law (other than engineering): which is the easiest? Start with the one that comes out on top.");
  assert.equal(pathlynksComparisonQuestion("law design psychology difficulty demand"),
    "Compare law, design, psychology: which is the hardest and which is in the highest demand? Start with the one that comes out on top.");
});

test("Review A3/B3: the spelled-out query read again by the comparison gives each option once, spelled once", () => {
  assert.equal(pathlynksComparisonQuestion(pathlynksTopicQuery("CA vs CAT, which is easier?")),
    "Compare ca chartered accountancy, cat exam: which is the easiest? Start with the one that comes out on top.");
  for (const q of ["SAT vs CAT which is easier", "CA exam vs CAT exam, which is easier?", "CAT vs SAT vs GRE which is easiest", "CA and MS degree, which is easier?",
    "MS or MBA other than CAT, which is easier?"]) {
    const out = pathlynksComparisonQuestion(pathlynksTopicQuery(q));
    assert.doesNotMatch(out, /, (?:exam|degree|chartered)\b|other than cat\)/, `${q} -> ${out}`);
  }
  // vidyax r13 PL-28: the stage words are never an option.
  assert.equal(pathlynksComparisonQuestion(pathlynksTopicQuery("Which is easiest after 12th: BBA, BCom or BA?")),
    "Compare bba, bcom, ba degree: which is the easiest? Start with the one that comes out on top.");
  // Review A4: the student's own "accountancy" stays its own option.
  assert.match(pathlynksComparisonQuestion(pathlynksTopicQuery("CA vs accountancy, which is easier?")), /^Compare ca chartered accountancy, accountancy:/);
});

test("FU-3/FU-4: no ask term, one subject or the default query stays unchanged", () => {
  for (const q of ["commerce arts law design", "law salary", "career options", "engineering easiest", "course easiest", "other than engineering", "easiest other than engineering"]) {
    assert.equal(pathlynksComparisonQuestion(q), q, q);
  }
});

test("FU-3/FU-4: the framed question holds only template words and the query's own tokens", () => {
  const template = new Set("compare which takes the shortest time to complete is easiest get into pays most cheapest study hardest in highest demand best option better how long each and other than start with one that comes out on top degree chartered accountancy exam".split(" "));
  // vidyax r12 PL-26: "ms" is written "ms degree" (fixed word), so the search never reads it as "Ms".
  for (const q of ["design law psychology shortest duration best", "commerce arts germany cheapest", "mba ms canada salary highest better"]) {
    const own = new Set(q.split(" "));
    for (const w of pathlynksComparisonQuestion(q).toLowerCase().match(/[a-z]+/g) ?? []) assert.ok(template.has(w) || own.has(w), `${w} in ${q}`);
  }
});

test("FU-3/FU-4: the grounded prompt asks for the comparison first", () => {
  assert.match(GROUNDED_GUIDANCE_PROMPT, /which option is shortest, easiest, cheapest, best or pays the most.*start with the direct answer/s);
  assert.match(GROUNDED_GUIDANCE_PROMPT, /not a choice for the student: leave the decision to them/, "AI assists, the student decides");
  assert.doesNotMatch(GROUNDED_GUIDANCE_PROMPT, /fits best/);
  assert.match(GENERAL_GUIDANCE_PROMPT, /not a choice for the student: leave the decision to them/);
});

test("FU-3/FU-4 review: a Title-case ask word may be a name, so no comparison is framed from it", () => {
  assert.equal(pathlynksComparisonQuestion("commerce arts"), "commerce arts");
});

test("FU-3/FU-4 review r5: the PathLynks guest web question is framed; exclusions, pairs and raw text", () => {
  const SPEAKERS = { speakers: [] } as never;
  assert.equal(guestWebQuestion("Which is easiest, law or design?", SPEAKERS), "Compare law, design: which is the easiest? Start with the one that comes out on top.");
  assert.equal(guestWebQuestion("BBA or LLB, which is easiest?", SPEAKERS), "Compare bba, llb: which is the easiest? Start with the one that comes out on top.");
  assert.doesNotMatch(pathlynksComparisonQuestion(pathlynksTopicQuery("law or design, other than salary")), /pays/);
  assert.equal(pathlynksComparisonQuestion("Rahul law Sharma design easiest"), "Compare law, design: which is the easiest? Start with the one that comes out on top.");
});

test("FU-3/FU-4 review r6: the excluded tail is allow-listed too", () => {
  assert.equal(pathlynksComparisonQuestion("law design easiest other than engineering Rahul 98765"), "Compare law, design (other than engineering): which is the easiest? Start with the one that comes out on top.");
});
