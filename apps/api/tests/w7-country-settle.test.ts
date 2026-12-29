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
  assert.deepEqual(keepSettledCountry([f("target_country", "Canada")], "yes please", "Canada is a good choice."), [f("target_country", "Canada")]);
  assert.deepEqual(keepSettledCountry([f("interest", "Germany history")], "Germany or Ireland?", both), [f("interest", "Germany history")]);
});
