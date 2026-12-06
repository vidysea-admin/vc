// PL-03 (vidyax guest R3, 1 Dec): after "What careers are there other than engineering?", the follow-up "Which of those pays better in India?"
// lost the list it pointed at: the guest follow-up only ever carried a country. A list reference now carries the allow-listed topic words of
// the last answer (else the last question); nothing else from the context crosses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceCorrection, guidanceHint, needsGuestContext, resolveGuestFollowUp } from "../src/student/graph.js";
import { pathlynksTopicWords } from "../src/student/classify.js";

const CTX = [{
  q: "What careers are there other than engineering?",
  a: "Besides engineering, you could look at design, law, medicine, psychology or data science. Rahul Sharma at 98765 43210 can help.",
}];

test("PL-03: 'which of those' after a careers answer carries the listed topics, not the excluded one", () => {
  const q = "Which of those pays better in India?";
  assert.equal(needsGuestContext(q, CTX), true, "a list reference needs context even when it names a country");
  const out = resolveGuestFollowUp(q, CTX);
  assert.ok(out.startsWith(q), out);
  const words = out.toLowerCase().split(/[^a-z]+/);
  for (const w of ["design", "law", "psychology"]) assert.ok(words.includes(w), `${w}: ${out}`);
  assert.doesNotMatch(out, /\bengineering\b/, out);
});

test("PL-03: only allow-listed topic words cross; a name or a number in the context never does", () => {
  const out = resolveGuestFollowUp("Which of those pays better in India?", CTX);
  assert.doesNotMatch(out, /rahul|sharma|\d{5}/i, out);
  assert.equal(pathlynksTopicWords("Rahul Sharma 98765 43210"). length, 0);
});

test("PL-03: Hinglish and Hindi list references", () => {
  for (const q of ["inme se kaunsa best hai?", "in me se sabse achha kaunsa hai?", "इनमें से कौन सा अच्छा है?", "which of these is easiest?", "are those options good for girls?"]) {
    assert.equal(needsGuestContext(q, CTX), true, q);
    assert.match(resolveGuestFollowUp(q, CTX), /\(among [^)]*design/, q);
  }
});

test("PL-03: no list reference, no change; an empty context, no change; the English 'in me' alone is not a list reference", () => {
  assert.equal(resolveGuestFollowUp("Is IT a good career?", CTX), "Is IT a good career?");
  assert.equal(needsGuestContext("Is IT a good career?", CTX), false);
  assert.equal(needsGuestContext("Does design interest in me matter?", CTX), false);
  assert.equal(resolveGuestFollowUp("Which of those pays better?", []), "Which of those pays better?");
});

test("PL-03 review: a word the question excludes is never carried back; a question with its own subject carries nothing; generic words are no list", () => {
  const ctx = [{ q: "What careers are there?", a: "You could look at engineering, design, law, medicine or psychology." }];
  for (const [q, excluded] of [
    ["Which of those, other than law, pays better?", ["law"]],
    ["Which of those except medicine and law is easiest?", ["medicine", "law"]],
    ["inme se engineering ke alawa kaunsa best hai?", ["engineering"]],
  ] as const) {
    const out = resolveGuestFollowUp(q, ctx);
    const carried = (/\(among ([^)]*)\)/.exec(out)?.[1] ?? "").split(" ");
    assert.ok(carried.includes("design"), `${q} -> ${out}`);
    for (const ex of excluded) assert.ok(!carried.includes(ex), `${q} -> ${out}`);
  }
  assert.equal(resolveGuestFollowUp("Which of these is better, BBA or BCom?", CTX), "Which of these is better, BBA or BCom?");
  assert.equal(resolveGuestFollowUp("Which of these is best for a career in law?", CTX), "Which of these is best for a career in law?");
  for (const q of ["Can I learn from them?", "What is the difference between them?"]) assert.equal(resolveGuestFollowUp(q, CTX), q, q);
  const streams = [{ q: "Should I pick commerce or arts after 10th?", a: "Both streams can work well and many careers open up after either." }];
  assert.match(resolveGuestFollowUp("Which of these has more scope?", streams), /\(among commerce arts\)/);
});

test("PL-03: the last question's topics are used when the answer lists none; the country carry still works", () => {
  const ctx = [{ q: "Should I pick commerce or arts after 10th?", a: "Both can work well, it depends on what you enjoy." }];
  assert.match(resolveGuestFollowUp("Which of these has more scope?", ctx), /\(among [^)]*commerce[^)]*arts/);
  const ctxGermany = [{ q: "Can I study engineering in Germany?", a: "Yes, public universities charge little or no tuition." }];
  assert.match(resolveGuestFollowUp("and what about fees there?", ctxGermany), /for studying in Germany/);
});

test("PL-03 ask words (vidyax R5): the comparison the student asks for reaches the web query as fixed canonical terms", async () => {
  const { pathlynksTopicQuery } = await import("../src/student/classify.js");
  const ctx = [{ q: "What careers are there other than engineering?", a: "You could look at finance, economics or CA." }];
  const pays = pathlynksTopicQuery(resolveGuestFollowUp("Which of those pays better in India?", ctx));
  for (const w of ["finance", "economics", "ca", "salary"]) assert.ok(pays.split(" ").includes(w), pays);
  const short = pathlynksTopicQuery(resolveGuestFollowUp("inme se kaunsa sabse kam saal ka course hai?", ctx));
  for (const w of ["finance", "shortest", "duration"]) assert.ok(short.split(" ").includes(w), short);
  assert.match(pathlynksTopicQuery("which of these courses is easiest?"), /\beasiest\b/);
  const scope = pathlynksTopicQuery("which career has the best scope and demand").split(" ");
  for (const w of ["best", "demand"]) assert.ok(scope.includes(w), scope.join(" "));
  // Title Case or capitals across the whole text keeps the ask (mobile keyboards); a single Title-case ask word is treated as a name.
  assert.ok(pathlynksTopicQuery("WHICH CAREER PAYS BETTER IN INDIA?").split(" ").includes("salary"));
  assert.ok(pathlynksTopicQuery("Which Pays Better, Doctor Or Engineer?").split(" ").includes("salary"));
  assert.match(pathlynksTopicQuery("sabse sasta course kaunsa hai"), /\bcheapest\b/);
  assert.match(pathlynksTopicQuery("kitni kamai hoti hai data science me"), /data science.*salary|salary.*data/);
});

test("PL-03 ask words: only the canonical term crosses, never the raw word; no ask word, no change", async () => {
  const { pathlynksTopicQuery } = await import("../src/student/classify.js");
  assert.equal(pathlynksTopicQuery("Can I study engineering in Germany?"), "engineering germany");
  // Review: an ask word with no topic keeps the default.
  for (const q of ["who is the best?", "best of luck", "mera kam ho gaya", "Is it difficult?"]) assert.equal(pathlynksTopicQuery(q), "career options", q);
  assert.equal(pathlynksTopicQuery("I scored 90%, best of luck", { marks: true }), "90%");
  // Review r2: a normal capitalised opener keeps its ask; "how long" is a duration ask.
  for (const [q, term] of [["Cheapest engineering college in India?", "cheapest"], ["Easiest course for doctor?", "easiest"], ["Best career after 12th science?", "best"],
    ["Demand for engineers?", "demand"], ["How long does MBBS take?", "duration"]] as const) assert.ok(pathlynksTopicQuery(q).split(" ").includes(term), `${q} -> ${pathlynksTopicQuery(q)}`);
  // Review: "at least N years", "kam se kam" and plain ages or experience are not a shortest-duration ask; ambiguous words add nothing.
  for (const [q, bad] of [
    ["at least 2 years of study for law?", /shortest/], ["kam se kam kitne saal engineering me lagte hai", /shortest/],
    ["I am 17 years old, which career suits me?", /duration/], ["I have 5 years of experience, MBA", /duration/],
    ["tour package for goa engineering", /salary/], ["mujhe kam marks mile, doctor ban sakta hu?", /least|shortest/],
    ["engineering is hard to decide", /difficulty/], ["at least 60% for medicine", /least/],
  ] as const) assert.doesNotMatch(pathlynksTopicQuery(q, { marks: true }), bad, q);
  assert.match(pathlynksTopicQuery("kam se kam kitne saal engineering me lagte hai"), /engineering.*duration/);
  // Review: a Title-case ask word is a possible name, at sentence start too.
  for (const q of ["Best wants to be a pilot", "Hi! Best wants to study law", "Achha ko doctor banna hai", "Pays wants to be a doctor"]) {
    assert.doesNotMatch(pathlynksTopicQuery(q), /best|salary/, q);
  }
  const out = pathlynksTopicQuery("Asha Paysa earns kamaai packages 98765 for law");
  assert.doesNotMatch(out, /asha|paysa|kamaai|packages|\d/i, out);
  assert.ok(out.split(" ").includes("salary") && out.split(" ").includes("law"), out);
  assert.equal(pathlynksTopicQuery("hello there"), "career options");
  assert.equal(pathlynksTopicQuery("salary of a doctor").split(" ").filter((w) => w === "salary").length, 1);
});

test("VC-follow-up (scorecard 1 Dec, FU-6): 'And for Australia?' after a work-permit question carries the topic, not just the country", () => {
  const ctx = [{ q: "How long is the post-study work permit in Canada?", a: "Canada's PGWP can be up to 3 years, depending on your programme length." }];
  for (const q of ["And for Australia?", "what about UK?", "aur Germany me?"]) {
    assert.equal(needsGuestContext(q, ctx), true, q);
    const out = resolveGuestFollowUp(q, ctx);
    assert.match(out, /post-study work permit/, `${q} -> ${out}`);
    assert.doesNotMatch(out, /canada/i, `${q} -> ${out}`);
  }
  const fees = [{ q: "What are tuition fees for MBBS in Germany, Rahul here?", a: "Public universities charge little tuition." }];
  const out = resolveGuestFollowUp("And for Italy?", fees);
  assert.match(out, /tuition fees/, out);
  assert.match(out, /mbbs/i, out);
  assert.doesNotMatch(out, /rahul|germany/i, out);
  // A follow-up with its own subject carries nothing; no context, no change.
  assert.equal(resolveGuestFollowUp("And MBA in Australia?", ctx), "And MBA in Australia?");
  assert.equal(resolveGuestFollowUp("And for Australia?", []), "And for Australia?");
  assert.equal(needsGuestContext("Can I study in Australia?", ctx), false);
});

test("FU-6 reviews A+B: the carried topic reaches the PathLynks topic query with the new country; only a bare country follow-up carries", async () => {
  const { pathlynksTopicQuery } = await import("../src/student/classify.js");
  const permit = [{ q: "How long is the post-study work permit in Canada?", a: "Up to 3 years." }];
  const q = pathlynksTopicQuery(resolveGuestFollowUp("And for Australia?", permit)).split(" ");
  for (const w of ["visa", "australia"]) assert.ok(q.includes(w), q.join(" "));
  assert.ok(!q.includes("canada"), q.join(" "));
  const fees = [{ q: "What are the tuition fees for MBA in Canada?", a: "Around CAD 40,000 a year." }];
  const feesQ = pathlynksTopicQuery(resolveGuestFollowUp("What about the UK?", fees)).split(" ");
  for (const w of ["fees", "mba", "uk"]) assert.ok(feesQ.includes(w), feesQ.join(" "));
  assert.ok(!feesQ.includes("canada"), feesQ.join(" "));
  for (const own of ["Also, is Australia safe?", "What about the climate in Australia?", "And what about bursaries in Australia?",
    "What about Australia instead of MBA?", "And is Rahul Sharma ok in Australia?", "And for Australia, is it safe?"]) {
    assert.equal(resolveGuestFollowUp(own, fees), own, own);
    assert.equal(needsGuestContext(own, fees), false, own);
  }
  // An excluded word in the earlier question is never carried; one carry per question.
  const ex = [{ q: "What about visa except tuition in Canada?", a: "Visa rules differ." }];
  assert.doesNotMatch(resolveGuestFollowUp("And for Australia?", ex), /tuition/);
  const both = resolveGuestFollowUp("And of those, which pays better in Australia?", [{ q: "Which careers?", a: "Law, design or psychology." }]);
  assert.equal((both.match(/\(/g) ?? []).length, 1, both);
});

test("FU-6 review r3: exclusion forms, Hinglish frames and stale turns", () => {
  for (const [q, bad] of [
    ["visa ko chhodkar tuition fees in Canada", /visa/], ["ielts aur toefl ko chhodkar fees Canada", /ielts|toefl/],
    ["What is the visa process, not fees, in Canada?", /fees/], ["fees nahi, visa ke bare me Canada", /fees/],
  ] as const) assert.doesNotMatch(resolveGuestFollowUp("And for Australia?", [{ q, a: "ok" }]), bad, q);
  const permit = [{ q: "How long is the post-study work permit in Canada?", a: "Up to 3 years." }];
  for (const q of ["Australia ka kya?", "Australia ke liye?", "Aur Germany mein kya?", "aur Germany me kaisa hai?", "and Australia ke liye?", "and australia mei?"]) {
    assert.equal(needsGuestContext(q, permit), true, q);
    assert.match(resolveGuestFollowUp(q, permit), /\(about how long the post-study work permit visa for studying in/, q);
  }
  assert.equal(resolveGuestFollowUp("Australia?", permit), "Australia?");
  const stale = [{ q: "What are the tuition fees for MBA in Canada?", a: "About CAD 40,000." }, { q: "Is Canada safe?", a: "Generally yes." }];
  assert.equal(resolveGuestFollowUp("And for Australia?", stale), "And for Australia?");
});

test("FU-6 review r4: long exclusion lists, an excluded visa, hostile context and the word cap", () => {
  const ask = "And for Australia?";
  for (const q of [
    "What is the visa process other than tuition fees, living cost and loans?",
    "Visa rules except tuition, fees, living cost and loans",
    "Visa rules, skip tuition and living cost and loans",
    "tuition, living cost aur loans ke alawa visa rules",
  ]) assert.equal(resolveGuestFollowUp(ask, [{ q, a: "ok" }]), `${ask} (about visa for studying in Australia)`, q);
  assert.doesNotMatch(resolveGuestFollowUp(ask, [{ q: "What is the post-study work permit for graduates, not the visa?", a: "ok" }]), /visa/);
  assert.doesNotMatch(resolveGuestFollowUp(ask, [{ q: "Visa and ex​cept tuition in Canada", a: "ok" }]), /tuition/);
  assert.doesNotMatch(resolveGuestFollowUp(ask, [{ q: "Visa rules, don't count tuition in Canada", a: "ok" }]), /tuition/);
  const hostile = [{ q: "Rahul Sharma (rahul.s@example.com, 98765 43210) from Jordan asks about the PGWP and IELTS in Canada", a: "Priya Verma says call 98765 43210." }];
  assert.equal(resolveGuestFollowUp(ask, hostile), `${ask} (about pgwp ielts visa for studying in Australia)`);
  const many = [{ q: "visa tuition fees scholarship living cost ielts toefl pte gre gmat intake deadline loan in Canada", a: "ok" }];
  const carried = /\(about (.*) for studying/.exec(resolveGuestFollowUp(ask, many))![1]!.split(" ");
  assert.ok(carried.length <= 8, carried.join(" "));
  assert.equal(needsGuestContext("And for Australia 98%", many), false);
  assert.match(resolveGuestFollowUp("And for the UK?", many), /for studying in UK\)$/);
});

test("FU-6 review r5: articles inside exclusions, distant cues, Hinglish cues and the visa within the cap", () => {
  const ask = "And for Australia?";
  for (const q of ["What is the visa process other than the tuition and fees?", "visa process, ignore the tuition and fees", "visa rules, not the tuition and fees"]) {
    assert.equal(resolveGuestFollowUp(ask, [{ q, a: "ok" }]), `${ask} (about visa for studying in Australia)`, q);
  }
  assert.doesNotMatch(resolveGuestFollowUp(ask, [{ q: "What is the PGWP, not about the visa?", a: "ok" }]), /visa/);
  for (const q of ["visa rules, fees ki zarurat nahi", "visa rules, tuition mat batao", "visa rules, tuition chhodo", "visa rules IELTS ke bina"]) {
    assert.equal(resolveGuestFollowUp(ask, [{ q, a: "ok" }]), `${ask} (about visa for studying in Australia)`, q);
  }
  const full = [{ q: "post-study work permit tuition fees scholarship ielts toefl gre gmat intake in Canada", a: "ok" }];
  const carried = /\(about (.*) for studying/.exec(resolveGuestFollowUp(ask, full))![1]!.split(" ");
  assert.ok(carried.length <= 8 && carried.includes("visa"), carried.join(" "));
});

test("FU-6 on PathLynks (vidyax r7, 1 Dec): the post-study work permit survives the allow-listed web query, T1 and the follow-up", async () => {
  const { guestWebQuestion } = await import("../src/student/graph.js");
  const { pathlynksTopicQuery } = await import("../src/student/classify.js");
  const S = { speakers: [] } as never;
  const t1 = pathlynksTopicQuery("How long is the post-study work permit in Canada?");
  for (const w of ["post-study", "permit", "canada", "duration"]) assert.ok(t1.split(" ").includes(w), t1);
  assert.doesNotMatch(guestWebQuestion("How long is the post-study work permit in Canada?", S), /^Compare/);
  const t2 = guestWebQuestion(resolveGuestFollowUp("And for Australia?", [{ q: "How long is the post-study work permit in Canada?", a: "ok" }]), S);
  for (const w of ["post-study", "permit", "australia"]) assert.ok(t2.split(" ").includes(w), t2);
  assert.doesNotMatch(t2, /^Compare/);
  assert.match(pathlynksTopicQuery("What is the PGWP and the graduate visa?"), /pgwp.*graduate.*visa/);
  // Still closed vocabulary: a name next to the visa words never rides along.
  assert.doesNotMatch(guestWebQuestion("Rahul Sharma asks about the post-study work permit in Canada", S), /rahul|sharma/i);
});

test("FU-6 (vidysea-cb, 1 Dec): a duration question's follow-up carries the fixed 'how long' ask too, and only when it was asked", async () => {
  const { guestWebQuestion } = await import("../src/student/graph.js");
  const S = { speakers: [] } as never;
  for (const q of ["How long is the post-study work permit in Canada?", "Canada PGWP kitne saal ka hota hai?", "What is the duration of the PGWP in Canada?"]) {
    const r = resolveGuestFollowUp("And for Australia?", [{ q, a: "ok" }]);
    assert.match(r, /\(about how long the .*permit|\(about how long the .*pgwp/i, `${q} -> ${r}`);
    assert.match(r, /Australia\)$/, r);
    assert.ok(guestWebQuestion(r, S).split(" ").includes("duration"), guestWebQuestion(r, S));
  }
  const plain = resolveGuestFollowUp("And for Australia?", [{ q: "What is the post-study work permit in Canada?", a: "It lasts up to 3 years." }]);
  assert.doesNotMatch(plain, /how long/, plain);
});

test("FU-6 reviews A+B (1 Dec): country kept with visa nouns, PR served, any dash in post-study, an excluded duration not carried, kab tak carried", async () => {
  const { guestWebQuestion } = await import("../src/student/graph.js");
  const { pathlynksTopicQuery } = await import("../src/student/classify.js");
  const S = { speakers: [] } as never;
  for (const [q, want] of [
    ["How long is the PGWP in Canada?", ["pgwp", "canada", "duration"]],
    ["How long is the post-study visa in Australia?", ["post-study", "visa", "australia"]],
    ["How long is the PR process in Canada?", ["pr", "canada"]],
    ["How long is the post study work permit in Canada?", ["post-study", "permit"]],
    ["How long is the post–study work permit in Canada?", ["post-study", "permit"]],
  ] as const) {
    const w = pathlynksTopicQuery(q).split(" ");
    for (const x of want) assert.ok(w.includes(x), `${q} -> ${w.join(" ")}`);
  }
  for (const q of ["Other than the duration, what is the PGWP fee in Canada?", "PGWP fees, not the duration, in Canada", "duration ke alawa PGWP fees Canada", "Canada PGWP duration nahi, fees batao", "What is the PGWP in Canada, no need for duration?"]) {
    const r = resolveGuestFollowUp("And for Australia?", [{ q, a: "ok" }]);
    assert.doesNotMatch(r, /how long/, `${q} -> ${r}`);
    assert.ok(!guestWebQuestion(r, S).split(" ").includes("duration"), `${q} -> ${guestWebQuestion(r, S)}`);
  }
  assert.match(resolveGuestFollowUp("And for Australia?", [{ q: "PGWP kab tak valid hai Canada", a: "ok" }]), /how long the/);
});

test("FU-6 reviews A+B: the new visa words never loosen the gate or carry a name", async () => {
  const { isPathlynksGeneralAsk, pathlynksTopicQuery } = await import("../src/student/classify.js");
  for (const q of ["Riya needs a permit, what should she do?", "Graduate Sharma wants immigration help", "my PR got rejected", "Can Abhi get PGWP", "PGWP of my brother Sahil"]) {
    assert.equal(isPathlynksGeneralAsk(q), false, q);
    assert.doesNotMatch(pathlynksTopicQuery(q), /riya|sharma|abhi|sahil|brother|\d/i, q);
  }
});

test("FU-3/FU-5 vidyax r8 (1 Dec): a list follow-up after a list follow-up uses the original list; fixed two-word fields stay whole", async () => {
  const { guestWebQuestion } = await import("../src/student/graph.js");
  const S = { speakers: [] } as never;
  const t1 = { q: "What careers are there other than engineering?", a: "Options include management, law, design, BCA, commerce and finance, hotel management and media." };
  const t2 = { q: "Which of those pays better in India?", a: "Generally finance and computer science, AI and machine learning roles pay the most." };
  const r = resolveGuestFollowUp("inme se kaunsa sabse kam saal ka course hai?", [t1, t2]);
  assert.match(r, /\(among .*management.*law.*design/, r);
  assert.doesNotMatch(r, /machine/, r);
  const web = guestWebQuestion(r, S);
  assert.match(web, /^Compare .*: which takes the shortest time to complete\? Start with the one that comes out on top\.$/, web);
  const b1 = { q: "What can I study after 12th commerce or arts?", a: "Commerce covers accountancy, business studies and economics; arts covers psychology, history and political science." };
  const b2 = { q: "Which of these is easiest to get into?", a: "It sounds like you're exploring different paths! Let's break down these terms." };
  const r5 = resolveGuestFollowUp("inme se sabse sasta course kaunsa hai?", [b1, b2]);
  assert.match(r5, /\(among accountancy business economics psychology history\)/, r5); // streams frame the list; the courses are the options (FU-4)
  assert.match(guestWebQuestion(r5, S), /which is the cheapest/, guestWebQuestion(r5, S));
  // The newest turn still wins when it is not itself a list follow-up.
  assert.match(resolveGuestFollowUp("Which of those pays better?", [b1, t1]), /\(among management/);
  const { pathlynksComparisonQuestion } = await import("../src/student/classify.js");
  assert.equal(pathlynksComparisonQuestion("computer science machine learning law shortest duration"), "Compare computer science, machine learning, law: which takes the shortest time to complete? Start with the one that comes out on top.");
});

test("Review C (1 Dec): site-help cue is anchored; field pairs sharing a word; all-list-ref context keeps the newest turn", async () => {
  const { siteHelpCue } = await import("../src/tools/navigate.js");
  const { pathlynksComparisonQuestion, pathlynksTopicQuery } = await import("../src/student/classify.js");
  for (const q of ["Are you human or AI?", "Are you a bot?", "who made you", "what is your name", "Can I talk to a real person?", "Is it free?", "How much does it cost?",
    "How does this work?", "What is this tool?", "Is my data safe?", "I forgot my password", "Is the discovery test free", "how much is the psychometric test", "क्या यह मुफ़्त है", "kya yeh free hai",
    "What is PathLynks?", "Where is the Career Library?", "How do I sign up?"]) assert.equal(siteHelpCue(q), true, q);
  for (const q of ["inme se sabse sasta course kaunsa hai?", "I have a question about MBA fees", "What does an accountant study?", "Is accountancy a good course?", "How to register for JEE Main?",
    "How to become a counsellor?", "Which course is best for me here in India?", "what are my plans after 12th?", "What is the price of a BTech at IIT?",
    "Which package is best for a software engineer?", "best sites for scholarships", "what is the link between maths and AI careers"]) assert.equal(siteHelpCue(q), false, q);
  assert.match(pathlynksComparisonQuestion(pathlynksTopicQuery("computer science or data science, which is cheapest?")), /^Compare computer science, data science: /);
  assert.match(pathlynksComparisonQuestion(pathlynksTopicQuery("civil engineering or mechanical engineering, which pays more?")), /^Compare civil engineering, mechanical engineering: /);
  const allRefs = [{ q: "Which of those pays better?", a: "Law and design pay well." }, { q: "inme se kaunsa sabse sasta?", a: "Commerce and arts are cheapest." }];
  assert.match(resolveGuestFollowUp("inme se kaunsa easiest?", allRefs), /\(among commerce arts\)/);
});

test("Review D (1 Dec): more site cues kept, career asks not; a skipped follow-up's exclusion holds", async () => {
  const { siteHelpCue } = await import("../src/tools/navigate.js");
  for (const q of ["Who built you?", "Can I talk to a human?", "How do I use this?", "How do I start?"]) assert.equal(siteHelpCue(q), true, q);
  for (const q of ["What is the scope of accounting as a career?", "I have a question: which course is cheapest?", "salary packages after MBA", "How to become a career counsellor?",
    "What does a site engineer do?", "App developer career scope?", "How many credits for BTech?", "Study plans after 12th commerce", "Which course should I take here in India?"]) assert.equal(siteHelpCue(q), false, q);
  const ctx = [{ q: "What careers are there other than engineering?", a: "Options include management, law, design and hotel management." }, { q: "Which of those other than law?", a: "Many good options." }];
  const r = resolveGuestFollowUp("inme se kaunsa sabse sasta?", ctx);
  assert.match(r, /\(among management design/, r);
  assert.doesNotMatch(r, /\blaw\b/, r);
});

test("Scorecard 1 Dec late (FU-3, FR-PL1): the list-giving question's exclusion holds on its answer; a comparison ask compares at most 5", async () => {
  const { guestWebQuestion } = await import("../src/student/graph.js");
  const S = { speakers: [] } as never;
  const a1 = "There are many fulfilling career options outside of engineering. Popular choices include finance and economics, law, design, media and journalism, business management, psychology, and data analytics.";
  const ctx = [{ q: "What careers are there other than engineering?", a: a1 }, { q: "Which of those pays better in India?", a: "Finance and engineering pay the most." }];
  const r = resolveGuestFollowUp("inme se kaunsa sabse kam saal ka course hai?", ctx);
  assert.doesNotMatch(r, /\bengineering\b/, r);
  const among = /\(among ([^)]*)\)/.exec(r)?.[1]?.split(" ") ?? [];
  assert.ok(among.length >= 2 && among.length <= 5, r);
  assert.match(guestWebQuestion(r, S), /^Compare .*: which takes the shortest time to complete\? Start with the one that comes out on top\.$/);
  // A plain list reference (no comparison ask) keeps the wider cap.
  const wide = resolveGuestFollowUp("Tell me about those options", [{ q: "What careers are there in arts?", a: "Law, design, journalism, psychology, history, sociology, economics and media." }]);
  assert.ok((/\(among ([^)]*)\)/.exec(wide)?.[1]?.split(" ").length ?? 0) > 5, wide);
  // FR-PL1: biology careers from the answer reach the comparison.
  const bio = resolveGuestFollowUp("Which of these has the shortest course?", [{ q: "What careers are there in biology other than doctor?", a: "Other biology careers: biotechnology, microbiology, genetics, pharmacy, forensic science and nutrition." }]);
  assert.match(bio, /\(among [^)]*biotechnology[^)]*microbiology/, bio);
  assert.doesNotMatch(bio, /\bdoctor\b/, bio);
});

test("Scorecard 1 Dec late (FR-VD5): a pronoun follow-up keeps the previous question's fixed topic and country; nothing else crosses", () => {
  const ctx = [{ q: "What is the post-study work visa in the UK?", a: "The UK Graduate Route lets graduates stay and work. Rahul Sharma at 98765 43210 can help." }];
  assert.equal(needsGuestContext("How long is it valid for?", ctx), true);
  const r = resolveGuestFollowUp("How long is it valid for?", ctx);
  assert.match(r, /^How long is it valid for\? \(about post-study work visa for studying in UK\)$/, r);
  assert.doesNotMatch(r, /rahul|sharma|\d/i);
  // A question with its own topic, subject or country is left alone.
  for (const q of ["Is it hard to get an IELTS 7?", "Is it the same in Canada?", "Is this good for data science?"]) {
    assert.doesNotMatch(resolveGuestFollowUp(q, ctx), /\(about post-study/, q);
  }
  // Review (two blind reviewers): chit-chat and ordinary pronoun questions are left alone and need no context judge.
  for (const q of ["What is IT?", "Is it hard?", "Can you explain that in simple words?", "Who made this?", "Is that a scam?", "Thank you for that",
    "Thank you, that helps", "ye kya hai?", "Is it free?", "Is it worth it?", "what is the best way to prepare for it", "How long is IT valid for?"]) {
    assert.equal(resolveGuestFollowUp(q, ctx), q, q);
    assert.equal(needsGuestContext(q, ctx), false, q);
  }
  // Other validity and duration asks carry.
  for (const q of ["Can it be extended?", "iski validity kitni hai?", "When does it expire?"]) assert.match(resolveGuestFollowUp(q, ctx), /\(about post-study work visa for studying in UK\)$/, q);
  // No context: nothing to carry.
  assert.equal(needsGuestContext("How long is it valid for?", []), false);
  // The previous question excluded the visa: not carried.
  assert.doesNotMatch(resolveGuestFollowUp("How long is it?", [{ q: "Not the visa, what about tuition fees in the UK?", a: "Fees vary." }]), /visa/);
});

test("Batch A2 review: an unanswered turn (empty answer) between a list and a list reference does not hide the list; a pronoun still uses it", () => {
  const list = { q: "What careers are there other than engineering?", a: "Besides engineering, look at law, design and psychology." };
  const r = resolveGuestFollowUp("Which of those pays better?", [list, { q: "Tell me about xyzzy", a: "" }]);
  assert.match(r, /\(among [a-z ]*law[a-z ]*\)$/, r);
  assert.doesNotMatch(r, /engineering/);
  const v = resolveGuestFollowUp("How long is it valid for?", [list, { q: "What is the post-study work visa in the UK?", a: "" }]);
  assert.match(v, /\(about post-study work visa for studying in UK\)$/, v);
});

test("vidysea-53 (1 Dec, 00041): 'of them' and 'which one' are list references; the list question's country is carried; Hinglish kaam reads as work", () => {
  assert.equal(resolveGuestFollowUp("Which of these is the cheapest?", [{ q: "Which UK universities are good for law?", a: "Cambridge, Oxford, UCL, LSE and KCL are strong for law." }]), "Which of these is the cheapest? (among Cambridge, Oxford, UCL, LSE in UK)"); // VC-80: the names of the answer cross, not only the subject
  assert.equal(resolveGuestFollowUp("Which of these is the cheapest in Canada?", [{ q: "Which UK universities are good for law?", a: "Cambridge and KCL." }]).includes(" in UK"), false, "its own country wins");
  assert.match(resolveGuestFollowUp("Which of them is the shortest?", [{ q: "What can I do after 12th arts other than BA?", a: "You can do BBA, BJMC, BCA or BSW." }]), /\(among bba[a-z ]*\)$/);
  assert.match(resolveGuestFollowUp("which one pays better?", [{ q: "Should I do an MBA or a Masters in data science in Canada?", a: "Both are good." }]), /\(among mba [a-z ]*data science in Canada\)$/);
  assert.equal(resolveGuestFollowUp("aur Germany mein?", [{ q: "Canada mein MS ke baad kaam kar sakte hain?", a: "Yes, PGWP." }]), "aur Germany mein? (about ms work for studying in Germany)");
  // No context: nothing.
  assert.equal(needsGuestContext("which one pays better?", []), false);
  // A personal detail in the list question never crosses: only closed vocabulary does.
  assert.doesNotMatch(resolveGuestFollowUp("Which of them is cheapest?", [{ q: "Rahul Sharma 98765 43210 asks which UK universities are good for law", a: "KCL." }]), /rahul|sharma|\d/i);
});

test("batch A2 review B: a fresh statement or a wider question is not re-topiced; a place the question names itself blocks the country carry", () => {
  const ctx = [{ q: "Which UK universities are good for law?", a: "Cambridge, Oxford, UCL and KCL are strong for law." }];
  for (const fresh of ["most of them say that studying is hard", "Which one is the best country to study in?", "of them all, what is the cheapest country?"]) {
    assert.equal(resolveGuestFollowUp(fresh, ctx), fresh, fresh);
  }
  for (const own of ["Which of these is cheapest in the US?", "Which of these is cheapest in Deutschland?", "Which of these is cheapest in Toronto?",
    "Which of these is cheapest in Europe?", "Which of these is cheapest in Brazil?", "Which of these is cheapest in my home country?",
    "inme se Toronto mein sabse sasta kaunsa?", "इनमें से भारत में कौन सा सबसे सस्ता?",
    // Re-review: other prepositions and a bare choice of places.
    "Which of these is cheapest, Toronto or Paris?", "inme se sabse sasta Berlin ya Paris?", "which of these is cheapest near Toronto",
    "which of these is cheapest from Toronto", "which of these is cheapest within Europe", "which of these is cheapest across Europe",
    "Which of these is the cheapest ,Toronto me?", "which of these is cheapest back home"]) {
    assert.equal(resolveGuestFollowUp(own, ctx).includes("in UK"), false, own);
  }
  // Still carried: a bare comparison, and "which one of them".
  assert.equal(resolveGuestFollowUp("Which one of them is the cheapest?", ctx), "Which one of these options is the cheapest? (among Cambridge, Oxford, UCL in UK)");
  // Live 00042: with its own country it is still a list reference (the subject carries, the country is its own).
  assert.equal(resolveGuestFollowUp("Which one of them is the cheapest in Canada?", ctx), "Which one of these options is the cheapest in Canada? (among Cambridge, Oxford, UCL)");
  assert.equal(resolveGuestFollowUp("in dono me se sabse sasta kaunsa?", ctx), "in dono me se sabse sasta kaunsa? (among Cambridge, Oxford, UCL in UK)");
});

test("batch A2 review A: two countries carry neither; 'which one' needs a comparison ask with no country; no list when every turn went unanswered", () => {
  assert.equal(resolveGuestFollowUp("Which of these is the cheapest?", [{ q: "Compare law universities in the UK and Canada", a: "Toronto, McGill, Oxford and Cambridge are strong for law." }]), "Which of these is the cheapest? (among Toronto, McGill, Oxford, Cambridge)");
  const ctx = [{ q: "Which UK universities are good for law?", a: "Cambridge, Oxford, UCL and KCL are strong for law." }];
  for (const q of ["Which one is better, UK or Canada?", "Which one should I choose?", "I am proud of them", "What is the tuition of them?", "Can you pick from them?", "What is the difference between them?"]) {
    assert.equal(resolveGuestFollowUp(q, ctx), q, q);
    assert.equal(needsGuestContext(q, ctx), false, `${q} costs no judge call`);
  }
  assert.equal(resolveGuestFollowUp("Which of those pays better?", [{ q: "Visa for UK?", a: "" }]), "Which of those pays better?");
});

test("vidysea-53 (00042): countries list, two named countries, 'of them' made explicit, frame words dropped, bare reference", async () => {
  const { bareListReference } = await import("../src/student/graph.js");
  const countries = [{ q: "Which countries are good for a Masters in computer science?", a: "The USA is often a top choice. Other countries like Germany, the UK, Canada and Australia also offer excellent programs." }];
  assert.equal(resolveGuestFollowUp("Which of those is cheapest?", countries), "Which of those is cheapest? (among the countries USA, Germany, UK, Canada, Australia for masters computer science)");
  const pair = [{ q: "Should I do an MBA in the UK or Ireland?", a: "Both offer recognised MBA programs; a Master of Finance is another route." }];
  assert.equal(resolveGuestFollowUp("which one is cheaper?", pair), "which one is cheaper? (comparing UK and Ireland for mba)");
  // A list of universities in two countries is still a list, not the pair.
  assert.doesNotMatch(resolveGuestFollowUp("Which of those is the cheapest?", [{ q: "Top law universities in the UK and Canada?", a: "Oxford and Toronto are strong for law." }]), /comparing/);
  const mba = [{ q: "Top universities for an MBA in the USA?", a: "Harvard Business School, Stanford Graduate School of Business and Wharton rank highly for an MBA." }];
  const r = resolveGuestFollowUp("Which of them is the cheapest?", mba);
  assert.match(r, /^Which of these options is the cheapest\? \(among Harvard Business School, Stanford Graduate School of Business, Wharton in USA\)$/u, r);
  assert.doesNotMatch(r, /universit|graduate/u, "frame words are no options");
  // PL-29 (6 Dec, live on e2613cb1): "Stanford, Harvard, and Wharton" carried only two of the three.
  assert.equal(resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Which are good universities for MBA in USA?", a: "Some of the top US universities for an MBA include Stanford, Harvard, and Wharton, known for their strong networks." }]), "Which of these options is the cheapest? (among Stanford, Harvard, Wharton in USA)");
  // 6 Dec: German and Dutch technical universities by their usual short names; "TUM, RWTH and ETH" carried the question's topic instead.
  const de = (a: string) => resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Good universities for CS in Germany?", a }]);
  assert.equal(de("TUM, RWTH Aachen and TU Berlin are good options."), "Which of these options is the cheapest? (among TUM, RWTH Aachen, TU Berlin in Germany)");
  assert.equal(de("TU Munich, ETH Zurich and RWTH are strong."), "Which of these options is the cheapest? (among TU Munich, ETH Zurich, RWTH in Germany)");
  assert.equal(resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Good universities for CS abroad?", a: "RWTH Aachen, TUM, TU Delft and Toronto are strong." }]), "Which of these options is the cheapest? (among RWTH Aachen, TUM, TU Delft, Toronto)");
  // Review A: one university is one option; KIT and LMU are common acronyms; a hyphenated use is no option.
  assert.equal(resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Good universities for CS abroad?", a: "Technical University of Munich, also called TUM, and Stanford, Harvard." }]), "Which of them is the cheapest? (among Technical University of Munich, Stanford, Harvard)".replace("them", "these options"));
  assert.equal(resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Which are the best options?", a: "Stanford, Harvard, Yale; the Developer KIT and the LMU Lab are free; TUM-based startups too." }]), "Which of these options is the cheapest? (among Stanford, Harvard, Yale)");
  // A Hinglish pronoun (also in capitals) or a first-aid kit is no university, and the names after a pronoun "TUM" stay protected.
  assert.equal(resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Which are the best options?", a: "Stanford, Harvard. TUM KAR SAKTE HO." }]), "Which of these options is the cheapest? (among Stanford, Harvard)");
  for (const a of ["Tum Germany ja sakte ho; Stanford bhi accha hai.", "Carry a first-aid kit; Stanford is a good choice.", "ETH is a ticker; TU is not a university; Stanford is.", "TUM Stanford, Harvard ja sakte ho.", "TU\nMunich and Stanford."]) {
    assert.equal(resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Which are the best options?", a }]), "Which of them is the cheapest?", a);
  }
  // Review A: a crypto ticker, a person or a region is not an option.
  for (const a of ["Learn Solidity. ETH and BTC are common; Stanford offers a course.", "Stanford is great; Purdue Sir said it too, and Cornell Gupta wrote a book.", "I suggest MIT. Also, Northwestern Europe is cold; Kellogg cereal is unrelated."]) {
    assert.equal(resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Which are the best options?", a }]), "Which of them is the cheapest?", a);
  }
  // A pronoun that resolved nothing is left as typed.
  assert.equal(resolveGuestFollowUp("Which of them is the cheapest?", [{ q: "Visa for UK?", a: "" }]), "Which of them is the cheapest?");
  for (const q of ["Which of these is the cheapest?", "which one is cheaper?", "inme se sabse sasta kaunsa?"]) assert.equal(bareListReference(q), true, q);
  for (const q of ["Which of these MBA programs is cheapest?", "Which one is cheaper, UK or Canada?", "Which university is the cheapest?"]) assert.equal(bareListReference(q), false, q);
});

test("vidysea-53 review 2: answer order, no comparison-baseline India, no home country, clarify only for a bare ask", async () => {
  const { bareListReference, listRefClarifyText, LIST_REF_CLARIFY_TEXT } = await import("../src/student/graph.js");
  const eng = [{ q: "Which countries are best for engineering?", a: "Germany, USA, UK, Canada, Australia, Ireland, France, Netherlands, Sweden, Japan, Singapore and Italy are strong. Compared to India, costs are higher." }];
  assert.equal(resolveGuestFollowUp("which of these is cheapest?", eng), "which of these is cheapest? (among the countries Germany, USA, UK, Canada, Australia, Ireland, France, Netherlands for engineering)");
  assert.doesNotMatch(resolveGuestFollowUp("which one is better for jobs?", [{ q: "I am from India, should I study in the UK?", a: "The UK has a Graduate visa." }]), /comparing/);
  assert.equal(resolveGuestFollowUp("which one is cheaper?", [{ q: "Should I do an MBA in the UK or Ireland?", a: "Both are good." }]), "which one is cheaper? (comparing UK and Ireland for mba)", "asked order");
  for (const q of ["Which one is better, Harvard or Oxford?", "Which of these is cheaper, Harvard or MIT?", "Which of these is cheapest in Toronto?", "Which of them are hiring in Bangalore?", "Which of these is cheapest for 12th pass students?", "Are these courses hard?"]) {
    assert.equal(bareListReference(q), false, q);
  }
  for (const q of ["Which of them is ranked highest?", "inme se sabse sasta kaunsa?"]) assert.equal(bareListReference(q), true, q);
  assert.equal(listRefClarifyText("en"), LIST_REF_CLARIFY_TEXT);
  assert.match(listRefClarifyText("hi"), /विकल्पों/u);
  assert.match(listRefClarifyText("hi-Latn"), /compare karna/u);
});

test("vidyax r11x FU-4 / vidysea-53 VC-23: the streams the student named frame the list; the options are the courses listed under them", () => {
  const fu4 = resolveGuestFollowUp("Which of these is easiest to get into?", [{ q: "What can I study after 12th commerce or arts?", a: "After 12th Commerce you can do B.Com, BBA, CA or economics. After Arts you can do BA, BA LLB, journalism or psychology." }]);
  assert.equal(fu4, "Which of these is easiest to get into? (among b.com bba ca economics ba)");
  assert.notEqual(guidanceHint(fu4), "");
  assert.notEqual(guidanceCorrection(fu4, "Commerce generally suits students interested in business, while Arts is for those who enjoy humanities."), undefined);
  assert.equal(guidanceCorrection(fu4, "B.Com is generally the easiest to get into, as most colleges admit on 12th marks."), undefined);
  const vc23 = resolveGuestFollowUp("inme se kaunsa sabse kam saal ka course hai?", [{ q: "12th science ke baad kaun se courses kar sakte hain?", a: "PCM ke baad BTech, BSc, BCA aur architecture; PCB ke baad MBBS, BDS, BPharm aur nursing kar sakte hain." }]);
  assert.doesNotMatch(vc23, /\bpcm\b|\bpcb\b/);
  assert.match(vc23, /\(among btech bsc bca/);
  // A list of streams alone keeps the streams as the options.
  assert.equal(resolveGuestFollowUp("Which one is easiest?", [{ q: "Science, commerce or arts, which stream?", a: "Science, commerce and arts each suit different interests." }]), "Which one is easiest? (among science commerce arts)");
});

test("FU-4 review (1 Dec): streams offered as the choice stay the options; dotted initials read as courses; typed options stay closed", () => {
  const ask = "Which of these is easiest to get into?";
  // Review 1: the student chose between streams, so the streams are the options, not what each stream opens.
  assert.equal(resolveGuestFollowUp(ask, [{ q: "Should I choose science or commerce after 10th?", a: "Science opens engineering and medicine; commerce opens CA and BBA." }]), `${ask} (among science commerce)`);
  assert.equal(resolveGuestFollowUp(ask, [{ q: "Which stream is better, science or commerce?", a: "Science opens engineering and medicine; commerce opens CA and B.Com." }]), `${ask} (among science commerce)`);
  // Review 2: dotted initials and a dot at sentence end.
  assert.equal(resolveGuestFollowUp(ask, [{ q: "What can I study after 12th commerce?", a: "Try B.Com., B.B.A., B.C.A. or B.A." }]), `${ask} (among b.com bba bca ba)`);
  assert.match(resolveGuestFollowUp(ask, [{ q: "What can I study after 12th commerce?", a: "B.Com. BBA. B.A. in Economics. M.B.A later." }]), /\(among b\.com bba ba economics/);
  // One course plus the framing streams: one course is no set, so the streams stay.
  assert.match(resolveGuestFollowUp(ask, [{ q: "What can I study after 12th commerce or arts?", a: "Commerce or arts, and B.Com is common." }]), /\(among commerce arts b\.com\)/);
  // A hostile typed list carries nothing outside the vocabulary.
  const typed = "Which of these is easiest? (among john. smith. b.com bba)";
  assert.equal(guidanceCorrection(typed, "Ravi Smith is easiest."), guidanceCorrection(typed, "Nothing named here."));
  assert.equal(guidanceCorrection(typed, "BBA is easiest to get into."), undefined);
  assert.notEqual(guidanceCorrection(`${ask} (among b.com bba ca)`, "B. Sc is easier for science students."), undefined);
});
