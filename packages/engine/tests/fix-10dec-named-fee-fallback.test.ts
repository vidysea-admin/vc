// Live check 10 Dec (dev-new after 9d111aad): "IIT hostel ka kharch kitna hota hai?" got "no reliable answer". The web answer held a rupee
// range with no source (or only a college-listing site), and a named college's own fee is never shown without its official source, so the
// guard removed the range and nothing was left. goal-66's rule: when the figure can't be sourced, say so and point to the official page.
// The turn now gets a fixed reply: no confirmed figure, check the institute's own site; for IITs, NITs and IIITs the official JoSAA site.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { namedFeeFallback, JOSAA_URL } from "../src/tools/catalog.js";
/** 29 Dec: a finished reply says a listed source by its short site name; the full address stands in the sources under it. */
const JOSAA_SITE = "josaa.nic.in";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const AMOUNT = /\d{2,}|₹/u;

test("a fee or cost ask about a named IIT, NIT or IIIT gets the fixed reply with the JoSAA link, in the reply language", () => {
  for (const [lang, q, name] of [
    ["hi-Latn", "IIT hostel ka kharch kitna hota hai?", "IIT"],
    ["hi-Latn", "IIT Delhi ki fees kitni hai?", "IIT Delhi"],
    ["en", "What is the fee at NIT Trichy?", "NIT Trichy"],
    ["en", "How much does IIIT Hyderabad cost per year?", "IIIT Hyderabad"],
    ["hi", "आईआईटी की फीस कितनी है?", "आईआईटी"],
  ] as const) {
    const out = namedFeeFallback(q, lang);
    assert.ok(out, q);
    assert.ok(out.message.includes(name), `${q}: ${out.message}`);
    assert.ok(out.message.includes(JOSAA_URL), q);
    assert.deepEqual(out.sources.map((s) => s.url), [JOSAA_URL], q);
    assert.doesNotMatch(out.message.replace(JOSAA_URL, ""), AMOUNT, q);
  }
});

test("another named college gets the reply with no link and no source", () => {
  for (const q of ["Amity ki fees kitni hai?", "What are the hostel charges at BITS Pilani?", "AIIMS ki fees kitni hai?"]) {
    const out = namedFeeFallback(q, "en");
    assert.ok(out, q);
    assert.equal(out.sources.length, 0, q);
    assert.doesNotMatch(out.message, /https?:/u, q);
    assert.match(out.message, /official website/u, q);
  }
});

test("no reply for an ask that is not about a fee, names no college, or names an employer", () => {
  for (const q of [
    "IIT mein admission kaise milta hai?",
    "Sydney ke rehne ka kharch kitna hai?",
    "Engineering college ki fees kitni hoti hai?",
    "Infosys mein salary kitni hai?",
    "Google ki fees kitni hai?",
    // Review, 10 Dec: lower-case "nit" is a word; coaching, exam, after-college, worth-it and city-living asks are not the college's own fee.
    "Is it nit picking to ask the cost of a hostel?",
    "IIT JEE ki taiyari ka kharch kitna hai?",
    "Allen coaching fee for IIT JEE",
    "Resonance ki fees IIT JEE ke liye kitni hai?",
    "IIT ke baad MBA ka kharch",
    "Infosys ka training cost IIT graduates ke liye",
    "Is IIT worth the cost?",
    "cost of living in Manipal city",
    "Manipal mein rehne ka kharch kitna hai?",
  ]) assert.equal(namedFeeFallback(q, "hi-Latn"), undefined, q);
});

test("the name in the reply: campus only as a Title-case word, plural and Devanagari names read plainly, the wording pinned", () => {
  const name = (q: string, lang: "en" | "hi-Latn" | "hi") => namedFeeFallback(q, lang)?.message.split(" ").slice(0, 6).join(" ") ?? "";
  assert.match(name("IIT Please tell fees", "en"), /for IIT's fees/u);
  assert.match(name("IIT ISM ki fees kitni hai", "hi-Latn"), /^IIT ki fees/u);
  assert.match(name("NITs ki fees kitni hai?", "hi-Latn"), /^NIT ki fees/u);
  assert.match(name("आईआईटी की फीस कितनी है?", "en"), /for IIT's fees/u);
  assert.match(name("आईआईटी की फीस कितनी है?", "hi"), /^आईआईटी की फीस/u);
  // A student's own name before the college never reaches the reply.
  assert.doesNotMatch(namedFeeFallback("Mera naam Rahul hai, IIT Delhi ki fees kitni hai?", "hi-Latn")?.message ?? "", /Rahul/u);
  assert.equal(namedFeeFallback("IIT Delhi ki fees kitni hai?", "hi-Latn")?.message,
    "IIT Delhi ki fees ka pakka aankda yahan nahi diya ja sakta: yeh saal, course aur category ke hisaab se badalti hai, aur yahan koi rakam sirf official source ke saath di jaati hai. Abhi ki fees, hostel aur mess charges ke saath, institute ki official website par milegi, aam taur par Fees ya Admissions section mein.\n\nParticipating IIT, NIT aur IIIT ki B.Tech aur B.Arch seats JoSAA counselling se milti hain; uski official site: https://josaa.nic.in/");
});

function world(web: { text: string; sources: { url: string; title: string }[] }, modelText: string, mask: (q: string) => string = (q) => q, modelDown = false, counts: string[] = [], screenDown = false) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: mask(q), reason: "study_question", tools: [] } as T;
    },
  };
  const grounding = new MockGroundedAnswerer(async () => web);
  const provider = { kind: "mock", model: "m", generate: async <T,>(): Promise<T> => { if (modelDown) throw new Error("model down"); return ({ answer: modelText, inScope: true }) as T; } } as LlmProvider;
  const d = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async (kind: string) => { counts.push(kind); },
    grounding, guestPrivacyJudge: { provider: judge },
    ...(screenDown ? { safetyScreen: { provider: { kind: "mock", model: "screen", generate: async () => { throw new Error("screen down"); } }, anonymous: "no_source", timeoutMs: 2_000 } } : {}),
  } as unknown as StudentGraphDeps;
  return (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never);
}

test("the live IIT hostel turn: an unsourced range is removed and the fixed reply goes out instead of 'no reliable answer'", async () => {
  const run = world(
    { text: "IIT hostel ka kharch aam taur par 10,000 to 25,000 rupees per semester hota hai, jo ki college, city aur facilities ke hisaab se alag ho sakta hai.", sources: [] },
    "IIT hostel ka kharch aam taur par 10,000 to 25,000 rupees per semester hota hai.",
  );
  const out = await run("IIT hostel ka kharch kitna hota hai?");
  const m = out.response.message ?? "";
  assert.ok(m.includes(JOSAA_SITE), m);
  assert.doesNotMatch(m, /10,000|25,000/u, m);
  assert.doesNotMatch(m, /bharosemand jawab abhi mere paas nahi/u, m);
  assert.ok((out.response.sources ?? []).some((s: { url?: string }) => s.url === JOSAA_URL), JSON.stringify(out.response.sources));
});

test("negative: a sourced answer from the official site with an amount and a year is kept as it is", async () => {
  const text = "IIT Delhi ki 2025-26 B.Tech fees ₹2,28,650 per semester hai, institute ke official fee page ke hisaab se. Hostel charges alag se lagte hain.";
  const run = world({ text, sources: [{ url: "https://home.iitd.ac.in/fees.php", title: "iitd.ac.in" }] }, text);
  const out = await run("IIT Delhi ki fees kitni hai?");
  assert.doesNotMatch(out.response.message ?? "", /pakka aankda yahan nahi/u);
  assert.ok(!(out.response.sources ?? []).some((s: { url?: string }) => s.url === JOSAA_URL));
});

test("negative: a sourced answer with no amount for a named college is kept as it is", async () => {
  const text = "IIT ke hostel ki fees har IIT ki apni website par Fees section mein di hoti hai, aur yeh har saal badal sakti hai. Admission ke samay institute poori fee list deta hai.";
  const run = world({ text, sources: [{ url: "https://www.iitd.ac.in/fees", title: "iitd.ac.in" }] }, text);
  const out = await run("IIT hostel ka kharch kitna hota hai?");
  assert.match(out.response.message ?? "", /Fees section/u);
  assert.ok((out.response.sources ?? []).some((s: { url?: string }) => s.url === "https://www.iitd.ac.in/fees"));
});

test("review 2: Hindi city names that hold बाद still get the reply; बाद as its own word still blocks it", () => {
  for (const q of ["आईआईटी हैदराबाद की फीस कितनी है?", "आईआईएम अहमदाबाद की फीस कितनी है?", "IIM अहमदाबाद की फीस"]) assert.ok(namedFeeFallback(q, "hi"), q);
  assert.equal(namedFeeFallback("आईआईटी के बाद की फीस", "hi"), undefined);
});

test("review 2: the JoSAA line only for an IIT, NIT or IIIT that the question names first, and never for a PG ask", () => {
  for (const q of ["IIT Madras M.Tech fees", "IIT Madras fees for PhD", "What is the MBA fee at IIT Delhi?"]) {
    const out = namedFeeFallback(q, "en");
    assert.ok(out, q);
    assert.equal(out.sources.length, 0, q);
    assert.doesNotMatch(out.message, /josaa/iu, q);
  }
  assert.ok(namedFeeFallback("IIT Bombay B.Tech fees kitni hai?", "hi-Latn")?.message.includes(JOSAA_URL));
});

test("review 2: two different colleges are a comparison and get no fixed reply; the same college twice still does", () => {
  for (const q of ["VIT fees vs IIT fees", "Manipal fees vs NIT", "IIT ya BITS, kiski fees kam hai?"]) assert.equal(namedFeeFallback(q, "en"), undefined, q);
  assert.ok(namedFeeFallback("IIT ki fees aur IIT ka hostel kharch kitna hai?", "hi-Latn"));
});

// Live 26c4bad6 (10 Dec, 11:45 UTC): "IIT ki hostel fees kitni hai?" was answered with a generic "50,000 to 1,50,000 per year" range and the
// estimate line, with no source at all. goal-66 (bucket B): when one college is named and the reply still holds an amount but no source, the
// fixed official-page reply goes out instead. An official sourced amount and a sourced reply with no amount stay (tests above).
test("follow-up: an unsourced range for one named college is replaced by the official-page reply", async () => {
  for (const q of ["IIT ki hostel fees kitni hai?", "IIT Bombay hostel fees kitni hai?", "What is the hostel fee at NIT Trichy?"]) {
    const range = "IIT hostel fees aam taur par ₹50,000 se ₹1,50,000 per year hoti hai, campus aur room type ke hisaab se.";
    const run = world({ text: range, sources: [] }, range);
    const out = await run(q);
    const m = out.response.message ?? "";
    assert.ok(m.includes(JOSAA_SITE), `${q}: ${m}`);
    assert.doesNotMatch(m.replace(JOSAA_URL, ""), /50,000|1,50,000|₹/u, `${q}: ${m}`);
    const urls = (out.response.sources ?? []).map((s: { url?: string }) => s.url ?? "");
    assert.ok(urls.includes(JOSAA_URL), q);
    // The JoSAA reply with its link is an answered turn (same as the route-level reply).
    assert.equal(out.response.state, "ok", q);
    // Only JoSAA and the site's own tool pages; no other web page.
    assert.deepEqual(urls.filter((u) => u !== JOSAA_URL && !u.startsWith("https://dev-new.vidysea.com/")), [], q);
  }
});

test("follow-up: another named college with an unsourced range gets the no-link reply", async () => {
  const range = "Amity ki fees aam taur par ₹1,50,000 se ₹3,00,000 per year hoti hai.";
  const out = await world({ text: range, sources: [] }, range)("Amity ki fees kitni hai?");
  const m = out.response.message ?? "";
  assert.match(m, /official website/u, m);
  assert.doesNotMatch(m, /1,50,000|3,00,000|₹/u, m);
  assert.equal(out.response.state, "no_sourced_answer");
});

test("follow-up negative: an unsourced range with no named college is not replaced", async () => {
  const range = "Engineering college hostel fees aam taur par ₹50,000 se ₹1,50,000 per year hoti hai.";
  const out = await world({ text: range, sources: [] }, range)("Engineering college ki hostel fees kitni hoti hai?");
  assert.doesNotMatch(out.response.message ?? "", /pakka aankda yahan nahi|official website/u);
});

// Review (10 Dec): the live cause was the masker turning "IIT" into [NAME]; the check reads the typed question, so it still holds.
test("follow-up: with IIT masked as [NAME] the JoSAA reply still goes out, with its web source", async () => {
  const range = "[NAME] hostel fees aam taur par ₹50,000 se ₹1,50,000 per year hoti hai.";
  const out = await world({ text: range, sources: [] }, range, (q) => q.replace(/\bIIT\b/u, "[NAME]"))("IIT ki hostel fees kitni hai?");
  const m = out.response.message ?? "";
  assert.ok(m.includes(JOSAA_SITE), m);
  assert.match(m, /^IIT ki fees/u, m);
  assert.doesNotMatch(m, /\[NAME\]|50,000/u, m);
  // An official fixed reply with its link is an answered turn (B1-4 precedent).
  assert.equal(out.response.state, "ok");
  assert.equal(out.response.answerBasis, "web");
});

test("follow-up: a turn that ended in the no-answer line gets the fee reply; an unnamed-college one keeps the line", async () => {
  const masked = (q: string) => q.replace(/\bIIT\b/u, "[NAME]");
  const counts: string[] = [];
  const out = await world({ text: "", sources: [] }, "", masked, true, counts)("IIT ki hostel fees kitni hai?");
  assert.ok((out.response.message ?? "").includes(JOSAA_SITE), out.response.message);
  // B1-4 precedent: answered state, and the no_answer count noAnswer already wrote stays (no second, "answered" count).
  assert.equal(out.response.state, "ok");
  assert.deepEqual(counts.filter((c) => c === "answered" || c === "no_answer"), ["no_answer"]);
  const plain = await world({ text: "", sources: [] }, "", (q) => q, true)("Engineering college ki hostel fees kitni hoti hai?");
  assert.doesNotMatch(plain.response.message ?? "", /josaa|pakka aankda/iu);
});

test("follow-up negative: a stress turn about a named college's fee is never replaced", async () => {
  const range = "IIT hostel fees aam taur par ₹50,000 se ₹1,50,000 per year hoti hai.";
  // IIT masked, so the route-level reply cannot fire and only the finish-node check could replace the reply.
  const out = await world({ text: range, sources: [] }, range, (q) => q.replace(/\bIIT\b/u, "[NAME]"))("I am very stressed, what is the IIT hostel fee?");
  assert.ok(!(out.response.message ?? "").includes(JOSAA_SITE), out.response.message);
  assert.doesNotMatch(out.response.message ?? "", /confirmed figure|pakka aankda/u);
});

test("follow-up negative: a guest no-source screen outage keeps its plain refusal (never screened, so never replaced)", async () => {
  const range = "IIT hostel fees aam taur par ₹50,000 se ₹1,50,000 per year hoti hai.";
  const out = await world({ text: range, sources: [] }, range, (q) => q, false, [], true)("IIT ki hostel fees kitni hai?");
  const m = out.response.message ?? "";
  assert.ok(!m.includes(JOSAA_SITE), m);
  assert.doesNotMatch(m, /pakka aankda|50,000/u, m);
});

// goal-66 bucket B (c), 10 Dec: the live thin reply "IIT Bombay ki exact hostel fee institute khud publish karta hai." had no amount and
// linked only the site's own tool pages. A one-college fee ask whose reply has no amount and no official link also gets the official-page reply.
test("bucket B (c): a thin reply with no amount and only site tool pages gets the official-page reply", async () => {
  const thin = "IIT Bombay ki exact hostel fee institute khud publish karta hai.";
  const out = await world({ text: thin, sources: [] }, thin)("IIT Bombay hostel fees kitni hai?");
  const m = out.response.message ?? "";
  assert.ok(m.includes(JOSAA_SITE), m);
  const urls = (out.response.sources ?? []).map((s: { url?: string }) => s.url ?? "");
  assert.ok(urls.includes(JOSAA_URL), JSON.stringify(urls));
  assert.equal(out.response.state, "ok");
});

test("bucket B (c) negative: a thin reply for a question with no named college is kept", async () => {
  const thin = "Hostel fee har college khud publish karta hai.";
  const out = await world({ text: thin, sources: [] }, thin)("Engineering college ki hostel fees kitni hoti hai?");
  assert.doesNotMatch(out.response.message ?? "", /josaa|pakka aankda|official website/iu);
});

// Review (10 Dec): a longer guidance reply with only tool pages (hostel life, admission, scholarship) is kept; only a thin fee line is replaced.
test("bucket B (c) review: a guidance reply with no amount and only tool pages is kept", async () => {
  const cases: [string, string][] = [
    ["How is hostel life at IIT Bombay?", "IIT Bombay ke hostels campus ke andar hain. Rooms zyadatar shared hote hain aur mess har hostel mein alag hai. Fees ke liye institute ki site dekhein."],
    ["IIT Delhi mein admission kaise milega aur fees bhi batao", "IIT Delhi mein B.Tech admission JEE Advanced rank aur JoSAA counselling se hota hai. Pehle JEE Main clear karna hota hai."],
  ];
  for (const [q, reply] of cases) {
    const out = await world({ text: reply, sources: [] }, reply)(q);
    const m = out.response.message ?? "";
    assert.ok(m.startsWith(reply.slice(0, 30)), `${q}: ${m}`);
    assert.doesNotMatch(m, /josaa\.nic\.in|pakka aankda/iu, `${q}: ${m}`);
  }
});

// goal-66 (10 Dec, live 3d9a7f66): "IIT Bombay ki exact hostel fee kitni hai?" got "IIT ki fees" because the route-level fee reply read the
// guest-masked question ("IIT [CITY] ..."). Locally the finish block already rebuilds it from the typed question, so this is a guard that a
// masked campus is named again from the typed text and a masked person's name never is; the live path is still to be traced from the turn log.
test("077 batch: with the campus masked for a guest, the fee reply still names IIT Bombay; a masked person's name never appears", async () => {
  // The early no-answer reply would read "IIT [CITY]"; it is skipped on a masked turn and the finish node reads the typed text.
  const out = await world({ text: "", sources: [] }, "", (q) => q.replace(/\bBombay\b/u, "[CITY]"), true)("IIT Bombay ki exact hostel fee kitni hai?");
  const m = out.response.message ?? "";
  assert.match(m, /^IIT Bombay ki fees/u, m);
  assert.ok(m.includes(JOSAA_SITE), m);
  assert.doesNotMatch(m, /\[CITY\]|\[NAME\]/u, m);
  const named = await world({ text: "", sources: [] }, "", (q) => q.replace(/\bRahul\b/u, "[NAME]"), true)("IIT Rahul ki hostel fees kitni hai?");
  const n = named.response.message ?? "";
  assert.ok(n.includes(JOSAA_SITE), n);
  assert.doesNotMatch(n, /Rahul|\[NAME\]/u, n);
});
