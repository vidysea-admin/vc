// PL-27 (vidyax guest R3, 1 Dec): "besides engineering what can I study after 12th?" (English) got a Hinglish reply, and the Roman-script
// "engineering aur medical ke alawa kya options hain?" got a Devanagari reply. Owner rule 2: the reply mirrors the question's script.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GROUNDED_GUIDANCE_PROMPT, groundedSystemPrompt, resolveReplyLang } from "../src/student/lang.js";

const ALLOWED = ["en", "hi", "hi-Latn"];

test("PL-27: an English turn's grounded prompt says to answer in English (the guest web question carries no language cue)", () => {
  assert.match(groundedSystemPrompt("en"), /Write the whole reply in English\.$/);
  assert.ok(groundedSystemPrompt("en").startsWith(GROUNDED_GUIDANCE_PROMPT));
  assert.doesNotMatch(groundedSystemPrompt("hi"), /in English\./);
  assert.doesNotMatch(groundedSystemPrompt("hi-Latn"), /in English\./);
});

test("PL-27: Hindi follows the question's script whatever the detector said", () => {
  const roman = "engineering aur medical ke alawa kya options hain?";
  const deva = "इंजीनियरिंग के अलावा क्या विकल्प हैं?";
  assert.equal(resolveReplyLang({ lang: "hi" }, ALLOWED, roman), "hi-Latn");
  assert.equal(resolveReplyLang({ lang: "hi-Latn" }, ALLOWED, deva), "hi");
  assert.equal(resolveReplyLang({ lang: "hi" }, ALLOWED, deva), "hi");
  assert.equal(resolveReplyLang({ lang: "hi-Latn" }, ALLOWED, roman), "hi-Latn");
  // English is never turned into Hindi by the clamp.
  assert.equal(resolveReplyLang({ lang: "en" }, ALLOWED, "besides engineering what can I study after 12th?"), "en");
  assert.equal(resolveReplyLang({ lang: "en" }, ALLOWED, deva), "en");
});

test("PL-27: the clamp never picks a language the site does not allow; no question keeps the old behaviour", () => {
  assert.equal(resolveReplyLang({ lang: "hi" }, ["en", "hi"], "kya options hain?"), "hi");
  assert.equal(resolveReplyLang({ lang: "hi-Latn" }, ["en", "hi-Latn"], "क्या विकल्प हैं?"), "hi-Latn");
  assert.equal(resolveReplyLang({ lang: "hi" }, ALLOWED), "hi");
});
