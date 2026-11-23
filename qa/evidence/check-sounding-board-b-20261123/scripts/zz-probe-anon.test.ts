// Checker B probe (throwaway copies only): which anonymous explore-shaped texts get past the sign-in classifier, and does any reach the explore model call?
import { test } from "node:test";
import { writeFileSync } from "node:fs";
import type { MockProvider } from "@vc/providers";
import { runStudentTurn, type StudentGraphDeps } from "../src/student/graph.js";
import { classifyIntent, classifyQuestion, exploreRule } from "../src/student/classify.js";
import { NOW, NO_PRIOR_FLAG, SKILLS_DIR, SPEAKERS, fakeKb, studentProvider } from "./student-fixtures.js";

const draft = { move: "ask_why", question: "What draws you to nursing?", options: [{ name: "Public health" }, { name: "Physiotherapy" }, { name: "Medical laboratory science" }], askedFactKeys: [] };
const mkdeps = (provider: unknown): StudentGraphDeps => ({ kb: fakeKb(), provider: provider as MockProvider, skillsDir: SKILLS_DIR, speakers: SPEAKERS, now: () => NOW, hasPriorFlag: NO_PRIOR_FLAG, recordGap: async () => {}, countAnonymous: async () => {} }) as unknown as StudentGraphDeps;

test("zz anon probe", async () => {
  const texts = [
    "I'm going with nursing", "I'm going with Germany", "I'm going with Canada", "I want to pursue an MBA", "Which course should I take after 12th?",
    "Which country should I choose?", "Which course is better for me, nursing or pharmacy?", "Should I take a gap year?", "Should I study in Germany?",
    "main engineering karna chahta hoon", "Mujhe nursing lena hai", "I decided to study law", "I have chosen computer science", "Which stream should I pick?",
    "Which is the best course?", "I'm going with the UK", "Should I do a masters abroad?", "Is nursing good?", "I will join an MBA program",
  ];
  const out: Record<string, unknown>[] = [];
  for (const text of texts) {
    const provider: MockProvider = studentProvider({ explore: draft });
    let rr: { selectedTool?: string; response?: { state: string }; err?: string };
    try { rr = (await runStudentTurn(mkdeps(provider), { mode: "anonymous", text })) as never; } catch (e) { rr = { err: String(e) }; }
    const calls = provider.calls.filter((x) => x.skillName === "student-explore").length;
    out.push({ text, qclass: classifyQuestion(text).class, intent: classifyIntent(text), rule: exploreRule(text)?.rule ?? null, exploreCalls: calls, tool: rr.selectedTool, state: rr.response?.state, err: rr.err });
  }
  writeFileSync(process.env.PROBE_OUT ?? "probe-anon-out.json", JSON.stringify(out, null, 1));
});
