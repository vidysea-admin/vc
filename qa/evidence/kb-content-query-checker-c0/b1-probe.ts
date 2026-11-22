// Checker c0 instrument for B1/B24.6: what leaves the process on /search. Own recording fetch over the REAL read client + REAL port.
import { readFileSync } from "node:fs";
import { createAnonymousKbClient, createKnowledgeBaseClient, resetKbBreakers } from "../../../mcp/university-kb/src/kb-client.js";
import { createStudentKbPort } from "../../../mcp/university-kb/src/source-kind.js";

const FIX = "d:/vc/.worktrees/kb-content-query/mcp/university-kb/kb-fixture/";
const searchBody = readFileSync(FIX + "search.json", "utf8");
const sourcesBody = readFileSync(FIX + "sources.json", "utf8");

type Seen = { path: string; params: string[]; q: string | null; method: string; bodyLen: number; headers: string[] };
function recorder() {
  const seen: Seen[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    seen.push({
      path: u.pathname,
      params: [...u.searchParams.keys()],
      q: u.searchParams.get("q"),
      method: init?.method ?? "GET",
      bodyLen: typeof init?.body === "string" ? init.body.length : 0,
      headers: Object.keys((init?.headers as Record<string, string>) ?? {}).map((h) => h.toLowerCase()),
    });
    const body = u.pathname === "/sources" ? sourcesBody : u.pathname === "/search" ? searchBody : "{}";
    return new Response(body, { status: u.pathname === "/route" ? 404 : 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { seen, fetchImpl };
}

const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{M}\p{N}]/u.test(c);
/** independent check: every q token is found, in order, as a whole token of the typed text (case-insensitive, curly apostrophes folded) */
function subsetInOrder(typed: string, q: string): { ok: boolean; bad?: string } {
  const lower = typed.toLowerCase().replace(/’/g, "'");
  let pos = 0;
  for (const t of q.split(" ")) {
    let found = -1;
    let from = pos;
    for (;;) {
      const i = lower.indexOf(t, from);
      if (i < 0) break;
      const before = lower[i - 1];
      const after = lower[i + t.length];
      if (!isWordChar(before) && !isWordChar(after)) {
        found = i;
        break;
      }
      from = i + 1;
    }
    if (found < 0) return { ok: false, bad: t };
    pos = found + t.length;
  }
  return { ok: true };
}

const long = Array.from({ length: 400 }, (_, i) => (i % 5 === 0 ? "What" : i % 5 === 1 ? "is" : i % 5 === 2 ? `scholarship${i}` : i % 5 === 3 ? "for" : "Canada")).join(" ");
const CASES: [string, string][] = [
  ["ordinary", "What are the fees for MBBS in India?"],
  ["ordinary2", "Which countries are best for studying computer science?"],
  ["punct-only", "?!..."],
  ["punct-only2", "???"],
  ["filler-only", "What is it?"],
  ["filler-only2", "How do I do the?"],
  ["straight-apos", "What's the UK's fee?"],
  ["curly-apos", "What’s the UK’s fee?"],
  ["curly-apos2", "I don’t know which course is good"],
  ["number", "Top 10 colleges"],
  ["number2", "Colleges under 5 lakh fees"],
  ["mixed-case", "WhAt Are The FEES For mBbS In IndIA?"],
  ["upper", "SCHOLARSHIPS IN GERMANY"],
  ["long", long],
  ["devanagari", "भारत में एमबीबीएस की फीस क्या है?"],
  ["devanagari-danda", "जर्मनी में छात्रवृत्ति कैसे मिलती है।"],
  ["hinglish", "MBBS ki fees kitni hai India mein?"],
  ["hinglish2", "Canada jaane ke liye IELTS score kitna chahiye?"],
  ["email", "Send fees for MBBS to asha.k@example.com please"],
  ["phone", "Call me on +91-98765-43210 about Canada visa"],
  ["hyphen", "What is the cost-of-living in Germany?"],
  ["slash", "Is the UK/USA better for MS and/or MBA?"],
  ["lead-trail-spaces", "   What are the fees for MBBS in India?   "],
  ["tabs-newlines", "\tWhat are\tthe fees\nfor MBBS\r\nin India?\n"],
  ["filler-only-padded", "  What is it?\n"],
  ["whitespace-only", "   \n\t "],
  ["empty", ""],
  ["acronym-IT", "Which IT courses are good in India?"],
  ["acronym-BE", "Can I do BE in Germany?"],
  ["May-intake", "May intake in Canada"],
  ["one-content-word", "What about fees?"],
  ["one-content-word2", "Tell me about visas"],
  ["lets", "Let's talk about scholarships"],
  ["emoji", "fees 😀 for Canada 🍁"],
  ["emoji-only", "😀"],
  ["zwj", "भारत\u200d में फीस"],
  ["plural-possessive", "What are the students' visa rules?"],
  ["quote-wrapped", "\"MBBS fees\" (India)"],
  ["only-apostrophe-s", "'s"],
];

async function main() {
  resetKbBreakers();
  const rows: unknown[] = [];
  for (const mode of ["anonymous", "signed-in"] as const) {
    for (const [name, text] of CASES) {
      resetKbBreakers();
      const { seen, fetchImpl } = recorder();
      const opts = { baseUrl: "http://kb.invalid", apiKey: "k", fetchImpl };
      const client = mode === "anonymous" ? createAnonymousKbClient(opts) : createKnowledgeBaseClient(opts);
      const port = createStudentKbPort({ client, routeEnabled: false });
      const r = await port.searchKb(text);
      const searches = seen.filter((s) => s.path === "/search");
      const q = searches[0]?.q ?? null;
      const unchanged = q === text;
      const sub = q === null ? { ok: false, bad: "no-request" } : unchanged ? { ok: true } : subsetInOrder(text, q);
      rows.push({
        mode, name, status: r.status, nSearch: searches.length, paths: [...new Set(seen.map((s) => s.path))],
        params: searches[0]?.params, headersOnSearch: searches[0]?.headers, q, qEmpty: q === null || q.trim() === "",
        sentUnchanged: unchanged, tokensSubsetInOrder: sub.ok, badToken: sub.bad, typedLen: text.length, qLen: q?.length,
      });
    }
  }
  for (const r of rows as any[]) {
    if (r.name === "long") { r.q = `<${r.qLen} chars>`; }
    console.log(JSON.stringify(r));
  }
}
main();
