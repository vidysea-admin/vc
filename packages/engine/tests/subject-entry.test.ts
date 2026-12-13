import { test } from "node:test";
import assert from "node:assert/strict";
import { runStudentTurn } from "../src/student/graph.js";
import { isOpenCommand, pageToOpen } from "../src/tools/catalog.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const tenantId = "pathlynks-preprod";
const startRequests = [
  "Mujhe subject selection karna hai.",
  "Mere ko subject selection karna hai",
  "मेरे को सब्जेक्ट सिलेक्शन करना है",
  "मुझे subject selection करना है।",
  "I want to start subject selection",
];

test("T-055.8 a first-person request to start Subject Selection names only the PathLynks tool", () => {
  for (const text of startRequests) {
    assert.equal(isOpenCommand(text), true, text);
    assert.equal(pageToOpen(text, tenantId)?.id, "subject_selection", text);
    for (const tenant of ["vidysea-dev", "pathlynks", undefined]) assert.equal(pageToOpen(text, tenant), undefined, text);
  }
});

test("T-055.8 a declined, third-party, informational or compound ask is not a start command", () => {
  for (const text of [
    "Mujhe subject selection nahi karna hai", "मेरे को सब्जेक्ट सिलेक्शन नहीं करना है",
    "Mere dost ko subject selection karna hai", "I don't want to start subject selection",
    "I want to start subject selection for Asha", "What is subject selection?",
    "Mujhe subject selection karna hai aur mera board change karo",
    "He said mujhe subject selection karna hai", "How do I get to subject selection?",
  ]) {
    assert.equal(isOpenCommand(text), false, text);
  }
});

test("T-055.8 the signed-in turn opens Subject Selection even with a confirmed Biology preference", async () => {
  const auth = { role: "student" as const, tenantId, studentId: "syn-subject" };
  for (const text of ["Open Subject Selection.", ...startRequests]) {
    const provider = studentProvider();
    const out = await runStudentTurn({
      kb: fakeKb(), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG,
    }, {
      mode: "authenticated", auth, text, threadId: "th", turnId: "tu",
      memory: {revision:"r1",messages:[],facts:[{key:"intended_major",value:"Biology",source:"student-confirmed"}]},
    });
    assert.equal(out.selectedTool, "navigate_steps", text);
    assert.deepEqual(out.response.hostAction, {type:"open",url:"https://preprodpathlynks.vidysea.com/subject-selection",label:"Subject Selection"}, text);
    assert.ok(out.response.sources.some(s => s.id === "catalog-subject_selection"), text);
    assert.doesNotMatch(out.response.message ?? "", /biology|chemistry|physics/i, text);
    assert.deepEqual(provider.calls.filter(c => /kb-|student-explore/.test(c.skillName)), [], text);
  }
});
