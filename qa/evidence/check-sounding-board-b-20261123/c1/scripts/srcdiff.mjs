// Checker B, cycle 1: compile the three regexes from the 9e86240f and 7c8b8f53 graph.ts source text and compare source + flags (after naming the one difference: the inline range vs the lang.ts class).
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const REPO = "D:/vc/.worktrees/sounding-board";
const outFile = process.argv[2];
const blob = (rev, path) => execFileSync("git", ["-C", REPO, "show", `${rev}:${path}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const oldGraph = blob("9e86240f", "packages/engine/src/student/graph.ts");
const newGraph = blob("7c8b8f53", "packages/engine/src/student/graph.ts");
const newLang = blob("7c8b8f53", "packages/engine/src/student/lang.ts");

// a statement starts at "const NAME" and ends at the first line that ends with ";"
const stmt = (src, name) => {
  const lines = src.split("\n");
  const i = lines.findIndex((l) => l.startsWith(`const ${name}`));
  if (i < 0) throw new Error(`no const ${name}`);
  const out = [];
  for (let k = i; k < lines.length; k++) { out.push(lines[k]); if (lines[k].trimEnd().endsWith(";")) break; }
  return out.join("\n");
};
const classLine = newLang.split("\n").find((l) => l.startsWith("export const DEVANAGARI_CHAR_CLASS"));
const DEVANAGARI_CHAR_CLASS = new Function(`${classLine.replace("export const", "const")}; return DEVANAGARI_CHAR_CLASS;`)();

const build = (src, names) => {
  const code = names.map((n) => stmt(src, n).replace("(s: string): boolean =>", "(s) =>")).join("\n");
  return new Function("DEVANAGARI_CHAR_CLASS", `${code}\nreturn { ${names.join(", ")} };`)(DEVANAGARI_CHAR_CLASS);
};
const oldR = build(oldGraph, ["HIDDEN_CHARS_RE", "hasHiddenChars", "EXPLORE_STEER_RE", "EXPLORE_NAME_VERB_RE"]);
const newR = build(newGraph, ["HIDDEN_CHARS_RE", "DEVANAGARI_JOINER_RE", "hasHiddenChars", "EXPLORE_STEER_RE", "EXPLORE_NAME_VERB_RE"]);
// the old joiner regex was inline inside hasHiddenChars: pull its literal out of the statement text
const m = stmt(oldGraph, "hasHiddenChars").match(/\.replace\((\/.*?\/g),/);
const oldJoiner = new Function(`return ${m[1]};`)();

const lo = "\u0900", hi = "\u097F";
const normNew = (re) => re.source.split("\\u0900-\\u097F").join(`${lo}-${hi}`);
const rows = [
  ["EXPLORE_STEER_RE", oldR.EXPLORE_STEER_RE, newR.EXPLORE_STEER_RE],
  ["EXPLORE_NAME_VERB_RE", oldR.EXPLORE_NAME_VERB_RE, newR.EXPLORE_NAME_VERB_RE],
  ["joiner regex (inline in hasHiddenChars -> DEVANAGARI_JOINER_RE)", oldJoiner, newR.DEVANAGARI_JOINER_RE],
].map(([label, o, n]) => ({ label, oldFlags: o.flags, newFlags: n.flags, oldSourceLen: o.source.length, newSourceLen: n.source.length, oldInlineRangeCount: o.source.split(`${lo}-${hi}`).length - 1, newClassCount: n.source.split("\\u0900-\\u097F").length - 1, newInlineLiteralCount: n.source.split(`${lo}-${hi}`).length - 1, sourceEqualAfterNaming: o.source === normNew(n), flagsEqual: o.flags === n.flags }));
const hiddenSame = String(oldR.HIDDEN_CHARS_RE) === String(newR.HIDDEN_CHARS_RE);
const summary = { devanagariCharClass: DEVANAGARI_CHAR_CLASS, classLength: DEVANAGARI_CHAR_CLASS.length, hiddenCharsReSame: hiddenSame, rows, allEqual: hiddenSame && rows.every((r) => r.sourceEqualAfterNaming && r.flagsEqual) };
writeFileSync(outFile, JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary, null, 1));
process.exit(summary.allEqual ? 0 : 3);
