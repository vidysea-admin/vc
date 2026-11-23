// Checker B, cycle 1: falsification of the repaired criterion (C7 / D-105 Q3: no inline Devanagari range in graph.ts), in isolated copies only. Never touches the bound tree.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = "D:/_chk_sounding_board_b";
const EV = "D:/vc/.worktrees/sounding-board/qa/evidence/check-sounding-board-b-20261123/c1";
const PATTERN = "C7 no inline Devanagari language test";
const run = (copy, file, pattern) => {
  const r = spawnSync("pnpm", ["exec", "tsx", "--test", "--test-timeout=60000", "--test-concurrency=1", "--test-force-exit", `--test-name-pattern=${pattern}`, `tests/${file}`], { cwd: `${copy}/packages/engine`, encoding: "utf8", shell: true, maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  const num = (k) => Number((out.match(new RegExp(`^ℹ ${k} (\\d+)`, "m")) ?? [])[1] ?? NaN);
  const failing = [...out.matchAll(/^✖ (.+?) \(/gm)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i);
  const msg = (out.match(/^\s+(?:AssertionError|error)[^\n]*\n?[^\n]*/m) ?? [""])[0].trim().slice(0, 300);
  const assertion = (out.match(/graph\.ts has no inline Devanagari range|voice\.ts has no inline Devanagari range|graph\.ts has no isDevanagari/) ?? [""])[0];
  return { exit: r.status, tests: num("tests"), pass: num("pass"), fail: num("fail"), failing, assertion, msg, out };
};
const s = (x) => ({ exit: x.exit, tests: x.tests, pass: x.pass, fail: x.fail, failing: x.failing, assertion: x.assertion, msg: x.msg });
const results = {};

// (a) OLD state: the 9e86240f tree (the `base` copy): C7 must be red there
const oldRun = run(`${ROOT}/base`, "lang.test.ts", PATTERN);
results.oldState_9e86240f = s(oldRun);
writeFileSync(`${EV}/falsify-c7-old-9e86240f.out`, oldRun.out);

// (b) NEW state (a copy of the bound tree at 7c8b8f53): C7 green before the edit, then red after ONE hunk that puts the inline range back
const copy = `${ROOT}/F1`;
const path = `${copy}/packages/engine/src/student/graph.ts`;
const before = readFileSync(path, "utf8");
const green = run(copy, "lang.test.ts", PATTERN);
const lo = "\u0900", hi = "\u097F";
const oldLine = 'const DEVANAGARI_JOINER_RE = new RegExp(String.raw`(?<=${DEVANAGARI_CHAR_CLASS})[\\u200c\\u200d](?=${DEVANAGARI_CHAR_CLASS})`, "g");';
const newLine = `const DEVANAGARI_JOINER_RE = /(?<=[${lo}-${hi}])[\\u200c\\u200d](?=[${lo}-${hi}])/g;`;
const count = before.split(oldLine).length - 1;
let red = null;
if (count === 1) {
  writeFileSync(path, before.replace(oldLine, () => newLine));
  red = run(copy, "lang.test.ts", PATTERN);
  writeFileSync(`${EV}/falsify-c7-F1-red.out`, red.out);
  writeFileSync(path, before); // restore the copy
}
const restored = readFileSync(path, "utf8") === before;
const afterRestore = run(copy, "lang.test.ts", PATTERN);
results.F1 = { editOccurrences: count, green: s(green), red: red ? s(red) : null, restoredIdentical: restored, greenAfterRestore: s(afterRestore) };
writeFileSync(`${EV}/falsify-c7-F1-green.out`, green.out);

// (c) instrument teeth: shrink the shared class by one code point in a copy of lang.ts; the differential probe must then report mismatches
const copy2 = `${ROOT}/F2`;
const langPath = `${copy2}/packages/engine/src/student/lang.ts`;
const langBefore = readFileSync(langPath, "utf8");
const o2 = 'export const DEVANAGARI_CHAR_CLASS = "[\\\\u0900-\\\\u097F]";';
const n2 = 'export const DEVANAGARI_CHAR_CLASS = "[\\\\u0900-\\\\u097E]";';
const c2 = langBefore.split(o2).length - 1;
results.F2 = { editOccurrences: c2 };
if (c2 === 1) writeFileSync(langPath, langBefore.replace(o2, () => n2));
writeFileSync(`${EV}/falsify-results.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
