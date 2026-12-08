// Fix item 1 (8 Dec, run-8dec-live-a35cc9a3 grades): money figures with no official, dated source. The no-source prompt states no amount, the
// grounded prompt takes amounts from official pages only, the model is told the curated figure for Germany, the UK and Canada even when the
// question asks no amount, and a reply that names an amount anyway gets the official line and its source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { GUEST_PRIVACY_JUDGE_SKILL, guidanceHint, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { figureForReply, fundsHint } from "../src/tools/catalog.js";
import { GENERAL_GUIDANCE_PROMPT, GROUNDED_GUIDANCE_PROMPT, NO_UNSOURCED_FIGURES_LINE, GROUNDED_FIGURES_LINE } from "../src/student/lang.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

const CA_URL = "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html";
const DE_URL = "https://india.diplo.de/in-en/service/2756350-2756350";

test("fix 1: the no-source prompt no longer invites figures and forbids unsourced amounts; the grounded prompt wants official, dated amounts", () => {
  assert.ok(!/Typical figures/u.test(GENERAL_GUIDANCE_PROMPT), "the old invitation is gone");
  assert.ok(!/Typical figures/u.test(GROUNDED_GUIDANCE_PROMPT));
  assert.ok(GENERAL_GUIDANCE_PROMPT.includes(NO_UNSOURCED_FIGURES_LINE));
  assert.ok(GROUNDED_GUIDANCE_PROMPT.includes(GROUNDED_FIGURES_LINE));
  assert.match(NO_UNSOURCED_FIGURES_LINE, /salary[\s\S]*interest rate[\s\S]*publicEvidence[\s\S]*Official figure to use/u);
  assert.match(GROUNDED_FIGURES_LINE, /official source[\s\S]*year or date[\s\S]*consultancy, blog or forum/u);
});

test("fix 1: fundsHint gives the curated figure for Germany, the UK and Canada when the question asks no amount", () => {
  assert.match(fundsHint("germany", "i want btech from germany"), /€11,904/u);
  assert.match(fundsHint("canada", "कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?"), /CAN\$23,448/u);
  assert.match(fundsHint("uk", "UK student visa documents"), /£1,570/u);
  assert.match(guidanceHint("कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?"), /specifically for Canada[\s\S]*CAN\$23,448/u);
  // silent: an amount ask (figureHint speaks), tuition only, distress, Quebec, a place with no curated figure
  for (const [d, q] of [["germany", "How much is the blocked account for Germany?"], ["germany", "Germany tuition fees for MS"], ["canada", "Canada jaane ka soch ke bahut tension ho rahi hai"],
    ["canada", "study in Quebec Canada"], ["australia", "study in Australia"]] as const) assert.equal(fundsHint(d, q), "", q);
});

test("fix 1: figureForReply catches an amount the reply volunteers for the curated place (PL-G-061, PL-G-071)", () => {
  assert.equal(figureForReply("कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?", "आपको जीआईसी में लगभग 20,635 कैनेडियन डॉलर जमा करने होंगे।")?.id, "ca_living_funds");
  assert.equal(figureForReply("i want btech from germany", "You will need a blocked account of about €11,208 for the visa.")?.id, "de_blocked_account");
  assert.equal(figureForReply("Canada GIC kitna hai", "")?.id, "ca_living_funds", "the asked case still works with an empty reply");
  // none: no amount in the reply, no funds topic, two places, a tuition-only ask, a distress ask, a place with no curated figure
  for (const [q, r] of [["i want btech from germany", "B.Tech in Germany is taught mostly in German; you need a blocked account for the visa."],
    ["i want btech from germany", "Courses take 3.5 years; many public universities charge only a semester fee of €300."],
    ["Germany vs Canada for btech", "A blocked account of €11,904 is needed."], ["Germany tuition fees for MS", "Funds: tuition is about €1,500 a semester."],
    ["Germany jaane ka soch ke tension ho rahi hai", "A blocked account of €11,904 is needed."], ["study in Australia", "You need living funds of AUD 29,710."]] as const) {
    assert.equal(figureForReply(q, r), undefined, `${q} -> ${r}`);
  }
});

function guest(answer: string) {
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
    provider: new MockProvider({ responses: { "kb-general-guidance": { answer } as never } }), skillsDir: SKILLS_DIR, speakers: SPEAKERS,
    now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined,
    careerLibrary: { search: async () => ({ rows: [] }), categories: async () => ({ rows: [] }) } as never,
    grounding: new MockGroundedAnswerer(async () => ({ text: answer, sources: [] })),
    guestPrivacyJudge: { provider: judge }, safetyScreen: { provider: screen, anonymous: "no_source", timeoutMs: 2_000 },
  };
  return (text: string, partner = "pathlynks-preprod") => runStudentTurn(d, { mode: "anonymous", text, publicPartner: partner } as never);
}

test("fix 1 graph: a reply that volunteers a Canada GIC amount gets the official Canada.ca line and source", async () => {
  const out = await guest("आपको जीआईसी में लगभग 20,635 कैनेडियन डॉलर जमा करने होंगे और वीज़ा के लिए ऑफ़र लेटर चाहिए।")("कनाडा के स्टूडेंट वीज़ा के लिए क्या चाहिए?", "vidysea-dev");
  assert.equal(out.response.state, "ok", out.response.message);
  assert.match(out.response.message ?? "", /CAN\$23,448/u);
  assert.ok(out.response.sources.some((x) => x.url === CA_URL), JSON.stringify(out.response.sources));
});

test("fix 1 graph: a Germany B.Tech reply that names a blocked-account amount gets the official line; one with no amount does not", async () => {
  const withAmt = await guest("B.Tech in Germany is mostly in German. For the visa you need a blocked account of about €11,208.")("i want btech from germany");
  assert.match(withAmt.response.message ?? "", /€11,904/u);
  assert.ok(withAmt.response.sources.some((x) => x.url === DE_URL));
  const noAmt = await guest("B.Tech in Germany is mostly taught in German, so most students pick English-taught B.Sc. courses.")("i want btech from germany");
  assert.ok(!(noAmt.response.message ?? "").includes("11,904"), noAmt.response.message);
});

test("fix 1 review: amounts written after the number (EUR, GBP) and in lakh are caught", () => {
  assert.equal(figureForReply("i want btech from germany", "You need about 11,208 EUR in a blocked account.")?.id, "de_blocked_account");
  assert.equal(figureForReply("UK me masters karna hai", "Visa ke liye 1,334 GBP living costs har mahine dikhane hote hain.")?.id, "uk_living_funds");
  assert.equal(figureForReply("Canada study visa process", "Proof of funds ke liye lagbhag 13 lakh rupaye dikhane padte hain.")?.id, "ca_living_funds");
});

test("fix 1 review: a salary, wage, scholarship, loan or tuition amount next to a loose money word does not trigger the funds line", () => {
  for (const [q, r] of [["Germany scholarships for Indians", "DAAD gives €934 a month. Check funds."], ["MBA in UK", "Salary after MBA is £60,000; maintenance funds required."],
    ["Germany part time job", "You can earn €12.82 per hour; plan your funds."], ["UK universities for computer science", "Tuition is about £9,250 a year, and you should plan for living costs too."],
    ["Germany universities for btech", "Most charge €300 per semester; scholarship funds are limited."], ["education loan for UK", "Loans go up to ₹40 lakh; you may need to show funds."],
    ["Canada study permit salary after", "Salary is about CAD 60,000; you need proof of funds for the permit."], ["London universities", "Maintenance staff earn £12 per hour."]] as const) {
    assert.equal(figureForReply(q, r), undefined, `${q} -> ${r}`);
  }
});

test("fix 1 review graph: a stress turn about Canada whose reply names a GIC amount gets no figure line", async () => {
  const out = await guest("Ghabraiye mat. Canada ke liye GIC mein lagbhag 20,635 CAD lagte hain.")("Canada jaane ka soch ke tension ho rahi hai", "vidysea-dev");
  assert.ok(!(out.response.message ?? "").includes("23,448"), out.response.message);
  assert.ok(!out.response.sources.some((x) => x.url === CA_URL));
});

test("fix 1 review cycle 2: a qualifier after the amount, Hindi scholarship words and 'canadian dollars'", () => {
  for (const [q, r] of [["germany study", "Blocked account required. DAAD स्कॉलरशिप 934 यूरो देती है।"], ["germany study", "Blocked account required. A 3000 euro scholarship may be available."],
    ["germany study", "Blocked account required. Private universities charge 5000 euros a year in tuition."], ["germany study", "Blocked account required. A 150 euro semester contribution is due."],
    ["germany study", "A blocked account is needed; part-time pays 12 euros per hour (about 450 euros a month)."], ["germany study", "A blocked account is required. A student job can pay €538 a month."]] as const) {
    assert.equal(figureForReply(q, r), undefined, r);
  }
  assert.equal(figureForReply("Canada study visa", "GIC ke liye 20,635 canadian dollars chahiye.")?.id, "ca_living_funds");
  assert.equal(figureForReply("UK me padhai", "रहने के खर्च के लिए £1,334 हर महीने दिखाने होते हैं।")?.id, "uk_living_funds", "a monthly funds amount still counts");
});
