// B2-a S-29: VC never claims it saved or updated something unless a save happened. The engine saves nothing itself, so such a claim is
// replaced by an honest line that offers the save (the confirm flow).
import { test } from "node:test";
import assert from "node:assert/strict";
import { keepAsk, opensWithCorrection, withoutSaveOffer, withoutUnbackedSaveClaims } from "../src/student/graph.js";

const CLAIM = /\b(?:I(?:'ve| have)\s+(?:updated|saved|noted|remembered)|has been (?:updated|saved))\b/iu;

test("S-29: unit: a claimed save on a correction ask is replaced by an offer", () => {
  const typed = "Correction: it is the coding club, not the robotics club. Please update that.";
  for (const m of ["Got it, I have updated your preference to the coding club.", "Done! I've saved that. The coding club is a great choice.", "Noted, your preference has been updated to the coding club."]) {
    const out = withoutUnbackedSaveClaims(m, typed);
    assert.doesNotMatch(out, CLAIM, out);
    assert.match(out, /haven't saved/iu, out);
    assert.match(out, /remember/iu, out);
  }
  assert.match(withoutUnbackedSaveClaims("Done! I've saved that. The coding club is a great choice.", typed), /coding club is a great choice/u);
});

test("S-29: unit: ordinary answers and non-store asks are untouched", () => {
  assert.equal(withoutUnbackedSaveClaims("I saved you time by listing the steps. Public universities charge no tuition.", "how much is tuition?"), "I saved you time by listing the steps. Public universities charge no tuition.");
  assert.equal(withoutUnbackedSaveClaims("I have updated your preference.", "what are the fees?"), "I have updated your preference.");
  assert.equal(withoutUnbackedSaveClaims("The coding club meets weekly.", "Please update my club"), "The coding club meets weekly.");
});

const FIX = "Correction: it is the coding club, not the robotics club. Please update that.";
const KEEP = "The coding club meets on Fridays.";
const CLAIMS = /Done\s*[—-]\s*saved|^Saved\.|is now the coding club|added it to your profile|set it to coding club|I'll remember that/mu;

test("S-29 r2: how/where questions and non-fact store words never lose a sentence", () => {
  for (const [typed, reply] of [
    ["how do I change my profile photo", "Open Settings and pick a new photo. Your changes have been saved on the site once you click Submit."],
    ["how do I change my IELTS date?", "Open the booking portal and reschedule. The change has been saved there once you confirm."],
    ["how do I change my course", "Ask the admissions office. Your updated choice has been recorded once they confirm."],
    ["save the deadline for me", "The deadline is 15 January. Your reminder has been saved on the calendar page."],
    ["Can I update my email on the site?", "Yes. I have updated the steps below."],
  ] as const) assert.equal(withoutUnbackedSaveClaims(reply, typed), reply, typed);
});

test("S-29 r2: more claim shapes are replaced, other sentences kept", () => {
  for (const claim of ["Done — saved as coding club.", "Saved.", "Your preference is now the coding club.", "I have added it to your profile.", "I've set it to coding club.", "Sure, I'll remember that."]) {
    const out = withoutUnbackedSaveClaims(`${claim} ${KEEP}`, FIX);
    assert.doesNotMatch(out, CLAIMS, `${claim} -> ${out}`);
    assert.match(out, /haven't saved/u, out);
    assert.ok(out.includes(KEEP), out);
  }
});

test("S-29 r2: Hindi and Hinglish claims are stripped and the offer is localized", () => {
  const hi = withoutUnbackedSaveClaims("आपका लक्ष्य अपडेट कर दिया गया है। कोडिंग क्लब शुक्रवार को होता है।", "सुधार: यह कोडिंग क्लब है। कृपया अपडेट कर दो।");
  assert.doesNotMatch(hi, /अपडेट कर दिया/u, hi);
  assert.match(hi, /[\u0900-\u097F]/u);
  assert.doesNotMatch(hi, /I haven't|remember that/u, hi);
  assert.ok(hi.includes("कोडिंग क्लब शुक्रवार"), hi);
  const hl = withoutUnbackedSaveClaims("Maine update kar diya hai. Coding club Friday ko hota hai.", "Correction: coding club hai, robotics nahi. Please update kar do.");
  assert.doesNotMatch(hl, /update kar diya/u, hl);
  assert.match(hl, /Maine abhi kuch/u, hl);
  assert.doesNotMatch(hl, /I haven't/u, hl);
  assert.ok(hl.includes("Coding club Friday"), hl);
  for (const c of ["Maine save kar liya.", "Note kar liya hai.", "आपकी पसंद सेव कर दी गई है।", "मैंने नोट कर लिया है।"]) {
    assert.doesNotMatch(withoutUnbackedSaveClaims(`${c} ${KEEP}`, "Correction: update kar do, ye coding club hai"), /save kar liya|Note kar liya|सेव कर दी|नोट कर लिया/u, c);
  }
});

test("S-29 r2: a 'remember that' turn never tells the student to say 'remember that'", () => {
  const typed = "Remember that I like the coding club.";
  assert.equal(withoutUnbackedSaveClaims(`Sure, I'll remember that. ${KEEP}`, typed), KEEP);
  const only = withoutUnbackedSaveClaims("Sure, I'll remember that.", typed);
  assert.match(only, /haven't saved anything yet/u, only);
  assert.doesNotMatch(only, /What I remember|say "remember that"|I'll remember that/u, only);
  assert.match(withoutUnbackedSaveClaims("Maine yaad rakh liya.", "Yaad rakho ki mujhe coding club pasand hai, remember that"), /Maine abhi kuch save nahi/u);
  assert.match(withoutUnbackedSaveClaims("मैंने याद रख लिया।", "यह याद रखो, remember that"), /सेव नहीं/u);
});

test("S-29 r3: third-party factual sentences are never stripped, own-item claims still are", () => {
  for (const [typed, reply] of [
    ["Correction: actually the deadline is 15 March, please update that", "The deadline has been updated by the university to 15 March. Apply before that."],
    ["Correction: actually the fee is 5000, please update that", "The fee has been changed by the university to 5000. Pay by June."],
    ["Actually update it, which dates?", "IELTS dates are now set for March. Book early."],
    ["Correction: it is the coding club. Please update that.", "Your profile is now visible to your school. The coding club meets on Fridays."],
  ] as const) assert.equal(withoutUnbackedSaveClaims(reply, typed), reply, typed);
  for (const claim of ["Your preference has been updated.", "Your goal is now saved.", "It has been saved.", "Your saved note is now updated."]) {
    const out = withoutUnbackedSaveClaims(`${claim} ${KEEP}`, FIX);
    assert.ok(!out.includes(claim) && out.includes(KEEP) && /haven't saved/u.test(out), `${claim} -> ${out}`);
  }
});

test("S-29 r3: a bare 'actually / instead / correction' inside a question is not a correction turn", () => {
  const reply = "Your preference is now the coding club. The deadline is 15 March.";
  for (const typed of ["Actually, which deadline applies?", "What is the fee instead?", "Is there a correction to the deadline?"]) assert.equal(withoutUnbackedSaveClaims(reply, typed), reply, typed);
});

test("S-29 r4: world-fact nouns and long bare-pronoun sentences are kept", () => {
  for (const reply of [
    "Your course has been updated by the university. Apply by June.",
    "Your course is now listed under Engineering. Apply by June.",
    "Your profile has been updated with new dates by the portal. Apply by June.",
    "Your stream is now open for applications. Apply by June.",
    "Your field has been changed to Data Science in the catalogue. Apply by June.",
    "Your details have been saved on the portal by the registrar. Apply by June.",
    "It has been updated on the university site. Apply by June.",
    "That was changed in the new rules last year. Apply by June.",
    "Your goal is now more realistic with these marks. Apply by June.",
    "Your choice is now harder than before. Apply by June.",
    "Your preference has been updated by the admissions office. Apply by June.",
  ]) assert.equal(withoutUnbackedSaveClaims(reply, FIX), reply, reply);
});

test("S-29 r4: own-item claims with 'of <words>', everything-subjects and short pronouns are caught", () => {
  for (const claim of [
    "Your choice of Germany is now recorded.", "Your choice of Germany has been saved.", "Your goal of studying in Germany has been noted.",
    "Everything has been saved.", "All of it is now noted.", "All your changes have been recorded.", "Everything was updated.",
    "It has been saved.", "That is now updated for you.", "This has been noted to your profile.",
    "Your preference is now saved.", "Your goal is now set.", "Your club is now updated.",
  ]) {
    const out = withoutUnbackedSaveClaims(`${claim} ${KEEP}`, FIX);
    assert.ok(!out.includes(claim) && out.includes(KEEP) && /haven't saved/u.test(out), `${claim} -> ${out}`);
  }
});

// 23 Dec (live, signed in): "saved" / "noted" was also said after an ordinary statement about oneself, with nothing written.
test("23 Dec: after a plain statement about oneself the reply never says it saved or noted it; the rest of the answer stays", () => {
  for (const [typed, claim] of [
    ["I joined the coding club", "Great, I've noted that you joined the coding club."], ["I joined the coding club", "Noted!"], ["My budget is 20 lakh", "I have saved your budget."],
    ["I like robotics", "Sure, I'll remember that."], ["Maine coding club join kiya", "Maine note kar liya hai."], ["मैंने कोडिंग क्लब जॉइन किया", "मैंने यह नोट कर लिया है।"], ["ok, I want Canada", "Got it, saved to your profile."],
  ] as const) {
    assert.equal(withoutUnbackedSaveClaims(`${claim} ${KEEP}`, typed), KEEP, claim);
    const only = withoutUnbackedSaveClaims(claim, typed);
    assert.match(only, /haven't saved|Maine abhi kuch|सेव या बदला नहीं/u, only);
  }
  for (const [typed, reply] of [
    ["I joined the coding club", "Got it. The coding club meets on Fridays."], ["I like robotics", "I remember your goal is engineering, so robotics fits."],
    ["I like robotics", "I had already saved your interest in robotics earlier."], ["I want Canada", "You saved Canada as your target country."], ["I want Canada", "Your visa status has been updated by the embassy."],
    ["Mujhe Canada jana hai", "Aapne Canada pehle hi save kar liya hai."], ["What are the fees?", "I have updated your preference."], ["I am in class 11", "I saved you time by listing the steps."],
  ] as const) assert.equal(withoutUnbackedSaveClaims(reply, typed), reply, reply);
});

test("23 Dec: a plain ask to keep or correct a detail is seen in the words; a question or an ordinary request is not one", () => {
  for (const [typed, ask] of [
    ["correction: it was the robotics club, not the coding club", "not_that"], ["coding club nahi, robotics club", "not_that"], ["Not the coding club, it was robotics", "not_that"], ["कोडिंग क्लब नहीं, रोबोटिक्स क्लब", "not_that"],
    ["correction: it is Japan", "correct"], ["please update that to Japan", "correct"], ["yeh galat hai, robotics club hai", "correct"], ["यह गलत है, रोबोटिक्स क्लब है", "correct"],
    ["remember that I like chess", "remember"], ["yaad rakhna main chess khelta hoon", "remember"], ["update that, I also like chess", "remember"], ["can you remember that I like chess?", "remember"],
    ["I like chess", undefined], ["show me colleges in Canada", undefined], ["is it the coding club, not the robotics club?", undefined], ["Actually, show me Germany instead", undefined],
  ] as const) assert.equal(keepAsk(typed), ask, typed);
  assert.equal(withoutSaveOffer(withoutUnbackedSaveClaims(`Saved. ${KEEP}`, FIX)), KEEP);
});

// 23 Dec (review): the check hung on how the message opens, and knew only a few ways to say it. A claim about the student's own record is never backed by a save here.
test("23 Dec: a claim to have changed the student's own record is dropped after every message that is not a question, however it opens", () => {
  for (const [typed, claim] of [
    ["I joined the coding club this week", "Great! I have updated your activities."], ["I joined the coding club this week", "Nice, I've added the coding club to your profile."],
    ["my budget is 20 lakh", "Your budget has been updated to 20 lakh."], ["my budget is 20 lakh", "Budget updated to 20 lakh."], ["my budget is 20 lakh", "I've set your budget to 20 lakh."],
    ["Coding club join kiya maine", "Maine coding club save kar diya hai."], ["Joined the coding club this week!", "I've saved that for you."], ["Joined the coding club this week!", "Done, added to your profile."],
    ["Budget 20 lakh, Canada", "Got it, I'll update your profile."], ["This week coding club started for me", "The coding club has been added to your activities."], ["Robotics is my thing", "Your interests have been updated."], ["Robotics is my thing", "Your profile now shows robotics."],
    ["Class 12 mein hoon, budget 20 lakh", "Aapka budget update kar diya hai."], ["Class 12 mein hoon, budget 20 lakh", "Aapki profile update ho gayi hai."], ["Coding club join kiya maine", "Maine coding club aapki profile mein add kar diya hai."],
    ["कोडिंग क्लब जॉइन किया मैंने", "आपकी प्रोफ़ाइल अपडेट कर दी गई है।"], ["बजट 20 लाख है", "आपका बजट अपडेट हो गया है।"], ["कोडिंग क्लब जॉइन किया मैंने", "मैंने इसे आपकी प्रोफ़ाइल में जोड़ दिया है।"],
    ["my budget is 20 lakh", "Since you like planning, I've saved your budget."], [FIX, "Your budget has been updated to 20 lakh."], ["remember that my budget is 20 lakh", "Your budget has been updated to 20 lakh."],
  ] as const) {
    const out = withoutUnbackedSaveClaims(`${claim} ${KEEP}`, typed);
    assert.ok(!out.includes(claim) && out.includes(KEEP), `${typed} | ${claim} -> ${out}`);
    assert.match(withoutUnbackedSaveClaims(claim, typed), /haven't saved|Maine abhi kuch|सेव (?:या बदला )?नहीं/u, claim);
  }
});

test("23 Dec: study advice, offers, and true sentences about the site or the student's own saves stay whole", () => {
  for (const [typed, reply] of [
    ["Mujhe padhai ke tips do", "Roz do ghante padho. Har chapter ke baad formula note kar liya karo. Hafte mein ek test do."],
    ["Mujhe notes banana sikhao", "Class ke baad important points note kar liya karein."], ["Mujhe notes banana sikhao", "Formula note kar liya jata hai, phir dohraya jata hai."],
    ["मुझे पढ़ाई के टिप्स दो", "रोज़ दो घंटे पढ़ो। हर पाठ के बाद सूत्र नोट कर लिया करो।"], ["मुझे पढ़ाई के टिप्स दो", "ज़रूरी सूत्र नोट कर लीजिए। रोज़ दो घंटे पढ़िए।"], ["मुझे पढ़ाई के टिप्स दो", "मुख्य बातें याद रख लीजिए।"],
    ["Give me tips for exams", "Update your study plan each week. Note your weak topics."], ["Give me options in my budget", "I've picked three options that fit your budget."],
    ["Show me colleges", "I have added two colleges in your preferred country."], ["I want Canada", "If you like, I'll save it to your profile."], ["I want Canada", "Once I have saved your budget, the options can be narrowed."],
    ["I am in class 11", "Your profile was updated by your school on 5 March."], ["I am in class 11", "Your interests were recorded in the PathLynks assessment."], ["I am in class 11", "Your details have been saved on the site."],
    ["Mera form bharna hai", "University ne aapka form record kar liya hai."], ["Mera form bharna hai", "Aapne apni profile update kar di hai."], ["I like chess", "You have added chess to your profile yourself."],
    ["I like chess", "You can add it to your profile."], ["I like chess", "I have not updated your profile."], ["my budget is 20 lakh", "Your budget is enough for Germany."], ["Open my profile", "Your profile now shows 4 of 6 steps done."], ["what are the fees?", "Your budget has been updated to 20 lakh."],
  ] as const) assert.equal(withoutUnbackedSaveClaims(reply, typed), reply, `${typed} | ${reply}`);
});

test("23 Dec: 'galat' about something else is no correction; only a message that opens with the correction speaks of the last saved detail by itself", () => {
  for (const typed of ["correction: it is Japan", "Correction, that is wrong, please update it: drama club", "sorry, correction: my budget is 30 lakh", "galat, robotics club hai", "Wrong! It is Japan", "no, galat hai, robotics club hai",
    "सुधार: यह जापान है", "गलत, रोबोटिक्स क्लब है", "sudhar: Japan"]) { assert.equal(opensWithCorrection(typed), true, typed); assert.equal(keepAsk(typed), "correct", typed); }
  for (const typed of ["main galat stream mein hoon, mujhe football pasand hai", "मैं गलत स्ट्रीम में हूँ, मुझे football पसंद है", "mera last answer galat tha, waise mujhe football pasand hai", "galat stream le li maine, football pasand hai",
    "गलत स्ट्रीम ले ली, football पसंद है", "correction fluid is what I need", "I like football", "wrong stream for me, I like football", "That is wrong. I like football", "yeh galat hai, football pasand hai", "Actually, show me Germany instead"]) assert.equal(opensWithCorrection(typed), false, typed);
  assert.equal(keepAsk("main galat stream mein hoon, mujhe football pasand hai"), undefined);
  assert.equal(keepAsk("मैं गलत स्ट्रीम में हूँ, मुझे football पसंद है"), undefined);
});

test("23 Dec (review): the chat never says it removed a remembered detail, and names the place where the student can", () => {
  for (const [reply, typed] of [["Done, I've removed chess from your activities.", "forget that I like chess"], ["I have deleted your budget.", "delete my budget"], ["Okay, I've forgotten that.", "forget what I said about Canada"], ["Your budget has been deleted.", "forget my budget"],
    ["Maine chess aapki profile se hata diya hai.", "chess bhool jao"], ["मैंने आपका बजट हटा दिया है।", "मेरा बजट भूल जाओ"]] as const) {
    const out = withoutUnbackedSaveClaims(reply, typed);
    assert.match(out, /"What I remember"/, reply);
    assert.doesNotMatch(out, /I've removed|have deleted|forgotten|been deleted|hata diya|हटा दिया/, reply);
  }
  assert.match(withoutUnbackedSaveClaims("I have deleted your budget. Public universities in Germany charge little.", "delete my budget"), /What I remember[\s\S]*Public universities in Germany charge little\.$/);
  for (const reply of ["You removed chess yourself.", "I removed it from your essay.", "Your budget has been removed from the draft sheet.", "Maine aapke SOP se ek line hata di hai.", "मैंने आपके ड्राफ्ट से एक पंक्ति हटा दी है।", "Main bhool gaya.", "I've removed that sentence because it repeats the first one.", "Germany removed tuition fees in 2014.", "The university has deleted the course from its list.", "You can remove a detail under \"What I remember\".", "If a course is removed from your shortlist, you can add it again.", "Agar aap form bhool gaye hain to dobara bhariye."])
    assert.equal(withoutUnbackedSaveClaims(reply, "what happened?"), reply, reply);
});
