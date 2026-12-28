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

test("a matching draft is mapped, valid, and the counts add up", () => {
  const v = mapUtsForm(base([L("qualification", "BSc Physics"), L("score", "7.2 CGPA"), L("english_test", "IELTS 7")]));
  assert.ok(UtsViewSchema.safeParse(v).success);
  assert.ok(v.mapped);
  assert.equal(field(v, "course").status, "filled");
  assert.equal(field(v, "course").value, "Master of Information Technology (C04295)");
  assert.equal(field(v, "intake").value, UTS_FORM.intake);
  assert.equal(field(v, "intake").from, "profile");
  assert.equal(field(v, "qualification").status, "check");
  const all = v.sections.flatMap((s) => s.fields).filter((x) => x.status !== "office");
  assert.equal(v.counts.total, all.length);
  assert.equal(v.counts.filled, all.filter((x) => x.value !== undefined).length);
  assert.equal(v.counts.needYou, all.filter((x) => ["check", "yours", "missing"].includes(x.status)).length);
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

test("a draft for another course, university, code or intake is not reused", () => {
  const r = (lines: UtsDraftInput["lines"]) => { const v = mapUtsForm({ lines, documents: [] }); return v.mapped ? "mapped" : v.reason; };
  assert.equal(r([L("course", "Master of Information Technology"), L("university", "UTS"), L("intake", "Autumn 2027")]), "wrong_intake");
  assert.equal(r([L("course", "Master of Information Technology"), L("university", "UTS"), L("intake", "Spring 2028")]), "wrong_intake");
  assert.equal(r([L("course", "Master of Information Technology"), L("university", "UTS"), L("intake", "February 2027")]), "wrong_intake");
  assert.equal(r([L("course", "Master of Information Technology (C04290)"), L("university", "UTS")]), "wrong_course_code");
  assert.equal(r([L("course", "Master of Information Technology Management"), L("university", "UTS")]), "other_course");
  assert.equal(r([L("course", "MSc Computer Science"), L("university", "UTS")]), "other_course");
  assert.equal(r([L("course", "Master of Information Technology"), L("university", "University of Somewhere")]), "other_course");
  assert.equal(r([L("intake", "Spring 2027")]), "no_target");
  assert.equal(r([L("course", "Master of Information Technology"), L("intake", "July 2027")]), "mapped");
});

test("75% of subjects passed is not a 75% average: the result is shown as given, with that note, and nothing says it qualifies", () => {
  const v = mapUtsForm(base([L("score", "75% average")]));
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
