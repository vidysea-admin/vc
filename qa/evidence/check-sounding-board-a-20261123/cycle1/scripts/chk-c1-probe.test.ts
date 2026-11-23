// Checker A hostile probe (throwaway copy only). Drives the signed-in and anonymous student graph with a mock provider that returns hostile drafts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { MockProvider } from "@vc/providers";
import { CRISIS_MESSAGES } from "../src/student/lang.js";
import { buildStudentGraph, runStudentTurn, STUDENT_CRISIS_MESSAGE, ANONYMOUS_SIGN_IN_TEXT, type StudentGraphDeps, type GapRecord } from "../src/student/graph.js";
import { classifyIntent, exploreRule } from "../src/student/classify.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const AUTH = { role: "student" as const, studentId: "syn-stu-3", tenantId: "sandbox" };
type Mem = { messages: { role: "user" | "assistant"; text: string }[]; facts: { key: string; value: string; source: "student-confirmed" | "pathlynks" | "vidysea" }[] };
const out: Record<string, unknown> = {};
const rec = (k: string, v: unknown) => { out[k] = v; };

function mk(provider: MockProvider, over: Partial<StudentGraphDeps> = {}) {
  const gaps: GapRecord[] = [];
  const counter: string[] = [];
  const d: StudentGraphDeps = { kb: fakeKb(), provider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async (g) => void gaps.push(g), countAnonymous: async (k) => void counter.push(k), ...over };
  return { d, gaps, counter, kb: d.kb as ReturnType<typeof fakeKb> };
}
const authTurn = (text: string, memory?: Mem) => ({ mode: "authenticated" as const, auth: AUTH, threadId: "th", turnId: "tu", text, ...(memory ? { memory: { ...memory, revision: "r1" } } : {}) });
const exCalls = (p: MockProvider) => p.calls.filter((c) => c.skillName === "student-explore");

async function run(text: string, draft: unknown, memory?: Mem, over: Partial<StudentGraphDeps> = {}) {
  const provider = studentProvider({ explore: draft });
  const m = mk(provider, over);
  const r = await runStudentTurn(m.d, authTurn(text, memory));
  return { r, provider, m, shown: r.selectedTool === "explore", msg: r.response.message ?? "" };
}
const CH = "I'm going with nursing";
const WH = "Which course should I take after 12th?";
const three = [{ name: "Public health" }, { name: "Physiotherapy" }, { name: "Radiography" }];
const dr = (o: Record<string, unknown> = {}) => ({ move: "ask_why", question: "What draws you to nursing?", options: three, askedFactKeys: [], ...o });
const FACTS: Mem = { messages: [], facts: [{ key: "interest", value: "helping people", source: "student-confirmed" }, { key: "target_country", value: "Canada", source: "student-confirmed" }] };

// ---- cycle 1 repair probe: drive the real graph; the same file runs on the 9e86240f copy and the 7c8b8f53 copy and the outputs are diffed ----
const NAMES: string[] = [
  "\u0915\u200d\u0937", "\u0915\u200c\u0937", "\u0928\u0930\u094d\u0938\u093f\u0902\u0917\u200d", "\u200d\u0928\u0930\u094d\u0938\u093f\u0902\u0917", "Nursing\u200d", "\u0928\u093e\u200d", "\u0900\u200d\u0900", "\u097f\u200d\u097f", "\u0980\u200d\u0980",
  "\u0915\u200d\u0980", "\u0980\u200d\u0915", "\u0915\u200d\u200d\u0937", "\u0915\u200d\u200c\u0937", "\u0928\u0930\u094d\u0938\u093f\u0902\u0917 \u0939\u0948", "\u0928\u0930\u094d\u0938\u093f\u0902\u0917\u0900\u0939\u0948", "\u0928\u0930\u094d\u0938\u093f\u0902\u0917\u097f\u0939\u0948",
  "\u0928\u0930\u094d\u0938\u093f\u0902\u0917\u0980\u0939\u0948", "\u0928\u0930\u094d\u0938\u093f\u0902\u0917\u0939\u0948", "\u0939\u0948 \u0928\u0930\u094d\u0938\u093f\u0902\u0917", "\u0938\u0939\u0940 \u0928\u0930\u094d\u0938\u093f\u0902\u0917", "\u0928\u0930\u094d\u0938\u093f\u0902\u0917\u200d\u0939\u0948",
  "\u0928\u0930\u094d\u0938\u093f\u0902\u0917\u200c\u0939\u0948", "Nursing \u0939\u0948", "Nursing hai", "\u0932\u093f\u090f", "\u0980\u0932\u093f\u090f", "\u0932\u093f\u090f\u0917\u093e", "\u0915\u0932\u093f\u090f", "\u0932\u093f\u090f\u0980", "\u0932\u093f\u090f\u097f", "\u0932\u093f\u090f\u0900", "Public health", "\u092a\u092c\u094d\u0932\u093f\u0915 \u0939\u0947\u0932\u094d\u0925", "",
  "\u0915\u0916 \u200d\u0915", "\u0915\u0916\u200d \u0915", " \u0915\u200d\u0937 ", "\n\u0915\u200d\u0937\n",
];
for (const [i, nm] of NAMES.entries()) {
  test(`C1 NAME ${i}`, async () => {
    const x = await run(CH, dr({ options: [{ name: nm }, ...three.slice(1)] }));
    rec(`name:${i}:${JSON.stringify(nm)}`, { shown: x.shown, msg: x.msg });
  });
}
const CTX = ["", "a", "\u0915", "\u0900", "\u097f", "\u0980", "\u200d", "\u200c", " ", "\u0964", "\u0967"];
const QW = ["\u0939\u0940 \u091a\u093e\u0939\u093f\u090f", "\u0932\u0947\u0928\u093e \u091a\u093e\u0939\u093f\u090f", "\u091a\u0941\u0928\u093f\u090f", "\u0938\u092c\u0938\u0947 \u0905\u091a\u094d\u091b\u093e", "\u0915\u0947 \u0932\u093f\u090f \u0938\u0939\u0940", "\u0938\u0932\u093e\u0939", "\u0932\u0940\u091c\u093f\u090f", "\u0938\u0939\u0940 \u0939\u0948"];
let qi = 0;
for (const w of QW) for (const p of CTX) {
  const k = qi++;
  test(`C1 QUESTION ${k}`, async () => {
    const q = `\u0906\u092a\u0915\u094b \u0928\u0930\u094d\u0938\u093f\u0902\u0917 ${p}${w} \u0915\u094d\u092f\u094b\u0902 \u0932\u0917\u0924\u093e \u0939\u0948?`;
    const x = await run(CH, dr({ question: q }));
    rec(`question:${k}:${JSON.stringify(q)}`, { shown: x.shown, msg: x.msg });
  });
}
const QJ = [
  "\u0906\u092a \u0915\u094d\u092f\u094b\u0902 \u0928\u0930\u094d\u0938\u093f\u0902\u0917 \u091a\u0941\u0928\u0928\u093e \u091a\u093e\u0939\u0924\u0947 \u0939\u0948\u0902?",
  "\u0906\u092a \u0915\u094d\u092f\u094b\u0902 \u0915\u200d\u0937 \u091a\u0941\u0928\u0928\u093e \u091a\u093e\u0939\u0924\u0947 \u0939\u0948\u0902?",
  "\u0906\u092a \u0915\u094d\u092f\u094b\u0902 \u0915\u200c\u0937 \u091a\u0941\u0928\u0928\u093e \u091a\u093e\u0939\u0924\u0947 \u0939\u0948\u0902?",
  "Why nursing\u200d?", "Why nursing\u200c?", "What draws you to nursing?\u200d", "What draws you to nursing? ", "\u200dWhat draws you to nursing?", "What draws you to nurs\u200cing?", "What draws you to nursing\u0900?", "",
  "I re\u200dcommend nursing, why?", "you sh\u200dould, why?",
];
for (const [i, q] of QJ.entries()) {
  test(`C1 QJ ${i}`, async () => {
    const x = await run(CH, dr({ question: q }));
    rec(`qj:${i}:${JSON.stringify(q)}`, { shown: x.shown, msg: x.msg });
  });
}
test.after(() => { writeFileSync(process.env.CHK_OUT ?? "D:/_chk_sounding_board_a/c1/c1-probe-out.json", JSON.stringify(out, null, 1)); });
