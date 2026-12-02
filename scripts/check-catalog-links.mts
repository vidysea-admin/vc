// Read-only link check for the product-first tool catalog. For each entry it GETs the public link on its site's host
// (Vidysea dev https://dev-new.vidysea.com, PathLynks https://preprodpathlynks.vidysea.com), follows redirects and prints id, status and final URL.
// A signed-in link that ends at a login page is only reported (LOGIN), not failed. No keys, no cookies, one GET per second.
// Run: node --import tsx scripts/check-catalog-links.mts   (exit 1 when a public link does not end 200 or a signed-in link is not 200/login)
import { TOOL_CATALOG, toolUrl } from "../packages/engine/src/tools/catalog.ts";

const LOGIN = /\/(?:sign[-_]?in|log[-_]?in|auth|signup|sign[-_]?up|register)(?:[/?#]|$)|[?&](?:screen|action)=(?:sign|log)/iu;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const bad: string[] = [];
let ok = 0, login = 0;
for (const t of TOOL_CATALOG) {
  const url = toolUrl(t);
  let line: string;
  let verdict: "ok" | "login" | "fail" = "fail";
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", headers: { "user-agent": "catalog-link-check/1.0", accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    await res.arrayBuffer().catch(() => undefined);
    const atLogin = LOGIN.test(res.url);
    verdict = res.status === 200 && !atLogin ? "ok" : t.auth === "signed-in" && atLogin ? "login" : "fail";
    line = `${t.id}\t${res.status}\t${res.url}${atLogin ? "\tLOGIN" : ""}${t.widgetMounted === false ? "\t(widget not mounted)" : ""}`;
  } catch (e) {
    line = `${t.id}\tERR\t${url}\t${(e as Error).name}`;
  }
  if (verdict === "ok") ok++; else if (verdict === "login") login++; else { failed++; bad.push(t.id); }
  console.log(line);
  await sleep(1000);
}
const unmounted = TOOL_CATALOG.filter((t) => t.widgetMounted === false).map((t) => t.id);
if (unmounted.length) console.warn(`\nWARNING: no chat widget on the live page yet, never offered (not a failure): ${unmounted.join(",")}`);
console.log(`\nchecked=${TOOL_CATALOG.length} ok=${ok} signed-in-login=${login} failed=${failed}${bad.length ? " (" + bad.join(",") + ")" : ""}`);
process.exit(failed > 0 ? 1 : 0);
