// usage: node mut.mjs <spec.json> <id> <destRoot>  -> applies edit(s) of mutant <id> inside destRoot (a throwaway copy), exact-once replace
import { readFileSync, writeFileSync } from "node:fs";
const [spec, id, dest] = process.argv.slice(2);
const m = JSON.parse(readFileSync(spec, "utf8")).find((x) => x.id === id);
if (!m) { console.error("no mutant " + id); process.exit(2); }
for (const e of m.edits) {
  const p = dest + "/" + e.file;
  const src = readFileSync(p, "utf8");
  const n = src.split(e.old).length - 1;
  if (n !== 1) { console.error(`edit not applied for ${id}: ${n} occurrences of ${JSON.stringify(e.old.slice(0, 60))}`); process.exit(3); }
  writeFileSync(p, src.replace(e.old, () => e.new));
}
console.log("applied " + id + " (" + m.edits.length + " hunk(s))");
