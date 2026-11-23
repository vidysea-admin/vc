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
import { classifyIntent, classifyQuestion, exploreRule } from "../src/student/classify.js";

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
