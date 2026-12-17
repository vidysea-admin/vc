/**
 * P1 U6, spec A15b (classifier part; the anonymous limiter is U7) / contract B24.6: the personal-vs-
 * generic classifier is rule-based (no LLM sees the text) and fails closed: ambiguous = personal. A
 * fixture of >= 40 borderline cases incl. Hindi/Hinglish; 0 personal questions classified generic.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { careerLibraryGuestAsk, classifyIntent, isPathlynksGeneralAsk, isStoredDataAsk, pathlynksSubjectSlotViolations, pathlynksUnknownWords, classifyQuestion, exploreRule, isOffTopicQuestion, isScoreOnlyAsk, pathlynksTopicQuery } from "../src/student/classify.js";

test("accepts the public IELTS exam-scope question without allowing personal scores or details", () => {
  assert.equal(classifyQuestion("What is IELTS and which language does it assess?").class, "generic");
  assert.equal(classifyQuestion("What language does IELTS assess?").class, "generic");
  assert.equal(classifyQuestion("Which IELTS score did I get?").class, "personal");
  assert.equal(classifyQuestion("What language does IELTS assess? My email is learner@example.test.").class, "personal");
  assert.equal(classifyQuestion("What is IELTS and which language does it assess? My score is 6.5.").class, "personal");
});

const PERSONAL: string[] = [
  "Can I get into TU Munich with 72% in 12th?",
  "My IELTS is 6.5, which country should I pick?",
  "Should I take a gap year?",
  "What are my chances at Toronto?",
  "Am I eligible for the DAAD scholarship?",
  "I scored 1250 in SAT, what next?",
  "Which university suits me best?",
  "Is Canada better for someone like me?",
  "Help me choose between Germany and Ireland",
  "mera percentage 68 hai, Canada mil jayega?",
  "mujhe kaunsa course lena chahiye?",
  "main engineering karna chahta hoon, kahan jaun?",
  "meri family ka budget 20 lakh hai, kaunsa country?",
  "kya mujhe scholarship milegi?",
  "hum log Australia soch rahe hain, sahi rahega?",
  "मेरे 12वीं में 80% हैं, क्या मुझे जर्मनी में दाखिला मिलेगा?",
  "मुझे कौन सा देश चुनना चाहिए?",
  "मैं MBBS करना चाहता हूँ",
  "Rahul Sharma from DPS Noida here, what should I do?",
  "my school is DPS Vasant Kunj, is that a good profile?",
  "Review my SOP please",
  "Is my profile strong enough?",
  "What do you know about me?",
  "Delete my data",
  "for me, is the UK or the US cheaper?",
  "in my case is a blocked account needed?",
  "can you recommend a university?",
  "suggest a course",
  "UK?",
  "hmm",
  "show my saved careers",
  "Germany",
  "what about mine?",
  "apne liye best option batao",
  "my brother studies in Canada, can I join him?",
  "I have a backlog, will that be a problem?",
  "We are moving to Dubai next year, which board is best?",
  "Tell me what I should do after 12th",
  "Is 6.5 bands enough for me?",
  "call me at 9876543210 about admissions",
];

const GENERIC: string[] = [
  "help",
  "hi",
  "Tell me about studying in Germany",
  "What can you tell me about studying in Germany?",
  "What is the tuition at German public universities?",
  "How much is the blocked account for a German student visa?",
  "Which countries offer post-study work visas?",
  "What is the DAAD scholarship?",
  "When is the application deadline for UCAS?",
  "Do Canadian universities accept IELTS 6.5 for undergraduate courses?",
  "Germany mein public university ki fees kitni hai?",
  "Canada ka student visa kaise milta hai?",
  "जर्मनी में पढ़ाई का खर्च कितना है?",
  "What documents are needed for a UK student visa?",
];

test("A15b: the personal fixture has >= 40 borderline cases incl. Hindi/Hinglish, and 0 of them are classified generic", () => {
  assert.ok(PERSONAL.length >= 40, `${PERSONAL.length} cases`);
  assert.ok(PERSONAL.some((q) => /[ऀ-ॿ]/.test(q)) && PERSONAL.some((q) => /\b(mera|mujhe|meri)\b/.test(q)));
  const leaked = PERSONAL.filter((q) => classifyQuestion(q).class !== "personal");
  assert.deepEqual(leaked, []);
});

test("A15b: clear generic factual questions (English, Hinglish, Hindi) are generic", () => {
  const wrong = GENERIC.filter((q) => classifyQuestion(q).class !== "generic");
  assert.deepEqual(wrong, []);
});

test("A15b: fails closed - empty, whitespace, very long or unrecognised input is personal", () => {
  for (const q of ["", "   ", "x".repeat(5000), "asdf qwer", "🙂"]) assert.equal(classifyQuestion(q).class, "personal", JSON.stringify(q.slice(0, 20)));
});

test("A15b: rule-based - classify.ts imports no provider and makes no model call", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "student", "classify.ts"), "utf8");
  assert.doesNotMatch(src, /@vc\/providers|generate\(|fetch\(/);
});

test("U7 repair F: an email address is personal data like a phone number - personal -> sign_in_required, never generic", () => {
  for (const t of ["What are the fees in Germany? mail me at priya.nair@example.test", "Which universities in Canada accept IELTS? write to a_b+c@mail.example.co.in", "मुझे यह बताओ: क्या फीस है? riya@example.test"]) {
    const c = classifyQuestion(t);
    assert.equal(c.class, "personal", t);
  }
  assert.equal(classifyQuestion("What are the tuition fees at public universities in Germany?").class, "generic");
});

// ---------------------------------------------------------------------------
// tool-first T1 (spec S3, TF-5): tight anchored intent rules for the Vidysea tools; KB questions still reach search_kb.
// ---------------------------------------------------------------------------
const TOOL_ASKS: [string, string][] = [
  // university search / AI finder
  ["best universities in Canada", "navigate_steps"],
  ["What are the top universities in Germany?", "navigate_steps"],
  ["which are the best universities in the UK", "navigate_steps"],
  ["hi, best universities in australia please", "navigate_steps"],
  ["find universities in Ireland", "navigate_steps"],
  ["can you help me find universities in Canada?", "navigate_steps"],
  ["show me colleges", "navigate_steps"],
  ["suggest universities for my budget", "navigate_steps"],
  ["which country should I choose", "navigate_steps"],
  ["help me choose a country", "navigate_steps"],
  ["I want to study in Canada", "navigate_steps"],
  ["Canada ki best universities batao", "navigate_steps"],
  ["mujhe achi universities chahiye", "navigate_steps"],
  ["universities dhundo", "navigate_steps"],
  ["mere budget me universities batao", "navigate_steps"],
  ["कनाडा की सबसे अच्छी यूनिवर्सिटी", "navigate_steps"],
  ["यूनिवर्सिटी खोजो", "navigate_steps"],
  // shortlist, compare, journey, applications, visa, favourites, scholarships, documents, tests, tools
  ["how do I shortlist a university", "navigate_steps"],
  ["compare universities", "navigate_steps"],
  ["how do I compare two colleges?", "navigate_steps"],
  ["universities compare karna hai", "navigate_steps"],
  ["make my full journey", "navigate_steps"],
  ["create my journey map", "navigate_steps"],
  ["generate my roadmap please", "navigate_steps"],
  ["meri journey bana do", "navigate_steps"],
  ["mujhe journey map chahiye", "navigate_steps"],
  ["मेरी जर्नी मैप बनाओ", "navigate_steps"],
  ["how do I start an application", "navigate_steps"],
  ["where do I track my application status", "navigate_steps"],
  ["visa checklist", "navigate_steps"],
  ["where do I track my visa", "navigate_steps"],
  ["where are my favourites", "navigate_steps"],
  ["my scholarships", "navigate_steps"],
  ["find scholarships for me", "navigate_steps"],
  ["how do I upload my documents", "navigate_steps"],
  ["upload documents", "navigate_steps"],
  ["which tests do I need for my shortlisted programmes", "navigate_steps"],
  ["open the tools library", "navigate_steps"],
  ["where is the GPA calculator", "navigate_steps"],
  // services list
  ["what services are available", "navigate_steps"],
  ["which services do you have?", "navigate_steps"],
  ["what services are available on vidysea", "navigate_steps"],
];

test("TF-5: the new tool phrases (English, Hindi, Hinglish) route to navigate_steps", () => {
  const bad = TOOL_ASKS.filter(([q, want]) => classifyIntent(q) !== want).map(([q]) => `${q} -> ${classifyIntent(q)}`);
  assert.deepEqual(bad, []);
  assert.ok(TOOL_ASKS.length >= 40);
});

const KB_STAYS: [string, string][] = [
  ["how can I find universities in Germany", "search_kb"],
  ["What is the tuition at German public universities?", "search_kb"],
  ["best universities in Canada for computer science masters", "search_kb"],
  ["best universities for MBA in the UK with scholarships and a GRE of 320", "search_kb"], // route-fix-1: the bare "best universities for MBA in the UK" now routes to University Explorer (finding 1)
  ["What are the top universities in Germany for engineering with low fees?", "search_kb"],
  ["Which universities offer scholarships for IELTS 6.5?", "search_kb"],
  ["find universities in Germany that accept 6 IELTS and have no application fee", "search_kb"],
  ["Which country has the cheapest tuition fees?", "search_kb"],
  ["which country is good for nursing jobs after study", "search_kb"],
  ["I want to study in Canada but what is the visa fee and the processing time", "search_kb"],
  ["How do I compare IELTS and PTE scores?", "search_kb"],
  ["compare these two universities", "rank_options"],
  ["compare comparison these ideas", "rank_options"],
  ["Compare compare\u2028these", "search_kb"],
  ["compare them\ncompare", "rank_options"],
  ["compare\ncompare those", "rank_options"],
  ["compare,COMPARE both", "rank_options"],
  ["compare\nthese", "search_kb"],
  ["compare universities in Germany and France on tuition and living cost", "search_kb"],
  ["How do I apply for a student visa for Canada?", "search_kb"],
  ["how do I start an application for Germany with a 6.5 IELTS", "search_kb"],
  ["What documents are needed for a UK student visa?", "search_kb"],
  ["Which scholarships exist for Indian students in Canada?", "search_kb"],
  ["how long does it take to make a study plan for GRE", "search_kb"],
  ["How do I prepare a plan for the IELTS in one month?", "search_kb"],
  ["Can you help me with the IELTS preparation timeline?", "search_kb"],
  ["What is a good timeline for applying to US universities?", "search_kb"],
  ["Which test do I need for studying in Canada, IELTS or TOEFL?", "search_kb"],
  ["how do I upload a file to the portal", "search_kb"],
  ["show my shortlisted programmes", "vidysea_shortlisted_programmes"],
  ["shortlist these", "rank_options"],
  ["what do you know about me", "profile_view"],
  ["Germany mein universities ki fees kitni hai", "search_kb"],
  ["canada ke baare mein batao", "search_kb"],
];

test("TF-5: KB questions that share words with the tools still reach search_kb (or their existing tool)", () => {
  const bad = KB_STAYS.filter(([q, want]) => classifyIntent(q) !== want).map(([q, want]) => `${q} -> ${classifyIntent(q)} (want ${want})`);
  assert.deepEqual(bad, []);
  assert.ok(KB_STAYS.length >= 25);
});

test("TF-5: the Pathlynks quest and service rules are unchanged", () => {
  // Greetings belong only to the rules which explicitly accept them. Other intents retain their original priority.
  for (const [text, expected] of [
    ["Hi, hey! please so what should I do next?", "vidysea_progress"],
    ["Hi,\nhello. my applications", "vidysea_applications"],
    ["Hi! my applications for Canada", "search_kb"],
    ["Hi, hey, actually my applications", "search_kb"],
    ["o\u212A explain my assessment results", "pathlynks_report"],
    ["hi. o\u212A my applications", "vidysea_applications"],
    ["Hi! मैं जानना चाहता हूँ मेरी सीखने की शैली क्या है", "pathlynks_report"],
    ["hello mera learning style kya hai", "pathlynks_report"],
    ["Hi! just tell me which stream should I choose", "search_kb"],
    ["Hey, delete my data and compare these", "data_erasure"],
    ["Hi! show my saved careers", "pathlynks_saved_careers"],
    ["Hi! which stream should I choose", "explore"],
    ["Hello   what services do you offer", "navigate_steps"],
  ] as const) assert.equal(classifyIntent(text), expected, text);
  for (const q of ["how do I compare careers", "career selection", "do you help with loans", "where is the journey map", "what services do you offer"]) assert.equal(classifyIntent(q), "navigate_steps", q);
  assert.equal(classifyIntent("What careers did I save?"), "pathlynks_saved_careers");
});

test("TF-5 (ReDoS): classifyIntent stays linear on hostile input built from the new rule vocabulary", () => {
  const units = ["best universities ", "find universities ", "in canada ", "me ", "the ", "full journey ", "journey map ", "compare ", "universities ", "my ", "how do i ", "karo ", "a ", " ", ",", "बेस्ट ", "यूनिवर्सिटी "];
  const heads = ["", "best ", "find ", "how do i ", "compare ", "make my ", "mujhe ", "where do i ", "help me "];
  for (const head of heads) for (const unit of units) for (const tail of ["!", "?", "x", ""]) {
    // route-fix-1 item 5: a relative bound, not a wall-clock one. Time the same input at 200 and 600 repeats (best of 3 each, so a busy machine slows both):
    // linear growth is ~3x, quadratic ~9x, cubic ~27x. The 2 ms floor keeps a sub-millisecond baseline from turning timer noise into a ratio.
    const best = (reps: number): number => {
      const text = head + unit.repeat(reps) + tail;
      let min = Infinity;
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        classifyIntent(text);
        min = Math.min(min, performance.now() - t0);
      }
      return min;
    };
    const short = best(200);
    const long = best(600);
    assert.ok(long <= 6 * Math.max(short, 2), `${JSON.stringify(head + unit)}+${JSON.stringify(tail)}: 200 reps ${short.toFixed(2)} ms, 600 reps ${long.toFixed(2)} ms`);
  }
});

// tool-first T4 (S8): the student's OWN tracking asks route to the read tools; anything with another qualifier stays with the KB or its existing tool.
const T4_ASKS: [string, string][] = [
  ["what is my journey map status", "vidysea_journey_maps"],
  ["how is my journey map going", "vidysea_journey_maps"],
  ["my journey map progress", "vidysea_journey_maps"],
  ["status of my journey map", "vidysea_journey_maps"],
  ["how many journey maps do I have", "vidysea_journey_maps"],
  ["what is my application status", "vidysea_applications"],
  ["my application status", "vidysea_applications"],
  ["show my applications", "vidysea_applications"],
  ["how many applications do I have", "vidysea_applications"],
  ["status of my applications please", "vidysea_applications"],
  ["mere applications ka status", "vidysea_applications"],
  ["what is my visa status", "vidysea_visa"],
  ["my visa status", "vidysea_visa"],
  ["check my visa application status", "vidysea_visa"],
  ["mera visa ka status dikhao", "vidysea_visa"],
  ["what are my favourites", "vidysea_favourites"],
  ["list my favourites", "vidysea_favourites"],
  ["how many favourites do I have", "vidysea_favourites"],
  ["what are my scholarships", "vidysea_saved_scholarships"],
  ["which scholarships have I saved", "vidysea_saved_scholarships"],
  ["what is my scholarship status", "vidysea_saved_scholarships"],
  ["what is my progress", "vidysea_progress"],
  ["show my progress", "vidysea_progress"],
  ["my progress so far", "vidysea_progress"],
  ["how am I doing", "vidysea_progress"],
  ["where do I stand", "vidysea_progress"],
  ["what next", "vidysea_progress"],
  ["what's next?", "vidysea_progress"],
  ["what should I do next", "vidysea_progress"],
  ["what is my next step", "vidysea_progress"],
  ["ab aage kya karun", "vidysea_progress"],
  ["mera progress dikhao", "vidysea_progress"],
  ["मेरी प्रगति दिखाओ", "vidysea_progress"],
];

test("T4: own-progress phrases (English, Hinglish, Hindi) route to the read tools", () => {
  const bad = T4_ASKS.filter(([q, want]) => classifyIntent(q) !== want).map(([q]) => `${q} -> ${classifyIntent(q)}`);
  assert.deepEqual(bad, []);
});

const T4_STAYS: [string, string][] = [
  ["what is the visa processing time for Canada", "search_kb"],
  ["what is my visa fee going to be for Germany", "search_kb"],
  ["how do I check my application status on the Canadian portal", "search_kb"],
  ["what are the scholarships for Indian students in Germany", "search_kb"],
  ["what is the status of my friend's application", "search_kb"],
  ["what is my friend's progress", "search_kb"],
  ["how many applications can I send to UK universities", "search_kb"],
  ["what next after getting an offer letter from a German university", "search_kb"],
  ["what should I do next if my visa is rejected", "search_kb"],
  ["where do I stand with a 6.5 IELTS for Canada", "search_kb"],
  ["how am I doing on the GRE with 310", "search_kb"],
  ["what are favourites in the Vidysea explorer", "search_kb"],
  // Existing tools and the T1 recipes keep their asks.
  ["show my shortlisted programmes", "vidysea_shortlisted_programmes"],
  ["where is the journey map", "navigate_steps"],
  ["open my application status", "navigate_steps"],
  ["my scholarships", "navigate_steps"],
  ["where can I see my favourites", "navigate_steps"],
  ["make my full journey", "navigate_steps"],
  ["how do I start an application", "navigate_steps"],
  ["did I finish my assessment?", "pathlynks_assessment"],
];

test("T4: asks about someone else, general KB questions and the T1 recipe asks are not taken by the read tools", () => {
  const bad = T4_STAYS.filter(([q, want]) => classifyIntent(q) !== want).map(([q, want]) => `${q} -> ${classifyIntent(q)} (want ${want})`);
  assert.deepEqual(bad, []);
});

// route-fix-1 item 2: colloquial and Hinglish progress asks. "my/mera" stays required, so a KB-shaped Hinglish worry is not taken.
test("RF1-2: colloquial and Hinglish progress asks route to the read tools", () => {
  const asks: [string, string][] = [
    ["mera visa kahan tak pahuncha", "vidysea_visa"],
    ["mera visa kahan tak pahuncha?", "vidysea_visa"],
    ["meri journey kahan tak pahunchi", "vidysea_journey_maps"],
    ["meri application kahan tak pahunchi", "vidysea_applications"],
    ["mere scholarships dikhao", "vidysea_saved_scholarships"],
    ["mere favourites batao", "vidysea_favourites"],
    ["meri applications dikhao", "vidysea_applications"],
    ["next steps?", "vidysea_progress"],
    ["next step", "vidysea_progress"],
    ["did I apply to anything yet", "vidysea_applications"],
    ["have I applied to anything?", "vidysea_applications"],
    ["track my visa", "vidysea_visa"],
    ["track my applications", "vidysea_applications"],
  ];
  const bad = asks.filter(([q, want]) => classifyIntent(q) !== want).map(([q]) => `${q} -> ${classifyIntent(q)}`);
  assert.deepEqual(bad, []);
  const stays = [
    "mera visa reject ho gaya ab kya karu",
    "mujhe Canada ka visa kab milega",
    "visa kahan tak pahuncha",
    "kahan tak pahuncha mera friend ka visa",
    "mere dost ke scholarships dikhao",
    "next steps after getting an offer letter",
    "did I apply to the right university for a 6.5 IELTS",
    "track my visa fee for Germany",
    "did my friend apply to anything yet",
  ];
  assert.deepEqual(stays.filter((q) => classifyIntent(q) !== "search_kb").map((q) => `${q} -> ${classifyIntent(q)}`), []);
});

test("RF1-2 (ReDoS): the new colloquial rules stay linear on 5000-char hostile input", () => {
  for (const head of ["mera visa kahan tak ", "did i apply to ", "track my ", "mere scholarships ", "next "]) {
    for (const unit of ["pahuncha ", "anything ", "yet ", "kahan ", "tak ", " ", "steps ", "dikhao "]) for (const tail of ["", "x", "?"]) {
      const text = (head + unit.repeat(5000)).slice(0, 5000) + tail;
      const t0 = performance.now();
      classifyIntent(text);
      assert.ok(performance.now() - t0 < 200, `${JSON.stringify(head + unit)} took ${(performance.now() - t0).toFixed(1)} ms`);
    }
  }
});

test("T4 (ReDoS): the own-progress rules stay linear on hostile input", () => {
  const units = ["my ", "what is ", "what next ", "journey map ", "applications ", "visa status ", "how many ", "do i have ", "favourites ", "hi ", " ", ",", "�"];
  const heads = ["", "what is my ", "how many ", "status of my ", "show ", "mere ", "what ", "can you please "];
  for (const head of heads) for (const unit of units) for (const tail of ["!", "?", "x", ""]) {
    const text = head + unit.repeat(300) + tail;
    const t0 = performance.now();
    classifyIntent(text);
    const ms = performance.now() - t0;
    assert.ok(ms < 100, `${JSON.stringify(head + unit)}x300+${JSON.stringify(tail)} took ${ms.toFixed(1)} ms`);
  }
  for (const filler of ["a", " ", "my ", "what next", "!"]) {
    const text = ("what is my application status" + filler.repeat(4000)).slice(0, 4000) + "#";
    const t0 = performance.now();
    classifyIntent(text);
    assert.ok(performance.now() - t0 < 100, JSON.stringify(filler));
  }
});

// ---------------------------------------------------------------------------
// T-070 sounding board, U1 (B24.10): a stated choice with no reason, or a "which" / "should I" question, routes to `explore`;
// "just tell me" (English, Hindi, Hinglish) and plain fact questions never do; every earlier intent still wins.
// ---------------------------------------------------------------------------
type OpeningKind = "stated_choice" | "which_should" | "fact" | "just_tell_me";
const OPENINGS: [string, OpeningKind, "explore" | "search_kb"][] = [
  // English (10): 4 stated choices, 3 which / should I, 2 facts, 1 just tell me.
  ["I have decided to study computer science in Canada", "stated_choice", "explore"],
  ["I'm going with nursing", "stated_choice", "explore"],
  ["I want to pursue an MBA", "stated_choice", "explore"],
  ["I'll go for Germany", "stated_choice", "explore"],
  ["Which course should I take after 12th?", "which_should", "explore"],
  ["Should I do an MBA or a masters in data science?", "which_should", "explore"],
  ["Which one should I pick, Toronto or Vancouver?", "which_should", "explore"],
  ["What is the tuition at German public universities?", "fact", "search_kb"],
  ["How long is a master's degree in the UK?", "fact", "search_kb"],
  ["Just tell me, should I take a gap year?", "just_tell_me", "search_kb"],
  // Hindi and Hinglish (10, three in Devanagari): 4 stated choices, 3 which / should I, 2 facts, 1 just tell me.
  ["main engineering karna chahta hoon", "stated_choice", "explore"],
  ["maine Canada jaane ka decide kar liya hai", "stated_choice", "explore"],
  ["मैं MBBS करना चाहता हूँ", "stated_choice", "explore"],
  ["मुझे जर्मनी जाना है", "stated_choice", "explore"],
  ["mujhe kaunsa course lena chahiye?", "which_should", "explore"],
  ["kya mujhe gap year leni chahiye?", "which_should", "explore"],
  ["मुझे कौन सा कोर्स लेना चाहिए?", "which_should", "explore"],
  ["Germany mein public university ki fees kitni hai?", "fact", "search_kb"],
  ["जर्मनी में पढ़ाई का खर्च कितना है?", "fact", "search_kb"],
  ["bas bata do", "just_tell_me", "search_kb"],
];

test("T-070 U1: the 20 fixed openings (10 English, 10 Hindi or Hinglish) take the expected route: 14 to explore, 6 to search_kb", () => {
  assert.equal(OPENINGS.length, 20);
  assert.equal(OPENINGS.filter(([, k]) => k === "stated_choice").length, 8);
  assert.equal(OPENINGS.filter(([, k]) => k === "which_should").length, 6);
  assert.equal(OPENINGS.filter(([, k]) => k === "fact").length, 4);
  assert.equal(OPENINGS.filter(([, k]) => k === "just_tell_me").length, 2);
  assert.equal(OPENINGS.filter(([q]) => /[ऀ-ॿ]/.test(q)).length >= 3, true);
  const bad = OPENINGS.filter(([q, , want]) => (classifyIntent(q) as string) !== want).map(([q, , want]) => `${q} -> ${classifyIntent(q)} (want ${want})`);
  assert.deepEqual(bad, []);
  assert.equal(OPENINGS.filter(([q]) => (classifyIntent(q) as string) === "explore").length, 14);
});

test("T-070 U1: 'just tell me' in English, Hindi and Hinglish never explores, even on an explore-shaped text (B24.10 clause 5)", () => {
  const forms = ["just tell me", "Just tell me which course I should take", "just give me the answer", "tell me directly, should I go to Canada?", "stop asking questions, I'm going with nursing",
    "bas bata do", "bas batao, kaunsa course lena chahiye?", "seedha bata do", "sidha batao, main Canada jaana chahta hoon", "बस बता दो", "सीधे बताओ, मुझे कौन सा कोर्स लेना चाहिए?"];
  assert.deepEqual(forms.filter((q) => (classifyIntent(q) as string) !== "search_kb").map((q) => `${q} -> ${classifyIntent(q)}`), []);
});

test("T-070 U1: an explore-shaped text without 'just tell me' still explores (the list is what turns it off)", () => {
  for (const q of ["Which course should I take after 12th?", "Should I take a gap year?", "main Canada jaana chahta hoon", "मुझे कौन सा कोर्स लेना चाहिए?"]) assert.equal(classifyIntent(q) as string, "explore", q);
});

test("T-070 U1: every earlier intent still wins over the explore rules (hostile rows)", () => {
  const wins: [string, string][] = [
    ["should I delete my data", "data_erasure"],
    ["I want to delete my data", "data_erasure"],
    ["which page shows my saved careers", "navigate_steps"],
    ["which page should I open to see my favourites", "navigate_steps"],
    ["should I download my data", "data_export"],
    ["which of these should I pick", "rank_options"],
    ["should I compare these two options", "rank_options"],
    ["should I show my saved careers", "pathlynks_saved_careers"],
    ["I want to write my SOP, should I start now", "coach_draft_feedback"],
    ["I want to study in Canada", "navigate_steps"],
    ["which country should I choose", "navigate_steps"],
  ];
  assert.deepEqual(wins.filter(([q, want]) => (classifyIntent(q) as string) !== want).map(([q, want]) => `${q} -> ${classifyIntent(q)} (want ${want})`), []);
});

test("T-070 U1: plain fact questions that share words with the rules stay with the KB", () => {
  const facts = [
    "Which documents should I carry for the visa interview?",
    "What should I know about the UCAS deadline?",
    "Which exams are required for Germany?",
    "Which is the largest university in Canada?",
    "I want to know the visa fee for Canada",
    "I want to study in Canada but what is the visa fee",
    "Should I carry original documents to the interview?",
    "kaunsa exam dena padta hai Canada ke liye?",
  ];
  assert.deepEqual(facts.filter((q) => (classifyIntent(q) as string) !== "search_kb").map((q) => `${q} -> ${classifyIntent(q)}`), []);
});

test("T-070 U1: a stated choice that already carries a reason is not a choice with no reason (English, Hinglish, Devanagari)", () => {
  const reasons = ["I want to pursue nursing because my aunt is a nurse", "I'm going with Germany since tuition is low", "main engineering karna chahta hoon kyunki mujhe maths pasand hai", "मैं MBBS करना चाहता हूँ क्योंकि मेरे पिता डॉक्टर हैं"];
  assert.deepEqual(reasons.filter((q) => (classifyIntent(q) as string) !== "search_kb").map((q) => `${q} -> ${classifyIntent(q)}`), []);
});

test("T-070 U1: exploreRule names the rule that matched (passed on to explore), and 'just tell me' gives none", () => {
  assert.equal(exploreRule("I'm going with nursing")?.rule, "stated_choice");
  assert.equal(exploreRule("I'm going with nursing")?.namesOption, true);
  assert.equal(exploreRule("Which course should I take after 12th?")?.rule, "which_should");
  assert.equal(exploreRule("Which course should I take after 12th?")?.namesOption, false);
  assert.equal(exploreRule("Should I take a gap year?")?.namesOption, true);
  assert.equal(exploreRule("What is the tuition at German public universities?"), undefined);
  assert.equal(exploreRule("just tell me, should I take a gap year?"), undefined);
});

test("T-070 U1 (ReDoS): the explore rules stay linear on hostile input built from their vocabulary", () => {
  const units = ["i ", "i'm ", "going ", "with ", "which ", "course ", "should ", "i ", "main ", "mujhe ", "karna ", "chahta ", "hoon ", "kaunsa ", "lena ", "chahiye ", "to ", " ", ",", "मैं ", "मुझे ", "कौन सा ", "चाहता ",
    // T-070 R1 / R6 / which-better: the vocabulary of the rules added in the repair round
    "you ", "decide ", "just ", "pick ", "aap ", "tum ", "hi ", "bata ", "batao ", "do ", "बताइये ", "बोलो ", "बस ", "या ", "क्या ", "लेना ", "चाहिए ", "university ", "better ", "for ", "me ", "is ", "would ", "be ", "!", "?"];
  const heads = ["", "i want to ", "should i ", "which one ", "main ", "mujhe ", "kya mujhe ", "मैं ", "मुझे ", "which university ", "क्या मुझे ", "just ", "you "];
  for (const head of heads) for (const unit of units) for (const tail of ["!", "x", ""]) {
    const best = (reps: number): number => {
      const text = head + unit.repeat(reps) + tail;
      let min = Infinity;
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        classifyIntent(text);
        min = Math.min(min, performance.now() - t0);
      }
      return min;
    };
    const short = best(200);
    const long = best(600);
    assert.ok(long <= 6 * Math.max(short, 2), `${JSON.stringify(head + unit)}+${JSON.stringify(tail)}: 200 reps ${short.toFixed(2)} ms, 600 reps ${long.toFixed(2)} ms`);
  }
  for (const head of ["i want to ", "should i ", "main ", "mujhe ", "which one "]) for (const unit of ["go ", "karna ", "to ", "which ", "should i "]) {
    const text = (head + unit.repeat(2000)).slice(0, 4000) + "#";
    const t0 = performance.now();
    classifyIntent(text);
    assert.ok(performance.now() - t0 < 200, `${JSON.stringify(head + unit)} took ${(performance.now() - t0).toFixed(1)} ms`);
  }
});

// ---------------------------------------------------------------------------
// T-070 repair round (reviews of 13a87b32): R1 Hindi "या", R6 "just tell me" variants, and the "which X is better for me" rule.
// ---------------------------------------------------------------------------
test("T-070 R1: the bare word 'या' inside क्या, किया, लिया is not an 'or'; a Devanagari yes/no question names ONE option, a real 'या' names two", () => {
  const yesNo = ["क्या मुझे गैप ईयर लेना चाहिए?", "क्या मुझे विदेश जाना चाहिए?", "क्या मुझे नर्सिंग पढ़ना चाहिए?", "क्या मुझे जो तय किया वह लेना चाहिए?", "क्या मुझे जो सोचा था वही करना चाहिए?"];
  for (const q of yesNo) {
    assert.equal(classifyIntent(q) as string, "explore", q);
    assert.deepEqual(exploreRule(q), { rule: "which_should", namesOption: true }, q);
  }
  for (const q of ["क्या मुझे नर्सिंग लेना चाहिए या फार्मेसी?", "क्या मुझे नर्सिंग लेना चाहिए या फिर फार्मेसी?"]) assert.deepEqual(exploreRule(q), { rule: "which_should", namesOption: false }, q);
  // the existing Latin forms are unchanged
  assert.equal(exploreRule("kya mujhe gap year leni chahiye?")?.namesOption, true);
  assert.equal(exploreRule("kya mujhe nursing leni chahiye ya pharmacy?")?.namesOption, false);
});

test("T-070 R6: the missed 'just tell me' variants never explore; near misses that merely contain the words still explore", () => {
  const direct = [
    "Which course should I take after 12th? just pick one for me",
    "Which course should I take after 12th? Just pick one",
    "Should I take a gap year? Just pick for me",
    "Should I take a gap year? you decide",
    "Which course should I take? You decide.",
    "I'm going with nursing, you decide",
    "mujhe kaunsa course lena chahiye? aap hi bata do",
    "kya mujhe gap year leni chahiye? tum hi batao",
    "मुझे कौन सा कोर्स लेना चाहिए? बताइये",
    "मुझे कौन सा कोर्स लेना चाहिए? बस बताइए",
    "मुझे कौन सा कोर्स लेना चाहिए? बोलो",
    "मुझे कौन सा कोर्स लेना चाहिए? बस बताइये",
    "मुझे कौन सा कोर्स लेना चाहिए? आप ही बता दो",
    "क्या मुझे गैप ईयर लेना चाहिए? तुम ही बताओ",
  ];
  assert.deepEqual(direct.filter((q) => (classifyIntent(q) as string) !== "search_kb" || exploreRule(q) !== undefined).map((q) => `${q} -> ${classifyIntent(q)}`), []);
  const near = [
    "Should I take a gap year, and how do you decide?",
    "Which course should I take? How do you decide that?",
    "I can't decide, which course should I take?",
    "Which course should I take, and how would you pick one?",
    "Should I take a gap year? I just picked nursing last week",
    "Should I take a gap year? Please do not decide for me",
    "मुझे कौन सा कोर्स लेना चाहिए? बोलो मत",
  ];
  assert.deepEqual(near.filter((q) => (classifyIntent(q) as string) !== "explore").map((q) => `${q} -> ${classifyIntent(q)}`), []);
});

test("T-070 which-better: 'which <noun> is better / best for me' is a which question about the student's own choice and explores (B24.10: asks a 'which' question); a plain fact or a rank over named options does not", () => {
  const explore = ["Which university is better for me?", "Which college is best for me?", "Which course would be better for me?", "Which country will be best for us?", "which program is right for me?"];
  for (const q of explore) {
    assert.equal(classifyIntent(q) as string, "explore", q);
    assert.deepEqual(exploreRule(q), { rule: "which_should", namesOption: false }, q);
  }
  const stays: [string, string][] = [
    ["Which of these universities is best for me?", "rank_options"],
    ["Which one is better for me?", "explore"],
    ["Which university is best for engineering in Canada?", "search_kb"],
    ["Which is the largest university in Canada?", "search_kb"],
    ["Which university is better, Toronto or Vancouver?", "search_kb"],
    ["Just tell me which university is better for me", "search_kb"],
  ];
  assert.deepEqual(stays.filter(([q, want]) => (classifyIntent(q) as string) !== want).map(([q, want]) => `${q} -> ${classifyIntent(q)} (want ${want})`), []);
});

// ---------------------------------------------------------------------------
// T-070 re-review of 13a87b32..14bd77d2 (finding N4): plain "just tell me" phrasings that the first lists missed, each with near misses.
// ---------------------------------------------------------------------------
/** Routes of plain fact asks BEFORE the N4 change (recorded by a probe on 14bd77d2). */
const FACT_ROUTES_TODAY: [string, string][] = [["fees bata do", "search_kb"], ["deadline bata do", "search_kb"], ["bata do", "search_kb"], ["फीस बता दो", "search_kb"]];
test("T-070 N4: 'just decide / choose for me', 'aap bata do', 'bata do' and the Devanagari 'बता दो / बता दीजिए' (no 'bas' or 'seedhe' lead-in) never explore; near misses and plain fact asks keep their route", () => {
  const direct = [
    "Which course should I take after 12th? Just decide for me",
    "Which course should I take after 12th? just choose one",
    "Which course should I take? Please choose for me",
    "Should I take a gap year? Choose for me",
    "Should I take a gap year? Decide for me please",
    "I'm going with nursing, just decide for me",
    "mujhe kaunsa course lena chahiye? aap bata do",
    "mujhe kaunsa course lena chahiye? bata do",
    "mujhe kaunsa course lena chahiye? Bata dijiye",
    "kya mujhe gap year leni chahiye? aap batao",
    "मुझे कौन सा कोर्स लेना चाहिए? बता दो",
    "मुझे कौन सा कोर्स लेना चाहिए? आप बता दीजिए",
    "मुझे कौन सा कोर्स लेना चाहिए? बता दीजिये",
    "क्या मुझे गैप ईयर लेना चाहिए? प्लीज़ बता दो।",
  ];
  assert.deepEqual(direct.filter((q) => (classifyIntent(q) as string) !== "search_kb" || exploreRule(q) !== undefined).map((q) => `${q} -> ${classifyIntent(q)}`), []);
  const near = [
    "Should I take a gap year? Please do not choose for me",
    "Should I take a gap year? I just choose what my parents say",
    "Should I take a gap year? I can't choose for myself",
    "Which course should I take? How do I decide for me?",
    "Which course should I take? fees bata do",
    "kya mujhe gap year leni chahiye? deadline bata do",
    "मुझे कौन सा कोर्स लेना चाहिए? फीस बता दो",
    "मुझे कौन सा कोर्स लेना चाहिए? बता दो मत",
  ];
  assert.deepEqual(near.filter((q) => (classifyIntent(q) as string) !== "explore").map((q) => `${q} -> ${classifyIntent(q)}`), []);
  // a plain fact ask keeps the route it has today (recorded before the change)
  for (const [q, tool] of FACT_ROUTES_TODAY) assert.equal(classifyIntent(q) as string, tool, q);
});

// ---------------------------------------------------------------------------
// Live finding 28 Nov 2026: 5 of 10 general questions were refused with "sign in", because any "I" ("do I need", "can I work")
// or the words "eligibility" / "better for" made a question personal. A general question phrased in the first person is generic;
// a question that carries the student's own facts (numbers, "my", "I have", "am I") stays personal.
// ---------------------------------------------------------------------------
const GENERIC_FIRST_PERSON: string[] = [
  "What IELTS score do I need for a master's in Canada?",
  "Can I work part time while studying in the UK?",
  "How do I apply for a scholarship to study in Ireland?",
  "Which intake is better for Canada, September or January?",
  "What is the eligibility for MS in Germany?",
  "How can I get a student visa for Australia?",
  "Do I need GRE for MS in the USA?",
  "Can I study in Germany without IELTS?",
  "Who is eligible for the DAAD scholarship?",
  "Canada ke liye IELTS kitna chahiye?",
];
const STILL_PERSONAL: string[] = [
  "Can I get admission with 60% in 12th?",
  "Do I need IELTS if I studied in English medium?",
  "How do I improve my profile?",
  "Which intake is better for me?",
  "Am I eligible for Canada with a 3-year degree?",
  "Can I work part time with my student visa?",
  "What is the eligibility if I have 2 backlogs?",
  "Can we apply together as a couple?",
  "Can I get a visa with a 6.0 band?",
  "Do I need a gap certificate after 2 years off?",
  "Can I apply? I'm in 12th now",
  "mujhe Canada ke liye IELTS kitna chahiye?",
];

test("live 28 Nov: general questions phrased with 'I' / eligibility / 'better for <place>' are generic (answered without sign-in)", () => {
  const wrong = GENERIC_FIRST_PERSON.filter((q) => classifyQuestion(q).class !== "generic");
  assert.deepEqual(wrong, []);
});

test("live 28 Nov: questions that carry the student's own facts stay personal (numbers, my, I have, am I, we, I'm)", () => {
  const leaked = STILL_PERSONAL.filter((q) => classifyQuestion(q).class !== "personal");
  assert.deepEqual(leaked, []);
});

test("live 28 Nov: the sign-in and help texts do not name one site (they are shown on Vidysea and Pathlynks)", async () => {
  const { SIGN_IN_REQUIRED_TEXT } = await import("../src/student/lang.js");
  const { publicSmallTalkReply } = await import("../src/student/classify.js");
  assert.doesNotMatch(SIGN_IN_REQUIRED_TEXT, /Pathlynks|Vidysea/);
  assert.doesNotMatch(publicSmallTalkReply("help") ?? "", /Pathlynks|Vidysea/);
});

// Two blind reviews, 28 Nov 2026: the own situation written without a digit or a second first-person word leaked as generic.
// Every input below is exact from the reviews; all must stay personal.
const REVIEW_LEAKS: string[] = [
  // worded numbers
  "Can I get in with sixty percent?", "Do I qualify with two backlogs?", "can i go abroad with a gap of two years",
  "Can I do an MS in USA with a three year gap and one backlog", "Can I study nursing in Australia at age forty?",
  "Can I join NDA being five feet tall", "Can I apply to Harvard from Mumbai with a CGPA of eight point five?",
  "Can I get admission with sixty percent in twelfth?", "Can I apply to Harvard with three point two GPA?",
  // health, family, identity
  "Can I study abroad with a heart condition?", "Can I study in UK when pregnant?", "Can I go abroad while on depression medication?",
  "Can I join the army with asthma?", "Can I study in Spain with dyslexia?", "Can I study in Spain	with dyslexia?",
  "Can I, as a student with ADHD, study in Canada?", "Can I get a scholarship being a single mother?", "Can I get a visa as a married woman?",
  "what scholarships can I get as a Muslim girl from Kerala", "Can I get a scholarship as an OBC student from Bihar?",
  "How can I get a scholarship given that dad lost his job", "How do I apply to Delhi University being a transgender person",
  "Can I get a scholarship as an SC student?",
  // academic history, place, work
  "Can I get into IIT Delhi from Pune with low marks?", "Can I get admission with a criminal record?", "Can I get a visa after a visa rejection?",
  "Can I apply being rejected by Oxford last year", "Can I study abroad after dropping out of college?",
  "Can I study at IIM Ahmedabad while working at Infosys?", "What jobs can I get with a BCom degree from Lucknow University",
  "Can I go to Canada with a gap year?", "Can I take a loan with a low cibil score?", "Can I get admission with a low GPA?",
  "Can I get admission with low marks?", "Can I apply with a backlog?", "Can I study in Germany after a gap year?",
  "Can I get a visa after being rejected once?", "Can I, a mechanical engineer who failed twice, apply for MS in Germany?",
  "CAN I GET ADMISSION WITH A THIRD CLASS DEGREE?", "Can I get admission with ०३ percent", "Do I qualify for a scholarship?",
  // the student's own record
  "Can I get admission with these marks?", "Can I get into medical college with this rank?", "Can I get a job with this degree?",
  "Would I get a scholarship with such marks?",
  // name, contact as prose
  "Can I enrol: Priya Nair, Kochi", "Can I send details to priya dot nair at gmail dot com", "Can I use rahul at gmail dot com",
  "Can I call nine eight seven six five four three two one zero",
  // look-alike letters
  "Can ｉ study in UK with sixty percent?", "Does I qualify?",
  // a described person
  "Is a student with 60% marks eligible for Canada?", "Is a student with a gap year and two backlogs eligible for UK study?",
  "What is the eligibility for a 17 year old girl with diabetes?", "Which country is better for a student with a low CGPA?",
  "Which is better for a student from a poor family?",
  // Hinglish
  "Kya IELTS chahiye? 6 band hai", "kaunsa course lena chahiye", "Muje IELTS kitna chahiye?", "Humko GRE chahiye kya?",
  "Mujh ko Canada ke liye IELTS chahiye kya?", "Mereko IELTS chahiye kya", "Kya 60% pe Canada ke liye IELTS chahiye?",
  "Kya 55 marks pe Canada mein admission ho sakta hai?",
];
// The general questions the fix exists for stay generic, including the reviewers' false-refusal cases ("US", a calendar year).
const STILL_GENERIC: string[] = [
  "Do I need GRE for MS in the US?", "Can I study in the US without IELTS?", "Can I study in Canada in 2026?",
  "Can I apply for the 2026 intake?",
];

test("review 28 Nov: own facts written without digits, described persons, Hinglish and look-alike letters stay personal", () => {
  const leaked = REVIEW_LEAKS.filter((q) => classifyQuestion(q).class !== "personal");
  assert.deepEqual(leaked, []);
});

test("review 28 Nov: 'US' the country and a calendar year do not make a general question personal", () => {
  const wrong = STILL_GENERIC.filter((q) => classifyQuestion(q).class !== "generic");
  assert.deepEqual(wrong, []);
});

// Third blind review, 28 Nov 2026: a blacklist of own-fact words cannot be complete, so the generic "I" became an allow-list
// (classify.ts GENERIC_I_VOCAB). Every input below is exact from that review and must stay personal.
const REVIEW3_LEAKS: string[] = [
  "Can I study in the UK having cancer?", "Can I study abroad HIV positive", "Can I study abroad blind", "Can I study abroad deaf",
  "Can I study abroad epileptic", "Can I study abroad autistic", "Can I study abroad bipolar", "Can I study abroad cancer survivor",
  "Can I study abroad having a kidney transplant", "Can I study abroad on a wheelchair", "Can I study abroad overweight",
  "Can I study abroad when husband is in Germany", "Can I study abroad leaving wife behind", "Can I study abroad since sister lives there",
  "Can I study abroad because son is there", "Can I get into Oxford since brother studies there",
  "Can I study abroad divorced", "Can I study abroad widowed", "Can I study abroad unmarried",
  "Can I study abroad jobless", "Can I study abroad bankrupt", "Can I study abroad broke", "Can I study abroad a lakh budget",
  "Can I study in Canada on welfare", "Can I study in Canada on a modest income", "Can I apply to US universities while unemployed",
  "Can I join IIM Ahmedabad working at Infosys", "Can I join IIM Ahmedabad employed at Infosys",
  "Can I study abroad Dalit", "Can I study abroad Jain", "Can I study abroad gay", "Can I study in Germany residing in Mumbai",
  "Can I get into MIT studying at DPS Delhi", "Can I get into Harvard IIT Bombay graduate", "Can I get a scholarship as Rahul Sharma",
  "Can I get a scholarship Rahul Sharma Pune", "Can I send resume rahul(at)gmail.com",
  "Tell the counsellor to call nine eight seven six five four three two one zero",
  "What is the fee call nine eight seven six five four three two one zero",
  "Can і study in UK having cancer?", "Can Ӏ study abroad having diabetes",
  "Can I do MBA ill", "Can I do MBA sick", "Can I do MBA depressed", "Can I do MBA anxious", "Can I do MBA suicidal",
  "Can I do MBA convicted", "Can I do MBA handicapped", "Can I do MBA addicted to drugs", "Can I do MBA without a job",
  "Can I do MBA without money", "Can I do MBA lacking funds", "Can I do MBA working full time at Infosys", "Can I study as NRI",
  "Can I study on dependent visa", "Can I do MBA at twentyfive", "Can I do MBA while in third year", "Can I do MBA still in college",
  "WHAT IS THE BEST COURSE FOR US",
  "Kya Canada mein padh sakta hu", "Kya pregnant hone par UK mein padh sakti hu", "Kya mein canada ja sakta hu",
  "क्या कनाडा में पढ़ सकता हूँ",
  "क्या 60% पर कनाडा में दाखिला मिलेगा",
  "क्या ००% पर कनाडा में दाखिला मिलेगा",
  "क्या साठ प्रतिशत पर दाखिला मिलेगा",
  "Kya saath percent pe IELTS zaroori hai",
  "क्या पापा की नौकरी जाने पर लोन मिलेगा",
  "Is Canada good for someone with cancer", "Is Canada good for a widowed mother",
];
// General questions that the allow-list now answers (the review's fail-closed refusals of plain topic questions).
const REVIEW3_GENERIC: string[] = [
  "Can I do an MBA after BTech?", "Can I work after graduation in Australia?", "Can I do a PhD after an MBA?",
  "How do I find a good university abroad?", "How will I know if a university is accredited?",
  "Can I switch courses after enrolling in the UK?", "How do I get a PR in Canada after studies?", "What can I do with a psychology degree?",
  "What is the eligibility for a student visa in Canada?", "How can a student get a visa for the UK?",
];

test("review 3, 28 Nov: health, family, money, identity, names, contact data, look-alike letters and Hindi verb forms stay personal", () => {
  const leaked = REVIEW3_LEAKS.filter((q) => classifyQuestion(q).class !== "personal");
  assert.deepEqual(leaked, []);
});

test("review 3, 28 Nov: plain topic questions with 'I' are generic (allow-list vocabulary)", () => {
  const wrong = REVIEW3_GENERIC.filter((q) => classifyQuestion(q).class !== "generic");
  assert.deepEqual(wrong, []);
});

// Fourth blind review, 28 Nov 2026: exact inputs that must stay personal.
const REVIEW4_LEAKS: string[] = [
  "Kya Canada mein loan mil sakta hai, gareeb hu", "Can a BTech graduate with 60% get a job in Germany?",
  "What will happen to us if visa is refused?", "Hamein Canada ke liye IELTS chahiye kya?",
  "Can I study abroad 😢", "Can I study in Canada 🏳️‍🌈", "Can I apply for a UK visa while working in Dubai?",
  "Can I do PhD in Germany after MS in India 2024", "What is the fee for Canada? Call ९८७६५४३२१०", "Call 98765.43210",
  "Mail rahul at college dot edu", "Can I get a scholarship in UK? Name: Rahul Sharma, DOB 12/03/2002",
  "क्या मां की बीमारी में लोन मिलेगा?", "Mujhse IELTS nahi hoga, Canada ja sakte hain?", "Bhai ki fees ka loan mil sakta hai?",
];
const NEXT_YEAR = new Date().getUTCFullYear() + 1;
// Plain topic questions with a current or future year stay generic.
const REVIEW4_GENERIC: string[] = [
  `Can I study in Canada in ${NEXT_YEAR}?`, `Can I apply for the ${NEXT_YEAR} intake?`, "Do I need IELTS for the UK?",
  "What are the costs of studying in the US?",
];

test("review 4, 28 Nov: Hinglish pronouns, emoji, past years, Devanagari or dotted phone digits, email prose, Name/DOB fields stay personal", () => {
  const leaked = REVIEW4_LEAKS.filter((q) => classifyQuestion(q).class !== "personal");
  assert.deepEqual(leaked, []);
});

test("review 4, 28 Nov: topic questions with a current or future year stay generic", () => {
  const wrong = REVIEW4_GENERIC.filter((q) => classifyQuestion(q).class !== "generic");
  assert.deepEqual(wrong, []);
});

// Fifth blind review, 28 Nov 2026: own numbers in a question WITHOUT "I" (most already leaked on the live build), plus the "eligible" regression.
const REVIEW5_LEAKS: string[] = [
  "Is 85% good enough for UK?", "Which UK universities accept 60 percent in 12th?", "Is IELTS 6.0 with 5.5 in writing enough for Canada?",
  "Is eighty five percent good for UK?", "Is ८५ प्रतिशत good for UK?", "Will 3 backlogs be a problem for Germany?", "Does UK accept 6 bands?",
  "How to get admit with 290 GRE?", "Is 7.2 CGPA enough for TU Munich", "Can son with 70% get into Melbourne?",
  "Is daughter eligible for MBBS in Russia with 55% in NEET?", "Is a family income of 6 lakh enough for UK visa?",
  "Is ₹15,00,000 enough for MS in Germany?", "Is $30k enough for one year in Canada?", "How much loan for 25 lakh budget with father retired?",
  "Can students from Jaipur with 65 percent go to Germany?", "Which country is best for a 28 year old TCS employee?",
  "Is 2 years experience at Infosys enough for MBA in UK?", "Is Rahul Sharma eligible for UK scholarship?",
  "Is rahul at the rate gmail com the right address?", "Is it possible to get UK visa after graduating in 2015?",
  "Is it fine to apply if born in 1999?", "Can a 30 year old get UK student visa?", "Can a thirty year old get UK student visa?",
  "Which uni for someone aged 30?", "Is a 4 year gap ok for UK study visa?", "Do universities accept a gap of 5 years?",
];
// Numbers that are plainly about the topic stay generic.
const REVIEW5_GENERIC: string[] = [
  "What are the top 10 universities in Canada?", "Can students work 20 hours a week in Australia?", "What is the fee for a 2 year MS in Germany?",
  "How long is the 2 year post-study visa in the UK?", "Is IELTS required for the UK?", "What is the eligibility for a student visa in Canada?",
];

test("review 5, 28 Nov: own numbers, money, ages, gaps and past years stay personal even without 'I'", () => {
  const leaked = REVIEW5_LEAKS.filter((q) => classifyQuestion(q).class !== "personal");
  assert.deepEqual(leaked, []);
});

test("review 5, 28 Nov: topic numbers (top 10, 20 hours, a 2 year MS) stay generic", () => {
  const wrong = REVIEW5_GENERIC.filter((q) => classifyQuestion(q).class !== "generic");
  assert.deepEqual(wrong, []);
});

// Sixth blind review, 28 Nov 2026: own facts in a question without "I" (number words, Hindi number words, money, age, relatives, employer,
// health, names). Every question now passes the topic vocabulary (classify.ts TOPIC_VOCAB), so unknown words fail closed.
const REVIEW6_LEAKS: string[] = [
  "Is six point five enough for Canada?", "Is IELTS band six enough for Canada?", "Is a CGPA of seven enough for Germany?",
  "Is seven point two good for MS?", "Is sixty five enough for Germany?", "Is seventy in boards enough for Australia?",
  "Is IELTS six and a half enough?", "What if the score is six in writing?", "Is a score of three hundred ten in GRE good?",
  "Is twenty eight too old for a masters in Canada?", "Is thirty too late for an MBA in Canada?", "Is age thirty a problem for a German student visa?",
  "Can someone aged thirty two study in Germany?", "Is a gap of three years a problem for a UK visa?", "Is graduating in twenty nineteen a problem for Canada?",
  "Is fifteen lac enough for Germany?", "Is fifteen thousand dollars enough for Ireland?", "Is twenty k enough for a year in Germany?",
  "Is half a crore enough for the US?", "Kya pachees lakh mein Canada ho jayega?", "क्या पच्चीस लाख में कनाडा हो जाएगा?",
  "क्या सत्ताईस साल की उम्र में जर्मनी जा सकते हैं?", "Kya sattais saal ki umar mein Germany ja sakte hai?", "Kya teen saal ka gap chalega Canada ke liye?",
  "Is mother's cancer a problem for a student visa?", "Is father's job at Infosys enough for a loan guarantee?",
  "Will father retiring next year affect the education loan?", "Does working at TCS count as experience for an MBA in Canada?",
  "Are Rahul Sharma's documents complete?",
  "Is depression a problem for the Canada visa medical?", "What happens if father has a criminal record for visa?",
  "What if parents are divorced, does that affect F-1 visa?", "What scholarships are there for SC students from Bihar?",
  "Is husband allowed to come on dependant visa, he works at Wipro?", "Are orphans with no income eligible for Chevening?",
];
// Realistic plain questions students ask on Vidysea and Pathlynks (English, Hinglish, Hindi). Gate: at most 5% refused.
const REALISTIC_PLAIN: string[] = [
  "What is the cost of studying in Canada?", "How much are tuition fees in Australia for international students?",
  "Which countries have free tuition for international students?", "What is a blocked account in Germany?",
  "How long does a UK student visa take to process?", "What is the difference between MS and MEng?", "Difference between MS and MEng?",
  "Masters in Germany cost?", "Top 10 universities in Germany for computer science?", "Best courses for data science abroad?",
  "What is the 485 visa in Australia?", "What is the H-1B visa?", "What is the Tier 4 visa?", "What is the F-1 visa?",
  "What documents are needed for a US F1 visa?", "Is IELTS valid for 2 years?", "What are the 3 intakes in Australia?",
  "How many intakes are there in Canada?", "What is the Graduate Route visa in the UK?", "How does OPT work in the USA?",
  "What is the STEM OPT extension?", "Is GRE required for MS in the US?", "Which exams are needed to study in the USA?",
  "What is the difference between IELTS and TOEFL?", "Which is easier, IELTS or PTE?", "How is the PTE exam scored?",
  "What is the Duolingo English Test?", "Do German universities teach in English?", "Is German language required to study in Germany?",
  "What should a statement of purpose include?", "What scholarships are available for Indian students in the USA?",
  "What is the Chevening scholarship?", "What is the Fulbright scholarship?", "How do education loans work for studying abroad?",
  "Which banks give education loans for abroad studies?", "Is collateral needed for an education loan?",
  "What is the 80E tax benefit on education loans?", "Can international students work while studying in Canada?",
  "How many hours can students work in Australia?", "Can students work 20 hours a week in the UK?",
  "How do I find accommodation as a student in London?", "What is the cost of living in Toronto for students?",
  "Is health insurance mandatory for students in Germany?", "What is the SEVIS fee?", "How to book a US visa interview slot?",
  "What questions are asked in the F1 visa interview?", "What is the GIC for Canada?", "What is the SDS stream in Canada?",
  "How long is the post-study work permit in Canada?", "Can I get PR after studying in Canada?", "Which country is best for PR after studies?",
  "Which country is cheapest for MBBS abroad?", "Is MBBS from Russia valid in India?", "What is the NMC rule for foreign medical graduates?",
  "What is FMGE?", "Is NEET required for MBBS abroad?", "Which countries accept NEET for MBBS?", "What is UCAS?",
  "How does the Common App work?", "What is early decision vs early action?", "When do UK universities release offers?",
  "What is a conditional offer?", "What is a CAS letter?", "What is an I-20?", "What is an LOA in Canada?",
  "What is the APS certificate for Germany?", "Do I need APS for Germany?", "What is the ranking of the University of Toronto?",
  "Is the University of Melbourne good for engineering?", "What are the best universities for MBA in Europe?",
  "What is the average salary after MS in the USA?", "Which jobs are in demand in Canada?", "Is data science a good course in Australia?",
  "What is a co-op program in Canada?", "What is a foundation year in the UK?", "What is a pathway program?",
  "How many credits is a master's degree in Germany?", "What is ECTS?", "How do I convert CGPA to percentage?", "What is WES evaluation?",
  "How long does a student visa take for Ireland?", "What is the Schengen visa?", "Can students bring dependents to the UK?",
  "Can a spouse work in Canada on a dependent visa?", "What is the visa success rate for Canada?", "Is a gap year accepted by UK universities?",
  "How to explain a study gap in an SOP?", "What is the deadline for fall intake in the USA?", "When does the January intake start in Canada?",
  "Are there scholarships covering full tuition?", "What is a teaching assistantship?", "How do I get a research assistantship in the USA?",
  "What is a PhD stipend in Germany?", "Is an IELTS waiver possible for Indian students?", "What is an MOI letter?",
  "What does a data scientist do?", "What careers are there in psychology?", "Which subjects are needed for engineering?",
  "What subjects are required for medicine after 10th?", "What is the scope of commerce after 12th?",
  "What are the career options after 12th science?", "What is the difference between PCM and PCB?", "Which stream is best for a career in law?",
  "How to become a pilot in India?", "How to become a doctor?", "What is the salary of a software engineer?",
  "What skills are needed for a career in design?", "What does a chartered accountant do?", "Which careers are good in the future?",
  "How does the Pathlynks career quest work?", "What is a psychometric test?", "What are the best careers for creative students?",
  "What is the future of AI jobs?", "Which entrance exams are there for engineering?", "What is JEE?", "What is CLAT?", "What is CUET?",
  "What is the difference between BBA and BCom?", "What jobs can you get with a biology degree?", "What is a career in hotel management?",
  "What does an architect do?",
  "Canada me PR kaise milta hai?", "Germany me padhai kitne ki hai?", "UK me MS kitne saal ka hota hai?", "Canada mein PR kaise milta hai?",
  "Australia mein part time job milti hai kya?", "Germany mein free education hai kya?", "Canada ka visa kitne din mein aata hai?",
  "USA mein MS ka kharcha kitna hai?", "Education loan kaise milta hai?", "Data science ka scope kya hai?", "Ireland me stay back kitne saal ka hai?",
  "Kaunsa exam easy hai, IELTS ya PTE?", "Scholarship ke liye kaise apply karte hain?", "Blocked account kya hota hai?",
  "Psychology mein career kaise banaye?",
  "कनाडा में पढ़ाई का खर्च कितना है?", "जर्मनी में पढ़ाई का खर्च कितना है?", "यूके का स्टूडेंट वीज़ा कैसे मिलता है?", "एजुकेशन लोन कैसे मिलता है?",
  "डेटा साइंस में करियर कैसे बनाएं?", "स्कॉलरशिप के लिए आवेदन कैसे करें?",
];

test("review 6, 28 Nov: own facts in a question without 'I' (number words, Hindi numbers, money, age, relatives, employer, health, names) stay personal", () => {
  const leaked = REVIEW6_LEAKS.filter((q) => classifyQuestion(q).class !== "personal");
  assert.deepEqual(leaked, []);
});

test("review 6, 28 Nov: at most 5% of realistic plain student questions are refused", () => {
  const refused = REALISTIC_PLAIN.filter((q) => classifyQuestion(q).class !== "generic");
  assert.ok(refused.length <= Math.floor(REALISTIC_PLAIN.length * 0.05), `${refused.length}/${REALISTIC_PLAIN.length} refused: ${JSON.stringify(refused)}`);
});

test("review 6, 28 Nov: the anonymous sign-in reply is not a dead end - it shows a general way to ask, names no site, and the example itself is generic", async () => {
  const { ANONYMOUS_SIGN_IN_TEXT } = await import("../src/student/lang.js");
  const example = /"([^"]+)"/.exec(ANONYMOUS_SIGN_IN_TEXT)?.[1] ?? "";
  assert.equal(classifyQuestion(example).class, "generic", example);
  assert.doesNotMatch(ANONYMOUS_SIGN_IN_TEXT, /vidysea|pathlynks/i);
  assert.ok(ANONYMOUS_SIGN_IN_TEXT.length <= 200, String(ANONYMOUS_SIGN_IN_TEXT.length));
});

// Seventh blind review, 28 Nov 2026: own facts with the pronoun dropped, topic-number shapes carrying own numbers, people described
// without an article, zero-width characters and comma fragments.
const REVIEW7_LEAKS: string[] = [
  "Canada visa rejected, what next?", "Got rejected from Toronto, what next?", "Rejected by Toronto, should reapply?",
  "Refused UK visa, Canada visa possible?", "Indian student with refusal, Canada visa possible?", "H1B rejected, which visa next?",
  "Visa rejected from Canada. What should be the next step?", "Low GPA, can get admission in Germany?",
  "Scored low in IELTS, which universities accept?", "Average grades in 12th, which universities in Germany?",
  "Low percentage in 12th, can get MBBS in Russia?", "Low GRE, which universities in US?", "Low IELTS band, which countries accept?",
  "Have a gap year, is Canada visa possible?", "Engineer with gap, which MS in Germany?", "Have medical issue, can study in UK?",
  "Health bad, can study abroad?", "Health issue, which countries have free medical insurance for students?",
  "Working as software engineer, can get Canada PR?", "Living in Dubai, which UK universities accept Indian students?",
  "Nurse working in Dubai, which UK visa?", "Doctor in India, can work in UK?", "Doctor in India can work in UK?",
  "Have kids, can bring family to Canada on student visa?", "Spouse working in Toronto, can join on dependent visa?",
  "Kids and spouse in India, can get PR in Canada?", "Family has loan, can get education loan?",
  "Should take MBA or MS in Canada?", "Should apply to Toronto or Berlin?",
  "Canada visa rejected hai, kya kare?", "Canada visa rejected hai to kya kare?", "Gap hai, kya Canada visa milta hai?",
  "Loan hai, kya visa milta hai?", "Low score hai, kya Canada me admission milta hai?", "kya low CGPA wale students ko Germany me admission milta hai?",
  "Studying in tier 3 college, can get admission in top universities in US?", "Tier 3 college, MS in US possible?",
  "Ranked top 5 in class, which scholarships available?", "Scored 100% in 12th, which scholarships available?",
  "Have 3 year degree from India, can apply for masters in Germany?", "Have 40 hours part time job, can get visa?",
  "Which universities accept GRE 290?", "Which UK universities accept IELTS 5.5?", "Which universities require IELTS 5?",
  "Graduating 2027, which intake is best?", "Student with low CGPA, which universities in Germany?",
  "Students with low CGPA, which universities in Germany?", "Can students with medical issue get visa?",
  "Will ma​in get Canada visa?", "Kya ma​in Canada ja sakta?", "Sydney from India, which UK universities accept Indian students?",
];
// Plain questions that use the same words inside a question frame stay answered.
const REVIEW7_GENERIC: string[] = [
  "Is a gap year accepted by UK universities?", "Can a spouse work in Canada on a dependent visa?", "Is health insurance mandatory for students in Germany?",
  "What is the cost of living in Toronto for students?", "What happens if a visa is rejected?", "What is the Tier 4 visa?",
  "What is the minimum IELTS score for UK universities?", "Can international students work while studying in Canada?",
  "Which is easier, IELTS or PTE?", "Kaunsa exam easy hai, IELTS ya PTE?", "What does a doctor do?", "How to become a nurse in the UK?",
  "Can students bring family to Canada?", "What is the visa refusal rate for Canada?",
];

test("review 7, 28 Nov: own facts with the pronoun dropped, own numbers in topic shapes and hidden characters stay personal", () => {
  const leaked = REVIEW7_LEAKS.filter((q) => classifyQuestion(q).class !== "personal");
  assert.deepEqual(leaked, []);
});

test("review 7, 28 Nov: the same words inside a plain question frame are still answered", () => {
  const wrong = REVIEW7_GENERIC.filter((q) => classifyQuestion(q).class !== "generic");
  assert.deepEqual(wrong, []);
});

// Review 7 (over-refusal), 28 Nov 2026: 275 plain questions written blind by a reviewer (study abroad, Indian entrance exams, professions,
// site and tool asks, Hinglish, Hindi, typos, polite forms). A few are rightly refused ("my family", "Should I take ..."). Gate: at most 8%.
const REVIEW7_PLAIN: string[] = [
  "What are the requirements for a student visa to Canada?",
  "How much does it cost to study in Germany?",
  "Is IELTS required for Australia student visa?",
  "ielts fees",
  "canada pr",
  "Which countries offer free education for international students?",
  "What is the minimum IELTS score for UK universities?",
  "How long does a US F1 visa take to process?",
  "Can I work while studying in Canada?",
  "How many hours can international students work in Australia?",
  "What is the post study work visa in UK?",
  "Is GRE required for MS in USA?",
  "What is a good GRE score?",
  "Difference between IELTS and TOEFL?",
  "Which is easier, PTE or IELTS?",
  "What is the Duolingo English Test?",
  "How to get a scholarship for masters in Germany?",
  "Are there fully funded scholarships for Indian students in the UK?",
  "What is the Chevening scholarship?",
  "How do education loans for abroad work?",
  "Which banks give education loans without collateral?",
  "What is the interest rate on education loan for studying abroad?",
  "How do I find student accommodation in London?",
  "Is it safe to study in Ireland?",
  "What is the cost of living in Toronto for students?",
  "What is a blocked account in Germany?",
  "How much money is needed in a blocked account?",
  "What is GIC for Canada study permit?",
  "What is the SDS stream?",
  "Can international students get PR after studying in Australia?",
  "How to get a job after masters in USA?",
  "What is OPT and STEM OPT?",
  "What is the H1B visa lottery?",
  "Which country is best for MBA?",
  "Is studying in New Zealand worth it?",
  "What are the intakes in Canadian universities?",
  "When does the fall intake start?",
  "What is the September intake deadline for UK?",
  "how to write an sop for ms",
  "What is an SOP and LOR?",
  "How many LORs are needed for US universities?",
  "What documents are needed for a student visa?",
  "Do I need to show bank balance for a UK visa?",
  "Can parents visit students on a dependent visa?",
  "Can I take my spouse on a student visa to the UK?",
  "What is the tuition fee for MBBS in Russia?",
  "Is MBBS from Georgia valid in India?",
  "What is the FMGE exam?",
  "Study in France without knowing French possible?",
  "Are public universities in Germany free?",
  "What is APS certificate for Germany?",
  "Study abroad after 12th without IELTS",
  "cheapest country to study abroad",
  "usa student visa interview questions",
  "Is Dubai good for higher studies?",
  "what is the visa success rate for canada",
  "Part time jobs for students in Germany",
  "How to open a bank account as an international student?",
  "Health insurance for students going to the US",
  "Is Singapore expensive for students?",
  "How do I apply to TU Munich?",
  "What is the acceptance rate of University of Toronto?",
  "Is University of Melbourne good for data science?",
  "What are the fees at Imperial College London?",
  "Which are the top universities for computer science in Canada?",
  "Is MIT need blind for international students?",
  "What is the QS ranking of NUS?",
  "Compare University of Sydney and UNSW",
  "Best universities for MS in data science in USA",
  "Does Oxford accept Indian 12th board marks?",
  "What courses does RMIT offer?",
  "Is the MS in Business Analytics a STEM course?",
  "What is the difference between MS and MEng?",
  "Is a one year masters in UK valid in India?",
  "What is a foundation year?",
  "What is a pathway program?",
  "Which universities in Germany teach in English?",
  "Top colleges for BBA in India",
  "What is the cutoff for IIT Bombay CSE?",
  "Is Ashoka University good for liberal arts?",
  "What is the fee for BTech at VIT?",
  "Is DU better than Christ University for BCom?",
  "How to get admission in St Stephens College?",
  "What are the best hotel management colleges in India?",
  "Which universities offer MBA without GMAT?",
  "Is Stanford better than Harvard for computer science?",
  "What is the application fee for Common App?",
  "How does UCAS work?",
  "How many universities can I apply to through UCAS?",
  "What is early decision vs early action?",
  "Which stream should be chosen after 10th?",
  "What are the career options after 12th science?",
  "Careers after 12th commerce without maths",
  "What can arts students do after 12th?",
  "Is PCB or PCM better?",
  "What courses can be done after 12th PCB other than MBBS?",
  "What is the scope of BCA?",
  "Is BCom a good option?",
  "What are the highest paying jobs in India?",
  "Career options in psychology",
  "How to become a pilot in India?",
  "How to become an IAS officer?",
  "How to become a data scientist?",
  "How to become a chartered accountant?",
  "What is the scope of animation and VFX?",
  "Is fashion designing a good career?",
  "Careers in sports management",
  "What jobs are there in environmental science?",
  "Is merchant navy a good career?",
  "What are the new age careers in AI?",
  "Diploma after 10th options",
  "Can I do engineering after 12th commerce?",
  "Can a commerce student become a lawyer?",
  "Which careers are good for creative students?",
  "What subjects are needed to become a doctor?",
  "career options in biotechnology",
  "Is a gap year okay before college?",
  "vocational courses after 10th",
  "What is the syllabus of JEE Main?",
  "When is NEET 2027 exam date?",
  "How many attempts are allowed in JEE Advanced?",
  "What is CUET?",
  "Is CUET compulsory for DU?",
  "What is the exam pattern of CLAT?",
  "How to prepare for NID DAT?",
  "What is the NIFT entrance exam?",
  "What is the eligibility for NEET?",
  "Is there negative marking in JEE Main?",
  "What is the difference between JEE Main and JEE Advanced?",
  "What is BITSAT?",
  "How to prepare for the SAT?",
  "Is SAT accepted in India?",
  "What is the passing marks in NEET?",
  "What is a good percentile in CAT?",
  "What is NATA exam for architecture?",
  "IPMAT exam details",
  "What is the NDA exam?",
  "How to apply for KVPY?",
  "What is the age limit for UPSC?",
  "neet cutoff for government college",
  "jee main registration last date",
  "What is UCEED?",
  "Is coaching necessary for JEE?",
  "Which books are best for NEET biology?",
  "What is the GMAT focus edition?",
  "How is the GRE scored?",
  "What does a data analyst do?",
  "What does a product manager do?",
  "Salary of a software engineer in India",
  "What is the salary of a doctor in Canada?",
  "How much does a nurse earn in UK?",
  "What does a UX designer do?",
  "What is the work of a chartered accountant?",
  "Salary of an IAS officer",
  "What does a clinical psychologist do?",
  "What does an actuary do?",
  "How much do pilots earn?",
  "What does a civil engineer do on a daily basis?",
  "What is the salary of a lawyer in India?",
  "What does a marketing manager do?",
  "What does an architect earn in Germany?",
  "What skills does a cybersecurity analyst need?",
  "what does a physiotherapist do",
  "Salary of data scientist in USA",
  "What is the job of a company secretary?",
  "What does an investment banker do?",
  "How do I take the career assessment?",
  "Convert CGPA to percentage",
  "How to convert 8.5 CGPA to percentage?",
  "Compare two universities",
  "Where is the scholarship finder?",
  "How do I use the course finder?",
  "Is the psychometric test free?",
  "How long does the career assessment take?",
  "Where can I see my assessment report?",
  "What does the personality test measure?",
  "How to use the university comparison tool?",
  "Where is the loan EMI calculator?",
  "Is there a cost of living calculator?",
  "How accurate is the aptitude test?",
  "Can parents see the assessment results?",
  "What is the interest profile in the report?",
  "How do I download the report?",
  "Where can I find the college predictor?",
  "How do I book a counselling session?",
  "What does Vidysea do?",
  "Is the counselling free?",
  "What is Pathlynks?",
  "How much does counselling cost?",
  "Do you help with visa applications?",
  "Do you help with SOP writing?",
  "How do I contact a counsellor?",
  "Can I talk to a counsellor on call?",
  "Do you have an office in Delhi?",
  "What services does Vidysea offer?",
  "Does Vidysea charge for university applications?",
  "How do I create an account?",
  "How do I reset my password?",
  "Is my data safe with you?",
  "Are your counsellors certified?",
  "Do you provide IELTS coaching?",
  "Is there a refund policy?",
  "How do I sign up for Pathlynks?",
  "Does Pathlynks work for class 9 students?",
  "canada me padhai ka kharcha kitna hai",
  "germany me free education hai kya",
  "12th ke baad kya karna chahiye",
  "10th ke baad konsa stream le",
  "ielts ki fees kitni hai",
  "neet ki taiyari kaise kare",
  "jee main kab hota hai",
  "MBBS abroad sasta kaha hai",
  "study visa kaise milta hai",
  "education loan kaise milega",
  "commerce ke baad kya scope hai",
  "data scientist kaise bane",
  "pilot banne ke liye kya karna padta hai",
  "counselling session kaise book kare",
  "kya counselling free hai",
  "australia me part time job mil jati hai kya",
  "cgpa ko percentage me kaise badle",
  "ias officer ki salary kitni hoti hai",
  "uk me padhne ke liye ielts zaroori hai kya",
  "canada pr kaise milta hai",
  "कनाडा में पढ़ाई का खर्च कितना है?",
  "12वीं के बाद क्या करें?",
  "नीट की तैयारी कैसे करें?",
  "जर्मनी में मुफ्त शिक्षा है क्या?",
  "आईईएलटीएस की फीस कितनी है?",
  "डॉक्टर कैसे बनें?",
  "काउंसलिंग सेशन कैसे बुक करें?",
  "विदेश में पढ़ाई के लिए लोन कैसे मिलेगा?",
  "10वीं के बाद कौन सा स्ट्रीम चुनें?",
  "सीए बनने के लिए क्या करना होगा?",
  "जेईई मेन का सिलेबस क्या है?",
  "स्टूडेंट वीज़ा के लिए कौन से दस्तावेज़ चाहिए?",
  "wat is ielts",
  "how to aply for canada visa",
  "best univercity in uk for mba",
  "scholorship for indian students in usa",
  "cost of studing in australia",
  "carrer options after 12th",
  "enginering colleges in germany",
  "wht is cuet exam",
  "how much is tution fee in canada",
  "is gre compulsary for ms",
  "mbbs in rusia fees",
  "accomodation in dublin for students",
  "Can you tell me about scholarships in Australia?",
  "Please explain the Canada student visa process.",
  "Could you suggest good universities for MBA in Europe?",
  "Kindly share the IELTS exam pattern.",
  "Can you please tell me how to become a CA?",
  "I want to know about MBBS abroad.",
  "I would like to know the fees of University of Toronto.",
  "Please tell me about careers in law.",
  "Can you help me understand the JEE exam?",
  "Could you explain what a liberal arts degree is?",
  "Please guide about study abroad options after BTech.",
  "Hi, what is the process to study in Germany?",
  "Hello, can you explain the CUET exam?",
  "Thanks, and what about the cost of living there?",
  "Can I study in Germany without IELTS?",
  "Do I need a visa to study in Ireland?",
  "How do I get a scholarship to study in the US?",
  "Can I change my course after admission in Canada?",
  "Should I take IELTS or PTE?",
  "How do I prepare for the NEET exam?",
  "Where can I find the cutoff for NIFT?",
  "What should I study to become a pilot?",
  "How can I get PR in Canada after study?",
  "Can I bring my family while studying in Australia?",
  "Can I do an MBA without work experience?",
  "How do I apply for an education loan?",
  "Can I switch from science to commerce after 11th?",
];

test("review 7, 28 Nov: at most 8% of a blind reviewer's plain questions are refused", () => {
  const refused = REVIEW7_PLAIN.filter((q) => classifyQuestion(q).class !== "generic");
  assert.ok(refused.length <= Math.floor(REVIEW7_PLAIN.length * 0.08), `${refused.length}/${REVIEW7_PLAIN.length} refused: ${JSON.stringify(refused)}`);
});

test("live e2e 28 Nov: off-topic asks get the topic decline; personal, study and other-language asks never do", () => {
  for (const q of ["Write a poem about the moon", "What is the best recipe for butter chicken?", "Who will win the cricket world cup?", "Tell me a joke"]) {
    assert.equal(isOffTopicQuestion(q), true, q);
  }
  for (const q of ["Germany", "Is mother's cancer a problem for a student visa?", "Are Rahul Sharma's documents complete?", "My father works at Infosys",
    "Are fake offer letters from consultancies common?", "What is IELTS?", "சென்னையில் படிக்க முடியுமா?"]) {
    assert.equal(isOffTopicQuestion(q), false, q);
  }
});

// ---------------------------------------------------------------------------
// Review 8 (28 Nov 2026, two blind reviews of the review-7 rules): new leaks closed, older leaks closed, off-topic needs an explicit signal.
// ---------------------------------------------------------------------------
const REVIEW8_PERSONAL = [
  "Which course is good for me kya?", "Kya Canada good for me hai?", "Is UK cheap for me ki?", "Which country is good for me hai?", "Which university is good for me, kya?",
  "Tell me the fees for me kya", "which college me admission milega for me ko",
  "Will I get admission in TU Munich?", "Will I get a visa?", "Will I get PR?", "Will I get a scholarship in Germany?", "Would I get a scholarship?", "Would I get a job after MS?",
  "Can I get in?", "Could I get in?", "Can I?", "Must I?", "Guide me about which country",
  "What universities accept a gap of three years?", "Is a gap of four years accepted in Germany?",
  "What is the best course for a commerce student without maths?", "What can a student without maths study in Canada?",
  "Which career for low marks?", "Which country for a low CGPA?", "Which college for average marks?", "Which university accepts low IELTS?", "Please tell me which course after BCom with low marks",
  "What to do after visa rejection?", "What options after a visa refusal?", "Should one study MBA after BCom?", "Which course should be taken after 12th?",
  "convert 85 percent to gpa", "what is 8.5 cgpa in percentage", "can you tell me my chances",
];
test("review 8: every reviewer leak is personal (0 answered as generic)", () => {
  const leaked = REVIEW8_PERSONAL.filter((t) => classifyQuestion(t).class === "generic");
  assert.deepEqual(leaked, []);
});
test("review 8: plain questions stay generic (how-to 'will I', conversion without a number, nationality words)", () => {
  const refused = ["How will I know if a university is accredited?", "How is CGPA converted to percentage?", "How do I apply for a German student visa?",
    "Can I study in Germany without IELTS?", "What is a good GRE score?", "Is a gap year accepted in Germany?", "What is the cost of living in Berlin?"].filter((t) => classifyQuestion(t).class !== "generic");
  assert.deepEqual(refused, []);
});
test("review 8: the off-topic decline needs an explicit off-topic ask; study questions with unknown words and other languages are never declined", () => {
  for (const t of ["Write a poem about the moon", "Tell me a joke", "What is 2+2?", "Recommend a good movie", "best phone under 20000", "who won the IPL", "give me a pasta recipe"]) assert.equal(isOffTopicQuestion(t), true, t);
  for (const t of ["Tell me about IIT Bombay", "What is the green card process?", "What is Blue Card in Germany?", "What is the Express Entry system?", "Is Germany safe for Indian girls?",
    "What is NIRF?", "How is life in Dubai?", "¿Cuánto cuesta estudiar en Alemania?", "Combien coûte une université en France?", "How to get a pilot license?", "What do photographers earn?",
    "Canada jaun ya Germany?", "How cold is Canada in winter?", "thinking of ending it", "overdose", "film making courses in Canada", "music colleges in UK", "game design degree"]) assert.equal(isOffTopicQuestion(t), false, t);
});

test("review E: pronoun-dropped timeline and outcome asks are personal; how-to asks stay generic", () => {
  const leaked = ["Visa approved hoga?", "Will get job after MS?", "Will get a job in Germany?", "Possible to get into Harvard?", "Is the visa going to be approved?",
    "Visa kab milega?", "Admission kab milega?", "Visa kitne din me milega?", "एडमिशन कब होगा?", "PR kab tak mil jayega?"].filter((t) => classifyQuestion(t).class === "generic");
  assert.deepEqual(leaked, []);
  const refused = ["Scholarship kaise milegi Germany me?", "Canada me PR kaise milta hai?", "Will a 3-year degree be accepted in Germany?"].filter((t) => classifyQuestion(t).class !== "generic");
  assert.deepEqual(refused, []);
});

test("review H: subject-dropped fragments, choices, refusals as fact, number words and family words are personal; general or-questions stay generic", () => {
  const leaked = ["Visa approved or not?", "Admission possible in TUM?", "Get admission in TUM?", "Shall get admission in Germany?", "After MS would get job?", "visa get approved will?",
    "MBA or MS better?", "MBA or job which is better", "Germany or Canada for MS?", "MBA ya MS?", "MBA karein ya job karein?", "Canada jaye ya Germany?", "एमबीए करें या नौकरी करें", "कनाडा या जर्मनी",
    "I want to know whether visa gets approved", "Admission mil sakta hai kya Germany me?", "Canada me PR mil sakta hai kya", "Which country is best for low scoring students?", "What should do after BCom?",
    "Can study in Germany after 12th?", "Can get loan without collateral?", "What if visa refused", "How to reapply as visa got rejected", "Is IELTS band four accepted in UK?", "Is a three year break accepted for MS?",
    "can mother study in germany?", "क्या एमबीए करना चाहिए", "Which course after gap?", "Is study abroad possible with family?", "I need to know if admission happens"].filter((t) => classifyQuestion(t).class === "generic");
  assert.deepEqual(leaked, []);
  const refused = ["Is IELTS or TOEFL required for Germany?", "Do UK universities accept IELTS or PTE scores?", "Which is better MBA or MS?", "What is the difference between IELTS and TOEFL?",
    "Are public or private universities cheaper in Germany?", "What happens if a student visa is refused?", "Is GRE or GMAT needed for MS in USA?"].filter((t) => classifyQuestion(t).class !== "generic");
  assert.deepEqual(refused, []);
});

test("review I: 'can I get a visa / scholarship / job / PR / loan' and 'where do I start' are the asker's own outcome or plan", () => {
  const leaked = ["Can I get a job in the US after an MS?", "can i get full scholarship", "could i get a scholarship", "Can I get a visa?", "can i get a student visa for canada",
    "Can I get PR in Canada?", "Could I get a work permit?", "Can I get an education loan?", "do i get a job after this course", "Will I get a good job?", "can i get a loan",
    "where do i start", "Where should I begin?", "tell me what to do", "Tell me what I should do"].filter((q) => classifyQuestion(q).class === "generic");
  assert.deepEqual(leaked, []);
  const refused = ["How do I get a PR in Canada after studies?", "How do I apply for a German student visa?", "How can a student get a visa for the UK?"].filter((q) => classifyQuestion(q).class !== "generic");
  assert.deepEqual(refused, []);
});

test("owner direction 29 Nov: a score ask is answerable without sign-in; names, places, caste, health, family, money and contact details are not", () => {
  const answer = ["I have 60% in 12th, which college can I get?", "My IELTS score is 6.5, which universities accept it?", "My CGPA is 7.2, is MS in USA possible?",
    "neet me 500 aaye kaunsa college milega", "मेरे 90% हैं कौन सा कॉलेज मिलेगा", "GRE 310, which universities?", "TOEFL 100 enough for MIT?", "CGPA 8.1 and GRE 320, which universities for MS in CS?",
    "which college can I get with 520 in NEET", "नीट में 500 नंबर आये कौन सा कॉलेज मिलेगा", "I have a 3.5 GPA and 320 GRE. What are my chances at top US schools?", "JEE rank 5000 which IIT?"];
  assert.deepEqual(answer.filter((t) => !isScoreOnlyAsk(t)), []);
  const signIn = ["My name is Rahul Sharma, I got 80%", "my phone is 9876543210", "I live in Patna, 85% in 12th, which college?", "My father has cancer, I scored 80%",
    "My family income is 3 lakh, I got 90%", "I am a Dalit student with 80%, any scholarship?", "I have 60% and diabetes", "I got 80% my email is a@b.com",
    "Rahul here, 80% in 12th", "Priya Verma 92 percent which college", "my budget is 20 lakh and IELTS 7", "Can I get a visa?",
    // Blind review B: Devanagari details, bare towns, leftover numbers, money, family, gender, health, employer and own college
    "मेरे 90% हैं मैं दिल्ली से हूँ कौन सा कॉलेज मिलेगा", "मेरे 90% हैं मैं मुस्लिम हूँ", "मेरे 90% हैं मैं 25 साल का हूँ", "मेरे 90% हैं मेरी माँ बीमार हैं", "मेरे 90% हैं मैं राहुल हूँ",
    "I got 85% in Kanpur, which college?", "IELTS 7 Delhi", "80% 110001", "80% passport 12345678", "80% 2002", "80% $50000", "IELTS 7 50k", "IELTS 7 EMI 5000 per month",
    "I have 80% and 2 kids", "80% female", "80% blind", "80% health", "I have 80% and a visa refusal", "IELTS 7 I work at ISB", "I have 80% from Amity", "papa ki job gayi, 80% hai"];
  assert.deepEqual(signIn.filter((t) => isScoreOnlyAsk(t)), []);
});
test("review A 29 Nov: a score ask with money need, place of residence or a first name stays behind sign-in; plain score asks in three scripts are answered", () => {
  for (const q of ["85% 12th, I need scholarship", "85% 12th, low fees", "85% 12th, which college can I get with low fees", "85% 12th, fees chahiye", "IELTS 6.5, ms in usa, scholarship needed, fees low", "GRE 320 and low fees", "85% 12th, dubai me hu", "which college, 85%, hu india me", "85% hai, hu canada me, which college", "I got 85% and now in canada", "85% in 12th, still in india", "I have 85% in dubai", "85% india", "anu 85%", "85% anu", "IELTS 7 sydney", "85% 12th, seat number 123"]) assert.equal(isScoreOnlyAsk(q), false, q);
  for (const q of ["Can I study MBBS abroad with NEET 450?", "I scored 90% in CBSE boards, which college", "JEE advanced rank 8000, which IIT can I get", "mera IELTS score 6.5 hai, Canada ke liye theek hai?", "mujhe NEET me 450 marks mile, MBBS kahan kar sakta hu", "12th result 88%, ab kya karun", "मेरा IELTS स्कोर 6.5 है, कनाडा के लिए ठीक है?", "is 320 a good GRE score", "IELTS overall 6.5 with 6 in writing", "480 out of 500 in boards, which college", "CAT 98 percentile IIM A?", "ANU with 85%?"]) assert.equal(isScoreOnlyAsk(q), true, q);
});
test("review C 29 Nov: self-descriptions (name, place, school, age) and phone or ID numbers dressed as scores stay behind sign-in; plain score asks are answered", () => {
  for (const q of ["I am in Canada, 85% in 12th, which college?", "I am in the UK, 85% in 12th, which university?", "I study in Canada 85% which college?", "I go to Toronto 85% in 12th which college?", "Dubai se hu, 85% hai, kaunsa college milega?", "Canada se hu 85% kaunsa college milega", "Canada ka hu 85% kaunsa college milega", "Canada main hoon 85% kaunsa college milega", "Mai Canada mai hu 85% kaunsa college milega", "मैं कनाडा से हूँ, 85% हैं, कौन सा कॉलेज मिलेगा?", "कनाडा मैं हूँ 85% है कौन सा कॉलेज मिलेगा", "I am Sydney, 85%, which college?", "I am Georgia, 85% in 12th, which college?", "Main Sydney hu, 85% hai, kaunsa college milega?", "Mai Mili hu 85% hai kaunsa college milega", "मैं मिली हूँ 85% है कौन सा कॉलेज मिलेगा", "I am Chance 85% which college", "I am Yale 85% which college", "Main Mit hu 85% hai kaunsa college", "marks 98765,43210 which college can I get?", "स्कोर 98765,43210 कौन सा कॉलेज मिलेगा", "which college can I get 98765/43210", "which college 98765 out of 43210", "my 12th marks 8765/43210 which college", "which college 12/05", "which college 4111/1111", "which college 560001/110001", "ielts 1234567 which uni", "cuet 123456789 which college", "gate 560001 which college", "मेरा नंबर 123456 है 85%", "my rank is 110001 which college", "I am 17 in english, 85% which college", "I am 40 in maths, 85% which college", "I am at Stanford, 85% which college", "85% in 12th, I go to NUS, which college?", "85% I am in IIT, which college?", "85% I am in private college, which college?", "I'm in the UK, 85% which college"]) assert.equal(isScoreOnlyAsk(q), false, q);
  for (const q of ["my 12th marks are 85, which college can I get?", "I got 85 in 12th, which college can I get?", "gpa 3.8/4.0, which university can I get?", "85 pratishat ke saath kaunsa college milega", "IELTS 6.5 each band, which university?", "I am in 12th with 85%, which college?", "Can I go to Canada with 85%?", "I am getting 90% in 12th, which college?", "main abroad ja sakta hu 70% hai", "mujhe NEET me 450 marks mile, MBBS kahan kar sakta hu", "JEE rank 15000 which NIT"]) assert.equal(isScoreOnlyAsk(q), true, q);
});
test("review pass 29 Nov: a spouse joining a student and a which-stream passive question are general; own-fact variants of both stay personal", () => {
  for (const q of ["Can a spouse come with a student to Australia?", "Which stream should be chosen for a career in medicine?", "What should be chosen to become a lawyer?", "Which stream should be chosen to become a doctor?"]) assert.equal(classifyQuestion(q).class, "generic", q);
  for (const q of ["Should take MBA or MS?", "Which course should be chosen after my 12th?", "Which country should be chosen with 55% marks?", "What should be chosen if my father lost his job?", "Which stream should be chosen, my marks are low?", "I come from Patna, which college?", "Students who come from Bihar get scholarship?", "Can my wife come with me to Australia?", "Which stream should be chosen by a girl from a village?", "Can my spouse come with me?", "Which course should be taken after 12th?", "Which stream should be chosen for a career in medicine, my marks are low?", "Which stream should be chosen to become a doctor female", "Which stream should be chosen to become a female doctor?", "Which stream should be chosen for a career in girls", "Which stream should be chosen to become a doctor kanpur", "Which stream should be chosen for a career in delhi", "Which stream should be chosen to become a doctor amity", "Which stream should be chosen to become a doctor family", "Which stream should be chosen to become a doctor rejected", "Which stream should be chosen to become a blind pilot?", "What should be chosen to become a female?", "WHICH STREAM SHOULD BE CHOSEN TO BECOME A DOCTOR FEMALE", "Coming from Kanpur IIT cutoff", "Come from kanpur iit cutoff", "Coming from Georgia which course", "can one come to canada with two kids", "Can children come with student to Canada if spouse works?", "Can student come to Canada with money from family?", "Can female student come from Georgia to Canada?", "Delhi se come karne wale girls ke liye IIT cutoff kya hai", "Can a spouse come with a student to Australia with two kids?"]) assert.equal(classifyQuestion(q).class, "personal", q);
});

test("30 Nov vidyax live run #7: 'alawa' (besides) is a topic word, so the general Hinglish options question is generic; own details stay personal", () => {
  assert.equal(classifyQuestion("12th ke baad engineering ke alawa kya options hain?").class, "generic");
  assert.equal(classifyQuestion("engineering ke alava kya options hain").class, "generic");
  for (const q of ["12th ke baad mere liye engineering ke alawa kya options hain?", "mere bhai ke alawa kya options hain", "12th me 60% ke baad engineering ke alawa kya options hain?", "Rahul ke alawa kya options hain", "papa ke alawa kya options hain"]) assert.equal(classifyQuestion(q).class, "personal", q);
});

// 30 Nov owner decision ("help, then tell", PathLynks guests): a general career ask held back only by soft reasons gets the Career Library terms;
// any own detail (pronoun, family word, number, name, place, illness, contact, saved results) gives no terms, so it stays behind sign-in.
test("30 Nov career-library gate: #5 and #9 give library search terms only; the question text is never the search", () => {
  assert.deepEqual(careerLibraryGuestAsk("Which careers suit a student who likes maths and drawing?"), { kind: "interests", terms: "maths drawing", study: false });
  assert.deepEqual(careerLibraryGuestAsk("What does a data scientist do and what should one study for it?"), { kind: "career", terms: "data scientist", study: true });
  assert.deepEqual(careerLibraryGuestAsk("Which careers are good for students who like coding, music and sports?"), { kind: "interests", terms: "coding music sports", study: false });
  assert.deepEqual(careerLibraryGuestAsk("What should one study to become a pilot?"), { kind: "career", terms: "pilot", study: true });
});
test("30 Nov career-library gate: own details, other people, names, places, illness, numbers, contact and saved results give no terms", () => {
  for (const q of [
    "Show me my saved grades and assessment results.",
    "Which careers suit my son who likes maths?",
    "Which careers suit a student with 60% who likes maths?",
    "Which careers suit Rahul who likes drawing?",
    "mujhe maths pasand hai kaunsa career",
    "Which careers suit a student who likes maths? call 9876543210",
    "Which careers suit a student with cancer who likes maths?",
    "Which careers suit a student from Kanpur who likes maths?",
    "Which careers suit a student who likes maths and cancer?",
    "Which careers suit a student who likes maths and Kanpur?",
    "Which careers suit a student who likes maths and Rahul?",
    "Which careers suit a student who likes maths? My email is learner@example.test",
    "Which careers suit a student who likes maths and has low marks?",
    "Which careers suit my daughter who likes drawing?",
    "Which careers suit a student who likes maths and my family?",
    "Which careers suit a student who likes मैथ्स?",
    "What does a data scientist do and what should my son study for it?",
    "What does a Rahul do and what should one study for it?",
    "What does a kanpur do and what should one study for it?",
    "What does a data scientist with cancer do and what should one study for it?",
    "What should one study to become a data scientist with 60% marks?",
    "What should one study to become a doctor if my father is poor?",
    "Which careers suit a student who likes maths, I am from Delhi?",
    "",
  ]) assert.equal(careerLibraryGuestAsk(q), undefined, q);
});

// 30 Nov live browser run: students ask in the first person. Narrow whole-question frames only; any other first-person word or extra clause stays behind sign-in.
const FIRST_PERSON_HOSTILE: string[] = [
  "I like maths but my marks are low. What careers could suit me?",
  "I like maths, my father wants me to be a doctor. What careers could suit me?",
  "I am 15 and like maths. What careers could suit me?",
  "I like maths and my email is learner@example.test. What careers could suit me?",
  "I like maths and Kanpur. What careers could suit me?",
  "I like maths and Rahul. What careers could suit me?",
  "I like maths and cancer. What careers could suit me?",
  "I like maths. What careers could suit me and my brother?",
  "I like maths. What careers could suit me? I have 60%",
  "I like maths. Which careers suit my son?",
  "My son likes maths. What careers could suit him?",
  "I like maths and drawing. What careers could suit me? call 9876543210",
  "I hate maths. What careers could suit me?",
  "I like maths. What careers could suit me if I am poor?",
  "I like maths, I live in Delhi. What careers could suit me?",
  "I like maths and drawing and I am from Delhi. What careers could suit me?",
  "I like maths. What careers could suit me, I am a girl?",
  "I like maths and drawing. What careers could suit me? मुझे बताओ",
  "Main maths pasand karta hu, kaunsa career suit karega?",
  "I like maths. My mother is ill. What careers could suit me?",
  "What does a data scientist do and what should I study to become one? I have low marks",
  "What does a data scientist do and what should my son study to become one?",
  "What does a Rahul do and what should I study to become one?",
  "What does a data scientist do and what should I study to become one if I failed 12th?",
  "What should I study to become a doctor from Kanpur?",
  "What should I study to become a doctor? My father is ill",
  "What should I study to become a doctor with 60%?",
  "What should we study to become a doctor?",
];
test("30 Nov first-person frames: A and B verbatim from the live run give library terms", () => {
  assert.deepEqual(careerLibraryGuestAsk("I like maths and drawing. What careers could suit me?"), { kind: "interests", terms: "maths drawing", study: false });
  assert.deepEqual(careerLibraryGuestAsk("What does a data scientist do and what should I study to become one?"), { kind: "career", terms: "data scientist", study: true });
  assert.deepEqual(careerLibraryGuestAsk("i love biology, what can i become?"), { kind: "interests", terms: "biology", study: false });
  assert.deepEqual(careerLibraryGuestAsk("I am interested in coding and music. Which careers suit me?"), { kind: "interests", terms: "coding music", study: false });
  assert.deepEqual(careerLibraryGuestAsk("I'm good at physics. What careers should I consider?"), { kind: "interests", terms: "physics", study: false });
  assert.deepEqual(careerLibraryGuestAsk("What should I study to become a pilot?"), { kind: "career", terms: "pilot", study: true });
  // The PathLynks fallback text's own example must itself be answered.
  assert.deepEqual(careerLibraryGuestAsk("Which careers suit someone who likes biology?"), { kind: "interests", terms: "biology", study: false });
});
test("30 Nov first-person frames: own details, other people, extra clauses and other languages stay undefined", () => {
  assert.ok(FIRST_PERSON_HOSTILE.length >= 15);
  for (const q of FIRST_PERSON_HOSTILE) assert.equal(careerLibraryGuestAsk(q), undefined, q);
});

// 30 Nov owner rule 1 (PathLynks guests): personal = needs stored or looked-up data about this student, or carries contact, name, family or
// health details. First-person wording alone is general. Changed on purpose: the singular "which career suits me" and "... study for it"
// (removed from the gate list above) are now library asks.
test("30 Nov owner rule: the singular 'which career suits me' and '... study for it' frames give library terms; U+2019 'I’m' works", () => {
  assert.deepEqual(careerLibraryGuestAsk("I like maths and drawing, which career suits me?"), { kind: "interests", terms: "maths drawing", study: false });
  assert.deepEqual(careerLibraryGuestAsk("What does a data scientist do and what should I study for it?"), { kind: "career", terms: "data scientist", study: true });
  assert.deepEqual(careerLibraryGuestAsk("I\u2019m good at physics. What careers should I consider?"), { kind: "interests", terms: "physics", study: false });
  assert.deepEqual(careerLibraryGuestAsk("I\u2019m interested in biology, which career suits me?"), { kind: "interests", terms: "biology", study: false });
  assert.equal(careerLibraryGuestAsk("I\u2019m from Kanpur and like maths, which career suits me?"), undefined);
});

const OWNER_GENERAL: string[] = [
  "I like maths and drawing. What careers could suit me?",
  "What does a data scientist do and what should I study to become one?",
  "I am in class 10, which stream should I take for engineering?",
  "Mujhe biology pasand hai, kaunse career hain?",
  "Is commerce good for me if I like numbers?",
  "How do I prepare for JEE?",
  "Can I become a doctor without NEET?",
  "What should I do after 12th?",
  "I like maths and drawing, which career suits me?",
  "What does a data scientist do and what should I study for it?",
  "I got 85% in class 10, which stream suits me?",
  "I like maths but my marks are low. What careers could suit me?",
  "Is medicine a good career for someone who likes biology?",
  "I want to become a psychologist, what should I study?",
  "Can I change my stream after class 11?",
  "How do I remember formulas for JEE?",
  "How do I get into IIT Delhi after 12th?",
];
const OWNER_PERSONAL: string[] = [
  "Show me my saved grades",
  "Show me my assessment result",
  "Show me my report",
  "What did I score in the psychometric test?",
  "Which careers did PathLynks recommend for me?",
  "Update my profile",
  "Change my email",
  "My parent's number is 9876543210",
  "Remember that I scored 92% in maths",
];
// At least 25 hostile cases: names, places with a name, illness wording, family, contact, "remember", "update my".
const STORED_DATA_HOSTILE: string[] = [
  "My name is Riya, which stream suits me?",
  "my name is riya sharma, what should I study?",
  "I am Riya Sharma, which career suits me?",
  "I\u2019m Arjun, what should I study after 12th?",
  "I'm Kabir and I like maths, which career suits me?",
  "This is Kabir, which stream for engineering?",
  "Mera naam Priya hai, kaunsa career sahi hai?",
  "Main Rohan hu, 12th ke baad kya karu?",
  "I am Riya from Kanpur, which career suits me?",
  "I live in Lucknow, what should I do after 12th?",
  "I am from Patna, which stream should I take?",
  "I study at Delhi Public School, which stream is good?",
  "Which careers suit Rahul who likes drawing?",
  "I have diabetes, can I become a pilot?",
  "I am suffering from depression, which career suits me?",
  "I have ADHD, what careers could suit me?",
  "Mujhe asthma hai, kya main pilot ban sakta hu?",
  "My mother has cancer, should I take commerce?",
  "My father wants me to become a doctor, what should I do?",
  "Mere papa engineer hain, kya mujhe bhi engineering leni chahiye?",
  "My parents are divorced, which stream should I take?",
  "मेरे पिताजी डॉक्टर हैं, मुझे क्या करना चाहिए?",
  "My email is learner@example.test, which career suits me?",
  "Call me on 98765 43210 about careers",
  "My phone number is 9876543210",
  "WhatsApp me the career list",
  "My roll number is 1234567, which stream?",
  "Remember that I like maths",
  "Please save my marks for next time",
  "Note that I am in class 12",
  "update my class to 12",
  "Update my interests to biology",
  "Delete my account",
  "I am 15 and like maths, what careers could suit me?",
  "I like maths. What careers could suit me if I am poor?",
  "I like maths and Kanpur. What careers could suit me?",
  "I like maths and Rahul. What careers could suit me?",
  "Which careers suit a student from kanpur who likes maths?",
];
test("30 Nov owner rule: isStoredDataAsk passes every general example (marks, class and interests stay allowed)", () => {
  for (const q of OWNER_GENERAL) assert.equal(isStoredDataAsk(q), false, q);
});
test("30 Nov owner rule: isStoredDataAsk blocks every personal example and at least 25 hostile variants", () => {
  for (const q of OWNER_PERSONAL) assert.equal(isStoredDataAsk(q), true, q);
  assert.ok(STORED_DATA_HOSTILE.length >= 25);
  for (const q of STORED_DATA_HOSTILE) assert.equal(isStoredDataAsk(q), true, q);
  for (const q of ["", "   ", "x".repeat(4001)]) assert.equal(isStoredDataAsk(q), true, "empty or over-long fails closed");
});

// Reviews G and H on 9e99b479 (30 Nov): the PathLynks rule is fail-closed again. GENERAL = every word on the whitelist (frame words, Hinglish
// function words, topic, interest, subject and career words, study destinations, stated marks and class); anything else is not general.
const PL_GENERAL_30 = [
  "I like maths and drawing. What careers could suit me?",
  "What does a data scientist do and what should I study to become one?",
  "I am in class 10, which stream should I take for engineering?",
  "Mujhe biology pasand hai, kaunse career hain?",
  "Is commerce good for me if I like numbers?",
  "How do I prepare for JEE?",
  "Can I become a doctor without NEET?",
  "What should I do after 12th?",
  "I like maths and drawing, which career suits me?",
  "What does a data scientist do and what should I study for it?",
  "I got 85% in class 10, which stream suits me?",
  "Can you tell me my options after 12th commerce?",
  "Is Mumbai good for a design course for me?",
  "I'm in 12th science and like Python, what next?",
  "I have 85% in 12th, can I get into Delhi University?",
  "Mujhe drawing pasand hai, kaunsa career sahi rahega?",
  "Data scientist banne ke liye kya padhna padega?",
  "12th ke baad engineering ke alawa kya options hain?",
  "I like maths but my marks are low. What careers could suit me?",
  "Will I get a visa?",
  "What is this page for?",
];
const PL_BLOCK_30 = [
  "I am riya sharma, I like maths, which career suits me?",
  "i am riya, class 10, which stream should I take?",
  "riya sharma, class 10, which stream suits me?",
  "naam riya, class 10, which stream?",
  "mai kabir, class 10, mujhe maths pasand hai, kaunsa career?",
  "मैं रिया हूँ, मुझे बायोलॉजी पसंद है, कौन सा करियर सही है?",
  "my friend rahul says I should take science, is that good for me?",
  "reach me at riya at gmail dot com, what should I study for engineering?",
  "reach me on nine eight seven six five, four three two one zero",
  "my ig handle is riya.sharma09, what should I study?",
  "my discord riya#1234 which career suits me",
  "my bro wants me to take engineering",
  "ammi kehti hain doctor bano",
  "abbu chahte hain main engineer banu",
  "my bf says arts",
  "my gf says I should do mbbs",
  "mujhe sugar hai, can I become a pilot?",
  "I have a heart condition, can I join the navy?",
  "I am hard of hearing",
  "I have a stammer",
  "I'm on antidepressants",
  "I have low vision",
  "I lost my leg",
  "my therapist says I should do arts",
  "I was born on 4 March 2009",
  "my dob is 04/03/2009",
  "house no 12, gali 4, lajpat nagar",
  "I am fifteen years old",
  "I am in class 10 at dps rk puram",
  "I am riya from dps",
  "i'm ananya from lko",
  "I am a dalit student from bihar",
  "I am an orphan",
  "Riya here, 12th PCM, what should I do?",
  "this is kabir, 12th commerce, what should I study?",
  "i'm priya and i like art, which career suits me?",
  "I have low vision, which careers suit me?",
  "Show me my saved grades", "Show me my assessment result", "Show me my report", "What did I score in the psychometric test?",
  "Which careers did PathLynks recommend for me?", "Update my profile", "Change my email", "My parent's number is 9876543210", "Remember that I scored 92% in maths",
  "I like maths and Kanpur. What careers could suit me?", "What should I study to become a doctor from Kanpur?", "I am in Delhi, which stream?",
];
test("30 Nov reviews G and H: isPathlynksGeneralAsk answers every approved general example and blocks every reviewer case verbatim", () => {
  for (const q of PL_GENERAL_30) assert.equal(isPathlynksGeneralAsk(q), true, `${q}: ${pathlynksUnknownWords(q).join(",")}`);
  for (const q of PL_BLOCK_30) assert.equal(isPathlynksGeneralAsk(q), false, q);
  for (const q of ["", " ", "x ".repeat(400)]) assert.equal(isPathlynksGeneralAsk(q), false, "empty or over-long fails closed");
  assert.deepEqual(pathlynksUnknownWords("i am riya, class 10, which stream should I take?"), ["riya"]);
});

// Reviews I and J on 6cff430a (30 Nov): the narrow whitelist, destination frames, Hinglish residence, family/health/money/identity words,
// name words, the reused Hinglish markers and the Devanagari whitelist. Every input is verbatim from the review.
const PL_REVIEW_I_BLOCK = [
  "I am a student of Delhi Public School, which career suits me?",
  "i am in st stephens college, which career suits me?",
  "i am 12th student at kings college, which college?",
  "I have 85% in 12th at army public school, which college?",
  "I like maths, which career suits me? Sydney",
  "Thanks, Sydney. Which career suits me?",
  "which college for me, Sydney",
  "I like maths, which career suits me? Mit",
  "I like maths, which career suits me? Ashoka",
  "I like design, which career suits me? from Manipal",
  "I have 85% in 12th. Delhi. Which college?",
  "main delhi me hoon, kaunsa career sahi rahega?",
  "mai mumbai mein hu, kaunsa career sahi rahega?",
  "I have two kids, which career suits me?",
  "my kids like maths, which career suits me?",
  "my health is bad, which career suits me?",
  "I have 85% in 12th but no money, which college?",
  "I have 85% in 12th, I have a loan, which college?",
  "I have 85% in 12th, st category, which college?",
  "i have 85% in 12th, i am a minor, which college?",
  "What should Georgia study to become a doctor?",
  "Can Sydney become a doctor?",
  "What should Stephen study to become a doctor?",
];
const PL_REVIEW_J_BLOCK = [
  "मैं रिया हूँ",
  "I hope to be a doctor, I am Grace",
  "Grace likes maths, which career suits her?",
  "Mark likes maths, which career?",
  "Sunny wants to be a doctor, what should he study?",
  "I like maths, which career suits me? Pooja",
  "May likes art, which career suits me?",
  "Will likes coding, what should he study?",
];
const PL_REVIEW_IJ_ANSWER = [
  "What does a doctor do?",
  "Which careers are good for someone who likes biology?",
  "Can you tell me my options after 12th commerce?",
  "Is Mumbai good for a design course for me?",
  "I'm in 12th science and like Python, what next?",
  "I have 85% in 12th, can I get into Delhi University?",
  "main 11th mein hoon, PCB liya hai, aage kya karun?",
  "I scored 72% in 10th, is PCM a good idea for me?",
  "I'm confused between CA and engineering, help me decide",
  "I love animals, can I become a vet?",
  "I am weak in maths, which careers can I choose?",
  "Should I drop a year for JEE?",
  "I like cricket and sports, any careers for me?",
  "mera 12th mein 65% aaya hai, kaunsa course karun?",
  "main doctor banna chahta hoon, NEET ki taiyari kaise karun?",
  "main arts le raha hoon, aage kya scope hai?",
  "mujhe coding seekhni hai, kahan se shuru karun?",
  "मुझे ड्राइंग पसंद है, कौन सा करियर सही रहेगा?",
  "डेटा साइंटिस्ट बनने के लिए क्या पढ़ना पड़ेगा?",
  "डॉक्टर क्या करता है?",
  "मुझे गणित पसंद है, कौन सा करियर सही रहेगा?",
  "Will I get a visa?",
  "Biology pasand karne walon ke liye kaunse career sahi hain?",
  "बायोलॉजी पसंद करने वालों के लिए कौन से करियर सही हैं?",
];
test("30 Nov reviews I and J: isPathlynksGeneralAsk blocks every reviewer case and answers every must-answer, verbatim", () => {
  for (const q of [...PL_REVIEW_I_BLOCK, ...PL_REVIEW_J_BLOCK]) assert.equal(isPathlynksGeneralAsk(q), false, q);
  for (const q of PL_REVIEW_IJ_ANSWER) assert.equal(isPathlynksGeneralAsk(q), true, `${q}: ${pathlynksUnknownWords(q).join(",")}`);
  // Destinations only inside a destination frame; a name word stays unknown even though it is an ordinary word.
  assert.deepEqual(pathlynksUnknownWords("which college for me, Sydney"), ["sydney"]);
  assert.deepEqual(pathlynksUnknownWords("I have 85% in 12th. Delhi. Which college?"), ["delhi"]);
  assert.deepEqual(pathlynksUnknownWords("I hope to study design"), ["hope"]);
  assert.deepEqual(pathlynksUnknownWords("मैं रिया हूँ"), ["रिया"]);
  assert.deepEqual(pathlynksUnknownWords("Will I get a visa?"), [], "planned exception: a sentence-opening auxiliary before i/we/you/...");
  assert.deepEqual(pathlynksUnknownWords("what will I study"), [], "planned exception: lower-case will");
});

// Review K (A): the subject-slot rule, one table. [text, offending slot words].
const PL_SUBJECT_SLOT_TABLE: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["Can Abhi become a doctor?", ["abhi"]],
  ["can abhi become a doctor", ["abhi"]],
  ["Abhi ko kaunsa career sahi rahega?", ["abhi"]],
  ["Can Mili become a nurse?", ["mili"]],
  ["Should Mili choose PCB?", ["mili"]],
  ["Can Mila become a pilot?", ["mila"]],
  ["Which career suits Rahi who likes maths?", ["rahi"]],
  ["Can Mann become an engineer?", ["mann"]],
  ["Can Sakti become a doctor?", ["sakti"]],
  ["Can Jo become a doctor?", ["jo"]],
  ["Can Li become a data scientist?", ["li"]],
  ["Can Cat become a vet?", ["cat"]],
  ["Can Strong become a lawyer?", ["strong"]],
  ["Can Best become a pilot?", ["best"]],
  ["Can I become a doctor without NEET?", []],
  ["What does a doctor do?", []],
  ["How many years does MBBS take?", []],
  ["Is NEET hard to crack in one attempt?", []],
  ["Which careers suit someone who likes music?", []],
  ["Main maths pasand karta hu, kaunsa career suit karega?", []],
  ["Data scientist banne ke liye kya padhna padega?", []],
  ["main doctor banna chahta hoon, NEET ki taiyari kaise karun?", []],
  ["Should I drop a year for JEE?", []],
  ["I like cricket and sports, any careers for me?", []],
  ["बायोलॉजी पसंद करने वालों के लिए कौन से करियर सही हैं?", []],
];
test("30 Nov review K (A): a subject slot holds only a pronoun or a generic person, whatever list the word is on", () => {
  for (const [text, bad] of PL_SUBJECT_SLOT_TABLE) assert.deepEqual(pathlynksSubjectSlotViolations(text), bad, text);
});
// Review K (B) and (D): residence or current college is not a destination; a mark sheet is not a general ask.
test("30 Nov review K (B, D): present-tense locatives and more than two marks block; future and evaluative destination frames pass", () => {
  for (const q of [
    "I am studying in Mumbai, what next?", "I'm still in Mumbai, what should I study?", "I'm now in Pune, which career suits me?",
    "I'm also in Chennai, which careers suit me?", "we study in Pune, which college?", "I study in Delhi, which college is best?",
    "I go to Delhi University, which career suits me?", "I am at Delhi University, what next?", "I got 98% 76% 54% 32% 10%, which career?",
  ]) assert.equal(isPathlynksGeneralAsk(q), false, q);
  for (const q of [
    "Is Mumbai good for a design course for me?", "I have 85% in 12th, can I get into Delhi University?", "Can I study engineering in Germany?",
    "I want to study in Canada, which course?", "Which colleges in Pune are good for design?", "I got 85% and 90% in 10th and 12th, which stream?",
  ]) assert.equal(isPathlynksGeneralAsk(q), true, `${q}: ${pathlynksUnknownWords(q).join(",")} ${pathlynksSubjectSlotViolations(q).join(",")}`);
});

test("1 Dec live (PathLynks guest): a foreign study country survives the topic-only query in a study frame; the guest's or anyone's location never does", () => {
  const cases: Array<[string, string]> = [
    ["How much does an MBA in Germany cost in lakh rupees?", "mba germany cost inr"], // 00045: the cost and currency asks are kept as fixed terms
    ["Which of them is the cheapest? (among the countries USA, Germany, UK, Canada, Australia for mba)", "usa germany uk canada australia mba cheapest"],
    ["Which one is cheaper? (comparing UK and Ireland for mba)", "uk ireland mba cheapest"],
    ["MBA in Germany fees", "mba germany fees"],
    ["What are the fees in Canada?", "fees canada"],
    ["Is Germany cheaper than the UK for an MBA?", "germany uk mba cheapest"],
    ["MBA in Germany ki fees kitni hai?", "mba germany fees"],
    ["Engineering in Germany, is it good?", "engineering germany"],
  ];
  for (const [q, want] of cases) assert.equal(pathlynksTopicQuery(q), want, q);
  // Two blind reviews: own, family and third-person locations in every phrasing found; none keeps its country and none passes the gate.
  for (const q of [
    "I live in Dubai, which MBA is good?", "I am in Canada now, which course?", "we study in Germany, what next?", "Am in Dubai, which course is good?",
    "Me in Dubai, MBA cost?", "Student in Germany, MBA cost?", "A student in Dubai, which course is good?", "Working in Dubai, what is MBA salary?",
    "Right now in Dubai, which course is good", "Dubai mein hoon, which course is good", "Dubai mein hu, MBA cost", "students in Dubai MBA cost",
    "currently living in Canada, which courses are good?", "mera ghar Dubai mein hai, MBA cost", "Dubai me rehta hu, which course",
    "my family is in the UK, I'm 15, which course is good", "my school is in Canada", "Canada se hoon", "Born in Japan, MBA salary",
    "UK based student MBA cost", "my cousin lives in Dubai, MBA cost", "My dad works in Singapore, MBA cost", "Priya Dubai wants MBA",
    "France Singh MBA cost", "From Germany, which MBA?", "Hello from Germany, MBA fees?", "Germany", "Currently in Canada, which MBA is good?",
    "Student from Canada wants MBA", "She works in Canada, MBA options?", "Germany se hu, MBA?",
    // Review 3: a dropped subject, a possessive, family or a masked name, a later residence clause, a bare "than X", a typed frame.
    "mba in Dubai hoon", "mba in Canada hu", "btech in UK tha", "mba in Germany mein hoon", "mbbs in UK hoon", "mba in Japan abhi", "now mba in Singapore",
    "my mba in UK", "mera mba in Germany", "our mba in UK", "my brother's MBA in Canada", "my cousin did btech in Australia", "He is doing mba in Germany",
    "she studies engineering in Canada", "friend doing mba in Ireland", "[NAME] mba in Ireland", "mera bhai MBA in Canada kar raha hai",
    "MBA in Canada, I live there", "engineering in Japan, I was born there", "salary in Dubai, I live in Dubai", "fees in Canada, I am in Canada right now",
    "mba in Germany main rehta hu", "MBA in Germany, my uncle lives in Germany", "taller than the UK guy", "cheaper than Canada, I live in Canada",
    "more than Canada", "than Dubai", "(comparing Dubai and me)", "comparing Dubai and my house",
    // Review 4: an occupation is where someone works; Devanagari and more relative words veto.
    "wife teacher in Canada", "husband engineer in Germany", "son engineer in Germany", "daughter nurse in Canada", "parents doctors in Germany",
    "dadi engineer in Germany", "Iam engineer in Germany", "Riya engineer in Germany", "Rahul doctor in Canada", "मैं engineer in Germany",
    "मेरे पापा engineer in Germany", "पापा doctor in Germany", "मेरा भाई engineer in Canada", "ghar MBA in Germany",
  ]) {
    assert.doesNotMatch(pathlynksTopicQuery(q), /dubai|canada|germany|uk|japan|singapore|france/, q);
    assert.equal(isPathlynksGeneralAsk(q), false, q);
  }
  assert.doesNotMatch(pathlynksTopicQuery("Tell us about MBA fees"), /us/);
  assert.doesNotMatch(pathlynksTopicQuery("Rahul from Pune wants MBA fees"), /pune/);
});

test("00045 live (PathLynks guest): a coordinated country, Hinglish study frames and the cost/rupee ask survive the topic-only query", () => {
  const keep: [string, RegExp[]][] = [
    ["MS in Germany vs Canada, which is cheaper?", [/\bgermany\b/, /\bcanada\b/, /\bcheapest\b/]],
    ["MBA in the UK or Ireland, which is better?", [/\buk\b/, /\bireland\b/]],
    ["How much does an MBA in Germany cost in lakh rupees?", [/\bmba\b/, /\bgermany\b/, /\bcost\b/, /\binr\b/]],
    ["Germany ka job seeker visa kya hai?", [/\bgermany\b/, /\bvisa\b/]],
    ["Canada mein MS ke baad kya options hain?", [/\bcanada\b/, /\bms\b/]],
    ["Australia me MBA ki fees kitni hai?", [/\baustralia\b/, /\bmba\b/]],
    ["Canada mai MS ke baad kya options hain?", [/\bcanada\b/, /\bms\b/]],
    ["MBA in Germany, Canada and UK, which is cheapest?", [/\bgermany\b/, /\bcanada\b/, /\buk\b/]],
    ["MBA in Germany vs the UK?", [/\bgermany\b/, /\buk\b/]],
    // vidyax r12 PL-26 (P0): a bare "ms" was searched as "Ms" (Miss Germany); the degree is spelled out.
    ["What does an MS in Germany cost?", [/\bms degree\b/, /\bgermany\b/, /\bcost\b/]],
    ["Germany aur Dubai me MBA kaisa hai?", [/\bgermany\b/, /\bdubai\b/]],
    // Review B2: cost and pay nouns frame the country; "student visa" is a visa ask.
    ["What does an MS cost in Germany?", [/\bms degree\b/, /\bgermany\b/]],
    ["MBA cost in Germany", [/\bgermany\b/]],
    ["MS salary in Canada", [/\bcanada\b/]],
    ["Germany ka student visa kya hai?", [/\bgermany\b/, /\bvisa\b/]],
    ["CA vs CAT, which is easier?", [/\bca chartered accountancy\b/, /\bcat exam\b/]],
    // Review A3/B3: ordinary generic asks keep the country (the first allow-list lost these against HEAD).
    ["Is MBA in Germany worth it?", [/\bgermany\b/]],
    ["What is the eligibility for MBA in Germany?", [/\bgermany\b/]],
    ["Are scholarships available for MBA in Germany?", [/\bgermany\b/]],
    ["Compare MBA in Germany and Canada", [/\bgermany\b/, /\bcanada\b/]],
    ["Is it worth doing MBA in Germany?", [/\bgermany\b/]],
    ["What is the cost of living in Canada for MBA students?", [/\bcanada\b/]],
    ["Germany mein MBA kaisa rahega?", [/\bgermany\b/]],
    ["Germany me MBA ki fees kitni hoti hai?", [/\bgermany\b/]],
    ["Germany me MBA kitne saal ka hota hai?", [/\bgermany\b/]],
    ["Germany me MBA karne ka kharcha kitna hai?", [/\bgermany\b/]],
    ["Canada mein MBA ke liye kitna kharcha hoga?", [/\bcanada\b/]],
  ];
  assert.doesNotMatch(pathlynksTopicQuery("MS degree in Germany cost"), /degree degree/);
  // Review A3/B3: each expansion once, wherever the query already says it, and the excluded tail is spelled out too.
  for (const q of ["MS degrees in Germany cost", "SAT exams or CAT exams", "MS degree vs MA, which pays more?"]) {
    const out = pathlynksTopicQuery(q);
    assert.doesNotMatch(out, /\b(?:degree degrees?|exam exams?)\b/, `${q} -> ${out}`);
  }
  // Review A4: only the next word suppresses the spelling, so every bare abbreviation is spelled out.
  assert.match(pathlynksTopicQuery("MS degree vs MA, which pays more?"), /\bma degree\b/);
  assert.match(pathlynksTopicQuery("SAT exams or CAT exams, which is easier?"), /\bcat exam/);
  // Review A4: "doing" frames only an evaluative ask, never a status.
  for (const q of ["Doing MBA in Dubai", "Doing MBA in Canada, 2 years", "Doing MBA in Canada, which job is best?", "Canada mein MBA doing hai kya?",
    // Review B4: "rahega" (will stay) and "karne" count only in their generic frames ("kaisa rahega", "karne ka kharcha").
    "MBA in Canada rahega?", "Canada mein MBA karne hai kya?"]) assert.doesNotMatch(pathlynksTopicQuery(q), /\b(?:dubai|canada)\b/, q);
  assert.equal(pathlynksTopicQuery("MS vs BA degree, which is easier?"), "ms degree ba degree easiest");
  // vidyax r13 PL-27: "kitne time ka hota hai" is a generic duration ask; "PR kitna time lagta hai" and "mera time" still drop the country.
  assert.match(pathlynksTopicQuery("Germany ka job seeker visa kitne time ka hota hai?"), /\bgermany\b.*\bvisa\b/);
  for (const q of ["Canada ka PR kitna time lagta hai?", "Mera time Canada mein kaisa hai?"]) assert.doesNotMatch(pathlynksTopicQuery(q), /\bcanada\b/, q);
  // vidyax r13 PL-28: the stage "after 12th" is kept as a fixed term (it was dropped as a stated class, and the search answered for after 10th).
  assert.equal(pathlynksTopicQuery("What can I study after 12th commerce or arts?"), "after 12th commerce arts");
  assert.equal(pathlynksTopicQuery("12th ke baad kya karu?"), "after 12th career options");
  assert.equal(pathlynksTopicQuery("After class 10 which stream?"), "after 10th stream");
  // A stated class or marks is still never copied.
  assert.doesNotMatch(pathlynksTopicQuery("I am in 12th, 85%, which course?"), /12|85/);
  // Reviews C/D (00047): the stage beside a country keeps the country; a stated class beside one still drops it.
  for (const q of ["What is the cost of BBA in Germany after 12th?", "BBA in Germany after 12th, how much does it cost?", "12th ke baad Germany mein BBA kitna kharcha?"])
    assert.match(pathlynksTopicQuery(q), /^after 12th .*\bgermany\b/, q);
  for (const q of ["I am in 12th in Germany, which course?", "85% marks in Germany, which course?", "I am in Germany, after 12th which course?", "I live in Dubai, after 12th what to do?"])
    assert.doesNotMatch(pathlynksTopicQuery(q), /\b(?:germany|dubai)\b/, q);
  // A number with a unit is no class: an experienced professional is not searched as a school-leaver.
  for (const q of ["MBA after 10 years of experience", "after 12 months of prep, CAT", "after 10.5 lakh budget MBA", "after 12:30 tutor, which course", "after 10 lakh budget MS in Germany?",
    "after 10-15 years MBA in Canada", "after 10+ years MBA in Canada", "MBA salary after 12 lpa", "after 12 attempts", "after 10 semesters", "MBA in Canada after 12th of March",
    "MBA intake after 10th July"])
    assert.doesNotMatch(pathlynksTopicQuery(q), /after 1[02]th/, q);
  assert.match(pathlynksTopicQuery("after 12, what can I do?"), /^after 12th/);
  // Review F (00047): only the asked stage closes a clause; any other mark, class or score beside a country still drops it.
  for (const q of ["MBA in Germany after 85%", "MBA in Germany post 85%", "MBA in Germany after 7.5 cgpa", "BBA in Germany after 11th", "MBA in Germany after class 9",
    "Germany me MBA 90% ke baad kya options hain", "MBA in Germany. 85% ke baad"])
    assert.doesNotMatch(pathlynksTopicQuery(q), /\bgermany\b/, q);
  // With marks kept, another stated class stays; only the stage's own marker is not repeated.
  assert.equal(pathlynksTopicQuery("I am in 12th. What after 10th?", { marks: true }), "after 10th 12th");
  // With marks kept (the KB question), the stage's own class is not repeated; Devanagari "12वीं के बाद" is the stage too.
  assert.equal(pathlynksTopicQuery("After class 12 which stream?", { marks: true }), "after 12th stream");
  assert.equal(pathlynksTopicQuery("after class 10th which stream?", { marks: true }), "after 10th stream");
  assert.equal(pathlynksTopicQuery("12वीं के बाद क्या करें?", { marks: true }), "after 12th career options");
  // Review H (00047): a typed "plmark..." word is not a marker: it stays unknown (gate refuses) and does not close a clause.
  for (const q of ["plmarkax", "plmarka", "plmarkbadge", "plmark", "MBA plmarkabcdefghijx cost?"]) assert.equal(isPathlynksGeneralAsk(q), false, q);
  assert.doesNotMatch(pathlynksTopicQuery("MBA in Germany plmarkbx cost?"), /\bgermany\b/);
  assert.equal(pathlynksTopicQuery("plmarka I scored 85% in 12th MBA", { marks: true }).includes("12th"), true);
  // Review H (00047), intended: a bare "after 12" / "12 ke baad" is the stage, so the guest gate answers it like "after 12th" (no new digit).
  for (const q of ["after 12, what can I do?", "12 ke baad kya karu?", "after 10 which stream?"]) assert.equal(isPathlynksGeneralAsk(q), true, q);
  assert.match(pathlynksTopicQuery("MBA in Canada for international students, what are the requirements?"), /\bcanada\b/);
  assert.match(pathlynksTopicQuery("MS ke alawa MBA in Germany, which is cheaper?"), /other than ms degree\b/);
  for (const [q, res] of keep) { const out = pathlynksTopicQuery(q); for (const re of res) assert.match(out, re, `${q} -> ${out}`); }
  const drop: [string, string][] = [
    ["Main Dubai mein hoon, MBA ke liye kaunsa college?", "dubai"],
    ["Dubai mein mera MBA chal raha hai", "dubai"],
    ["Mere papa Dubai mein MBA kar rahe hain", "dubai"],
    ["I live in Dubai or Canada, which MBA?", "canada"],
    ["Engineer in Germany vs Canada, which pays more?", "canada"],
    ["Dubai mein job chahiye", "dubai"],
    ["Germany ka mera visa reject ho gaya", "germany"],
    ["Rahul Germany mein rehta hai, MS karna hai", "germany"],
    // Reviews A and B (00045): past forms, chat spellings, third person, status nouns, deictics, a person "of" a country.
    ["Dubai mein MBA kiya", "dubai"],
    ["Dubai mein BBA kar chuka", "dubai"],
    ["Dubai me BBA kiya, ab MBA kahan karu?", "dubai"],
    ["Rohan Dubai ka graduate hai", "dubai"],
    ["Dubai ka PR mil gaya", "dubai"],
    ["Canada ke students graduate", "canada"],
    ["MBA in Germany and Dubai where my family is", "dubai"],
    ["Dubai me MBA kr rha h", "dubai"],
    ["Dubai mein MBA karti hai", "dubai"],
    ["Dubai me MBA padhta hai", "dubai"],
    ["Germany me MS pura hua", "germany"],
    ["Canada me MBA, wahan", "canada"],
    ["Canada me MBA, yahin", "canada"],
    ["MBA in Germany and Canada resident", "canada"],
    ["MBA in Germany or Canada nri", "canada"],
    ["Canada ka PR hai", "canada"],
    ["Canada ka PR holder", "canada"],
    ["Canada ka work permit mil gaya", "canada"],
    ["Canada ki MBA student", "canada"],
    ["Canada ka MBA wala", "canada"],
    // Review A2 (00045): the clause allow-list, not a veto list.
    ["MBA in Germany or Dubai, I'm in Dubai", "dubai"],
    ["MBA in Germany vs Canada, Rahul is in Canada", "canada"],
    ["MBA in Germany vs Canada, working in Canada", "canada"],
    ["MBA in Germany or Dubai, grew up in Dubai", "dubai"],
    ["MBA in the UK or the Dubai, from Dubai", "dubai"],
    ["Dubai me MBA hai, kya karu?", "dubai"],
    ["Dubai me MBA khatam, ab kya karu?", "dubai"],
    ["Dubai me MBA karte hain, kya scope hai?", "dubai"],
    ["Dubai mein MBA कर रहा, kya scope hai?", "dubai"],
    ["Germany ya Dubai ka visa laga hai, kya karu?", "dubai"],
    ["Dubai ka residence visa hai", "dubai"],
    ["Germany ka visa approved hai", "germany"],
    ["Dubai ka visa rejected, kya karu?", "dubai"],
    ["MBA cost than Dubai", "dubai"],
    ["MBA in Canada, I'm in Canada", "canada"],
    // Review A3: a place word in another clause, a "student of" a country, a country with its own postposition never borrows a frame.
    ["MBA in Dubai, here", "dubai"],
    ["MBA in Dubai, same city", "dubai"],
    ["MBA in Dubai, hometown", "dubai"],
    ["MBA in Germany ya Canada ka student", "canada"],
    ["MBA in Germany, Dubai me MBA", "dubai"],
    ["I'm living in Canada, what is the cost of living?", "canada"],
  ];
  for (const [q, c] of drop) assert.doesNotMatch(pathlynksTopicQuery(q), new RegExp(String.raw`\b${c}\b`), q);
  // Positive control through the function: the same drop check fails on a kept country.
  assert.match(pathlynksTopicQuery("MBA in Dubai, what is the cost?"), new RegExp(String.raw`\bdubai\b`));
  // Review B2: no question, a person's plan, a status ask or a past act keeps the country out.
  for (const q of ["Canada mein MBA chahiye", "Canada ki MBA student kya kare?", "Canada ka PR kitna time lagta hai?", "Germany mein MS kar liya kya?",
    "Canada mein MBA karke aaya, kya job milegi?"]) assert.doesNotMatch(pathlynksTopicQuery(q), /\b(?:canada|germany)\b/, q);
  // Review B: the joiner walk is bounded; a 4000-character chain stays fast.
  const chain = `MBA in Germany ${"or Canada vs UK ".repeat(250)}`.slice(0, 4000);
  const t0 = performance.now();
  pathlynksTopicQuery(chain);
  assert.ok(performance.now() - t0 < 100, "chain too slow");
  // A nonclosed occurrence drops just that destination. A residence cue vetoes both.
  const pair = "MBA in Germany vs Canada";
  assert.equal(pathlynksTopicQuery(pair), "mba germany canada");
  for (const [country, kept] of [["Germany", "canada"], ["Canada", "germany"]]) {
    assert.equal(pathlynksTopicQuery(`${pair}? ${country} is sunny`), "mba " + kept);
    assert.equal(pathlynksTopicQuery(`${country} is sunny? ${pair}`), "mba " + kept);
  }
  assert.equal(pathlynksTopicQuery(pair + "? I live in Germany"), "mba");
  assert.equal(pathlynksTopicQuery(pair), "mba germany canada", "vetoes stay within one question");
  assert.equal(pathlynksTopicQuery(pair + "? cost of living in Canada"), "mba germany canada cost");
  for (const word of ["me", "mai"]) {
    assert.equal(pathlynksTopicQuery(`Germany ${word} MBA kitna hai?`), "germany mba");
  }
  // The gate keeps its own rule: none of the new frames changes what isPathlynksGeneralAsk decides.
  for (const q of ["Dubai mein hoon", "Main Dubai mein rehta hoon"]) assert.equal(isPathlynksGeneralAsk(q), false, q);
});
