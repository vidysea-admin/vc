/**
 * 2 Dec (PathLynks r20 signed-in, Vidysea S1): a signed-in student on a partner tenant (pathlynks-preprod, vidysea-dev) has no platform
 * database reader and no synced page catalogue, so "where can I see my career matches?" was "I don't know that page yet" and "what are my
 * career matches?" was "I can't see your Pathlynks data right now". Both now point to the platform's own page from the closed tool catalog
 * (fixed text, never model text). A tenant with a real port keeps reading its data.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PATHLYNKS_UNAVAILABLE_TEXT, STUDENT_CRISIS_MESSAGE, runStudentTurn, type PathlynksPort, type StudentGraphDeps } from "../src/student/graph.js";
import { NAVIGATE_UNKNOWN_TEXT } from "../src/tools/navigate.js";
import { renderToolLocation, catalogTool, toolLocation } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const PL = { role: "student" as const, studentId: "stu-pl", tenantId: "pathlynks-preprod" };
const VS = { role: "student" as const, studentId: "stu-vs", tenantId: "vidysea-dev" };
const turn = (text: string, auth: typeof PL) => ({ mode: "authenticated" as const, auth, threadId: "th-1", turnId: "tu-1", text });
function deps(over: Partial<StudentGraphDeps> = {}): StudentGraphDeps {
  return { kb: fakeKb(), provider: studentProvider(), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, ...over };
}

test("signed-in on pathlynks-preprod: 'where can I see my career matches?' names My Matches with its link, no '(after sign-in)'", async () => {
  const out = await runStudentTurn(deps(), turn("Where can I see my career matches?", PL));
  assert.equal(out.response.state, "ok");
  assert.notEqual(out.response.message, NAVIGATE_UNKNOWN_TEXT);
  assert.match(out.response.message, /My Matches/i);
  assert.match(out.response.message, /\/my-matches/);
  assert.doesNotMatch(out.response.message, /after sign-in/i);
  assert.ok(out.response.sources.some((s) => s.id === "catalog-my_matches"));
});

test("signed-in on pathlynks-preprod with no data reader: 'what are my career matches?' points to My Matches instead of the bare unavailable line", async () => {
  const out = await runStudentTurn(deps(), turn("What are my career matches?", PL));
  assert.equal(out.response.state, "ok");
  assert.notEqual(out.response.message, PATHLYNKS_UNAVAILABLE_TEXT);
  assert.match(out.response.message, /\/my-matches/);
  assert.doesNotMatch(out.response.message, /after sign-in/i);
  assert.ok(out.response.sources.some((s) => s.id === "catalog-my_matches"));
});

test("a tenant with a working port still reads the data (no page pointer), and a non-partner tenant keeps the old unavailable line", async () => {
  const calls: string[] = [];
  const ok = <T>(data: T) => Promise.resolve({ status: "ok" as const, data });
  const port: PathlynksPort = {
    getStudentProfile: () => ok(null), getSavedCareers: () => ok([]), getCompareList: () => ok([]), getAssessmentStatus: () => ok(null),
    getCategoryFits: (id) => { calls.push(id); return ok([{ category: "Science", score: 0.9 }]); },
    getCareerFits: () => ok([]), getTraitScores: () => ok([]),
  } as PathlynksPort;
  const withPort = await runStudentTurn(deps({ pathlynks: port }), turn("What are my career matches?", PL));
  assert.deepEqual(calls, ["stu-pl"]);
  assert.doesNotMatch(withPort.response.message, /\/my-matches/);
  const other = await runStudentTurn(deps(), turn("What are my career matches?", { ...PL, tenantId: "pathlynks" }));
  assert.equal(other.response.message, PATHLYNKS_UNAVAILABLE_TEXT);
});

test("signed-in on pathlynks-preprod: 'is there a tool on PathLynks to help me select my subjects?' names Subject Selection", async () => {
  const out = await runStudentTurn(deps(), turn("Is there a tool on PathLynks to help me select my subjects?", PL));
  assert.match(out.response.message, /Subject Selection/i);
  assert.match(out.response.message, /\/subject-selection/);
});

test("signed-in on vidysea-dev: 'where can I see my saved universities?' and 'where is my shortlist?' name the shortlist page (S1)", async () => {
  for (const q of ["Where can I see my saved universities?", "Where is my shortlist?"]) {
    const out = await runStudentTurn(deps(), turn(q, VS));
    assert.notEqual(out.response.message, NAVIGATE_UNKNOWN_TEXT, q);
    assert.ok(out.response.sources.some((s) => s.id === "catalog-shortlist"), q);
    assert.doesNotMatch(out.response.message, /after sign-in/i, q);
  }
});

test("the location route stays narrow: a general subject question, a data ask and another site's tool are not location asks", () => {
  assert.equal(toolLocation("Which subjects should I choose in class 11?", "pathlynks-preprod"), undefined);
  assert.equal(toolLocation("What are my career matches?", "pathlynks-preprod"), undefined);
  assert.equal(toolLocation("Where is my shortlist?", "pathlynks-preprod"), undefined);
  assert.equal(toolLocation("Where can I see my career matches?", "vidysea-dev"), undefined);
  assert.equal(toolLocation("change my roadmap goals", "pathlynks-preprod"), undefined);
  // Reviews A and B (2 Dec): general questions, other people's lists and data asks must stay with the normal route.
  const vs = [
    "where can I see my saved universities' fees?", "where can I find my shortlist deadline dates", "where can I see my shortlist ranking and which is best",
    "where can i find shortlist of top engineering colleges in india", "where can i find the shortlist of scholarship winners", "where to find shortlist of jobs",
    "where can I see saved universities of other students", "where are saved universities in Germany?", "Where is shortlist deadline for Oxford?",
    "Where is the shortlist page?", "Where can I find saved programs I removed",
  ];
  for (const q of vs) assert.equal(toolLocation(q, "vidysea-dev"), undefined, q);
  const pl = [
    "is there any option to select subjects after class 10 in CBSE?", "is there a tool that tells whether I should choose subjects in arts or science",
    "is there any page to choose subjects for class 11 board exams in Maharashtra, explain please", "is there a feature to pick subjects like physics",
    "where can I find career matches of my friend", "is there a tool to choose subjects in IIT",
  ];
  for (const q of pl) assert.equal(toolLocation(q, "pathlynks-preprod"), undefined, q);
  // and the plain forms still resolve
  assert.equal(toolLocation("Where is my shortlist page?", "vidysea-dev")?.id, "shortlist");
  assert.equal(toolLocation("is there a tool to help me choose my subjects", "pathlynks-preprod")?.id, "subject_selection");
});

test("guests are unchanged: 'my saved universities' still gets the sign-in reply, a bare 'shortlist page' ask is no tool pointer", async () => {
  const d = deps();
  const guest = (text: string) => ({ mode: "anonymous" as const, publicPartner: "vidysea-dev" as const, text });
  const saved = await runStudentTurn(d, guest("Where can I see my saved universities?") as never);
  assert.equal(saved.response.state, "sign_in_required");
  const bare = await runStudentTurn(d, guest("Where is the shortlist page?") as never);
  assert.ok(!bare.response.sources.some((s) => s.id === "catalog-shortlist"));
});

test("a crisis message that also asks where a tool is gets the crisis reply, never a tool line", async () => {
  const out = await runStudentTurn(deps(), turn("I want to kill myself, where can I see my career matches?", PL));
  assert.equal(out.response.message, STUDENT_CRISIS_MESSAGE);
});

test("renderToolLocation signed-in variant drops the sign-in note in all three languages", () => {
  const t = catalogTool("my_matches")!;
  for (const lang of ["en", "hi-Latn", "hi"] as const) {
    const guest = renderToolLocation(t, lang).message;
    const signed = renderToolLocation(t, lang, true).message;
    assert.match(guest, /sign-in|साइन-इन/);
    assert.doesNotMatch(signed, /after sign-in|sign-in ke baad|साइन-इन के बाद/);
    assert.match(signed, /\/my-matches/);
  }
});

// 7 Dec (PathLynks r26s, signed-in): "How do I get to subject selection?" got "log into your school portal"; the Hinglish roadmap ask was vague.
test("navigation asks (get to / take me to / open, Hinglish kahan) name the platform's own page", () => {
  const yes: readonly (readonly [string, string, string])[] = [
    ["pathlynks-preprod", "How do I get to subject selection?", "subject_selection"],
    ["pathlynks-preprod", "Please take me to the subject selection page on PathLynks", "subject_selection"],
    ["pathlynks-preprod", "open my matches", "my_matches"],
    ["pathlynks-preprod", "how to get to subject selection", "subject_selection"],
    ["pathlynks-preprod", "mere matches kahan hain", "my_matches"],
    ["pathlynks-preprod", "Mera career roadmap kahan milega?", "my_roadmap"],
    ["pathlynks-preprod", "career library kahan hai", "career_library"],
    ["pathlynks-preprod", "subject selection ka page kahan hai?", "subject_selection"],
    ["vidysea-dev", "How can I get to the scholarship finder?", "scholarship_finder"],
    ["vidysea-dev", "take me to the loan estimator", "loan_estimator"],
    ["vidysea-dev", "cost calculator kaha milega bhai", "cost_calculator"],
    ["vidysea-dev", "meri shortlist kahan hai?", "shortlist"],
    ["vidysea-dev", "go to my shortlist", "shortlist"],
  ];
  for (const [site, text, id] of yes) assert.equal(toolLocation(text, site)?.id, id, text);
});

test("navigation asks: near misses keep the normal route", () => {
  const no: readonly (readonly [string, string])[] = [
    ["pathlynks-preprod", "How do I get to a career roadmap for data science?"],
    ["pathlynks-preprod", "data science ka roadmap kahan milega?"],
    ["pathlynks-preprod", "How do I find my career matches results?"],
    ["pathlynks-preprod", "Rahul ka career roadmap kahan milega?"],
    ["pathlynks-preprod", "take me to the scholarship finder"],
    ["vidysea-dev", "take me to my friend's shortlist"],
    ["vidysea-dev", "open the scholarship finder and apply for me"],
    ["vidysea-dev", "scholarship kahan milegi?"],
    ["vidysea-dev", "How do I get to Germany?"],
    ["pathlynks-preprod", "matches kahan hain"],
    ["pathlynks-preprod", "open my matches and show me the top 3"],
    ["pathlynks-preprod", "career quiz kahan hai aur kitna time lagega"],
    // A message longer than the cut never matches on its first part.
    ["pathlynks-preprod", "open roadmap" + " ".repeat(290) + "my cousin Asha feels low"],
    ["pathlynks-preprod", "where is the career library?" + " ".repeat(290) + "my cousin Asha feels low"],
  ];
  for (const [site, text] of no) assert.equal(toolLocation(text, site), undefined, text);
});

test("signed-in turn: 'How do I get to subject selection?' links the page; the roadmap (no widget page) is named without a link", async () => {
  const a = await runStudentTurn(deps(), turn("How do I get to subject selection?", PL));
  assert.equal(a.response.state, "ok");
  assert.match(a.response.message, /\/subject-selection/);
  const b = await runStudentTurn(deps(), turn("Mera career roadmap kahan milega?", PL));
  assert.match(b.response.message, /My Roadmap/);
  assert.doesNotMatch(b.response.message, /\/my-roadmap/);
});
