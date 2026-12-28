/**
 * 28 Dec (unit "map", freeze row 17, T-055): the platform map. ONE structure of both sites, built as a pure function over the reviewed
 * catalogue (`openableTools`, `toolUrl`, `PORTAL_READERS`), so there is no second list of pages. It adds only what the catalogue lacks: what a
 * page needs first (`NEEDS_FIRST`, below). "Leads to" is the catalogue's own `next` chain plus the inverse of `NEEDS_FIRST`.
 * The chat reads it for four questions about the platform: what can I do here, where do I find X, what should I do before X, and what is the
 * difference between X and Y. Text is fixed per language; every link comes from `toolUrl`, so none leaves the two approved hosts.
 * Hindi and Hinglish lines: not yet vetted by a Hindi speaker.
 */
import type { Source } from "@vc/schemas";
import { AFTER_SIGN_IN, HINDI_TOOL_NAMES, displayToolLabel, openableTools, pageForDataTool, platformOfPartner, renderToolLocation, toolSite, toolSource, toolUrl, type CatalogPlatform, type CatalogTool, type Lang } from "./catalog.js";
import { PORTAL_READERS } from "./portal-index.js";

export interface MapEntry {
  readonly id: string;
  /** The site whose page this is (the career pages a Vidysea tool lists live on PathLynks). */
  readonly site: CatalogPlatform;
  /** Who can open it: a guest, or only a signed-in student. */
  readonly auth: "guest" | "signed-in";
  readonly label: string;
  readonly purpose: Readonly<Record<Lang, string>>;
  readonly link: string;
  readonly url: string;
  /** Ids of the pages to use before this one. */
  readonly needsFirst: readonly string[];
  /** Ids of the pages that usually come next. */
  readonly leadsTo: readonly string[];
  /** The data tools (`PORTAL_READERS`) whose records this page shows. */
  readonly readers: readonly string[];
  readonly tool: CatalogTool;
}

/**
 * The one reviewed table: page id -> the pages to use first. Each line follows the purpose the page itself states in the catalogue
 * (an application is "for each shortlisted programme", offers come "from your applications", subject selection is "based on your career
 * categories", My Roadmap opens after the combined report). Nothing here is read from a student.
 */
const NEEDS_FIRST: Readonly<Record<string, readonly string[]>> = Object.freeze({
  applications: ["shortlist"],
  test_requirements: ["shortlist"],
  visa: ["applications"],
  page_offers: ["applications"],
  page_offer_comparison: ["page_offers"],
  // Source: the catalogue's own `next` chain (discover -> my_matches), not the text of the quiz page.
  my_matches: ["discover"],
  subject_selection: ["my_matches"],
  page_report: ["page_assessments"],
  my_roadmap: ["page_report"],
});

function build(): readonly MapEntry[] {
  const tools: CatalogTool[] = [];
  for (const platform of ["vidysea", "pathlynks"] as const) for (const t of openableTools(platform)) if (!tools.some((x) => x.id === t.id)) tools.push(t);
  const leads = new Map<string, string[]>();
  const lead = (from: string, to: string): void => { const l = leads.get(from) ?? []; if (!l.includes(to)) l.push(to); leads.set(from, l); };
  for (const t of tools) if (t.next) lead(t.id, t.next);
  for (const [id, before] of Object.entries(NEEDS_FIRST)) for (const b of before) lead(b, id);
  const readers = new Map<string, string[]>();
  for (const [tenant, names] of Object.entries(PORTAL_READERS)) for (const name of names) {
    const page = pageForDataTool(name, tenant);
    if (page) readers.set(page.id, [...(readers.get(page.id) ?? []), name]);
  }
  const here = new Set(tools.map((t) => t.id)); // a page without a widget is not in the map, so no chain points at it
  return Object.freeze(tools.map((t) => Object.freeze({
    id: t.id, site: toolSite(t), auth: t.auth, label: t.label,
    purpose: Object.freeze({ en: t.purpose, "hi-Latn": t.purposeHiLatn, hi: t.purposeHi }),
    link: t.link, url: toolUrl(t), needsFirst: Object.freeze([...(NEEDS_FIRST[t.id] ?? [])]), leadsTo: Object.freeze((leads.get(t.id) ?? []).filter((id) => here.has(id))),
    readers: Object.freeze(readers.get(t.id) ?? []), tool: t,
  })));
}
export const PLATFORM_MAP: readonly MapEntry[] = build();
const BY_ID: ReadonlyMap<string, MapEntry> = new Map(PLATFORM_MAP.map((e) => [e.id, e]));

/** The pages of one site, one entry per address (two catalogue ids may stand for the same page). */
export function mapEntries(site: CatalogPlatform): MapEntry[] {
  const seen = new Set<string>();
  return PLATFORM_MAP.filter((e) => e.site === site && !seen.has(e.url) && !!seen.add(e.url));
}

// ---- reading a question ----
export type MapQuestion =
  | { readonly kind: "here"; readonly site: CatalogPlatform }
  | { readonly kind: "where"; readonly id: string }
  | { readonly kind: "before"; readonly id: string }
  | { readonly kind: "diff"; readonly ids: readonly [string, string] };

const LEAD = String.raw`^\s*(?:(?:hi|hello|hey|ok|okay|so|and)[,!.\s]+)?(?:(?:please|pls|plz)\s+)?(?:(?:can|could)\s+you\s+(?:please\s+)?(?:tell\s+me\s+)?)?`;
const TAIL = String.raw`(?:\s+(?:please|pls|plz|bhai|yaar))?[\s?.!।]*$`;
const SITE_WORD = String.raw`(?:this\s+(?:site|website|platform|app)|vidysea|pathlynks)`;
const NAME = String.raw`((?:(?:the|my)\s+)?[^?.!,।]{2,50}?(?:\s+(?:page|pages|tool|tools|section|पेज))?)`;
const on = String.raw`(?:\s+(?:on|at|in)\s+${SITE_WORD})?`;
const HERE: readonly RegExp[] = [
  new RegExp(String.raw`${LEAD}what\s+(?:all\s+)?(?:can|could)\s+i\s+(?:do|use|see)\s+(?:here|on\s+${SITE_WORD})${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}what\s+(?:tools|pages|features|things)\s+(?:are\s+there|(?:does|do)\s+${SITE_WORD}\s+(?:have|offer))${on}${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}what\s+(?:does\s+(?:vidysea|pathlynks)\s+(?:offer|have)|is\s+(?:there\s+)?(?:available\s+)?on\s+${SITE_WORD})${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}(?:show|list)\s+(?:me\s+)?(?:all\s+)?(?:the\s+)?(?:tools|pages|features)${on}${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}(?:yahan|yaha|is\s+(?:site|website|platform)\s+(?:par|pe)|(?:vidysea|pathlynks)\s+(?:par|pe))\s+(?:(?:main|mai|mujhe)\s+)?kya[\s-]*kya\s+(?:(?:kar\s+sakta|kar\s+sakti)\s+(?:hoon|hu|hun)|hai|milta\s+hai|milega)${TAIL}`, "iu"),
  new RegExp(String.raw`^\s*(?:यहाँ|यहां|इस\s+(?:साइट|वेबसाइट|प्लेटफॉर्म)\s+पर|(?:Vidysea|PathLynks)\s+पर)\s+(?:मैं\s+)?क्या[\s-]*क्या\s+(?:कर\s+सकता\s+(?:हूँ|हूं)|कर\s+सकती\s+(?:हूँ|हूं)|है|मिलता\s+है)[\s?.!।]*$`, "iu"),
];
const BEFORE: readonly RegExp[] = [
  new RegExp(String.raw`${LEAD}what\s+(?:should|do|can|must)\s+i\s+(?:do|need|complete|finish|have|use|check)(?:\s+to\s+do)?(?:\s+first)?\s+before\s+(?:i\s+)?(?:(?:open|use|start|go\s+to|using|opening|starting|visiting)\s+)?${NAME}${on}${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}what\s+(?:comes|is\s+needed|do\s+i\s+need)\s+before\s+(?:(?:open|use|start|go\s+to|using|opening|starting)\s+)?${NAME}${on}${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}before\s+(?:i\s+)?(?:(?:open|use|start|go\s+to|using|opening|starting)\s+)?${NAME}${on},?\s+what\s+(?:should|do)\s+i\s+do${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}${NAME}\s+(?:se|ke)\s+pehle\s+kya\s+(?:karna\s+(?:hai|chahiye)|karu|karun|karoon|karein|kare)${TAIL}`, "iu"),
  new RegExp(String.raw`^\s*${NAME}\s+से\s+पहले\s+(?:मुझे\s+)?क्या\s+(?:करना\s+(?:है|चाहिए)|करूँ|करूं|करें)[\s?.!।]*$`, "iu"),
];
const WHERE: readonly RegExp[] = [
  new RegExp(String.raw`${LEAD}where\s+(?:is|are|can\s+i\s+(?:find|see|get|use|open)|do\s+i\s+(?:find|see|get|use|open)|to\s+find)\s+${NAME}${on}${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}${NAME}\s+(?:kahan|kaha|kidhar)\s+(?:(?:par|pe)\s+)?(?:hai|hain|milega|milegi|dekhu|dekhun)${TAIL}`, "iu"),
  new RegExp(String.raw`^\s*${NAME}\s+(?:कहाँ|कहां)\s+(?:है|हैं|मिलेगा|मिलेगी|देखूँ|देखूं)[\s?.!।]*$`, "iu"),
];
const TWO = String.raw`((?:(?:the|my)\s+)?[^?.!,।]{2,40}?)`;
const DIFF: readonly RegExp[] = [
  new RegExp(String.raw`${LEAD}(?:what\s+(?:is|'s|s)\s+the\s+|tell\s+me\s+the\s+|explain\s+the\s+)?difference\s+between\s+${TWO}\s+and\s+${NAME}${on}${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}how\s+(?:is|are|does)\s+${TWO}\s+(?:different\s+from|differ\s+from)\s+${NAME}${on}${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}${TWO}\s+(?:vs\.?|versus)\s+${NAME}${on}${TAIL}`, "iu"),
  new RegExp(String.raw`${LEAD}${TWO}\s+(?:aur|and)\s+${NAME}\s+(?:mein|me|main)\s+(?:kya\s+)?(?:fark|farq|difference|antar)\s+(?:hai|hota\s+hai)${TAIL}`, "iu"),
  new RegExp(String.raw`^\s*${TWO}\s+और\s+${NAME}\s+में\s+(?:क्या\s+)?(?:अंतर|फ़र्क|फर्क)\s+(?:है|होता\s+है)[\s?.!।]*$`, "iu"),
];

const plain = (s: string): string => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const MARKED = /(?<![\p{L}\p{M}])(?:my|page|pages|tool|tools|section|पेज)(?![\p{L}\p{M}])/iu;
const namesOf = (e: MapEntry): string[] => [...new Set([e.label, e.id.replace(/_/gu, " "), HINDI_TOOL_NAMES[e.id] ?? ""].filter(Boolean).map((n) => plain(n).replace(/^page /u, "")))];
/**
 * The entry a spoken name stands for. A name of one word ("visa", "documents", "scholarships") is also a general topic, so it names the page only
 * when the student says "my" or "page" with it (or the whole ask does: `askMarked`). The student's own site wins over the other.
 */
function resolve(raw: string, site: CatalogPlatform, askMarked: boolean): MapEntry | undefined {
  const marked = askMarked || MARKED.test(raw);
  const said = plain(raw).replace(/^the /u, "").replace(/ (?:pages?|tools?|section|पेज)$/u, "").replace(/ (?:on|at|in) (?:vidysea|pathlynks|this (?:site|website|platform|app))$/u, "");
  // "my matches" is a printed name; otherwise "my" only says whose it is.
  for (const name of [said, said.replace(/^my /u, "")]) {
    if (name === "" || (!name.includes(" ") && !marked)) continue;
    const hits = PLATFORM_MAP.filter((e) => namesOf(e).includes(name));
    const hit = hits.find((e) => e.site === site) ?? hits[0];
    if (hit) return hit;
  }
  return undefined;
}

/** The platform question a text asks on this partner's site, or undefined (then the normal route runs). */
export function mapQuestion(text: string, partner: string | undefined): MapQuestion | undefined {
  const platform = platformOfPartner(partner);
  const t = (text ?? "").normalize("NFC");
  if (!platform || t.length > 200) return undefined;
  if (HERE.some((re) => re.test(t))) return { kind: "here", site: /\bpathlynks\b|PathLynks/iu.test(t) && !/\bvidysea\b/iu.test(t) ? "pathlynks" : /\bvidysea\b/iu.test(t) && !/\bpathlynks\b/iu.test(t) ? "vidysea" : platform };
  const askMarked = /(?<![\p{L}\p{M}])(?:pages?|tools?|पेज)(?![\p{L}\p{M}])/iu.test(t);
  for (const re of DIFF) {
    const m = re.exec(t);
    if (!m) continue;
    const [a, b] = [resolve(m[1]!, platform, askMarked), resolve(m[2]!, platform, askMarked)];
    return a && b && a.url !== b.url ? { kind: "diff", ids: [a.id, b.id] } : undefined;
  }
  for (const [kind, res] of [["before", BEFORE], ["where", WHERE]] as const) for (const re of res) {
    const m = re.exec(t);
    const e = m ? resolve(m[1]!, platform, false) : undefined;
    if (e) return { kind, id: e.id };
  }
  return undefined;
}

// ---- the fixed answers ----
const SITE_NAME: Readonly<Record<CatalogPlatform, string>> = Object.freeze({ vidysea: "Vidysea", pathlynks: "PathLynks" });
const T = (en: string, hiLatn: string, hi: string): Readonly<Record<Lang, string>> => Object.freeze({ en, "hi-Latn": hiLatn, hi });
type Said = Readonly<Record<Lang, string>>;
const HEAD_GUEST = (s: string): Said => T(`On ${s} you can open these without signing in:`, `${s} par aap ye bina sign-in ke khol sakte hain:`, `${s} पर आप ये बिना साइन-इन के खोल सकते हैं:`);
const HEAD_SIGNED = (s: string): Said => T(`On ${s} you can use:`, `${s} par aap ye use kar sakte hain:`, `${s} पर आप ये इस्तेमाल कर सकते हैं:`);
const AFTER_LOGIN = (l: string): Said => T(`After you sign in you can also use: ${l}.`, `Sign-in ke baad aap ye bhi use kar sakte hain: ${l}.`, `साइन-इन के बाद आप ये भी इस्तेमाल कर सकते हैं: ${l}।`);
const ALSO = (s: string, l: string): Said => T(`Also on ${s}: ${l}.`, `${s} par ye bhi hain: ${l}.`, `${s} पर ये भी हैं: ${l}।`);
const BEFORE_HEAD = (l: string): Said => T(`Before ${l}, it helps to do this first:`, `${l} se pehle ye karna madad karta hai:`, `${l} से पहले यह करना मददगार है:`);
const THEN: Said = T("After that:", "Uske baad:", "उसके बाद:");
const FIRST_NONE = (l: string): Said => T(`I do not know of a step that has to come before ${l}. You can open it here:`, `${l} se pehle kisi zaroori step ki mujhe jaankari nahi hai. Aap ise yahan khol sakte hain:`, `${l} से पहले किसी ज़रूरी कदम की मुझे जानकारी नहीं है। आप इसे यहाँ खोल सकते हैं:`);
const DIFF_HEAD = (a: string, b: string): Said => T(`${a} and ${b} are two different pages:`, `${a} aur ${b} do alag pages hain:`, `${a} और ${b} दो अलग पेज हैं:`);
const MAX_LINKS = 4, MAX_NAMES = 3, SHORT = 72;
const MORE: Said = T("Ask me about any of these, or for more pages.", "In mein se kisi ke bare mein poochiye, ya aur pages ke liye kahiye.", "इनमें से किसी के बारे में पूछिए, या और पेजों के लिए कहिए।");
// Where a long purpose may end: before the next step in English, after the first verb in Hindi and Hinglish.
const CLAUSE = /^(?:.{12,}?(?=[.;:]\s|, (?:then|with|in|based)\b| (?:based on|to (?:see|find|get)|and (?:see|open|track|sort|get))\b)|.{18,}?(?:\b(?:dekhein|khojein|chunein|karein|dein|jaanchein|lagayein|paayein)\b|(?:देखें|खोजें|चुनें|करें|दें|जांचें|लगाएं|पाएं)(?![\u0900-\u097F])))/u;
/** A purpose as one short line: whole when it is short, else its first full clause. Never cut inside a phrase ("... programmes by"). */
export function shortPurpose(text: string): string {
  const whole = text.replace(/[.।]\s*$/u, "");
  return whole.length <= SHORT ? whole : CLAUSE.exec(whole)?.[0] ?? whole;
}

/** One page line: name, what it is for, the address, and "(after sign-in)" for a guest on a page that needs an account. */
function pageLine(e: MapEntry, lang: Lang, signedIn: boolean, here: CatalogPlatform, brief = false): string {
  const note = e.auth === "signed-in" && !signedIn ? " " + AFTER_SIGN_IN[lang] : "";
  const site = e.site === here ? "" : ` (${SITE_NAME[e.site]})`;
  return `${displayToolLabel(e.tool, lang)}: ${brief ? shortPurpose(e.purpose[lang]) : e.purpose[lang]} ${e.url}${note}${site}`;
}
const sources = (es: readonly MapEntry[]): Source[] => es.map((e) => toolSource(e.tool));

/** The fixed reply to a platform question. `partner` is the verified site the student is on. */
export function mapReply(q: MapQuestion, partner: string | undefined, signedIn: boolean, lang: Lang): { message: string; sources: Source[] } | undefined {
  const here = platformOfPartner(partner);
  if (!here) return undefined;
  if (q.kind === "where") {
    const e = BY_ID.get(q.id);
    return e && renderToolLocation(e.tool, lang, signedIn, here);
  }
  if (q.kind === "here") {
    const all = mapEntries(q.site), name = SITE_NAME[q.site];
    const open = (signedIn ? all : all.filter((e) => e.auth === "guest")).slice(0, MAX_LINKS);
    const rest = all.filter((e) => !open.includes(e)).slice(0, MAX_NAMES).map((e) => displayToolLabel(e.tool, lang)).join(", ");
    const lines = [open.length > 0 ? (signedIn ? HEAD_SIGNED(name) : HEAD_GUEST(name))[lang] : "", ...open.map((e) => pageLine(e, lang, signedIn, here, true)), rest === "" ? "" : (signedIn ? ALSO(name, rest) : AFTER_LOGIN(rest))[lang], MORE[lang]];
    return { message: lines.filter((l) => l !== "").join("\n"), sources: sources(open) };
  }
  if (q.kind === "before") {
    const e = BY_ID.get(q.id);
    if (!e) return undefined;
    const need = e.needsFirst.flatMap((id) => BY_ID.get(id) ?? []);
    const label = displayToolLabel(e.tool, lang);
    if (need.length === 0) return { message: [FIRST_NONE(label)[lang], pageLine(e, lang, signedIn, here)].join("\n"), sources: sources([e]) };
    return { message: [BEFORE_HEAD(label)[lang], ...need.map((n) => pageLine(n, lang, signedIn, here)), THEN[lang], pageLine(e, lang, signedIn, here)].join("\n"), sources: sources([...need, e]) };
  }
  const pair = q.ids.flatMap((id) => BY_ID.get(id) ?? []);
  if (pair.length !== 2) return undefined;
  return { message: [DIFF_HEAD(displayToolLabel(pair[0]!.tool, lang), displayToolLabel(pair[1]!.tool, lang))[lang], ...pair.map((e) => pageLine(e, lang, signedIn, here))].join("\n"), sources: sources(pair) };
}

// ---- the check against the sites' own route trees ----
/** The routes of a Next.js `app` folder, from the paths of its page files (relative, with "/"): route groups and parallel slots are not part of an address. */
export function nextRouteFiles(files: readonly string[]): string[] {
  const out: string[] = [];
  for (const f of files) {
    const parts = f.split("/");
    if (!/^page\.(?:tsx|jsx|ts|js)$/u.test(parts.pop() ?? "")) continue;
    const segs = parts.filter((p) => !/^\((?!\.)[^)]*\)$/u.test(p) && !p.startsWith("@"));
    out.push("/" + segs.join("/"));
  }
  return out;
}
function matchSegs(path: readonly string[], route: readonly string[]): boolean {
  if (route.length === 0) return path.length === 0;
  const [r, ...rest] = route;
  if (/^\[\[\.\.\.[^\]]+\]\]$/u.test(r!)) return true;
  if (/^\[\.\.\.[^\]]+\]$/u.test(r!)) return path.length > 0;
  if (path.length === 0) return false;
  return (/^\[[^\].]+\]$/u.test(r!) || r === path[0]) && matchSegs(path.slice(1), rest);
}
/** Does one address (a path, no query) have a page in this list of routes? */
export function routeMatches(path: string, routes: readonly string[]): boolean {
  const segs = path.split("?")[0]!.split("/").filter(Boolean);
  return routes.some((r) => matchSegs(segs, r.split("/").filter(Boolean)));
}
/** The paths with no page in the route tree (a page that has gone from the site). */
export function missingRoutes(paths: readonly string[], routes: readonly string[]): string[] {
  return paths.filter((p) => !routeMatches(p, routes));
}
