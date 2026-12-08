// Fix item 4 (8 Dec, run-8dec-live-a35cc9a3 grades): two Vidysea guest asks got no page link.
// VY-G-040 "Where is the GPA calculator on this site?" got generic site help (the "where is" frame only knew the older tool nouns).
// VY-G-053 "करियर काउंसलर से बात कैसे करूँ?" got the quiz and the library, not the way to reach a counsellor (Vidysea's Packages page).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOpenCommand, toolLocation, renderToolLocation } from "../src/tools/catalog.js";

const V = "vidysea-dev";
const P = "pathlynks-preprod";

test("VY-G-040: a 'where is' ask names a page from the open-page list", () => {
  for (const q of ["Where is the GPA calculator on this site?", "where is the gpa calculator", "Where can I find the GPA calculator?", "where are the offer comparison tools", "Where is the SOP checker on Vidysea?", "where is my journey map?"]) {
    const t = toolLocation(q, V);
    assert.ok(t, q);
  }
  assert.equal(toolLocation("Where is the GPA calculator on this site?", V)?.id, "page_gpa");
  assert.equal(toolLocation("where is my journey map?", V)?.id, "journey_map");
  const shown = renderToolLocation(toolLocation("Where is the GPA calculator on this site?", V)!, "en");
  assert.match(shown.message, /GPA Calculator/);
  assert.match(shown.message, /\/student\/tools\/gpa_calculator/);
});

test("VY-G-040: a 'where is' ask names the page but never opens it", () => {
  for (const q of ["Where is the GPA calculator on this site?", "Where can I find the GPA calculator?"]) assert.equal(isOpenCommand(q), false, q);
});

test("fix item 4: a 'where is' ask with more in it keeps its own answer", () => {
  for (const q of ["Where is the GPA calculator result for a 7.5 CGPA?", "where is the dashboard data for Rahul", "Where is the best GPA calculator for Germany and how do I convert 8.2?"]) {
    assert.equal(toolLocation(q, V), undefined, q);
  }
});

test("VY-G-053: how to talk to a counsellor names Vidysea's Packages page (Hindi, Hinglish, English)", () => {
  for (const q of ["करियर काउंसलर से बात कैसे करूँ?", "काउंसलर से बात कैसे करें?", "counsellor se baat kaise karu?", "career counselor se kaise baat karun", "How do I talk to a counsellor?", "How can I speak to a career counselor?", "how do i book a counselling session", "I want to talk to a counsellor"]) {
    assert.equal(toolLocation(q, V)?.id, "page_packages", q);
  }
  const shown = renderToolLocation(toolLocation("करियर काउंसलर से बात कैसे करूँ?", V)!, "hi");
  assert.match(shown.message, /\/packages/);
  assert.doesNotMatch(shown.message, /Career Library|Discover/);
});

test("VY-G-053: counsellor asks with a question in them, or about someone's own counsellor, keep their own answer", () => {
  for (const q of ["What does a career counsellor do?", "how do I talk to my counsellor about my marks", "should I become a counsellor?", "counsellor se baat kaise karu ki engineering lun ya BCA?", "How do I talk to my parents about studying abroad?"]) {
    assert.equal(toolLocation(q, V)?.id === "page_packages" ? q : undefined, undefined, q);
  }
});

test("VY-G-053: PathLynks has no Packages page, so the ask keeps its own answer there", () => {
  assert.equal(toolLocation("How do I talk to a counsellor?", P), undefined);
});

test("review (8 Dec): feminine forms of the counsellor ask, and distress joined to it never gets the page", () => {
  for (const q of ["mujhe counselor se baat karni hai", "मुझे काउंसलर से बात करनी है"]) assert.equal(toolLocation(q, V)?.id, "page_packages", q);
  for (const q of ["I want to talk to a counsellor, I feel hopeless", "काउंसलर से बात कैसे करूँ? मैं बहुत तनाव में हूँ", "counsellor se baat karna hai kyunki mujhe marna hai", "I want to talk to a mental health counsellor"]) {
    assert.equal(toolLocation(q, V), undefined, q);
  }
});

test("review (8 Dec): 'where is' keeps the earlier rules: a bare 'shortlist page' is no page, and each site gets its own dashboard", () => {
  assert.equal(toolLocation("Where is the shortlist page?", V), undefined);
  assert.equal(toolLocation("Where is the dashboard?", V)?.id, "page_vidysea_dashboard");
  assert.equal(toolLocation("Where is the dashboard?", P)?.id, "page_dashboard");
});
