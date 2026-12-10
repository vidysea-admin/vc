// Live check 10 Dec (dev-new after 9d111aad): "IIT hostel ka kharch kitna hota hai?" got "no reliable answer". The web answer held a rupee
// range with no source (or only a college-listing site), and a named college's own fee is never shown without its official source, so the
// guard removed the range and nothing was left. goal-66's rule: when the figure can't be sourced, say so and point to the official page.
// The turn now gets a fixed reply: no confirmed figure, check the institute's own site; for IITs, NITs and IIITs the official JoSAA site.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { namedFeeFallback, JOSAA_URL } from "../src/tools/catalog.js";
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

function world(web: { text: string; sources: { url: string; title: string }[] }, modelText: string) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const grounding = new MockGroundedAnswerer(async () => web);
  const provider = { kind: "mock", model: "m", generate: async <T,>(): Promise<T> => ({ answer: modelText, inScope: true }) as T } as LlmProvider;
  const d = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    grounding, guestPrivacyJudge: { provider: judge },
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
  assert.ok(m.includes(JOSAA_URL), m);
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
