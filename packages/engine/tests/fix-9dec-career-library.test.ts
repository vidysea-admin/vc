// Career library on Vidysea (goal-00 answer, 9 Dec, bucket B). Vidysea has no career library page of its own: /career-library and
// /student/career-library show a 404 page (checked in vidysea-user-frontend dev, read-only). The Career Library lives on PathLynks, which is
// Vidysea's own career discovery site, so the reply says that and never "Vidysea has no Career Library".
// - Guest: the public PathLynks link, worded as "Vidysea's career discovery site PathLynks".
// - Signed-in: /student/dashboard?explore=career on Vidysea; the site's own navbar (SwitchToCareerGuidance.tsx:26-42) switches the student to
//   PathLynks, signed in. A link only: VC never moves the page to the other site by itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogTool, renderToolLocation, toolLocation } from "../src/tools/catalog.js";
import { PATHLYNKS_PREPROD, VIDYSEA_PREPROD, vidyseaPublicGuidance, vidyseaSiteHelp } from "../src/tools/navigate.js";

const LANGS = ["en", "hi-Latn", "hi"] as const;
const NONE_RE = /has no Career Library|Career Library nahi hai|Career Library नहीं है|has no Career Discovery|nahi hai/u;
const SWITCH = VIDYSEA_PREPROD + "/student/dashboard?explore=career";

test("guest on Vidysea: 'career library kholo' names PathLynks as Vidysea's career discovery site, never 'Vidysea has none'", () => {
  const t = toolLocation("career library kholo", "vidysea-dev");
  assert.equal(t?.id, "vidysea_career_library");
  for (const lang of LANGS) {
    const r = renderToolLocation(t!, lang, false, "vidysea");
    assert.doesNotMatch(r.message, NONE_RE, `${lang}: ${r.message}`);
    assert.match(r.message, /PathLynks/u, r.message);
    assert.match(r.message, /career discovery|करियर डिस्कवरी/u, `${lang}: ${r.message}`);
    assert.ok(r.message.includes(PATHLYNKS_PREPROD + "/career-library"), r.message);
    assert.ok(!r.message.includes(SWITCH), r.message);
  }
});

test("guest on Vidysea: the discovery quiz gets the same positive line", () => {
  const t = catalogTool("vidysea_discover")!;
  for (const lang of LANGS) {
    const r = renderToolLocation(t, lang, false, "vidysea");
    assert.doesNotMatch(r.message, NONE_RE, `${lang}: ${r.message}`);
    assert.match(r.message, /career discovery|करियर डिस्कवरी/u, `${lang}: ${r.message}`);
    assert.ok(r.message.includes(PATHLYNKS_PREPROD + "/discover"), r.message);
  }
});

test("signed-in on Vidysea: the Career Guidance switch link, never the bare PathLynks page", () => {
  const t = toolLocation("open the career library", "vidysea-dev")!;
  for (const lang of LANGS) {
    const r = renderToolLocation(t, lang, true, "vidysea");
    assert.ok(r.message.includes(SWITCH), `${lang}: ${r.message}`);
    assert.doesNotMatch(r.message, NONE_RE, `${lang}: ${r.message}`);
    assert.match(r.message, /PathLynks/u, r.message);
    assert.ok(!r.message.includes(PATHLYNKS_PREPROD), r.message);
    assert.deepEqual(r.sources.map((s) => s.url), [SWITCH]);
  }
});

test("the other cross-site tools keep their own lines (college compare from PathLynks)", () => {
  const t = catalogTool("college_compare")!;
  const r = renderToolLocation(t, "en", false, "pathlynks");
  assert.match(r.message, /PathLynks has no tool to compare universities/u, r.message);
});

test("guest fixed answers on Vidysea name PathLynks as its career discovery site, not just a bare address", () => {
  for (const q of ["Where is the career library?", "open the career library", "how do I use the career discovery quiz?"]) {
    const r = vidyseaPublicGuidance(q) ?? vidyseaSiteHelp(q);
    assert.ok(r, q);
    assert.match(r!.message, /Vidysea's career discovery site PathLynks/u, `${q}: ${r!.message}`);
    assert.ok(!/^Career (?:Library|Discovery Quiz) \(https?:/u.test(r!.message), r!.message);
  }
});

test("PathLynks home site is unchanged: its own Career Library line has no cross-site wording", () => {
  const t = toolLocation("open the career library", "pathlynks-preprod")!;
  const r = renderToolLocation(t, "en", false, "pathlynks");
  assert.doesNotMatch(r.message, /Vidysea's career discovery site|explore=career/u, r.message);
});
test("review: the guest career promo line names PathLynks as Vidysea's career discovery site, never 'Vidysea's Career Library'", async () => {
  const { guestToolPromo } = await import("../src/tools/navigate.js");
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const p = guestToolPromo("vidysea-dev", "which careers can I explore", lang);
    assert.ok(p, lang);
    assert.match(p.line, /PathLynks/u, p.line);
    assert.doesNotMatch(p.line, /Vidysea (?:ka|का) Career Library|Career Library on Vidysea/u, p.line);
    assert.ok(p.line.includes(PATHLYNKS_PREPROD + "/career-library"), p.line);
  }
  const uni = guestToolPromo("vidysea-dev", "where can I find universities in Germany", "en");
  assert.match(uni!.line, /^You can also use .* on Vidysea to /u, uni!.line);
});
