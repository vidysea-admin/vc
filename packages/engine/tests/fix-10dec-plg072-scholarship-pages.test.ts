// Unit 3 (10 Dec, goal-0a): PL-G-072 "Are there scholarships for Indian students in Canada?" is flaky live: some runs name sourced
// scholarships, others end as "no sourced answer" with 0 sources and no scholarship named (rescore 3bdef718). Two fixes:
// (a) a corrective web retry that comes back with no usable source never replaces a first answer that had one;
// (b) when no web source survives, a scholarship ask about one listed country gets the curated official scholarships page; a scholarship
//     name stays only when that page lists it, otherwise the answer is the link alone.
// Plus VY-G-048: a Hindi nursing-in-Germany ask was answered with general Germany requirements; a named field now rides on the hint.
// Limit: PL-G-072 was sampled 3 and 5 times live; the flakiness is web-search variance, so these tests pin the mechanism, not a pass rate.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, guidanceHint, runStudentTurn, scholarshipFallback, type StudentGraphDeps } from "../src/student/graph.js";
import { IRELAND_SCHOLARSHIPS, SCHOLARSHIP_PAGES } from "../src/tools/catalog.js";
import { fieldIn } from "../src/tools/navigate.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

type Web = { text: string; sources: { url: string; title: string }[] };

function world(webAnswers: Web[], modelText = "Canada has scholarships.", verdict = "general") {
  let calls = 0;
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict, masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const grounding = new MockGroundedAnswerer(async () => webAnswers[Math.min(calls++, webAnswers.length - 1)]!);
  const provider = { kind: "mock", model: "m", generate: async <T,>(): Promise<T> => ({ answer: modelText, inScope: true }) as T } as LlmProvider;
  const d = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    grounding, guestPrivacyJudge: { provider: judge },
  } as unknown as StudentGraphDeps;
  const run = (text: string, partner: "vidysea-dev" | "pathlynks-preprod" = "pathlynks-preprod") =>
    runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
  return { run, deps: d, calls: () => calls };
}

const CA = SCHOLARSHIP_PAGES.canada!;
const urls = (out: { response: { sources?: { url?: string }[] } }) => (out.response.sources ?? []).map((s) => s.url ?? "");
const msg = (out: { response: { message?: string } }) => out.response.message ?? "";

test("(a) a script-fix retry with no usable source never replaces a first answer that has one", async () => {
  // Hinglish ask answered in Devanagari: the script rule asks again once. The retry is in the right script but has no source.
  const first: Web = { text: "कनाडा में भारतीय छात्रों के लिए Study in Canada Scholarships जैसी स्कॉलरशिप हैं। आवेदन की आख़िरी तारीख यूनिवर्सिटी की वेबसाइट पर देखें।", sources: [{ url: CA.url, title: "educanada.ca" }] };
  const retry: Web = { text: "Haan, Canada mein Indian students ke liye kai scholarships hain. Deadline university ki website par dekhein.", sources: [] };
  const w = world([first, retry]);
  const out = await w.run("Canada mein Indian students ke liye scholarships hain kya?");
  assert.equal(w.calls(), 2, "the retry ran");
  assert.ok(urls(out).includes(CA.url), JSON.stringify(out.response.sources));
  assert.notEqual(out.response.state, "no_sourced_answer");
});

test("(a) the scholarship-naming retry (PL-G-072's own path) with no source keeps the sourced first answer", async () => {
  const first: Web = { text: "Yes, Canadian universities offer awards to Indian students. Check each university's international office.", sources: [{ url: "https://www.utoronto.ca/awards", title: "utoronto.ca" }] };
  const retry: Web = { text: "Yes: the Vanier Canada Graduate Scholarships (Government of Canada) and the Lester B. Pearson International Scholarship (University of Toronto).", sources: [] };
  const w = world([first, retry]);
  const out = await w.run("Are there scholarships for Indian students in Canada?");
  assert.equal(w.calls(), 2, "the retry ran");
  assert.ok(urls(out).includes("https://www.utoronto.ca/awards"), JSON.stringify(out.response.sources));
  assert.doesNotMatch(msg(out), /Vanier|Pearson/);
});

test("(a) negative: a retry that keeps a usable source still replaces the first answer", async () => {
  const first: Web = { text: "कनाडा में भारतीय छात्रों के लिए स्कॉलरशिप हैं। वेबसाइट देखें।", sources: [{ url: CA.url, title: "educanada.ca" }] };
  const retry: Web = { text: "Haan, Canada mein Study in Canada Scholarships (Global Affairs Canada) aur Vanier Canada Graduate Scholarships (Government of Canada) jaise options hain. Deadline university ki website par dekhein.", sources: [{ url: "https://www.utoronto.ca/awards", title: "utoronto.ca" }] };
  const w = world([first, retry]);
  const out = await w.run("Canada mein Indian students ke liye scholarships hain kya?");
  assert.match(msg(out), /Vanier Canada Graduate Scholarships/);
  assert.ok(urls(out).includes("https://www.utoronto.ca/awards"));
});

const indiaIreland = "Are there scholarships for Indian students in Ireland?";
const noLinks: Web = { text: "Unverified Award guarantees funding.", sources: [] };

test("Ireland scholarships: both guest sites get separate deadlines and three verified sources", async () => {
  for (const partner of ["vidysea-dev", "pathlynks-preprod"] as const) {
    const w = world([noLinks], noLinks.text);
    const counts: string[] = [];
    const out = await runStudentTurn({ ...w.deps, countAnonymous: async k => { counts.push(k); } },
      { mode: "anonymous", publicPartner: partner, text: indiaIreland } as never);
    assert.equal(out.response.state, "ok");
    assert.equal(out.response.answerBasis, "web");
    assert.deepEqual(counts, ["answered"]);
    assert.doesNotMatch(msg(out), /Unverified Award|guarantee|you (?:qualify|are eligible)/i);
    assert.match(msg(out), /Government of Ireland International Education Scholarship/);
    assert.match(msg(out), /2027 call.*pending/i);
    assert.match(msg(out), /self-funded.*non-EU/i);
    assert.match(msg(out), /conditional offer/i);
    assert.match(msg(out), /50%.*100%.*tuition/i);
    assert.match(msg(out), /taught graduate.*28 Feb 2027/i);
    assert.match(msg(out), /undergraduate.*31 Mar 2027/i);
    assert.match(msg(out), /5 Feb 2027/);
    assert.match(msg(out), /Irish time/i);
    assert.match(msg(out), /17 Dec 2026/);
    assert.match(msg(out), /2026 call had 60 awards, each with €10,000 for one year and a full fee waiver/);
    assert.equal(urls(out)[0], SCHOLARSHIP_PAGES.ireland!.url);
    assert.match(urls(out)[1]!, /^https:\/\/www\.ucd\.ie\/global\/.*globalexcellencescholarships\//);
    assert.match(urls(out)[2]!, /^https:\/\/www\.ucd\.ie\/global\/t4media\/.*2027.*\.pdf$/);
    assert.equal(new Set(out.response.sources.slice(0, 4).map(item => item.id)).size, 4);
  }
});

test("Ireland scholarships: localise the offer, fee status and both Indian deadlines", () => {
  for (const [question, lang] of [
    ["What scholarships are available in Ireland for Indian students?", "en"],
    ["Ireland mein Indian students ke liye scholarships hain kya?", "hi-Latn"],
    ["आयरलैंड में भारतीय छात्रों के लिए स्कॉलरशिप हैं क्या?", "hi"],
  ] as const) {
    const result = scholarshipFallback(question, lang, true)!;
    assert.equal(result.sources.length, 5);
    assert.match(result.message, /€10,000/);
    assert.match(result.message, /non-EU/);
    assert.match(result.message, /offer|ऑफ़र/i);
    assert.match(result.message, /28 (Feb|फ़रवरी) 2027/);
    assert.match(result.message, /31 (Mar|मार्च) 2027/);
    if (lang === "hi") assert.match(result.message, /भारतीय/);
    if (lang === "hi-Latn") assert.match(result.message, /ke liye/);
  }
});

test("28 Dec (T-15): the Ireland answer is three short numbered lists in all three languages, with the same dates and amounts", () => {
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const t = IRELAND_SCHOLARSHIPS[lang], lines = t.split("\n");
    assert.deepEqual(lines.filter((l) => /^\d\. /u.test(l)).map((l) => l[0]), ["1", "2", "3"], lang);
    assert.equal(lines.filter((l) => l.startsWith("• ")).length, 8, lang); // 30 Dec (w16): at most three short bullets each
    assert.ok(Math.max(...lines.map((l) => l.length)) <= 200, `${lang}: no long paragraph`);
    for (const fact of ["50%", "100%", "28", "31", "€10,000", "60", "2027", "25", "17"]) assert.ok(t.includes(fact), `${lang}: ${fact}`);
  }
});
test("Ireland scholarships: leave personal, other country, named award and year asks alone; the checked answer stands before a thin web answer", async () => {
  for (const q of ["Am I eligible for scholarships for Indian students in Ireland?", "UCD scholarships for Indian students in Ireland?",
    "Scholarships for Indian students in Northern Ireland?", "Scholarships for Indian students in Ireland and Canada?",
    "Scholarships in Ireland for Indian and French students?", "Ireland scholarships for Indian students in 2025?",
    "Scholarships for Indian students in Ireland? (follow-up to: \"What are my grades?\")", "Ireland scholarships for masters?"]) {
    assert.doesNotMatch(scholarshipFallback(q, "en", true)?.message ?? "", /28 Feb 2027/, q);
  }
  assert.equal(scholarshipFallback(indiaIreland, "en")?.sources.length, 1);
  const sourced = world([{ text: "For Irish awards, check the university scholarship office for programme-specific eligibility.", sources: [{ url: "https://www.tcd.ie/study/international/scholarships/", title: "Trinity College Dublin" }] }]);
  // 25 Dec (T-14): live, the web answer named one award and said "amounts change every year", so the checked answer was never seen.
  const out = await sourced.run(indiaIreland, "vidysea-dev");
  assert.match(msg(out), /28 Feb 2027/);
  assert.match(msg(out), /€10,000/);
  assert.equal(out.response.state, "ok");
  // Another country's ask keeps its sourced web answer: only the single official page is known there.
  const canada = await world([{ text: "For Canadian awards, check the university scholarship office for eligibility.", sources: [{ url: "https://www.utoronto.ca/awards", title: "University of Toronto" }] }]).run("Are there scholarships for Indian students in Canada?", "vidysea-dev");
  assert.ok(urls(canada).includes("https://www.utoronto.ca/awards"));
  const signed = await runStudentTurn(world([noLinks]).deps, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "vidysea-dev" }, threadId: "t-1", turnId: "u-1", text: indiaIreland } as never);
  assert.doesNotMatch(msg(signed), /28 Feb 2027/);
});

test("Ireland scholarships: only the original general verdict can unlock regional deadlines", async () => {
  for (const partner of ["vidysea-dev", "pathlynks-preprod"] as const) {
    for (const verdict of ["general", "site_help", "stored_data"]) {
      const out = await world([noLinks], "A scholarship may be available.", verdict).run(indiaIreland, partner);
      assert.equal(msg(out).includes("28 Feb 2027"), verdict === "general", partner + " " + verdict);
      assert.equal(urls(out).filter(url => url.includes("ucd.ie")).length, verdict === "general" ? 2 : 0);
      if (verdict === "stored_data") assert.equal(out.response.state, "sign_in_required");
    }
  }
});

test("Ireland scholarships: crisis has no links and a screen outage retains only existing site tools", async () => {
  for (const severity of ["critical", "offline"]) {
    const provider = { kind: "mock", model: "test", generate: async () => {
      if (severity === "offline") throw new Error("offline");
      return { severity, likelyBenign: false, rationale: "synthetic" };
    } } as LlmProvider;
    const out = await runStudentTurn({ ...world([noLinks]).deps, safetyScreen: { anonymous: "no_source", provider } },
      { mode: "anonymous", publicPartner: "vidysea-dev", text: indiaIreland } as never);
    assert.equal(out.response.state, severity === "critical" ? "escalated" : "no_sourced_answer");
    if (severity === "critical") assert.deepEqual(urls(out), []);
    else assert.deepEqual(urls(out), [
      "https://dev-new.vidysea.com/student/tools/scholarship_finder",
      "https://dev-new.vidysea.com/student/tools/loan_estimator",
    ]);
    assert.doesNotMatch(msg(out), /28 Feb 2027|Global Excellence|Unverified Award/);
  }
});


test("(b) no web source survives: the answer is the fixed intro, names read from the official page, and its link", () => {
  for (const [lang, q] of [["en", "Are there scholarships for Indian students in Canada?"], ["hi-Latn", "Canada mein scholarships hain kya?"],
    ["hi", "कनाडा में भारतीय छात्रों के लिए स्कॉलरशिप हैं क्या?"]] as const) {
    const out = scholarshipFallback(q, lang);
    assert.ok(out, lang);
    assert.ok(out.message.includes(CA.url), lang);
    for (const n of CA.names.slice(0, 3)) assert.ok(out.message.includes(n), `${lang}: ${n}`);
    assert.doesNotMatch(out.message, /\d,\d{3}|[$€£]|CAD/, lang);
    assert.deepEqual(out.sources.map((s) => s.url), [CA.url]);
    if (lang === "hi") assert.match(out.message, /[ऀ-ॿ]/);
  }
});

test("(b) review 10 Dec: model text never reaches the fallback, so unlisted names and unsourced claims cannot stay", async () => {
  // Every reviewer repro, as the web answer with only a consultancy source: none of it may survive.
  for (const bad of ["The Vanier CGS and Banting awards are generous.", "Mastercard Foundation Scholars Program also helps.", "Rhodes Trust also funds study.",
    "Apply to vanier and rhodes, they are generous.", "Many students use the banting route.", "fulbright jaisa kuch hota hai, apply karein.",
    "वैनियर भी देखें।", "कनाडा में रोड्स जैसी मदद मिलती है।", "वैनियर पुरस्कार मिलता है।", "Study in Canada Scholarships give CAD 15,000 per year.",
    "The government pays your tuition fully.", "Apply at https://x.example now."]) {
    const w = world([{ text: bad, sources: [{ url: "https://www.leapscholar.com/blog/canada", title: "leapscholar.com" }] }], bad);
    const out = await w.run("Are there scholarships for Indian students in Canada?");
    assert.ok(!msg(out).includes(bad.replace(/[.।]$/u, "")), `kept: ${bad} -> ${msg(out)}`);
    // A model link makes the earlier link guard refuse the whole answer, so that turn never reaches the fallback; the text is gone either way.
    if (!bad.includes("https://")) assert.ok(urls(out).includes(CA.url), bad);
  }
});

test("(b) only for a scholarship ask about one listed country", () => {
  const t = "There are scholarships.";
  assert.equal(scholarshipFallback("Are there scholarships in the USA?", "en"), undefined, "the US page is not verified");
  assert.equal(scholarshipFallback("Scholarships in Canada or Australia?", "en"), undefined, "two countries");
  assert.equal(scholarshipFallback("What is the cost of living in Canada?", "en"), undefined, "not a scholarship ask");
  assert.equal(scholarshipFallback("Are there scholarships in India?", "en"), undefined);
  for (const [c, q] of [["uk", "UK scholarships for Indians?"], ["germany", "जर्मनी में स्कॉलरशिप कैसे मिलेगी?"], ["australia", "Australia scholarship"],
    ["new zealand", "NZ scholarships?"], ["ireland", "Ireland scholarships for masters?"], ["france", "France scholarship for masters"]] as const) {
    const out = scholarshipFallback(q, "en");
    assert.ok(out, q);
    assert.equal(out.sources[0]!.url, SCHOLARSHIP_PAGES[c]!.url, q);
  }
});

test("(b) every curated page is https on an official host, with a check date and only names read from that page", () => {
  const keys = Object.keys(SCHOLARSHIP_PAGES).sort();
  assert.deepEqual(keys, ["australia", "canada", "france", "germany", "ireland", "new zealand", "uk"]);
  for (const k of keys) {
    const p = SCHOLARSHIP_PAGES[k]!;
    const u = new URL(p.url);
    assert.equal(u.protocol, "https:", k);
    assert.match(u.hostname, /(?:^|\.)(?:educanada\.ca|britishcouncil\.org|daad\.de|studyaustralia\.gov\.au|studywithnewzealand\.govt\.nz|hea\.ie|campusfrance\.org)$/, k);
    assert.equal(p.asOf, "2026-12-10", k);
    for (const l of Object.values(p.lines)) assert.ok(l.includes(p.url), `${k}: ${l}`);
  }
});

test("(b) end to end: PL-G-072 with only consultancy sources ends with the official page, never with unverified names", async () => {
  const blogOnly: Web = { text: "Yes, Indian students can apply for the Lester B. Pearson International Scholarship and the Vanier Canada Graduate Scholarships.", sources: [{ url: "https://www.leapscholar.com/blog/canada", title: "leapscholar.com" }] };
  const w = world([blogOnly], "Yes, Indian students can apply for the Vanier Canada Graduate Scholarships.");
  const out = await w.run("Are there scholarships for Indian students in Canada?");
  // 28 Dec: Pearson now stands on the University of Toronto's own page (checked that day); the blog's other name does not.
  assert.doesNotMatch(msg(out), /Vanier/, msg(out));
  if (/Pearson/.test(msg(out))) assert.ok(urls(out).includes("https://future.utoronto.ca/pearson/about/"), JSON.stringify(out.response.sources));
  assert.ok(urls(out).includes(CA.url), JSON.stringify(out.response.sources));
  assert.ok(!urls(out).some((u) => u.includes("leapscholar")));
});

test("(b) negative: a web source that survives keeps the answer as it was, with no curated page", async () => {
  const ok: Web = { text: "Yes, the Study in Canada Scholarships and university awards are open to Indian students.", sources: [{ url: "https://www.utoronto.ca/awards", title: "utoronto.ca" }] };
  const w = world([ok]);
  const out = await w.run("Are there scholarships for Indian students in Canada?");
  assert.ok(urls(out).includes("https://www.utoronto.ca/awards"));
  assert.ok(!urls(out).includes(CA.url));
});

test("VY-G-048: a named field rides on the destination hint, in English and Hindi", () => {
  assert.equal(fieldIn("जर्मनी में नर्सिंग की पढ़ाई के लिए क्या योग्यता चाहिए?"), "nursing");
  assert.equal(fieldIn("requirements for nursing in Germany"), "nursing");
  assert.equal(fieldIn("i want btech from germany"), undefined);
  assert.equal(fieldIn("engineering or nursing in Germany?"), undefined, "two fields: no single field");
  assert.match(guidanceHint("जर्मनी में नर्सिंग की पढ़ाई के लिए क्या योग्यता चाहिए?"), /nursing/);
  assert.match(guidanceHint("What do I need to study nursing in Germany?"), /requirements for nursing in Germany/);
  assert.doesNotMatch(guidanceHint("What do I need to study in Germany?"), /nursing/);
  // The field sentence never carries digits (the amount guard reads the hint) and never the student's other words.
  const h = guidanceHint("What do I need to study nursing in Germany? I am Rohit");
  assert.doesNotMatch(h, /Rohit/);
  assert.doesNotMatch(/The question is about[^.]*\./.exec(h)?.[0] ?? "x", /\d/);
});
