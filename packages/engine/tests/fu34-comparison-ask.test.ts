// Scorecard 1 Dec (FU-3, FU-4): a guest follow-up that asks which option is shortest, easiest or cheapest got a general overview, because its
// web query is a bag of topic words ("commerce arts law design easiest"). A query that carries an ask term and two or more subjects is now framed
// as a comparison, from fixed template words and the query's own allow-listed tokens only. The answer prompt asks for the comparison first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pathlynksComparisonQuestion } from "../src/student/classify.js";
import { GROUNDED_GUIDANCE_PROMPT } from "../src/student/lang.js";

test("FU-3/FU-4: an ask term with two or more subjects becomes a comparison question", () => {
  assert.equal(pathlynksComparisonQuestion("course engineering management bba mba law ba llb design shortest duration"),
    "Compare engineering, management, bba, mba, law, ba llb, design: which takes the shortest time to complete?");
  assert.equal(pathlynksComparisonQuestion("commerce arts ca finance business law design psychology easiest"),
    "Compare commerce, arts, ca, finance, business, law, design, psychology: which is the easiest to get into?");
  assert.equal(pathlynksComparisonQuestion("engineering management bba law design salary better"),
    "Compare engineering, management, bba, law, design: which pays the most?");
  assert.equal(pathlynksComparisonQuestion("course commerce arts law cheapest"), "Compare commerce, arts, law: which is the cheapest to study?");
  assert.equal(pathlynksComparisonQuestion("design law easiest other than engineering"),
    "Compare design, law (other than engineering): which is the easiest to get into?");
  assert.equal(pathlynksComparisonQuestion("law design psychology difficulty demand"),
    "Compare law, design, psychology: which is the hardest to get into and which is in the highest demand?");
});

test("FU-3/FU-4: no ask term, one subject or the default query stays unchanged", () => {
  for (const q of ["commerce arts law design", "law salary", "career options", "engineering easiest", "course easiest", "other than engineering", "easiest other than engineering"]) {
    assert.equal(pathlynksComparisonQuestion(q), q, q);
  }
});

test("FU-3/FU-4: the framed question holds only template words and the query's own tokens", () => {
  const template = new Set("compare which takes the shortest time to complete is easiest get into pays most cheapest study hardest in highest demand best option better how long each and other than".split(" "));
  for (const q of ["design law psychology shortest duration best", "commerce arts germany cheapest", "mba ms canada salary highest better"]) {
    const own = new Set(q.split(" "));
    for (const w of pathlynksComparisonQuestion(q).toLowerCase().match(/[a-z]+/g) ?? []) assert.ok(template.has(w) || own.has(w), `${w} in ${q}`);
  }
});

test("FU-3/FU-4: the grounded prompt asks for the comparison first", () => {
  assert.match(GROUNDED_GUIDANCE_PROMPT, /which option is shortest, easiest, cheapest, best or pays the most.*start with the direct answer/s);
});
