// T-069 falsification runner. One mutant per copy; the bound tree is never edited.
// Each copy holds the package's src/ and tests/ under <package>/node_modules/.t069-falsify/<name>/ (git-ignored; inside the
// package so the copy resolves zod, @vc/engine and the MCP SDK exactly as the real files do).
// Usage: node run.cjs <package dir> <result.json>
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const pkg = path.resolve(process.argv[2]);
const out = path.resolve(process.argv[3]);
const base = path.join(pkg, "node_modules", ".t069-falsify");

const MUTANTS = [
  { name: "control", criterion: "-", file: null },
  {
    name: "B1-raw-question-to-search",
    criterion: "B1",
    file: "src/source-kind.ts",
    from: "client.search(contentWordsQuery(query), STUDENT_SEARCH_K)",
    to: "client.search(query, STUDENT_SEARCH_K)",
  },
  {
    name: "B1-empty-query-allowed",
    criterion: "B1",
    file: "src/source-kind.ts",
    from: 'return words.length > 0 ? words.join(" ") : text;',
    to: 'return words.join(" ");',
  },
  {
    name: "B2-setting-ignored",
    criterion: "B2",
    file: "src/kb-client.ts",
    from: "timeoutCapMs: searchTimeoutCapMs })",
    to: "timeoutCapMs: KB_SEARCH_TIMEOUT_CAP_MS })",
  },
  {
    name: "B2-no-upper-limit",
    criterion: "B2",
    file: "src/kb-client.ts",
    from: "return Math.min(cap, KB_SEARCH_TIMEOUT_CAP_MAX_MS);",
    to: "return cap;",
  },
  {
    name: "B3-default-wait-raised",
    criterion: "B3",
    file: "src/kb-client.ts",
    from: "positiveInt(env.VC_KB_SEARCH_TIMEOUT_CAP_MS, KB_SEARCH_TIMEOUT_CAP_MS)",
    to: "positiveInt(env.VC_KB_SEARCH_TIMEOUT_CAP_MS, 12_000)",
  },
  {
    name: "B3-route-gets-content-words",
    criterion: "B3",
    file: "src/source-kind.ts",
    from: "client.route(query, STUDENT_SEARCH_K)",
    to: "client.route(contentWordsQuery(query), STUDENT_SEARCH_K)",
  },
];

const results = [];
for (const m of MUTANTS) {
  const dir = path.join(base, m.name);
  fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(path.join(pkg, "src"), path.join(dir, "src"), { recursive: true });
  fs.cpSync(path.join(pkg, "tests"), path.join(dir, "tests"), { recursive: true });
  // The tests read their KB fixture bodies from <package>/kb-fixture.
  if (fs.existsSync(path.join(pkg, "kb-fixture"))) fs.cpSync(path.join(pkg, "kb-fixture"), path.join(dir, "kb-fixture"), { recursive: true });
  // A folder under node_modules has no package scope of its own: without this the copy would run as CommonJS, not as the ES module the package is.
  for (const f of ["package.json", "tsconfig.json"]) if (fs.existsSync(path.join(pkg, f))) fs.copyFileSync(path.join(pkg, f), path.join(dir, f));
  if (m.file) {
    const target = path.join(dir, m.file);
    const text = fs.readFileSync(target, "utf8");
    const count = text.split(m.from).length - 1;
    if (count !== 1) {
      results.push({ name: m.name, criterion: m.criterion, error: `mutation site found ${count} times, expected 1` });
      continue;
    }
    fs.writeFileSync(target, text.replace(m.from, m.to));
  }
  const tests = ["student-port.test.ts", "kb-client.test.ts"].map((f) => path.join(dir, "tests", f).replace(/\\/g, "/"));
  const run = spawnSync("pnpm", ["--dir", pkg.replace(/\\/g, "/"), "exec", "tsx", "--test", ...tests], { encoding: "utf8", shell: true });
  const log = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
  const num = (label) => {
    const hit = log.match(new RegExp(`^. ${label} (\\d+)`, "m"));
    return hit ? Number(hit[1]) : null;
  };
  const failed = [...new Set([...log.matchAll(/^✖ (.+?) \(\d[\d.]*ms\)/gm)].map((x) => x[1]))];
  results.push({
    name: m.name,
    criterion: m.criterion,
    file: m.file,
    from: m.from,
    to: m.to,
    exit: run.status,
    tests: num("tests"),
    pass: num("pass"),
    fail: num("fail"),
    failedTests: failed,
  });
}
fs.writeFileSync(out, JSON.stringify({ package: pkg, copies: base, results }, null, 2));
const controlReds = new Set(results[0].failedTests ?? []);
for (const r of results) {
  console.log(`${r.name} [${r.criterion}] exit=${r.exit} tests=${r.tests} pass=${r.pass} fail=${r.fail}${r.error ? ` ERROR ${r.error}` : ""}`);
  const own = (r.failedTests ?? []).filter((t) => r.name === "control" || !controlReds.has(t));
  for (const t of own.slice(0, 8)) console.log(`    red: ${t.slice(0, 130)}`);
  if (own.length > 8) console.log(`    ... and ${own.length - 8} more`);
}
