// 7 Dec 2026 (evening): the guest privacy floor read a stream as a city and a degree's dot as a closing name; a follow-up after a two-option
// question lost the options the student typed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { maskGuestIdentifiers } from "../src/student/classify.js";
import { resolveGuestFollowUp } from "../src/student/graph.js";

const mask = (s: string) => maskGuestIdentifiers(s).masked;

test("a stream after मैं ... से हूँ is not a city; a real place still is", () => {
  for (const s of ["मैं कॉमर्स से हूँ, आगे क्या करूँ?", "मैं साइंस से हूँ", "मैं आर्ट्स से हूं", "मैं बायोलॉजी से हूँ", "मैं पीसीएम से हूँ"]) assert.equal(mask(s), s, s);
  assert.equal(mask("मैं जयपुर से हूँ"), "मैं [CITY] से हूँ");
  assert.equal(mask("मैं दिल्ली में रहता हूँ"), "मैं [CITY] में रहता हूँ");
});

test("a degree's dot is not a closing name; a name after a comma or full stop still is", () => {
  for (const s of ["BBA vs B.Com", "Which is better, B.Sc or B.Tech", "MBA or M.Com", "B.A. or B.Com"]) assert.equal(mask(s), s, s);
  assert.equal(mask("Thanks, Rahul"), "Thanks, [NAME]");
  // Review (7 Dec): a name typed right after a dot is still masked; only a degree tail is kept.
  for (const s of ["Thanks.Rahul", "Hi.Rahul", "ok.Rahul", "I did B.Com.Rahul", "I want B.Tech.Priya", "what is M.Tech.Neha"]) assert.match(mask(s), /\[NAME\]/u, s);
  for (const s of ["I want to do B.Sc.", "Is Ph.D worth it after M.Tech", "I did M.Sc"]) assert.equal(mask(s), s, s);
  assert.equal(mask("M.Com vs MBA, Rahul"), "M.Com vs MBA, [NAME]");
  assert.equal(mask("Help me pick a course. Priya"), "Help me pick a course. [NAME]");
});

test("a follow-up after a two-option question carries both options whole", () => {
  const red = (s: string) => mask(s);
  const run = (q: string, f: string) => resolveGuestFollowUp(f, [{ q: mask(q), a: "Both are good options in India." }], red);
  assert.equal(run("Should I choose UX design or digital marketing?", "Which one pays more?"), "Which one pays more? (comparing UX design and Digital marketing)");
  assert.equal(run("BBA vs B.Com", "Which one has better placements?"), "Which one has better placements? (comparing BBA and B.Com)");
  assert.equal(run("B.Sc or B.Tech for computer science?", "Which one is cheaper?"), "Which one is cheaper? (comparing B.Sc and B.Tech)");
  // Two plain stream words keep the closed-list wording.
  assert.match(run("Should I choose commerce or arts?", "Which of these has more scope?"), /\(among commerce arts\)/u);
  // A name the privacy judge masked never rides along.
  assert.doesNotMatch(resolveGuestFollowUp("Which one is better?", [{ q: "Should I choose [NAME] or digital marketing?", a: "Both are fine." }], red), /comparing|NAME/u);
});
