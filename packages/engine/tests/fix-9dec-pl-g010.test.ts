// PL-G-010 (9 Dec, strict grade on eea387a9): "Which of those pays the most in India?" named medicine but showed no range, only the
// "Amounts change every year" line: the guard had removed the money sentence. A hedged rupee range written "between ₹6 lakh and ₹20 lakh",
// "₹6L–₹20L" or "₹1 lakh per month to ₹3 lakh per month" was not read as a range. Single and open-ended amounts are still removed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidanceHint } from "../src/student/graph.js";
import { isGenericRupeeRange, withoutUnsourcedAmounts } from "../src/tools/catalog.js";

const HINT = guidanceHint("Which of those pays the most in India?");
const LEAD = "Medicine generally pays the most among these options because doctors are in high demand in India.";

test("PL-G-010: 'between X and Y', '₹6L–₹20L' and a per-month range are kept as hedged rupee ranges", () => {
  for (const s of [
    "Doctors typically earn between ₹6 lakh and ₹20 lakh a year.",
    "Doctors typically earn between ₹6 and ₹20 lakh a year, depending on the city.",
    "Doctors earn ₹6L–₹20L a year.",
    "Doctors earn ₹1 lakh per month to ₹3 lakh per month.",
    "Doctors earn ₹50,000 a month to ₹1.5 lakh a month.",
    "Doctor aam taur par ₹6 aur ₹20 lakh ke beech kamate hain.",
    "डॉक्टर आम तौर पर सालाना ₹6 लाख और ₹20 लाख के बीच कमाते हैं।",
  ]) {
    assert.equal(isGenericRupeeRange(s), true, s);
    const out = withoutUnsourcedAmounts(`${LEAD} ${s}`, [], "en", HINT) ?? "";
    assert.ok(out.includes(s), `${s}\n-> ${out}`);
  }
});

test("PL-G-010: two separate amounts, a narrow 'range' and open-ended amounts are still removed", () => {
  for (const s of [
    "Doctors earn ₹6 lakh and nurses ₹20 lakh a year.",
    "Doctors earn ₹6 lakh and ₹20 lakh in two cities.",
    "Doctors typically earn between ₹6 lakh and ₹6.5 lakh a year.",
    "Doctors earn ₹20 lakh or more a year.",
    "Starting pay is ₹6–8 lakh, rising to ₹20 lakh or more.",
    "Between 2020 and 2026 doctors earned ₹20 lakh a year.",
  ]) {
    assert.equal(isGenericRupeeRange(s), false, s);
    const out = withoutUnsourcedAmounts(`${LEAD} ${s}`, [], "en", HINT) ?? "";
    assert.ok(!out.includes(s), `${s}\n-> ${out}`);
  }
});

test("PL-G-010: a kept 'between' pay range gets the estimate label and the where-to-check line", () => {
  const out = withoutUnsourcedAmounts(`${LEAD} Doctors typically earn between ₹6 lakh and ₹20 lakh a year.`, [], "en", HINT) ?? "";
  assert.match(out, /typical estimates, not figures from a cited source/u, out);
  assert.match(out, /career-library/u, out);
});

test("PL-G-010 review: 'ke bich' is kept; a bare 30L outside the range, a per-month 'and' pair and a bare 6L to 20L are removed", () => {
  const kept = "Doctor ₹6 lakh aur ₹20 lakh ke bich kamate hain.";
  assert.equal(isGenericRupeeRange(kept), true, kept);
  for (const s of [
    "Doctors earn ₹6L–₹20L, up to 30L a year.",
    "Doctors earn ₹6 lakh to ₹20 lakh, sometimes 40L.",
    "Doctors earn ₹6 lakh per month and ₹20 lakh per month.",
    "Doctors earn 6L to 20L a year.",
  ]) {
    assert.equal(isGenericRupeeRange(s), false, s);
  }
  const out = withoutUnsourcedAmounts(`${LEAD} Doctors earn ₹6L–₹20L, up to 30L a year.`, [], "en", HINT) ?? "";
  assert.ok(!out.includes("30L"), out);
});

test("PL-G-010 review: a count or year before 'between ... and' does not borrow the rupee unit", () => {
  for (const s of ["Between 3 and ₹20 lakh of students apply.", "Between 2020 and ₹20 lakh doctors earn.", "Between 2 and 6 lakh students take NEET."]) {
    assert.equal(isGenericRupeeRange(s), false, s);
  }
});

// Live re-check (9 Dec, 195a7458, rev 00132-wqs): the range was still dropped. A capitalised career or field word at the start of the
// sentence ("Biotechnologists", "Pharmacists", "Clinical Research") was read as a name, so the sentence was not a generic range.
test("PL-G-010 re-check: a capitalised career or field word is not a name, so its range is kept", () => {
  for (const s of [
    "Biotechnologists typically earn ₹3 lakh to ₹8 lakh per year.",
    "Pharmacists earn around ₹3 lakh to ₹5 lakh per year.",
    "In Clinical Research, freshers earn ₹3 lakh to ₹5 lakh per year.",
    "Microbiologists and Geneticists earn ₹3 lakh to ₹7 lakh a year.",
    "Physicians earn ₹8 lakh to ₹25 lakh a year.",
    "Researchers and Scientists in Bioinformatics earn ₹4 lakh to ₹9 lakh a year.",
  ]) {
    assert.equal(isGenericRupeeRange(s), true, s);
    const out = withoutUnsourcedAmounts(`${LEAD} ${s}`, [], "en", HINT) ?? "";
    assert.ok(out.includes(s), `${s}\n-> ${out}`);
  }
});

test("PL-G-010 re-check: a real name beside a career word still turns the range off", () => {
  for (const s of [
    "Biotechnologists at Biocon earn ₹3 lakh to ₹8 lakh per year.",
    "Pharmacists at Apollo earn ₹3 lakh to ₹5 lakh per year.",
    "Scientists at Serum Institute earn ₹4 lakh to ₹9 lakh a year.",
    "Mr Sharma, a Pharmacist, earns ₹3 lakh to ₹5 lakh a year.",
    // Review (9 Dec): a name that only looks like a job word by its ending is still a name.
    "Baptist Health pays ₹3 lakh to ₹8 lakh per year.",
    "Methodist pays ₹3 lakh to ₹8 lakh per year.",
    "Zomatics pays ₹3 lakh to ₹8 lakh per year.",
    "Healthcare Lab pays ₹3 lakh to ₹8 lakh per year.",
  ]) assert.equal(isGenericRupeeRange(s), false, s);
});

// Live re-check 2 (9 Dec, 06aaeaf1, rev 00134): the range still went. Elsewhere in the answer a sector word before an institution noun
// ("research institutes", "forensic labs", "specialty hospitals") was read as a named place, which turns the range off for the whole answer.
test("PL-G-010 re-check 2: a sector word before 'institutes', 'labs' or 'hospitals' is no name", () => {
  for (const extra of ["Biotechnologists work in research institutes.", "Forensic scientists work in forensic labs.", "Specialists in specialty hospitals earn more.",
    "Jobs are in clinical labs and diagnostic centres.", "Doctors work in super-specialty hospitals.", "Research labs hire microbiologists.",
    "Scientists in government research institutes earn steadily."]) {
    const s = "Doctors earn ₹6 lakh to ₹20 lakh per year.";
    const out = withoutUnsourcedAmounts(`${LEAD} ${s} ${extra}`, [], "en", HINT) ?? "";
    assert.ok(out.includes(s), `${extra}\n-> ${out}`);
  }
});

test("PL-G-010 re-check 2: a name before the sector word still turns the range off", () => {
  for (const extra of ["Many work at tata memorial research institute.", "Some join apollo clinical labs.", "Others join fortis specialty hospitals.",
    // review (9 Dec): a name before a chain of two sector words ("clinical research") is still a name.
    "Many work at tata memorial clinical research institute.", "Some join apollo clinical research labs.", "Others join fortis clinical diagnostic labs."]) {
    const s = "Doctors earn ₹6 lakh to ₹20 lakh per year.";
    const out = withoutUnsourcedAmounts(`${LEAD} ${s} ${extra}`, [], "en", HINT) ?? "";
    assert.ok(!out.includes(s), `${extra}\n-> ${out}`);
  }
});

// Vidysea re-check (9 Dec, rev 00134, B1-1): "How do I become a pilot?" then "kitna kharcha aayega?" got a bare decline; the range named the
// licence ("Commercial Pilot License", "CPL"), which was read as a name.
test("B1-1 re-check: a pilot licence name is no name, so the training-cost range stays", () => {
  const hint = guidanceHint("kitna kharcha aayega?");
  for (const s of ["Commercial Pilot License training in India costs ₹35 lakh to ₹50 lakh.", "CPL training in India costs ₹35 lakh to ₹50 lakh, depending on the flying school."]) {
    assert.equal(isGenericRupeeRange(s), true, s);
    const out = withoutUnsourcedAmounts(`To become a pilot you train at a flying school. ${s}`, [], "hi-Latn", hint, { fragmentOk: true }) ?? "";
    assert.ok(out.includes(s), `${s}\n-> ${out}`);
  }
  assert.equal(isGenericRupeeRange("CPL training at Redbird Flight Academy costs ₹35 lakh to ₹50 lakh."), false);
});

// PL-G-010 live re-check 3 (9 Dec, rev 00135): the range sentence opened with a capitalised career adjective ("Specialist doctors ...",
// "Early-career doctors ..."), which counted as a name, so the reply kept only the check line.
test("PL-G-010 re-check 3: a capitalised career adjective (also hyphenated) opening the sentence is no name", () => {
  for (const s of ["Specialist doctors can earn ₹20 lakh to ₹50 lakh or more per year in private hospitals.",
    "Early-career doctors usually earn between ₹8–15 LPA, rising to ₹25–50 LPA for specialists.",
    "Qualified physiotherapists usually earn ₹3 lakh to ₹6 lakh a year.", "Mid-career specialists can earn ₹25 lakh to ₹40 lakh a year."]) {
    assert.equal(isGenericRupeeRange(s), true, s);
    const out = withoutUnsourcedAmounts(`${LEAD} ${s}`, [], "en", HINT) ?? "";
    assert.ok(out.includes(s), `${s}\n-> ${out}`);
  }
  // A name at the start, or a hyphenated name with one plain part, is still a name.
  for (const s of ["Apollo doctors can earn ₹20 lakh to ₹50 lakh a year.", "Narayana-specialist doctors earn ₹20 lakh to ₹50 lakh a year.", "Specialist doctors at Medanta earn ₹20 lakh to ₹50 lakh a year."]) {
    assert.equal(isGenericRupeeRange(s), false, s);
  }
});
