// 6 Dec (PL-41 retest on e2613cb1): "नमस्ते, आप क्या कर सकते हैं?" got one Hindi lead line and then the English self-description.
// The "what can you do" answer must come whole in the asker's language (Hindi in Devanagari, Hinglish in Latin), with the same page links.
import { test } from "node:test";
import assert from "node:assert/strict";
import { siteHelpInScript, withoutSignInSentences } from "../src/student/graph.js";
import { pathlynksPublicGuidance, vidyseaPublicGuidance } from "../src/tools/navigate.js";

const DEVANAGARI = /[ऀ-ॿ]/u;
const OTHER_INDIC_OR_ARABIC = /[਀-෿؀-ۿ]/u;

test("PathLynks: the self-description comes whole in Hindi for a Hindi ask, with the same page paths", () => {
  const g = pathlynksPublicGuidance("नमस्ते, आप क्या कर सकते हैं?");
  assert.ok(g, "the Hindi self ask is recognised");
  const out = siteHelpInScript(g.message, g.sources, "hi");
  assert.doesNotMatch(out, /I'm the Virtual Counsellor|I can help/u, "no English body");
  assert.match(out, /^[ऀ-ॿ]/u);
  assert.match(out, /\(\/career-library\)/u);
  assert.match(out, /\(\/discover\)/u);
  assert.doesNotMatch(out, OTHER_INDIC_OR_ARABIC);
  const latin = out.replace(/\([^)]*\)/gu, "").replace(/\b(?:PathLynks|Virtual Counsellor|AI|Career Library|Career Discovery quiz)\b/gu, "");
  assert.doesNotMatch(latin, /[A-Za-z]{3,}/u, "only names and links stay in Latin letters");
});

test("PathLynks: Hinglish ask gets the self-description in Roman Hinglish, no Devanagari", () => {
  const g = pathlynksPublicGuidance("aap kya kar sakte ho?");
  assert.ok(g);
  const out = siteHelpInScript(g.message, g.sources, "hi-Latn");
  assert.doesNotMatch(out, DEVANAGARI);
  assert.doesNotMatch(out, /I'm the Virtual Counsellor|I can help/u);
  assert.match(out, /\bmain\b|\bmadad\b/iu);
  assert.match(out, /\(\/career-library\)/u);
  assert.match(out, /\(\/discover\)/u);
});

test("Vidysea: the self-description in Hindi keeps both full tool links", () => {
  const g = vidyseaPublicGuidance("आप क्या कर सकते हैं?");
  assert.ok(g);
  const urls = g.message.match(/https:\/\/[^\s)]+/gu) ?? [];
  assert.equal(urls.length, 2);
  const out = siteHelpInScript(g.message, g.sources, "hi");
  assert.doesNotMatch(out, /I'm the Virtual Counsellor/u);
  for (const u of urls) assert.ok(out.includes(`(${u})`), `keeps ${u}`);
  assert.doesNotMatch(out, OTHER_INDIC_OR_ARABIC);
  const hl = siteHelpInScript(g.message, g.sources, "hi-Latn");
  assert.doesNotMatch(hl, DEVANAGARI);
  for (const u of urls) assert.ok(hl.includes(`(${u})`));
});

test("the sign-in sentence of a translated self-description is still removed for a no-invite reply", () => {
  for (const [g, lang] of [[pathlynksPublicGuidance("आप क्या कर सकते हैं?"), "hi"], [vidyseaPublicGuidance("aap kya kar sakte ho?"), "hi-Latn"]] as const) {
    assert.ok(g);
    const out = siteHelpInScript(g.message, g.sources, lang);
    assert.match(out, /साइन इन|sign in/iu, "the translated text still offers sign-in");
    const stripped = withoutSignInSentences(out);
    assert.doesNotMatch(stripped, /साइन इन|sign in/iu);
    assert.ok(stripped.length > 40, "the rest of the answer stays");
  }
});

test("English and other site-help answers are unchanged", () => {
  const g = pathlynksPublicGuidance("what can you do?");
  assert.ok(g);
  assert.equal(siteHelpInScript(g.message, g.sources, "en"), g.message);
  assert.equal(siteHelpInScript("Open the Career Library.", g.sources, "hi-Latn"), "Neeche diye link se aap seedhe us page par ja sakte hain. Open the Career Library.");
});

test("review B nit: a self-description whose links point off the Vidysea site is not translated", async () => {
  const { vcSelfInLang } = await import("../src/tools/navigate.js");
  const g = vidyseaPublicGuidance("aap kya kar sakte ho?");
  assert.ok(g);
  assert.ok(vcSelfInLang(g.message, "hi"));
  const off = g.message.replace(/\(https:\/\/[^\s)]+\)/u, "(https://evil.example/x)");
  assert.equal(vcSelfInLang(off, "hi"), undefined);
  assert.equal(vcSelfInLang(off, "hi-Latn"), undefined);
});
