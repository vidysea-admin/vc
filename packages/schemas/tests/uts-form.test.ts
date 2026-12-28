// 28 Dec 2026 (unit "form"): the saved draft read against the UTS form. Made-up data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapUtsForm, utsSectionText, UtsViewSchema, UTS_SECTIONS, UTS_FORM, type UtsDraftInput } from "../src/index.js";

const L = (key: string, value: string, from = "chat") => ({ key, value, from }) as UtsDraftInput["lines"][number];
const base = (extra: UtsDraftInput["lines"] = [], documents: UtsDraftInput["documents"] = []): UtsDraftInput => ({
  lines: [L("course", "Master of Information Technology (C04295)"), L("university", "UTS"), L("intake", "Spring 2027", "saved"), ...extra], documents,
});
const field = (v: ReturnType<typeof mapUtsForm>, id: string) => {
  assert.ok(v.mapped);
  return v.sections.flatMap((s) => s.fields).find((x) => x.id === id)!;
};

test("a matching draft is mapped, valid, and the four parts are disjoint and add up to the total", () => {
  const v = mapUtsForm(base([L("qualification", "BSc Physics"), L("score", "7.2 CGPA"), L("english_test", "IELTS 7")]));
  assert.ok(UtsViewSchema.safeParse(v).success);
  assert.ok(v.mapped);
  assert.equal(field(v, "course").status, "filled");
  assert.equal(field(v, "course").value, "Master of Information Technology (C04295)");
  assert.equal(field(v, "intake").value, UTS_FORM.intake);
  assert.equal(field(v, "intake").from, "profile");
  assert.equal(field(v, "qualification").status, "check");
  const all = v.sections.flatMap((s) => s.fields).filter((x) => x.status !== "office");
  const n = (st: string) => all.filter((x) => x.status === st).length;
  assert.deepEqual(v.counts, { total: all.length, filled: n("filled"), check: n("check"), missing: n("missing"), yours: n("yours") });
  assert.equal(v.counts.filled + v.counts.check + v.counts.missing + v.counts.yours, v.counts.total, "disjoint parts add up");
  assert.ok(v.counts.filled >= 1);
});

test("never filled: citizenship, visa, parts of the test, work hours, declarations, signature, payment, agent, office", () => {
  const v = mapUtsForm(base([L("country", "Australia"), L("english_test", "IELTS 7 overall"), L("work_experience", "Developer at a firm, full-time"), L("budget", "full-time")]));
  for (const id of ["citizenship", "visa", "uts_status", "english_parts", "work_hours", "refusals", "declaration", "signature", "payment", "agent", "name", "birth", "contact", "institution"]) {
    assert.equal(field(v, id).status, "yours", id);
    assert.ok(field(v, id).value === undefined, id);
  }
  assert.equal(field(v, "office").status, "office");
  assert.ok(field(v, "office").value === undefined);
  assert.equal(field(v, "english_test").status, "check");
});

const says = (v: ReturnType<typeof mapUtsForm>) => (v.mapped ? "mapped" : v.reason);
const draftOf = (lines: UtsDraftInput["lines"]): UtsDraftInput => ({ lines, documents: [] });
const MIT = L("course", "Master of Information Technology"), UTS = L("university", "UTS");

test("a draft for another course, university, code, country or intake is not reused, and the refusal quotes the draft and says what to change", () => {
  const r = (lines: UtsDraftInput["lines"]) => mapUtsForm(draftOf(lines));
  assert.equal(says(r([MIT, UTS, L("intake", "Autumn 2027")])), "wrong_intake");
  assert.equal(says(r([MIT, UTS, L("intake", "Spring 2028")])), "wrong_intake");
  assert.equal(says(r([MIT, UTS, L("intake", "February 2027")])), "wrong_intake");
  const noMonth = r([MIT, UTS, L("intake", "2027")]);
  assert.equal(says(noMonth), "intake_no_month");
  assert.match(!noMonth.mapped ? noMonth.message.en : "", /intake "2027"\. Add the month/);
  assert.equal(says(r([MIT, UTS, L("intake", "July")])), "intake_no_year");
  const code = r([L("course", "Master of Information Technology (C04290)"), UTS]);
  assert.equal(says(code), "wrong_course_code");
  assert.match(!code.mapped ? code.message.en : "", /course "Master of Information Technology \(C04290\)".*C04295/);
  assert.equal(says(r([L("course", "C04290"), UTS])), "wrong_course_code");
  for (const course of ["Master of Information Technology Management", "Master of Information Technology (Cyber Security)", "MSc Computer Science"]) assert.equal(says(r([L("course", course), UTS])), "other_course", course);
  const other = r([MIT, L("university", "University of Somewhere")]);
  assert.equal(says(other), "other_course");
  assert.match(!other.mapped ? other.message.en : "", /university "University of Somewhere".*change the course line.*university line to "UTS"/);
  assert.equal(says(r([L("intake", "Spring 2027")])), "no_target");
  for (const university of ["UTS College", "UTS Sydney, Monash", "Australian Catholic University (not UTS)", "Monash"]) assert.equal(says(r([MIT, L("university", university)])), "other_course", university);
  for (const university of ["UTS", "uts", "University of Technology Sydney", "The University of Technology, Sydney", "UTS Sydney"]) assert.equal(says(r([MIT, L("university", university)])), "mapped", university);
  assert.equal(says(r([MIT, UTS, L("intake", "July 2027")])), "mapped");
});

test("UTS must be named by the student: no university line is refused with the line to add; only UTS in the course text or the code stands in", () => {
  const r = (lines: UtsDraftInput["lines"]) => mapUtsForm(draftOf(lines));
  const noUni = r([MIT, L("country", "Canada")]);
  assert.equal(says(noUni), "no_university");
  assert.match(!noUni.mapped ? noUni.message.en : "", /course "Master of Information Technology".*no university.*add the university line "UTS"/);
  assert.equal(says(r([MIT])), "no_university");
  assert.equal(says(r([L("course", "Master of IT at UTS")])), "mapped");
  assert.equal(says(r([L("course", "C04295")])), "mapped");
  assert.equal(field(r([L("course", "C04295")]), "course").status, "check");
  assert.equal(says(r([MIT, UTS, L("country", "Canada")])), "other_country");
  assert.equal(says(r([MIT, UTS, L("country", "Australia")])), "mapped");
});

test("plain spellings of the course are accepted with the student's own words shown and 'check this'; the exact name is filled", () => {
  for (const course of ["Master of IT", "Masters in Information Technology", "Master's of Information Technology", "MIT", "master in it (C04295)"]) {
    const v = mapUtsForm(draftOf([L("course", course), UTS]));
    assert.equal(says(v), "mapped", course);
    assert.equal(field(v, "course").status, "check", course);
    assert.equal(field(v, "course").value, "Master of Information Technology (C04295)");
    assert.equal(field(v, "course").own, course);
  }
  const exact = mapUtsForm(draftOf([MIT, UTS]));
  assert.equal(field(exact, "course").status, "filled");
  // The official text is the form's own: the student's line is shown as theirs beside it, never the official text under the student's label.
  assert.equal(field(exact, "course").own, MIT.value);
});

test("intake: July or Spring with 2027 in English, Hinglish or Hindi; Spring alone is 'check this'; the student's words are kept beside the official name", () => {
  const take = (value: string) => mapUtsForm(draftOf([MIT, UTS, L("intake", value)]));
  for (const [value, status] of [["July 2027", "filled"], ["Spring (July) 2027", "filled"], ["Spring 2027", "check"], ["जुलाई 2027", "filled"], ["julai 2027", "filled"], ["spring 2027 (july)", "filled"]] as const) {
    const v = take(value);
    assert.equal(says(v), "mapped", value);
    assert.equal(field(v, "intake").status, status, value);
    assert.equal(field(v, "intake").value, UTS_FORM.intake);
  }
  assert.equal(field(take("Spring 2027"), "intake").own, "Spring 2027");
  assert.equal(field(take("Spring (July) 2027"), "intake").own, "Spring (July) 2027");
  assert.equal(field(take("July 2027"), "intake").own, "July 2027");
  for (const value of ["अगस्त 2027", "फरवरी 2027", "Autumn 2027", "Spring 2028"]) assert.equal(says(take(value)), "wrong_intake", value);
});

test("a school result is not a university result: Class 12 stays Missing with a note; a degree is checked", () => {
  for (const q of ["Class 12 CBSE", "12th", "HSC"]) {
    const v = mapUtsForm(base([L("qualification", q), L("score", "85%")]));
    assert.equal(field(v, "qualification").status, "missing", q);
    assert.equal(field(v, "results").status, "missing", q);
    assert.ok(field(v, "results").value === undefined && field(v, "qualification").value === undefined);
    assert.match(field(v, "results").note!.en, /school result does not go here/);
  }
  const ok = mapUtsForm(base([L("qualification", "B.Tech Computer Science"), L("score", "8.1 CGPA")]));
  assert.equal(field(ok, "qualification").status, "check");
  assert.equal(field(ok, "results").value, "8.1 CGPA");
  assert.equal(field(mapUtsForm(base([L("score", "85%")])), "results").status, "missing");
});

test("75% of subjects passed is not a 75% average: the result is shown as given, with that note, and nothing says it qualifies", () => {
  const v = mapUtsForm(base([L("qualification", "BSc Physics"), L("score", "75% average")]));
  const r = field(v, "results");
  assert.equal(r.value, "75% average");
  assert.equal(r.status, "check");
  assert.match(r.note!.en, /how many of your subjects you passed, not at your average/);
  assert.ok(!/eligible|qualif|meets/i.test(JSON.stringify(v).replace(/qualification/g, "").replace(/Last qualification/g, "")));
});

test("documents are shown per section; unmarked stays not_marked", () => {
  const v = mapUtsForm(base([], [{ name: "transcript", status: "ready" }, { name: "passport", status: "missing" }]));
  assert.ok(v.mapped);
  const docs = (id: string) => v.sections.find((s) => s.id === id)!.documents;
  assert.deepEqual(docs("study"), [{ name: "transcript", status: "ready" }, { name: "degree_certificate", status: "not_marked" }]);
  assert.deepEqual(docs("personal"), [{ name: "passport", status: "missing" }]);
});

test("copy section holds only filled values; every label and note is in three languages", () => {
  const v = mapUtsForm(base([L("qualification", "BSc Physics")]));
  assert.ok(v.mapped);
  const study = v.sections.find((s) => s.id === "study")!;
  assert.equal(utsSectionText(study, "en"), "Last qualification: BSc Physics");
  for (const s of UTS_SECTIONS) for (const x of [s.label, ...s.fields.map((d) => d.label)]) for (const k of ["en", "hi", "hi-Latn"] as const) assert.ok(x[k].length > 0);
  for (const f of v.sections.flatMap((s) => s.fields)) if (f.note) for (const k of ["en", "hi", "hi-Latn"] as const) assert.ok(f.note[k].length > 0);
});
