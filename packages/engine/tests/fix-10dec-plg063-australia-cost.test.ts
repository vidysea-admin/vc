// PL-G-063 (10 Dec, PathLynks guest, live 90f75a7f): "How much does it cost to study in Australia?" got a deflection with two blog sources
// and no figure. Australia had no curated official figure. The figure added here is read from the Federal Register of Legislation, LIN 19/198
// (Evidence of financial capacity, Subclass 500), Compilation No. 2 in force since 10 May 2024: AUD29,710 for 12 months of living costs for
// the student, plus travel and the first 12 months of course fees. No student or session data was sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { figureFor, figureLine, figuresNamedIn, FIGURES, fundsHint, isOtherMission, withoutUnsourcedAmounts } from "../src/tools/catalog.js";
import { guidanceHint, singleDestination } from "../src/student/graph.js";

const AU_URL = "https://www.legislation.gov.au/F2019L01366/latest/text";

test("PL-G-063: an Australia cost or funds ask gets the curated Australian figure", () => {
  for (const q of ["How much does it cost to study in Australia?", "Australia student visa funds requirement?", "Cost of living in Australia for students?",
    "Australia mein padhai ka kharcha kitna hai?", "ऑस्ट्रेलिया में पढ़ाई का खर्च कितना है?", "How much money do I need to show for an Australian student visa?",
    "Living cost in New South Wales for a student?", "AUSTRALIAN student visa living costs?"]) {
    assert.equal(figureFor(q)?.id, "au_living_funds", q);
  }
});

test("PL-G-063 hostile: two places, the visa fee, distress, a school-age child, a non-student visa, tuition only or New South Wales vs UK get no Australian figure", () => {
  for (const q of ["Australia vs Canada cost of living?", "Australia and New Zealand student visa funds requirement?", "Australia student visa fee?",
    "I am so stressed about the cost of living in Australia", "Living cost in Australia for my 10 year old son at school?",
    "Australia tourist visa money required?", "Australia tuition fees for MBA?", "UK vs New South Wales living cost?", "Austria living cost for students?",
    // Review (10 Dec): a bare city is no country ("Sydney, Nova Scotia", "Melbourne, Florida", Perth in Scotland).
    "Sydney, Nova Scotia cost of living", "cost of living in Melbourne, Florida", "cost of living in Perth", "Sydney student living cost"]) {
    assert.notEqual(figureFor(q)?.id, "au_living_funds", q);
  }
  // New South Wales is Australia, never the UK ("wales").
  assert.equal(figureFor("Living cost in New South Wales for a student?")?.id, "au_living_funds");
  assert.equal(singleDestination("Living cost in New South Wales for a student?"), "australia");
  // The other figures are unchanged.
  assert.equal(figureFor("New Zealand student visa funds requirement?")?.id, "nz_living_funds");
  assert.equal(figureFor("UK student visa funds requirement?")?.id, "uk_living_funds");
  assert.equal(figureFor("Germany student visa funds requirement?")?.id, "de_blocked_account");
});

test("the Australian figure is the one in LIN 19/198, with its link, date and the extras on top", () => {
  const f = FIGURES.find((x) => x.id === "au_living_funds");
  assert.ok(f);
  assert.equal(f.asOf, "2026-12-10");
  assert.equal(f.source.url, AU_URL);
  assert.match(f.fact, /AUD 29,710/);
  assert.match(f.fact, /course fees/);
  assert.match(f.fact, /travel/);
  for (const l of Object.values(f.lines)) {
    assert.ok(l.includes(AU_URL), l);
    assert.match(l, /29,710/);
  }
  assert.match(f.lines.en, /checked 10 Dec 2026/);
});

test("PL-G-063 end to end: the hint names the figure, its amount survives the guard, another amount does not", () => {
  const q = "How much does it cost to study in Australia?";
  const hint = guidanceHint(q);
  assert.match(hint, /29,710/, hint);
  const text = "Australia's student visa rules set living costs at AUD 29,710 for 12 months, plus your first-year course fees and travel. A blog says living costs are AUD 35,000 a year.";
  const out = withoutUnsourcedAmounts(text, [], "en", hint) ?? "";
  assert.match(out, /AUD 29,710/, out);
  assert.doesNotMatch(out, /35,000/, out);
  assert.deepEqual(figuresNamedIn("You need AUD 29,710 for living costs.").map((x) => x.id), ["au_living_funds"]);
  assert.deepEqual(figuresNamedIn("You need AUD29,710 for living costs.").map((x) => x.id), ["au_living_funds"]);
  // Review B (10 Dec): the subclass and instrument numbers are no allowed amounts.
  const filler = " Plan your budget early and keep your bank papers ready for the visa.";
  for (const bad of ["Living costs run about AUD 500 per month in Australia.", "Rent is about A$198 a week in Sydney."]) {
    assert.doesNotMatch(withoutUnsourcedAmounts(bad + filler, [], "en", hint) ?? "", /AUD 500|A\$198/u, bad);
  }
  // fundsHint for an Australia ask that names no amount
  assert.match(fundsHint("australia", "I want to do a masters in Australia, what visa do I need?"), /29,710/);
  assert.equal(fundsHint("australia", "Best universities in Australia for CS?"), "");
});

test("24 Dec (T-16): the Australian line names the other ways to show the money, also in its short form", () => {
  const f = FIGURES.find((x) => x.id === "au_living_funds")!;
  assert.match(figureLine(f, "en"), /AUD 29,710[^\n]*; the money can also be shown through an education loan, a scholarship, or a parent's or partner's yearly income/);
  assert.match(figureLine(f, "en", "You need AUD 29,710."), /^The money can also be shown through an education loan[^\n]*\. Source: Australian Government, checked 10 Dec 2026\.$/);
});

test("25 Dec (T-13, T-16, S-13): the short line is a source for the amounts above, in each language, and never says \"on top\" of an amount it no longer shows", () => {
  const label = { en: /Source(?: for the amounts above)?[: (]/u, "hi-Latn": /(?:Source|Upar ki rakam ka source)[: (]/u, hi: /(?:स्रोत|ऊपर की रकम का स्रोत)[: (]/u } as const;
  for (const f of FIGURES) for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const full = figureLine(f, lang), short = figureLine(f, lang, full);
    if (short === full) continue; // a figure with no amount of its own form keeps the whole line
    assert.match(short, label[lang], `${f.id} ${lang}`);
    assert.ok(!short.includes(f.source.url), short); // 29 Dec (w8): no raw address in the text; the page is the source button
    assert.doesNotMatch(short.replace(/^[^:)]*[:)]/u, ""), /on top|\bupar\b|ऊपर/iu, short);
    assert.ok(!/^(?:Official figure|आधिकारिक आँकड़ा)/u.test(short), "the short line has no full-line label");
    assert.match(full, /^(?:Official figure|आधिकारिक आँकड़ा)/u, "the full line keeps its own label");
  }
  assert.notEqual(figureLine(FIGURES.find((x) => x.id === "au_living_funds")!, "en", "You need AUD 29,710."), figureLine(FIGURES.find((x) => x.id === "au_living_funds")!, "en"));
});

test("25 Dec (T-20): the note on yearly amounts stays only where money is still the subject", () => {
  const stay = "Yes, you can stay in Germany for up to 18 months after you graduate to look for work. A first job pays about €52,000 a year. Your degree has to be recognised in Germany.";
  const kept = withoutUnsourcedAmounts(stay, [], "en", "", false, "Can I stay in Germany after I graduate?") ?? "";
  assert.match(kept, /18 months/); assert.doesNotMatch(kept, /52,000|[Aa]mounts? change|every year/, kept);
  const fees = "Tuition fees in Ireland depend on the course and the university. A master's costs about €18,000 a year. Ask the university for its fee list.";
  const money = withoutUnsourcedAmounts(fees, [], "en", "", false, "Tell me about studying in Ireland") ?? "";
  assert.doesNotMatch(money, /18,000/); assert.ok(money.split("\n\n").length > 1, money);
  const pay = "Animation is a creative career in films, games and advertising. Freshers earn about $400 a month. Build a strong portfolio.";
  for (const q of ["How much do animators make?", "What is the salary of an animator?", "Animator kitna kama lete hain?"])
    assert.match(withoutUnsourcedAmounts(pay, [], "en", "", false, q) ?? "", /official university, embassy or government page/, q);
  assert.doesNotMatch(withoutUnsourcedAmounts(pay, [], "en", "", false, "What does an animator do?") ?? "", /official university/);
});

test("25 Dec (T-01): a German mission for another country is not a source for a student in India; the missions in India are", () => {
  for (const title of ["valletta.diplo.de", "pakistan.diplo.de"]) assert.equal(isOtherMission({ title, url: "https://vertexaisearch.cloud.google.com/x" }), true, title);
  assert.equal(isOtherMission({ title: "Visa", url: "https://valletta.diplo.de/mt-en" }), true);
  for (const title of ["india.diplo.de", "new-delhi.diplo.de", "www.diplo.de", "digital.diplo.de", "diplo.de", "daad.de", "Visa for Germany"]) assert.equal(isOtherMission({ title, url: "https://vertexaisearch.cloud.google.com/x" }), false, title);
  assert.equal(isOtherMission(undefined), false);
});
