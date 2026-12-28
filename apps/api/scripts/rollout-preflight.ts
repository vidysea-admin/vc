/**
 * 28 Dec, golive: read-only preflight for the real-site switch. Usage: tsx scripts/rollout-preflight.ts [--gates-dir <dir>]
 * Prints, per real site and per step (guest, team, students), READY or NOT READY with the reasons. Reads this process's environment and the
 * gate records only; no database, no network; prints setting names, never values. Exit 0 = every step of every site is ready, 1 = something is not, 2 = bad usage.
 */
import { fileURLToPath } from "node:url";
import { formatPreflight, rolloutPreflight } from "../src/site-rollout.js";

const args = process.argv.slice(2);
let gatesDir = fileURLToPath(new URL("../../../qa/gates", import.meta.url));
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--gates-dir" && i + 1 < args.length) gatesDir = args[++i]!;
  else { console.error("usage: rollout-preflight [--gates-dir <dir>]"); process.exit(2); }
}
const result = rolloutPreflight(process.env, gatesDir);
console.log(formatPreflight(result));
process.exit(result.every((s) => s.steps.every((x) => x.ready)) ? 0 : 1);
