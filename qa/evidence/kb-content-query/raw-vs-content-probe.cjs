"use strict";
// Read-only probe: GET /search on the knowledge base for a few general questions, in two forms
// (the raw question, and content words only). Prints status, time, hit count and score counts ONLY.
// Never prints the server address, the key, or any hit text. Run: node --env-file=d:/vc/.env <this file>
const fs = require("node:fs");
const path = require("node:path");

const base = process.env.VC_KB_BASE_URL;
const keyName = process.env.VC_KB_ANON_API_KEY ? "VC_KB_ANON_API_KEY" : "VC_KB_API_KEY";
const key = process.env[keyName];
if (!base || !key) { console.log("settings missing (base set: " + Boolean(base) + ", key set: " + Boolean(key) + ")"); process.exit(2); }

const STOP = new Set("a an the is are was were be been am do does did can could should would will shall may might must i me my we our you your he she it its they them their this that these those what which who whom whose when where why how of in on at to for from by with about into over after before and or but if then than so as not no yes any some best good there here have has had get got".split(" "));
const tokens = (q) => q.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
const content = (q) => { const t = tokens(q).filter((w) => !STOP.has(w)); return t.length ? t.join(" ") : q; };

const QUESTIONS = [
  ["q1", "What are the fees for MBBS in India?"],
  ["q2", "Which countries are best for studying computer science?"],
  ["q3", "How do I apply for a scholarship in the UK?"],
  ["q4", "What is the eligibility for engineering admission in Germany?"],
  ["q5", "What are the visa requirements for studying in Canada?"],
  ["q6", "What can I do after a BSc in biology?"],
  ["off", "How do I bake a chocolate cake at home?"],
];
const TIMEOUT_MS = 20000;

async function one(label, form, q) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const row = { label, form, queryTokens: tokens(q).length };
  try {
    const res = await fetch(base.replace(/\/+$/, "") + "/search?q=" + encodeURIComponent(q) + "&k=5", { headers: { accept: "application/json", authorization: "Bearer " + key }, signal: controller.signal });
    row.status = res.status;
    const body = await res.json().catch(() => undefined);
    const hits = body && Array.isArray(body.hits) ? body.hits : [];
    const scores = hits.map((h) => (h && typeof h.score === "number" ? h.score : NaN)).filter((s) => !Number.isNaN(s));
    row.hits = hits.length;
    row.top = scores.length ? Math.round(Math.max(...scores) * 1000) / 1000 : null;
    row.scores = scores.map((s) => Math.round(s * 1000) / 1000);
    row.ge1 = scores.filter((s) => s >= 1).length;
    row.ge075 = scores.filter((s) => s >= 0.75).length;
    row.ge05 = scores.filter((s) => s >= 0.5).length;
  } catch (err) {
    row.error = err && err.name === "AbortError" ? "timeout" : "error:" + (err && (err.code || err.name) || "unknown");
  } finally {
    clearTimeout(timer);
    row.ms = Date.now() - started;
  }
  console.log(JSON.stringify(row));
  return row;
}

(async () => {
  console.log("key used: " + keyName + " (value not shown); timeout " + TIMEOUT_MS + " ms; k=5");
  const rows = [];
  for (const [label, q] of QUESTIONS) {
    rows.push(await one(label, "content", content(q)));
    rows.push(await one(label, "raw", q));
  }
  fs.writeFileSync(path.join(__dirname, "kb-score-probe.result.json"), JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
  console.log("done");
})();
