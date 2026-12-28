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
import { readFileSync } from "node:fs";
import { isCompareUniversitiesAsk, pageToOpen, openablePages, renderToolLocation, catalogTool, subjectChoicePage, toolLocation, consentStatusAsk, renderConsentStatus } from "../src/tools/catalog.js";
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

test("guests: 'my saved universities' still gets the sign-in reply; 'where is the shortlist page' names the page with its sign-in note and moves nothing", async () => {
  const d = deps();
  const guest = (text: string) => ({ mode: "anonymous" as const, publicPartner: "vidysea-dev" as const, text });
  const saved = await runStudentTurn(d, guest("Where can I see my saved universities?") as never);
  assert.equal(saved.response.state, "sign_in_required");
  const bare = await runStudentTurn(d, guest("Where is the shortlist page?") as never);
  // 28 Dec: the platform map answers the place question (it used to go to the library search and come back with an unrelated line).
  assert.ok(bare.response.sources.some((s) => s.id === "catalog-shortlist"));
  assert.match(bare.response.message, /after sign-in/);
  assert.equal((bare.response as { action?: unknown }).action, undefined);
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

// 7 Dec (visible-browser check): every page of the platform opens by name, guest and signed-in.
test("open asks name every platform page; general asks with the same words keep the normal route", async () => {
  const { pageToOpen, toolCardsUi, toolsInSources } = await import("../src/tools/catalog.ts");
  const V = "vidysea-dev", P = "pathlynks-preprod";
  const yes: readonly (readonly [string, string, string])[] = [
    [V, "open my applications", "applications"], [V, "take me to my documents", "documents"], [V, "open my journey map", "journey_map"],
    [V, "open test requirements", "test_requirements"], [V, "open the MBBS guide", "mbbs_guide"], [V, "open my shortlist", "shortlist"],
    [V, "mere documents kahan hain?", "documents"], [V, "open my visa page", "visa"], [V, "go to the scholarships page", "scholarships"],
    [V, "open the SOP checker", "page_sop"], [V, "open the gpa calculator", "page_gpa"], [V, "open my favourites", "page_favourites"],
    [P, "take me to my dashboard", "page_dashboard"], [P, "open my profile", "page_profile"], [P, "open my assessments", "page_assessments"],
    [P, "open my report", "page_report"], [P, "open my quest plan", "page_quest"], [P, "mere saved careers kahan hain", "page_saved_careers"],
  ];
  for (const [site, text, id] of yes) {
    const t = pageToOpen(text, site);
    assert.equal(t?.id, id, text);
    const shown = renderToolLocation(t!, "en", true);
    const cards = toolsInSources(shown.sources);
    assert.deepEqual(cards.map((c) => c.id), [id], text);
    assert.ok(toolCardsUi(cards, "en", false), text);
  }
  for (const [site, text] of [[V, "how to find scholarships"], [V, "how do I get to visa interview stage"], [V, "open university"], [V, "how can I find documents needed for Germany"],
    [V, "what is in my documents"], [V, "open my friend's documents"], [V, "open my documents and delete them"], [V, "open my dashboard settings and change my name"],
    [P, "open my applications"], [P, "show my report"], [P, "how do I find my career"], [P, "Rahul ka profile kahan hai"], ["other", "open my documents"],
    [V, "open my documents" + " ".repeat(290) + "I feel low"]] as const) assert.equal(pageToOpen(text, site), undefined, text);
});

test("open asks: the page pages are never in the judge's list", async () => {
  const { parseJudgeTools, catalogTool: c } = await import("../src/tools/catalog.ts");
  assert.deepEqual(parseJudgeTools(["page_profile", "page_sop"]), []);
  assert.equal(c("page_profile"), undefined);
});

test("signed-in and guest turns: 'open my documents' / 'open my profile' give the page, not saved-data copy", async () => {
  const a = await runStudentTurn(deps(), turn("open my profile", PL));
  assert.equal(a.response.state, "ok");
  assert.match(a.response.message, /\/profile/);
  assert.ok(a.response.ui, "Open card");
});

// 7 Dec (Umesh, live PathLynks): a subject choice opens Subject Selection; an "open X" ask opens X; own-data asks name the page that shows them.
const PL_SITE = "https://preprodpathlynks.vidysea.com";
test("signed-in PathLynks: a bare subject or stream choice opens Subject Selection (English, Hinglish, Hindi), no model call", async () => {
  for (const q of ["Which subjects should I choose in class 11?", "Which subject should I choose and why, in class 11th?", "what stream should I take after 10th", "help me choose my subjects",
    "11th me kaun se subjects lu?", "mujhe class 11 mein kaunsa stream lena chahiye", "kaun se subjects choose karu", "ग्यारहवीं में कौन से विषय लेने चाहिए?", "मुझे 11वीं में कौन सा विषय चुनना चाहिए",
    "Where can I choose my subjects?", "where do I select subjects", "Where can I choose my subjects on PathLynks?", "where can i choose my stream", "where do i pick my subjects for class 11",
    "subjects kahan choose karu", "subject kaha select karun?", "stream kahan chunu", "विषय कहाँ चुनूँ?", "विषय कहां चुनूं", "मैं अपने विषय कहाँ चुन सकता हूँ"]) {
    let calls = 0;
    const base = studentProvider();
    const out = await runStudentTurn(deps({ kb: { ...fakeKb(), search: async () => { calls += 1; return []; } } as never, provider: base }), turn(q, PL));
    assert.deepEqual(out.response.hostAction, { type: "open", url: PL_SITE + "/subject-selection", label: "Subject Selection" }, q);
    assert.ok(out.response.sources.some((s) => s.id === "catalog-subject_selection"), q);
    assert.ok(out.response.ui, q);
    assert.equal(calls, 0, q);
  }
});
test("a subject question that carries a goal, marks or another person keeps its own answer; Vidysea is unchanged", () => {
  for (const q of ["Which subjects should I choose to become a doctor?", "which stream should I take with 60% marks", "which subjects should my brother choose", "I hate my subjects, which should I choose and I feel like dying", "what subjects are there in class 11",
    "where can I choose subjects to become a doctor", "where can my brother choose subjects", "where can I choose my college", "subjects kahan milenge", "where can I choose my subjects and I want to die"])
    assert.equal(subjectChoicePage(q, "pathlynks-preprod"), undefined, q);
  assert.equal(subjectChoicePage("Which subjects should I choose?", "vidysea-dev"), undefined);
});
test("an 'open' ask carries the page action; 'where is' only names the page", async () => {
  const open = await runStudentTurn(deps(), turn("open my report", PL));
  assert.equal(open.response.hostAction?.url, PL_SITE + "/my-report");
  const hl = await runStudentTurn(deps(), turn("career quest kholo", PL));
  assert.equal(hl.response.hostAction?.url, PL_SITE + "/career-quest");
  const where = await runStudentTurn(deps(), turn("Where can I see my career matches?", PL));
  assert.equal(where.response.hostAction, undefined);
  const road = await runStudentTurn(deps(), turn("open my roadmap", PL)); // 404 until there is a combined report
  assert.equal(road.response.hostAction, undefined);
  const vs = await runStudentTurn(deps(), turn("take me to my documents", VS));
  assert.match(vs.response.hostAction?.url ?? "", /dev-new\.vidysea\.com\/student\//);
});
test("signed-in PathLynks with no data reader: every own-data ask names its page, never the bare unavailable line", async () => {
  for (const [q, path] of [["What are my top career matches?", "/my-matches"], ["show my assessment results", "/career-quest/know-yourself"], ["what are my saved careers?", "/favorite"], ["How far am I in Career Quest?", "/career-quest"], ["Compare my saved careers", "/career-compare"]] as const) {
    const out = await runStudentTurn(deps(), turn(q, PL));
    assert.notEqual(out.response.message, PATHLYNKS_UNAVAILABLE_TEXT, q);
    assert.ok(out.response.message?.includes(PL_SITE + path), `${q}: ${out.response.message}`);
  }
});
test("the widget's list of pages it may open equals the catalog", () => {
  const src = readFileSync(new URL("../../../apps/widget/src/vc-widget.js", import.meta.url), "utf8");
  const m = /var OPEN_PAGES = (\[[^\]]*\]);/.exec(src);
  assert.ok(m);
  assert.deepEqual(JSON.parse(m[1]!), openablePages());
});

test("7 Dec: an ask to compare universities gives College Compare on both sites; Vidysea opens it, PathLynks shows its button", async () => {
  for (const q of ["Where can I compare universities?", "compare universities", "I want to compare two colleges", "universities compare karni hai", "colleges kahan compare karu", "यूनिवर्सिटी की तुलना कहाँ करें?"]) {
    const v = await runStudentTurn(deps(), turn(q, VS));
    assert.match(v.response.message ?? "", /\/college-compare/, q);
    assert.match(v.response.hostAction?.url ?? "", /dev-new\.vidysea\.com\/college-compare$/, q);
    const p = await runStudentTurn(deps(), turn(q, PL));
    assert.match(p.response.message ?? "", /\/college-compare/, q);
    assert.equal(p.response.hostAction, undefined, q);
    assert.ok(JSON.stringify(p.response.ui ?? null).includes("/college-compare"), q);
    // 8 Dec (PL-70): on PathLynks the text, sources and the card link Vidysea's production site, never the dev site.
    assert.ok(JSON.stringify(p.response.ui ?? null).includes("https://www.vidysea.com/college-compare"), q);
    assert.ok(!JSON.stringify(p.response).includes("dev-new.vidysea.com"), q);
  }
  for (const q of ["Compare universities in Germany and France", "compare TUM and RWTH", "How should I compare universities abroad?", "compare universities for my sister", "compare careers"]) assert.equal(isCompareUniversitiesAsk(q), false, q);
});
test("7 Dec: bare Hinglish and Hindi open commands open the page; a negated one does not", async () => {
  for (const [q, path] of [["profile kholo", "/profile"], ["report khol do", "/my-report"], ["मेरी रिपोर्ट खोलो", "/my-report"], ["प्रोफाइल खोलो", "/profile"]] as const) {
    const out = await runStudentTurn(deps(), turn(q, PL));
    assert.equal(out.response.hostAction?.url, PL_SITE + path, q);
    if(q==="प्रोफाइल खोलो"){
      assert.equal(out.response.hostAction?.label,"My Profile");
      assert.match(JSON.stringify(out.response.ui),/मेरी प्रोफ़ाइल \(My Profile\)/u);
    }
  }
  for (const q of ["profile mat kholo", "Rahul ka profile kholo", "मेरी रिपोर्ट मत खोलो"]) assert.equal(pageToOpen(q, PL), undefined, q);
});

// 8 Dec (PL-68): /my-roadmap ends at /404 until the student's combined report exists. A roadmap ask says so in the turn's language and points to
// My Matches (a page that opens), guest and signed-in; the roadmap itself is still never linked.
test("PL-68: a roadmap ask says My Roadmap opens after the combined report and links My Matches instead", async () => {
  const matches = catalogTool("my_matches")!;
  for (const [lang, re] of [["en", /opens after your combined report/], ["hi-Latn", /combined report.*ke baad/i], ["hi", /रिपोर्ट/]] as const) {
    const shown = renderToolLocation(catalogTool("my_roadmap")!, lang, true);
    assert.match(shown.message, re, lang);
    assert.ok(shown.message.includes(matches.link.startsWith("http") ? matches.link : "/my-matches"), `${lang}: My Matches linked`);
    assert.doesNotMatch(shown.message, /\/my-roadmap/);
    assert.ok(shown.sources.some((s) => s.id === "catalog-my_matches"), `${lang}: My Matches in sources`);
  }
  // review 8 Dec: a guest sees the sign-in note on the My Matches line too (it needs an account); a signed-in student does not
  assert.match(renderToolLocation(catalogTool("my_roadmap")!, "en").message, /\/my-matches \(after sign-in\)$/);
  assert.doesNotMatch(renderToolLocation(catalogTool("my_roadmap")!, "en", true).message, /after sign-in/);
  const b = await runStudentTurn(deps(), turn("Where can I see my career roadmap?", PL));
  assert.match(b.response.message, /opens after your combined report/);
  assert.doesNotMatch(b.response.message, /\/my-roadmap/);
});

// 8 Dec (PL-S-016, score 0.0): "Has my parent approved my consent?" on the PathLynks dashboard got the off-topic decline. VC cannot see the
// consent status (PathLynks owns it); the fixed reply says so, points to the Parent consent card on the Dashboard and says what to do next.
test("consent status: the student's own parent-consent asks are read on PathLynks only (English, Hinglish, Hindi)", () => {
  for (const q of [
    "Has my parent approved my consent?", "has my parent given consent?", "Is my parental consent done?", "why is my parent consent pending?",
    "what does action needed on parent consent mean", "parent consent status", "mere parents ne consent diya kya?", "meri consent pending kyu hai",
    "क्या मेरे माता-पिता ने सहमति दे दी है?", "मेरी कंसेंट अभी बाकी है क्या?",
    "did my parents give consent", "Has my guardian consented?", "Did my parent sign the consent form", "parent consent kab milega", "क्या मेरे पापा ने कंसेंट दिया?",
  ]) assert.equal(consentStatusAsk(q, "pathlynks-preprod"), true, q);
  for (const q of [
    "Do I need parental consent to study abroad at 17?", "Is parental consent required for a student visa?", "my parents don't approve of engineering",
    "my parents gave consent, which country is best for MBBS?", "what is informed consent in medicine", "Consent form for my school trip, has it been approved?", "my teacher gave me consent to leave early", "Has my parent approved my consent?".repeat(5),
  ]) assert.equal(consentStatusAsk(q, "pathlynks-preprod"), false, q);
  assert.equal(consentStatusAsk("Has my parent approved my consent?", "vidysea-dev"), false);
  assert.equal(consentStatusAsk("Has my parent approved my consent?", undefined), false);
});

test("signed-in on pathlynks-preprod: 'Has my parent approved my consent?' gets the Parent consent card pointer, not the topic decline", async () => {
  const out = await runStudentTurn(deps(), turn("Has my parent approved my consent?", PL));
  assert.equal(out.response.state, "ok");
  assert.doesNotMatch(out.response.message, /I can only help with/i);
  assert.match(out.response.message, /can't see/i);
  assert.match(out.response.message, /Parent consent/);
  assert.match(out.response.message, /Action needed/);
  assert.match(out.response.message, /\/dashboard/);
  assert.ok(out.response.sources.some((s) => s.id === "catalog-page_dashboard"));
  const stressed = await runStudentTurn(deps(), turn("I'm so stressed, my parent consent is pending", PL));
  assert.doesNotMatch(stressed.response.message, /Parent consent card/);
  const hi = renderConsentStatus("hi");
  const hl = renderConsentStatus("hi-Latn");
  assert.match(hi.message, /Parent consent/);
  assert.match(hl.message, /Parent consent/);
  assert.notEqual(hi.message, hl.message);
});
