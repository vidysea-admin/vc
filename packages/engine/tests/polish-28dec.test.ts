// 28 Dec (polish unit): guest answers that two graders held just under 9. Offline, no model call.
import test from "node:test";
import assert from "node:assert/strict";

test("28 Dec (item 9): a short becoming-ask with no choosing word is asked first", async () => {
  const { asksUnnamedInterest } = await import("../src/student/classify.js");
  for (const q of ["mai kya banu", "main kya banu?", "Mai kya banun", "मैं क्या बनूँ?", "What should I become?", "what do I become"]) assert.equal(asksUnnamedInterest(q), true, q);
  // An interest told, another person, or a place keeps the old path.
  for (const q of ["mai kya banu, mujhe drawing pasand hai", "my brother kya banu", "What can I become in Germany?", "Who is the main career counsellor?"]) assert.equal(asksUnnamedInterest(q), false, q);
});

test("28 Dec (item 7): a work rule the reply already states is not printed twice, only its source", async () => {
  const { workRuleFor, figureLine } = await import("../src/tools/catalog.js");
  const rule = workRuleFor("Ireland mein kaam kar sakte hain padhai ke saath?")!;
  assert.ok(rule);
  const said: Record<"en" | "hi-Latn", string> = {
    en: "Students with Stamp 2 can work 20 hours a week in term and 40 hours a week in June to September and from 15 December to 15 January.",
    "hi-Latn": "Stamp 2 wale term mein hafte mein 20 hours aur chhuttiyon (15 December se 15 January) mein 40 hours kaam kar sakte hain.",
  };
  for (const lang of ["en", "hi-Latn"] as const) {
    const line = figureLine(rule, lang, said[lang]);
    assert.doesNotMatch(line, /\b20\b|\b40\b/u, `${lang}: the hours are said once`);
    assert.ok(line.endsWith(rule.source.url), "the official page stays");
    assert.match(line, /9 Dec 2026/u, "the check date stays");
  }
  // A reply that does not state the hours still gets the whole official rule.
  assert.equal(figureLine(rule, "en", "You can work part time in Ireland."), rule.lines.en);
  // A reply with a different number for the same rule keeps the whole line, so the official figure is seen next to it.
  assert.equal(figureLine(rule, "en", "You can work 30 hours a week."), rule.lines.en);
});
