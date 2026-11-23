import fs from 'node:fs';
const E = 'D:/vc/.worktrees/host-proxy-ref/qa/evidence/host-proxy-ref-checker-b/mut';
const M = JSON.parse(fs.readFileSync('C:/Users/Lenovo/AppData/Local/Temp/claude/d07d3b0535c71b0b/bc92182c-0fa9-4f91-ab58-ed580a3c8ff8/scratchpad/mutants.json', 'utf8'));
function parse(f) {
  if (!fs.existsSync(f)) return null;
  const t = fs.readFileSync(f, 'utf8').split('\n');
  const pass = t.filter((l) => /^✔ /.test(l)).map((l) => l.replace(/ \([\d.]+ms\)$/, ''));
  const fail = [...new Set(t.filter((l) => /^✖ /.test(l) && !/failing tests:/.test(l) && !/tests[\\/]host-proxy-contract/.test(l)).map((l) => l.replace(/ \([\d.]+ms\)$/, '')))];
  const tests = (t.find((l) => /^ℹ tests /.test(l)) || '').replace('ℹ tests ', '');
  const crash = t.some((l) => /Assertion failed/.test(l));
  return { pass: pass.length, fail, tests, crash };
}
const lines = [];
for (const m of M) {
  const g = parse(`${E}/${m.id}-green.log`);
  const r = parse(`${E}/${m.id}-red.log`);
  if (!g || !r) { lines.push(`${m.id} ${m.crit} not run`); continue; }
  const named = r.fail.filter((n) => n.replace(/^✖ /, '').startsWith(m.pat));
  lines.push(`${m.id} ${m.crit} pat=${m.pat} green: ${g.pass}/${g.tests} pass, ${g.fail.length} fail${g.crash ? ' (libuv teardown assertion after all tests)' : ''} | red: ${r.fail.length}/${r.tests} fail, named-by-pattern ${named.length}${r.crash ? ' (teardown assertion)' : ''} :: ${r.fail.slice(0, 3).map((x) => x.slice(0, 110)).join(' ;; ')}`);
}
fs.writeFileSync(E + '/results.txt', lines.join('\n') + '\n');
console.log(lines.join('\n'));
