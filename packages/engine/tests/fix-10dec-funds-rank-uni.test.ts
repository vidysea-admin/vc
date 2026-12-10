// 10 Dec follow-up row (goal-0a): "best uni in germany", "best unis in germany" and "good universities in germany" still carried the
// blocked-account figure hint, because the ranking-ask pattern knew only "universit..." and "best / top / cheap". A ranking or choice ask names
// no funds topic; a cost, living, visa or funds word still keeps the figure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { figureFor, fundsHint } from "../src/tools/catalog.js";

test("a ranking or choice ask with uni / unis / good / great carries no funds figure", () => {
  for (const q of [
    "best uni in germany",
    "best unis in germany",
    "Best Uni in Germany for CS?",
    "good universities in germany",
    "good unis in germany for masters",
    "great universities in Germany",
    "germany ki acchi universities batao",
    "germany me achhi university kaun si hai",
    "जर्मनी में अच्छी यूनिवर्सिटी बताओ",
    "good colleges in germany for btech",
    "which uni in germany is good for mechanical",
    "achi university germany",
    "germany me badiya university",
    "badiya colleges germany",
    "unis kaunsi achi hai germany",
    "जर्मनी में बढ़िया यूनिवर्सिटी",
    "top uni germany",
  ]) assert.equal(fundsHint("germany", q), "", q);
});

test("negative: a money, cost, living or funds word keeps the figure beside a ranking ask, and a plain study ask keeps it", () => {
  // A money ask gets the figure through figureFor (figureHint), a cost word without an amount ask through fundsHint; either path counts.
  const figure = (q: string): boolean => figureFor(q)?.id === "de_blocked_account" || /Official figure/.test(fundsHint("germany", q));
  for (const q of [
    "best uni in germany and how much money do I need",
    "good universities in germany and living cost",
    "good unis in germany, blocked account kitna hai",
    "good universities in germany for btech, budget 20 lakh",
    "i want btech from germany",
    "study in germany for indian students",
    "student account for great universities in germany",
    "i want to go to a good uni in germany what is the requirement for the embassy",
    "is a good uni in germany worth the 11904 euros",
  ]) assert.ok(figure(q), q);
});

test("negative: words that only contain the cue are not a ranking ask", () => {
  // "unit", "union", "unique", "goodbye", "achieve" are not "uni" / "good" / "achi"; each sits near a place noun so a loose pattern would fire.
  for (const q of ["unique course at a college in germany", "union rules for colleges in germany", "goodbye india, hello college life in germany", "achieve a seat at a university in germany"]) {
    assert.match(fundsHint("germany", q), /Official figure/, q);
  }
});
