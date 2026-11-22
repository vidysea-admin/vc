"use strict";
// T-069 evidence script (maker's own run, not a product file and not a test).
// Sends anonymous chat turns to a LOCAL API the way the widget does (POST /v1/public/chat/turns with the partner page
// key) and prints one JSON line per question: HTTP status, time, state, number of claims and sources, source kinds and
// the length of the message. It never prints the page key, the reply text or any source text.
// usage: node route-turn-probe.cjs <apiBase> <demo page html holding data-vc-key> <page origin> "<question>" ["<question>" ...]
const fs = require("node:fs");

(async () => {
  const [base, page, origin, ...questions] = process.argv.slice(2);
  const m = fs.readFileSync(page, "utf8").match(/data-vc-key\s*=\s*"([^"]+)"/);
  if (!m) {
    console.log(JSON.stringify({ error: "no data-vc-key in the demo page" }));
    return;
  }
  for (const text of questions) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 90000);
    const started = Date.now();
    try {
      const res = await fetch(base.replace(/\/+$/, "") + "/v1/public/chat/turns", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", "X-VC-Key": m[1], origin },
        body: JSON.stringify({ text }),
        signal: ctl.signal,
      });
      let body = null;
      try {
        body = await res.json();
      } catch {
        /* not json */
      }
      const sources = body && Array.isArray(body.sources) ? body.sources : [];
      console.log(
        JSON.stringify({
          question: text,
          http: res.status,
          ms: Date.now() - started,
          state: body ? body.state : null,
          claims: body && Array.isArray(body.claims) ? body.claims.length : null,
          unverifiedClaims: body && Array.isArray(body.claims) ? body.claims.filter((c) => c && c.unverified).length : null,
          sources: sources.length,
          sourceKinds: [...new Set(sources.map((s) => (s && (s.kind || s.sourceKind)) || "?"))],
          messageChars: body && typeof body.message === "string" ? body.message.length : null,
          errorCode: res.status >= 400 && body ? body.error || body.code || null : null,
        }),
      );
    } catch (e) {
      console.log(JSON.stringify({ question: text, noAnswer: (e && e.cause && e.cause.code) || (e && e.name) || "error", ms: Date.now() - started }));
    } finally {
      clearTimeout(timer);
    }
  }
})();
