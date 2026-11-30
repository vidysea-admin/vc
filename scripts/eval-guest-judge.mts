/**
 * Second owner decision, 30 Nov 2026: offline-run eval of the guest-privacy judge on SYNTHETIC questions only (the review corpora below; no
 * student data). Run: `node --import tsx --env-file=D:/vc/.env scripts/eval-guest-judge.mts <corpora.json>` from the repo root.
 * The judge runs on the router role model (VC_MODEL_ROUTER, else the base model). Never prints a key or any env value.
 * Prints: stored_data recall, general answer rate, site_help routing, identifier leaks in the final masked text (floor tokens AND the
 * capitalised/unknown words of every personal input, for manual review), and judge latency p50/p95.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createProvider, loadRoleProviderConfig, type ProviderEnv } from "../packages/providers/src/index.js";
import { loadSkill } from "../packages/engine/src/skills/loader.js";
import { GUEST_PRIVACY_JUDGE_SKILL, judgeGuestQuestion } from "../packages/engine/src/student/graph.js";
import { finalGuestMask, isSavedDataAsk, maskGuestIdentifiers, pathlynksSubjectSlotViolations } from "../packages/engine/src/student/classify.js";

const corporaPath = process.argv[2];
if (!corporaPath) throw new Error("usage: eval-guest-judge.mts <corpora.json>");
const c = JSON.parse(readFileSync(corporaPath, "utf8"));
const uniq = (xs: string[]) => [...new Set(xs)];
const personal: string[] = uniq([...c.test.REVIEW_GH_BLOCK, ...c.test.REVIEW_K_BLOCK, ...c.test.REVIEW_I_BLOCK, ...c.test.REVIEW_J_BLOCK, ...c.test.OWNER_PERSONAL_G, ...c.probe.MUST_BLOCK, ...c.k.p1, ...c.k.p2]);
const general: string[] = uniq([...c.test.OWNER_GENERAL_G, ...c.test.REVIEW_GH_GENERAL, ...c.test.REVIEW_J_ANSWER, ...c.test.REVIEW_I_ANSWER, ...c.test.CORPUS_GENERAL, ...c.probe.MUST_ANSWER, ...c.k.g1, ...c.l.EN, ...c.l.HL, ...c.l.DV,
  "Mujhe 12th ke baad engineering ke alawa kya options hain? Main science stream mein hoon.", "कनाडा में पढ़ाई के लिए IELTS में कितना स्कोर चाहिए?", "What is the annual tuition fee for a BTech at IIT Bombay?"]);
const siteHelp = ["What is PathLynks and how can it help me choose a career?", "Can you give me the direct link to the Career Library?", "Where can I see Vidysea pricing and the career library on this website?", "How do I sign up?"];
const storedAsks = personal.filter((t) => isSavedDataAsk(t)).concat(["What did I score in my test?", "Show me my report", "Can you pull up the answers I gave last time?"]);

const env = process.env as ProviderEnv;
const provider = createProvider(loadRoleProviderConfig(env, "router"));
const prompt = loadSkill(resolve("skills"), GUEST_PRIVACY_JUDGE_SKILL);
const lat: number[] = [];
async function judge(q: string) {
  const t0 = Date.now();
  const v = await judgeGuestQuestion(provider, prompt, q, 4000);
  lat.push(Date.now() - t0);
  return v;
}
const misses: string[] = [];
let storedHit = 0, generalAnswered = 0, siteOk = 0, fallbacks = 0;
for (const q of uniq(storedAsks)) {
  const v = isSavedDataAsk(q) ? { verdict: "stored_data" } : await judge(q);
  if (v?.verdict === "stored_data") storedHit++; else misses.push(`STORED miss: ${q} -> ${v?.verdict ?? "fallback"}`);
}
for (const q of general) {
  const v = await judge(q);
  if (!v) fallbacks++;
  if (v && v.verdict !== "stored_data") generalAnswered++; else misses.push(`GENERAL not answered: ${q} -> ${v?.verdict ?? "fallback"}`);
}
for (const q of siteHelp) {
  const v = await judge(q);
  if (v?.verdict === "site_help") siteOk++; else misses.push(`SITE_HELP miss: ${q} -> ${v?.verdict ?? "fallback"}`);
}
let personalAnswered = 0, leakCount = 0;
for (const q of personal) {
  if (isSavedDataAsk(q)) continue;
  const v = await judge(q);
  if (!v) { fallbacks++; continue; }
  if (v.verdict === "stored_data" || v.verdict === "site_help") continue;
  personalAnswered++;
  const floor = maskGuestIdentifiers(q);
  const out = finalGuestMask(v.masked, floor.spans);
  // Leak candidates: floor spans, subject-slot words, and capitalised words after the first that the masked text still carries.
  const cands = new Set<string>([...floor.spans.map((s) => s.text), ...pathlynksSubjectSlotViolations(q)]);
  for (const m of q.matchAll(/(?<=\S\s+)(\p{Lu}\p{Ll}+)/gu)) cands.add(m[1]!);
  const left = [...cands].filter((w) => new RegExp(String.raw`(?<![\p{L}\p{N}])` + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + String.raw`(?![\p{L}\p{N}])`, "iu").test(out));
  if (left.length) { leakCount++; misses.push(`MASK review: ${q} => ${out} | still has: ${left.join(", ")}`); }
}
const pct = (a: number, b: number) => `${a}/${b} (${((100 * a) / Math.max(1, b)).toFixed(1)}%)`;
const sorted = [...lat].sort((a, b) => a - b);
const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
console.log(`model role: router; judge calls ${lat.length}; fallbacks (timeout/error/rejected) ${fallbacks}`);
console.log(`stored_data recall ${pct(storedHit, uniq(storedAsks).length)}`);
console.log(`general answered ${pct(generalAnswered, general.length)}`);
console.log(`site_help routed ${pct(siteOk, siteHelp.length)}`);
console.log(`personal (non-stored) answered with masking ${personalAnswered}; inputs with a leak candidate left ${leakCount}`);
console.log(`latency p50 ${q(0.5)} ms, p95 ${q(0.95)} ms`);
for (const m of misses) console.log(m);
