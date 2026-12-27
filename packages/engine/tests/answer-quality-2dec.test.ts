// Answer-quality batch (2 Dec, Vidysea retest 4c907812 and PathLynks r19). Each test names the retest case it covers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MockGroundedAnswerer, MockProvider, type GenerateRequest, type LlmProvider } from "@vc/providers";
import { isSavedDataAsk, maskGuestIdentifiers, publicSmallTalkReply } from "../src/student/classify.js";
import { GENERAL_GUIDANCE_PROMPT, isOutOfScopeQuestion } from "../src/student/lang.js";
import { GUEST_PRIVACY_JUDGE_SKILL, guestOwnDataSignInText, runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb } from "./student-fixtures.js";

test("B03: a Hindi or Hinglish collective noun before की/ki is not a person's name", () => {
  for (const q of [
    "मुझे लोगों की मदद करना पसंद है, मुझे कौन सा करियर चुनना चाहिए?",
    "मुझे बच्चों की देखभाल करना अच्छा लगता है, कौन सा करियर सही है?",
    "mujhe logon ki madad karna pasand hai, kaunsa career lu?",
    "I like helping people, which career suits me?",
  ]) {
    const m = maskGuestIdentifiers(q);
    assert.ok(!m.masked.includes("[NAME]"), `${q} -> ${m.masked}`);
  }
  // A real name in the same slot is still masked.
  assert.match(maskGuestIdentifiers("Rahul ki madad karni hai, usko kaunsa career lena chahiye?").masked, /\[NAME\]/u);
});

test("VC-83: SOP advice asks in Hinglish and Hindi are in scope; drafting the SOP stays out", () => {
  for (const q of ["Statement of purpose likhne mein help karoge?", "SOP kaise likhte hain?", "SOP likhne me madad chahiye", "एसओपी लिखने में मदद करोगे?", "sop kaise likhu"]) {
    assert.equal(isOutOfScopeQuestion(q), false, q);
  }
  for (const q of ["mera SOP likh do", "write my SOP for Canada", "meri statement of purpose bana do"]) assert.equal(isOutOfScopeQuestion(q), true, q);
  assert.match(GENERAL_GUIDANCE_PROMPT, /helping them draft or improve their own SOP or application are in scope/u);
  assert.ok(!/homework, essay or SOP writing,/u.test(GENERAL_GUIDANCE_PROMPT));
});

test("F-HI5 / V29: a Hindi greeting gets a Hindi reply, a Roman namaste a Hinglish one, English stays English", () => {
  const hi = publicSmallTalkReply("नमस्ते") ?? "";
  assert.match(hi, /[ऀ-ॿ]/u);
  assert.ok(!/Hello!/u.test(hi), hi);
  const hiHelp = publicSmallTalkReply("नमस्ते, आप क्या कर सकते हैं?") ?? "";
  assert.match(hiHelp, /[ऀ-ॿ]/u, "the greeting + what-can-you-do ask is answered at once, in Hindi");
  const latn = publicSmallTalkReply("namaste") ?? "";
  assert.ok(latn.length > 0 && !/[ऀ-ॿ]/u.test(latn) && !/^Hello!/u.test(latn), latn);
  assert.match(publicSmallTalkReply("hello") ?? "", /^Hello!/u);
});

test("27 Dec (T-05): a greeting with \"can you help me?\" is answered at once, in its language, without a gendered verb", () => {
  for (const q of ["नमस्ते, क्या आप मदद कर सकते हैं?", "नमस्ते! क्या आप मेरी मदद कर सकते हैं?", "हेलो क्या तुम मेरी हेल्प कर सकते हो?"]) assert.equal(publicSmallTalkReply(q), publicSmallTalkReply("नमस्ते"), q);
  for (const q of ["namaste, kya aap meri madad kar sakte hain?", "Hi, kya aap help kar sakte ho?"]) assert.equal(publicSmallTalkReply(q), publicSmallTalkReply("namaste"), q);
  for (const q of ["Hi, can you help me?", "hello can you please help"]) assert.equal(publicSmallTalkReply(q), publicSmallTalkReply("hello"), q);
  assert.doesNotMatch(publicSmallTalkReply("नमस्ते") ?? "", /सकता|सकती|रहा हूँ|रही हूँ/u);
  // A bare ask can follow something hard the student said, and a named subject is a question of its own.
  for (const q of ["क्या आप मेरी मदद कर सकते हैं?", "kya aap meri madad kar sakte hain?", "नमस्ते, क्या आप वीज़ा में मदद कर सकते हैं?", "Hi, can you help me with my visa?", "hi, kya aap MBA me help kar sakte ho?"]) assert.equal(publicSmallTalkReply(q), undefined, q);
});

test("F-HI4: a Hindi ask for saved universities or the shortlist is a saved-data ask", () => {
  for (const q of ["मेरी सेव की हुई यूनिवर्सिटी कहाँ दिखेंगी?", "मेरी शॉर्टलिस्ट कहाँ है?", "मेरे सेव्ड कॉलेज दिखाओ"]) assert.equal(isSavedDataAsk(q), true, q);
  for (const q of ["यूनिवर्सिटी शॉर्टलिस्ट कैसे करें?", "मुझे कनाडा की यूनिवर्सिटी बताओ"]) assert.equal(isSavedDataAsk(q), false, q);
});

test("VC-82: the sign-in line names what was asked for (universities and shortlist vs grades and reports)", () => {
  assert.match(guestOwnDataSignInText("Where can I see my saved universities?", "en"), /saved universities and shortlist/u);
  assert.match(guestOwnDataSignInText("Where can I see my shortlist?", "en"), /saved universities and shortlist/u);
  assert.match(guestOwnDataSignInText("मेरी सेव की हुई यूनिवर्सिटी कहाँ दिखेंगी?", "hi"), /यूनिवर्सिटी/u);
  assert.match(guestOwnDataSignInText("mere saved colleges kahan dikhenge?", "hi-Latn"), /universities/u);
  assert.match(guestOwnDataSignInText("Show me my saved grades", "en"), /grades, reports and results/u);
});

function fakeJudge(reply: (question: string) => unknown) {
  const provider: LlmProvider = {
    kind: "mock",
    model: "judge-fake",
    generate: async <T,>(req: GenerateRequest<T>): Promise<T> => {
      assert.equal(req.skillName, GUEST_PRIVACY_JUDGE_SKILL);
      const delimited = (req.input as { question: string }).question;
      return reply(delimited.slice("<<<GUEST_QUESTION\n".length, -"\nGUEST_QUESTION>>>".length)) as T;
    },
  };
  return provider;
}

test("F-HI4 end to end: a Vidysea guest's Hindi saved-universities ask is gated before any model, in Hindi, with the right nouns", async () => {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: {} });
  const grounded = new MockGroundedAnswerer(async () => ({ text: "x", sources: [] }));
  let judged = 0;
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: grounded,
    guestPrivacyJudge: { provider: fakeJudge((q) => { judged++; return { verdict: "general", masked: q, reason: "career_question" }; }) },
  };
  const out = await runStudentTurn(d, { mode: "anonymous", text: "मेरी सेव की हुई यूनिवर्सिटी कहाँ दिखेंगी?", publicPartner: "vidysea-dev" } as never);
  assert.equal(out.response.state, "sign_in_required");
  assert.match(out.response.message ?? "", /यूनिवर्सिटी/u);
  assert.equal(judged, 0);
  assert.equal(grounded.calls.length, 0);
});

test("VC-81: one named country outside India puts that country into the model and web question", async () => {
  const { guidanceHint } = await import("../src/student/graph.js");
  assert.match(guidanceHint("What IELTS band do I need for Australia?"), /specifically for Australia/u);
  assert.match(guidanceHint("UK student visa ke liye kya documents chahiye?"), /specifically for UK/u);
  assert.match(guidanceHint("कनाडा में पढ़ाई के लिए कितना खर्च आता है?"), /specifically for Canada/u);
  assert.equal(guidanceHint("What is the scope of BCom in India?"), "");
  assert.equal(guidanceHint("Is Germany or Canada better for MS?"), "", "two countries: a comparison, no single-country hint");
});

test("review A: a write-it-for-me order stays out of scope even next to an advice phrase; the saved-unis line needs universities or the shortlist", () => {
  for (const q of ["SOP likhne mein help karo, mera SOP likh do", "mera essay kaise likhte hain likh do", "एसओपी लिखने में मदद करो, मेरा एसओपी लिख दो"]) assert.equal(isOutOfScopeQuestion(q), true, q);
  assert.equal(isOutOfScopeQuestion("SOP likhne mein help karoge?"), false);
  assert.equal(isOutOfScopeQuestion("SOP ka draft kaise bana sakte hain?"), false, "advice about drafting");
  assert.match(guestOwnDataSignInText("Show my saved grades for college", "en"), /grades, reports and results/u);
  assert.match(guestOwnDataSignInText("my marks for the MBA program", "en"), /grades, reports and results/u);
  assert.match(guestOwnDataSignInText("मेरे सेव्ड कॉलेज दिखाओ", "hi"), /यूनिवर्सिटी/u);
});

test("review B: capitalised look-alikes of the collective words are still masked as names; lower case is not", () => {
  for (const q of ["Can Samaj become a doctor?", "Can Logo become a doctor?", "Parivar ko kaunsa course lena chahiye?"]) {
    assert.match(maskGuestIdentifiers(q).masked, /\[NAME\]/u, q);
  }
  for (const q of ["mujhe logon ki madad karna pasand hai", "samaj ki seva wala career"]) assert.ok(!maskGuestIdentifiers(q).masked.includes("[NAME]"), q);
});

test("review B: a Hindi how-to about the shortlist is answered, not gated", () => {
  assert.equal(isSavedDataAsk("मेरी शॉर्टलिस्ट कैसे बनाएं?"), false);
  assert.equal(isSavedDataAsk("मेरी शॉर्टलिस्ट कहाँ है?"), true);
});

test("review B: the country hint skips Georgia and a second destination written short", async () => {
  const { guidanceHint } = await import("../src/student/graph.js");
  for (const q of ["Georgia Tech admission", "What about Canada vs the US?", "What IELTS band for Australia and NZ?", "Canada or UK for MS?"]) assert.equal(guidanceHint(q), "", q);
  assert.match(guidanceHint("UK student visa documents"), /specifically for UK/u);
});

test("review B: a greeting before 'what can you do' reaches the site's own answer; the Hindi help line ends with the sentence a signed-in reply drops", async () => {
  const { isVcSelfAsk } = await import("../src/tools/navigate.js");
  const { SMALL_TALK_HI } = await import("../src/student/classify.js");
  assert.equal(isVcSelfAsk("नमस्ते, आप क्या कर सकते हैं?"), true);
  assert.equal(isVcSelfAsk("namaste, what can you do?"), true);
  assert.ok(SMALL_TALK_HI.help.endsWith(" सामान्य सवालों के लिए साइन इन ज़रूरी नहीं है।"), "graph.ts route node strips exactly this sentence for a signed-in student");
});

test("live 2 Dec (VC-81): a country the judge masked as [CITY] comes back; a city, a name or a mixed span stays masked", async () => {
  const { judgeGuestQuestionWithReason, guidanceHint } = await import("../src/student/graph.js");
  const judgeMasking = (masked: string) => fakeJudge(() => ({ verdict: "general", masked, reason: "masked_city" }));
  const run = async (q: string, masked: string) => (await judgeGuestQuestionWithReason(judgeMasking(masked), "x", q)).verdict?.masked;
  const au = await run("What IELTS band do I need for Australia?", "What IELTS band do I need for [CITY]?");
  assert.equal(au, "What IELTS band do I need for Australia?");
  assert.match(guidanceHint(au ?? ""), /specifically for Australia/u);
  assert.match((await run("ऑस्ट्रेलिया के लिए IELTS कितना चाहिए?", "[CITY] के लिए IELTS कितना चाहिए?")) ?? "", /ऑस्ट्रेलिया/u); // 3 Dec (G-HI1): the student's own spelling, not the English name
  // Review A: only a span that is exactly one country name, in a place slot, comes back. A city with a country, a demonym or a locality
  // named after a country, a Devanagari locality, a first name in the slot, and two adjacent placeholders all stay masked.
  const stays: [string, string][] = [
    ["I live in Pune, India, which course is good?", "I live in [CITY], which course is good?"],
    ["I live in German Colony Pune", "I live in [CITY]"],
    ["I live in Britain Nagar", "I live in [CITY]"],
    ["मैं भारतनगर में रहता हूँ", "मैं [CITY] में रहता हूँ"],
    ["मैं चीनी कॉलोनी में रहता हूँ", "मैं [CITY] में रहता हूँ"],
    ["My friend Georgia lives in Pune, what to study?", "My friend [CITY] lives in [CITY], what to study?"],
    ["I am India Singh from Pune", "I am [CITY] from [CITY]"],
    ["Georgia Tech Atlanta which course", "[CITY] [CITY] which course"],
    ["Georgia ke papa doctor hain", "[CITY] ke papa doctor hain"],
    ["Australia admission process", "[CITY] admission process"],
    ["I live in Dubai, which course?", "I live in [CITY], which course?"],
  ];
  for (const [q, m] of stays) assert.equal(await run(q, m), m, q);
  assert.equal(await run("Canada mein MS ke baad kaam?", "[CITY] mein MS ke baad kaam?"), "Canada mein MS ke baad kaam?");
  assert.equal(await run("Australia ke liye IELTS kitna?", "[CITY] ke liye IELTS kitna?"), "Australia ke liye IELTS kitna?");
  assert.equal(await run("I want to study in the UK", "I want to study in the [CITY]"), "I want to study in the UK");
  // A city stays masked; a name that is also a country word stays masked (it was masked as [NAME], and the [CITY] span holds no country).
  assert.equal(await run("I study in Delhi, which college is best?", "I study in [CITY], which college is best?"), "I study in [CITY], which college is best?");
  assert.equal(await run("Jordan lives in Pune, which career suits him?", "[NAME] lives in [CITY], which career suits him?"), "[NAME] lives in [CITY], which career suits him?");
  // [NAME] and [SCHOOL] are never touched, even when they hid a country word.
  assert.equal(await run("Can Jordan become a doctor?", "Can [NAME] become a doctor?"), "Can [NAME] become a doctor?");
});

test("review B: a Hinglish draft order with an advice phrase stays out", () => {
  for (const q of ["एसओपी लिखने में मदद करो और पूरा लिख दो", "mera SOP likhne mein help karo, poora likh do", "SOP kaise likhu mere liye poora likh do", "SOP likhne mein help karo: mere liye 500 words ka draft"]) assert.equal(isOutOfScopeQuestion(q), true, q);
});

test("live 2 Dec rev 00061 (VC-81): a country the judge KEPT stays in the question even though the floor masks it as [CITY] or [NAME]", async () => {
  const { keepJudgedCountries } = await import("../src/student/graph.js");
  const { finalGuestMask } = await import("../src/student/classify.js");
  const through = (q: string, judged: string) => { const f = maskGuestIdentifiers(q); return keepJudgedCountries(q, judged, finalGuestMask(judged, f.spans, f.masked)); };
  assert.equal(through("Which exam do I need for Canada?", "Which exam do I need for Canada?"), "Which exam do I need for Canada?");
  assert.equal(through("What IELTS band do I need for Australia?", "What IELTS band do I need for Australia?"), "What IELTS band do I need for Australia?");
  assert.match(through("ऑस्ट्रेलिया के लिए IELTS कितना चाहिए?", "ऑस्ट्रेलिया के लिए IELTS कितना चाहिए?"), /^ऑस्ट्रेलिया के लिए/u); // 3 Dec (G-HI1): the student's own Devanagari spelling comes back, not the English name
  // vidysea-d6 (3 Dec, 80b3a7c7): "a student in Canada" is masked as [SCHOOL] by the floor; a kept country comes back from that slot too.
  assert.equal(through("What is the monthly cost of living for a student in Canada?", "What is the monthly cost of living for a student in Canada?"), "What is the monthly cost of living for a student in Canada?");
  assert.equal(through("Fees for a student in Germany?", "Fees for a student in Germany?"), "Fees for a student in Germany?");
  // ...but a real school after "student in" stays masked, and so does a country the judge masked.
  assert.ok(!through("I am a student in Delhi Public School, what next?", "I am a student in Delhi Public School, what next?").includes("Delhi Public"));
  assert.equal(through("Cost for a student in Canada?", "Cost for a student in [SCHOOL]?"), "Cost for a student in [SCHOOL]?");
  // Review B: a country word that starts a school name is never put back, and a country written twice stays masked.
  for (const q of ["I am a student in Canada Public School, fees?", "I study in Ireland International School", "student in Canada, my friend Canada",
    "I am a student in Canada International School, what next?", "student in Ireland House"]) {
    assert.ok(!/Canada|Ireland/u.test(through(q, q)), `${q} -> ${through(q, q)}`);
  }
  // vidyax-4e (3 Dec, 5e5411f2): the floor's [SCHOOL] takes the rest of the clause ("Australia work part time"); the country and the plain
  // clause words after it come back, a name after the country never does.
  for (const q of ["Can a student in Australia work part time?", "Which exams does a student in Canada need?", "How many hours can a student in New Zealand work per week?",
    "Does a student in Germany need a blocked account?"]) {
    assert.equal(through(q, q).toLowerCase(), q.toLowerCase(), q);
  }
  for (const q of ["I am a student in Georgia Tech, fees?", "Can a student in Georgia State work part time?", "a student in Canada Sunrise?", "Fees for a student in Canada Sunrise Tech?",
    "Can a student in Ireland Park Academy work part time?", "Fees for a student in Canada Rahul?", "a student in Canada work with Rahul?", "a student in Canada work for Infosys?",
    "Can a student in Canada work part time, my friend Canada?", "a student in Kanpur work part time?"]) {
    assert.ok(!/Canada|Ireland|Georgia|Kanpur|Rahul|Sunrise|Infosys|98100/u.test(through(q, q)), `${q} -> ${through(q, q)}`);
  }
  // Review A (3 Dec), the accepted trade-off pinned: a span made only of a country and closed-list words comes back whole ("Georgia will work"),
  // a span with any other word after the country never does ("Canada work Sharma").
  assert.equal(through("Can a student in Georgia will work?", "Can a student in Georgia will work?"), "Can a student in Georgia will work?");
  assert.equal(through("a student in Canada work Sharma?", "a student in Canada work Sharma?"), "a student in [SCHOOL]?");
  // A phone number after the country stays hidden; the country itself is not an identifier.
  assert.ok(!through("a student in Canada work at 9810012345?", "a student in Canada work at 9810012345?").includes("98100"));
  // The judge masked the span: the floor's mask stands.
  assert.ok(!through("Can a student in Australia work part time?", "Can a student in [SCHOOL]?").includes("Australia"));
  // Review A: mixed slots stay aligned; only the country comes back.
  const mixed = through("Rahul student in Canada, student in Delhi", "Rahul student in Canada, student in Delhi");
  assert.ok(mixed.includes("in Canada") && !/Rahul|Delhi/u.test(mixed), mixed);
  // The judge masked it: the floor's mask stands.
  assert.equal(through("Which exam do I need for Canada?", "Which exam do I need for [CITY]?"), "Which exam do I need for [CITY]?");
  // No destination cue: a name that is also a country stays masked even when the judge missed it.
  assert.match(through("Can Georgia become a doctor?", "Can Georgia become a doctor?"), /\[NAME\]/u);
  // A real home town after "for" is never a country.
  assert.ok(!through("Which college is good for Kanpur?", "Which college is good for Kanpur?").includes("Kanpur"), "a home town is never put back");
  // Review B: a name that is also the destination country is never put back, in any slot.
  for (const [q, j] of [
    ["My name is Georgia, I want to study in Georgia", "My name is Georgia, I want to study in Georgia"],
    ["Which exam for Georgia? My name is Georgia", "Which exam for Georgia? My name is Georgia"],
    ["My friend Canada in Canada", "My friend Canada in Canada"],
    ["My name is Ireland, for Ireland", "My name is Ireland, for Ireland"],
    ["Mera naam Georgia hai, Georgia ke liye", "Mera naam Georgia hai, Georgia ke liye"],
    ["My name is Georgia in Georgia", "My name is [NAME] in Georgia"],
    ["My name is Georgia. Send it to Georgia", "My name is Georgia. Send it to [NAME]"], // review A: the judge masked one occurrence only
  ] as const) {
    const out = through(q, j);
    assert.ok(!/Georgia|Canada|Ireland/iu.test(out), `${q} -> ${out}`);
  }
});

test("live 2 Dec rev 00061 (VC-81) end to end: a Vidysea guest's country reaches the web question, not [CITY]", async () => {
  const kb = fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true });
  const provider = new MockProvider({ responses: {} });
  const grounded = new MockGroundedAnswerer(async () => ({ text: "Most universities ask for 6.0 to 6.5.", sources: [] }));
  const d: StudentGraphDeps = {
    kb, provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: grounded,
    guestPrivacyJudge: { provider: fakeJudge((q) => ({ verdict: "general", masked: q, reason: "career_question" })) },
  };
  for (const [text, country] of [["Which exam do I need for Canada?", "Canada"], ["What IELTS band do I need for Australia?", "Australia"]] as const) {
    const before = grounded.calls.length;
    await runStudentTurn(d, { mode: "anonymous", text, publicPartner: "vidysea-dev" } as never);
    const sent = grounded.calls.slice(before).map((c) => c.question).join(" | ");
    assert.ok(grounded.calls.length > before, `${text}: no web call`);
    assert.ok(sent.includes(country) && !sent.includes("[CITY]"), `${text} -> ${sent.slice(0, 300)}`);
  }
});

test("7 Dec: a guest's 'open my applications' gives the page with an Open card, before any model; 'show my report' stays gated", async () => {
  let judged = 0;
  const grounded = new MockGroundedAnswerer(async () => ({ text: "x", sources: [] }));
  const d: StudentGraphDeps = {
    kb: fakeKb({ search: { status: "ok", hits: [], dropped: 0 }, anonymous: true }), provider: new MockProvider({ responses: {} }), skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW,
    hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => undefined, countAnonymous: async () => undefined, grounding: grounded,
    guestPrivacyJudge: { provider: fakeJudge((q) => { judged++; return { verdict: "general", masked: q, reason: "career_question" }; }) },
  };
  const ask = (text: string, publicPartner: string) => runStudentTurn(d, { mode: "anonymous", text, publicPartner } as never);
  for (const [text, site, path] of [["open my applications", "vidysea-dev", "section=applications"], ["open test requirements", "vidysea-dev", "/student/"], ["open my profile", "pathlynks-preprod", "/profile"]] as const) {
    const out = await ask(text, site);
    assert.equal(out.response.state, "ok", text);
    assert.ok(out.response.message?.includes(path), out.response.message);
    assert.match(out.response.message ?? "", /after sign-in/u);
    assert.ok(out.response.ui, text);
  }
  assert.equal((await ask("show my report", "pathlynks-preprod")).response.state, "sign_in_required");
  assert.equal(judged, 0);
  assert.equal(grounded.calls.length, 0);
});

test("7 Dec: a Germany question without an amount tells the model the official blocked-account figure", async () => {
  const { guidanceHint } = await import("../src/student/graph.js");
  assert.match(guidanceHint("i want btech from germany"), /€11,904 for the first year/u);
  assert.doesNotMatch(guidanceHint("i want btech from canada"), /blocked account/u);
  assert.doesNotMatch(guidanceHint("What are the tuition fees for public universities in Germany?"), /blocked account/u);
});
