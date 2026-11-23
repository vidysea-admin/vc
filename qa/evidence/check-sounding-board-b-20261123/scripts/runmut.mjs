// Checker B falsification runner. One isolated copy per mutant; named test green BEFORE the edit, red AFTER. Never touches the bound tree.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, copyFileSync } from "node:fs";

const ROOT = "D:/_chk_sounding_board_b";
const EV = "D:/vc/.worktrees/sounding-board/qa/evidence/check-sounding-board-b-20261123";
const only = process.argv.slice(2);
const G = "T-070 U2 check 3";
const M = [
  { id: "M1", clause: "1", file: "graph.ts", edits: [["return countQuestionMarks(message) === 1 ? message : undefined;", "return message;"]], tests: [["student-graph.test.ts", "T-070 U2 check 1 \\(reply-wide count\\)"]] },
  { id: "M2", clause: "2", file: "graph.ts", edits: [['if (!exploreReasonKnown(ctx.text, ctx.memory) && !(draft.move === "ask_why" && EXPLORE_ASKS_WHY_RE.test(question))) return { ok: false, why: "reason_not_asked" };', ""]], tests: [["student-graph.test.ts", "T-070 U2 check 2 \\(ask for the reason\\)"]] },
  { id: "M3", clause: "3", file: "graph.ts", edits: [['if (options.length > 5 || (ctx.namesOption && options.length < 3)) return { ok: false, why: "option_count" };', ""]], tests: [["student-graph.test.ts", "T-070 U2 check 3 \\(3 to 5 options"]] },
  { id: "M4", clause: "4", file: "graph.ts", edits: [['if (asksKnownFact({ ...draft, question }, ctx.text, ctx.memory)) return { ok: false, why: "asks_known_fact" };', ""]], tests: [["student-graph.test.ts", "T-070 U2 check 4 \\(never ask"]] },
  { id: "M5", clause: "5", file: "classify.ts", edits: [["return JUST_TELL_ME_RULES.some((re) => re.test(t));", "return false;"]], tests: [["student-graph.test.ts", "T-070 U2 check 5"], ["student-classify.test.ts", "T-070 U1: 'just tell me' in English"]] },
  { id: "M6a", clause: "6", file: "graph.ts", edits: [["if (!verdict.ok) return fallback();", 'if (!verdict.ok) return { response: emptyResponse(input, "ok", draft.question), selectedTool: "explore", claimSourceKinds: [] };']], tests: [["student-graph.test.ts", "T-070 U2 check 6 \\(fallback\\)"]] },
  { id: "M7a", clause: "7", file: "graph.ts", edits: [['if (!name || name.length > 60 || name.split(" ").length > 6 || !EXPLORE_NAME_OK_RE.test(name) || EXPLORE_NAME_BAD_RE.test(name) || EXPLORE_NAME_VERB_RE.test(name) || EXPLORE_STEER_RE.test(name)) return { ok: false, why: "option_name" };', 'if (!name) return { ok: false, why: "option_name" };']], tests: [["student-graph.test.ts", "T-070 U2 check 3: an option name carries no descriptor"]] },
  { id: "M7b", clause: "7", file: "graph.ts", edits: [['if (!fact) return { ok: false, why: "option_reason_unsourced" };', ""]], tests: [["student-graph.test.ts", "T-070 U2 check 3 / clause \\(7\\): an option reason with no source"]] },
  { id: "M7b2", clause: "7 (re-run, quoted pattern)", file: "graph.ts", edits: [['if (!fact) return { ok: false, why: "option_reason_unsourced" };', ""]], tests: [["student-graph.test.ts", "T-070 U2 check 3 / clause \\(7\\): an option reason with no source"]] },
  { id: "MA1", clause: "anon layer 2 (explore guard) removed alone", file: "graph.ts", edits: [['if (input.mode !== "authenticated") return fallback();', ""]], tests: [["student-graph.test.ts", "T-070 U2 anonymous"]] },
  { id: "MA2", clause: "anon layer 1 (route) removed alone", file: "graph.ts", edits: [['        return { ...langState, tool: "search_kb" as const };', '        return { ...langState, tool: classifyIntent(input.text) };']], tests: [["student-graph.test.ts", "T-070 U2 anonymous"]] },
  { id: "MA3", clause: "anon both layers removed", file: "graph.ts", edits: [['if (input.mode !== "authenticated") return fallback();', ""], ['        return { ...langState, tool: "search_kb" as const };', '        return { ...langState, tool: classifyIntent(input.text) };']], tests: [["student-graph.test.ts", "T-070 U2 anonymous"]] },
];

function run(copy, testFile, pattern) {
  const r = spawnSync("pnpm", ["exec", "tsx", "--test", "--test-timeout=60000", "--test-concurrency=1", "--test-force-exit", `--test-name-pattern="${pattern}"`, `tests/${testFile}`], { cwd: `${copy}/packages/engine`, encoding: "utf8", shell: true, maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  const num = (k) => Number((out.match(new RegExp(`^ℹ ${k} (\\d+)`, "m")) ?? [])[1] ?? NaN);
  const failing = [...out.matchAll(/^✖ (.+?) \(/gm)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i);
  const msg = (out.match(/^\s+(?:AssertionError|error)[^\n]*\n?[^\n]*/m) ?? [""])[0].trim().slice(0, 400);
  return { exit: r.status, tests: num("tests"), pass: num("pass"), fail: num("fail"), failing, msg, out };
}

const results = [];
for (const m of M) {
  if (only.length && !only.includes(m.id)) continue;
  const copy = `${ROOT}/${m.id}`;
  if (!existsSync(copy)) execFileSync("powershell", ["-NoProfile", "-File", `${ROOT}/scripts/mkcopy.ps1`, "-Name", m.id], { encoding: "utf8" });
  const path = `${copy}/packages/engine/src/student/${m.file}`;
  const before = readFileSync(path, "utf8");
  const green = m.tests.map(([f, p]) => ({ f, p, ...run(copy, f, p) }));
  let text = before;
  let applied = true;
  for (const [o, n] of m.edits) {
    const c = text.split(o).length - 1;
    if (c !== 1) { applied = false; break; }
    text = text.replace(o, () => n);
  }
  let red = [];
  if (applied) {
    writeFileSync(path, text);
    red = m.tests.map(([f, p]) => ({ f, p, ...run(copy, f, p) }));
  }
  const s = (x) => ({ f: x.f, tests: x.tests, pass: x.pass, fail: x.fail, failing: x.failing, msg: x.msg });
  const rec = { id: m.id, clause: m.clause, applied, green: green.map(s), red: red.map(s) };
  results.push(rec);
  writeFileSync(`${EV}/mut-${m.id}.log`, JSON.stringify(rec, null, 1) + "\n\n=== GREEN OUT ===\n" + green.map((g) => g.out).join("\n") + "\n\n=== RED OUT ===\n" + red.map((g) => g.out).join("\n"));
}
writeFileSync(`${EV}/mutants-summary.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results.map((r) => ({ id: r.id, clause: r.clause, applied: r.applied, greenFail: r.green.map((g) => `${g.pass}/${g.tests}p ${g.fail}f`), redFail: r.red.map((g) => `${g.pass}/${g.tests}p ${g.fail}f :: ${g.failing.join(" | ").slice(0, 160)}`) })), null, 1));
