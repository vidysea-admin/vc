// PL-G-069 turn 2 (9 Dec, PathLynks guest, live 2f32ac92): "New Zealand student visa funds requirement?" ended as "no sourced answer" with
// 0 sources in every run. Two causes stacked:
// 1. the competitor filter matched "immigration" in immigration.govt.nz and dropped the official INZ page (irishimmigration.ie, on our own
//    official list, was dropped the same way);
// 2. with no curated New Zealand figure, the undated NZD amounts were removed, and what was left was a fragment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { figureFor, FIGURES, isOfficialSource, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { guidanceHint, isCompetitorSource } from "../src/student/graph.js";

const REDIRECT = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc";
const INZ_URL = "https://www.immigration.govt.nz/process-to-apply/applying-for-a-visa/providing-evidence-and-documents-to-support-your-visa-application/student-fund-requirements";

// Every literal domain written in the official-host pattern, read from the source so a host added later is covered too.
function officialListHosts(): string[] {
  const src = readFileSync(new URL("../src/tools/catalog.ts", import.meta.url), "utf8");
  const line = src.split("\n").find((l) => l.startsWith("const OFFICIAL_HOST = "));
  assert.ok(line, "OFFICIAL_HOST line not found");
  const hosts = [...line.matchAll(/[a-z0-9-]+(?:\\\.[a-z]+)+/g)].map((m) => m[0].replace(/\\\./g, ".")).filter((h) => h.split(".").length >= 2);
  return [...new Set(hosts)];
}

test("PL-G-069 cause 1: no host on the official list is ever treated as a competitor", () => {
  const hosts = [...officialListHosts(), "immigration.govt.nz", "irishimmigration.ie", "immigration.gov.au", "immigration.gov.sg", "uni-mannheim.de",
    "tu-dresden.de", "iitb.ac.in", "harvard.edu", "overseas.gov.in", "studyabroad.gov.xx"];
  assert.ok(hosts.length > 40, String(hosts.length));
  for (const h of hosts) {
    assert.ok(isOfficialSource({ title: h }), `${h} is not official`);
    assert.equal(isCompetitorSource({ title: h, url: REDIRECT }), false, `title ${h}`);
    assert.equal(isCompetitorSource({ title: "Some page", url: `https://${h}/page` }), false, `host ${h}`);
  }
});

test("PL-G-069 hostile: consultancies and look-alike domains are still competitors", () => {
  for (const h of ["nzimmigration.co.nz", "immigrationexperts.com", "abroad-consultants.in", "immigration-lawyers.co.uk", "y-axis.com", "leapscholar.com",
    "fundabroad.com", "immigration.govt.nz.example.com", "govt-immigration.com", "overseaseducation.in",
    // 29 Dec: seen as sources in the 36 journeys of the v14 round
    "oneplanetmigrationlaw.com.au", "applyboard.com", "navisa.in", "hitouchglobal.com", "globaladmissions.com", "visajobs.ie", "freedom-international.in", "workbeyond.com", "bestmigrationagents.com.au"]) {
    assert.equal(isCompetitorSource({ title: h, url: REDIRECT }), true, `title ${h}`);
    assert.equal(isCompetitorSource({ title: "Some page", url: `https://${h}/x` }), true, `host ${h}`);
  }
  // An official title never lends its trust to a competitor link host, and a competitor title is not saved by the redirect host.
  assert.equal(isCompetitorSource({ title: "immigrationexperts.com", url: "https://www.immigration.govt.nz/x" }), true);
});

test("PL-G-069 cause 2: a New Zealand funds ask gets the curated INZ figure", () => {
  for (const q of ["New Zealand student visa funds requirement?", "How much money do I need to show for a New Zealand student visa?",
    "New Zealand student visa ke liye kitne paise dikhane padte hain?", "न्यूज़ीलैंड स्टूडेंट वीज़ा के लिए कितने पैसे दिखाने होते हैं?", "NZ student visa proof of funds?"]) {
    assert.equal(figureFor(q)?.id, "nz_living_funds", q);
  }
  // Two places, the visa fee, or another country: no NZ figure.
  for (const q of ["Australia and New Zealand student visa funds requirement?", "New Zealand student visa fee?", "Germany vs New Zealand proof of funds?"]) {
    assert.notEqual(figureFor(q)?.id, "nz_living_funds", q);
  }
  // The other figures are unchanged.
  assert.equal(figureFor("Germany student visa funds requirement?")?.id, "de_blocked_account");
  assert.equal(figureFor("UK student visa funds requirement?")?.id, "uk_living_funds");
});

test("the NZ figure is the one read from the official INZ page, with its link and check date", () => {
  const f = FIGURES.find((x) => x.id === "nz_living_funds");
  assert.ok(f);
  assert.equal(f.asOf, "2026-12-10");
  assert.equal(f.source.url, INZ_URL);
  assert.match(f.fact, /NZD 20,000 a year/);
  assert.match(f.fact, /NZD 1,667 a month/);
  for (const l of Object.values(f.lines)) {
    assert.ok(l.includes(INZ_URL), l);
    assert.match(l, /20,000/);
    assert.match(l, /1,667/);
  }
  assert.match(f.lines.en, /checked 10 Dec 2026/);
});

test("PL-G-069 end to end: the live web answer beside the INZ page keeps its amounts", () => {
  const q = "New Zealand student visa funds requirement?";
  const text = "For tertiary and English-language study, Immigration New Zealand requires you to show NZD 20,000 for each year of study to cover living costs, or NZD 1,667 per month for courses shorter than one year. You must also prove full first-year tuition fee payment and show funds for a return ticket out of New Zealand.";
  const out = withoutUnsourcedAmounts(text, [{ title: "immigration.govt.nz", url: REDIRECT }], "en", guidanceHint(q)) ?? "";
  assert.match(out, /NZD 20,000/, out);
  assert.match(out, /NZD 1,667/, out);
  // A different amount beside it is still removed.
  const wrong = withoutUnsourcedAmounts("You need NZD 25,000 a year for living costs. Tuition is extra. Show a return ticket too.", [{ title: "immigration.govt.nz", url: REDIRECT }], "en", guidanceHint(q));
  assert.ok(wrong === undefined || !wrong.includes("25,000"), String(wrong));
});

test("review A (10 Dec): an open official rule never exempts a look-alike agent; a trailing dot is read; an official title vouches only beside the redirect", () => {
  for (const h of ["uni-abroad-consultants.de", "tu-immigration.de", "abroad-consultants.edu.pk", "abroadconsultants.ac.in", "immigration-consult.go.to"]) {
    assert.equal(isCompetitorSource({ title: h, url: REDIRECT }), true, `title ${h}`);
    assert.equal(isCompetitorSource({ title: "Some page", url: `https://${h}/x` }), true, `host ${h}`);
  }
  assert.equal(isCompetitorSource({ title: "immigration.govt.nz.", url: REDIRECT }), false);
  assert.equal(isCompetitorSource({ title: "x", url: "https://immigration.govt.nz./a" }), false);
  assert.equal(isCompetitorSource({ title: "IMMIGRATION.GOVT.NZ", url: REDIRECT }), false);
  // A bare official title beside a link host that is neither the redirect nor official is not trusted.
  assert.equal(isCompetitorSource({ title: "immigration.govt.nz", url: "https://randomagent.com/x" }), true);
  // Ordinary university hosts on the open rules stay sources (no competitor word).
  for (const h of ["migrationsverket.se", "migration.gv.at", "www.studyinnl.org", "ind.nl", "www.mastersportal.com"]) assert.equal(isCompetitorSource({ title: h, url: REDIRECT }), false, h);
  for (const h of ["uni-mannheim.de", "tu-dresden.de", "iitb.ac.in", "harvard.edu"]) assert.equal(isCompetitorSource({ title: h, url: REDIRECT }), false, h);
});

test("review B (10 Dec): no NZ tertiary figure for a school-age child or a non-student visa; spelling variants count", () => {
  for (const q of ["new zealand school visa funds for my child", "New Zealand mein bacche ke school ke liye kitne paise dikhane honge?", "NZ funds needed for my son in year 9",
    "न्यूज़ीलैंड में बच्चे के स्कूल के लिए कितने पैसे चाहिए?", "new zealand visitor visa funds", "New Zealand tourist visa bank balance needed"]) {
    assert.notEqual(figureFor(q)?.id, "nz_living_funds", q);
  }
  for (const q of ["Newzealand student visa funds requirement?", "New-Zealand student visa living cost?", "New Zealand business school living costs?"]) {
    assert.equal(figureFor(q)?.id, "nz_living_funds", q);
  }
  // The same non-student visa rule holds for the other figures.
  assert.equal(figureFor("UK visitor visa funds needed?"), undefined);
});

test("review B cycle 2 (10 Dec): a post-study visa or a finished school beside a student funds ask keeps the figure", () => {
  assert.equal(figureFor("UK student visa funds, post-study work visa later?")?.id, "uk_living_funds");
  assert.equal(figureFor("germany blocked account amount, work visa after?")?.id, "de_blocked_account");
  assert.equal(figureFor("canada study permit proof of funds, and work visa after?")?.id, "ca_living_funds");
  for (const q of ["high school graduate going to NZ university, how much funds?", "I finished school, nz student visa funds?"]) assert.equal(figureFor(q)?.id, "nz_living_funds", q);
  assert.equal(figureFor("germany job seeker visa money needed?"), undefined);
});
