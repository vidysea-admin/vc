// usage: node mut.js list | node mut.js <ID> <file>
const fs = require("fs");
const M = {
  W5:  { file: "config.test.js",  pat: "T-073 config: data-vc-theme", from: 'var v = typeof raw === "string" ? raw.trim().toLowerCase() : null;', to: 'var v = typeof raw === "string" ? raw : null;' },
  W6:  { file: "floater.test.js", pat: "T-073 theme tokens: the light block holds", from: '"--ph": "#757575"', to: '"--ph": "#757576"' },
  W7:  { file: "floater.test.js", pat: "T-073 theme dark: every text pair", from: '"--muted": "#a9b4c8"', to: '"--muted": "#777777"' },
  W8:  { file: "floater.test.js", pat: "T-073 layout page: the CSS fills", from: '.root[data-layout=page] .panel{position:fixed;top:0;right:0;bottom:0;left:0;', to: '.root[data-layout=page] .panel{position:fixed;top:0;right:0;bottom:0;left:8px;' },
  W9:  { file: "floater.test.js", pat: "T-073 rules: all 12", from: '    foot.appendChild(el(doc, "span", "help", FOOTER_HELP));', to: '    if (cfg.layout !== "page") foot.appendChild(el(doc, "span", "help", FOOTER_HELP));' },
  W10: { file: "floater.test.js", pat: "T-073 picture: at most 8", from: 'var PICTURE_MAX = 8;', to: 'var PICTURE_MAX = 9;' },
  W11: { file: "floater.test.js", pat: "T-073 picture: the stylesheet scales", from: '.memory{min-height:0}.map,.mapnote{display:none}}', to: '.memory{min-height:0}}' },
  W12: { file: "floater.test.js", pat: "T-073 rules: all 12", from: '    if (page) reveal(false);', to: '    if (page) { reveal(false); try { globalThis["local" + "Storage"].getItem("x"); } catch (e) {} }' },
  W13: { file: "floater.test.js", pat: "T-073 rules: VERSION", from: 'var VERSION = "1.3.0";', to: 'var VERSION = "1.3.1";' },
};
if (process.argv[2] === "list") { for (const k of Object.keys(M)) console.log([k, M[k].file, M[k].pat].join("\t")); process.exit(0); }
const m = M[process.argv[2]], f = process.argv[3];
let s = fs.readFileSync(f, "utf8"); const n = s.split(m.from).length - 1;
if (n !== 1) { console.log(process.argv[2] + ": expected 1 occurrence, found " + n); process.exit(2); }
fs.writeFileSync(f, s.replace(m.from, () => m.to)); console.log(process.argv[2] + ": mutation applied (1 hunk, 1 file)");
