// vidysea-92 retest 3 Dec (T-CARD-1, P1): the University Finder card opened https://dev-new.vidysea.com/search, which the site renders as its
// "Error 404 - Page not found" screen: SearchPageClient.tsx shows NotFound when the address has no ?q= (vidysea-user-frontend, dev). Every
// University Finder link now carries a reviewed constant query; the catalogue still matches the route by its bare path.
import { test } from "node:test";
import assert from "node:assert/strict";
import { VIDYSEA_RECIPES, recipeLink, navigateSteps, type NavCatalogue, vidyseaSiteHelp, pathlynksPublicGuidance, VIDYSEA_PREPROD, UNIVERSITY_FINDER_QUERY } from "../src/tools/navigate.ts";
import { TOOL_CATALOG, toolUrl } from "../src/tools/catalog.ts";

test("3 Dec T-CARD-1: the University Finder recipe link carries ?q=, its route stays /search", () => {
  const r = VIDYSEA_RECIPES.find((x) => x.id === "university_finder")!;
  assert.equal(r.path, "/search");
  assert.equal(UNIVERSITY_FINDER_QUERY, "universities");
  assert.equal(recipeLink(r), "/search?q=universities");
  const t = TOOL_CATALOG.find((x) => x.id === "university_finder")!;
  assert.equal(toolUrl(t), VIDYSEA_PREPROD + "/search?q=universities");
});

test("3 Dec T-CARD-1: the guest page answer links the finder with ?q=; no bare /search link is left", () => {
  const r = vidyseaSiteHelp("Where is the university finder on Vidysea?");
  assert.ok(r.sources.some((s) => s.url === VIDYSEA_PREPROD + "/search?q=universities"));
  assert.ok(!r.sources.some((s) => /\/search$/.test(s.url ?? "")));
  assert.doesNotMatch(r.message, /\/search(?![?\w])/);
  const loose = vidyseaSiteHelp("what can I do here");
  assert.ok(!loose.sources.some((s) => /\/search$/.test(s.url ?? "")));
});

test("3 Dec T-CARD-1: other recipes keep their links (section keys unchanged)", () => {
  for (const r of VIDYSEA_RECIPES) if (r.id !== "university_finder") assert.doesNotMatch(recipeLink(r) ?? "", /[?&]q=/, r.id);
});

test("3 Dec T-CARD-1 review A: the PathLynks answer about Vidysea links the finder with ?q=, and its text matches its source", () => {
  const r = pathlynksPublicGuidance("What is Vidysea?");
  assert.ok(r, "fixed answer");
  assert.match(r!.message, /\/search\?q=universities\)/);
  assert.doesNotMatch(r!.message, /\/search\)/);
  assert.ok(r!.sources.some((s) => s.url === VIDYSEA_PREPROD + "/search?q=universities"));
});

test("3 Dec T-CARD-1 review A: a recipe with both a section and a query fails closed", () => {
  const r = VIDYSEA_RECIPES.find((x) => x.id === "university_finder")!;
  assert.equal(recipeLink({ ...r, section: "dashboard" }), undefined);
});

test("3 Dec T-CARD-1 review B: a catalogue line or route for /search (service list, signed-in fallback) carries ?q=; matching stays on the bare path", () => {
  const cat: NavCatalogue = {
    routes: [
      { path: "/search", file: "x", label: "University Search", summary: "Search universities and programmes with filters." },
      { path: "/services/study-visa-assistance", file: "x", label: "Study Visa Assistance", summary: "Get expert assistance for your student visa application." },
    ],
  };
  const list = navigateSteps(cat, "what services do you offer");
  assert.ok(list.routes.includes("/search?q=universities"), JSON.stringify(list));
  assert.ok(!list.routes.includes("/search"));
  assert.ok(list.steps.some((s) => s.endsWith("(/search?q=universities)")), JSON.stringify(list.steps));
  assert.ok(list.routes.includes("/services/study-visa-assistance"));
  for (const r of [...list.routes]) assert.doesNotMatch(r, /^\/search$/);
});

test("3 Dec T-CARD-1 review C: one catalogue target with copy, and the plain chain fallback, both link /search with ?q=", () => {
  const withCopy: NavCatalogue = { routes: [{ path: "/search", file: "x", label: "University Search", summary: "Search universities and programmes." }, { path: "/about", file: "x" }] };
  const one = navigateSteps(withCopy, "open search page");
  assert.deepEqual(one.routes, ["/search?q=universities"], JSON.stringify(one));
  assert.match(one.steps.join(" "), /\(\/search\?q=universities\)/);
  const bare: NavCatalogue = { routes: [{ path: "/search", file: "x" }, { path: "/about", file: "x" }] };
  const plain = navigateSteps(bare, "open search page");
  assert.deepEqual(plain.routes, ["/search?q=universities"], JSON.stringify(plain));
  assert.doesNotMatch(plain.steps.join(" "), /\(\/search\)/);
  assert.deepEqual(navigateSteps({ routes: [{ path: "/search", file: "x", locked: true }] }, "open search page").routes, []);
});
