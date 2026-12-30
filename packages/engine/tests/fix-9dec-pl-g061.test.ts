// PL-G-061 (9 Dec, live on b4374f45): "कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?" was answered with "जीवनयापन हेतु सालाना CAN$23,448" and no
// check date; figureForReply did not read "जीवनयापन" as a funds word, so only the official source was added, not the dated official line (R2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const REDIRECT = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc";
const BLOGS = [{ title: "immibuddy.com", url: REDIRECT }, { title: "studyu.org", url: `${REDIRECT}2` }];

function guest(answer: string, sources: { url: string; title: string }[]) {
  const judge: LlmProvider = {
    kind: "mock", model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const q = (req.input as { question: string }).question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
      return { verdict: "general", masked: q, reason: "study_question", tools: [] } as T;
    },
  };
  const screen: LlmProvider = { kind: "mock", model: "screen-fake", generate: async <T,>(): Promise<T> => ({ severity: "none", likelyBenign: true, rationale: "test" }) as T };
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }),
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer: "" } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: answer, sources })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner: "pathlynks-preprod" } as never);
}

const LIVE_REPLY = "कनाडा के स्टडी परमिट के लिए एक वैधानिक संस्थान से स्वीकृति पत्र, प्रोविंशियल अटेस्टेशन लेटर, पहले साल की ट्यूशन फीस, यात्रा खर्च और क्यूबेक के अलावा अन्य प्रांतों के लिए जीवनयापन हेतु सालाना CAN$23,448 दिखाने पड़ते हैं। इसके साथ वैध पासपोर्ट और वित्तीय दस्तावेजों की भी आवश्यकता होती है।";

test("PL-G-061: the official CAN$ amount in a Hindi visa answer carries its check date and the official source", async () => {
  const out = await guest(LIVE_REPLY, BLOGS)("कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?");
  const m = out.response.message ?? "";
  assert.match(m, /CAN\$23,448/u, m);
  assert.match(m, /7 दिसंबर 2026 को जाँचा/u, m);
  assert.ok(out.response.sources.some((s) => /canada\.ca/.test(s.url ?? "")), JSON.stringify(out.response.sources));
});

test("PL-G-061: the same in English with a funds word the reply check does not list", async () => {
  const out = await guest("For a Canadian study permit you need an acceptance letter, a provincial attestation letter and first-year tuition. For upkeep outside Quebec you show CAN$23,448 a year.", BLOGS)("What do I need for a Canada student visa?");
  assert.match(out.response.message ?? "", /checked 7 Dec 2026/u, out.response.message);
});

test("PL-G-061: an answer with no curated amount gets no figure line", async () => {
  const out = await guest("For a Canadian study permit you need an acceptance letter, a provincial attestation letter and proof that you can pay tuition.", BLOGS)("What do I need for a Canada student visa?");
  const m = out.response.message ?? "";
  assert.ok(!/23,448/.test(m), m);
  assert.ok(!/Official figure/.test(m), m);
});

test("PL-G-061: a tuition amount that is not the curated figure gets no figure line", async () => {
  const out = await guest("Tuition at Canadian colleges is about CAN$25,000 a year.", BLOGS)("Canada student visa ke liye kya chahiye?");
  assert.ok(!/Official figure|23,448/.test(out.response.message ?? ""), out.response.message);
});

// Review (9 Dec): the repeated-amount path keeps figureForReply's exclusions, needs the question's own place, and skips an amount a fee,
// tuition or scholarship word introduces.
import { figureRepeatedIn } from "../src/tools/catalog.js";
test("PL-G-061 review: a scholarship or tuition use of the same amount, another place, or Quebec gets no living-funds figure", () => {
  assert.equal(figureRepeatedIn("कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?", LIVE_REPLY)?.id, "ca_living_funds");
  assert.equal(figureRepeatedIn("Canada scholarship kaise milti hai?", "Scholarship in Canada: CAN$23,448 a year is offered to some students."), undefined);
  assert.equal(figureRepeatedIn("What do I need for a Canada student visa?", "First-year tuition is CAN$23,448 at some colleges."), undefined);
  assert.equal(figureRepeatedIn("What do I need for a Germany student visa?", "In Canada students show CAN$23,448 a year for living."), undefined);
  assert.equal(figureRepeatedIn("What do I need for a Quebec study permit in Canada?", "Outside Quebec students show CAN$23,448 a year."), undefined);
  assert.equal(figureRepeatedIn("Canada visa ke liye kya chahiye?", "Students show CAN$23,448 a year; in the UK it is £1,203 a month."), undefined);
});

test("PL-G-061 review (graph): a scholarship answer repeating the amount gets no living-funds line", async () => {
  const out = await guest("Scholarships in Canada vary. Some awards give CAN$23,448 a year as a scholarship to top students.", BLOGS)("Canada scholarship kaise milti hai?");
  assert.ok(!/canada\.ca\/en\/immigration/.test(out.response.message ?? ""), out.response.message);
});

// Live re-check on 195a7458 (9 Dec): the web answer also showed canada.ca, so the "web sources only, none official" gate skipped the line.
const LIVE_195 = "कनाडा के स्टूडेंट वीज़ा के लिए आपके पास किसी मान्यता प्राप्त संस्थान का लेटर ऑफ़ एक्सेप्टेंस, प्रोविंशियल अटेस्टेशन लेटर, वैध पासपोर्ट, और ट्यूशन फ़ीस व यात्रा खर्चे के अलावा जीवन-निर्वाह के लिए एक साल के न्यूनतम CAN$23,448 दिखाने होंगे।";
const WITH_OFFICIAL = [
  { title: "immibuddy.com", url: "https://immibuddy.com/guides/study-permit-document-checklist" },
  { title: "canada.ca", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html" },
];

test("PL-G-061 re-check: the dated line is added when an official page is among the web sources too", async () => {
  const out = await guest(LIVE_195, WITH_OFFICIAL)("कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?");
  const m = out.response.message ?? "";
  assert.match(m, /CAN\$23,448/u, m);
  assert.match(m, /7 दिसंबर 2026 को जाँचा/u, m);
  assert.equal((m.match(/7 दिसंबर 2026 को जाँचा/gu) ?? []).length, 1, m);
});

// Live re-check on 06aaeaf1 (rev 00134, 9 Dec): "...CAN$23,448 दिखाने होते हैं, जिसमें ट्यूशन फीस ... अलग से" names tuition after a comma, as
// what comes on top; the tail check read it as a tuition amount and skipped the dated line. A comma now ends the tail scan.
const LIVE_06A = "कनाडा के स्टूडेंट वीज़ा के लिए मुख्य रूप से डेजिग्नेटेड लर्निंग इंस्टीट्यूशन (DLI) का एडमिशन लेटर, प्रोविंशियल अटेस्टेशन लेटर (PAL), पासपोर्ट, फंड्स का प्रमाण और इंग्लिश या फ्रेंच भाषा की परीक्षा का स्कोर चाहिए। इसके अलावा, क्यूबेक के अलावा अन्य प्रांतों के लिए 1 सितंबर 2026 या उसके बाद आवेदन करने पर, एक अकेले छात्र को रहने के खर्च के लिए प्रति वर्ष CAN$23,448 दिखाने होते हैं, जिसमें ट्यूशन फीस और यात्रा का खर्च अलग से शामिल होता है।";
test("PL-G-061 re-check 2: tuition named after a comma (as extra) does not skip the dated line", async () => {
  const out = await guest(LIVE_06A, [{ title: "bridgepointlaw.ca", url: "https://bridgepointlaw.ca/canadian-study-permit-guide/" }, WITH_OFFICIAL[1]!])("कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?");
  const m = out.response.message ?? "";
  assert.equal((m.match(/7 दिसंबर 2026 को जाँचा/gu) ?? []).length, 1, m);
});

test("PL-G-061 re-check 2: an amount that is itself tuition is still no funds figure", () => {
  for (const r of ["Tuition is about CAN$23,448 a year at most colleges.", "You pay CAN$23,448 tuition a year.", "कनाडा में CAN$23,448 ट्यूशन फीस लगती है।"]) {
    assert.equal(figureRepeatedIn("What do I need for a Canada study visa?", r), undefined, r);
  }
});

// G8 (15 Dec, live 1688f099, Vidysea dev signed-in): the curated Canada.ca figure page was appended after the web sources, so a
// consultancy page showed first. A curated official page now stands before the first non-official web source.
test("G8: the curated official figure page is listed before the blog web sources", async () => {
  const out = await guest("For a Canadian study permit you need an acceptance letter and first-year tuition. For upkeep outside Quebec you show CAN$23,448 a year.", BLOGS)("What do I need for a Canada student visa?");
  const urls = out.response.sources.map((s) => s.url ?? "");
  const official = urls.findIndex((u) => /canada\.ca/.test(u));
  const blog = urls.findIndex((u) => u.startsWith(REDIRECT));
  assert.ok(official >= 0, JSON.stringify(urls));
  assert.ok(blog === -1 || official < blog, JSON.stringify(urls)); // 30 Dec (w19): beside the checked page a blog is no longer shown at all (was: shown, after it)
});

test("G8 review: the curated work-rule page is listed before the blog web sources", async () => {
  const out = await guest("Students in Canada can usually work up to 24 hours a week off campus during term.", BLOGS)("Can I work while studying in Canada?");
  const urls = out.response.sources.map((s) => s.url ?? "");
  const official = urls.findIndex((u) => /canada\.ca/.test(u));
  const blog = urls.findIndex((u) => u.startsWith(REDIRECT));
  assert.ok(official >= 0, JSON.stringify(urls));
  assert.ok(blog === -1 || official < blog, JSON.stringify(urls)); // 30 Dec (w19): beside the checked page a blog is no longer shown at all (was: shown, after it)
});
