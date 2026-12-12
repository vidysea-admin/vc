// r35 (12 Dec 2026, PathLynks pre-prod guest, site help 7.7): the testers' exact asks.
// "Where can I see all careers?" got a generic answer that pointed to outside portals; "How is PathLynks different from a counsellor?" got the
// home-page template; "PathLynks pe kya kya milta hai?" got one Hinglish line and then the English template.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pathlynksPublicGuidance, pathlynksSiteHelp, vcSelfInLang } from "../src/tools/navigate.js";
import { siteHelpInScript } from "../src/student/graph.js";

test("r35 site: 'Where can I see all careers?' is the Career Library answer, on every page", () => {
  for (const q of ["Where can I see all careers?", "where can i find all the careers", "Where do I browse all careers on PathLynks?"]) {
    for (const page of [undefined, "home", "library"] as const) {
      const r = pathlynksPublicGuidance(q, page);
      assert.ok(r, `${q} @ ${page}`);
      assert.match(r!.message, /Career Library \(\/career-library\)/u);
      assert.ok(r!.sources.some((s) => s.url?.endsWith("/career-library")));
    }
  }
});

test("r35 site: 'How is PathLynks different from a counsellor?' gets its own fixed answer, not the home template", () => {
  for (const q of ["How is PathLynks different from a counsellor?", "how is pathlynks different from a counselor", "What is the difference between PathLynks and a counsellor?", "PathLynks aur counsellor mein kya fark hai?", "How is PathLynks different from a college counsellor?", "how is this different from a counsellor", "What is the difference between a counsellor and PathLynks?", "Is PathLynks better than a counsellor?", "पाथलिंक्स और काउंसलर में क्या फर्क है?"]) {
    const r = pathlynksPublicGuidance(q, "home");
    assert.ok(r, q);
    assert.doesNotMatch(r!.message, /You're on the PathLynks home page/u, q);
    assert.match(r!.message, /one to one/u, q);
    assert.match(r!.message, /View packages/u, q);
    assert.match(r!.message, /you make the decision/iu, q);
    // The loose site-help path (judge said site_help) gives the same answer.
    assert.equal(pathlynksSiteHelp(q, "home").message, r!.message, q);
  }
});

test("r35 site: 'PathLynks pe kya kya milta hai?' and 'without an account' get the overview", () => {
  for (const q of ["PathLynks pe kya kya milta hai?", "pathlynks par kya kya hai?", "yahan kya kya milta hai?", "What can I do here without an account?", "what can i do on pathlynks without signing in", "पाथलिंक्स पर क्या क्या मिलता है?", "यहाँ क्या क्या मिलता है?", "पाथलिंक्स पे क्या क्या कर सकते हैं?", "पाथलिंक्स में क्या क्या मिलता है?", "पाथलिंक्स पर क्या-क्या मिलता है?", "PathLynks pe kya-kya milta hai?"]) {
    const r = pathlynksPublicGuidance(q, "home");
    assert.ok(r, q);
    assert.match(r!.message, /Career Library/u, q);
    assert.match(r!.message, /Career Discovery/u, q);
  }
});

test("r35 site: a Hinglish or Hindi ask gets the whole answer in its own language, with no English body after the lead line", () => {
  for (const q of ["PathLynks pe kya kya milta hai?", "How is PathLynks different from a counsellor?", "Where can I see all careers?"]) {
    const r = pathlynksPublicGuidance(q, "home")!;
    for (const lang of ["hi-Latn", "hi"] as const) {
      const out = siteHelpInScript(r.message, r.sources, lang);
      assert.ok(vcSelfInLang(r.message, lang), `${q} ${lang} has a whole translation`);
      assert.doesNotMatch(out, /\b(?:is|are|the|you|your)\b/u, `${q} ${lang}: ${out}`);
      // The page links stay as paths the reply turns into buttons.
      assert.match(out, /\/career-library/u);
    }
  }
  // The home template (judge site_help, nothing matched) is translated as a whole too.
  const home = pathlynksSiteHelp("tell me something", "home");
  assert.ok(vcSelfInLang(home.message, "hi-Latn"));
});

test("r35 site: study and career questions are not taken as site help", () => {
  for (const q of ["Where can I study animation?", "How is a counsellor different from a psychologist?", "Which careers pay the most?", "Germany mein kya kya milta hai?", "जर्मनी में क्या क्या मिलता है?"]) {
    assert.equal(pathlynksPublicGuidance(q, "home"), undefined, q);
  }
});
