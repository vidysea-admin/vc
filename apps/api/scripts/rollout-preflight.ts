/**
 * 28 Dec, golive: read-only preflight for the real-site switch.
 * Usage: tsx scripts/rollout-preflight.ts [--step guest|team|students] [--site pathlynks|vidysea] [--gates-dir <dir>]
 * Prints, per real site and per step, READY or NOT READY with the reasons. Reads this process's environment and the gate records only; no database,
 * no network; prints setting names, never values.
 * Exit code: with --step, 0 when that step is ready for the named site (or for both sites without --site), else 1.
 * Without --step, 0 only when every step of every site is ready (today it never is), else 1. 2 = bad usage.
 */
import { fileURLToPath } from "node:url";
import { REAL_SITES, formatPreflight, rolloutPreflight } from "../src/site-rollout.js";

const args = process.argv.slice(2);
let gatesDir = fileURLToPath(new URL("../../../qa/gates", import.meta.url));
let step: string | undefined;
let site: string | undefined;
const usage = (): never => { console.error("usage: rollout-preflight [--step guest|team|students] [--site pathlynks|vidysea] [--gates-dir <dir>]"); return process.exit(2); };
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--gates-dir" && i + 1 < args.length) gatesDir = args[++i]!;
  else if (args[i] === "--step" && i + 1 < args.length) step = args[++i]!;
  else if (args[i] === "--site" && i + 1 < args.length) site = args[++i]!;
  else usage();
}
if (step !== undefined && !["guest", "team", "students"].includes(step)) usage();
if (site !== undefined && !REAL_SITES.some((s) => s.tenantId === site)) usage();
const all = rolloutPreflight(process.env, gatesDir);
const shown = site === undefined ? all : all.filter((s) => s.tenantId === site);
console.log(formatPreflight(shown));
process.exit(shown.every((s) => s.steps.every((x) => (step === undefined || x.step === step) && x.ready || (step !== undefined && x.step !== step))) ? 0 : 1);
