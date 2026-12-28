// 28 Dec (T-048): walks the fixed-text tables of the engine and fails when a Hindi or Hinglish line is missing,
// or a Devanagari text carries Latin words that are not on the allow-list (site, exam and degree names).
import test from "node:test";
import assert from "node:assert/strict";
import * as lang from "../src/student/lang.js";
import * as classify from "../src/student/classify.js";
import * as catalog from "../src/tools/catalog.js";

const LATIN_OK = new Set([
  "pathlynks", "vidysea", "vc", "ielts", "toefl", "pte", "gre", "gmat", "sat", "act", "cuet", "jee", "neet", "cgpa", "gpa", "cbse", "icse", "ib", "ap",
  "mba", "bba", "bca", "mca", "btech", "mtech", "bsc", "msc", "ba", "ma", "bcom", "mcom", "phd", "llb", "llm", "mbbs", "bds", "md", "ms", "be", "me",
  "pdf", "url", "id", "ok", "ai", "ui", "sop", "lor", "cv", "usd", "inr", "gbp", "eur", "aud", "cad", "nz", "uk", "usa", "uae", "mbti", "riasec",
  "google", "gmail", "whatsapp", "linkedin", "youtube", "kb", "tele", "manas", "x7", // Tele-MANAS 24x7 is the helpline's own name
]);
// Labels the sites themselves show in English: a Hindi text names them as the student will see them.
const SITE_LABELS = ["Combined Report", "Document Vault", "Know Yourself", "Career Quest", "SOP Checker", "University Finder", "Shortlisted", "Profile Building", "Subject Selection", "Got it", "What I remember",
  "Master of Information Technology", "UTS"]; // the official names on the university's own form
// Crisis lines are safety texts and stay as they are; the catalog tables quote official body and programme names (sources).
// STYLE_UNREAD and SITE_HELP_LEAD exist only for a Hindi or Hinglish turn, so they have no English line.
const EXEMPT = ["lang.CRISIS_MESSAGES", "lang.STYLE_UNREAD", "classify.SITE_HELP_LEAD", "catalog.FIGURES", "catalog.STAY_RULES", "catalog.WORK_RULES", "catalog.STUDY_BUDGETS", "catalog.SCHOLARSHIP_PAGES", "catalog.IRELAND_SCHOLARSHIPS"];
const LANGS = ["en", "hi", "hi-Latn"] as const;
const DEVA = /[\u0900-\u097F]/;

function latinWords(text: string): string[] {
  const clean = SITE_LABELS.reduce((t, label) => t.split(label).join(" "), text).replace(/\{[^}]*\}/g, " ").replace(/https?:\/\/\S+/g, " ").replace(/\/[a-z][a-z0-9\-/]*/g, " ");
  return (clean.match(/[A-Za-z][A-Za-z0-9]*/g) ?? []).filter(w => !LATIN_OK.has(w.toLowerCase()));
}

type Found = { path: string; node: Record<string, unknown> };
function walk(value: unknown, path: string, out: Found[], seen: Set<unknown>, depth = 0): void {
  if (!value || typeof value !== "object" || seen.has(value) || depth > 6) return;
  seen.add(value);
  const keys = Object.keys(value as object);
  if (keys.includes("hi") || keys.includes("hi-Latn")) {
    if (keys.every(k => (LANGS as readonly string[]).includes(k))) { out.push({ path, node: value as Record<string, unknown> }); return; }
  }
  for (const k of keys) walk((value as Record<string, unknown>)[k], `${path}.${k}`, out, seen, depth + 1);
}

function audit(): { missing: string[]; latin: string[]; deva: string[]; count: number } {
  const found: Found[] = [];
  const seen = new Set<unknown>();
  for (const [name, mod] of [["lang", lang], ["classify", classify], ["catalog", catalog]] as const) {
    for (const [k, v] of Object.entries(mod as Record<string, unknown>)) walk(v, `${name}.${k}`, found, seen);
  }
  const missing: string[] = [], latin: string[] = [], deva: string[] = [];
  for (const { path, node } of found) {
    if (EXEMPT.some(x => path.startsWith(x))) continue;
    if (LANGS.some(l => node[l] && typeof node[l] === "object")) {
      // Language first, structure below (arrays or objects): every language must have the same leaves.
      const leaves = (v: unknown, p: string): string[] => v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => leaves(x, `${p}.${k}`)) : [p];
      const all = new Set(LANGS.flatMap(l => leaves(node[l], "")));
      for (const l of LANGS) { const mine = new Set(leaves(node[l], "")); for (const x of all) if (!mine.has(x)) missing.push(`${path}.${l}${x}`); }
      continue;
    }
    for (const l of LANGS) {
      if (typeof node[l] !== "string" || !(node[l] as string).trim()) missing.push(`${path}.${l}`);
    }
    if (typeof node.hi === "string") {
      const bad = latinWords(node.hi);
      if (bad.length) latin.push(`${path}.hi: ${bad.join(",")}`);
    }
    if (typeof node["hi-Latn"] === "string" && DEVA.test(node["hi-Latn"] as string)) deva.push(`${path}.hi-Latn`);
  }
  return { missing, latin, deva, count: found.length };
}

test("every Hindi/Hinglish text table has all three languages", () => {
  const r = audit();
  assert.ok(r.count > 40, `walker saw only ${r.count} tables`);
  assert.deepEqual(r.missing, []);
});
test("Hindi texts hold no Latin words beyond the allow-list, Hinglish none in Devanagari", () => {
  const r = audit();
  assert.deepEqual(r.latin, []);
  assert.deepEqual(r.deva, []);
});

// 28 Dec repair: no Hindi or Hinglish fixed line names a gender for the student or the counsellor. Passive lines ("nahi ki ja sakti") agree with the thing and are fine.
test("fixed Hindi and Hinglish lines carry no gendered first-person or addressee form", async () => {
  const { readFileSync } = await import("node:fs");
  const root = new URL("../../../", import.meta.url);
  const files = ["packages/engine/src/student/lang.ts", "packages/engine/src/student/classify.ts", "packages/engine/src/student/graph.ts", "packages/engine/src/tools/catalog.ts", "packages/engine/src/tools/navigate.ts", "apps/widget/src/vc-widget.js"];
  const GENDERED = /चाहत[ाी]|(?:ता|ती)\s+(?:हूँ|हूं)|(?:रहा|रही)\s+(?:हूँ|हूं)|सकत[ाी]\s+(?:हूँ|हूं)|(?:गया|गई|गयी)\s+(?:हूँ|हूं)|\bchaht[ai]\b|\b(?:karta|karti|sakta|sakti|raha|rahi|gaya|gayi)\s+hoon\b|(?<!\b(?:ja|khul)\s)\b(?:sakta|sakti)\b(?!\s+hai)/iu;
  const found: string[] = [];
  for (const f of files) {
    readFileSync(new URL(f, root), "utf8").split("\n").forEach((line, i) => {
      if (/^\s*(?:\/\/|\*|\/\*)/.test(line)) return;
      for (const m of line.matchAll(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\\n]|\\.)*`/g)) {
        const t = m[0];
        if (/\(\?:|\\[bsdwpP]|\[\^/.test(t)) continue; // a pattern
        const words = t.split(/\s+/).length;
        if (words < 3 || (words >= 8 && !/[.?!।:;,]/.test(t))) continue; // one word of a list, or a word list the classifier reads: not a text
        if (GENDERED.test(t)) found.push(`${f}:${i + 1} ${t.slice(0, 80)}`);
      }
    });
  }
  assert.deepEqual(found, []);
});
