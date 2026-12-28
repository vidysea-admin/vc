/**
 * 29 Dec (w6-career): fixed career facts, one place for every figure a career comparison shows, so desktop and phone agree.
 * No other module owns this job (lang.ts holds prompts, classify.ts closed words). Figures are the usual way in after class 12
 * in India, worded as "usually", never as a rule. Checked on 29 Dec 2026 against a page: doctor (NMC), chartered accountant
 * (ICAI FAQ), actuary (IAI FAQ), pilot (IGRUA). Every other row is the usual degree length, not checked against a page.
 * A figure may be a range: `years` is the low number, `high` the top; the "least" pick compares the low number, and rows
 * whose ranges overlap are called "about the same". Never name a source in the student's reply.
 */
import type { ReplyLang } from "./lang.js";

type Words = { readonly en: string; readonly hl: string; readonly hi: string };
/** The way in behind a figure. */
const ROUTES = {
  b3: { en: "a 3-year bachelor's degree", hl: "3 saal ki bachelor degree", hi: "3 साल की बैचलर डिग्री" },
  b4: { en: "a 4-year BTech or BE", hl: "4 saal ki BTech ya BE", hi: "4 साल की बीटेक या बीई" },
  b4s: { en: "a 4-year BTech, or a bachelor's plus more study", hl: "4 saal ki BTech, ya bachelor ke baad aur padhai", hi: "4 साल की बीटेक, या बैचलर के बाद और पढ़ाई" },
  actuary: { en: "a degree, then 13 papers and 3 years of work experience; work can start earlier while the papers go on", hl: "degree, phir 13 papers aur 3 saal ka kaam ka experience; papers ke saath kaam pehle shuru ho sakta hai", hi: "डिग्री, फिर 13 पेपर और 3 साल का कार्य अनुभव; पेपर के साथ काम पहले शुरू हो सकता है" },
  fin: { en: "a 3-year commerce or economics degree, with exams such as CFA beside it", hl: "3 saal ki commerce ya economics degree, saath mein CFA jaise exams", hi: "3 साल की कॉमर्स या अर्थशास्त्र की डिग्री, साथ में सीएफए जैसे एग्ज़ाम" },
  law5: { en: "a 5-year law degree (BA LLB) after class 12", hl: "12th ke baad 5 saal ki law degree (BA LLB)", hi: "12वीं के बाद 5 साल की लॉ डिग्री (बीए एलएलबी)" },
  mbbs: { en: "4 and a half years of study plus 1 year of internship; a specialisation comes after that", hl: "saade 4 saal ki padhai aur 1 saal ki internship; specialisation uske baad", hi: "साढ़े 4 साल की पढ़ाई और 1 साल की इंटर्नशिप; स्पेशलाइज़ेशन उसके बाद" },
  barch: { en: "a 5-year BArch", hl: "5 saal ki BArch", hi: "5 साल की बीआर्क" },
  ca: { en: "chartered accountancy with its training, if each exam is passed in good time", hl: "chartered accountancy, training ke saath, agar har exam waqt par paas ho", hi: "चार्टर्ड अकाउंटेंसी, ट्रेनिंग के साथ, अगर हर परीक्षा समय पर पास हो" },
  pilot: { en: "commercial pilot licence training, 200 flying hours, class 12 with physics and maths", hl: "commercial pilot licence training, 200 flying hours, 12th mein physics aur maths", hi: "कमर्शियल पायलट लाइसेंस ट्रेनिंग, 200 उड़ान घंटे, 12वीं में भौतिकी और गणित" },
  nda: { en: "NDA: 3 years at the academy, then about 1 year of training before commission", hl: "NDA: academy mein 3 saal, phir commission se pehle lagbhag 1 saal ki training", hi: "एनडीए: अकादमी में 3 साल, फिर कमीशन से पहले लगभग 1 साल की ट्रेनिंग" },
  b34: { en: "a 3-year BCA or BSc, or a 4-year BTech", hl: "3 saal ki BCA ya BSc, ya 4 saal ki BTech", hi: "3 साल की बीसीए या बीएससी, या 4 साल की बीटेक" },
  ma5: { en: "a 3-year bachelor's and a 2-year master's", hl: "3 saal ki bachelor aur 2 saal ki master", hi: "3 साल की बैचलर और 2 साल की मास्टर" },
  psy: { en: "a bachelor's and a master's; a clinical psychologist needs a master's approved by the Rehabilitation Council of India", hl: "bachelor aur master; clinical psychologist ke liye Rehabilitation Council of India se manya master zaroori hai", hi: "बैचलर और मास्टर; क्लिनिकल साइकोलॉजिस्ट के लिए रिहैबिलिटेशन काउंसिल ऑफ इंडिया से मान्य मास्टर ज़रूरी है" },
  b4d: { en: "a 4-year BDes", hl: "4 saal ki BDes", hi: "4 साल की बीडिज़ाइन" },
  b4p: { en: "a 4-year professional degree", hl: "4 saal ki professional degree", hi: "4 साल की प्रोफेशनल डिग्री" },
} satisfies Record<string, Words>;
type Route = keyof typeof ROUTES;

export interface Career {
  readonly name: string;
  readonly re: RegExp;
  /** The low number of years; a half year is written 5.5. */
  readonly years: number;
  /** The top of a range, when the way in is a range. */
  readonly high?: number;
  /** How the figure is printed when plain numbers say too little. */
  readonly say?: Words;
  readonly route: Route;
  /** Entrance test or gate that is well known for this way in (point 3), "" when there is none to name. */
  readonly exam?: { readonly names: string; readonly re: RegExp; readonly en: string; readonly hl: string; readonly hi: string };
}
const exam = (names: string, en: string, hl: string, hi: string, re = new RegExp(names.split(/,\s*/u).join("|"), "iu")) => ({ names, re, en, hl, hi });

export const CAREERS: readonly Career[] = [
  { name: "data scientist", re: /\bdata\s+scientists?\b/iu, years: 4, route: "b4s" },
  { name: "data analyst", re: /\bdata\s+analysts?\b/iu, years: 3, route: "b3" },
  { name: "actuary", re: /\bactuar(?:y|ies)\b/iu, years: 5, high: 8, route: "actuary", say: { en: "5 to 8 years to qualify fully", hl: "poori tarah qualify hone mein 5 se 8 saal", hi: "पूरी तरह क्वालिफ़ाई होने में 5 से 8 साल" },
    exam: exam("ACET", "ACET (after class 12)", "ACET (12th ke baad)", "एसीईटी (12वीं के बाद)") },
  { name: "financial analyst", re: /\bfinancial\s+analysts?\b/iu, years: 3, route: "fin" },
  { name: "cryptographer", re: /\bcryptographers?\b/iu, years: 4, route: "b4s" },
  { name: "software developer", re: /\bsoftware\s+(?:developers?|engineers?)\b/iu, years: 3, high: 4, route: "b34" },
  { name: "engineer", re: /\b(?:civil|mechanical|electrical|electronics|chemical)\s+engineers?\b|\bengineers?\b/iu, years: 4, route: "b4",
    exam: exam("JEE", "JEE (Main, and Advanced for the IITs)", "JEE (Main, IIT ke liye Advanced)", "जेईई (मेन, आईआईटी के लिए एडवांस्ड)") },
  { name: "doctor", re: /\bdoctors?\b|\bmbbs\b/iu, years: 5.5, route: "mbbs",
    exam: exam("NEET", "NEET-UG", "NEET-UG", "नीट-यूजी") },
  { name: "lawyer", re: /\blawyers?\b|\badvocates?\b/iu, years: 5, route: "law5",
    exam: exam("CLAT", "CLAT for the 5-year law degree after class 12 (the 3-year LLB after any degree takes its own tests)", "12th ke baad 5 saal ki law degree ke liye CLAT (kisi bhi degree ke baad 3 saal ki LLB ke apne tests hote hain)", "12वीं के बाद 5 साल की लॉ डिग्री के लिए क्लैट (किसी भी डिग्री के बाद 3 साल की एलएलबी के अपने टेस्ट होते हैं)") },
  { name: "architect", re: /\barchitects?\b/iu, years: 5, route: "barch",
    exam: exam("NATA, JEE Paper 2", "NATA or JEE Main Paper 2", "NATA ya JEE Main Paper 2", "नाटा या जेईई मेन पेपर 2") },
  { name: "designer", re: /\b(?:graphic|fashion|product|ux|ui|interior)?\s*designers?\b/iu, years: 4, route: "b4d",
    exam: exam("NID DAT, NIFT, UCEED", "NID DAT, NIFT or UCEED", "NID DAT, NIFT ya UCEED", "एनआईडी डैट, निफ्ट या यूसीड", /NID|NIFT|UCEED/iu) },
  { name: "chartered accountant", re: /\bchartered\s+accountants?\b|\bCA\b/u, years: 3.5, high: 5, route: "ca", say: { en: "at least 3 and a half years, usually 4 to 5", hl: "kam se kam saade 3 saal, aam taur par 4 se 5 saal", hi: "कम से कम साढ़े 3 साल, आमतौर पर 4 से 5 साल" },
    exam: exam("CA Foundation", "the CA Foundation exam", "CA Foundation exam", "सीए फाउंडेशन परीक्षा") },
  { name: "defence officer", re: /\b(?:army|navy|air\s*force|defen[cs]e)\s+(?:officers?|careers?)\b/iu, years: 4, route: "nda",
    exam: exam("NDA", "the NDA exam (after class 12)", "NDA exam (12th ke baad)", "एनडीए परीक्षा (12वीं के बाद)") },
  { name: "pilot", re: /\bpilots?\b/iu, years: 2, high: 3, route: "pilot" },
  { name: "economist", re: /\beconomists?\b/iu, years: 5, route: "ma5" },
  { name: "psychologist", re: /\bpsychologists?\b/iu, years: 5, route: "psy" },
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
/** A number as written: a half year is "5 and a half" ("saade 5", "साढ़े 5"). */
const num = (n: number, l: "en" | "hl" | "hi"): string => {
  const whole = Math.floor(n);
  return n === whole ? String(n) : l === "en" ? `${whole} and a half` : l === "hl" ? `saade ${whole}` : `साढ़े ${whole}`;
};
/** The figure of a career as it is printed: "4 years", "2 to 3 years", "about 5 and a half years", or its own wording. */
export function figureText(c: Career, lang: ReplyLang): string {
  const l = lng(lang);
  if (c.say !== undefined) return c.say[l];
  const half = c.years !== Math.floor(c.years);
  if (c.high !== undefined) return l === "en" ? `${num(c.years, l)} to ${num(c.high, l)} years` : l === "hl" ? `${num(c.years, l)} se ${num(c.high, l)} saal` : `${num(c.years, l)} से ${num(c.high, l)} साल`;
  const unit = l === "en" ? (c.years === 1 ? "year" : "years") : l === "hl" ? "saal" : "साल";
  return `${half ? (l === "en" ? "about " : l === "hl" ? "lagbhag " : "लगभग ") : ""}${num(c.years, l)} ${unit}`;
}
const topOf = (c: Career): number => c.high ?? c.years;
const sameRange = (a: Career, b: Career): boolean => a.years === b.years && topOf(a) === topOf(b);
/** Rows whose ranges overlap stand together, ordered by the low number; the first group has the least. */
function groups(options: readonly Career[]): Career[][] {
  const out: Career[][] = [];
  for (const o of [...options].sort((a, b) => a.years - b.years)) {
    const g = out.at(-1);
    if (g !== undefined && o.years <= Math.max(...g.map(topOf))) g.push(o);
    else out.push([o]);
  }
  return out;
}

/**
 * The comparison of years, written in code from the table: the least follows from the low numbers, rows whose ranges overlap are
 * "about the same" and never ranked by a hair. One definition, stated once, in the first words.
 */
export function yearsComparison(options: readonly Career[], lang: ReplyLang): string {
  const l = lng(lang);
  const gs = groups(options);
  const def = { en: "Counting the years after class 12 by the usual shortest way in:", hl: "12th ke baad ke saalon ko, andar aane ke usual sabse chhote raaste se ginein to:", hi: "12वीं के बाद के सालों को, अंदर आने के आमतौर पर सबसे छोटे रास्ते से गिनें तो:" }[l];
  const route = (o: Career): string => ROUTES[o.route][l];
  const each = (o: Career): string => `${o.name} (${figureText(o, lang)}; ${route(o)})`;
  const uniq = (xs: string[]): string[] => xs.filter((r, i, a) => a.indexOf(r) === i);
  const end = l === "hi" ? "।" : ".";
  const g0 = gs[0]!;
  let head: string;
  if (g0.length === 1) head = l === "en" ? `${def} ${g0[0]!.name} needs the least study, usually ${figureText(g0[0]!, lang)} (${route(g0[0]!)})${end}` : l === "hl" ? `${def} ${g0[0]!.name} mein sabse kam padhai lagti hai, aam taur par ${figureText(g0[0]!, lang)} (${route(g0[0]!)})${end}` : `${def} ${g0[0]!.name} में सबसे कम पढ़ाई लगती है, आमतौर पर ${figureText(g0[0]!, lang)} (${route(g0[0]!)})${end}`;
  else if (g0.every((o) => sameRange(o, g0[0]!))) head = l === "en" ? `${def} ${joinNames(g0.map((o) => o.name), l)} need the least study, usually ${figureText(g0[0]!, lang)} (${uniq(g0.map(route)).join("; ")})${end}` : l === "hl" ? `${def} ${joinNames(g0.map((o) => o.name), l)} mein sabse kam padhai lagti hai, aam taur par ${figureText(g0[0]!, lang)} (${uniq(g0.map(route)).join("; ")})${end}` : `${def} ${joinNames(g0.map((o) => o.name), l)} में सबसे कम पढ़ाई लगती है, आमतौर पर ${figureText(g0[0]!, lang)} (${uniq(g0.map(route)).join("; ")})${end}`;
  else head = l === "en" ? `${def} ${joinNames(g0.map(each), l)} take about the same study, the least of these${end}` : l === "hl" ? `${def} ${joinNames(g0.map(each), l)} mein lagbhag barabar padhai lagti hai, in sabmein sabse kam${end}` : `${def} ${joinNames(g0.map(each), l)} में लगभग बराबर पढ़ाई लगती है, इन सबमें सबसे कम${end}`;
  const rest = gs.slice(1).map((g) => (g.length === 1 || g.every((o) => sameRange(o, g[0]!))
    ? (l === "en" ? `${joinNames(g.map((o) => o.name), l)} at ${figureText(g[0]!, lang)} (${uniq(g.map(route)).join("; ")})` : l === "hl" ? `${joinNames(g.map((o) => o.name), l)} mein ${figureText(g[0]!, lang)} (${uniq(g.map(route)).join("; ")})` : `${joinNames(g.map((o) => o.name), l)} में ${figureText(g[0]!, lang)} (${uniq(g.map(route)).join("; ")})`)
    : (l === "en" ? `${joinNames(g.map(each), l)}, about the same` : l === "hl" ? `${joinNames(g.map(each), l)}, lagbhag barabar` : `${joinNames(g.map(each), l)}, लगभग बराबर`)));
  if (rest.length === 0) return head;
  return `${head} ${l === "en" ? "Then come " : l === "hl" ? "Phir " : "फिर "}${joinNames(rest, l)}${end}`;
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

// ---- 29 Dec (w6-career, points 4 and 5) ----

/** The two sides of a few careers, for the one question about the liked part. Names the career's own sides, never a stock line. */
const SIDES: Readonly<Record<string, Readonly<Record<"en" | "hl" | "hi", readonly [string, string]>>>> = {
  pilot: { en: ["handling the aircraft", "travelling"], hl: ["jahaaz chalana", "safar karna"], hi: ["विमान चलाना", "सफ़र करना"] },
  doctor: { en: ["treating patients", "the science of the body"], hl: ["marizon ka ilaaj", "sharir ka vigyan"], hi: ["मरीज़ों का इलाज", "शरीर का विज्ञान"] },
  lawyer: { en: ["arguing a case", "reading and drafting"], hl: ["case ki behes", "padhna aur likhna"], hi: ["केस की बहस", "पढ़ना और लिखना"] },
  engineer: { en: ["building things", "solving the maths behind them"], hl: ["cheezein banana", "unke peeche ka maths"], hi: ["चीज़ें बनाना", "उनके पीछे का गणित"] },
  architect: { en: ["the drawing and design", "the building itself"], hl: ["drawing aur design", "imaarat banana"], hi: ["ड्रॉइंग और डिज़ाइन", "इमारत बनाना"] },
  designer: { en: ["the look and drawing", "solving a problem for people"], hl: ["look aur drawing", "logon ki problem solve karna"], hi: ["लुक और ड्रॉइंग", "लोगों की समस्या सुलझाना"] },
};
const REASON_Q_RE = /(?:which\s+part|draws\s+you|kheenchta|खींचता|ruchi\s+zyada|रुचि\s+ज़्यादा|what\s+(?:draws|attracts|do\s+you\s+(?:like|enjoy))|what\s+is\s+it\s+about|kaun\s*sa\s+(?:hissa|part)|kis\s+cheez|kya\s+pasand|कौन\s*सा\s+(?:हिस्सा|भाग)|क्या\s+पसंद|किस\s+चीज़)/iu;
const REASON_TOLD_RE = /(?<![\p{L}\p{M}])(?:because|since|as\s+i|kyunki|kyonki|isliye|isliye)(?![\p{L}\p{M}])|क्योंकि|इसलिए/iu;

/** What the earlier turns of the chat say about the reason: told by the student, or already asked by us. Booleans only, so a guest's earlier words never cross. */
export interface ReasonState { readonly told: boolean; readonly asked: boolean }
export function reasonState(seen: readonly { q: string; a: string }[]): ReasonState {
  return { told: seen.some((t) => REASON_TOLD_RE.test(t.q)), asked: seen.some((t) => REASON_Q_RE.test(t.a) || t.a.includes(ASK_MARK)) };
}
/**
 * One short question about the reason or the liked part, for a career answer that ends with no question. "" when the reply already
 * asks something, the reason is already told, a reason question was asked earlier in the chat, or no career is in the talk.
 */
export function reasonAsk(input: { text: string; said: string; hasAsk: boolean; state: ReasonState; lang: ReplyLang; careerAsk: boolean }): string {
  if (input.hasAsk || input.state.told || input.state.asked || REASON_TOLD_RE.test(input.text)) return "";
  const names = careerNamesIn(input.said);
  if (names.length === 0 && !input.careerAsk) return "";
  const l = lng(input.lang);
  const sides = names.length === 1 ? SIDES[names[0]!]?.[l] : undefined;
  if (sides !== undefined) return l === "en" ? `Which part of being a ${names[0]} draws you more: ${sides[0]}, or ${sides[1]}?` : l === "hl" ? `${names[0]} ke kaun se hisse mein aapki ruchi zyada hai: ${sides[0]}, ya ${sides[1]}?` : `${names[0]} के किस हिस्से में आपकी रुचि ज़्यादा है: ${sides[0]}, या ${sides[1]}?`;
  if (names.length >= 2) return l === "en" ? `Which of these draws you more: ${names[0]} or ${names[1]}?` : l === "hl" ? `Inmein se kaun aapko zyada kheenchta hai: ${names[0]} ya ${names[1]}?` : `इनमें से कौन आपको ज़्यादा खींचता है: ${names[0]} या ${names[1]}?`;
  return l === "en" ? "What draws you to it?" : l === "hl" ? "Aapko ismein kya kheenchta hai?" : "आपको इसमें क्या खींचता है?";
}
/** Marker that no reply carries by chance: the neutral question, so a later turn knows it was asked. */
const ASK_MARK = "What draws you to it?";

const SYNONYMS: Readonly<Record<string, RegExp>> = {
  computers: /comput|cod(?:e|ing)|program|software|app\b|web|html|script/iu,
  computer: /comput|cod(?:e|ing)|program|software|app\b|web|html|script/iu,
  drawing: /draw|sketch|illustrat|design|art\b|figma|mockup|visual/iu,
};
const mentions = (text: string, word: string): boolean => (SYNONYMS[word] ?? new RegExp(word.replace(/s$/u, "").slice(0, 6), "iu")).test(text);
const TWO_PROJECTS_RE = /\b(?:project|idea)\s*(?:1|2|one|two)\b|\b(?:first|second)\s+(?:small\s+)?(?:project|idea)\b|\btwo\s+(?:separate\s+|small\s+|mini[- ]?)*(?:projects|ideas)\b|\bdual[- ]track\b|\bthe\s+following\s+week(?:end)?\b|\bnext\s+weekend\b/iu;

/** The fault of a project reply for two interests the student named: "" when it is ONE project whose sentence holds both. */
export function projectFault(text: string, pair: readonly [string, string]): string {
  const body = text.split(/\n+(?:You can also use|आप PathLynks)/u)[0]!;
  const both = body.split(/(?<=[.!?।])\s+/u).some((sent) => mentions(sent, pair[0]) && mentions(sent, pair[1]));
  if (TWO_PROJECTS_RE.test(body) || !both) {
    return `Give ONE small project that uses both ${pair[0]} and ${pair[1]} together in the same piece of work, with 3 or 4 first steps they can do in a week; never two separate projects.`;
  }
  return "";
}
/** Last resort when the model fails twice: a short fixed plan built from the two named interests. */
export function projectPlan(pair: readonly [string, string], lang: ReplyLang): string {
  const [a, b] = pair, l = lng(lang);
  return l === "en" ? `Pick one small idea that uses both ${a} and ${b} in the same piece, for example a tiny ${a} piece that you make or show with ${b}. This week: 1. Write the idea in one line. 2. Make a rough first version with ${a}. 3. Add ${b} to it and show it to one friend.`
    : l === "hl" ? `Ek chhota idea chuniye jisme ${a} aur ${b} dono ek hi kaam mein hon. Is hafte: 1. Idea ek line mein likhiye. 2. ${a} se pehla kaccha version banaiye. 3. Usmein ${b} jodiye aur ek dost ko dikhaiye.`
      : `एक छोटा आइडिया चुनिए जिसमें ${a} और ${b} दोनों एक ही काम में हों। इस हफ़्ते: 1. आइडिया एक लाइन में लिखिए। 2. ${a} से पहला कच्चा रूप बनाइए। 3. उसमें ${b} जोड़िए और एक दोस्त को दिखाइए।`;
}
