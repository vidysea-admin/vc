import { test } from "node:test";
import assert from "node:assert/strict";
import { keepSettledCountry } from "../src/chat.js";

const f = (key: string, value: string) => ({ key, value });
const both = "I would lean towards Ireland. Germany's state universities mostly charge no tuition.";

test("w7: weighing two countries proposes no target country", () => {
  for (const text of [
    "Germany or Ireland for computer science? Which is better for me?",
    "Germany ya Ireland, kaun sa behtar hai?",
    "जर्मनी या आयरलैंड, कौन सा बेहतर है?",
  ]) assert.deepEqual(keepSettledCountry([f("target_country", "Germany"), f("budget", "25 lakh")], text, both), [f("budget", "25 lakh")]);
});

test("w7: a reply that names two countries and a text that names none proposes none", () => {
  assert.deepEqual(keepSettledCountry([f("target_country", "Germany")], "So which one do you recommend for me, in one line?", both), []);
  assert.deepEqual(keepSettledCountry([f("destination", "Ireland")], "fine, what is my next step?", both), []);
});

test("w7: the student settling on one country keeps that country only", () => {
  assert.deepEqual(keepSettledCountry([f("target_country", "Ireland")], "ok, Ireland it is", both), [f("target_country", "Ireland")]);
  assert.deepEqual(keepSettledCountry([f("target_country", "Germany")], "ok, Ireland it is", both), []);
});

test("w7: close misses keep the fact", () => {
  assert.deepEqual(keepSettledCountry([f("target_country", "Canada")], "I want to study in Canada", "Canada has many options."), [f("target_country", "Canada")]);
  assert.deepEqual(keepSettledCountry([f("target_country", "Canada")], "mujhe Canada jana hai", undefined), [f("target_country", "Canada")]);
  // 30 Dec: a reply that names a country never settles it; only the student's own words do
  assert.deepEqual(keepSettledCountry([f("target_country", "Canada")], "yes please", "Canada is a good choice."), []);
  assert.deepEqual(keepSettledCountry([f("interest", "Germany history")], "Germany or Ireland?", both), [f("interest", "Germany history")]);
});

// 30 Dec (repair of 912f2c28)
const keep = (value: string, text: string, reply?: string) => keepSettledCountry([f("target_country", value)], text, reply).length === 1;
test("w7 repair 1a: a one-line recommendation never changes the target country, whatever the reply names", () => {
  for (const reply of ["Ireland, because fees are lower.", "Germany, since it has no tuition.", "Ireland. Germany is also fine."])
    for (const text of ["So which one do you recommend for me, in one line, and why?", "ek line mein batao kaunsa better hai", "एक लाइन में बताइए कौन सा बेहतर है"])
      for (const v of ["Ireland", "Germany"]) assert.equal(keep(v, text, reply), false, `${text} | ${reply} | ${v}`);
});
test("w7 repair 1b: clear statements settle, with India as home and a negated country", () => {
  const yes: [string, string][] = [["I am from India and want to study in Germany", "Germany"], ["mujhe India se Germany jana hai", "Germany"], ["मैं भारत से जर्मनी जाना चाहता हूँ", "Germany"],
    ["my target is Germany, not Canada", "Germany"], ["change my target country to Germany instead of Canada", "Germany"], ["forget Germany, I want Canada", "Canada"],
    ["I want to move to Canada instead of Germany", "Canada"], ["main Canada jaunga, Germany nahi", "Canada"], ["मैं जर्मनी नहीं, कनाडा जाना चाहता हूँ", "Canada"],
    ["ok final: Ireland, not Germany", "Ireland"], ["Ireland is my pick over Germany", "Ireland"], ["actually Australia, forget the UK and Germany", "Australia"], ["ok, Ireland it is", "Ireland"]];
  for (const [text, v] of yes) assert.equal(keep(v, text), true, text);
  const no: [string, string][] = [["my target is Germany, not Canada", "Canada"], ["forget Germany, I want Canada", "Germany"], ["main Canada jaunga, Germany nahi", "Germany"], ["ok final: Ireland, not Germany", "Germany"],
    ["Germany or Ireland?", "Germany"], ["Ireland better hai ya Germany?", "Ireland"], ["I like Germany and Ireland", "Ireland"], ["Germany ya Ireland, kaun sa behtar hai", "Germany"], ["जर्मनी या आयरलैंड, कौन सा बेहतर है?", "Germany"]];
  for (const [text, v] of no) assert.equal(keep(v, text), false, text + " " + v);
});
test("w7 repair 11: the waiting read gives up after the limit and never fails the turn", async () => {
  const { waitingFactsWithin } = await import("../src/chat.js");
  const slow = (async () => { await new Promise((r) => setTimeout(r, 400)); return [{ key: "degree_level", value: "Master's" }]; }) as never;
  const t0 = Date.now();
  assert.deepEqual(await waitingFactsWithin({} as never, "stu-1", new Date(), 30, slow), []);
  assert.ok(Date.now() - t0 < 300, "gave up at the limit");
  assert.deepEqual(await waitingFactsWithin({} as never, "stu-1", new Date(), 1000, (async () => { throw new Error("db down"); }) as never), []);
  assert.deepEqual(await waitingFactsWithin({} as never, "stu-1", new Date(), 1000, (async () => [{ key: "degree_level", value: "Master's" }]) as never), [{ key: "degree_level", value: "Master's" }]);
});
