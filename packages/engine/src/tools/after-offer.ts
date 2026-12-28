/**
 * 28 Dec 2026 (wave 4, unit "offer", freeze row 25): help after an offer arrives. Three asks:
 *  1. compare the offers the student told (fees, scholarship, deposit deadline, start, conditions, city, length) side by side, gaps shown as
 *     "not told yet", one question back about the most important gap, a leaning only with its reason;
 *  2. visa readiness for the chosen country: a plain checklist, each step done / missing / not known from what the student said;
 *  3. a short pre-departure list by time.
 * Facts come only from the official tables already in catalog.ts (funds figures, work rules, stay rules). Nothing is accepted, paid, sent or saved;
 * the offers are read from the student's own words in this talk and are never stored. The ask is read by a small floor (`afterOfferAsk`), the
 * rest is deterministic text with its sources.
 */
import type { Source } from "@vc/schemas";
import { catalogTool, FIGURES, figureLine, figureSource, STAY_RULES, toolSource, WORK_RULES, workSource, type CuratedFigure } from "./catalog.js";
import { KNOWN_UNIVERSITIES } from "../student/classify.js";
import { countriesInLocalized, type ReplyLang } from "../student/lang.js";

export type AfterOfferKind = "compare" | "visa" | "depart";
export interface AfterOfferReply { readonly kind: AfterOfferKind; readonly message: string; readonly sources: Source[] }
export interface AfterOfferTurn { readonly q: string; readonly a: string }

// ---- reading the student's words -------------------------------------------------------------------------------------------------------------
const OFFER_WORD = /\boffers?\b|offer[\s-]*letters?|\badmits?\b|\bacceptance\s+letters?\b|ऑफ़?र|प्रवेश\s*पत्र/iu;
const ACCEPT_ASK = /\baccept|\bchoose|\bpick\b|\bselect|\bdecide|\bbetter\b|\bcompare|\bwhich\b|\bkaun|\bkonsa|\bkaunsa|\bkon\s+sa|\bchun|\bbehtar|\blu(?:n|\b)|स्वीकार|चुन|कौन|तुलना|बेहतर/iu;
const ACCEPT_ONLY = /\baccept|\bconfirm\b|स्वीकार/iu;
const FEE_CUE = /\bfees?\b|\btuition\b|\bcost\b|\bkharch\w*|फ़?ीस|ट्यूशन/iu;
const SCHOLAR_CUE = /\bscholarships?\b|\bwaiver\b|\bstipend\b|\bgrant\b|स्कॉलरशिप|छात्रवृत्ति/iu;
const DEPOSIT_CUE = /\bdeposit\b|\bdeadline\b|\blast\s+date\b|\baccept(?:ance)?\s+by\b|\breply\s+by\b|\brespond\s+by\b|\badvance\b|जमा|आखिरी|अंतिम\s+तारीख/iu;
const START_CUE = /\bstart(?:s|ing)?\b|\bbegin\w*|\bintake\b|\bcommence\w*|\bsemester\b|\bsession\b|\bshuru\b|शुरू/iu;
const COND_CUE = /\bunconditional\b|\bconditional\b|\bconditions?\b|\bmust\b|\brequires?\b|\brequired\b|\bneeds?\s+to\b|शर्त/iu;
const CITY_CUE = /\b(?:city|campus|located|based)\s+(?:is\s+)?(?:in\s+|at\s+)?([A-Z][\p{L}-]+)|शहर\s+([A-Z][\p{L}-]+)/u;
const LENGTH_CUE = /\b(?:course|programme|program|degree|duration|masters?|bachelors?|msc|ms|mba)\b|कोर्स|पाठ्यक्रम/iu;
const NEGATION = /\bno\b|\bnot\b|\bwithout\b|\bnahi+n?\b|\bnhi\b|नहीं/iu;
const CUR = String.raw`(?:€|£|\$|₹|can\$|us\$|a\$|nz\$|rs\.?|inr|eur|gbp|usd|cad|aud|nzd|chf)`;
const AMOUNT = new RegExp(String.raw`${CUR}\s?\d[\d,.]*\d?\s?(?:k|lakhs?|lacs?|crores?|thousand|million)?(?![\p{L}\p{N}])|\d[\d,.]*\d?\s?(?:k|lakhs?|lacs?|crores?|thousand)?\s?(?:euros?|pounds?|dollars?|rupees?|rs\.?|inr|eur|gbp|usd|cad|aud|₹|€|£|लाख|यूरो|डॉलर|रुपये|पाउंड)(?![\p{L}])`, "giu");
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const DAY_DATE = new RegExp(String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}\b(?:\s+\d{4})?|\b${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?\b(?:,?\s+\d{4})?|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b`, "iu");
const MONTH_YEAR = new RegExp(String.raw`\b${MONTH}\s+\d{4}\b|\b(?:winter|summer|fall|autumn|spring)\s+(?:semester\s+|intake\s+|term\s+)?\d{4}\b|\b(?:winter|summer|fall|autumn|spring)\s+(?:semester|intake|term)\b|\b${MONTH}\s+(?:intake|batch)\b`, "iu");
const LEAD_STOP = new Set(["i", "i've", "i'm", "ive", "im", "which", "what", "should", "can", "could", "please", "hi", "hello", "hey", "mujhe", "mere", "meri", "main", "maine", "mera", "aur", "ab", "both", "is", "my", "the", "offers", "offer", "admission", "accept", "also", "now", "and", "or", "but", "so", "yes", "no", "am", "are", "do", "how", "kya", "ya", "if", "when", "where", "why", "pls", "ok", "okay", "thanks"]);
const NOT_A_NAME = /^(?:ielts|toefl|pte|gre|gmat|sat|act|visa|india|indian|euro|inr|mba|ms|msc|btech|mtech|phd|cs)$/iu;

const clausesOf = (text: string): string[] => (text.normalize("NFC").match(/[^.;!?\n।]+[.;!?\n।]?/gu) ?? []).map((c) => c.trim()).filter((c) => c !== "");
const statements = (text: string): string[] => clausesOf(text).filter((c) => !c.endsWith("?"));
const trimAmount = (a: string): string => a.trim().replace(/[.,]+$/u, "");

/** Capitalised runs of a clause ("TU Munich", "UCD", "University College Dublin"), without sentence-start words. */
function nameRuns(clause: string): string[] {
  const out: string[] = [];
  for (const m of clause.matchAll(/(?<![\p{L}\p{N}])[A-Z][\p{L}\p{N}.&'’-]*(?:\s+(?:(?:of|de|der|du|di|la|le)\s+)?[A-Z][\p{L}\p{N}.&'’-]*)*/gu)) {
    const words = m[0].split(/\s+/u);
    while (words.length > 0 && LEAD_STOP.has(words[0]!.toLowerCase().replace(/[.,]+$/u, ""))) words.shift();
    while (words.length > 0 && LEAD_STOP.has(words.at(-1)!.toLowerCase().replace(/[.,]+$/u, ""))) words.pop();
    const name = words.join(" ").replace(/[.,]+$/u, "");
    if (name.length < 2 || name.length > 50 || words.length > 6 || NOT_A_NAME.test(name)) continue;
    if (words.length === 1 && countriesInLocalized(name).length > 0) continue; // a country is not a university
    if (new RegExp(`^${MONTH}$`, "iu").test(name)) continue;
    out.push(name);
  }
  return out;
}

/** The universities a student told offers from: known names anywhere in an offer clause, and capitalised runs in it. */
export function offerNames(texts: readonly string[]): string[] {
  const seen = new Map<string, string>();
  const add = (n: string): void => {
    const key = n.toLowerCase();
    if (![...seen.keys()].some((k) => k === key || k.includes(key) || key.includes(k))) seen.set(key, n);
  };
  for (const text of texts) {
    for (const clause of clausesOf(text)) {
      if (!OFFER_WORD.test(clause)) continue;
      for (const [re] of KNOWN_UNIVERSITIES) { const g = new RegExp(re.source, re.flags.replace("g", "") + "g"); for (const m of clause.matchAll(g)) add(m[0]); }
      for (const n of nameRuns(clause)) add(n);
    }
  }
  return [...seen.values()];
}

export interface OfferFacts { name: string; fees?: string; scholarship?: string; deposit?: string; start?: string; conditions?: string; city?: string; length?: string; country?: string }
const FIELDS = ["fees", "scholarship", "deposit", "start", "conditions", "city", "length"] as const;
type Field = (typeof FIELDS)[number];

const amountsIn = (piece: string): { text: string; at: number }[] => [...piece.matchAll(AMOUNT)].map((m) => ({ text: trimAmount(m[0]), at: m.index ?? 0 }));
/** The amount nearest after the cue (else before it), exactly as typed. */
function amountNear(piece: string, cue: RegExp): string | undefined {
  const c = cue.exec(piece);
  if (!c) return undefined;
  const all = amountsIn(piece);
  return all.find((a) => a.at >= c.index)?.text ?? all.at(-1)?.text;
}

function factsOfPiece(piece: string): Partial<Record<Field, string>> {
  const out: Partial<Record<Field, string>> = {};
  const money = amountsIn(piece);
  const schol = SCHOLAR_CUE.test(piece);
  if (schol) out.scholarship = NEGATION.test(piece) && money.length === 0 ? "none" : amountNear(piece, SCHOLAR_CUE) ?? "yes";
  if (FEE_CUE.test(piece) && money.length > 0) {
    // "fees 18,000 with a 2,000 scholarship": the fee is the amount after its own cue, not the scholarship's.
    const f = amountNear(piece, FEE_CUE);
    if (f !== undefined && (!schol || f !== out.scholarship || money.length === 1)) out.fees = f;
  }
  if (DEPOSIT_CUE.test(piece)) { const d = DAY_DATE.exec(piece)?.[0]; if (d) out.deposit = d.trim(); }
  if (START_CUE.test(piece)) { const s = MONTH_YEAR.exec(piece)?.[0]; if (s) out.start = s.trim(); }
  if (COND_CUE.test(piece)) {
    if (/\bunconditional\b/iu.test(piece)) out.conditions = "none";
    else {
      const m = /(?:\bconditional(?:\s+(?:on|upon))?|\bconditions?(?:\s+(?:is|are))?|\bmust|\brequires?|\brequired|\bneeds?\s+to|शर्त)\s*[:\-]?\s*(.{3,70})$/iu.exec(piece);
      if (m) out.conditions = m[1]!.trim().replace(/[.,]+$/u, "");
    }
  }
  const city = CITY_CUE.exec(piece); if (city) out.city = (city[1] ?? city[2])!;
  const len = /(\d+(?:\.\d+)?)[\s-]*(years?|yrs?|months?|saal|साल|महीने?)/iu.exec(piece);
  if (len && LENGTH_CUE.test(piece) && !schol) out.length = `${len[1]} ${len[2]}`;
  return out;
}

/** Offers and what the student told about each, read from the student's own texts, oldest first: a later value replaces an earlier one. */
export function offersFrom(texts: readonly string[]): OfferFacts[] {
  const names = offerNames(texts);
  const offers = new Map<string, OfferFacts>(names.map((n) => [n, { name: n }]));
  const esc = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  // A later short form ("Leeds" for "University of Leeds") counts when it is the last word of one name only.
  const tails = new Map(names.map((n) => [n, n.split(/\s+/u).at(-1)!]));
  const alias = (n: string): string | undefined => { const t = tails.get(n)!; return t.length >= 4 && n.includes(" ") && !/^(?:university|college|institute|school|technology)$/iu.test(t) && [...tails.values()].filter((x) => x.toLowerCase() === t.toLowerCase()).length === 1 ? t : undefined; };
  const find = (piece: string): string[] => names.filter((n) => [n, alias(n)].some((x) => x !== undefined && new RegExp(`(?<![\\p{L}\\p{N}])${esc(x)}(?![\\p{L}\\p{N}])`, "iu").test(piece)));
  for (const text of texts) {
    let carried: string | undefined;
    for (const clause of statements(text)) {
      const pieces = clause.split(/,\s+|\band\b|\baur\b|\bwhile\b|\bbut\b|और|जबकि|लेकिन/iu).map((p) => p.trim()).filter((p) => p !== "");
      let last: string | undefined = find(clause).length === 1 ? find(clause)[0] : carried;
      for (const piece of pieces) {
        const here = find(piece);
        const owner = here.length === 1 ? here[0] : here.length === 0 ? last : undefined;
        if (here.length === 1) last = here[0];
        if (!owner) continue;
        const o = offers.get(owner)!;
        for (const [k, v] of Object.entries(factsOfPiece(piece))) (o as unknown as Record<string, string>)[k] = v;
      }
      carried = last;
    }
  }
  for (const o of offers.values()) o.country = offerCountry(o.name, texts);
  return [...offers.values()];
}

function offerCountry(name: string, texts: readonly string[]): string | undefined {
  for (const [re, c] of KNOWN_UNIVERSITIES) if (new RegExp(re.source, re.flags.replace("g", "")).test(name)) return c;
  const own = countriesInLocalized(name).filter((c) => c !== "india");
  if (own.length === 1) return own[0];
  for (const text of texts) for (const clause of statements(text)) if (clause.toLowerCase().includes(name.toLowerCase())) {
    const c = countriesInLocalized(clause).filter((x) => x !== "india");
    if (c.length === 1) return c[0];
  }
  return undefined;
}

// ---- the three asks ---------------------------------------------------------------------------------------------------------------------------
const VISA_WORD = /\bvisas?\b|\bvija\b|वीज़?ा|वीजा/iu;
const VISA_READY = /\bready\b|\breadiness\b|\bprepared?\b|\bchecklist\b|\bsteps?\b|\bdocuments?\b|\bprocess\b|\bset\b|\btayy?aar|\btaiyaar|तैयार|\bpreparation\b|\bkya\s+kya\b|क्या\s+क्या|\bwhat\s+do\s+i\s+need/iu;
const VISA_OTHER = /\bfees?\b|\bcharges?\b|\bcost\b|\bprocessing\b|\bhow\s+long\b|\bwhere\b|\bopen\b|\bpage\b|\btool\b|\binterview\b|\bpost[\s-]?study\b|\bafter\s+(?:my\s+)?(?:studies|graduation|study)\b|kahan|कहाँ|कहां|फीस|फ़ीस|\brejected?\b|\bwill\s+i\s+get\b|\bchances?\b/iu;
const DEPART_ASK = /\bpre[\s-]?departure\b|\bbefore\s+(?:i\s+)?(?:leave|leaving|fly|flying|going|depart\w*|travel\w*|move|moving)\b|\bpacking\b|\bwhat\s+(?:do|should)\s+i\s+(?:do|prepare|pack)\b.*\bbefore\b|(?:jaane|jane|nikalne|rawana\s+hone)\s+se\s+pehle|जाने\s+से\s+पहले|निकलने\s+से\s+पहले|रवाना|विदेश\s+जाने\s+से\s+पहले/iu;
const DEPART_OTHER = /\bwhere\b|\bopen\b|\bpage\b|\btool\b|kahan|कहाँ|कहां/iu;

/** Headings that say a compare table follows; the next turn finds them to know the student is still talking about the same offers. */
const LEAD: Readonly<Record<ReplyLang, string>> = {
  en: "Your offers side by side, as you told me:",
  "hi-Latn": "Aapke offers saath-saath, jaisa aapne bataya:",
  hi: "आपके ऑफ़र आमने-सामने, जैसा आपने बताया:",
};

/**
 * Which of the three asks this turn is, or undefined. A floor only: the word lists are small and the reply is text and sources, never an action.
 * `earlier` is the talk so far: a compare reply already given makes a turn that only adds a value to an offer a follow-up (checked by the caller).
 */
export function afterOfferAsk(text: string, earlierStudent: readonly string[]): AfterOfferKind | undefined {
  const t = text.normalize("NFC");
  if (t.length > 1200) return undefined;
  if (VISA_WORD.test(t) && VISA_READY.test(t) && !VISA_OTHER.test(t)) return "visa";
  if (DEPART_ASK.test(t) && !DEPART_OTHER.test(t)) return "depart";
  const all = [...earlierStudent, t];
  const told = offersFrom(all);
  if (told.length < 2) return undefined;
  if (OFFER_WORD.test(t) && ACCEPT_ASK.test(t)) return "compare";
  if (ACCEPT_ONLY.test(t) && earlierStudent.length > 0 && told.length >= 2) return "compare";
  return undefined;
}

type Text3 = Readonly<Record<ReplyLang, string>>;
const L = (en: string, latn: string, hi: string): Text3 => ({ en, "hi-Latn": latn, hi });
const FIELD_LABEL: Readonly<Record<Field | "country", Text3>> = {
  fees: L("Fees", "Fees", "फीस"), scholarship: L("Scholarship", "Scholarship", "स्कॉलरशिप"), deposit: L("Deposit / reply deadline", "Deposit / jawab ki tareekh", "जमा / जवाब की तारीख"),
  start: L("Start", "Shuruaat", "शुरुआत"), conditions: L("Conditions", "Shartein", "शर्तें"), city: L("City", "Shehar", "शहर"), length: L("Course length", "Course ki avadhi", "कोर्स की अवधि"),
  country: L("Country", "Desh", "देश"),
};
const NOT_TOLD = L("not told yet", "abhi bataya nahi", "अभी बताया नहीं");
const NO_SCHOLAR = L("none", "nahi", "नहीं");
const YES_SCHOLAR = L("yes, amount not told", "haan, amount nahi bataya", "हाँ, राशि नहीं बताई");
const NO_CONDITIONS = L("none (unconditional)", "koi nahi (unconditional)", "कोई नहीं (बिना शर्त)");
const ASK_FIELD: Readonly<Record<Field, Text3>> = {
  fees: L("What are the yearly fees for %s?", "%s ki saal ki fees kitni hai?", "%s की सालाना फीस कितनी है?"),
  scholarship: L("Is there a scholarship with %s, and how much?", "Kya %s ke saath scholarship hai, aur kitni?", "क्या %s के साथ स्कॉलरशिप है, और कितनी?"),
  deposit: L("By what date must you reply or pay a deposit for %s?", "%s ke liye kis tareekh tak jawab ya deposit dena hai?", "%s के लिए किस तारीख तक जवाब या डिपॉज़िट देना है?"),
  start: L("When does the course at %s start?", "%s ka course kab shuru hota hai?", "%s का कोर्स कब शुरू होता है?"),
  conditions: L("Does the offer from %s have any conditions?", "Kya %s ke offer mein koi shart hai?", "क्या %s के ऑफ़र में कोई शर्त है?"),
  city: L("Which city is %s in?", "%s kis shehar mein hai?", "%s किस शहर में है?"),
  length: L("How long is the course at %s?", "%s ka course kitna lamba hai?", "%s का कोर्स कितना लंबा है?"),
};
const PRIORITY: readonly Field[] = ["fees", "scholarship", "deposit", "start", "conditions", "length", "city"];
const COUNTRY_NAME: Readonly<Record<string, Text3>> = {
  germany: L("Germany", "Germany", "जर्मनी"), uk: L("the UK", "UK", "यूके"), canada: L("Canada", "Canada", "कनाडा"), ireland: L("Ireland", "Ireland", "आयरलैंड"),
  australia: L("Australia", "Australia", "ऑस्ट्रेलिया"), france: L("France", "France", "फ्रांस"), netherlands: L("the Netherlands", "Netherlands", "नीदरलैंड"),
  usa: L("the USA", "USA", "अमेरिका"), "new zealand": L("New Zealand", "New Zealand", "न्यूज़ीलैंड"),
};
const PREFIX: Readonly<Record<string, string>> = { germany: "de", uk: "uk", england: "uk", scotland: "uk", wales: "uk", canada: "ca", ireland: "ie", australia: "au", france: "fr", netherlands: "nl", usa: "us", "new zealand": "nz" };
const countryLabel = (c: string, lang: ReplyLang): string => COUNTRY_NAME[c]?.[lang] ?? c.replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase());

const fundsFigure = (c: string): CuratedFigure | undefined => {
  const p = PREFIX[c];
  return p === undefined ? undefined : FIGURES.find((f) => f.id === (p === "de" ? "de_blocked_account" : `${p}_living_funds`));
};
const workFigure = (c: string): CuratedFigure | undefined => WORK_RULES.find((f) => f.id === `${PREFIX[c]}_work_hours`);
const stayFigure = (c: string): CuratedFigure | undefined => STAY_RULES.find((f) => f.id === `${PREFIX[c]}_stay`);

const numberOf = (money: string): { cur: string; n: number } | undefined => {
  const m = /^(€|£|\$|₹|[a-z$]+\.?)?\s?(\d[\d,.]*)\s?(k|lakhs?|lacs?)?/iu.exec(money.toLowerCase());
  const tail = /(euros?|pounds?|dollars?|rupees?|eur|gbp|usd|inr|cad|aud)\s*$/iu.exec(money)?.[1]?.toLowerCase();
  if (!m) return undefined;
  const raw = Number(m[2]!.replace(/,/gu, ""));
  if (!Number.isFinite(raw)) return undefined;
  const mult = m[3] === "k" ? 1000 : m[3] ? 100000 : 1;
  const cur = (m[1] ?? tail ?? "").replace(/s$/u, "").replace(/\.$/u, "");
  return { cur: { euro: "€", eur: "€", pound: "£", gbp: "£", dollar: "$", usd: "$", rupee: "₹", inr: "₹", rs: "₹" }[cur] ?? cur, n: raw * mult };
};

function compareReply(offers: readonly OfferFacts[], lang: ReplyLang, signedIn: boolean): AfterOfferReply {
  const shown = offers.slice(0, 3);
  const cell = (o: OfferFacts, f: Field): string => {
    const v = o[f];
    if (v === undefined) return NOT_TOLD[lang];
    if (f === "scholarship") return v === "none" ? NO_SCHOLAR[lang] : v === "yes" ? YES_SCHOLAR[lang] : v;
    if (f === "conditions" && v === "none") return NO_CONDITIONS[lang];
    return v;
  };
  const row = (label: string, cells: readonly string[]): string => `${label} | ${cells.join(" | ")}`;
  const countries = shown.map((o) => (o.country ? countryLabel(o.country, lang) : NOT_TOLD[lang]));
  const table = [row("", shown.map((o) => o.name)), row(FIELD_LABEL.country[lang], countries), ...FIELDS.map((f) => row(FIELD_LABEL[f][lang], shown.map((o) => cell(o, f))))];
  // Work rules from the official tables, once per country; a country with none gets no line (nothing from memory).
  const sources: Source[] = [];
  const rules: string[] = [];
  for (const c of [...new Set(shown.map((o) => o.country).filter((x): x is string => x !== undefined))]) {
    const r = workFigure(c) ?? stayFigure(c);
    if (r) { rules.push(`${countryLabel(c, lang)}: ${r.lines[lang]}`); sources.push(workSource(r)); }
  }
  // The leaning: only when every offer has a fee in the same currency, and always with its reason and its limits.
  const nums = shown.map((o) => (o.fees ? numberOf(o.fees) : undefined));
  let lean = "";
  if (nums.every((n) => n !== undefined) && new Set(nums.map((n) => n!.cur)).size === 1 && new Set(nums.map((n) => n!.n)).size > 1) {
    const low = shown[nums.map((n) => n!.n).indexOf(Math.min(...nums.map((n) => n!.n)))]!;
    lean = { en: `From what you told me, ${low.name} has the lower fees (${low.fees}). That is only one thing; scholarship, city, work rules and your own plans matter too, and the choice is yours.`,
      "hi-Latn": `Aapne jo bataya uske hisaab se ${low.name} ki fees kam hain (${low.fees}). Yeh sirf ek baat hai; scholarship, shehar, kaam ke niyam aur aapki apni yojana bhi matter karti hain, aur faisla aapka hai.`,
      hi: `आपने जो बताया उसके हिसाब से ${low.name} की फीस कम है (${low.fees})। यह सिर्फ़ एक बात है; स्कॉलरशिप, शहर, काम के नियम और आपकी अपनी योजना भी मायने रखती हैं, और फैसला आपका है।` }[lang];
  } else {
    lean = { en: "I cannot lean either way yet: the fees are not told for every offer in the same money, and the choice is yours.",
      "hi-Latn": "Abhi main kisi taraf jhuk nahi sakta: har offer ki fees ek hi currency mein nahi bataayi gayi, aur faisla aapka hai.",
      hi: "अभी मैं किसी तरफ़ झुक नहीं सकता: हर ऑफ़र की फीस एक ही मुद्रा में नहीं बताई गई, और फैसला आपका है।" }[lang];
  }
  // One question back, about the most important gap.
  let ask = "";
  for (const f of PRIORITY) {
    const missing = shown.find((o) => o[f] === undefined);
    if (missing) { ask = ASK_FIELD[f][lang].replace("%s", missing.name); break; }
  }
  if (ask === "") ask = { en: "Which of these matters most to you: cost, city or the course itself?", "hi-Latn": "Inmein se aapke liye sabse zaroori kya hai: kharch, shehar ya course?", hi: "इनमें से आपके लिए सबसे ज़रूरी क्या है: खर्च, शहर या कोर्स?" }[lang];
  const extra = offers.length > 3 ? { en: `I show the first three of your ${offers.length} offers.`, "hi-Latn": `Main aapke ${offers.length} offers mein se pehle teen dikha raha hoon.`, hi: `मैं आपके ${offers.length} ऑफ़र में से पहले तीन दिखा रहा हूँ।` }[lang] : "";
  const rulesHead = rules.length > 0 ? { en: "Work rules for each country (official pages):", "hi-Latn": "Har desh ke kaam ke niyam (official pages):", hi: "हर देश के काम के नियम (आधिकारिक पेज):" }[lang] : "";
  const message = [LEAD[lang], table.join("\n"), extra, rules.length > 0 ? `${rulesHead}\n${rules.map((r) => `- ${r}`).join("\n")}` : "", lean, ask].filter((x) => x !== "").join("\n\n");
  void signedIn;
  return { kind: "compare", message, sources };
}

// ---- visa readiness --------------------------------------------------------------------------------------------------------------------------
type Status = "done" | "missing" | "unknown";
interface Step { readonly key: string; readonly cue: RegExp; readonly label: Text3; readonly score?: true }
const STEPS: readonly Step[] = [
  { key: "offer", cue: /\boffer[\s-]*letters?\b|\boffers?\b|\bcas\b|\bi-?20\b|\bcoe\b|\bloa\b|ऑफ़?र/iu, label: L("Offer or admission letter from the university", "University ka offer ya admission letter", "यूनिवर्सिटी का ऑफ़र या एडमिशन लेटर") },
  { key: "funds", cue: /\bfunds?\b|\bblocked\s+account\b|\bsperrkonto\b|\bbank\s+statements?\b|\bloan\b|\bsavings\b|\bgic\b|\bpaise\b|फंड|ब्लॉक्ड|लोन/iu, label: L("Proof of funds", "Funds ka proof", "फंड का सबूत") },
  { key: "insurance", cue: /\binsurance\b|\bbima\b|बीमा|इंश्योरेंस/iu, label: L("Health insurance", "Health insurance", "हेल्थ इंश्योरेंस") },
  { key: "english", cue: /\bielts\b|\btoefl\b|\bpte\b|\bduolingo\b|\benglish\s+test\b|आईईएलटीएस/iu, label: L("English test result", "English test ka result", "अंग्रेज़ी टेस्ट का नतीजा"), score: true },
  { key: "passport", cue: /\bpassport\b|पासपोर्ट/iu, label: L("Passport valid for the whole stay", "Passport poore stay tak valid", "पूरे प्रवास तक वैध पासपोर्ट") },
  { key: "appointment", cue: /\bappointments?\b|\bslots?\b|\bbiometrics?\b|\bvfs\b|\bembassy\b|अपॉइंटमेंट|एपॉइंटमेंट/iu, label: L("Visa appointment", "Visa appointment", "वीज़ा अपॉइंटमेंट") },
];
const NEG = /\bno\b|\bnot\b|\bdon'?t\b|\bhaven'?t\b|\bnot\s+yet\b|\bpending\b|\bneed\s+to\b|\bstill\b|\bnahi+n?\b|\bnhi\b|\bbaaki\b|\babhi\s+tak\b|नहीं|बाकी|अभी\s+तक/iu;
const POS = /\bhave\b|\bhas\b|\bgot\b|\breceived\b|\bready\b|\bdone\b|\bcompleted\b|\bbooked\b|\barranged\b|\bpaid\b|\bopened\b|\bsanctioned\b|\bvalid\b|\bhai\b|\bhain\b|\bmil\s+gaya\b|\bho\s+gaya\b|\btayy?aar\b|है|हैं|मिल\s+गया|हो\s+गया|तैयार|वैध/iu;

function stepStatus(step: Step, said: readonly string[], offerCount: number): Status {
  let status: Status = step.key === "offer" && offerCount > 0 ? "done" : "unknown";
  for (const text of said) for (const clause of statements(text)) {
    if (!step.cue.test(clause)) continue;
    if (NEG.test(clause)) status = "missing";
    else if (POS.test(clause) || (step.score && /\d(?:\.\d)?/u.test(clause))) status = "done";
  }
  return status;
}

const STATUS_WORD: Readonly<Record<Status, Text3>> = { done: L("done", "ho gaya", "हो गया"), missing: L("missing", "baaki hai", "बाकी है"), unknown: L("not known from what you told me", "aapke bataye se pata nahi", "आपके बताए से पता नहीं") };

/** One country from the text and the talk, else undefined (none or several). */
function chosenCountry(text: string, said: readonly string[], offers: readonly OfferFacts[]): string | undefined {
  const named = (s: string): string[] => countriesInLocalized(s).filter((c) => c !== "india");
  const now = named(text);
  if (now.length === 1) return now[0];
  if (now.length > 1) return undefined;
  const fromOffers = [...new Set(offers.map((o) => o.country).filter((c): c is string => c !== undefined))];
  if (fromOffers.length === 1) return fromOffers[0];
  const talk = [...new Set(said.flatMap(named))];
  return talk.length === 1 ? talk[0] : undefined;
}

function visaReply(country: string | undefined, said: readonly string[], offers: readonly OfferFacts[], lang: ReplyLang, signedIn: boolean): AfterOfferReply {
  const sources: Source[] = [];
  const head = country ? { en: `Visa checklist for ${countryLabel(country, lang)}, from what you told me:`, "hi-Latn": `${countryLabel(country, lang)} ke visa ki checklist, aapke bataye hue ke hisaab se:`, hi: `${countryLabel(country, lang)} के वीज़ा की चेकलिस्ट, आपके बताए के हिसाब से:` }[lang]
    : { en: "A visa checklist in plain steps, from what you told me:", "hi-Latn": "Visa ki checklist saaf steps mein, aapke bataye hue ke hisaab se:", hi: "वीज़ा की चेकलिस्ट सीधे चरणों में, आपके बताए के हिसाब से:" }[lang];
  const list = STEPS.map((s, i) => `${i + 1}. ${s.label[lang]}: ${STATUS_WORD[stepStatus(s, said, offers.length)][lang]}`).join("\n");
  const lines: string[] = [];
  const fig = country ? fundsFigure(country) : undefined;
  if (fig) { lines.push(figureLine(fig, lang)); sources.push(figureSource(fig)); }
  else if (country) lines.push({ en: `I have no checked visa figures for ${countryLabel(country, lang)}, so these are the general steps only. Please use that country's official immigration website for the exact papers and amounts.`,
    "hi-Latn": `${countryLabel(country, lang)} ke liye mere paas checked visa figures nahi hain, isliye yeh sirf general steps hain. Sahi papers aur amounts ke liye us desh ki official immigration website dekhiye.`,
    hi: `${countryLabel(country, lang)} के लिए मेरे पास जाँचे हुए वीज़ा आँकड़े नहीं हैं, इसलिए ये सिर्फ़ सामान्य चरण हैं। सही कागज़ों और राशि के लिए उस देश की आधिकारिक इमिग्रेशन वेबसाइट देखिए।` }[lang]);
  if (signedIn) { const t = catalogTool("visa_readiness"); if (t) sources.push(toolSource(t)); }
  const tail = { en: "This is a checklist, not a promise: only the embassy decides a visa.", "hi-Latn": "Yeh ek checklist hai, vaada nahi: visa ka faisla sirf embassy karti hai.", hi: "यह एक चेकलिस्ट है, वादा नहीं: वीज़ा का फैसला सिर्फ़ दूतावास करता है।" }[lang];
  const ask = country ? { en: "Which of the missing steps would you like to start with?", "hi-Latn": "Baaki steps mein se kis se shuru karna chahenge?", hi: "बाकी चरणों में से किससे शुरू करना चाहेंगे?" }[lang]
    : { en: "Which country is your offer from, so I can add its official figures?", "hi-Latn": "Aapka offer kis desh ka hai, taaki main uske official figures jodun?", hi: "आपका ऑफ़र किस देश का है, ताकि मैं उसके आधिकारिक आँकड़े जोड़ूँ?" }[lang];
  return { kind: "visa", message: [head, list, ...lines, tail, ask].join("\n\n"), sources };
}

// ---- pre-departure ---------------------------------------------------------------------------------------------------------------------------
const WHEN: Readonly<Record<"now" | "month" | "week", Text3>> = { now: L("Now", "Abhi", "अभी"), month: L("One month before", "Ek mahina pehle", "एक महीना पहले"), week: L("The last week", "Aakhri hafta", "आखिरी हफ्ता") };
const DEPART_ITEMS: Readonly<Record<"now" | "month" | "week", readonly Text3[]>> = {
  now: [
    L("Finish the visa steps and proof of funds.", "Visa ke steps aur funds ka proof poora kijiye.", "वीज़ा के चरण और फंड का सबूत पूरा कीजिए।"),
    L("Ask the university for its arrival and orientation dates.", "University se arrival aur orientation ki dates poochiye.", "यूनिवर्सिटी से आगमन और ओरिएंटेशन की तारीखें पूछिए।"),
    L("Plan where you will stay for the first weeks.", "Pehle kuch hafton ke rehne ka intezaam sochiye.", "पहले कुछ हफ्तों के रहने का इंतज़ाम सोचिए।"),
    L("Check what health insurance the university or country asks for.", "Dekhiye university ya desh kaun sa health insurance maangta hai.", "देखिए यूनिवर्सिटी या देश कौन सा हेल्थ इंश्योरेंस माँगता है।"),
  ],
  month: [
    L("Book your travel once your visa is in hand.", "Visa haath mein aane par travel book kijiye.", "वीज़ा हाथ में आने पर यात्रा बुक कीजिए।"),
    L("Sort out money for the first days: a card that works abroad, and tell your bank.", "Pehle dino ke paise ka intezaam: abroad chalne wala card, aur bank ko bataiye.", "पहले दिनों के पैसों का इंतज़ाम: विदेश में चलने वाला कार्ड, और बैंक को बताइए।"),
    L("Confirm your accommodation in writing.", "Apne rehne ki jagah likhit mein confirm kijiye.", "रहने की जगह लिखित में पक्की कीजिए।"),
    L("Plan a phone connection for arrival and check the plug type.", "Pahunchne par phone connection sochiye aur plug type dekhiye.", "पहुँचने पर फ़ोन कनेक्शन सोचिए और प्लग का प्रकार देखिए।"),
  ],
  week: [
    L("Keep originals of your papers, offer letter and visa in your hand luggage, with copies.", "Papers, offer letter aur visa ke originals hand luggage mein rakhiye, copies ke saath.", "कागज़ात, ऑफ़र लेटर और वीज़ा के ओरिजिनल हैंड लगेज में रखिए, कॉपी के साथ।"),
    L("Keep the arrival address and the university contact where you can read them offline.", "Arrival address aur university ka contact offline padhne layak rakhiye.", "पहुँचने का पता और यूनिवर्सिटी का संपर्क ऑफ़लाइन पढ़ने लायक रखिए।"),
    L("Carry your regular medicines with the prescription.", "Apni roz ki dawaiyan prescription ke saath rakhiye.", "अपनी रोज़ की दवाइयाँ पर्चे के साथ रखिए।"),
  ],
};

function departReply(country: string | undefined, lang: ReplyLang, signedIn: boolean): AfterOfferReply {
  const sources: Source[] = [];
  const head = country ? { en: `Before you leave for ${countryLabel(country, lang)}:`, "hi-Latn": `${countryLabel(country, lang)} jaane se pehle:`, hi: `${countryLabel(country, lang)} जाने से पहले:` }[lang]
    : { en: "Before you leave:", "hi-Latn": "Jaane se pehle:", hi: "जाने से पहले:" }[lang];
  const blocks = (["now", "month", "week"] as const).map((k) => `${WHEN[k][lang]}\n${DEPART_ITEMS[k].map((x) => `- ${x[lang]}`).join("\n")}`);
  const country_lines: string[] = [];
  if (country) {
    const fig = fundsFigure(country), work = workFigure(country), stay = stayFigure(country);
    if (fig) { country_lines.push(figureLine(fig, lang)); sources.push(figureSource(fig)); }
    if (work) { country_lines.push(work.lines[lang]); sources.push(workSource(work)); }
    else if (stay) { country_lines.push(stay.lines[lang]); sources.push(workSource(stay)); }
    if (country_lines.length === 0) country_lines.push({ en: `I have no checked facts for ${countryLabel(country, lang)}, so this list is general. Its official government site has the rest.`,
      "hi-Latn": `${countryLabel(country, lang)} ke liye mere paas checked facts nahi hain, isliye yeh list general hai. Baaki baatein us desh ki sarkari website par hain.`,
      hi: `${countryLabel(country, lang)} के लिए मेरे पास जाँचे हुए तथ्य नहीं हैं, इसलिए यह सूची सामान्य है। बाकी बातें उस देश की सरकारी वेबसाइट पर हैं।` }[lang]);
  }
  if (signedIn) { const t = catalogTool("page_predeparture"); if (t) sources.push(toolSource(t)); }
  const ask = country ? { en: "Which of these would you like to start with?", "hi-Latn": "Inmein se kis se shuru karna chahenge?", hi: "इनमें से किससे शुरू करना चाहेंगे?" }[lang]
    : { en: "Which country are you going to, so I can fit the list to it?", "hi-Latn": "Aap kis desh ja rahe hain, taaki main list usi ke hisaab se karun?", hi: "आप किस देश जा रहे हैं, ताकि मैं सूची उसी के हिसाब से करूँ?" }[lang];
  return { kind: "depart", message: [head, ...blocks, ...country_lines, ask].join("\n\n"), sources };
}

/**
 * The reply to an after-offer turn, or undefined. `earlier` is the talk so far (this chat only); `facts` are the student's remembered details
 * as "key: value" text, used only to mark checklist steps and never shown. A turn that only adds a value to an offer already compared is answered
 * again with the table filled in (the earlier reply names LEAD).
 */
export function afterOfferReply(text: string, earlier: readonly AfterOfferTurn[], lang: ReplyLang, opts: { signedIn: boolean; facts?: readonly string[] }): AfterOfferReply | undefined {
  const before = earlier.map((x) => x.q).filter((q) => q !== "");
  let kind = afterOfferAsk(text, before);
  const said = [...before, text, ...(opts.facts ?? [])];
  if (kind === undefined) {
    // A follow-up that fills a gap in offers already compared.
    const compared = earlier.slice(-4).some((x) => Object.values(LEAD).some((l) => x.a.includes(l)));
    if (compared && offersFrom(said).length >= 2 && JSON.stringify(offersFrom(said)) !== JSON.stringify(offersFrom([...before, ...(opts.facts ?? [])]))) kind = "compare";
  }
  if (kind === undefined) return undefined;
  const offers = offersFrom(said);
  if (kind === "compare") return compareReply(offers, lang, opts.signedIn);
  const country = chosenCountry(text, [...before], offers);
  return kind === "visa" ? visaReply(country, said, offers, lang, opts.signedIn) : departReply(country, lang, opts.signedIn);
}
