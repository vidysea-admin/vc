/**
 * 29 Dec (w6-career): fixed career facts, one place for every figure a career comparison shows, so desktop and phone agree.
 * No other module owns this job (lang.ts holds prompts, classify.ts closed words). Figures are the usual way in after class 12
 * in India, worded as "usually", never as a rule. Each career is checked against public course lengths (UGC / NCISM-style
 * degree lengths, Bar Council, ICAI, IAI, DGCA); an unknown career is never given a figure here.
 */
import type { ReplyLang } from "./lang.js";

type Words = { readonly en: string; readonly hl: string; readonly hi: string };
/** The way in behind a figure. */
const ROUTES = {
  b3: { en: "a 3-year bachelor's degree", hl: "3 saal ki bachelor degree", hi: "3 साल की बैचलर डिग्री" },
  b4: { en: "a 4-year BTech or BE", hl: "4 saal ki BTech ya BE", hi: "4 साल की बीटेक या बीई" },
  b4s: { en: "a 4-year BTech, or a bachelor's plus more study", hl: "4 saal ki BTech, ya bachelor ke baad aur padhai", hi: "4 साल की बीटेक, या बैचलर के बाद और पढ़ाई" },
  actuary: { en: "a 3-year degree, then exams of the Institute of Actuaries of India while working", hl: "3 saal ki degree, phir kaam ke saath Institute of Actuaries of India ke exams", hi: "3 साल की डिग्री, फिर काम के साथ इंस्टीट्यूट ऑफ एक्चुअरीज़ ऑफ इंडिया के एग्ज़ाम" },
  fin: { en: "a 3-year commerce or economics degree, with exams such as CFA beside it", hl: "3 saal ki commerce ya economics degree, saath mein CFA jaise exams", hi: "3 साल की कॉमर्स या अर्थशास्त्र की डिग्री, साथ में सीएफए जैसे एग्ज़ाम" },
  law5: { en: "a 5-year law degree (BA LLB) after class 12", hl: "12th ke baad 5 saal ki law degree (BA LLB)", hi: "12वीं के बाद 5 साल की लॉ डिग्री (बीए एलएलबी)" },
  mbbs: { en: "MBBS, with its internship", hl: "MBBS, internship ke saath", hi: "एमबीबीएस, इंटर्नशिप के साथ" },
  barch: { en: "a 5-year BArch", hl: "5 saal ki BArch", hi: "5 साल की बीआर्क" },
  ca: { en: "chartered accountancy with its training", hl: "chartered accountancy, training ke saath", hi: "चार्टर्ड अकाउंटेंसी, ट्रेनिंग के साथ" },
  pilot: { en: "commercial pilot training", hl: "commercial pilot training", hi: "कमर्शियल पायलट ट्रेनिंग" },
  ma5: { en: "a 3-year bachelor's and a 2-year master's", hl: "3 saal ki bachelor aur 2 saal ki master", hi: "3 साल की बैचलर और 2 साल की मास्टर" },
  b4d: { en: "a 4-year BDes", hl: "4 saal ki BDes", hi: "4 साल की बीडिज़ाइन" },
  b4p: { en: "a 4-year professional degree", hl: "4 saal ki professional degree", hi: "4 साल की प्रोफेशनल डिग्री" },
} satisfies Record<string, Words>;
type Route = keyof typeof ROUTES;

interface Career {
  readonly name: string;
  readonly re: RegExp;
  readonly years: number;
  readonly route: Route;
  /** Entrance test or gate that is well known for this way in (point 3), "" when there is none to name. */
  readonly exam?: { readonly names: string; readonly re: RegExp; readonly en: string; readonly hl: string; readonly hi: string };
}
const exam = (names: string, en: string, hl: string, hi: string, re = new RegExp(names.split(/,\s*/u).join("|"), "iu")) => ({ names, re, en, hl, hi });

export const CAREERS: readonly Career[] = [
  { name: "data scientist", re: /\bdata\s+scientists?\b/iu, years: 4, route: "b4s" },
  { name: "data analyst", re: /\bdata\s+analysts?\b/iu, years: 3, route: "b3" },
  { name: "actuary", re: /\bactuar(?:y|ies)\b/iu, years: 3, route: "actuary" },
  { name: "financial analyst", re: /\bfinancial\s+analysts?\b/iu, years: 3, route: "fin" },
  { name: "cryptographer", re: /\bcryptographers?\b/iu, years: 4, route: "b4s" },
  { name: "software developer", re: /\bsoftware\s+(?:developers?|engineers?)\b/iu, years: 3, route: "b3" },
  { name: "engineer", re: /\b(?:civil|mechanical|electrical|electronics|chemical)\s+engineers?\b|\bengineers?\b/iu, years: 4, route: "b4",
    exam: exam("JEE", "JEE (Main, and Advanced for the IITs)", "JEE (Main, IIT ke liye Advanced)", "जेईई (मेन, आईआईटी के लिए एडवांस्ड)") },
  { name: "doctor", re: /\bdoctors?\b|\bmbbs\b/iu, years: 6, route: "mbbs",
    exam: exam("NEET", "NEET-UG", "NEET-UG", "नीट-यूजी") },
  { name: "lawyer", re: /\blawyers?\b|\badvocates?\b/iu, years: 5, route: "law5",
    exam: exam("CLAT", "CLAT for the 5-year law degree after class 12 (the 3-year LLB after any degree takes its own tests)", "12th ke baad 5 saal ki law degree ke liye CLAT (kisi bhi degree ke baad 3 saal ki LLB ke apne tests hote hain)", "12वीं के बाद 5 साल की लॉ डिग्री के लिए क्लैट (किसी भी डिग्री के बाद 3 साल की एलएलबी के अपने टेस्ट होते हैं)") },
  { name: "architect", re: /\barchitects?\b/iu, years: 5, route: "barch",
    exam: exam("NATA, JEE Paper 2", "NATA or JEE Main Paper 2", "NATA ya JEE Main Paper 2", "नाटा या जेईई मेन पेपर 2") },
  { name: "designer", re: /\b(?:graphic|fashion|product|ux|ui|interior)?\s*designers?\b/iu, years: 4, route: "b4d",
    exam: exam("NID, NIFT, UCEED", "NID, NIFT or UCEED", "NID, NIFT ya UCEED", "एनआईडी, निफ्ट या यूसीड") },
  { name: "chartered accountant", re: /\bchartered\s+accountants?\b|\bCA\b/u, years: 4, route: "ca",
    exam: exam("CA Foundation", "the CA Foundation exam", "CA Foundation exam", "सीए फाउंडेशन परीक्षा") },
  { name: "defence officer", re: /\b(?:army|navy|air\s*force|defen[cs]e)\s+(?:officers?|careers?)\b/iu, years: 3, route: "b3",
    exam: exam("NDA", "the NDA exam (after class 12)", "NDA exam (12th ke baad)", "एनडीए परीक्षा (12वीं के बाद)") },
  { name: "pilot", re: /\bpilots?\b/iu, years: 2, route: "pilot" },
  { name: "economist", re: /\beconomists?\b/iu, years: 5, route: "ma5" },
  { name: "psychologist", re: /\bpsychologists?\b/iu, years: 5, route: "ma5" },
  { name: "pharmacist", re: /\bpharmacists?\b/iu, years: 4, route: "b4p" },
  { name: "nurse", re: /\bnurses?\b/iu, years: 4, route: "b4p" },
  { name: "journalist", re: /\bjournalists?\b/iu, years: 3, route: "b3" },
  { name: "animator", re: /\banimators?\b/iu, years: 3, route: "b3" },
];

const careerOf = (text: string): Career | undefined => {
  const t = text.trim().replace(/\s+/gu, " ");
  return CAREERS.find((c) => c.name === t.toLowerCase()) ?? CAREERS.find((c) => new RegExp(`^(?:${c.re.source})$`, c.re.flags).test(t));
};

/** The careers of a text, once each, in the order they stand, by their full table names. */
export function careerNamesIn(text: string): string[] {
  const found: Array<{ at: number; end: number; name: string }> = [];
  for (const c of CAREERS) {
    // The plain "engineer" row must not claim the "software engineer" of its own row.
    const m = new RegExp(c.re.source, c.re.flags.replace("g", "")).exec(text);
    if (m !== null && !found.some((f) => m.index < f.end && f.at < m.index + m[0].length)) found.push({ at: m.index, end: m.index + m[0].length, name: c.name });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.name);
}

const lng = (lang: ReplyLang): "en" | "hl" | "hi" => (lang === "hi" ? "hi" : lang === "hi-Latn" ? "hl" : "en");
const FRAME_RE = /\(among ([^()]+)\)\s*$/u;

/** The carried options of a "which of these needs the least years" question, all known careers; undefined when one is unknown. */
export function knownYearsOptions(question: string): Career[] | undefined {
  const list = FRAME_RE.exec(question)?.[1];
  if (list === undefined || !list.includes(",")) return undefined;
  const opts = list.split(",").map((x) => careerOf(x));
  return opts.length >= 2 && opts.every((o): o is Career => o !== undefined) && new Set(opts.map((o) => o.name)).size === opts.length ? opts as Career[] : undefined;
}

const JOIN = { en: " and ", hl: " aur ", hi: " और " } as const;
const joinNames = (xs: readonly string[], l: "en" | "hl" | "hi"): string => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")}${JOIN[l]}${xs.at(-1)!}`);
const yearWord = (n: number, l: "en" | "hl" | "hi"): string => (l === "en" ? (n === 1 ? "1 year" : `${n} years`) : l === "hl" ? `${n} saal` : `${n} साल`);

/**
 * The comparison of years, written in code from the table: the smallest and the others follow from the figures, never from the model.
 * One definition, stated once, in the first words. A tie names every career with the smallest figure together.
 */
export function yearsComparison(options: readonly Career[], lang: ReplyLang): string {
  const l = lng(lang);
  const least = Math.min(...options.map((o) => o.years));
  const first = options.filter((o) => o.years === least);
  const rest = options.filter((o) => o.years !== least).sort((a, b) => a.years - b.years);
  const def = { en: "Counting the years after class 12 by the usual shortest way in:", hl: "12th ke baad ke saalon ko, andar aane ke usual sabse chhote raaste se ginein to:", hi: "12वीं के बाद के सालों को, अंदर आने के आमतौर पर सबसे छोटे रास्ते से गिनें तो:" }[l];
  const route = (o: Career): string => ROUTES[o.route][l];
  const head = l === "en"
    ? `${def} ${joinNames(first.map((o) => o.name), l)} ${first.length > 1 ? "need" : "needs"} the least study, usually ${yearWord(least, l)} (${first.map(route).filter((r, i, a) => a.indexOf(r) === i).join("; ")}).`
    : l === "hl"
      ? `${def} ${joinNames(first.map((o) => o.name), l)} mein sabse kam padhai lagti hai, aam taur par ${yearWord(least, l)} (${first.map(route).filter((r, i, a) => a.indexOf(r) === i).join("; ")}).`
      : `${def} ${joinNames(first.map((o) => o.name), l)} में सबसे कम पढ़ाई लगती है, आमतौर पर ${yearWord(least, l)} (${first.map(route).filter((r, i, a) => a.indexOf(r) === i).join("; ")})।`;
  if (rest.length === 0) return head;
  const tail = rest.map((o) => (l === "en" ? `${o.name} at ${yearWord(o.years, l)} (${route(o)})` : l === "hl" ? `${o.name} mein ${yearWord(o.years, l)} (${route(o)})` : `${o.name} में ${yearWord(o.years, l)} (${route(o)})`));
  return `${head} ${l === "en" ? "Then come " : l === "hl" ? "Phir " : "फिर "}${joinNames(tail, l)}${l === "hi" ? "।" : "."}`;
}

/**
 * A reply to a years question whose carried list holds only known careers is the code's own sentence (every career once, by its
 * full name, one figure each); any other question or list leaves the model text as it is.
 */
export function yearsReplyFixed(question: string, text: string, lang: ReplyLang): string {
  if (!/(?<![\p{L}\p{M}])(?:years?|long\w*|short\w*|duration|saal|time)(?![\p{L}\p{M}])|साल|समय/iu.test(question.replace(FRAME_RE, ""))) return text;
  const options = knownYearsOptions(question);
  return options === undefined ? text : yearsComparison(options, lang);
}

/** Filler that adds no fact: "..., sharing a strong foundation in logic". The clause goes, the rest of the sentence stays. */
const FILLER_RE = /[,;]?\s*(?:and\s+)?(?:(?:they|these(?:\s+\w+)?)\s+(?:all\s+)?share|sharing|which\s+share|all\s+sharing)\s+(?:a\s+|an\s+)?(?:strong|solid|common|deep|shared)\s+[^.!?]*?(?=[.!?]|$)/giu;
export function withoutCareerFiller(text: string): string {
  return text.replace(FILLER_RE, "").replace(/\s+([.!?])/gu, "$1").replace(/[ \t]{2,}/gu, " ");
}

/** The career a "how do I become ..." question asks about and its known entrance test, when there is one (point 3). */
export function entranceFor(question: string): Career | undefined {
  const own = question.replace(FRAME_RE, "");
  if (!/\b(?:become|becoming|how\s+to\s+be|how\s+do\s+i\s+be|career\s+as|banna|banne|banate|banta|kaise\s+bante|kaise\s+bante)\b|बनते|बनना|बनने|बनें|बनूं|कैसे\s+बन/iu.test(own)) {
    return undefined;
  }
  const found = careerNamesIn(own);
  if (found.length !== 1) return undefined;
  const c = CAREERS.find((x) => x.name === found[0]);
  return c?.exam === undefined ? undefined : c;
}
const HI_CAREER_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/वकील|एडवोकेट/u, "lawyer"], [/डॉक्टर|चिकित्सक/u, "doctor"], [/इंजीनियर/u, "engineer"], [/आर्किटेक्ट|वास्तुकार/u, "architect"], [/डिज़ाइनर|डिजाइनर/u, "designer"],
  [/चार्टर्ड\s+अकाउंटेंट|सीए/u, "chartered accountant"],
];
export function entranceCareer(question: string): Career | undefined {
  const direct = entranceFor(question);
  if (direct !== undefined) return direct;
  const own = question.replace(FRAME_RE, "");
  if (!/बनते|बनना|बनने|बनें|कैसे\s+बन|\bbanna\b|\bbanne\b|\bkaise\s+bante\b/iu.test(own)) return undefined;
  const hit = HI_CAREER_WORDS.find(([re]) => re.test(own));
  const c = hit === undefined ? undefined : CAREERS.find((x) => x.name === hit[1]);
  return c?.exam === undefined ? undefined : c;
}

/** One plain sentence naming the entrance test, added only when the reply does not name it already. */
export function withEntrance(question: string, text: string, lang: ReplyLang): string {
  const c = entranceCareer(question);
  if (c?.exam === undefined || c.exam.re.test(text)) return text;
  const l = lng(lang);
  const line = l === "en" ? `The usual entrance test for this is ${c.exam.en}.` : l === "hl" ? `Iske liye aam taur par entrance test hai ${c.exam.hl}.` : `इसके लिए आमतौर पर प्रवेश परीक्षा है ${c.exam.hi}।`;
  return `${text.trimEnd()} ${line}`;
}

/** One question that moves the student on, from the entrance test the reply named; "" when the question is no such ask. */
export function entranceAsk(question: string, lang: ReplyLang): string {
  const c = entranceCareer(question);
  if (c?.exam === undefined) return "";
  const l = lng(lang);
  return l === "en" ? `Would you like to know how to start preparing for ${c.exam.names.split(/,\s*/u)[0]}?`
    : l === "hl" ? `Kya aap jaanna chahenge ki ${c.exam.names.split(/,\s*/u)[0]} ki taiyaari kaise shuru karein?`
      : `क्या आप जानना चाहेंगे कि ${c.exam.hi.split(/[ (]/u)[0]} की तैयारी कैसे शुरू करें?`;
}
