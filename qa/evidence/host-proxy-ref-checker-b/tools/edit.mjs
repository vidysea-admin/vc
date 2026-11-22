import fs from 'node:fs';
const [,, spec, id, root] = process.argv;
const m = JSON.parse(fs.readFileSync(spec,'utf8')).find(x=>x.id===id);
const p = root + '/' + m.file;
let t = fs.readFileSync(p,'utf8');
if (m.replaceOnce) {
  const n = t.split(m.from).length-1; if (n!==1) { console.error('occurrences',n); process.exit(3);} 
  t = t.replace(m.from, ()=>m.to);
} else if (m.lines) {
  const L = t.split('\n'); L.splice(m.lines[0]-1, m.lines[1]-m.lines[0]+1, m.to); t = L.join('\n');
} else {
  const L = t.split('\n'); const i=m.line-1;
  if (!L[i].includes(m.from)) { console.error('line mismatch', L[i]); process.exit(3);} 
  L[i] = L[i].replace(m.from, ()=>m.to); t = L.join('\n');
}
fs.writeFileSync(p,t);
console.log('edited', id, m.file);
