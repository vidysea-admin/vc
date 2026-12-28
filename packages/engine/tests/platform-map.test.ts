// 28 Dec (unit "map", freeze row 17, T-055): the platform map the chat reads. One structure over the reviewed catalogue, four question types.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { PATHLYNKS_PREPROD, VIDYSEA_PREPROD } from "../src/tools/navigate.js";
import { catalogTool, openablePages, openableTools, toolUrl } from "../src/tools/catalog.js";
import { PORTAL_READERS } from "../src/tools/portal-index.js";
import { PLATFORM_MAP, mapEntries, mapQuestion, mapReply, routeMatches, missingRoutes, nextRouteFiles, shortPurpose } from "../src/tools/platform-map.js";

const VY = "vidysea-dev", PL = "pathlynks-preprod";
const HOSTS = new Set([new URL(VIDYSEA_PREPROD).host, new URL(PATHLYNKS_PREPROD).host]);
const urls = (text: string): string[] => text.match(/https?:\/\/[^\s)]+/gu) ?? [];
const answer = (text: string, partner: string, signedIn: boolean, lang: "en" | "hi" | "hi-Latn" = "en") => {
  const q = mapQuestion(text, partner);
  return q ? mapReply(q, partner, signedIn, lang) : undefined;
};

test("the map covers every page VC may open, with the same links as before", () => {
  const ids = new Set(PLATFORM_MAP.map((e) => e.id));
  for (const platform of ["vidysea", "pathlynks"] as const) for (const t of openableTools(platform)) assert.ok(ids.has(t.id), t.id);
  assert.deepEqual([...new Set(PLATFORM_MAP.map((e) => e.link))].sort(), openablePages());
});

test("every entry has three languages, a known site and a link on an approved host", () => {
  for (const e of PLATFORM_MAP) {
    assert.ok(e.purpose.en && e.purpose["hi-Latn"] && e.purpose.hi, e.id);
    assert.ok(e.site === "vidysea" || e.site === "pathlynks", e.id);
    assert.ok(HOSTS.has(new URL(e.url).host), e.url);
    assert.equal(e.url, toolUrl(catalogTool(e.id) ?? openableTools(e.site === "vidysea" ? "vidysea" : "pathlynks").find((t) => t.id === e.id)!));
  }
});

test("needs-first and leads-to point at real entries, never at itself, never in a loop", () => {
  const byId = new Map(PLATFORM_MAP.map((e) => [e.id, e]));
  for (const e of PLATFORM_MAP) {
    for (const other of [...e.needsFirst, ...e.leadsTo]) { assert.ok(byId.has(other), `${e.id} -> ${other}`); assert.notEqual(other, e.id); }
    for (const n of e.needsFirst) assert.ok(byId.get(n)!.leadsTo.includes(e.id), `${n} should lead to ${e.id}`);
  }
  const seen = (id: string, path: string[]): void => { assert.ok(!path.includes(id), `loop at ${[...path, id].join(">")}`); for (const n of byId.get(id)!.needsFirst) seen(n, [...path, id]); };
  for (const e of PLATFORM_MAP) seen(e.id, []);
});

test("the readers VC has are named on the page that shows the records", () => {
  const applications = PLATFORM_MAP.find((e) => e.id === "applications")!;
  assert.ok(applications.readers.includes("vidysea_applications"));
  assert.ok(PLATFORM_MAP.find((e) => e.id === "page_report")!.readers.includes("pathlynks_report"));
  for (const [tenant, tools] of Object.entries(PORTAL_READERS)) for (const tool of tools) {
    const home = PLATFORM_MAP.find((e) => e.readers.includes(tool));
    if (home) assert.equal(home.site, tenant === VY ? "vidysea" : "pathlynks", tool);
  }
});

test("what can I do here: a guest gets the open pages and a sign-in note for the rest, on both sites", () => {
  for (const [partner, host, signedOnly] of [[VY, "dev-new.vidysea.com", "Journey Map"], [PL, "preprodpathlynks.vidysea.com", "My Matches"]] as const) {
    const r = answer("What can I do here?", partner, false)!;
    assert.ok(r, partner);
    assert.ok(urls(r.message).length > 0, r.message);
    for (const u of urls(r.message)) assert.equal(new URL(u).host, host, u);
    assert.match(r.message, /sign[ -]?in/i);
    // a page that needs sign-in is never offered to a guest as a plain link
    for (const line of r.message.split("\n")) if (line.includes(signedOnly) && urls(line).length > 0) assert.match(line, /sign[ -]?in/i, line);
  }
  const signed = answer("what tools are there on this site", VY, true)!;
  assert.ok(urls(signed.message).length >= 3);
  assert.ok(signed.sources.length >= 3);
  // short enough for a phone: at most 4 links (the chat window draws the addresses as buttons, so only the words count) and a closing line
  for (const partner of [VY, PL]) for (const signedIn of [false, true]) for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const r = answer("What can I do here?", partner, signedIn, lang)!;
    assert.ok(urls(r.message).length <= 4, `${partner} ${signedIn} ${lang}`);
    const words = r.message.replace(/https?:\/\/\S+/g, "").length;
    assert.ok(words <= 620, `${partner} ${signedIn} ${lang}: ${words}`);
    assert.match(r.message.split("\n").at(-1)!, /Ask me|poochiye|पूछिए/u);
  }
});

test("where do I find X: the page, its link, and the sign-in note for a guest", () => {
  const guest = answer("Where can I find the Offer Comparison page?", VY, false)!;
  assert.match(guest.message, /dev-new\.vidysea\.com\/student\/tools\/offer_comparison/);
  assert.match(guest.message, /sign[ -]?in/i);
  const signed = answer("Where is the GPA Calculator?", VY, true)!;
  assert.match(signed.message, /\/student\/tools\/gpa_calculator/);
  assert.doesNotMatch(signed.message, /after sign-in/i);
  const hl = answer("Document Checklist page kahan hai?", VY, true, "hi-Latn")!;
  assert.match(hl.message, /document_checklist/);
  const hi = answer("Know Yourself पेज कहाँ है?", PL, true, "hi")!;
  assert.match(hi.message, /career-quest\/know-yourself/);
  // a page of the other site says so
  const other = answer("Where is the Offer Comparison page?", PL, true)!;
  assert.match(other.message, /PathLynks has no/i);
  assert.match(other.message, /dev-new\.vidysea\.com/);
});

test("what should I do before X: the steps that come first, with links", () => {
  const r = answer("What should I do before Subject Selection?", PL, true)!;
  assert.match(r.message, /My Matches/);
  assert.match(r.message, /preprodpathlynks\.vidysea\.com\/my-matches|preprodpathlynks\.vidysea\.com\//);
  const g = answer("What should I do before the Offers page?", VY, false)!;
  assert.match(g.message, /Application Status/);
  assert.match(g.message, /sign[ -]?in/i);
  const none = answer("What should I do before the GPA Calculator page?", VY, true)!;
  assert.match(none.message, /do not know of a step/i);
  assert.doesNotMatch(none.message, /no step you must/i);
  assert.match(none.message, /gpa_calculator/);
  const hl = answer("Offers page se pehle kya karna chahiye?", VY, true, "hi-Latn")!;
  assert.match(hl.message, /Application Status/);
  assert.ok(answer("What should I do before applying to Germany?", VY, true) === undefined);
});

test("difference between two pages: both are described, the same way for guest and signed in", () => {
  for (const signedIn of [false, true]) {
    const r = answer("What is the difference between College Compare and Course Compare?", VY, signedIn)!;
    assert.match(r.message, /College Compare/);
    assert.match(r.message, /Course Compare/);
    assert.equal(urls(r.message).length, 2);
    assert.equal(r.sources.length, 2);
    if (!signedIn) assert.match(r.message, /sign[ -]?in/i);
  }
  const pl = answer("Difference between My Matches and Career Library page", PL, true)!;
  assert.match(pl.message, /My Matches/);
  assert.match(pl.message, /Career Library/);
  const hi = answer("College Compare और Course Compare में क्या अंतर है?", VY, true, "hi")!;
  assert.match(hi.message, /Course Compare|कोर्स की तुलना/);
});

test("ordinary questions are not taken for platform questions", () => {
  for (const [t, p] of [
    ["What is the difference between MBA and MS?", VY], ["Where can I find scholarships in Germany?", VY], ["What can I do after 12th?", PL],
    ["What should I do before applying to Germany?", VY], ["Difference between Germany and Canada", VY], ["Where is Berlin?", VY], ["what can I do with a biology degree", PL],
  ] as const) assert.equal(mapQuestion(t, p), undefined, t);
  assert.equal(mapQuestion("What can I do here?", "some-other-partner"), undefined);
});

test("no reply links anywhere but the two approved hosts", () => {
  const asks = ["What can I do here?", "Where is the Profile Strength page?", "What should I do before Test Requirements page?", "difference between Applications page and Offers page", "Know Yourself page kahan hai"];
  for (const partner of [VY, PL]) for (const signedIn of [false, true]) for (const lang of ["en", "hi-Latn", "hi"] as const) for (const a of asks) {
    const r = answer(a, partner, signedIn, lang);
    if (r) { for (const u of urls(r.message)) assert.ok(HOSTS.has(new URL(u).host), u); for (const s of r.sources) assert.ok(HOSTS.has(new URL(s.url!).host), s.url); }
  }
});

// ---- route trees ----
test("routeMatches reads a Next.js app folder", () => {
  const files = ["(public)/packages/page.tsx", "(student)/student/tools/[tool]/page.tsx", "(student)/student/journey-details/page.tsx", "(x)/docs/[...slug]/page.tsx", "(y)/page.tsx"];
  const routes = nextRouteFiles(files);
  assert.deepEqual(routes, ["/packages", "/student/tools/[tool]", "/student/journey-details", "/docs/[...slug]", "/"]);
  assert.ok(routeMatches("/student/tools/gpa_calculator", routes));
  assert.ok(routeMatches("/docs/a/b", routes));
  assert.ok(routeMatches("/", routes));
  assert.ok(!routeMatches("/student/old-page", routes));
  assert.deepEqual(missingRoutes(["/packages", "/gone"], routes), ["/gone"]);
});

function pageFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => { for (const n of readdirSync(d)) { const p = join(d, n); if (n === "node_modules") continue; if (statSync(p).isDirectory()) walk(p); else if (/^page\.(?:tsx|jsx|ts|js)$/u.test(n)) out.push(p.slice(dir.length + 1).split(sep).join("/")); } };
  walk(dir);
  return out;
}
const KNOWN_GONE: Readonly<Record<"vidysea" | "pathlynks", string[]>> = { vidysea: ["/student/test-score"], pathlynks: [] };
// Skipped when the site folders are not on this machine. A page that is gone from the site's route tree is reported by name.
for (const [site, dir] of [["vidysea", "D:/vc/.worktrees/vc-vidysea-frontend/src/app"], ["pathlynks", "D:/vc/.worktrees/quest-pathlynks-frontend/src/app"]] as const) {
  test(`every ${site} page in the map still exists in its route tree`, { skip: !existsSync(dir) }, () => {
    const routes = nextRouteFiles(pageFiles(dir));
    const mine = mapEntries(site).map((e) => new URL(e.url).pathname);
    // Baseline: pages already known to be missing from the route tree on this machine (reported, not hidden). Any NEW missing page fails, and so does a
    // baseline page that is back, so the list is kept honest. "/student/test-score": no such page in the Vidysea frontend checkout (28 Dec); the
    // catalogue's Test Scores link needs a look by the catalogue owner.
    assert.deepEqual(missingRoutes(mine, routes), KNOWN_GONE[site]);
  });
}

test("28 Dec: the one-line purpose of every page is whole or ends at a full clause, never inside a phrase", () => {
  assert.equal(shortPurpose("Search universities and programmes by country, subject and budget, then open a result for fees and details."), "Search universities and programmes by country, subject and budget");
  assert.equal(shortPurpose("देश, विषय और बजट के हिसाब से यूनिवर्सिटी और प्रोग्राम खोजें, फिर फीस और जानकारी के लिए कोई नतीजा खोलें।"), "देश, विषय और बजट के हिसाब से यूनिवर्सिटी और प्रोग्राम खोजें");
  const HANGING = /(?:^|\s)(?:a|an|the|your|and|or|of|to|by|from|with|on|in|at|how|what|each|aur|ya|ke|ki|ka|ko|se|mein|और|या|के|की|का|को|से|में)$/iu;
  for (const e of PLATFORM_MAP) for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const s = shortPurpose(e.purpose[lang]);
    assert.ok(e.purpose[lang].startsWith(s) && s.length >= 15 && s.length <= 100, `${lang}: ${s}`);
    assert.doesNotMatch(s, HANGING, `${lang}: ${s}`);
  }
});
