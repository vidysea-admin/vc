// usage: node mut.js <id> <path to vc-widget.js>   -- applies ONE named mutant (one exact, unique find/replace) to a copy; exits 3 if the find text is not exactly once.
const fs = require("fs");
const M = {
  W5: { file: "config.test.js", pat: "T-073 config", desc: "parseConfig no longer trims and lower-cases the option value", find: 'var v = typeof raw === "string" ? raw.trim().toLowerCase() : null;', rep: 'var v = typeof raw === "string" ? raw : null;' },
  W6: { file: "floater.test.js", pat: "T-073 theme tokens", desc: "one light value changed by one digit (--ph #757575 -> #757576)", find: '"--ph": "#757575"', rep: '"--ph": "#757576"' },
  W7: { file: "floater.test.js", pat: "T-073 theme dark: every text pair", desc: "dark --muted #a9b4c8 -> #777777 (fails 4.5:1)", find: '"--muted": "#a9b4c8", "--muted-2"', rep: '"--muted": "#777777", "--muted-2"' },
  W8: { file: "floater.test.js", pat: "T-073 layout page: the CSS fills", desc: "page layout panel no longer reaches the left edge (left:0 -> left:8px)", find: "bottom:0;left:0;width:auto;height:auto;max-width:none", rep: "bottom:0;left:8px;width:auto;height:auto;max-width:none" },
  W9a: { file: "floater.test.js", pat: "T-073 rules: all 12", desc: "page layout drops the helpline line of the footer (DOM loop, R1)", find: 'foot.appendChild(el(doc, "span", "help", FOOTER_HELP));', rep: 'if (cfg.layout !== "page") foot.appendChild(el(doc, "span", "help", FOOTER_HELP));' },
  W9b: { file: "floater.test.js", pat: "T-073 layout page: the CSS fills", desc: "a rule hides .foot in page layout", find: '".root[data-layout=page] .log{overscroll-behavior:contain}",', rep: '".root[data-layout=page] .log{overscroll-behavior:contain}", ".root[data-layout=page] .foot{display:none}",' },
  W10: { file: "floater.test.js", pat: "T-073 picture: at most 8", desc: "PICTURE_MAX 8 -> 9", find: "var PICTURE_MAX = 8;", rep: "var PICTURE_MAX = 9;" },
  W11: { file: "floater.test.js", pat: "T-073 picture: the stylesheet scales", desc: "the picture is no longer hidden on a viewport 420 px high or less", find: ".memory{min-height:0}.map,.mapnote{display:none}}", rep: ".memory{min-height:0}}" },
  W12: { file: "floater.test.js", pat: "T-073 rules: all 12", desc: "page layout touches localStorage through a string-built name (the source scan misses it; the spy must not)", find: "var win = (env && env.win) || root;", rep: 'var win = (env && env.win) || root; if (cfg.layout === "page") { try { globalThis["local" + "Storage"].getItem("k"); } catch (e) {} }' },
  W13: { file: "floater.test.js", pat: "T-073 rules: VERSION", desc: 'VERSION "1.3.0" -> "1.3.1" in the file only', find: 'var VERSION = "1.3.0";', rep: 'var VERSION = "1.3.1";' },
};
if (process.argv[2] === "list") { for (const k of Object.keys(M)) console.log([k, M[k].file, M[k].pat, M[k].desc].join("\t")); process.exit(0); }
const m = M[process.argv[2]]; if (!m) { console.error("unknown mutant"); process.exit(2); }
const p = process.argv[3]; const s = fs.readFileSync(p, "utf8");
const n = s.split(m.find).length - 1;
if (n !== 1) { console.error("MUTANT " + process.argv[2] + ": find text occurs " + n + " times"); process.exit(3); }
fs.writeFileSync(p, s.replace(m.find, () => m.rep));
console.log("MUTANT " + process.argv[2] + " applied: " + m.desc);
