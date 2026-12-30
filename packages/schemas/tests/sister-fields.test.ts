import assert from "node:assert/strict";
import { test } from "node:test";
import { sameSisterValue, sisterFieldGroup } from "../src/index.js";

test("sister field names fold to one meaning, other names do not", () => {
  assert.equal(sisterFieldGroup("interest_area"), sisterFieldGroup("subject_interest"));
  assert.equal(sisterFieldGroup("Study plan"), sisterFieldGroup("stream"));
  assert.notEqual(sisterFieldGroup("stream"), sisterFieldGroup("interest"));
  assert.equal(sisterFieldGroup("budget"), undefined);
  assert.equal(sisterFieldGroup("target_country"), undefined);
});

test("a class is its number, other values need the same words", () => {
  const level = sisterFieldGroup("current_education_level")!;
  assert.equal(sameSisterValue(level, "10th grade", "10"), true);
  assert.equal(sameSisterValue(level, "Class 10", "10th"), true);
  assert.equal(sameSisterValue(level, "10th grade", "12th grade"), false);
  assert.equal(sameSisterValue("interest", "Computers", " computers. "), true);
  assert.equal(sameSisterValue("interest", "computers", "computer science"), false);
});

// 30 Dec (w16, S-28): a school stream said under any sister name is ONE detail with ONE key, "stream".
import { isSchoolStream, streamKeyOf } from "../src/index.js";
test("w16: a school stream value is recognised, a plan or a subject is not", () => {
  for (const v of ["science", "Science", "science stream", "commerce", "Arts", "humanities", "PCM", "pcb", "PCMB", "Class 11 science", "science (PCM)", "विज्ञान", "वाणिज्य", "कला", "मानविकी", "vigyan", "vanijya"]) assert.equal(isSchoolStream(v), true, v);
  for (const v of ["abroad masters", "computer science", "arts and crafts", "science fair", "medicine", "", "10"]) assert.equal(isSchoolStream(v), false, v);
});
test("w16: streamKeyOf gives one key for the stream sister names, only with a stream value", () => {
  for (const k of ["study_plan", "study plan", "Stream", "academic_stream", "preferred_stream", "current_stream", "studyPlan"]) assert.equal(streamKeyOf(k, "science"), "stream", k);
  assert.equal(streamKeyOf("study_plan", "abroad masters"), "study_plan");
  assert.equal(streamKeyOf("interest", "science"), "interest");
  assert.equal(streamKeyOf("target_country", "Germany"), "target_country");
});

test("30 Dec (w16): more ways to name a school stream, and subjects that are no stream", () => {
  for (const v of ["साइंस", "कॉमर्स", "आर्ट्स", "11th science", "12th commerce", "Class 11th science", "Commerce 11", "commerce with maths", "science with maths", "non medical", "Non-Medical"]) assert.equal(isSchoolStream(v), true, v);
  for (const v of ["computer science", "data science", "political science", "abroad masters", "science with robotics", "11th", "medical college"]) assert.equal(isSchoolStream(v), false, v);
});
