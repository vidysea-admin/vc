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
