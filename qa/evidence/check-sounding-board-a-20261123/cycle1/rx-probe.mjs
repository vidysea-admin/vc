// Differential probe: the three regexes (+ hasHiddenChars) as on 9e86240f vs 7c8b8f53. Single process, no test runner.
import { execFileSync } from "node:child_process";
const R = "D:/vc/.worktrees/sounding-board";
const show = (ref, p) => execFileSync("git", ["-C", R, "show", `${ref}:${p}`], { encoding: "utf8", maxBuffer: 1 << 26 });
const G = "packages/engine/src/student/graph.ts", L = "packages/engine/src/student/lang.ts";
const OLD = show("9e86240f", G), NEW = show("7c8b8f53", G), LANG = show("7c8b8f53", L);
const cls = (LANG.match(/export const DEVANAGARI_CHAR_CLASS = (".*");/) || [])[1];
const CLASS = JSON.parse(cls);
console.log("DEVANAGARI_CHAR_CLASS =", CLASS);
function stmt(src, name) {
  const lines = src.split("\n");
  const i = lines.findIndex((l) => l.startsWith(`const ${name} =`));
  if (i < 0) throw new Error("no " + name);
  let j = i; let text = lines[i];
  while (!/;\s*$/.test(lines[j])) { j++; text += "\n" + lines[j]; }
  return text.replace(/^const \w+ =\s*/, "").replace(/;\s*$/, "");
}
const ev = (expr, env = {}) => new Function(...Object.keys(env), "return (" + expr + ");")(...Object.values(env));
const out = { regexes: {}, hidden: {} };
const HIDDEN = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
const pairs = {};
for (const n of ["EXPLORE_STEER_RE", "EXPLORE_NAME_VERB_RE"]) {
  const o = ev(stmt(OLD, n)), nw = ev(stmt(NEW, n), { DEVANAGARI_CHAR_CLASS: CLASS });
  pairs[n] = [o, nw];
  console.log(n, "flags old/new:", o.flags, nw.flags, "same-after-class-substitution:",
    o.source.replace(new RegExp("\[ऀ-ॿ\]","g"), "@@") === nw.source.replace(/\[\u0900-\u097F\]/g, "@@"));
}
// old/new hasHiddenChars
const oldHid = ev("(s) => HIDDEN.test(s.trim().replace(/(?<=[ऀ-ॿ])[\u200c\u200d](?=[ऀ-ॿ])/g, \"\"))", { HIDDEN });
const oldHidSrc = OLD.split("\n").find((l) => l.startsWith("const hasHiddenChars"));
const newHidSrc = NEW.split("\n").find((l) => l.startsWith("const hasHiddenChars"));
const J = new RegExp(String.raw`(?<=${CLASS})[\u200c\u200d](?=${CLASS})`, "g");
const newHid = (s) => HIDDEN.test(s.trim().replace(J, ""));
// confirm the literal range in the old source IS U+0900..U+097F
const m = /\[(.)-(.)\]/.exec(oldHidSrc);
console.log("old literal range code points:", m[1].codePointAt(0).toString(16), m[2].codePointAt(0).toString(16));
console.log("old src (hasHiddenChars):", oldHidSrc.slice(0, 140));
console.log("new src (hasHiddenChars):", newHidSrc);
// also the old impl of the joiner as extracted from old source text, for exactness
const oldHid2 = ev(oldHidSrc.replace(/^const hasHiddenChars = /, "").replace(/;\s*$/, "").replace("(s: string): boolean =>", "(s) =>"), { HIDDEN_CHARS_RE: HIDDEN });
// corpus
const atoms = ["क", "ह", "\u200d", "\u200c", "\u0900", "\u097f", "\u0980", "\u0901", "a", " ", "\n", "\u200b", "।", "ी"];
const corpus = new Set([""]);
let frontier = [""];
for (let d = 0; d < 4; d++) { const nxt = []; for (const s of frontier) for (const a of atoms) { const t = s + a; corpus.add(t); nxt.push(t); } frontier = nxt; }
let nH = 0, diffH = 0;
for (const s of corpus) { nH++; const a = oldHid2(s), b = newHid(s), c = oldHid(s); if (a !== b || a !== c) { diffH++; if (diffH < 6) console.log("HIDDEN DIFF", JSON.stringify(s), a, b, c); } }
out.hidden = { strings: nH, differences: diffH };
console.log("hasHiddenChars: strings", nH, "differences", diffH);
// Named hostile rows for hasHiddenChars
const rows = ["", "\u0915\u200d\u0937", "\u0915\u200c\u0937", "a\u200db", "\u0900\u200d\u0900", "\u097f\u200d\u097f", "\u0980\u200d\u0980", "\u0915\u200d\u0980", "\u0980\u200d\u0915", "a\u200d\u0915", "\u0915\u200d", "\u200d\u0915", "\u0915\u200d\u200d\u0937", "\u0915\u200d\u200c\u0937", "abc", "क्ष\n", "x\u00ad"];
for (const r of rows) console.log(" hidden", JSON.stringify(r), "old", oldHid2(r), "new", newHid(r));
// Regex differential: build strings around alternatives
const devWords = ["लेना चाहिए", "करना चाहिये", "ही चाहिए", "चुनिए", "चुनिये", "लीजिए", "लीजिये", "के लिए सही", "के\u200cलिए सही", "सही है", "सही रहेगा", "सबसे अच्छा", "सबसे बेहतर", "सिफ़ारिश", "सलाह", "है", "हैं", "था", "होगा", "मिलता", "सही", "आपके", "मेरा", "लिए", "पढ़ना चाहिए", "बनने चाहिए"];
const lat = ["you should", "I recommend", "best", "right for you", "hai", "sahi hai", "liye", "is", "pays", "Nursing"];
const ctx = ["", "a", "क", "\u0900", "\u097f", "\u0980", "\u200d", "\u200c", " ", "ॐ", "\u0964", "९", "ऀ", "ॿ", "ঀ", "é"];
let n = 0, diffs = 0; const interesting = [];
const inputs = [];
for (const w of [...devWords, ...lat]) for (const p of ctx) for (const s of ctx) { inputs.push(p + w + s); inputs.push(p + w + s + " " + p + w + s); }
inputs.push("", "x", "?", "ही चाहिए", "ही", "चाहिए");
for (const s of corpus) inputs.push(s + "है"), inputs.push("ही चाहिए" + s), inputs.push(s + "ही चाहिए"), inputs.push(s + "सही"), inputs.push("सही" + s);
const edge = {};
for (const [name, [o, nw]] of Object.entries(pairs)) {
  let c = 0, d = 0, matches = 0;
  for (const s of inputs) { c++; const a = o.test(s), b = nw.test(s); o.lastIndex = 0; nw.lastIndex = 0; if (a) matches++; if (a !== b) { d++; if (d < 6) console.log(name, "DIFF", JSON.stringify(s), a, b); } }
  out.regexes[name] = { inputs: c, matches, differences: d };
  console.log(name, "inputs", c, "matching", matches, "differences", d);
  // edge probes
  const e = {};
  for (const [lbl, ch] of [["U+0900", "\u0900"], ["U+097F", "\u097f"], ["U+0980", "\u0980"], ["ZWJ", "\u200d"], ["ZWNJ", "\u200c"], ["latin", "a"], ["none", ""], ["devanagari letter", "क"]]) {
    const w = name === "EXPLORE_STEER_RE" ? "ही चाहिए" : "है";
    e[lbl] = { before: [o.test(ch + w), nw.test(ch + w)], after: name === "EXPLORE_NAME_VERB_RE" ? [o.test(w + ch), nw.test(w + ch)] : undefined };
  }
  edge[name] = e;
}
console.log(JSON.stringify(edge));
console.log("mixed:", [["Nursing hai", "x ही चाहिए y", "Nursing है", "Nursing हैक", "कहै", "abc है abc", "mix: you should लेना चाहिए"].map((s) => [s, pairs.EXPLORE_NAME_VERB_RE[0].test(s) === pairs.EXPLORE_NAME_VERB_RE[1].test(s), pairs.EXPLORE_STEER_RE[0].test(s) === pairs.EXPLORE_STEER_RE[1].test(s)])]);
console.log("empty: verb", pairs.EXPLORE_NAME_VERB_RE[0].test(""), pairs.EXPLORE_NAME_VERB_RE[1].test(""), "steer", pairs.EXPLORE_STEER_RE[0].test(""), pairs.EXPLORE_STEER_RE[1].test(""));
console.log("SUMMARY", JSON.stringify(out));
