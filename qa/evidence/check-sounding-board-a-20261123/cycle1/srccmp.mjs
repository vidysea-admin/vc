import { execFileSync } from "node:child_process";
const R = "D:/vc/.worktrees/sounding-board", G = "packages/engine/src/student/graph.ts";
const show = (ref) => execFileSync("git", ["-C", R, "show", `${ref}:${G}`], { encoding: "utf8", maxBuffer: 1 << 26 });
function stmt(src, name) { const L = src.split("\n"); const i = L.findIndex((l) => l.startsWith(`const ${name} =`)); let j = i, t = L[i]; while (!/;\s*$/.test(L[j])) { j++; t += "\n" + L[j]; } return t.replace(/^const \w+ =\s*/, "").replace(/;\s*$/, ""); }
const CLASS = "[\u0900-\u097F]";
for (const n of ["EXPLORE_STEER_RE", "EXPLORE_NAME_VERB_RE"]) {
  const o = new Function("return " + stmt(show("9e86240f"), n))();
  const nw = new Function("DEVANAGARI_CHAR_CLASS", "return " + stmt(show("7c8b8f53"), n))(CLASS);
  const lit = "[" + String.fromCodePoint(0x900) + "-" + String.fromCodePoint(0x97f) + "]";
  const oSrc = o.source.split(lit).join("@@"), nSrc = nw.source.split(CLASS).join("@@");
  console.log(n, "old class occurrences", o.source.split(lit).length - 1, "new", nw.source.split(CLASS).length - 1, "identical after substitution:", oSrc === nSrc, "flags", o.flags, nw.flags);
}
