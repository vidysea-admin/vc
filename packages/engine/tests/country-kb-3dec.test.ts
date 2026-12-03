/**
 * Vidysea retest 00065 (3 Dec, VC-81): "What is the monthly cost of living for a student in Canada?" was answered from India cost pages and a UK
 * visa ask from studyinindia.gov.in: library hits were never checked against the one destination the question named.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer } from "@vc/providers";
import { hitFitsDestination, runStudentTurn, singleDestination } from "../src/student/graph.js";
import { HIT_SEMINAR, NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const judge = {
  model: "j",
  generate: async (req: { input: { question: string } }) => {
    const q = req.input.question.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length);
    return { verdict: "general", masked: q, reason: "study_question" };
  },
};

function run(question: string) {
  const kb = fakeKb({ search: { status: "ok", hits: [HIT_SEMINAR], dropped: 0 }, anonymous: true });
  const grounded = new MockGroundedAnswerer(async () => ({ text: "Grounded answer for the asked country.", sources: [{ url: "https://www.canada.ca/x", title: "Canada" }] }));
  const d = {
    kb, provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: grounded, guestPrivacyJudge: { provider: judge },
  };
  return { grounded, out: runStudentTurn(d as never, { mode: "anonymous", publicPartner: "vidysea-dev", text: question } as never) };
}

test("a one-destination question is not answered from library hits about another country; the web answer gets the country hint", async () => {
  const { grounded, out } = run("What is the tuition for public universities in Canada?");
  const o = await out;
  assert.equal(grounded.calls.length, 1, "the Germany hit was dropped, so the no-source path ran");
  assert.match(JSON.stringify(grounded.calls[0]), /Canada/u);
  assert.doesNotMatch(o.response.message, /Germany/u);
});

test("a hit that names the asked destination is still used", async () => {
  const { grounded, out } = run("Do public universities in Germany charge tuition?");
  const o = await out;
  assert.equal(o.response.state, "ok");
  assert.equal(grounded.calls.length, 0);
});

test("singleDestination: one place outside India only", () => {
  assert.equal(singleDestination("What is the monthly cost of living for a student in Canada?"), "canada");
  assert.equal(singleDestination("How do I apply for a UK student visa?"), "uk");
  assert.equal(singleDestination("जर्मनी में पढ़ाई का खर्च कितना है?"), "germany");
  assert.equal(singleDestination("Canada vs the US for MS?"), undefined);
  assert.equal(singleDestination("Best engineering colleges in India?"), undefined);
  assert.equal(singleDestination("What is the cost of living for a student?"), undefined);
  // review A (3 Dec)
  assert.equal(singleDestination("Cost of living in the US for students"), "usa");
  assert.equal(singleDestination("Is NZ good for nursing?"), "new zealand");
  assert.equal(singleDestination("Indian students in Germany: part-time work rules?"), "germany");
  assert.equal(singleDestination("Canada or India for MBA?"), undefined);
  assert.equal(singleDestination("कनाडा बनाम भारत"), undefined);
});

test("hitFitsDestination: other places and India-local cost hits drop a hit; India origin, no place and the UK's nations do not", () => {
  assert.equal(hitFitsDestination("Indian students need a study permit before they fly", "canada"), true);
  assert.equal(hitFitsDestination("Rent and food costs for students, in general", "canada"), true);
  assert.equal(hitFitsDestination("England visa rules for students", "uk"), true);
  assert.equal(hitFitsDestination("Study in the U.S. costs more", "canada"), false);
  // vidysea-d6 (3 Dec, 80b3a7c7): an India-local hit (costs "in India", rupee figures) answered "monthly cost of living for a student in Canada".
  assert.equal(hitFitsDestination("Cost of living in India: hostel fees", "canada"), false);
  assert.equal(hitFitsDestination("A student typically spends ₹8,000-15,000 a month on hostel or PG rent", "canada"), false);
  assert.equal(hitFitsDestination("Monthly budget: Rs 15,000 for food and transport", "canada"), false);
  assert.equal(hitFitsDestination("Hostel fees are about 1.2 lakh a year", "canada"), false);
  assert.equal(hitFitsDestination("भारत में छात्रों का मासिक खर्च", "canada"), false);
  // review A: India-side steps with no cost wording still fit
  assert.equal(hitFitsDestination("Visa application centres in India handle biometrics", "canada"), true);
  assert.equal(hitFitsDestination("Many students in India apply early", "canada"), true);
  // an India-origin hit with no local cost figures still fits
  assert.equal(hitFitsDestination("Students from India should start the visa file three months early", "canada"), true);
  // a hit naming the destination keeps working, rupee figures or not
  assert.equal(hitFitsDestination("Canada rent is about ₹60,000 a month for Indian students", "canada"), true);
  assert.equal(hitFitsDestination("Study in Germany seminar: tuition", "canada"), false);
  assert.equal(hitFitsDestination("Germany and Canada compared", "canada"), true);
});

test("signed-in: an /ask answer about another country is not served for a one-destination question", async () => {
  const kb = fakeKb({
    search: { status: "ok", hits: [], dropped: 0 },
    ask: { status: "answered", answer: "In Germany public universities charge no tuition.", citations: { internal: [{ node_id: "n1" }], web: [] }, verdict: "correct", reason: "" } as never,
  });
  const provider = studentProvider();
  const d = { kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined };
  const out = await runStudentTurn(d as never, { mode: "authenticated", auth: { role: "student", studentId: "s-1", tenantId: "t-1" }, threadId: "th-c", turnId: "tu-c", text: "What is the tuition at public universities in Canada?" } as never);
  assert.doesNotMatch(out.response.message, /Germany/u);
  assert.equal(provider.calls.filter((c) => c.skillName === "kb-answer").length, 0, "the Germany /ask answer never became evidence");
});
