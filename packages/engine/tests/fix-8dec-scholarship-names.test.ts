// score-pl-guest-8 (8 Dec, PL-G-072): "Are there scholarships for Indian students in Canada?" was answered with "individual universities,
// external foundations" and no scholarship by name. A scholarship ask whose grounded answer names none is asked again once with a fixed rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceCorrection, namesAScholarship } from "../src/student/graph.js";

test("PL-G-072: a scholarship name is found; generic wording is not", () => {
  for (const s of [
    "The Vanier Canada Graduate Scholarships support doctoral students.",
    "Look at the Lester B. Pearson International Scholarship at the University of Toronto.",
    "The Shastri Indo-Canadian Institute offers the Shastri Research Student Fellowship.",
    "Ontario Graduate Scholarship (OGS) is open to international students.",
    "UBC International Leader of Tomorrow Award covers tuition.",
    "DAAD Scholarships are offered for master's study.",
  ]) assert.equal(namesAScholarship(s), true, s);
  for (const s of [
    "Yes, there are scholarships from individual universities and external foundations.",
    "Many Universities offer Merit Scholarships and need-based Awards.",
    "Check the Government Scholarships page and University Scholarships listed on each website.",
    "International Scholarships are competitive.",
    "Haan, scholarships milti hain, universities aur foundations se.",
    // Review cycle 2.
    "You can study in Canada. Scholarships are available for Indian students.",
    "Canada Scholarships are available.",
    "The Government of Canada Scholarships page lists them.",
    "Apply for Financial Aid. Awards vary.",
    "There are Entrance Scholarships, Merit Awards and Need-based Grants.",
    "I Scholarship",
  ]) assert.equal(namesAScholarship(s), false, s);
  for (const s of ["Aga Khan Foundation scholarship", "Vanier स्कॉलरशिप और बैंटिंग फेलोशिप", "Chevening Scholarships", "Fulbright-Nehru Fellowships"]) {
    assert.equal(namesAScholarship(s), true, s);
  }
});

test("PL-G-072: a scholarship ask answered with no named scholarship is asked again with the fixed rule", () => {
  const c = guidanceCorrection("Are there scholarships for Indian students in Canada?",
    "Yes, there are scholarships from individual universities and external foundations. You need proof of funds for the study permit.");
  assert.ok(c && /official name/i.test(c), String(c));
  assert.equal(guidanceCorrection("Are there scholarships for Indian students in Canada?",
    "Yes. The Lester B. Pearson International Scholarship at the University of Toronto covers full tuition."), undefined);
  assert.ok(guidanceCorrection("Canada mein scholarship milti hai kya?", "Haan, universities aur foundations scholarships deti hain.")?.includes("official name"));
  assert.ok(guidanceCorrection("क्या कनाडा में स्कॉलरशिप मिलती है?", "हाँ, यूनिवर्सिटी और संस्थाएँ स्कॉलरशिप देती हैं।")?.includes("official name"));
  // Not a scholarship ask: no rule.
  assert.equal(guidanceCorrection("What is the cost of living in Canada?", "Rent and food vary by city."), undefined);
});
