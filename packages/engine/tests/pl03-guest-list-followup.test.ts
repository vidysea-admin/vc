// PL-03 (vidyax guest R3, 1 Dec): after "What careers are there other than engineering?", the follow-up "Which of those pays better in India?"
// lost the list it pointed at: the guest follow-up only ever carried a country. A list reference now carries the allow-listed topic words of
// the last answer (else the last question); nothing else from the context crosses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { needsGuestContext, resolveGuestFollowUp } from "../src/student/graph.js";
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
  assert.match(pathlynksTopicQuery(resolveGuestFollowUp("What about the UK?", fees)), /fees.*mba.*uk|mba.*fees.*uk/);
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
    assert.match(resolveGuestFollowUp(q, permit), /\(about post-study work permit visa for studying in/, q);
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
