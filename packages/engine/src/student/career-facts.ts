/**
 * 29 Dec (w6-career): fixed career facts, one place for every figure a career comparison shows, so desktop and phone agree.
 * No other module owns this job (lang.ts holds prompts, classify.ts closed words). Figures are the usual way in after class 12
 * in India, worded as "usually", never as a rule. Checked on 29 Dec 2026 against a page: doctor (NMC), chartered accountant
 * (ICAI FAQ), actuary (IAI FAQ), pilot (IGRUA). Every other row is the usual degree length, not checked against a page.
 * A figure may be a range: `years` is the low number, `high` the top; the "least" pick compares the low number, and rows
 * whose ranges overlap are called "about the same". Never name a source in the student's reply.
 */
import { isNextStepAsk, LIKING_RE, ORDINAL_POSITIONS, TALK_OTHER_PERSON_RE, fieldOptionItems, pathlynksSubjectWords, personalMatter, fieldChoice, fieldHint, childWordIn } from "./classify.js";
import { distressAsk, sourceTurnUnsafe } from "./classify.js";
import { stressSignal, crisisGuard } from "../guards/crisis.js";
import { countriesInLocalized, type ReplyLang, HARD_LINE_RE } from "./lang.js";
import type { Source } from "@vc/schemas";

type Words = { readonly en: string; readonly hl: string; readonly hi: string };
/** The way in behind a figure. */
const ROUTES = {
  b3: { en: "a 3-year bachelor's degree", hl: "3 saal ki bachelor degree", hi: "3 साल की बैचलर डिग्री" },
  b4: { en: "a 4-year BTech or BE", hl: "4 saal ki BTech ya BE", hi: "4 साल की बीटेक या बीई" },
  b4s: { en: "a 4-year BTech, or a bachelor's plus more study", hl: "4 saal ki BTech, ya bachelor ke baad aur padhai", hi: "4 साल की बीटेक, या बैचलर के बाद और पढ़ाई" },
  actuary: { en: "a degree, then 13 papers and 3 years of work experience; work can start earlier while the papers go on", hl: "degree, phir 13 papers aur 3 saal ka kaam ka experience; papers ke saath kaam pehle shuru ho sakta hai", hi: "डिग्री, फिर 13 पेपर और 3 साल का कार्य अनुभव; पेपर के साथ काम पहले शुरू हो सकता है" },
  fin: { en: "a 3-year commerce or economics degree, with exams such as CFA beside it", hl: "3 saal ki commerce ya economics degree, saath mein CFA jaise exams", hi: "3 साल की कॉमर्स या अर्थशास्त्र की डिग्री, साथ में सीएफए जैसे एग्ज़ाम" },
  cfp: { en: "a 3-year bachelor's degree; the CFP certificate then needs its own exams and 1 to 3 years of work experience", hl: "3 saal ki bachelor degree; CFP certificate ke liye uske apne exams aur 1 se 3 saal ka kaam ka experience bhi chahiye", hi: "3 साल की बैचलर डिग्री; सीएफपी सर्टिफिकेट के लिए उसकी अपनी परीक्षाएं और 1 से 3 साल का कार्य अनुभव भी चाहिए" },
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
  readonly exam?: { readonly names: string; readonly re: RegExp; readonly en: string; readonly hl: string; readonly hi: string; /** A second plain sentence after the test (lawyer: the 3-year LLB has its own tests). */ readonly extra?: Words; /** The short exam name the question back uses (29 Dec w7 fix), never a word cut from the long text. */ readonly short: Words };
}
const exam = (names: string, en: string, hl: string, hi: string, short: Words, re = new RegExp(names.split(/,\s*/u).join("|"), "iu"), extra?: Words) => ({ names, re, en, hl, hi, short, ...(extra !== undefined ? { extra } : {}) });

export const CAREERS: readonly Career[] = [
  { name: "data scientist", re: /\bdata\s+scientists?\b/iu, years: 4, route: "b4s" },
  { name: "data analyst", re: /\bdata\s+analysts?\b/iu, years: 3, route: "b3" },
  { name: "actuary", re: /\bactuar(?:y|ies)\b/iu, years: 5, high: 8, route: "actuary", say: { en: "5 to 8 years to qualify fully", hl: "poori tarah qualify hone mein 5 se 8 saal", hi: "पूरी तरह क्वालिफ़ाई होने में 5 से 8 साल" },
    exam: exam("ACET", "ACET (after class 12)", "ACET (12th ke baad)", "एसीईटी (12वीं के बाद)", { en: "ACET", hl: "ACET", hi: "एसीईटी" }) },
  { name: "financial analyst", re: /\bfinancial\s+analysts?\b/iu, years: 3, route: "fin" },
  // 29 Dec (w11): the CFP conditions were read on the FPSB India pages (degree at certification, 1 year supervised or 3 years unsupervised work, its own exams).
  { name: "financial planner", re: /\bfinancial\s+planners?\b/iu, years: 3, route: "cfp" },
  { name: "cryptographer", re: /\bcryptographers?\b/iu, years: 4, route: "b4s" },
  { name: "software developer", re: /\bsoftware\s+(?:developers?|engineers?)\b/iu, years: 3, high: 4, route: "b34" },
  { name: "engineer", re: /\b(?:civil|mechanical|electrical|electronics|chemical)\s+engineers?\b|\bengineers?\b/iu, years: 4, route: "b4",
    exam: exam("JEE", "JEE (Main, and Advanced for the IITs)", "JEE (Main, IIT ke liye Advanced)", "जेईई मेन (आईआईटी के लिए जेईई एडवांस्ड भी)", { en: "JEE", hl: "JEE", hi: "जेईई" }) },
  { name: "doctor", re: /\bdoctors?\b|\bmbbs\b/iu, years: 5.5, route: "mbbs",
    exam: exam("NEET", "NEET-UG", "NEET-UG", "नीट-यूजी", { en: "NEET", hl: "NEET", hi: "नीट" }) },
  { name: "lawyer", re: /\blawyers?\b|\badvocates?\b/iu, years: 5, route: "law5",
    exam: exam("CLAT", "CLAT", "CLAT", "क्लैट", { en: "CLAT", hl: "CLAT", hi: "क्लैट" }, undefined, { en: "A 3-year LLB after any degree is also possible; it has its own entrance tests.", hl: "Kisi bhi degree ke baad 3 saal ki LLB bhi ho sakti hai; uske entrance tests alag hote hain.", hi: "किसी भी डिग्री के बाद 3 साल की एलएलबी भी की जा सकती है; उसकी प्रवेश परीक्षाएँ अलग होती हैं।" }) },
  { name: "architect", re: /\barchitects?\b/iu, years: 5, route: "barch",
    exam: exam("NATA, JEE Paper 2", "NATA or JEE Main Paper 2", "NATA ya JEE Main Paper 2", "नाटा या जेईई मेन पेपर 2", { en: "NATA", hl: "NATA", hi: "नाटा" }) },
  { name: "designer", re: /\b(?:graphic|fashion|product|ux|ui|interior)?\s*designers?\b/iu, years: 4, route: "b4d",
    exam: exam("NID DAT, NIFT, UCEED", "NID DAT, NIFT or UCEED", "NID DAT, NIFT ya UCEED", "एनआईडी डैट, निफ्ट या यूसीड", { en: "NID DAT, NIFT or UCEED", hl: "NID DAT, NIFT ya UCEED", hi: "एनआईडी डैट, निफ्ट या यूसीड" }, /NID|NIFT|UCEED/iu) },
  { name: "chartered accountant", re: /\bchartered\s+accountants?\b|\bCA\b/u, years: 3.5, high: 5, route: "ca", say: { en: "at least 3 and a half years, usually 4 to 5", hl: "kam se kam saade 3 saal, aam taur par 4 se 5 saal", hi: "कम से कम साढ़े 3 साल, आमतौर पर 4 से 5 साल" },
    exam: exam("CA Foundation", "the CA Foundation exam", "CA Foundation exam", "सीए फाउंडेशन", { en: "the CA Foundation exam", hl: "CA Foundation exam", hi: "सीए फाउंडेशन परीक्षा" }) },
  { name: "defence officer", re: /\b(?:army|navy|air\s*force|defen[cs]e)\s+(?:officers?|careers?)\b/iu, years: 4, route: "nda",
    exam: exam("NDA", "the NDA exam (after class 12)", "NDA exam (12th ke baad)", "एनडीए (12वीं के बाद)", { en: "the NDA exam", hl: "NDA exam", hi: "एनडीए परीक्षा" }) },
  { name: "pilot", re: /\bpilots?\b/iu, years: 2, high: 3, route: "pilot" },
  { name: "economist", re: /\beconomists?\b/iu, years: 5, route: "ma5" },
  { name: "psychologist", re: /\bpsychologists?\b/iu, years: 5, route: "psy" },
  { name: "pharmacist", re: /\bpharmacists?\b/iu, years: 4, route: "b4p" },
  { name: "nurse", re: /\bnurses?\b/iu, years: 4, route: "b4p" },
  { name: "journalist", re: /\bjournalists?\b/iu, years: 3, route: "b3" },
  { name: "animator", re: /\banimators?\b/iu, years: 3, route: "b3" },
];

/** Single words a student uses for a field: the career row they stand for. */
const ALIASES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^engineering$|^btech$|^b\.?tech$/iu, "engineer"], [/^medicine$|^medical$|^mbbs$/iu, "doctor"], [/^law$|^llb$/iu, "lawyer"], [/^architecture$/iu, "architect"],
  [/^design$/iu, "designer"], [/^pharmacy$/iu, "pharmacist"], [/^nursing$/iu, "nurse"], [/^psychology$/iu, "psychologist"], [/^journalism$/iu, "journalist"],
  [/^financial\s+advis[eo]rs?$/iu, "financial planner"], [/^animation$/iu, "animator"], [/^economics$/iu, "economist"], [/^aviation$/iu, "pilot"],
  [/^(?:डॉक्टर|मेडिकल|एमबीबीएस)$/u, "doctor"], [/^(?:इंजीनियर|इंजीनियरिंग)$/u, "engineer"], [/^(?:वकील|लॉ)$/u, "lawyer"], [/^पायलट$/u, "pilot"],
  [/^सीए$/u, "chartered accountant"], [/^मनोवैज्ञानिक$/u, "psychologist"], [/^(?:डिज़ाइनर|डिजाइनर)$/u, "designer"],
];
export const careerOf = (text: string): Career | undefined => {
  const t = text.trim().replace(/\s+/gu, " ");
  const named = CAREERS.find((c) => c.name === t.toLowerCase()) ?? CAREERS.find((c) => new RegExp(`^(?:${c.re.source})$`, c.re.flags).test(t));
  if (named !== undefined) return named;
  const alias = ALIASES.find(([re]) => re.test(t));
  if (alias !== undefined) return CAREERS.find((c) => c.name === alias[1]);
  // A carried option may stand as its field ("actuarial science", "software engineering"): the whole option, never a part of it.
  return CAREERS.find((c) => { const alt = FIELD_ALT[c.name]; return alt !== undefined && new RegExp(`^(?:${alt})$`, "iu").test(t); });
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

/** Career names an answer may list that the table has no row for: a closed list, so nothing else of an earlier answer crosses into the question. */
const OTHER_CAREERS_RE = /^(?:(?:operations|market|research|quantitative|risk|business|credit|investment|cyber\s?security|security|systems?|budget|insurance|policy|equity)\s+(?:research\s+)?(?:analysts?|researchers?)|statisticians?|mathematicians?|(?:investment\s+)?bankers?|(?:data|machine\s+learning|ai|cloud|devops)\s+engineers?|(?:web|game|app)\s+developers?|(?:cost\s+|management\s+)?accountants?|company\s+secretar(?:y|ies)|stock\s*brokers?|traders?|auditors?|(?:insurance\s+)?underwriters?|(?:management|tax|business)\s+consultants?|(?:maths?|mathematics|school|college)\s+(?:teachers?|professors?|lecturers?)|teachers?|professors?|physicists?|astronomers?|meteorologists?|ethical\s+hackers?|(?:product|marketing|project|hr)\s+managers?|entrepreneurs?|civil\s+servants?|urban\s+planners?|surveyors?|biologists?|chemists?|dentists?|veterinarians?|physiotherapists?|nutritionists?|geologists?|photographers?|film\s*makers?|illustrators?|fine\s+artists?|writers?|translators?|chefs?|hotel\s+managers?|social\s+workers?|diplomats?)$/iu;
const LABEL_LINE_RE = /^\s*(?:[-*\u2022]\s+|\d{1,2}[.)]\s+)?\**([\p{L}][\p{L}\p{M} '/-]{1,40}?)\**(?:\s*\([^()\n]{1,20}\))?\**\s*:\**\s+\S/gmu;
/**
 * 29 Dec (w11 T-03): the careers an answer listed one per line ("Financial planner: ..."), by the words it used, in its order. The names are table careers or the closed
 * list above; [] when fewer than two of them are table careers. Before this, a listed career the table does not hold left the years answer without a word.
 */
export function labelledCareers(answer: string): string[] {
  const labels = [...new Set([...answer.matchAll(LABEL_LINE_RE)].map((m) => m[1]!.trim().toLowerCase().replace(/\s*\/\s*[^/]*$/u, "").replace(/\s+/gu, " ")))];
  const inTable = (x: string): boolean => CAREERS.some((c) => c.name === x || new RegExp(`^(?:${c.re.source})$`, c.re.flags).test(x)) || /^financial\s+advis[eo]rs?$/u.test(x);
  const known = labels.filter((x) => inTable(x) || OTHER_CAREERS_RE.test(x));
  // "Financial planner" and "Financial advisor" are one row: said once, by the first word used.
  const once = known.filter((x, i) => { const row = careerOf(x)?.name; return row === undefined || known.findIndex((y) => careerOf(y)?.name === row) === i; });
  return once.filter(inTable).length >= 2 ? once : [];
}

/**
 * 29 Dec (w7 T-03): the other ways a previous reply names a career: the field ("data science", "actuarial science"), the person in
 * plural, Hindi spellings. Used only to carry a list and to check a reply, never for the plain career words of careerNamesIn.
 */
const L = String.raw`(?<![\p{L}\p{M}])`, R = String.raw`(?![\p{L}\p{M}])`;
const FIELD_ALT: Readonly<Record<string, string>> = {
  "data scientist": String.raw`data\s+scien(?:ce|tists?)|डेटा\s+साइं(?:स|टिस्ट)|डाटा\s+साइं(?:स|टिस्ट)`,
  "data analyst": String.raw`data\s+(?:analytics|analysis)|डेटा\s+(?:एनालिस्ट|एनालिटिक्स)`,
  actuary: String.raw`actuarial(?:\s+science)?|actuaries|एक्चुअरी|एक्चुरी|बीमांकक`,
  "financial analyst": String.raw`financial\s+analysis|फाइनेंशियल\s+एनालिस्ट|वित्तीय\s+विश्लेषक`,
  cryptographer: String.raw`cryptography|क्रिप्टोग्राफ(?:र|ी)`,
  "software developer": String.raw`software\s+(?:engineering|development)|सॉफ्टवेयर\s+(?:डेवलपर|इंजीनियर(?:िंग)?)`,
  engineer: String.raw`इंजीनियर(?:िंग)?`,
  doctor: String.raw`medicine|डॉक्टर|एमबीबीएस`,
  lawyer: String.raw`law|वकील|एडवोकेट`,
  architect: String.raw`architecture|आर्किटेक्ट`,
  designer: String.raw`design|डिज़ाइनर|डिजाइनर`,
  "chartered accountant": String.raw`चार्टर्ड\s+अकाउंटेंट|सीए`,
  "defence officer": String.raw`सेना\s+अधिकारी|army\s+officer`,
  pilot: String.raw`aviation|पायलट`,
  economist: String.raw`economics|अर्थशास्त्री`,
  psychologist: String.raw`psychology|मनोवैज्ञानिक`,
  pharmacist: String.raw`pharmacy|फार्मासिस्ट`,
  nurse: String.raw`nursing|नर्स`,
  journalist: String.raw`journalism|पत्रकार`,
  animator: String.raw`animation|एनिमेटर`,
};
interface CareerHit { readonly at: number; readonly end: number; readonly name: string }
export function careerFieldHits(text: string): CareerHit[] {
  const found: CareerHit[] = [];
  for (const c of CAREERS) {
    const alt = FIELD_ALT[c.name];
    const re = new RegExp(alt === undefined ? c.re.source : `(?:${c.re.source})|${L}(?:${alt})${R}`, c.re.flags.replace("g", "") + (c.re.flags.includes("u") ? "" : "u"));
    const m = re.exec(text);
    if (m !== null && !found.some((f) => m.index < f.end && f.at < m.index + m[0].length)) found.push({ at: m.index, end: m.index + m[0].length, name: c.name });
  }
  return found.sort((a, b) => a.at - b.at);
}
/** The table careers a text names, by career name, field, person, plural or Hindi spelling, once each, in order. */
export const careerFieldNamesIn = (text: string): string[] => careerFieldHits(text).map((h) => h.name);

const ENGINEER_KIND_RE = /(?<![\p{L}\p{M}])(robotics|mechanical|civil|computer|electrical|electronics|aerospace|aeronautical|chemical|marine|automobile|automotive|biomedical|environmental|mechatronics|petroleum|industrial)\s+engineer(?:s|ing)?(?![\p{L}\p{M}])/giu;
/** A sentence that advises against what it names ("avoid law", "a pilot would not suit you"). */
const AGAINST_RE = /\b(?:avoid|skip|(?:advise|recommend)\s+against|less\s+suit\w*|(?:poor|weak)\s+(?:fit|match)|(?:not|never|\w+n['\u2019]t)\s+(?:\w+\s+){0,3}?(?:recommend\w*|suit\w*|fit|fits|match\w*|choose|pick|ideal|right|good|for\s+you))\b/iu;
/**
 * 29 Dec (S-WN): two careers of the talk to name in a plan, in the order they came up. Only career names count, never a field word ("design", "law"), and
 * never one a sentence advises against. The plain "engineer" says little, so it stands only with the word before it ("robotics engineer").
 */
export function careersOfTalk(replies: readonly string[]): string[] {
  const names = replies.flatMap((a) => a.split(/(?<=[.!?।])\s+|\n+/u)).filter((s) => !AGAINST_RE.test(s)).flatMap((s) => {
    const kinds = [...s.matchAll(ENGINEER_KIND_RE)].map((m) => ({ at: m.index, name: `${m[1]!.toLowerCase()} engineer` }));
    const plain = careerNamesIn(s).filter((name) => name !== "engineer").map((name) => ({ at: CAREERS.find((c) => c.name === name)!.re.exec(s)?.index ?? 0, name }));
    return [...plain, ...kinds].sort((x, y) => x.at - y.at).map((h) => h.name);
  });
  return [...new Set(names)].slice(0, 2);
}

const FIELD_WORD_RE = /^[a-z ]*(?:science|analytics|analysis|engineering|development|cryptography|medicine|law|architecture|design|aviation|economics|psychology|pharmacy|nursing|journalism|animation)$/u;
/**
 * 29 Dec (w7 T-03): the carried options of a reply that named careers as fields or in Hindi: the table careers it names, in order,
 * and the closed option words that match none of them, kept by their own words so the answer can say they have no figure.
 * [] when fewer than two table careers are named.
 */
export function careerFieldList(answer: string, words: readonly string[], max: number): string[] {
  const hits = careerFieldHits(answer);
  if (hits.length < 2) return [];
  // A field keeps the answer's own words ("data science"), a person or a Hindi spelling takes the table name.
  const label = (h: CareerHit): string => { const own = answer.slice(h.at, h.end).toLowerCase().replace(/\s+/gu, " "); return FIELD_WORD_RE.test(own) && careerOf(own)?.name === h.name ? own : h.name; };
  const rest = words.filter((w) => !hits.some((h) => careerOf(w)?.name === h.name || answer.slice(h.at, h.end).toLowerCase().includes(w.toLowerCase().slice(0, 5)) || h.name.includes(w.toLowerCase().slice(0, 5))));
  // Careers are picked first, then shown in the order the answer named them.
  const low = answer.toLowerCase();
  const place = (w: string): number => { const x = w.toLowerCase(); for (let at = low.indexOf(x); at >= 0; at = low.indexOf(x, at + 1)) if (at === 0 || !/[\p{L}\p{M}]/u.test(low[at - 1]!)) return at; return answer.length; };
  return [...hits.map((h) => ({ w: label(h), at: h.at })), ...rest.map((w) => ({ w, at: place(w) }))].slice(0, max).sort((a, b) => a.at - b.at).map((x) => x.w);
}
const YEARS_AT_RE = /(\d+(?:\.\d+)?)(?:\s*(?:-|to|se|से)\s*\d+(?:\.\d+)?)?\s*(?:years?|yrs?|saal|साल)/iu;
const CLAUSE_CUT_RE = /[,;:]|(?<![\p{L}\p{M}])(?:and|but|while|whereas|aur|lekin|par)(?![\p{L}\p{M}])|और|लेकिन/giu;
const LOW_CLAIM_RE = /(?<![\p{L}\p{M}])(?:the\s+(?:least|fewest|shortest|lowest)|sabse\s+(?:kam|chhot[ae]|chota|kum))(?![\p{L}\p{M}])|सबसे\s+(?:कम|छोटा|छोटी)/giu;
const HIGH_CLAIM_RE = /(?<![\p{L}\p{M}])(?:the\s+(?:most|longest|highest|maximum)|sabse\s+(?:zyada|jyada|lamb[ae]|bada|bade))(?![\p{L}\p{M}])|सबसे\s+(?:ज़्यादा|ज्यादा|लंबा|लम्बा|बड़ा)/giu;
/** A claim about pay is no claim about years: "doctor earns the most". */
const PAY_RE = /(?<![\p{L}\p{M}])(?:earns?|earning|salary|salaries|pay|pays|paid|paying|income|money|kamat[ae]|kamai|paisa|paise|vetan)(?![\p{L}\p{M}])|कमा|सैलरी|वेतन|कमाई|पैसे|पैसा/iu;
/**
 * True when a "the least / the longest" claim is contradicted by the reply's own figures. The claimed career is the one NEAREST to the claim word
 * (before or after it), its figure is its first figure in the reply, and a claim about pay is ignored. English, Hinglish and Hindi.
 */
export function rankClaimContradicts(text: string): boolean {
  const first = new Map<string, number>();
  const sentences = text.split(/(?<=[.!?।])\s+/u);
  const hitsOf = sentences.map((sent) => careerFieldHits(sent));
  sentences.forEach((sent, si) => {
    const hits = hitsOf[si]!;
    hits.forEach((h, i) => {
      const seg = sent.slice(h.end, hits[i + 1]?.at ?? sent.length);
      const m = YEARS_AT_RE.exec(seg);
      if (m !== null && seg.slice(0, m.index).length <= 60 && !first.has(h.name)) first.set(h.name, Number(m[1]));
    });
  });
  // A career named twice in one sentence is one hit there: its figure may stand in the later clause ("Doctor sabse kam: engineer 4 saal, doctor 5.5 saal").
  for (const part of sentences.flatMap((sent) => sent.split(/[,;:]/u))) {
    for (const h of careerFieldHits(part)) { const m = YEARS_AT_RE.exec(part.slice(h.end)); if (m !== null && m.index <= 60 && !first.has(h.name)) first.set(h.name, Number(m[1])); }
  }
  for (let si = 0; si < sentences.length; si++) {
    const sent = sentences[si]!, hits = hitsOf[si]!;
    if (PAY_RE.test(sent) || hits.length === 0) continue;
    for (const [re, low] of [[LOW_CLAIM_RE, true], [HIGH_CLAIM_RE, false]] as const) {
      for (const w of sent.matchAll(re)) {
        const at = w.index!, end = at + w[0].length;
        const dist = (h: CareerHit): number => (h.end <= at ? at - h.end : h.at >= end ? h.at - end : 0);
        // the career of the same clause ("... the most is the lawyer and the least is the pilot"); with none there, the nearest of the sentence
        const cuts = [0, ...[...sent.matchAll(CLAUSE_CUT_RE)].map((c) => c.index!), sent.length];
        const lo = Math.max(...cuts.filter((c) => c <= at)), hi = Math.min(...cuts.filter((c) => c >= end));
        const inClause = careerFieldHits(sent.slice(lo, hi)).map((h) => ({ ...h, at: h.at + lo, end: h.end + lo }));
        const claimed = [...(inClause.length > 0 ? inClause : hits)].sort((a, b) => dist(a) - dist(b))[0]!.name;
        const own = first.get(claimed);
        if (own === undefined) continue;
        if ([...first].some(([n, y]) => n !== claimed && (low ? y < own : y > own))) return true;
      }
    }
  }
  return false;
}

const lng = (lang: ReplyLang): "en" | "hl" | "hi" => (lang === "hi" ? "hi" : lang === "hi-Latn" ? "hl" : "en");
const FRAME_RE = /\(among ([^()]+)\)\s*$/u;

/** One option of a years question: the table row and the words the student used for it. */
export interface YearsOption { readonly career: Career; readonly label: string }
/** The carried options ("(among a, b)" with commas, or the closed words "(among engineering medicine)"), all known; undefined when one is unknown. */
export function knownYearsOptions(question: string): YearsOption[] | undefined {
  const list = FRAME_RE.exec(question)?.[1];
  if (list === undefined) return undefined;
  const parts = list.includes(",") ? list.split(",").map((x) => x.trim()) : list.trim().split(/\s+/u);
  const opts = parts.map((x) => ({ career: careerOf(x), label: x }));
  if (opts.length < 2 || !opts.every((o) => o.career !== undefined)) return undefined;
  const found = opts as YearsOption[];
  return new Set(found.map((o) => o.career.name)).size === found.length ? found : undefined;
}
/** The fields a years question names itself, by the student's own words, once each, in order. */
function questionCareers(own: string): YearsOption[] {
  const hits: YearsOption[] = [];
  // 29 Dec (w8): "software engineer ya actuary" is two careers: the "engineer" inside a longer career name is not engineering as well.
  const longer = CAREERS.filter((c) => c.name.includes(" ")).reduce((t, c) => t.replace(new RegExp(c.re.source, "giu"), " "), own.normalize("NFC"));
  for (const w of longer.split(/[^\p{L}\p{M}.]+/u).filter((x) => x !== "")) {
    const c = ALIASES.some(([re]) => re.test(w)) || CAREERS.some((x) => x.name === w.toLowerCase()) ? careerOf(w) : undefined;
    if (c !== undefined && !hits.some((h) => h.career.name === c.name)) hits.push({ career: c, label: w });
  }
  for (const n of careerNamesIn(own)) if (!hits.some((h) => h.career.name === n)) hits.push({ career: CAREERS.find((c) => c.name === n)!, label: n });
  return hits;
}
/** The two fields a years question names itself ("... engineering or medicine?"); undefined for none or for more than two. */
export function questionYearsPair(own: string): YearsOption[] | undefined {
  const hits = questionCareers(own);
  return hits.length === 2 && /(?<![\p{L}\p{M}])(?:or|and|ya|aur|vs|versus|between)(?![\p{L}\p{M}])|या|और/iu.test(own) ? hits : undefined;
}
/** "How many years to become a doctor?": one known career and a question about how long. */
const HOW_MANY_YEARS_RE = /(?<![\p{L}\p{M}])(?:how\s+many\s+years|how\s+long\s+(?:does\s+it\s+take|will\s+it\s+take|do\s+(?:i|we)\s+(?:study|need))|(?:years?|saal)\s+(?:lagte|lagta|lagenge)|kitne\s+saal)(?![\p{L}\p{M}])|कितने\s+साल|कितना\s+समय/iu;
export function questionOneCareer(own: string): YearsOption | undefined {
  const hits = questionCareers(own);
  return hits.length === 1 && HOW_MANY_YEARS_RE.test(own) ? hits[0] : undefined;
}
/** Only a question about the length of study: years to study or to become, a course length, "padhai". Work hours, experience and "long term" are not. */
const STUDY_LENGTH_RE = /(?<![\p{L}\p{M}])(?:years?\s+(?:of\s+(?:study|studying|education|college)|to\s+(?:study|become|complete|qualify))|(?:fewest|least|fewer|less|most|more|maximum|minimum)\s+(?:number\s+of\s+)?years|(?:shortest|longest)\s+(?:course|degree|study)|course\s+(?:length|duration)|study\s+(?:time|duration)|how\s+many\s+years|how\s+long\s+(?:is|does|do)\s+(?:the\s+)?(?:study|course|degree)|kitne\s+saal|kam\s+saal|saal\s+(?:ki|ka)\s+padhai|padhai)(?![\p{L}\p{M}])|कितने\s+साल|कम\s+साल|साल\s+की\s+पढ़ाई|पढ़ाई/iu;
const NOT_STUDY_RE = /(?<![\p{L}\p{M}])(?:experience|working\s+hours?|work\s+hours?|shift|shortlist|long[- ]term|city|distance|salary|retire\w*|old|age|umar|umra|visa|loan|bond|contract|valid\w*)(?![\p{L}\p{M}])|उम्र|अनुभव/iu;
export const asksStudyYears = (own: string): boolean => (STUDY_LENGTH_RE.test(own) || HOW_MANY_YEARS_RE.test(own)) && !NOT_STUDY_RE.test(own) && countriesInLocalized(own).every((c) => c === "india");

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
/** Rows that overlap the lowest row stand with it as "about the same"; the others are ranked after it, each group by its own lowest row (no chaining). */
function groups(options: readonly Career[]): Career[][] {
  // 30 Dec (w17): the anchor is the row with the lowest figure AND the lowest top, so a row that only touches the range of a longer one ("3 to 4 years") never pulls a 4-year row into "about the same".
  const left = [...options].sort((a, b) => a.years - b.years || topOf(a) - topOf(b)), out: Career[][] = [];
  while (left.length > 0) {
    const anchor = left[0]!;
    const g = left.filter((o) => o.years <= topOf(anchor));
    out.push(g);
    for (const o of g) left.splice(left.indexOf(o), 1);
  }
  return out;
}

/**
 * The comparison of years, written in code from the table: the least follows from the low numbers, rows whose ranges overlap are
 * "about the same" and never ranked by a hair. One definition, stated once, in the first words.
 */
export function yearsComparison(options0: readonly YearsOption[], lang: ReplyLang): string {
  const l = lng(lang);
  const labelOf = new Map(options0.map((o) => [o.career, o.label] as const));
  const gs = groups(options0.map((o) => o.career));
  const nameOf = (o: Career): string => labelOf.get(o) ?? o.name;
  const def = { en: "Counting the years after class 12 by the usual shortest way in:", hl: "12th ke baad ke saalon ko, andar aane ke usual sabse chhote raaste se ginein to:", hi: "12वीं के बाद के सालों को, अंदर आने के आमतौर पर सबसे छोटे रास्ते से गिनें तो:" }[l];
  const route = (o: Career): string => ROUTES[o.route][l];
  const end = l === "hi" ? "।" : ".";
  const g0 = gs[0]!;
  const names0 = joinNames(g0.map((o) => nameOf(o)), l);
  // 29 Dec (w8 T-03): a first sentence with the answer, then one short line per career with its figure and way in (no figure changed, only the shape).
  let head: string;
  if (g0.length === 1 || g0.every((o) => sameRange(o, g0[0]!))) {
    const fig = figureText(g0[0]!, lang), many = g0.length > 1;
    head = l === "en" ? `${def} ${names0} ${many ? "need" : "needs"} the least study, usually ${fig}${end}` : l === "hl" ? `${def} ${names0} mein sabse kam padhai lagti hai, aam taur par ${fig}${end}` : `${def} ${names0} में सबसे कम पढ़ाई लगती है, आमतौर पर ${fig}${end}`;
  } else if (g0.length > 1 && g0[0]!.high === undefined && g0[0]!.say === undefined && g0.slice(1).every((o) => o.years === g0[0]!.years && topOf(o) > topOf(g0[0]!) && sameRange(o, g0[1]!))) {
    // 30 Dec (w18 T-03): "which needs the least?" got "about the same" for a 3-year row beside a 3 to 4 year one: the row that never takes longer is named, the other's own range stays beside it.
    const rest = joinNames(g0.slice(1).map((o) => nameOf(o)), l), a = nameOf(g0[0]!), fig = figureText(g0[0]!, lang), low = num(g0[0]!.years, l), top = num(topOf(g0[1]!), l);
    head = l === "en" ? `${def} ${a} needs the least study, usually ${fig}; ${rest} can also take ${low}, or up to ${top}${end}` : l === "hl" ? `${def} ${a} mein sabse kam padhai lagti hai, aam taur par ${fig}; ${rest} mein bhi ${low} saal lag sakte hain, ya ${top} saal tak${end}` : `${def} ${a} में सबसे कम पढ़ाई लगती है, आमतौर पर ${fig}; ${rest} में भी ${low} साल लग सकते हैं, या ${top} साल तक${end}`;
  } else head = l === "en" ? `${def} ${names0} take about the same study, the least of these${end}` : l === "hl" ? `${def} ${names0} mein lagbhag barabar padhai lagti hai, in sabmein sabse kam${end}` : `${def} ${names0} में लगभग बराबर पढ़ाई लगती है, इन सबमें सबसे कम${end}`;
  // 30 Dec (w17): the actuary's full qualification stays its figure; the 3-year degree that lets work start is said on its own line, so no row hides the other basis.
  const start = (o: Career): string => (o.name === "actuary" ? { en: "; a 3-year degree to start", hl: "; 3 saal ki degree se shuru", hi: "; 3 साल की डिग्री से शुरू" }[l] : "");
  const lines = gs.flat().map((o) => `- ${cap(nameOf(o))}: ${figureText(o, lang)} (${route(o)})${start(o)}`);
  return `${head}\n${lines.join("\n")}`;
}

const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** Two fields: the verdict first in the student's own words, then one short line of context. */
function yearsPair(a: YearsOption, b: YearsOption, lang: ReplyLang): string {
  const l = lng(lang), end = l === "hi" ? "।" : ".";
  const [lo, hi] = a.career.years <= b.career.years ? [a, b] : [b, a];
  const fig = (o: YearsOption): string => figureText(o.career, lang);
  const route = (o: YearsOption): string => ROUTES[o.career.route][l];
  const ctx = { en: "Years are counted after class 12 by the usual shortest way in.", hl: "Saal 12th ke baad, andar aane ke usual sabse chhote raaste se ginte hain.", hi: "साल 12वीं के बाद, अंदर आने के आमतौर पर सबसे छोटे रास्ते से गिने गए हैं।" }[l];
  if (hi.career.years <= topOf(lo.career)) {
    const v = l === "en" ? `${cap(lo.label)} and ${hi.label} take about the same time: ${fig(lo)} for ${lo.label} (${route(lo)}), ${fig(hi)} for ${hi.label} (${route(hi)})${end}`
      : l === "hl" ? `${cap(lo.label)} aur ${hi.label} mein lagbhag barabar samay lagta hai: ${lo.label} mein ${fig(lo)} (${route(lo)}), ${hi.label} mein ${fig(hi)} (${route(hi)})${end}`
        : `${cap(lo.label)} और ${hi.label} में लगभग बराबर समय लगता है: ${lo.label} में ${fig(lo)} (${route(lo)}), ${hi.label} में ${fig(hi)} (${route(hi)})${end}`;
    return `${v} ${ctx}`;
  }
  const v = l === "en" ? `${cap(lo.label)} takes fewer years: usually ${fig(lo)}, against ${fig(hi)} for ${hi.label} (${route(hi)})${end}`
    : l === "hl" ? `${cap(lo.label)} mein kam saal lagte hain: aam taur par ${fig(lo)}, jabki ${hi.label} mein ${fig(hi)} (${route(hi)})${end}`
      : `${cap(lo.label)} में कम साल लगते हैं: आमतौर पर ${fig(lo)}, जबकि ${hi.label} में ${fig(hi)} (${route(hi)})${end}`;
  return `${v} ${ctx}`;
}

const YEAR_FIGURE_RE = /\d+(?:\.\d+)?\s*(?:-|to|se|से)?\s*\d*\s*(?:years?|yrs?|saal|साल)|\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:years?|saal)\b|साल/iu;
/** One career: its figure sentence first, then the model's sentences that carry no other year figure. */
function yearsOne(o: YearsOption, text: string, lang: ReplyLang): string {
  const l = lng(lang), end = l === "hi" ? "।" : ".";
  const route = ROUTES[o.career.route][l], fig = figureText(o.career, lang);
  // A person ("doctor") is something one becomes; a course ("MBBS", "engineering") takes its years itself.
  const person = o.label.toLowerCase() === o.career.name || /^(?:डॉक्टर|इंजीनियर|वकील|पायलट|सीए|मनोवैज्ञानिक|डिज़ाइनर|डिजाइनर)$/u.test(o.label.normalize("NFC"));
  const who = !person ? cap(o.label) : l === "en" ? `Becoming ${/^[aeiou]/iu.test(o.label) ? "an" : "a"} ${o.label}` : l === "hl" ? `${cap(o.label)} banne` : `${o.label} बनने`;
  const first = l === "en" ? `${who} usually takes ${fig} after class 12 (${route})${end}` : l === "hl" ? `${who} mein 12th ke baad aam taur par ${fig} lagte hain (${route})${end}` : `${who} में 12वीं के बाद आमतौर पर ${fig} लगते हैं (${route})${end}`;
  // The separators stay, so a list or a second paragraph keeps its shape.
  const parts = text.split(/((?<=[.!?।])\s+|\n+)/u);
  let rest = "";
  for (let i = 0; i < parts.length; i += 2) if (parts[i]!.trim() !== "" && !YEAR_FIGURE_RE.test(parts[i]!)) rest += `${i === 0 ? " " : parts[i - 1]!}${parts[i]!}`;
  return `${first}${rest === "" || /^\s/u.test(rest) ? rest : ` ${rest}`}`;
}

/**
 * A reply to a years question: the code's own sentence when the question really asks the length of study and every option is a known
 * career (from the carried list or from the question's own pair); otherwise the model text is left alone.
 */
export function yearsReplyFixed(question: string, text: string, lang: ReplyLang): string {
  const own = question.replace(FRAME_RE, "");
  if (!asksStudyYears(own)) return text;
  const options = knownYearsOptions(question) ?? questionYearsPair(own);
  if (options === undefined) {
    const one = questionOneCareer(own);
    if (one !== undefined) return yearsOne(one, text, lang);
    // 29 Dec (w7 T-03): a carried list with two or more known careers and some unknown ones: the table answer, the unknown named.
    const gap = yearsFrameWithGaps(question);
    if (gap !== undefined) return `${yearsComparison(gap.known, lang)}${gap.unknown.length > 0 ? `\n${noFigureLine(gap.unknown, lang)}` : ""}`;
    const bySubject = subjectYearsOptions(question, own);
    if (bySubject !== undefined) return yearsComparison(bySubject, lang);
    // 29 Dec (w7 T-03): no carried list, and the model's own "least" claim fails against its own figures: the table answer for the careers it names.
    if (rankClaimContradicts(text)) {
      const named = careerFieldNamesIn(text).map((n) => ({ career: CAREERS.find((c) => c.name === n)!, label: n }));
      if (named.length >= 2) return yearsComparison(named, lang);
    }
    return text;
  }
  return options.length === 2 ? yearsPair(options[0]!, options[1]!, lang) : yearsComparison(options, lang);
}
/** 29 Dec (w9 T-03): "which maths career takes the least years?" with no list in the talk: the table careers that usually follow from the one subject it names. */
const SUBJECT_CAREERS: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/(?<![\p{L}\p{M}])(?:maths?|mathematics)(?![\p{L}\p{M}])|गणित|मैथ/iu, ["data analyst", "financial analyst", "software developer", "data scientist", "engineer", "actuary"]],
  [/(?<![\p{L}\p{M}])(?:computers?|coding|programming)(?![\p{L}\p{M}])|कंप्यूटर|कम्प्यूटर|कोडिंग/iu, ["data analyst", "software developer", "data scientist", "engineer"]],
  [/(?<![\p{L}\p{M}])biology(?![\p{L}\p{M}])|बायोलॉजी|जीव\s*विज्ञान/iu, ["nurse", "pharmacist", "psychologist", "doctor"]],
  [/(?<![\p{L}\p{M}])commerce(?![\p{L}\p{M}])|कॉमर्स/iu, ["financial analyst", "chartered accountant", "economist", "actuary"]],
];
const RANK_ASK_RE = /(?<![\p{L}\p{M}])(?:least|fewest|fewer|less|minimum|shortest|most|longest|maximum|sabse\s+(?:kam|km|zyada|jyada|zyaada)|kam\s+se\s+kam)(?![\p{L}\p{M}])|सबसे\s+(?:कम|ज़्यादा|ज्यादा|अधिक)/iu;
const CAREER_WORD_RE = /(?<![\p{L}\p{M}])(?:careers?|jobs?|professions?)(?![\p{L}\p{M}])|करियर|कैरियर|नौकरी/iu;
function subjectYearsOptions(question: string, own: string): YearsOption[] | undefined {
  if (FRAME_RE.test(question) || !RANK_ASK_RE.test(own) || !CAREER_WORD_RE.test(own) || NOT_LIKED_RE.test(own) || questionCareers(own).length > 0) return undefined;
  const rows = SUBJECT_CAREERS.filter(([re]) => re.test(own.normalize("NFC")));
  return rows.length === 1 ? rows[0]![1].map((n) => ({ career: CAREERS.find((c) => c.name === n)!, label: n })) : undefined;
}
/** "careers without maths", "not maths": the subject is turned away, not asked about. */
const NOT_LIKED_RE = /(?<![\p{L}\p{M}])(?:without|not|no|avoid|except|bina|nah?in?|hate|dislike)(?![\p{L}\p{M}])|बिना|नहीं|छोड़/iu;
/** 29 Dec (T-03, phone): a skill or subject the earlier answer named beside its careers ("programming") is no career: it has no years to be missing. */
const SKILL_ONLY_RE = /^(?:(?:computer\s+)?programming|coding|statistics|maths?|mathematics|logic|economics|physics|data|(?:data\s+)?analy(?:sis|tics)|problem[-\s]solving)(?:\s+skills?)?$/iu;
/** A carried comma list ("(among a, b, c)") with at least two table careers and at least one name the table does not hold. */
function yearsFrameWithGaps(question: string): { known: YearsOption[]; unknown: string[] } | undefined {
  const list = FRAME_RE.exec(question)?.[1];
  if (list === undefined || !list.includes(",")) return undefined;
  const parts = list.split(",").map((x) => x.trim()).filter((x) => x !== "");
  const known: YearsOption[] = [], unknown: string[] = [];
  for (const x of parts) {
    const career = careerOf(x);
    if (career === undefined) { if (!SKILL_ONLY_RE.test(x)) unknown.push(x); }
    else if (!known.some((k) => k.career.name === career.name)) known.push({ career, label: x });
  }
  return known.length >= 2 && parts.length > known.length ? { known, unknown } : undefined;
}
const noFigureLine = (names: readonly string[], lang: ReplyLang): string => {
  const l = lng(lang), n = joinNames(names, l);
  return l === "en" ? `No year figure is listed for ${n}.` : l === "hl" ? `${n} ke liye abhi saal ka koi figure nahi hai.` : `${n} के लिए अभी साल का कोई आंकड़ा नहीं है।`;
};

/**
 * Filler that adds no fact: "..., sharing a strong foundation in logic". The clause goes, the rest of the sentence stays.
 * 29 Dec (review): "using", "requiring", "relying on" and "applying" open real facts too ("Engineers applying strong knowledge of physics to design bridges"), so after a comma they are
 * filler only with "reliance/emphasis" or when nothing follows the noun ("..., using strong analytical skills.").
 */
const FILLER_SHARE = String.raw`(?:(?:they|these(?:\s+\w+)?)\s+(?:all\s+)?share|sharing|which\s+share|all\s+sharing)`;
const FILLER_OPEN = String.raw`(?:${FILLER_SHARE}|(?<=[,;]\s*)(?:using|requiring|relying\s+on|applying))`;
const FILLER_MODS = String.raw`(?:(?:analytical|logical|mathematical|technical|critical|quantitative|statistical|problem-solving|creative|basic)\s+(?:(?:and|or)\s+)?)*`;
const FILLER_NOUN = String.raw`(?:foundations?|bases?|grounding|understanding|skills?|bonds?|interests?|passions?|backgrounds?|basis|focus|knowledge|abilit(?:y|ies)|mindsets?|approach|logic|reasoning)\b`;
const FILLER_ADJ = String.raw`(?:strong|solid|common|deep|shared|heavy|great|high|significant|similar|equal)`;
const FILLER = String.raw`(?:${FILLER_SHARE}\s+(?:a\s+|an\s+)?(?:strong|solid|common|deep|shared)\s+${FILLER_MODS}${FILLER_NOUN}[^.!?,;]*|${FILLER_OPEN}\s+(?:a\s+|an\s+)?${FILLER_ADJ}\s+${FILLER_MODS}(?:(?:reliance|dependence|emphasis)\b[^.!?,;]*|${FILLER_NOUN}(?=\s*(?:[.!?]|$))))`;
const FILLER_BETWEEN_RE = new RegExp(String.raw`\s*,\s*${FILLER}\s*,`, "giu");
const FILLER_RE = new RegExp(String.raw`\s*[,;]?\s*(?:and\s+)?${FILLER}`, "giu");
/** Only the filler phrase goes, up to the next comma, semicolon or full stop; a sentence that was nothing but filler goes whole. */
export function withoutCareerFiller(text: string): string {
  return text.replace(FILLER_BETWEEN_RE, "").replace(FILLER_RE, "")
    .replace(/(^|(?<=[.!?]\s))[,;]?\s*[.!?]+\s*/gu, "$1").replace(/([.!?])\s*\.(?=\s|$)/gu, "$1").replace(/\s+([.!?,;])/gu, "$1").replace(/[,;]\s*(?=[.!?]|$)/gu, "").replace(/[ \t]{2,}/gu, " ").trim();
}

/** The career a "how do I become ..." question asks about and its known entrance test, when there is one (point 3). */
/** Where the talk happens: outside India or on a study-abroad site means no Indian entrance test. */
export interface EntranceCtx { readonly vidysea?: boolean; readonly abroad?: boolean }
const indiaOnly = (own: string, ctx: EntranceCtx): boolean => {
  const places = countriesInLocalized(own);
  if (places.some((c) => c !== "india")) return false;
  return places.includes("india") || (ctx.vidysea !== true && ctx.abroad !== true);
};
export function entranceFor(question: string, ctx: EntranceCtx = {}): Career | undefined {
  const own = question.replace(FRAME_RE, "");
  if (!indiaOnly(own, ctx)) return undefined;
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
  [/आर्मी\s+ऑफिसर|सेना\s+अधिकारी|नेवी\s+ऑफिसर/u, "defence officer"], [/एक्चुअरी|एक्चुरी/u, "actuary"],
];
export function entranceCareer(question: string, ctx: EntranceCtx = {}): Career | undefined {
  const direct = entranceFor(question, ctx);
  if (direct !== undefined) return direct;
  const own = question.replace(FRAME_RE, "");
  if (!indiaOnly(own, ctx)) return undefined;
  if (!/बनते|बनना|बनने|बनें|कैसे\s+बन|\bbanna\b|\bbanne\b|\bkaise\s+bante\b/iu.test(own)) return undefined;
  const hit = HI_CAREER_WORDS.find(([re]) => re.test(own));
  const c = hit === undefined ? undefined : CAREERS.find((x) => x.name === hit[1]);
  return c?.exam === undefined ? undefined : c;
}

// ---- 29 Dec (w7 T-05): the common "how do I become ..." ask, answered from the table with no web call ----
const PATH_CAREERS: ReadonlySet<string> = new Set(["lawyer", "doctor", "engineer", "chartered accountant", "defence officer", "pilot", "actuary"]);
const PATH_HI: Readonly<Record<string, string>> = { lawyer: "वकील", doctor: "डॉक्टर", engineer: "इंजीनियर", architect: "आर्किटेक्ट", designer: "डिज़ाइनर", "chartered accountant": "चार्टर्ड अकाउंटेंट", "defence officer": "सेना अधिकारी", pilot: "पायलट", actuary: "एक्चुअरी" };
const BECOME_RE = /(?<![\p{L}\p{M}])(?:become|becoming|how\s+to\s+be|how\s+do\s+i\s+be|banna|banne|banu|banoon|bante|banate|banta)(?![\p{L}\p{M}])|बनते|बनना|बनने|बनें|बनूं|बनूँ|कैसे\s+बन/iu;
/** The one career of a short "how to become" ask that the table covers with a way in, undefined for anything else (a years ask, abroad, a long personal story). */
export function pathCareer(question: string, ctx: EntranceCtx = {}): Career | undefined {
  const own = question.replace(FRAME_RE, "").trim().normalize("NFC");
  if (own.length > 70 || !BECOME_RE.test(own) || asksStudyYears(own) || !indiaOnly(own, ctx)) return undefined;
  const names = new Set(careerNamesIn(own));
  for (const [re, name] of HI_CAREER_WORDS) if (re.test(own)) names.add(name);
  for (const [name, hi] of Object.entries(PATH_HI)) if (own.includes(hi)) names.add(name);
  if (names.size !== 1) return undefined;
  const [name] = [...names];
  if (!PATH_CAREERS.has(name!) || !isBareBecomeAsk(own, name!)) return undefined;
  return CAREERS.find((c) => c.name === name);
}
/**
 * 29 Dec (w7 fix 1): the fixed reply answers only the bare ask. Take out the ask words, the career's own names and a little filler; if ANYTHING is left
 * ("better", "without NEET", "after BSc", "at 25", "but my parents say no") the student asked something else and the model answers.
 */
const ASK_WORDS_RE = new RegExp([
  String.raw`how\s+(?:do|can|could|should|would|shall|may)\s+(?:i|we)\s+(?:become|be)`, String.raw`how\s+to\s+(?:become|be)`, String.raw`how\s+(?:does|do)\s+(?:one|someone|a\s+person)\s+become`,
  String.raw`kaise\s+(?:bante|banate|banta|banti|bane|banu|banun|banoon|banen|banein|ban)(?:\s+(?:hain|hai|hein|ho))?`, String.raw`banna\s+hai`, String.raw`banne\s+ka\s+(?:tarika|raasta|rasta)`,
  String.raw`कैसे\s+बन(?:ते|ता|ती|ें|ूं|ूँ|ना|ने|े)?(?:\s+(?:हैं|हो|है))?`, String.raw`बनना\s+है`, String.raw`बनने\s+का\s+(?:तरीका|रास्ता)`,
].join("|"), "giu");
const FILLER_WORDS_RE = new RegExp([
  String.raw`a`, String.raw`an`, String.raw`the`, String.raw`please`, String.raw`pls`, String.raw`plz`, String.raw`mujhe`, String.raw`mera`, String.raw`main`, String.raw`ye`, String.raw`ek`, String.raw`kripya`, String.raw`batao`, String.raw`bataiye`, String.raw`bataye`, String.raw`bata\s+do`,
  String.raw`tell\s+me`, String.raw`in\s+india`, String.raw`india\s+mein`, String.raw`(?:after|baad)\s+(?:class\s+)?1[02](?:th)?`, String.raw`(?:class\s+)?1[02](?:th)?\s+(?:ke\s+)?baad`, String.raw`after\s+class\s+1[02]`,
  "कृपया", "मुझे", "एक", String.raw`भारत\s+में`, String.raw`1[02]वीं\s+(?:के\s+बाद|क्लास\s+के\s+बाद)`, String.raw`(?:कक्षा|क्लास)\s+1[02]\s+के\s+बाद`, "बताइए", "बताओ", "मैं",
].map((x) => String.raw`(?<![\p{L}\p{M}])(?:${x})(?![\p{L}\p{M}])`).join("|"), "giu");
function isBareBecomeAsk(own: string, name: string): boolean {
  let t = own;
  const c = CAREERS.find((x) => x.name === name)!;
  t = t.replace(new RegExp(c.re.source, c.re.flags.includes("g") ? c.re.flags : `${c.re.flags}g`), " ");
  for (const [re, n] of HI_CAREER_WORDS) if (n === name) t = t.replace(new RegExp(re.source, `${re.flags}g`), " ");
  const hi = PATH_HI[name];
  if (hi !== undefined) t = t.split(hi).join(" ");
  t = t.replace(ASK_WORDS_RE, " ").replace(FILLER_WORDS_RE, " ").replace(FILLER_WORDS_RE, " ");
  return t.replace(/[\p{P}\p{S}\s]+/gu, "") === "";
}
/** The sentence that names the usual entrance test (and, for law, the other way in): "The usual entrance test for this is CLAT. ...". */
function entranceSentences(x: NonNullable<Career["exam"]>, l: "en" | "hl" | "hi"): string {
  const one = l === "en" ? `The usual entrance test for this is ${x.en}.` : l === "hl" ? `Iske liye aam taur par entrance test ${x.hl} hai.` : `इसके लिए आमतौर पर ${x.hi} परीक्षा देनी होती है।`;
  return x.extra === undefined ? one : `${one} ${x.extra[l]}`;
}
/** The path reply: the usual way in, the entrance test when one is known, one honest line that it is general information. `ask` is the question back. */
export function careerPathReply(question: string, lang: ReplyLang, ctx: EntranceCtx = {}): { text: string; ask: string } | undefined {
  const c = pathCareer(question, ctx);
  if (c === undefined) return undefined;
  const l = lng(lang), route = ROUTES[c.route][l];
  const art = /^[aeiou]/iu.test(c.name) ? "an" : "a";
  const head = l === "en" ? `To become ${art} ${c.name}, the usual way in is ${route}.` : l === "hl" ? `${cap(c.name)} banne ka aam raasta hai ${route}.` : `${PATH_HI[c.name]} बनने का आम रास्ता है ${route}।`;
  const test = c.exam === undefined ? "" : ` ${entranceSentences(c.exam, l)}`;
  const note = l === "en" ? " This is general information, so please check the latest details with the college or the exam body." : l === "hl" ? " Yeh aam jaankari hai, isliye latest details college ya exam body se check kar lein." : " यह सामान्य जानकारी है, इसलिए ताज़ा जानकारी कॉलेज या परीक्षा संस्था से जाँच लें।";
  return { text: `${head}${test}${note}`, ask: entranceAsk(question, lang, ctx) };
}

// ---- 30 Dec (w14): "how do I make a career in sports?" gets one checked, sourced reply ----
// Read on the official pages on 30 Dec 2026 (the three links below); nothing else is stated as fact. Lines carry no full stop, so the two-sentence cut keeps all three.
const SPORTS_PLAYER = String.raw`(?:sports\s*(?:person|man|woman|player)|athlete|khiladi)`;
const SPORTS_CAREER = String.raw`(?:career|carrier)`;
const SPORTS_HOW_HL = String.raw`kaise\s+(?:bana(?:ye|yen|yein|en|un|u|oon|te)|banta|bana\s+(?:sakte|sakta|sakti)|banaya\s+ja(?:ye|e|ta))(?:\s+(?:hain|hai|hein|hoon|hun|hu))?`;
const SPORTS_HI = String.raw`(?:खेल|खेलों|स्पोर्ट्स|खेलकूद|खेल-कूद)\s+में\s+(?:अपना\s+)?(?:करियर|कैरियर|कैरिअर)`;
// "games" alone is the gaming industry and a bare "player" may be a music or poker player: both go to the model.
const SPORTS_ASK_BODY = [
  String.raw`how\s+(?:do|can|should|could)\s+i\s+(?:make|build|start|have|get)\s+(?:a\s+|my\s+)?${SPORTS_CAREER}\s+in\s+sports?`,
  String.raw`how\s+to\s+(?:make|build|start|have|get)\s+(?:a\s+|my\s+)?${SPORTS_CAREER}\s+in\s+sports?`,
  String.raw`(?:a\s+)?${SPORTS_CAREER}\s+in\s+sports?(?:\s+${SPORTS_HOW_HL})?`, String.raw`(?:a\s+)?sports?\s+${SPORTS_CAREER}(?:\s+${SPORTS_HOW_HL})?`,
  String.raw`how\s+(?:do|can|should|could)\s+i\s+(?:become|be)\s+(?:an?\s+)?${SPORTS_PLAYER}`, String.raw`how\s+to\s+(?:become|be)\s+(?:an?\s+)?${SPORTS_PLAYER}`,
  String.raw`(?:sports?|khel|khelon)\s+(?:mein|me|main)\s+(?:apna\s+)?${SPORTS_CAREER}\s+${SPORTS_HOW_HL}`,
  String.raw`(?:sports?|khel|khelon)\s+(?:mein|me|main)\s+(?:apna\s+)?${SPORTS_CAREER}\s+banana\s+hai`,
  String.raw`khiladi\s+kaise\s+(?:bane|banen|banein|bante|banu|banoon)(?:\s+(?:hain|hai|hein))?`,
  String.raw`${SPORTS_HI}(?:\s+(?:कैसे\s+(?:बनाएं|बनाएँ|बनाए|बनाये|बनाऊं|बनाऊँ|बनाते\s+हैं|बनता\s+है|बना\s+सकते\s+हैं|बना\s+सकता\s+हूं|बना\s+सकता\s+हूँ|बना\s+सकती\s+हूं|बना\s+सकती\s+हूँ|बनाया\s+जाए)|बनाना\s+है))?`,
  String.raw`खिलाडी\s+कैसे\s+(?:बनें|बने|बनूं|बनूँ|बनते\s+हैं|बनता\s+है)`,
].join("|");
const SPORTS_ASK_RE = new RegExp(String.raw`^(?:(?:please|pls|tell\s+me|batao|bataiye|kripya|mujhe|main|कृपया|बताइए|बताओ|मुझे|मैं)\s+)?(?:${SPORTS_ASK_BODY})(?:\s+(?:please|pls|batao|bataiye|बताइए|बताओ))?$`, "iu");
export const SPORTS_SOURCES: readonly Source[] = Object.freeze([
  { id: "sports-khelo-india", kind: "web", title: "Khelo India · How to become a Khelo India athlete", url: "https://dashboard.kheloindia.gov.in/public/front/assets/become_kia/How%20to%20become%20a%20Khelo%20India%20Athlete.pdf" },
  { id: "sports-sai-stc", kind: "web", title: "Sports Authority of India · Training Centres", url: "https://www.sportsauthorityofindia.gov.in/sai_new/public/assets/front/pdfs/schemes/STC_Brief.pdf" },
  { id: "sports-nsnis-coaching", kind: "web", title: "NSNIS Patiala · Diploma in Sports Coaching", url: "https://nsnis.org/academic-courses/diploma-in-sports-coaching" },
] as Source[]);
const SPORTS_REPLY = {
  en: {
    text: "Around sport there are many roads, and playing is only one of them:\n" +
      "- Player: Khelo India scouts pick athletes at events like National School Games (you cannot apply to Khelo India directly)\n" +
      "- Coach: NSNIS Patiala Diploma in Sports Coaching, which usually needs a degree and a record in national or university events\n" +
      "- Sports science: physiotherapy or physical education\n" +
      "- Management and media: sports management or sports journalism\n\n" +
      "SAI Training Centres take players aged 10 to 18 through selection trials. The coaching diploma is for ages 21 to 45. With only class 12, only top-level (Olympic or world-level) players can join it.",
    ask: "Do you want to play, or work around sport, like coaching or management?",
    chips: [{ label: "I want to play", ask: "I want to play sports. How do I start?" }, { label: "Coaching", ask: "How do I become a sports coach?" }, { label: "Sports management", ask: "What does a career in sports management involve?" }],
  },
  hl: {
    text: "Khel ke aaspaas bhi kai raaste hain, khelna unmein se sirf ek hai:\n" +
      "- Khilaadi: Khelo India ke scouts National School Games jaise events mein athletes chunte hain (Khelo India mein seedha apply nahi kar sakte)\n" +
      "- Coach: Diploma in Sports Coaching (NSNIS Patiala); aam taur par degree aur national ya university events ka record chahiye\n" +
      "- Sports science: physiotherapy ya physical education\n" +
      "- Management aur media: sports management ya sports journalism\n\n" +
      "SAI Training Centres 10 se 18 saal ke players ko selection trials se lete hain. Coaching diploma 21 se 45 saal ki umar ke liye hai. Sirf class 12 ke saath ismein sirf top-level (Olympic ya world-level) players aa sakte hain.",
    ask: "Kya aap khud khelna chahte hain, ya khel ke aaspaas kaam karna, jaise coaching ya management?",
    chips: [{ label: "Mujhe khelna hai", ask: "Mujhe sports khelna hai. Kaise shuru karun?" }, { label: "Coaching", ask: "Sports coach kaise bante hain?" }, { label: "Sports management", ask: "Sports management mein career kaisa hota hai?" }],
  },
  hi: {
    text: "खेल में करियर के कई रास्ते हैं, खेल के आसपास भी:\n" +
      "- खिलाड़ी: खेलो इंडिया के स्काउट नेशनल स्कूल गेम्स जैसे मुकाबलों में खिलाड़ी चुनते हैं (सीधे आवेदन नहीं कर सकते)\n" +
      "- कोच: नेताजी सुभाष राष्ट्रीय खेल संस्थान, पटियाला (NSNIS) का स्पोर्ट्स कोचिंग डिप्लोमा; आमतौर पर डिग्री और राष्ट्रीय या यूनिवर्सिटी स्तर का रिकॉर्ड चाहिए\n" +
      "- फ़िज़ियो / फिज़िकल एजुकेशन: फ़िज़ियोथेरेपी और फिज़िकल एजुकेशन की पढ़ाई\n" +
      "- मैनेजमेंट / मीडिया: स्पोर्ट्स मैनेजमेंट और स्पोर्ट्स जर्नलिज़्म\n\n" +
      "भारतीय खेल प्राधिकरण (SAI) के ट्रेनिंग सेंटर 10 से 18 साल के खिलाड़ियों को सेलेक्शन ट्रायल से लेते हैं। कोचिंग डिप्लोमा 21 से 45 साल की उम्र के लिए है। सिर्फ़ 12वीं पास हो, तो इसमें केवल ओलंपिक या विश्व स्तर के खिलाड़ी आ सकते हैं।",
    ask: "क्या आप खुद खेलना चाहते हैं, या खेल के आसपास काम करना चाहते हैं, जैसे कोचिंग या मैनेजमेंट?",
    chips: [{ label: "मुझे खेलना है", ask: "मुझे खेलना है। कैसे शुरू करूँ?" }, { label: "कोचिंग", ask: "स्पोर्ट्स कोच कैसे बनते हैं?" }, { label: "स्पोर्ट्स मैनेजमेंट", ask: "स्पोर्ट्स मैनेजमेंट में करियर कैसा होता है?" }],
  },
} as const;
// 30 Dec (w15): the reply's own "Coaching" button asks this; the model gave a different unsourced text each time. A named sport stays with the model: the entry rules differ.
const SPORTS_COACH_BODY = [
  String.raw`how\s+(?:do|can|should|could)\s+i\s+(?:become|be)\s+(?:an?\s+)?sports?\s+coach`, String.raw`how\s+to\s+(?:become|be)\s+(?:an?\s+)?sports?\s+coach`,
  String.raw`(?:sports?|khel)\s+(?:ka\s+)?coach\s+kaise\s+(?:bane|banen|banein|bante|banu|banun|banoon)(?:\s+(?:hain|hai|hein))?`,
  String.raw`(?:खेल|स्पोर्ट्स)\s+(?:का\s+)?कोच\s+कैसे\s+(?:बनें|बने|बनूं|बनूँ|बनते\s+हैं|बनता\s+है)`,
].join("|");
const SPORTS_COACH_RE = new RegExp(String.raw`^(?:${SPORTS_COACH_BODY})$`, "iu");
const SPORTS_COACH = {
  en: {
    text: "One national course is the NSNIS Patiala Diploma in Sports Coaching: it usually needs a degree and a record in national or university events; ages 21 to 45; with only class 12, only top-level (Olympic or world-level) players can join\n" +
      "Until then: keep playing in school, university and state events, since that record is what the course asks for, and help a coach at your school or club to see if you like the work",
    ask: "Which sport do you play or follow most?",
  },
  hl: {
    text: "Ek national course NSNIS Patiala ka Diploma in Sports Coaching hai: iske liye aam taur par degree aur national ya university events ka record chahiye; umar 21 se 45 saal; sirf class 12 ke saath sirf top-level (Olympic ya world-level) players aa sakte hain\n" +
      "Tab tak: school, university aur state ke events mein khelte rahein, kyunki course yahi record maangta hai, aur apne school ya club ke coach ki madad karke dekhein ki yeh kaam pasand aata hai ya nahi",
    ask: "Aap kaunsa sport sabse zyada khelte ya follow karte hain?",
  },
  hi: {
    text: "एक राष्ट्रीय कोर्स नेताजी सुभाष राष्ट्रीय खेल संस्थान, पटियाला (NSNIS) का स्पोर्ट्स कोचिंग डिप्लोमा है: इसके लिए आमतौर पर डिग्री और राष्ट्रीय या यूनिवर्सिटी स्तर के मुकाबलों का रिकॉर्ड चाहिए; उम्र 21 से 45 साल; सिर्फ़ 12वीं पास हो, तो केवल ओलंपिक या विश्व स्तर के खिलाड़ी आ सकते हैं\n" +
      "तब तक: स्कूल, यूनिवर्सिटी और राज्य के मुकाबलों में खेलते रहें, क्योंकि कोर्स यही रिकॉर्ड माँगता है, और अपने स्कूल या क्लब के कोच की मदद करके देखें कि यह काम पसंद आता है या नहीं",
    ask: "आप कौन सा खेल सबसे ज़्यादा खेलते या देखते हैं?",
  },
} as const;
/** The bare "how do I make a career in sports?" ask (no named sport, place, years or salary): the fixed checked reply with its three official pages, else undefined. */
export function sportsCareerReply(question: string, lang: ReplyLang): { text: string; ask: string; chips: { label: string; ask: string }[]; sources: Source[] } | undefined {
  const t = question.normalize("NFC").replace(/\u093C/gu, "").toLowerCase().replace(/[’']/gu, "").replace(/[?!.,;:।()"]/gu, " ").replace(/\s+/gu, " ").trim();
  if (t.length > 80) return undefined;
  if (SPORTS_COACH_RE.test(t)) return { text: SPORTS_COACH[lng(lang)].text, ask: SPORTS_COACH[lng(lang)].ask, chips: [], sources: SPORTS_SOURCES.filter((x) => x.id === "sports-nsnis-coaching").map((x) => ({ ...x })) };
  if (!SPORTS_ASK_RE.test(t)) return undefined;
  const r = SPORTS_REPLY[lng(lang)];
  return { text: r.text, ask: r.ask, chips: r.chips.map((c) => ({ ...c })), sources: SPORTS_SOURCES.map((x) => ({ ...x })) };
}

// ---- 31 Dec (w30 hindi): "how do I become a lawyer?" gets one checked card (it was one line from the career table) ----
// Read on 31 Dec 2026: the Consortium of NLUs page https://consortiumofnlus.ac.in/clat-2027/ug-eligibility.html (CLAT 2027 UG: class 12 or equal with 45% marks, 40% for SC/ST/PwD; no upper age limit;
// students writing class 12 in March/April 2027 may apply too) and the All India Bar Examination site https://www.allindiabarexamination.com/ (run by the Bar Council of India; open to 3-year or 5-year LL.B
// students and graduates of BCI-recognised universities or colleges). The Bar Council of India's own site refused automated reading (403), so nothing is said from it. The 5-year BA LLB after class 12, CLAT as the
// usual test and the 3-year LLB after any degree are the table's own checked facts (ROUTES.law5, the lawyer entry). No salary, fee, rank or college is named.
const LAW_NOUN = String.raw`(?:(?:a|an|ek|एक)\s+)?(?:lawyers?|advocates?|vakil|वकील|एडवोकेट)`;
const LAW_ASK_BODY = [
  String.raw`how\s+(?:do|can|should|could)\s+i\s+(?:become|be)\s+${LAW_NOUN}(?:\s+in\s+india)?`, String.raw`how\s+to\s+(?:become|be)\s+${LAW_NOUN}(?:\s+in\s+india)?`,
  String.raw`${LAW_NOUN}\s+kaise\s+(?:bante|banate|banta|banti|bane|banen|banein|banu|banun|banoon)(?:\s+(?:hain|hai|hein))?`, String.raw`${LAW_NOUN}\s+banna\s+hai`, String.raw`${LAW_NOUN}\s+banne\s+ka\s+(?:tarika|raasta|rasta)(?:\s+kya\s+hai)?`,
  String.raw`${LAW_NOUN}\s+कैसे\s+(?:बनते\s+हैं|बनता\s+है|बनें|बने|बनूं|बनूँ|बना\s+जाता\s+है)`, String.raw`${LAW_NOUN}\s+बनना\s+है`, String.raw`${LAW_NOUN}\s+बनने\s+का\s+(?:तरीका|रास्ता)(?:\s+क्या\s+है)?`,
].join("|");
const LAW_ASK_RE = new RegExp(String.raw`^(?:(?:please|pls|tell\s+me|batao|bataiye|kripya|mujhe|main|कृपया|बताइए|बताओ|मुझे|मैं)\s+)*(?:${LAW_ASK_BODY})(?:\s+(?:please|pls|batao|bataiye|बताइए|बताओ))?$`, "iu");
const LAW_SOURCES: readonly Source[] = Object.freeze([
  { id: "law-clat-ug-eligibility", kind: "web", title: "Consortium of NLUs · CLAT 2027 UG eligibility", url: "https://consortiumofnlus.ac.in/clat-2027/ug-eligibility.html" },
  { id: "law-aibe", kind: "web", title: "All India Bar Examination (Bar Council of India)", url: "https://www.allindiabarexamination.com/" },
] as Source[]);
const LAW_CARD = {
  en: {
    text: "To become a lawyer in India you take a law degree, then a Bar exam:\n" +
      "- After class 12: a 5-year law degree (BA LLB), usually through the CLAT entrance test\n" +
      "- CLAT 2027: class 12 with 45% marks (40% for SC/ST/PwD); no upper age limit, and students writing class 12 in 2027 can apply too\n" +
      "- After any degree: a 3-year LLB, with its own entrance tests\n" +
      "- After the law degree: the Bar Council of India's All India Bar Examination, open to LL.B students and graduates of recognised law colleges",
    ask: "What draws you more: arguing cases in court, or giving advice and drafting contracts for people and companies?",
    chips: [{ label: "Court arguments", ask: "I like arguing cases in court. What should I do next?" }, { label: "Advice and contracts", ask: "I like giving advice and working on contracts. What should I do next?" }, { label: "Not sure yet", ask: "I am not sure yet which kind of law work I would like." }],
  },
  hl: {
    text: "India mein vakil banne ke liye pehle law degree, phir Bar exam hota hai:\n" +
      "- 12th ke baad: 5 saal ki law degree (BA LLB), aam taur par CLAT entrance test se\n" +
      "- CLAT 2027: 12th mein 45% marks (SC/ST/PwD ke liye 40%); umar ki koi upari seema nahi hai, aur 2027 mein 12th de rahe students bhi apply kar sakte hain\n" +
      "- Kisi bhi degree ke baad: 3 saal ki LLB, uske entrance tests alag hote hain\n" +
      "- Law degree ke baad: Bar Council of India ki All India Bar Examination, jo recognised law colleges ke LL.B students aur graduates ke liye hai",
    ask: "Aapko kya zyada pasand hai: court mein bahas karna, ya logon aur companies ko salah aur contracts mein madad dena?",
    chips: [{ label: "Court mein bahas", ask: "Mujhe court mein bahas karna pasand hai. Aage kya karun?" }, { label: "Salah aur contracts", ask: "Mujhe salah dena aur contracts par kaam karna pasand hai. Aage kya karun?" }, { label: "Abhi pata nahi", ask: "Mujhe abhi pata nahi ki law ka kaunsa kaam pasand aayega." }],
  },
  hi: {
    text: "भारत में वकील बनने के लिए पहले लॉ की डिग्री, फिर बार परीक्षा होती है:\n" +
      "- 12वीं के बाद: 5 साल की लॉ डिग्री (बीए एलएलबी), आमतौर पर क्लैट प्रवेश परीक्षा से\n" +
      "- क्लैट 2027: 12वीं में 45% अंक (अनुसूचित जाति, जनजाति और दिव्यांग श्रेणी के लिए 40%); उम्र की ऊपरी सीमा नहीं है, और 2027 में 12वीं दे रहे विद्यार्थी भी आवेदन कर सकते हैं\n" +
      "- किसी भी डिग्री के बाद: 3 साल की एलएलबी, उसकी प्रवेश परीक्षाएँ अलग होती हैं\n" +
      "- लॉ डिग्री के बाद: बार काउंसिल ऑफ़ इंडिया की ऑल इंडिया बार परीक्षा, जो मान्यता प्राप्त लॉ कॉलेजों के एलएलबी छात्रों और स्नातकों के लिए है",
    ask: "आपको क्या ज़्यादा पसंद है: अदालत में बहस करना, या लोगों और कंपनियों को सलाह और कॉन्ट्रैक्ट में मदद देना?",
    chips: [{ label: "अदालत में बहस", ask: "मुझे अदालत में बहस करना पसंद है। आगे क्या करूँ?" }, { label: "सलाह और कॉन्ट्रैक्ट", ask: "मुझे सलाह देना और कॉन्ट्रैक्ट पर काम करना पसंद है। आगे क्या करूँ?" }, { label: "अभी पता नहीं", ask: "मुझे अभी पता नहीं कि कानून का कौन सा काम पसंद आएगा।" }],
  },
} as const;
/** The bare "how do I become a lawyer?" ask of a guest in India (closed form: any other word, a place, a worry or a case leaves it undefined): the checked card with its two official pages. */
export function lawCareerReply(question: string, lang: ReplyLang, ctx: EntranceCtx = {}): FixedGuestReply | undefined {
  const own = question.split(" (about the earlier question: ")[0]!.split(" (follow-up to: ")[0]!;
  const t = own.normalize("NFC").replace(/\u093C/gu, "").toLowerCase().replace(/[’']/gu, "").replace(/[?!.,;:।()"]/gu, " ").replace(/\s+/gu, " ").trim();
  if (t.length === 0 || t.length > 80 || !LAW_ASK_RE.test(t) || !indiaOnly(t, ctx)) return undefined;
  const r = LAW_CARD[lng(lang)];
  return { text: r.text, ask: r.ask, chips: r.chips.map((c) => ({ ...c })), sources: withSources(LAW_SOURCES), general: false };
}

// ---- 30 Dec (w17): "what does a drone pilot do and how do I become one?" and "how much does it pay?" ----
// Read by the dispatcher on 30 Dec 2026 (asOf 30 Dec 2026): Drone Rules 2021, rule 33 (https://egazette.gov.in/WriteReadData/2021/229221.pdf): age 18 to 65, Class 10 pass from a recognised
// board, training at an authorised remote pilot training organisation and its tests; the organisation then applies for the Remote Pilot Certificate. Since the 2022 amendment the
// certificate is enough, no separate licence (http://civilaviation.gov.in/sdit-section). Pay: no official figure was found; a fixed pay reply was left out because the model path of "how much does it pay?" is pinned by w16-address.
const DRONE_SOURCES: readonly Source[] = Object.freeze([
  { id: "drone-rules-2021", kind: "web", title: "Drone Rules, 2021 (rule 33, remote pilot certificate)", url: "https://egazette.gov.in/WriteReadData/2021/229221.pdf" },
  { id: "drone-civil-aviation", kind: "web", title: "Ministry of Civil Aviation · Drones", url: "https://civilaviation.gov.in/sdit-section" },
] as Source[]);
const DRONE_PILOT_RE = /(?<![\p{L}\p{M}])drone\s+pilots?(?![\p{L}\p{M}])|ड्रोन\s+पायलट/iu;
const DRONE_BOTH_RE = /(?:what\s+(?:does|do)|kya\s+(?:kaam\s+)?karta|क्या\s+(?:काम\s+)?करता)[\s\S]*(?:how\s+(?:do|can|to)|kaise|कैसे)[\s\S]*(?:becom|ban|बन)/iu;
const DRONE_WORK = {
  en: { text: "A drone pilot plans a flight, checks the drone and the airspace rules, flies it (or watches an automatic flight) and brings back photos, maps or crop data\nTo become one in India:\n- Age: 18 to 65\n- Class 10 pass from a recognised board\n- Training: at an authorised remote pilot training organisation, then its tests\n- Certificate: the training organisation applies for your Remote Pilot Certificate; since 2022 that certificate is enough, no separate licence\nSource: Drone Rules 2021, rule 33", ask: "Which kind of drone work draws you most: mapping, farming or filming?" },
  hl: { text: "Drone pilot flight plan karta hai, drone aur airspace ke rules check karta hai, drone udata hai (ya automatic flight dekhta hai) aur photos, maps ya fasal ka data laata hai\nIndia mein drone pilot banne ke liye:\n- Umar: 18 se 65 saal\n- Manyata prapt board se 10th pass\n- Training: authorised remote pilot training organisation mein, phir uske tests\n- Certificate: training organisation aapke Remote Pilot Certificate ke liye apply karta hai; 2022 ke baad wahi certificate kaafi hai, alag licence nahi\nSource: Drone Rules 2021, rule 33", ask: "Drone ka kaunsa kaam aapko zyada pasand hai: mapping, kheti ya filming?" },
  hi: { text: "ड्रोन पायलट उड़ान की योजना बनाता है, ड्रोन और हवाई क्षेत्र के नियम जाँचता है, ड्रोन उड़ाता है (या अपने-आप चलती उड़ान पर नज़र रखता है) और फ़ोटो, नक्शे या फ़सल का डेटा लाता है\nभारत में ड्रोन पायलट बनने के लिए:\n- उम्र: 18 से 65 साल\n- मान्यता प्राप्त बोर्ड से 10वीं पास\n- ट्रेनिंग: अधिकृत रिमोट पायलट ट्रेनिंग संस्था में, फिर उसके टेस्ट\n- सर्टिफ़िकेट: ट्रेनिंग संस्था आपके रिमोट पायलट सर्टिफ़िकेट के लिए आवेदन करती है; 2022 के बाद वही सर्टिफ़िकेट काफ़ी है, अलग लाइसेंस नहीं\nस्रोत: ड्रोन नियम 2021, नियम 33", ask: "ड्रोन का कौन-सा काम आपको ज़्यादा पसंद है: मैपिंग, खेती या फ़िल्मिंग?" },
} as const;
/** The checked reply to a drone pilot ask: what the work is and how to become one (both parts); undefined for any other ask. */
export function dronePilotReply(question: string, lang: ReplyLang): FixedGuestReply | undefined {
  const own = question.split(" (about the earlier question: ")[0]!.normalize("NFC");
  if (!DRONE_PILOT_RE.test(own) && !DRONE_PILOT_RE.test(question)) return undefined;
  const l = lng(lang);
  // Review (30 Dec): the checked text holds no pay and no cost, so an ask that also wants one is answered by the normal way.
  if (/(?<![\p{L}\p{M}])(?:pay|paid|salar(?:y|ies)|earn\p{L}*|income|kamai|kamaa?t[aei]|kitna\s+paisa|cost|costs|price|fees?|kharch\p{L}*)(?![\p{L}\p{M}])|सैलरी|वेतन|कमाई|कमाता|कमाते|फ़ीस|फीस|खर्च/iu.test(own)) return undefined;
  if (DRONE_PILOT_RE.test(own) && DRONE_BOTH_RE.test(own)) return { ...DRONE_WORK[l], chips: [], sources: withSources(DRONE_SOURCES), general: false };
  return undefined;
}

// ---- 31 Dec (w24): "how much does it cost to become a pilot?" ----
// Read by the dispatcher on 31 Dec 2026 on https://www.igrua.gov.in/approved-courses (IGRUA, the Government of India flying academy): course fee ₹55 lakh for the full course to a
// Commercial Pilot Licence with instrument rating and multi-engine, no GST at present; about ₹2.5 lakh more for uniform and study material; hostel ₹2,000 a month (twin sharing), food on actual use.
// DGCA exam and licence fees are paid by the trainee; the airline type rating is not priced there. No figure for private academies was checked, so none is given.
const PILOT_COST_SOURCES: readonly Source[] = Object.freeze([
  { id: "igrua-approved-courses", kind: "web", title: "IGRUA · Approved courses (fee, hostel)", url: "https://www.igrua.gov.in/approved-courses" },
  { id: "igrua-selection-procedure", kind: "web", title: "IGRUA · Selection procedure (eligibility)", url: "https://www.igrua.gov.in/selection-procedure" },
] as Source[]);
const PILOT_COST = {
  en: { text: "At IGRUA, the Government of India's flying academy, the full pilot course costs ₹55 lakh (no GST at present). Other flying schools set their own fees\n- The course goes up to a Commercial Pilot Licence with instrument rating and multi-engine\n- Extra: about ₹2.5 lakh for uniform, study material and equipment; hostel ₹2,000 a month (room for two); food about ₹15,000 a month\n- You also pay the DGCA exam and licence fees yourself\n- To join: at least 17 years old, class 12 with physics, maths and English (at least 50% in each; 45% for SC/ST/OBC/EWS), an entrance test and a medical check\nSource: IGRUA approved courses and selection procedure", ask: "Are you taking physics and maths in class 11 and 12?" },
  hl: { text: "IGRUA, Government of India ki flying academy, mein poore pilot course ki fee ₹55 lakh hai (abhi GST nahi lagta). Dusre flying schools apni fee khud tay karte hain\n- Course Commercial Pilot Licence tak jaata hai, instrument rating aur multi-engine ke saath\n- Upar se: uniform, study material aur equipment ke liye lagbhag ₹2.5 lakh; hostel ₹2,000 mahina (do logon ka kamra); khana lagbhag ₹15,000 mahina\n- DGCA exam aur licence fee aapko khud bharni hoti hai\n- Join karne ke liye: umar kam se kam 17 saal, 12th mein physics, maths aur English (har ek mein kam se kam 50%; SC/ST/OBC/EWS ke liye 45%), entrance test aur medical check\nSource: IGRUA approved courses aur selection procedure", ask: "Kya aapke paas 11th aur 12th mein physics aur maths hai?" },
  hi: { text: "IGRUA, भारत सरकार की उड़ान अकादमी, में पूरे पायलट कोर्स की फ़ीस ₹55 लाख है (अभी जीएसटी नहीं लगता)। दूसरे उड़ान स्कूल अपनी फ़ीस खुद तय करते हैं\n- कोर्स कमर्शियल पायलट लाइसेंस तक जाता है, इंस्ट्रूमेंट रेटिंग और मल्टी-इंजन के साथ\n- ऊपर से: यूनिफ़ॉर्म, पढ़ाई की सामग्री और उपकरण के लिए लगभग ₹2.5 लाख; हॉस्टल ₹2,000 महीना (दो लोगों का कमरा); खाना लगभग ₹15,000 महीना\n- डीजीसीए की परीक्षा और लाइसेंस की फ़ीस आपको खुद भरनी होती है\n- शामिल होने के लिए: उम्र कम से कम 17 साल, 12वीं में भौतिकी, गणित और अंग्रेज़ी (हर एक में कम से कम 50%; अनुसूचित जाति, जनजाति, ओबीसी और ईडब्ल्यूएस के लिए 45%), प्रवेश परीक्षा और मेडिकल जाँच\nस्रोत: IGRUA के मान्य कोर्स और चयन प्रक्रिया", ask: "क्या आपके पास 11वीं और 12वीं में भौतिकी और गणित है?" },
} as const;
const PILOT_WORD_RE = /(?<![\p{L}\p{M}])(?:pilots?|piolts?|pilott?s?)(?![\p{L}\p{M}])|पायलट|पाइलट/iu;
// 31 Dec (w24 review): the course words; "cpl" counts as a pilot word only beside one of them (not alone: tickets of a cricket league).
const PILOT_COURSE_RE = /(?<![\p{L}\p{M}])(?:courses?|fees?|licen[cs]es?|lis[ae]nces?|training)(?![\p{L}\p{M}])|kitne\s+k[aei]\s+(?:hai|hain|hota|hoti|hoga|hogi|pad\p{L}*)(?![\p{L}\p{M}])|फीस|फ़ीस|कोर्स|लाइसेंस|ट्रेनिंग/iu;
const pilotWord = (t: string): boolean => PILOT_WORD_RE.test(t) || (/(?<![\p{L}\p{M}])cpl(?![\p{L}\p{M}])/iu.test(t) && PILOT_COURSE_RE.test(t));
const PILOT_BAD_RE = new RegExp([
  String.raw`(?<![\p{L}\p{M}])(?:drones?|pay|paid|salar(?:y|ies)|earn\p{L}*|income|kamai|kamaa?t[aei]|packages?|projects?|studies|study|programs?|programmes?|ppl|private|helicopters?|choppers?|rotary|ticket|tickets|fares?|airfare|scholarships?|loans?|emi|nda|afcat|army|navy|air\s*force|airforce|defen[cs]e|abroad|overseas|foreign|videsh|usa|us|uk|america|canada|australia|germany|ireland|dubai|singapore|zealand|england|france|europe|compare|compared|versus|vs|or|better|safe|safety|hostel|food|mess|exams?|tests?|series|match(?:es)?|cricket|leagues?|dates?|age|umar|umr)(?![\p{L}\p{M}])`,
  "ड्रोन|हेली\\s*(?:कॉप्टर|काप्टर)|हेलिकॉप्टर|हेलिकाप्टर|रोटरी|सैलरी|वेतन|कमाई|कमाता|कमाते|पैकेज|प्रोजेक्ट|स्कॉलरशिप|छात्रवृत्ति|लोन|वायुसेना|वायु\\s*सेना|एयर\\s*फ़?ोर्स|सेना|एनडीए|विदेश|अमेरिका|कनाडा|ऑस्ट्रेलिया|जर्मनी|आयरलैंड|दुबई|बनाम|टिकट|किराया|परीक्षा|टेस्ट|मैच|क्रिकेट|उम्र|\\s(?:या|ya)\\s",
].join("|"), "iu");
const PILOT_MONEY_RE = /(?<![\p{L}\p{M}])(?:costs?|fees?|expenses?|expenditure|budget|kharch\p{L}*|kharcha|lagat|price|prices|paisa|paise|rupay[ea]?|rupees|lakhs?|money|expensive|costly|mehe?n?ga|mehe?n?gi|how\s+much\s+(?:is|for)|kitne\s+k[aei]\s+(?:hai|hain|hota|hoti|hoga|hogi|pad\p{L}*))(?![\p{L}\p{M}])|खर्च|खर्चा|खर्चे|लागत|फीस|फ़ीस|पैसा|पैसे|रुपये|लाख|महँगा|महंगा|महंगी|महँगी/iu;
const PILOT_BECOME_RE = /(?<![\p{L}\p{M}])(?:becom\p{L}*|be|bn\p{L}*|ban\p{L}*|bann\p{L}*|train\p{L}*|courses?|licen[cs]es?|flying|academy|school|schools|institute|study|padh\p{L}*|learn\p{L}*|seekh\p{L}*|join\p{L}*)(?![\p{L}\p{M}])|बन\p{M}*\p{L}*|ट्रेनिंग|कोर्स|लाइसेंस|अकादमी|पढ\p{M}*\p{L}*|सीख\p{L}*/iu;
/** The words a bare cost follow-up ("how much does it cost?", "iska kharcha kitna hai?") may hold; any other word means it is about something else. */
const PILOT_FOLLOW_WORDS: ReadonlySet<string> = new Set(("and aur also how much what is are the does do will would it its this that all cost costs fee fees expense expenses kharch kharcha kharche lagat price prices money expensive costly mehenga mehnga to come comes aata aati aate aayega aayegi kitna kitni kitne hai hain hoga hogi ka ki ke iska iski isme isse kya ye yeh me mein total about paisa paise lagega lagegi lagenge " +
  // 31 Dec (hand check): "how much does the training cost?" right after "How do I become a pilot?" is the same cost ask.
  "a an in for full whole entire india training trainings course courses licence licences license flying flight simulator cadet poora poori poore pure pura puri padhai ट्रेनिंग कोर्स लाइसेंस लाइसेन्स भारत पूरा पूरी पूरे पढाई " +
  "और भी कितना कितनी कितने क्या है हैं होगा होगी इसका इसकी इसके इसमें इसमे यह ये खर्च खर्चा फीस फ़ीस लागत आता आती आएगा आएगी लगेगा लगेगी कुल का की के में").split(" "));
/** The checked reply to "how much does it cost to become a pilot in India?" (also a bare cost follow-up after such a talk); undefined for any other ask. */
export function pilotCostReply(question: string, lang: ReplyLang): FixedGuestReply | undefined {
  const m = /^([\s\S]*?)(?: \((?:follow-up to: "([\s\S]*)"|about the earlier question: ([\s\S]*))\))?$/u.exec(question.normalize("NFC").replace(/\u093C/gu, ""));
  if (m === null) return undefined;
  const own = m[1]!.replace(/[’']/gu, "").trim(), carried = (m[2] ?? m[3] ?? "").trim();
  if (crisisGuard(question).level !== "none" || stressSignal(question) || HARD_LINE_RE.test(own)) return undefined;
  if (own.length === 0 || own.length > 120 || !PILOT_MONEY_RE.test(own) || PILOT_BAD_RE.test(own) || careerNamesIn(own).some((c) => c !== "pilot")) return undefined;
  if (pilotWord(own)) { if (!(PILOT_BECOME_RE.test(own) || PILOT_COURSE_RE.test(own)) || carried !== "") return undefined; }
  else {
    // A bare cost follow-up: only filler words, and the one earlier question is itself a pilot ask without any of the other words.
    const words = own.toLowerCase().replace(/[?!.,;:।()"]/gu, " ").split(/\s+/u).filter((w) => w !== "");
    if (carried === "" || words.length > 9 || !words.every((w) => PILOT_FOLLOW_WORDS.has(w)) || (/(?<![\p{L}\p{M}])flights?(?![\p{L}\p{M}])/iu.test(own) && !/(?<![\p{L}\p{M}])(?:training|course|licen[cs]e)/iu.test(own))) return undefined; // "how much is the flight?" is a ticket
    if (!pilotWord(carried) || !PILOT_BECOME_RE.test(carried) || PILOT_BAD_RE.test(carried) || careerNamesIn(carried).some((c) => c !== "pilot")) return undefined;
  }
  return { ...PILOT_COST[lng(lang)], chips: [], sources: withSources(PILOT_COST_SOURCES), general: false };
}

// ---- 30 Dec (w17): a checked next step for a guest who has settled on, or is choosing between, fields the chat knows ----
// Same words on every device, never the model. The field is read only from closed words of the ask itself and of the one earlier question it follows; nothing else crosses.
// Every line is a plain suggestion from general knowledge (no figure, no company or site name); the one page named is the Career Library that this site shows beside every answer.
type NextField = "design" | "cs" | "data" | "animation" | "commerce" | "medicine" | "law" | "sports" | "engineering" | "teaching" | "civil";
const NEXT_FIELD_RES: ReadonlyArray<readonly [NextField, RegExp]> = [
  ["design", new RegExp(`${L}(?:design(?:er|ers|ing)?|graphic|ux|ui)${R}|${L}(?:डिजाइन|डिजाइनर|डिज़ाइन|डिज़ाइनर)${R}`, "iu")],
  ["cs", new RegExp(`${L}(?:computer\\s+science|computers?|coding|coder|programming|programmer|software|bca)${R}|${L}(?:कंप्यूटर|कम्प्यूटर|कोडिंग|प्रोग्रामिंग|सॉफ्टवेयर|साइंस\\s+कंप्यूटर)${R}`, "iu")],
  ["data", new RegExp(`${L}(?:data\\s+(?:science|scientist|analyst|analytics)|statistics|डेटा\\s+साइंस|डाटा\\s+साइंस)${R}`, "iu")],
  ["animation", new RegExp(`${L}(?:animation|animator|vfx|game\\s+design(?:er)?|gaming|एनिमेशन|गेम\\s+डिजाइन|गेम\\s+डिज़ाइन)${R}`, "iu")],
  ["commerce", new RegExp(`${L}(?:commerce|finance|financial|accounting|accountancy|ca|chartered\\s+accountant|bcom|कॉमर्स|फाइनेंस|अकाउंट\\p{L}*)${R}`, "iu")],
  ["medicine", new RegExp(`${L}(?:doctor|doctors|medicine|medical|mbbs|neet|biology|nursing|डॉक्टर|मेडिकल|मेडिसिन|बायोलॉजी|जीव\\s+विज्ञान)${R}`, "iu")],
  ["law", new RegExp(`${L}(?:law|lawyer|advocate|llb|judge|वकील|कानून|लॉ)${R}`, "iu")],
  ["sports", new RegExp(`${L}(?:sports?|athlete|athletics|cricketer|footballer|khel|खेल|स्पोर्ट्स)${R}`, "iu")],
  ["engineering", new RegExp(`${L}(?:engineering|engineer|btech|jee|mechanical|civil\\s+engineer\\p{L}*|electrical|इंजीनियर|इंजीनियरिंग)${R}`, "iu")],
  ["teaching", new RegExp(`${L}(?:teaching|teacher|professor|lecturer|शिक्षक|टीचर|अध्यापक)${R}`, "iu")],
  ["civil", new RegExp(`${L}(?:civil\\s+services?|ias|ips|upsc|collector|आईएएस|यूपीएससी|सिविल\\s+सर्विस\\p{L}*)${R}`, "iu")],
];
interface NextText { readonly name: Words; readonly week: Words; readonly school: Words; readonly ask: Words }
const NEXT_TEXT: Readonly<Record<NextField | "both", NextText>> = {
  both: {
    name: { en: "design and computer science", hl: "design aur computer science", hi: "डिज़ाइन और कंप्यूटर साइंस" },
    week: { en: "make a small web page about something you like: draw the layout on paper first, then build it with HTML and CSS, so one page uses both your drawing and your coding",
      hl: "apni pasand ke kisi topic par ek chhota web page banayein: pehle layout kagaz par draw karein, phir HTML aur CSS se banayein, taaki ek hi page mein drawing aur coding dono aayein",
      hi: "अपनी पसंद के किसी विषय पर एक छोटा वेब पेज बनाएँ: पहले लेआउट कागज़ पर बनाएँ, फिर HTML और CSS से बनाएँ, ताकि एक ही पेज में ड्रॉइंग और कोडिंग दोनों आएँ" },
    school: { en: "ask your teacher whether your school offers Computer Science or Informatics Practices in Class 11, and keep drawing or art in your week",
      hl: "apne teacher se poochhein ki school Class 11 mein Computer Science ya Informatics Practices deta hai ya nahi, aur apni drawing ya art jaari rakhein",
      hi: "अपने टीचर से पूछें कि स्कूल 11वीं में कंप्यूटर साइंस या इन्फॉर्मेटिक्स प्रैक्टिसेस देता है या नहीं, और अपनी ड्रॉइंग या आर्ट जारी रखें" },
    ask: { en: "Which part did you enjoy more, drawing the page or building it?", hl: "Aapko kya zyada pasand aaya, page draw karna ya use banana?", hi: "आपको क्या ज़्यादा पसंद आया, पेज बनाना (ड्रॉ करना) या उसे कोड करना?" },
  },
  design: {
    name: { en: "design", hl: "design", hi: "डिज़ाइन" },
    week: { en: "design a poster or a logo for a school event: sketch three ideas on paper, pick one and finish it neatly", hl: "school event ke liye ek poster ya logo design karein: kagaz par teen idea sketch karein, ek chunkar use saaf-suthra poora karein", hi: "स्कूल के किसी कार्यक्रम के लिए एक पोस्टर या लोगो डिज़ाइन करें: कागज़ पर तीन आइडिया बनाएँ, एक चुनकर उसे साफ़-सुथरा पूरा करें" },
    school: { en: "ask your teacher which art or design subjects your school offers", hl: "apne teacher se poochhein ki school mein art ya design ke kaunse subjects milte hain", hi: "अपने टीचर से पूछें कि स्कूल में आर्ट या डिज़ाइन के कौन-से विषय मिलते हैं" },
    ask: { en: "What would you most like to design?", hl: "Aap sabse zyada kya design karna chahenge?", hi: "आप सबसे ज़्यादा क्या डिज़ाइन करना चाहेंगे?" },
  },
  cs: {
    name: { en: "computer science", hl: "computer science", hi: "कंप्यूटर साइंस" },
    week: { en: "write a small program that solves one everyday problem, such as a quiz or a timetable maker, and run it until it works", hl: "ek chhota program likhein jo roz ki ek samasya hal kare, jaise quiz ya timetable banane wala, aur use chalakar theek karein", hi: "एक छोटा प्रोग्राम लिखें जो रोज़ की एक समस्या हल करे, जैसे क्विज़ या टाइमटेबल बनाने वाला, और उसे चलाकर ठीक करें" },
    school: { en: "ask your teacher whether your school offers Computer Science or Informatics Practices, and keep your maths strong", hl: "apne teacher se poochhein ki school Computer Science ya Informatics Practices deta hai ya nahi, aur maths majboot rakhein", hi: "अपने टीचर से पूछें कि स्कूल कंप्यूटर साइंस या इन्फॉर्मेटिक्स प्रैक्टिसेस देता है या नहीं, और गणित मज़बूत रखें" },
    ask: { en: "What would you most like a program of yours to do?", hl: "Aapka program sabse zyada kya karna chahiye?", hi: "आपका प्रोग्राम सबसे ज़्यादा क्या करे, यह आप क्या चाहेंगे?" },
  },
  data: {
    name: { en: "data", hl: "data", hi: "डेटा" },
    week: { en: "collect a small list of numbers you care about, such as your test marks or cricket scores, and draw a chart that shows what changed", hl: "apni pasand ke kuch numbers ki chhoti list jodein, jaise test marks ya cricket scores, aur ek chart banayein jo dikhaye kya badla", hi: "अपनी पसंद के कुछ आँकड़ों की छोटी सूची जोड़ें, जैसे टेस्ट के अंक या क्रिकेट स्कोर, और एक चार्ट बनाएँ जो दिखाए क्या बदला" },
    school: { en: "if you are choosing for Class 11, pick Maths, and ask whether your school offers Computer Science or Statistics", hl: "agar aap Class 11 ke liye chun rahe hain, to Maths chunein, aur poochhein ki school Computer Science ya Statistics deta hai ya nahi", hi: "अगर आप 11वीं के लिए चुन रहे हैं, तो गणित चुनें, और पूछें कि स्कूल कंप्यूटर साइंस या सांख्यिकी देता है या नहीं" },
    ask: { en: "Which numbers would you like to understand better?", hl: "Aap kin numbers ko behtar samajhna chahenge?", hi: "आप किन आँकड़ों को बेहतर समझना चाहेंगे?" },
  },
  animation: {
    name: { en: "animation and games", hl: "animation aur games", hi: "एनिमेशन और गेम" },
    week: { en: "draw a short flip-book of a bouncing ball on the corners of a notebook, then change one thing and see what happens", hl: "notebook ke kono par uchhalti gend ki chhoti flip-book draw karein, phir ek cheez badalkar dekhein kya hota hai", hi: "नोटबुक के कोनों पर उछलती गेंद की छोटी फ्लिप-बुक बनाएँ, फिर एक चीज़ बदलकर देखें क्या होता है" },
    school: { en: "ask your teacher about art and Computer Science subjects in Class 11", hl: "apne teacher se Class 11 ke art aur Computer Science subjects ke baare mein poochhein", hi: "अपने टीचर से 11वीं के आर्ट और कंप्यूटर साइंस विषयों के बारे में पूछें" },
    ask: { en: "Do you enjoy drawing the characters or planning how a game works?", hl: "Aapko characters draw karna pasand hai ya game ka plan banana?", hi: "आपको किरदार बनाना पसंद है या गेम का प्लान बनाना?" },
  },
  commerce: {
    name: { en: "commerce and finance", hl: "commerce aur finance", hi: "कॉमर्स और फाइनेंस" },
    week: { en: "write down every rupee you spend for one week and add it up on Sunday to see where it went", hl: "ek hafte tak har rupaya jo kharch karein likhein, aur Sunday ko jodkar dekhein kahan gaya", hi: "एक हफ़्ते तक हर रुपया जो खर्च करें लिखें, और रविवार को जोड़कर देखें कहाँ गया" },
    school: { en: "look at Accountancy, Business Studies and Economics, the Class 11 commerce subjects, and ask whether your school offers Maths with them", hl: "Class 11 commerce ke subjects Accountancy, Business Studies aur Economics dekhein, aur poochhein ki school unke saath Maths deta hai ya nahi", hi: "11वीं कॉमर्स के विषय अकाउंटेंसी, बिज़नेस स्टडीज़ और अर्थशास्त्र देखें, और पूछें कि स्कूल उनके साथ गणित देता है या नहीं" },
    ask: { en: "Does keeping track of money feel interesting or boring to you?", hl: "Paison ka hisaab rakhna aapko dilchasp lagta hai ya boring?", hi: "पैसों का हिसाब रखना आपको दिलचस्प लगता है या उबाऊ?" },
  },
  medicine: {
    name: { en: "medicine and biology", hl: "medicine aur biology", hi: "मेडिसिन और बायोलॉजी" },
    week: { en: "read one chapter of your Biology book on how a part of the body works and explain it in your own words to someone at home", hl: "apni Biology book ka ek chapter padhein ki sharir ka ek hissa kaise kaam karta hai, aur ghar par kisi ko apne shabdon mein samjhayein", hi: "अपनी बायोलॉजी की किताब का एक अध्याय पढ़ें कि शरीर का एक हिस्सा कैसे काम करता है, और घर पर किसी को अपने शब्दों में समझाएँ" },
    school: { en: "if you are choosing for Class 11, check that your school offers Biology with Physics and Chemistry in science", hl: "agar aap Class 11 ke liye chun rahe hain, to dekhein ki school science mein Biology, Physics aur Chemistry ke saath deta hai", hi: "अगर आप 11वीं के लिए चुन रहे हैं, तो देखें कि स्कूल साइंस में बायोलॉजी, फ़िज़िक्स और केमिस्ट्री के साथ देता है" },
    ask: { en: "Which part of the body would you like to understand first?", hl: "Aap sharir ka kaunsa hissa pehle samajhna chahenge?", hi: "आप शरीर का कौन-सा हिस्सा पहले समझना चाहेंगे?" },
  },
  law: {
    name: { en: "law", hl: "law", hi: "कानून" },
    week: { en: "read one short newspaper report of a court case and write two lines on what each side argued", hl: "kisi court case ki ek chhoti akhbaar report padhein aur likhein ki dono taraf ne kya daleel di", hi: "किसी अदालती मामले की एक छोटी अखबारी रिपोर्ट पढ़ें और दो पंक्तियों में लिखें कि दोनों पक्षों ने क्या तर्क दिया" },
    school: { en: "any stream can lead to law, so choose subjects you can score in, and join a debate or speaking activity at school", hl: "kisi bhi stream se law mein ja sakte hain, isliye jin subjects mein achhe number aa sakein wahi chunein, aur school ki debate ya bolne ki activity mein judein", hi: "किसी भी स्ट्रीम से कानून में जा सकते हैं, इसलिए जिन विषयों में अच्छे अंक आएँ वही चुनें, और स्कूल की डिबेट या बोलने की गतिविधि में जुड़ें" },
    ask: { en: "What kind of problem would you like to argue for someone?", hl: "Aap kisi ke liye kis tarah ki samasya par bahas karna chahenge?", hi: "आप किसी के लिए किस तरह की समस्या पर बहस करना चाहेंगे?" },
  },
  sports: {
    name: { en: "sports", hl: "sports", hi: "खेल" },
    week: { en: "keep a training log this week: what you practised, for how long and how you felt", hl: "is hafte ek training log rakhein: kya practice kiya, kitni der aur kaisa laga", hi: "इस हफ़्ते एक ट्रेनिंग लॉग रखें: क्या अभ्यास किया, कितनी देर और कैसा लगा" },
    school: { en: "ask your physical education teacher about school and district competitions you can join", hl: "apne physical education teacher se un school aur district competitions ke baare mein poochhein jinmein aap ja sakte hain", hi: "अपने शारीरिक शिक्षा के टीचर से स्कूल और ज़िला प्रतियोगिताओं के बारे में पूछें जिनमें आप जा सकते हैं" },
    ask: { en: "Do you want to play, or work around sport, like coaching?", hl: "Aap khelna chahte hain, ya khel ke aas-paas kaam, jaise coaching?", hi: "आप खेलना चाहते हैं, या खेल के आसपास काम, जैसे कोचिंग?" },
  },
  engineering: {
    name: { en: "engineering", hl: "engineering", hi: "इंजीनियरिंग" },
    week: { en: "build or repair one small thing at home, such as a paper bridge that holds a book or a simple circuit kit, and note what failed first", hl: "ghar par ek chhoti cheez banayein ya theek karein, jaise kitaab sambhalne wala paper bridge ya simple circuit kit, aur likhein pehle kya fail hua", hi: "घर पर एक छोटी चीज़ बनाएँ या ठीक करें, जैसे किताब सँभालने वाला पेपर ब्रिज या सरल सर्किट किट, और लिखें पहले क्या फेल हुआ" },
    school: { en: "if you are choosing for Class 11, pick Physics, Chemistry and Maths", hl: "agar aap Class 11 ke liye chun rahe hain, to Physics, Chemistry aur Maths chunein", hi: "अगर आप 11वीं के लिए चुन रहे हैं, तो फ़िज़िक्स, केमिस्ट्री और गणित चुनें" },
    ask: { en: "What would you most like to build?", hl: "Aap sabse zyada kya banana chahenge?", hi: "आप सबसे ज़्यादा क्या बनाना चाहेंगे?" },
  },
  teaching: {
    name: { en: "teaching", hl: "teaching", hi: "शिक्षण" },
    week: { en: "teach one topic you know well to a younger child or a friend for a few minutes, and ask what was unclear", hl: "jo topic achhe se aata hai use kisi chhote bachche ya dost ko kuch minute sikhayein, aur poochhein kya samajh nahi aaya", hi: "जो विषय अच्छी तरह आता है उसे किसी छोटे बच्चे या दोस्त को कुछ मिनट सिखाएँ, और पूछें क्या समझ नहीं आया" },
    school: { en: "choose the subjects you would enjoy teaching, and ask a teacher you like how they chose theirs", hl: "wahi subjects chunein jo aap padhana pasand karenge, aur apne pasandida teacher se poochhein unhone apne kaise chune", hi: "वही विषय चुनें जिन्हें आप पढ़ाना पसंद करेंगे, और अपने पसंदीदा टीचर से पूछें उन्होंने अपने कैसे चुने" },
    ask: { en: "Which subject would you most like to teach?", hl: "Aap kaunsa subject sabse zyada padhana chahenge?", hi: "आप कौन-सा विषय सबसे ज़्यादा पढ़ाना चाहेंगे?" },
  },
  civil: {
    name: { en: "civil services", hl: "civil services", hi: "सिविल सेवा" },
    week: { en: "read one newspaper editorial each day this week and write one line on what it argued", hl: "is hafte roz ek akhbaar ka sampadkiya padhein aur ek line mein likhein ki usne kya kaha", hi: "इस हफ़्ते रोज़ एक अखबार का संपादकीय पढ़ें और एक पंक्ति में लिखें कि उसमें क्या कहा गया" },
    school: { en: "look at History, Geography and Political Science, which any stream can take, and keep your marks steady", hl: "History, Geography aur Political Science dekhein, jo koi bhi stream le sakti hai, aur apne number sthir rakhein", hi: "इतिहास, भूगोल और राजनीति विज्ञान देखें, जो कोई भी स्ट्रीम ले सकती है, और अपने अंक स्थिर रखें" },
    ask: { en: "Which public problem would you most like to work on?", hl: "Aap kis sarvajanik samasya par sabse zyada kaam karna chahenge?", hi: "आप किस सार्वजनिक समस्या पर सबसे ज़्यादा काम करना चाहेंगे?" },
  },
};
const NEXT_FRAME = {
  en: (n: string) => ({ lead: `A small first step for ${n}:`, week: "This week:", school: "At school:", site: `On this site: open the Career Library and read what ${n} involves` }),
  hl: (n: string) => ({ lead: `${n} ke liye ek chhota pehla kadam:`, week: "Is hafte:", school: "School mein:", site: `Is site par: Career Library kholein aur dekhein ki ${n} mein kya hota hai` }),
  hi: (n: string) => ({ lead: `${n} के लिए एक छोटा पहला कदम:`, week: "इस हफ़्ते:", school: "स्कूल में:", site: `इस साइट पर: करियर लाइब्रेरी खोलें और देखें कि ${n} में क्या होता है` }),
} as const;
const NEXT_DOUBT_RE = /(?<![\p{L}\p{M}])(?:(?:am\s+)?not\s+(?:so\s+|very\s+|really\s+)?sure|(?:can't|cannot|can\s+not|cant)\s+(?:decide|choose)|(?:don't|dont|do\s+not)\s+(?:really\s+)?know|no\s+idea|nahin?\s+pata|pata\s+nahin?|samajh\s+(?:mein\s+|me\s+)?nahin?|नहीं\s+पता|पता\s+नहीं|समझ\s+(?:में\s+)?नहीं)(?![\p{L}\p{M}])/giu;
const NEXT_NOT_OWN_RE = new RegExp(`${L}(?:not|no|never|cannot|cant|dont|doesnt|didnt|\\p{L}+n't|nahin?|nhi|mat|without|except|नहीं|नही|मत|ना|न`
  + `|hate|hates|dislike|afraid|scared?|fear|worried|bor(?:ed|ing)|darr?|nafrat|डर|डरता|डरती|नफरत|बोरिंग`
  + `|parents?|father|mother|dad|daddy|mom|mum|papa|mummy|family|pitaji|brother|sister|bhai|behen|didi|friends?|son|daughter|beta|beti|ghar\\s*wale|पापा|मम्मी|पिता|पिताजी|माता|माँ|मां|भाई|बहन|दीदी|दोस्त|बेटा|बेटी|घर\\s*वाले|परिवार`
  + `|(?:class|grade|std|standard|kaksha|कक्षा|क्लास)\\s*[1-8](?!\\d)|(?<!\\d)[1-8](?:st|nd|rd|th)|graduat\\p{L}*|employed|working|i\\s+work|job\\s+kart[ai]|(?:final|1st|2nd|3rd|4th|first|second|third|fourth)\\s+year)${R}`, "iu");
/** The fields a text names by its closed words, in the order they stand. */
const nextFieldsIn = (text: string): NextField[] => NEXT_FIELD_RES.flatMap(([f, re]) => { const m = re.exec(text); return m === null ? [] : [{ f, at: m.index }]; }).sort((a, b) => a.at - b.at).map((x) => x.f);
/**
 * A next-step ask ("what is my next step?") of a guest whose talk is about one field, or a choice between design and computer science: one small thing to do this week, one thing to check
 * at school, one page of this site and one short question, from the closed texts above. The field is read from the ask and from the single earlier question it follows; undefined for
 * every other ask, for a talk with no such field, with more than two, or for an ask that shows stress.
 */
export function nextStepReply(question: string, lang: ReplyLang): FixedGuestReply | undefined {
  const m = /^([\s\S]*?)\s*\((?:follow-up to: "([^"]*)"|about the earlier question: ([^)]*))\)\s*$/u.exec(question);
  const own = (m?.[1] ?? question).normalize("NFC"), before = (m?.[2] ?? m?.[3] ?? "").normalize("NFC");
  if (!isNextStepAsk(own, true) || stressSignal(question) || crisisGuard(question).level !== "none") return undefined;
  const clean = (t: string): string => t.replace(/\u093C/gu, "").replace(/ड़/gu, "ड").replace(/ढ़/gu, "ढ");
  const talk = clean(`${before} ${own}`);
  // Study abroad is another talk (Vidysea's); a country or the word abroad leaves the ask to the normal way.
  if (countriesInLocalized(talk).length > 0 || /(?<![\p{L}\p{M}])(?:abroad|overseas|videsh|study\s+in|विदेश)(?![\p{L}\p{M}])/iu.test(talk)) return undefined;
  const fields = nextFieldsIn(talk);
  if (fields.length === 0 || fields.length > 2 || stressSignal(before)) return undefined;
  // A talk that has moved to fees, admission or a college goes on about that, not about a first project in the field.
  if (/(?<![\p{L}\p{M}])(?:fees?|costs?|kharch\p{L}*|admissions?|appl(?:y|ying|ications?)|colleges?|universit(?:y|ies)|scholarships?|loans?|salar(?:y|ies))(?![\p{L}\p{M}])|फीस|खर्च|एडमिशन|दाखिल|प्रवेश|कॉलेज|यूनिवर्सिटी|स्कॉलरशिप|छात्रवृत्ति|लोन|सैलरी|वेतन/iu.test(talk)) return undefined;
  // Review (30 Dec): a field the student turns down or fears, one somebody else wants for them, and a younger child, a graduate or a working person are the model's; "not sure" is only doubt.
  if (NEXT_NOT_OWN_RE.test(talk.replace(/[\u2018\u2019\u02BC]/gu, "'").replace(NEXT_DOUBT_RE, " "))) return undefined;
  // A choice between two things where one is no field of ours ("architecture or engineering") is the model's; only the known pair answers a choice.
  const choice = /(?<![\p{L}\p{M}])(?:or|ya|vs|versus|between)(?![\p{L}\p{M}])|(?:^|\s)(?:या|बनाम)(?:\s|$)|(?<![\p{L}\p{M}])aur\s+[\p{L}\p{M} ]*\s+mein\s+se(?![\p{L}\p{M}])/iu.test(before) || /(?<![\p{L}\p{M}])(?:or|ya|vs)(?![\p{L}\p{M}])|(?:^|\s)या(?:\s|$)/iu.test(own);
  if (choice && !(fields.length === 2 && fields.includes("design") && fields.includes("cs"))) return undefined;
  const key: NextField | "both" | undefined = fields.length === 1 ? fields[0] : fields.includes("design") && fields.includes("cs") ? "both" : undefined;
  if (key === undefined) return undefined;
  const l = lng(lang), t = NEXT_TEXT[key], f = NEXT_FRAME[l](t.name[l]);
  return { text: [f.lead, `- ${f.week} ${t.week[l]}`, `- ${f.school} ${t.school[l]}`, `- ${f.site}`].join("\n"), ask: t.ask[l], chips: [], sources: [], general: true };
}

// ---- 30 Dec (w16 X3): checked guest replies, the same words on every device, no model call ----
// Pages read on 30 Dec 2026: IAI "What does an actuary do?" (actuariesindia.org/what-does-actuaries-do), UPSC examination calendar (lists the Indian Economic Service /
// Indian Statistical Service Examination), NID admissions (DAT), NATA (nata.in), AICTE Approval Process Handbook 2024-27 clause 6.13 (a diploma holder of an Indian institution may
// enter the second year of a degree course), CBSE curriculum 2026-27 (Computer Science and Informatics Practices for classes 11 and 12). Figures come from CAREERS/ROUTES above.
// A fact no page above holds is worded as general information or left out. Lines carry no full stop, so the two-sentence cut keeps every line.
const src = (id: string, title: string, url: string): Source => ({ id, kind: "web", title, url }) as Source;
const IAI_SRC = src("w16-iai-actuary", "Institute of Actuaries of India · What does an actuary do?", "https://www.actuariesindia.org/what-does-actuaries-do");
const IAI_CRED_SRC = src("w16-iai-credentials", "Institute of Actuaries of India · Actuarial credentials (13 subjects, 3 years of experience)", "https://www.actuariesindia.org/actuarial-credentials");
const UPSC_SRC = src("w16-upsc-calendar", "UPSC · Examination calendar (Indian Economic Service exam)", "https://upsc.gov.in/examination-calendar/");
const NID_SRC = src("w16-nid-dat", "NID · Admissions (NID DAT)", "https://admissions.nid.edu/");
const NATA_SRC = src("w16-nata", "NATA · National Aptitude Test in Architecture", "https://www.nata.in/");
const AICTE_SRC = src("w16-aicte-lateral", "AICTE · Approval Process Handbook 2024-27 (lateral entry to the second year)", "https://www.aicte.gov.in/sites/default/files/approval/APH%20Final.pdf");
const CBSE_SRC = src("w16-cbse-curriculum", "CBSE Academic · Curriculum 2026-27 (Computer Science, Informatics Practices)", "https://cbseacademic.nic.in/curriculum_2027.html");
export interface FixedGuestReply { text: string; ask: string; chips: { label: string; ask: string }[]; sources: Source[]; /** No page holds the text: the reply is shown as general information. */ general: boolean }
const withSources = (sources: readonly Source[]): Source[] => sources.map((x) => ({ ...x }));

const normAsk = (q: string): string => q.normalize("NFC").replace(/\u093C/gu, "").toLowerCase().replace(/[’']/gu, "").replace(/[?!.,;:।()"“”\-–]/gu, " ").replace(/\s+/gu, " ").trim();
/** Words that may stand around the liked subject of a careers ask; any other word means the student said more, and the model answers. */
const LIST_FILL = new Set(("which what are is there good best right suitable great nice career careers job jobs option options for someone somebody anyone a an the student person people who that likes like love loves enjoy enjoys i me my can could should would choose pick do take follow in with if tell show give list please pls am interested field fields area areas of to some few top " +
  "mujhe mujhko mera meri mere ko ki ka ke liye kaun kaunse kaunsa kaunsi konse konsa kon kya kaise hain hai ho hoon sakta sakte sakti chun chunu chunun chuniye achhe acche accha achha pasand hoga hogi jise jisko jo wale wala wali aur karein kar kare karna bataiye batao bata do mein me se " +
  "मुझे मेरा मेरी मेरे को के लिए कौन कौनसे कौनसा कौनसी से सा सी कैसे क्या करियर कैरियर विकल्प अच्छे अच्छा अच्छी पसंद है हैं हो हूं हूँ सकता सकते सकती जिसे जिसको जो वाले वाला वाली और चुन चुनूं चुनूँ चुनें बताइए बताओ में कर करें नौकरी नौकरियां").split(/\s+/u));
const ASK_CAREER_WORD_RE = /(?<![\p{L}\p{M}])(?:careers?|jobs?|करियर|कैरियर|नौकरी|नौकरियां)(?![\p{L}\p{M}])/u;
const LIST_TOPICS: ReadonlyArray<readonly [ListTopic, RegExp]> = [
  ["economics", /(?<![\p{L}\p{M}])(?:economics|economy|अर्थशास्त्र|इकोनॉमिक्स|इकोनोमिक्स)(?![\p{L}\p{M}])/u],
  ["drawing", /(?<![\p{L}\p{M}])(?:drawing|draw|sketching|painting|art|ड्रॉइंग|ड्राइंग|चित्रकारी|पेंटिंग|आर्ट)(?![\p{L}\p{M}])/u],
  ["maths", /(?<![\p{L}\p{M}])(?:maths?|mathematics|गणित|मैथ्स|मैथ)(?![\p{L}\p{M}])/u],
];
type ListTopic = "economics" | "drawing" | "maths";
/** The one liked subject of a bare "which careers suit someone who likes X?" ask (X one of the closed topics), else undefined. */
export function careerListTopic(question: string): ListTopic | undefined {
  if (question.length > 100 || /\d/u.test(question)) return undefined;
  const t = normAsk(question);
  if (!ASK_CAREER_WORD_RE.test(t) || countriesInLocalized(question).some((c) => c !== "india")) return undefined;
  const hits = LIST_TOPICS.filter(([, re]) => re.test(t));
  if (hits.length !== 1) return undefined;
  const rest = t.replace(new RegExp(hits[0]![1].source, "giu"), " ").split(" ").filter((w) => w !== "" && !LIST_FILL.has(w));
  return rest.length === 0 ? hits[0]![0] : undefined;
}
const WORK_FILL = new Set(("what does do an a the work works job role tell me about explain describe is of day to a typical kya karta karti karte kaam hota hoti ka ki ke ek aap bataiye batao hai hain kaise " +
  "करता करती करते क्या काम होता है का की के एक बताइए बताओ हैं").split(/\s+/u));
const WORK_WORD_RE = /(?<![\p{L}\p{M}])(?:do|does|work|job|role|kaam|karta|karti|काम|करता|करती)(?![\p{L}\p{M}])/u;
const WORK_TOPICS: ReadonlyArray<readonly [string, RegExp]> = [
  ["actuary", /(?<![\p{L}\p{M}])(?:actuary|actuaries|एक्चुअरी|एक्चुरी|एक्चुएरी)(?![\p{L}\p{M}])/u],
  ["data scientist", /(?<![\p{L}\p{M}])(?:data\s+scientists?|डेटा\s+साइंटिस्ट|डाटा\s+साइंटिस्ट)(?![\p{L}\p{M}])/u],
];
/** The one career of a bare "what does an actuary / a data scientist do?" ask, else undefined. */
export function careerWorkTopic(question: string): "actuary" | "data scientist" | undefined {
  if (question.length > 80) return undefined;
  const t = normAsk(question);
  const hits = WORK_TOPICS.filter(([, re]) => re.test(t));
  if (hits.length !== 1 || !WORK_WORD_RE.test(t.replace(hits[0]![1], " "))) return undefined;
  const rest = t.replace(new RegExp(hits[0]![1].source, "giu"), " ").split(" ").filter((w) => w !== "" && !WORK_FILL.has(w));
  return rest.length === 0 ? hits[0]![0] as "actuary" | "data scientist" : undefined;
}

// ---- 30 Dec (w19): a guest's choice between two fields, and a liking for computers and drawing, answered from the table's own words ----
// Same words on every device, never the model. The closed word set decides: any other word (a person, a fear, a country, a mark) leaves the ask to the model. What the answer says about the
// student ("since you like both") is read from the earlier questions as a yes or no only; none of their words cross. Subjects, entrance tests and years come from CAREERS/ROUTES above
// (JEE, NEET-UG, 4-year BTech, 4 and a half years plus internship); no page holds the subject lines and the daily-work lines, so the reply is shown as general information.
const PAIR_FILL = new Set([...LIST_FILL, ...("and both also too or ya vs versus v between among confused confusion confuse unsure sure am im ive i've better best one first start should shall which whether either between kaun kaunsa kaunsi konsa konsi chunu chunun lun lu chuna chahiye rahega rahegi sahi theek liye " +
  "difference different compare comparison confusion kashmakash dono mein se aur ya ke beech me hoon hun hu main pick choose go for take " +
  "और या बनाम बीच कन्फ्यूज कन्फ्यूज़ कन्फ्यूजन दुविधा उलझन दोनों में से कौन कौनसा कौनसी चुनूं चुनूँ लूं लूँ चाहिए हूं हूँ मैं").split(/\s+/u)]);
const ENG_WORD_RE = /(?<![\p{L}\p{M}])(?:engineering|engineer|engineers|btech|b\.tech)(?![\p{L}\p{M}])|इंजीनियरिंग|इंजीनियर|इंजिनियरिंग/iu;
const MED_WORD_RE = /(?<![\p{L}\p{M}])(?:medicine|medical|mbbs|doctor|doctors)(?![\p{L}\p{M}])|मेडिकल|मेडिसिन|डॉक्टर|डाक्टर|एमबीबीएस/iu;
const DESIGN_WORD_RE = /(?<![\p{L}\p{M}])(?:design|designing|designer)(?![\p{L}\p{M}])|डिजाइन|डिज़ाइन|डिजाइनिंग|डिज़ाइनिंग/iu;
const CS_WORD_RE = /(?<![\p{L}\p{M}])(?:computer\s+science|cs|coding|programming)(?![\p{L}\p{M}])|कंप्यूटर\s+साइंस|कम्प्यूटर\s+साइंस|कोडिंग|प्रोग्रामिंग/iu;
const COMPUTER_LIKE_RE = /(?<![\p{L}\p{M}])(?:computers?|computing|coding|programming)(?![\p{L}\p{M}])|कंप्यूटर|कम्प्यूटर|कोडिंग|प्रोग्रामिंग/iu;
const DRAWING_LIKE_RE = /(?<![\p{L}\p{M}])(?:drawing|draw|sketching|painting|art)(?![\p{L}\p{M}])|ड्रॉइंग|ड्राइंग|ड्रॉइंग|चित्रकारी|पेंटिंग|आर्ट/iu;
/** What is left of an ask once the closed words of the two fields are taken out; undefined when a word outside the closed set is left. */
const onlyFill = (text: string, ...res: RegExp[]): boolean => {
  const t = res.reduce((s, re) => s.replace(new RegExp(re.source, "giu"), " "), normAsk(text).replace(/\bnot\s+sure\b/gu, "unsure").replace(/\//gu, " "));
  return t.split(" ").every((w) => w === "" || PAIR_FILL.has(w));
};
/** The student's own plain statement only: a question ("do I like ...?"), another person or a past liking is not one (any word outside the closed set ends it). */
export const likesBoth = (text: string): boolean => text.length <= 120 && !/[?？]/u.test(text) && !/^\s*(?:do|did|kya|क्या)\s/iu.test(text) && COMPUTER_LIKE_RE.test(text) && DRAWING_LIKE_RE.test(text) && onlyFill(text, COMPUTER_LIKE_RE, DRAWING_LIKE_RE);
const CHOICE_WORD_RE = /(?<![\p{L}\p{M}])(?:or|ya|vs|versus|between|among|beech)(?![\p{L}\p{M}])|(?:^|\s)(?:या|बनाम|बीच)(?:\s|$)|दोनों\s+में/iu;
const PAIR_CHIPS = {
  eng: { en: [["Maths and physics problems", "I enjoy solving maths and physics problems. What should I do next?"], ["Biology and helping patients", "I enjoy biology and helping patients. What should I do next?"]],
    hl: [["Maths aur physics ki problems", "Mujhe maths aur physics ki problems solve karna pasand hai. Aage kya karun?"], ["Biology aur mareezon ki madad", "Mujhe biology aur mareezon ki madad karna pasand hai. Aage kya karun?"]],
    hi: [["गणित और फ़िज़िक्स की समस्याएँ", "मुझे गणित और फ़िज़िक्स की समस्याएँ हल करना पसंद है। आगे क्या करूँ?"], ["बायोलॉजी और मरीज़ों की मदद", "मुझे बायोलॉजी और मरीज़ों की मदद करना पसंद है। आगे क्या करूँ?"]] },
} as const;
export function fieldChoiceReply(question: string, lang: ReplyLang, likedBoth = false): FixedGuestReply | undefined {
  const m = /^([\s\S]*?)\s*\((?:follow-up to: "([^"]*)"|about the earlier question: ([^)]*))\)\s*$/u.exec(question);
  const own = (m?.[1] ?? question).normalize("NFC"), carried = (m?.[2] ?? m?.[3] ?? "").normalize("NFC");
  if (own.length > 120 || /\d/u.test(own) || stressSignal(question) || crisisGuard(question).level !== "none" || countriesInLocalized(own).length > 0) return undefined;
  const l = lng(lang);
  // A liking for computers and drawing: four lines of the table's own careers, then one question.
  if (likesBoth(own)) {
    const r = LIKES_BOTH[l];
    return { text: [r.lead, ...r.rows.map((x) => `- ${x}`)].join("\n"), ask: r.ask, chips: r.chips.map(([label, ask]) => ({ label, ask })), sources: [], general: true };
  }
  const pair = ENG_WORD_RE.test(own) && MED_WORD_RE.test(own) ? "eng" : DESIGN_WORD_RE.test(own) && CS_WORD_RE.test(own) ? "dcs" : undefined;
  if (pair === undefined || !CHOICE_WORD_RE.test(own) && !/confus|कन्फ्यूज|दुविधा|उलझन|kashmakash/iu.test(own)) return undefined;
  if (pair === "eng") {
    if (!onlyFill(own, ENG_WORD_RE, MED_WORD_RE)) return undefined;
    const eng = careerRow("engineer"), doc = careerRow("doctor"), t = ENG_MED[l];
    return { text: [t.lead, `- ${t.eng}: ${t.engSubjects}; ${t.exam} ${eng.exam![l]}; ${ROUTES[eng.route][l]}`, `- ${t.eng}, ${t.work}: ${t.engWork}`, `- ${t.med}: ${t.medSubjects}; ${t.exam} ${doc.exam![l]}; ${ROUTES[doc.route][l]}`, `- ${t.med}, ${t.work}: ${t.medWork}`].join("\n"),
      ask: t.ask, chips: PAIR_CHIPS.eng[l].map(([label, ask]) => ({ label, ask })), sources: [], general: true };
  }
  if (!onlyFill(own, DESIGN_WORD_RE, CS_WORD_RE)) return undefined;
  // `likedBoth` is a yes or no the engine reads from the earlier questions with the same closed test (talkOf), never the student's own words.
  // The "(about the earlier question: ...)" note holds bare field words, whoever liked them, so it is no proof on its own; the carried question itself is.
  const both = likedBoth || (m?.[2] !== undefined && likesBoth(carried));
  const t = DESIGN_OR_CS[l];
  return { text: [both ? t.since : t.both, t.test, `- ${NEXT_TEXT.both.week[l]}`].join("\n"), ask: t.ask, chips: [], sources: [], general: true };
}
const ENG_MED = {
  en: { lead: "These two differ in subjects, entrance test, years of study and daily work:", eng: "Engineering", med: "Medicine", work: "daily work", exam: "entrance test", engSubjects: "Physics, Chemistry and Maths", medSubjects: "Physics, Chemistry and Biology",
    engWork: "designing and building things, and solving problems with maths and physics", medWork: "examining patients, finding what is wrong and treating it",
    ask: "Which would you rather do all day: solve maths and physics problems, or learn how the body works and help patients?" },
  hl: { lead: "Dono mein subjects, entrance test, padhai ke saal aur roz ka kaam alag hain:", eng: "Engineering", med: "Medicine", work: "roz ka kaam", exam: "entrance test", engSubjects: "Physics, Chemistry aur Maths", medSubjects: "Physics, Chemistry aur Biology",
    engWork: "maths aur physics se cheezein design karna, banana aur problems solve karna", medWork: "mareezon ko dekhna, pata lagana ki kya takleef hai aur ilaaj karna",
    ask: "Aapko poora din kya karna zyada pasand aayega: maths aur physics ki problems solve karna, ya sharir kaise kaam karta hai samajhna aur mareezon ki madad karna?" },
  hi: { lead: "दोनों में विषय, प्रवेश परीक्षा, पढ़ाई के साल और रोज़ का काम अलग हैं:", eng: "इंजीनियरिंग", med: "मेडिसिन", work: "रोज़ का काम", exam: "प्रवेश परीक्षा", engSubjects: "फ़िज़िक्स, केमिस्ट्री और गणित", medSubjects: "फ़िज़िक्स, केमिस्ट्री और बायोलॉजी",
    engWork: "गणित और फ़िज़िक्स से चीज़ें डिज़ाइन करना, बनाना और समस्याएँ हल करना", medWork: "मरीज़ों को देखना, पता लगाना कि क्या तकलीफ़ है और इलाज करना",
    ask: "आपको पूरा दिन क्या करना ज़्यादा पसंद आएगा: गणित और फ़िज़िक्स की समस्याएँ हल करना, या शरीर कैसे काम करता है यह समझना और मरीज़ों की मदद करना?" },
} as const;
const DESIGN_OR_CS = {
  en: { since: "Since you like both computers and drawing, a mix such as UI/UX, game or animation design could suit you; choose design if you would rather draw and shape how things look, or computer science if you would rather build things and solve problems",
    both: "Both are real options: choose design if you would rather draw and shape how things look, or computer science if you would rather build things and solve problems; a mix such as UI/UX, game or animation design uses both",
    test: "One small test you can do this week, to see which feels better:", ask: "Which would you rather spend an evening on: drawing the page or building it?" },
  hl: { since: "Aapko computers aur drawing dono pasand hain, isliye UI/UX, game ya animation design jaisa mix aapke liye theek ho sakta hai; agar aap draw karna aur cheezein kaisi dikhein yeh tay karna pasand karte hain to design chuniye, aur agar cheezein banana aur problems solve karna pasand hai to computer science",
    both: "Dono achhe raaste hain: agar aap draw karna aur cheezein kaisi dikhein yeh tay karna pasand karte hain to design chuniye, aur agar cheezein banana aur problems solve karna pasand hai to computer science; UI/UX, game ya animation design jaisa mix dono ka use karta hai",
    test: "Is hafte ek chhota test karke dekhein ki kaunsa behtar lagta hai:", ask: "Aap ek shaam kispe bitana pasand karenge: page draw karna ya use banana?" },
  hi: { since: "आपको कंप्यूटर और ड्रॉइंग दोनों पसंद हैं, इसलिए यूआई/यूएक्स, गेम या एनिमेशन डिज़ाइन जैसा मिश्रण आपके लिए ठीक हो सकता है; अगर आपको चित्र बनाना और चीज़ें कैसी दिखें यह तय करना पसंद है तो डिज़ाइन चुनें, और अगर चीज़ें बनाना और समस्याएँ हल करना पसंद है तो कंप्यूटर साइंस",
    both: "दोनों अच्छे रास्ते हैं: अगर आपको चित्र बनाना और चीज़ें कैसी दिखें यह तय करना पसंद है तो डिज़ाइन चुनें, और अगर चीज़ें बनाना और समस्याएँ हल करना पसंद है तो कंप्यूटर साइंस; यूआई/यूएक्स, गेम या एनिमेशन डिज़ाइन जैसा मिश्रण दोनों का उपयोग करता है",
    test: "इस हफ़्ते एक छोटा टेस्ट करके देखें कि कौन-सा बेहतर लगता है:", ask: "आप एक शाम किस पर बिताना पसंद करेंगे: पेज ड्रॉ करना या उसे बनाना?" },
} as const;
const LIKES_BOTH = {
  en: { lead: "Computers and drawing meet in several fields, and you can try each in a small way:",
    rows: [`UI/UX or graphic designer: shapes how apps and websites look; study: ${ROUTES.b4d.en}, through NID DAT, NIFT or UCEED`, "Game or animation designer: draws characters and worlds and makes them move; study: a 3-year bachelor's in animation; entrance tests differ by college", `Software engineer: builds the programs behind apps and websites; study: ${ROUTES.b34.en}`],
    ask: "Which do you enjoy more: drawing how something looks, or building how it works?",
    chips: [["Designer", "What does a UI/UX designer do?"], ["Game or animation", "What does a game designer do?"], ["Software engineer", "What does a software engineer do?"]] },
  hl: { lead: "Computers aur drawing kai fields mein milte hain, aur aap har ek ko chhote tareeke se aazma sakte hain:",
    rows: [`UI/UX ya graphic designer: apps aur websites kaisi dikhein yeh tay karta hai; padhai: ${ROUTES.b4d.hl}, NID DAT, NIFT ya UCEED se`, "Game ya animation designer: characters aur duniya draw karta hai aur unhe chalata hai; padhai: animation mein 3 saal ki bachelor; entrance test college ke hisaab se alag hote hain", `Software engineer: apps aur websites ke peeche ke programs banata hai; padhai: ${ROUTES.b34.hl}`],
    ask: "Aapko kya zyada pasand hai: kisi cheez ka look draw karna, ya use kaam karne layak banana?",
    chips: [["Designer", "UI/UX designer kya kaam karta hai?"], ["Game ya animation", "Game designer kya kaam karta hai?"], ["Software engineer", "Software engineer kya kaam karta hai?"]] },
  hi: { lead: "कंप्यूटर और ड्रॉइंग कई क्षेत्रों में मिलते हैं, और आप हर एक को छोटे स्तर पर आज़मा सकते हैं:",
    rows: [`यूआई/यूएक्स या ग्राफ़िक डिज़ाइनर: ऐप और वेबसाइट कैसी दिखें यह तय करता है; पढ़ाई: ${ROUTES.b4d.hi}, एनआईडी डैट, निफ्ट या यूसीड से`, "गेम या एनिमेशन डिज़ाइनर: किरदार और दुनिया बनाता है और उन्हें चलाता है; पढ़ाई: एनिमेशन में 3 साल की बैचलर; प्रवेश परीक्षा कॉलेज के हिसाब से अलग होती है", `सॉफ़्टवेयर इंजीनियर: ऐप और वेबसाइट के पीछे के प्रोग्राम बनाता है; पढ़ाई: ${ROUTES.b34.hi}`],
    ask: "आपको क्या ज़्यादा पसंद है: किसी चीज़ का रूप ड्रॉ करना, या उसे काम करने लायक बनाना?",
    chips: [["डिज़ाइनर", "यूआई/यूएक्स डिज़ाइनर क्या काम करता है?"], ["गेम या एनिमेशन", "गेम डिज़ाइनर क्या काम करता है?"], ["सॉफ़्टवेयर इंजीनियर", "सॉफ़्टवेयर इंजीनियर क्या काम करता है?"]] },
} as const;

type Lang3 = "en" | "hl" | "hi";
const careerRow = (name: string): Career => CAREERS.find((c) => c.name === name)!;
/** The usual way in of a table career, in the student's language, from the one table every figure comes from. */
const wayIn = (name: string, l: Lang3): string => ROUTES[careerRow(name).route][l];
/** The actuary's way in in one short line: the table's route and its own figure. */
const actuaryStudy = (l: Lang3): string => `${l === "en" ? "a degree, then 13 institute exam papers and 3 years of work experience" : l === "hl" ? "degree, phir institute ke 13 exam papers aur 3 saal ka experience" : "डिग्री, फिर संस्था के 13 परीक्षा पेपर और 3 साल का कार्य अनुभव"} (${careerRow("actuary").say![l]})`;
const STUDY: Words = { en: "study", hl: "padhai", hi: "पढ़ाई" };
interface ListRow { readonly career: string; readonly name: Words; readonly what: Words; readonly study?: Words; readonly chip: Words; readonly ask: Words }
const row = (r: ListRow, l: Lang3, like?: Words): string => `- ${r.name[l]}: ${r.what[l]}; ${like !== undefined ? `${like[l]}; ` : ""}${STUDY[l]}: ${r.study?.[l] ?? wayIn(r.career, l)}`;
/** 31 Dec (w30 T-11): the economics list says what each career suits, in the student's words ("good if you like ..."), so the student can hear which one sounds like them. */
const ECON_LIKE: Readonly<Record<string, Words>> = {
  economist: { en: "good if you like asking why prices change", hl: "achha hai agar prices ki wajah jaanna pasand ho", hi: "अच्छा है अगर कीमतों की वजह जानना पसंद हो" },
  "financial analyst": { en: "good if you like judging companies", hl: "achha hai agar companies parakhna pasand ho", hi: "अच्छा है अगर कंपनियाँ परखना पसंद हो" },
  actuary: { en: "good if you like maths and weighing risks", hl: "achha hai agar maths aur risks tolna pasand ho", hi: "अच्छा है अगर गणित और जोखिम तौलना पसंद हो" },
  "data analyst": { en: "good if you like spotting patterns in numbers", hl: "achha hai agar numbers mein patterns dhoondhna pasand ho", hi: "अच्छा है अगर आँकड़ों में पैटर्न ढूँढना पसंद हो" },
};
interface ListReply { readonly lead: Words; readonly rows: readonly ListRow[]; readonly ask: Words; readonly sources: readonly Source[]; readonly general: boolean }
const LIST_REPLIES: Readonly<Record<ListTopic, ListReply>> = {
  economics: {
    lead: { en: "Here are four careers to look at, with how to study for each", hl: "Yeh chaar careers dekhein, har ek ki padhai ke saath", hi: "ये चार करियर देखने लायक हैं, हर एक की पढ़ाई के साथ" },
    rows: [
      { career: "economist", name: { en: "Economist / policy analyst", hl: "Economist / policy analyst", hi: "अर्थशास्त्री / पॉलिसी एनालिस्ट" }, what: { en: "advises on how markets and policies work; the UPSC Indian Economic Service exam is one government route", hl: "markets aur policies par salaah deta hai; UPSC ki Indian Economic Service exam ek sarkari raasta hai", hi: "बाज़ार और नीतियों पर सलाह देता है; यूपीएससी की भारतीय आर्थिक सेवा परीक्षा एक सरकारी रास्ता है" },
        study: { en: "BA/BSc Economics, then a master's (about 5 years)", hl: "BA/BSc Economics, phir master (lagbhag 5 saal)", hi: "बीए/बीएससी इकोनॉमिक्स, फिर मास्टर (लगभग 5 साल)" }, chip: { en: "Economist", hl: "Economist", hi: "अर्थशास्त्री" }, ask: { en: "What does an economist do?", hl: "Economist kya kaam karta hai?", hi: "अर्थशास्त्री क्या काम करता है?" } },
      { career: "financial analyst", name: { en: "Financial analyst", hl: "Financial analyst", hi: "फाइनेंशियल एनालिस्ट" }, what: { en: "studies companies and markets to guide money decisions", hl: "companies aur markets ko dekhkar paise ke faisle mein madad karta hai", hi: "कंपनियों और बाज़ार को देखकर पैसों के फ़ैसलों में मदद करता है" }, chip: { en: "Financial analyst", hl: "Financial analyst", hi: "फाइनेंशियल एनालिस्ट" }, ask: { en: "What does a financial analyst do?", hl: "Financial analyst kya kaam karta hai?", hi: "फाइनेंशियल एनालिस्ट क्या काम करता है?" } },
      { career: "actuary", name: { en: "Actuary", hl: "Actuary", hi: "एक्चुअरी" }, what: { en: "works out what future risks will cost insurers and pension funds", hl: "insurers aur pension funds ke liye aage ke risks ki keemat nikaalta hai", hi: "बीमा कंपनियों और पेंशन फ़ंड के लिए आगे के जोखिमों की कीमत निकालता है" }, study: { en: actuaryStudy("en"), hl: actuaryStudy("hl"), hi: actuaryStudy("hi") }, chip: { en: "Actuary", hl: "Actuary", hi: "एक्चुअरी" }, ask: { en: "What does an actuary do?", hl: "Actuary kya kaam karta hai?", hi: "एक्चुअरी क्या काम करता है?" } },
      { career: "data analyst", name: { en: "Data analyst / market researcher", hl: "Data analyst / market researcher", hi: "डेटा एनालिस्ट / मार्केट रिसर्चर" }, what: { en: "turns surveys and numbers into findings a business can use", hl: "surveys aur numbers ko aise nateeje banata hai jo business use kar sake", hi: "सर्वे और आँकड़ों को ऐसे नतीजों में बदलता है जिन्हें बिज़नेस इस्तेमाल कर सके" }, chip: { en: "Data analyst", hl: "Data analyst", hi: "डेटा एनालिस्ट" }, ask: { en: "What does a data analyst do?", hl: "Data analyst kya kaam karta hai?", hi: "डेटा एनालिस्ट क्या काम करता है?" } },
    ],
    ask: { en: "Which of these four sounds most like you?", hl: "Inmein se kaun sa aapko sabse achha lagta hai?", hi: "इनमें से कौन सा आपको सबसे अच्छा लगता है?" },
    sources: [UPSC_SRC, IAI_SRC, IAI_CRED_SRC], general: false,
  },
  drawing: {
    lead: { en: "Here are four careers to look at, with how to study and enter each", hl: "Yeh chaar careers dekhne laayak hain, har ek ki padhai aur entry ke saath", hi: "ये चार करियर देखने लायक हैं, हर एक की पढ़ाई और प्रवेश के साथ" },
    rows: [
      { career: "designer", name: { en: "Graphic designer", hl: "Graphic designer", hi: "ग्राफ़िक डिज़ाइनर" }, what: { en: "makes visuals for brands, apps and media", hl: "brands, apps aur media ke liye visuals banata hai", hi: "ब्रांड, ऐप और मीडिया के लिए विज़ुअल बनाता है" },
        study: { en: "a 4-year BDes, through NID DAT, NIFT or UCEED", hl: "4 saal ki BDes, NID DAT, NIFT ya UCEED se", hi: "4 साल की बीडिज़ाइन, एनआईडी डैट, निफ्ट या यूसीड से" }, chip: { en: "Graphic designer", hl: "Graphic designer", hi: "ग्राफ़िक डिज़ाइनर" }, ask: { en: "What does a graphic designer do?", hl: "Graphic designer kya kaam karta hai?", hi: "ग्राफ़िक डिज़ाइनर क्या काम करता है?" } },
      { career: "animator", name: { en: "Animator", hl: "Animator", hi: "एनिमेटर" }, what: { en: "brings characters and effects to life for film, games and ads", hl: "film, games aur ads ke liye characters aur effects ko jaan deta hai", hi: "फ़िल्म, गेम और विज्ञापन के लिए किरदारों और इफ़ेक्ट्स में जान डालता है" },
        study: { en: "a 3-year bachelor's in animation; entrance tests differ by college", hl: "animation mein 3 saal ki bachelor; entrance test college ke hisaab se alag hote hain", hi: "एनिमेशन में 3 साल की बैचलर; प्रवेश परीक्षा कॉलेज के हिसाब से अलग होती है" }, chip: { en: "Animator", hl: "Animator", hi: "एनिमेटर" }, ask: { en: "What does an animator do?", hl: "Animator kya kaam karta hai?", hi: "एनिमेटर क्या काम करता है?" } },
      { career: "fine artist", name: { en: "Fine artist", hl: "Fine artist", hi: "फ़ाइन आर्टिस्ट" }, what: { en: "creates paintings, sculpture and illustration as an artist", hl: "artist ke roop mein paintings, sculpture aur illustration banata hai", hi: "कलाकार के रूप में पेंटिंग, मूर्तिकला और इलस्ट्रेशन बनाता है" },
        study: { en: "a BFA; entrance tests differ by college", hl: "BFA; entrance test college ke hisaab se alag hote hain", hi: "बीएफए; प्रवेश परीक्षा कॉलेज के हिसाब से अलग होती है" }, chip: { en: "Fine artist", hl: "Fine artist", hi: "फ़ाइन आर्टिस्ट" }, ask: { en: "What does a fine artist do?", hl: "Fine artist kya kaam karta hai?", hi: "फ़ाइन आर्टिस्ट क्या काम करता है?" } },
      { career: "architect", name: { en: "Architect", hl: "Architect", hi: "आर्किटेक्ट" }, what: { en: "designs buildings and the spaces around them", hl: "imaaraton aur unke aaspaas ki jagah ka design banata hai", hi: "इमारतों और उनके आसपास की जगह का डिज़ाइन बनाता है" },
        study: { en: "a 5-year BArch, through NATA or JEE Main Paper 2", hl: "5 saal ki BArch, NATA ya JEE Main Paper 2 se", hi: "5 साल की बीआर्क, नाटा या जेईई मेन पेपर 2 से" }, chip: { en: "Architect", hl: "Architect", hi: "आर्किटेक्ट" }, ask: { en: "What does an architect do?", hl: "Architect kya kaam karta hai?", hi: "आर्किटेक्ट क्या काम करता है?" } },
    ],
    ask: { en: "What do you like to draw most?", hl: "Aapko sabse zyada kya draw karna pasand hai?", hi: "आपको सबसे ज़्यादा क्या बनाना (ड्रॉ करना) पसंद है?" },
    sources: [NID_SRC, NATA_SRC], general: false,
  },
  maths: {
    lead: { en: "Here are four careers to look at, with how to study for each", hl: "Yeh chaar careers dekhne laayak hain, har ek ki padhai ke saath", hi: "ये चार करियर देखने लायक हैं, हर एक की पढ़ाई के साथ" },
    rows: [
      { career: "data scientist", name: { en: "Data scientist", hl: "Data scientist", hi: "डेटा साइंटिस्ट" }, what: { en: "finds patterns in data to help a business decide", hl: "data mein patterns dhoondhkar business ko faisla lene mein madad karta hai", hi: "डेटा में पैटर्न ढूँढकर बिज़नेस को फ़ैसला लेने में मदद करता है" }, chip: { en: "Data scientist", hl: "Data scientist", hi: "डेटा साइंटिस्ट" }, ask: { en: "What does a data scientist do?", hl: "Data scientist kya kaam karta hai?", hi: "डेटा साइंटिस्ट क्या काम करता है?" } },
      { career: "actuary", name: { en: "Actuary", hl: "Actuary", hi: "एक्चुअरी" }, what: { en: "works out what future risks will cost insurers and pension funds", hl: "insurers aur pension funds ke liye aage ke risks ki keemat nikaalta hai", hi: "बीमा कंपनियों और पेंशन फ़ंड के लिए आगे के जोखिमों की कीमत निकालता है" }, study: { en: actuaryStudy("en"), hl: actuaryStudy("hl"), hi: actuaryStudy("hi") }, chip: { en: "Actuary", hl: "Actuary", hi: "एक्चुअरी" }, ask: { en: "What does an actuary do?", hl: "Actuary kya kaam karta hai?", hi: "एक्चुअरी क्या काम करता है?" } },
      { career: "software developer", name: { en: "Software engineer", hl: "Software engineer", hi: "सॉफ़्टवेयर इंजीनियर" }, what: { en: "writes and tests the programs behind apps and websites", hl: "apps aur websites ke peeche ke programs likhta aur test karta hai", hi: "ऐप और वेबसाइट के पीछे के प्रोग्राम लिखता और टेस्ट करता है" }, chip: { en: "Software engineer", hl: "Software engineer", hi: "सॉफ़्टवेयर इंजीनियर" }, ask: { en: "What does a software engineer do?", hl: "Software engineer kya kaam karta hai?", hi: "सॉफ़्टवेयर इंजीनियर क्या काम करता है?" } },
      { career: "financial analyst", name: { en: "Financial analyst", hl: "Financial analyst", hi: "फाइनेंशियल एनालिस्ट" }, what: { en: "studies companies and markets to guide money decisions", hl: "companies aur markets ko dekhkar paise ke faisle mein madad karta hai", hi: "कंपनियों और बाज़ार को देखकर पैसों के फ़ैसलों में मदद करता है" }, chip: { en: "Financial analyst", hl: "Financial analyst", hi: "फाइनेंशियल एनालिस्ट" }, ask: { en: "What does a financial analyst do?", hl: "Financial analyst kya kaam karta hai?", hi: "फाइनेंशियल एनालिस्ट क्या काम करता है?" } },
    ],
    ask: { en: "Do you like working with data, with code, or with money?", hl: "Aapko data, code ya paison ke saath kaam karna zyada pasand hai?", hi: "आपको डेटा, कोड या पैसों के साथ काम करना ज़्यादा पसंद है?" },
    sources: [IAI_SRC, IAI_CRED_SRC], general: false,
  },
};
function listReply(topic: ListTopic, lang: ReplyLang): FixedGuestReply {
  const l = lng(lang), r = LIST_REPLIES[topic];
  return { text: [`${r.lead[l]}:`, ...r.rows.map((x) => row(x, l, topic === "economics" ? ECON_LIKE[x.career] : undefined))].join("\n"), ask: r.ask[l], chips: r.rows.map((x) => ({ label: x.chip[l], ask: x.ask[l] })), sources: withSources(r.sources), general: r.general };
}

const WORK_REPLY: Readonly<Record<"actuary" | "data scientist", { text: Words; ask: Words; sources: readonly Source[]; general: boolean }>> = {
  actuary: {
    text: {
      en: "An actuary works out how likely uncertain future events are and what they would cost, using data and financial models; most work in insurance, with pensions, health schemes and banks too; in an ordinary day that means pricing insurance products, valuing what the company will owe later (its reserves) and researching the numbers behind both\n" +
        `- What to study: after class 12 the ACET (the entrance test of the Institute of Actuaries of India), then ${actuaryStudy("en")}; maths, statistics and finance matter most\n` +
        "- The hard part: the exam papers (the institute's own exams) come one after another over many years, alongside a job",
      hl: "Actuary yeh nikaalta hai ki aage ki anishchit ghatnayein kitni sambhav hain aur unki keemat kya hogi, data aur financial models se; zyadatar insurance mein kaam karte hain, pension, health schemes aur banks mein bhi; roz ke kaam mein insurance products ki keemat tay karna, company ko aage jo dena hai (reserves) uska hisaab lagana aur dono ke peeche ke numbers par research karna shaamil hai\n" +
        `- Kya padhein: 12th ke baad ACET (Institute of Actuaries of India ka entrance test), phir ${actuaryStudy("hl")}; maths, statistics aur finance sabse zaroori hain\n` +
        "- Mushkil hissa: institute ke apne exam papers kai saal tak ek ke baad ek aate hain, job ke saath",
      hi: "एक्चुअरी डेटा और फ़ाइनेंशियल मॉडल से यह निकालता है कि आगे की अनिश्चित घटनाओं की कितनी संभावना है और उनकी कीमत क्या होगी; ज़्यादातर बीमा में काम करते हैं, पेंशन, स्वास्थ्य योजनाओं और बैंकों में भी; रोज़ के काम में बीमा उत्पादों की कीमत तय करना, कंपनी को आगे जो चुकाना है उसका (रिज़र्व) हिसाब लगाना और दोनों के पीछे के आँकड़ों पर रिसर्च करना शामिल है\n" +
        `- क्या पढ़ें: 12वीं के बाद एसीईटी (भारतीय एक्चुअरी संस्था की प्रवेश परीक्षा), फिर ${actuaryStudy("hi")}; गणित, सांख्यिकी और फाइनेंस सबसे ज़रूरी हैं\n` +
        "- मुश्किल हिस्सा: संस्था की अपनी परीक्षा के पेपर कई साल तक एक के बाद एक आते हैं, नौकरी के साथ",
    },
    ask: { en: "Does working out risks with numbers sound like work you would enjoy?", hl: "Kya numbers se risks nikaalna aapko pasand aayega?", hi: "क्या आँकड़ों से जोखिम निकालने का काम आपको पसंद आएगा?" },
    sources: [IAI_SRC, IAI_CRED_SRC], general: false,
  },
  "data scientist": {
    text: {
      en: "A data scientist uses data, statistics and programming to find answers a business can act on, for example what customers are likely to buy\n" +
        `- What to study: ${wayIn("data scientist", "en")}, with maths, statistics and programming at the centre\n` +
        "- The hard part: a lot of the work is cleaning messy data before any model is built",
      hl: "Data scientist data, statistics aur programming se aise jawab dhoondhta hai jin par business kaam kar sake, jaise customers kya kharidenge\n" +
        `- Kya padhein: ${wayIn("data scientist", "hl")}, jismein maths, statistics aur programming kendra mein hain\n` +
        "- Mushkil hissa: model banane se pehle ka kaafi kaam ganda data saaf karna hota hai",
      hi: "डेटा साइंटिस्ट डेटा, सांख्यिकी और प्रोग्रामिंग से ऐसे जवाब ढूँढता है जिन पर बिज़नेस काम कर सके, जैसे ग्राहक क्या खरीदेंगे\n" +
        `- क्या पढ़ें: ${wayIn("data scientist", "hi")}, जिसमें गणित, सांख्यिकी और प्रोग्रामिंग केंद्र में हैं\n` +
        "- मुश्किल हिस्सा: मॉडल बनाने से पहले का काफ़ी काम गंदे डेटा को साफ़ करना होता है",
    },
    ask: { en: "Does finding answers hidden in numbers sound like work you would enjoy?", hl: "Kya numbers mein chhupe jawab dhoondhna aapko pasand aayega?", hi: "क्या आँकड़ों में छिपे जवाब ढूँढना आपको पसंद आएगा?" },
    sources: [], general: true,
  },
};

// 31 Dec (w28 T-02): the lead says what the choice depends on, a line is at most 20 words, and the question names the thing and the three choices its buttons offer.
const STREAM_GUIDE = {
  en: { lead: "The right stream depends on what you enjoy. Science with Maths is the widest door to computers, but commerce, arts and a diploma lead there too",
    rows: ["- Science with Maths (PCM + Computer Science): if you like maths and building things; leads to BTech, BSc Computer Science, BCA",
      "- Commerce with Maths (+ Informatics Practices): if you also like business; leads to BCA, BBA and business-tech courses",
      "- Arts/Humanities (plus a computer subject where offered): for creative work; leads to design, digital media and BCA at some colleges",
      "- Diploma (polytechnic) after 10th: computer engineering, usually three years, then lateral entry to the second year of BTech"],
    ask: "What do you like most about computers: building things, solving problems, or finding out how they work?" },
  hl: { lead: "Sahi stream aapki pasand par depend karti hai. Computers ke liye Science with Maths sabse khula raasta hai, par commerce, arts aur diploma se bhi wahan pahunch sakte hain",
    rows: ["- Science with Maths (PCM + Computer Science): agar maths aur cheezein banana pasand hai; BTech, BSc Computer Science aur BCA tak",
      "- Commerce with Maths (+ Informatics Practices): agar business bhi pasand hai; BCA, BBA aur business-tech courses tak",
      "- Arts/Humanities (computer subject ke saath, jahan mile): creative kaam ke liye; design, digital media aur kuch colleges mein BCA tak",
      "- Diploma (polytechnic) 10th ke baad: computer engineering, aam taur par teen saal, phir BTech ke doosre saal mein lateral entry"],
    ask: "Computers mein aapko sabse zyada kya pasand hai: cheezein banana, problems solve karna, ya yeh samajhna ki woh kaise kaam karte hain?" },
  hi: { lead: "सही स्ट्रीम आपकी पसंद पर निर्भर करती है। कंप्यूटर के लिए गणित के साथ साइंस सबसे खुला रास्ता है, पर कॉमर्स, आर्ट्स और डिप्लोमा से भी वहाँ पहुँच सकते हैं",
    rows: ["- साइंस विद मैथ्स (पीसीएम + कंप्यूटर साइंस): अगर गणित और चीज़ें बनाना पसंद है; बीटेक, बीएससी कंप्यूटर साइंस और बीसीए तक",
      "- कॉमर्स विद मैथ्स (+ इन्फॉर्मेटिक्स प्रैक्टिसेस): अगर बिज़नेस भी पसंद है; बीसीए, बीबीए और बिज़नेस-टेक कोर्स तक",
      "- आर्ट्स/ह्यूमैनिटीज़ (कंप्यूटर विषय के साथ, जहाँ मिले): रचनात्मक काम के लिए; डिज़ाइन, डिजिटल मीडिया और कुछ कॉलेजों में बीसीए तक",
      "- डिप्लोमा (पॉलिटेक्निक) 10वीं के बाद: कंप्यूटर इंजीनियरिंग, आमतौर पर तीन साल, फिर बीटेक के दूसरे साल में लेटरल एंट्री"],
    ask: "कंप्यूटर में आपको सबसे ज़्यादा क्या पसंद है: चीज़ें बनाना, समस्याएँ हल करना, या यह समझना कि वे कैसे काम करते हैं?" },
} as const;
/** The first answer to an open "which stream after 10th if I like computers?": the four ways in with who each fits and where it leads, then ONE question. undefined for any other ask. */
export function streamGuide(text: string, state: ReasonState, lang: ReplyLang): FixedGuestReply | undefined {
  const why = streamWhyReply(text, state, "en");
  if (why === undefined) return undefined;
  const own = text.replace(/(?<![\p{L}\p{M}])streams?(?![\p{L}\p{M}])|स्ट्रीम/giu, " ");
  if (STREAM_LIKINGS.find((x) => x.re.test(own))?.label.en !== "computers") return undefined;
  const l = lng(lang), g = STREAM_GUIDE[l], w = streamWhyReply(text, state, lang)!;
  return { text: [`${g.lead}:`, ...g.rows].join("\n"), ask: g.ask, chips: w.chips, sources: withSources([CBSE_SRC, AICTE_SRC]), general: false };
}

/**
 * 30 Dec (w16): the careers of one of the fixed lists above ("- Actuary: ...") in the order of its lines, by their English names, for "tell me more about the second one".
 * Only the names of the closed lists count (in any of the three languages), so text a client sends back can add no word; [] for fewer than two.
 */
export function fixedListItems(answer: string): string[] {
  const first = (x: string): string => x.split(" / ")[0]!.trim().toLowerCase();
  const known = new Map<string, string>();
  for (const r of Object.values(LIST_REPLIES)) for (const x of r.rows) for (const l of ["en", "hl", "hi"] as const) known.set(first(x.name[l]), first(x.name.en));
  const items: string[] = [];
  for (const m of answer.matchAll(/^\s*-\s+([^:\n]{2,60}):/gmu)) {
    const k = known.get(first(m[1]!));
    if (k !== undefined && !items.includes(k)) items.push(k);
  }
  return items.length >= 2 ? items : [];
}
/**
 * 30 Dec (w16 T-03): "which of these takes the least years of study?" after a list whose careers all have a row in the table: the table's own answer, no web or model call, so
 * both devices read the same words and the same pages. The actuary's two Institute of Actuaries of India pages come with it when it is in the list; with none the text is general information.
 */
export function careerYearsReply(question: string, lang: ReplyLang): { text: string; sources: Source[] } | undefined {
  const own = question.replace(FRAME_RE, "");
  if (!asksStudyYears(own)) return undefined;
  const options = knownYearsOptions(question);
  if (options === undefined) return undefined;
  const text = options.length === 2 ? yearsPair(options[0]!, options[1]!, lang) : yearsComparison(options, lang);
  return { text, sources: options.some((o) => o.career.name === "actuary") ? withSources([IAI_SRC, IAI_CRED_SRC]) : [] };
}
/**
 * 30 Dec (w16 T-09): "science or commerce?" never said how strong the maths must be. One checked line after the model's two sentences, only for a plain choice between those two:
 * PCM is maths every day and JEE tests it; commerce can be taken without maths in many schools, but many courses (economics, some BCom programmes) ask for it. No page is named for the
 * courses, so they are worded as "many"; the student is told to check each college's own page.
 */
const COMMERCE_MATHS = {
  en: { free: "commerce can be taken without maths in many schools", but: "but", ask: "many courses, such as economics and some BCom programmes, ask for maths in class 12, so check each college’s own page" },
  hl: { free: "commerce kai schools mein bina maths ke bhi le sakte hain", but: "par", ask: "kai courses, jaise economics aur kuch BCom programmes, 12th mein maths maangte hain, isliye har college ka apna page dekhein" },
  hi: { free: "कॉमर्स कई स्कूलों में बिना गणित के भी लिया जा सकता है", but: "पर", ask: "कई कोर्स, जैसे अर्थशास्त्र और कुछ बीकॉम प्रोग्राम, 12वीं में गणित माँगते हैं, इसलिए हर कॉलेज का अपना पेज देखें" },
} as const;
const commerceMaths = (l: "en" | "hl" | "hi"): string => `${COMMERCE_MATHS[l].free}, ${COMMERCE_MATHS[l].but} ${COMMERCE_MATHS[l].ask}`;
const MATHS_NEED = {
  en: `On maths: science with PCM means maths every day and JEE tests it; ${commerceMaths("en")}.`,
  hl: `Maths ke baare mein: PCM wale science mein roz maths hota hai aur JEE mein bhi maths aata hai; ${commerceMaths("hl")}.`,
  hi: `गणित के बारे में: पीसीएम वाले साइंस में रोज़ गणित होता है और जेईई में भी गणित आता है; ${commerceMaths("hi")}।`,
} as const;
/** 30 Dec (w17 T-09): a closing question that says "in dono mein se" (of these two) under a science-or-commerce answer names the two. Only the vague phrase changes. */
export function namesTheTwo(message: string, lang: ReplyLang): string {
  return lang === "hi-Latn" ? message.replace(/(?<![\p{L}\p{M}])([Ii])n\s+dono\s+mein\s+se(?![\p{L}\p{M}])/u, (_m, c: string) => c === "I" ? "Science aur Commerce mein se" : "science aur commerce mein se")
    : lang === "hi" ? message.replace(/इन\s+दोनों\s+में\s+से/u, "साइंस और कॉमर्स में से") : message;
}
/** 31 Dec (w24 T-09): "Wahi science stream mein ..." opening a sentence of a science-or-commerce answer means "on the other hand" and reads as "the same science"; it is taken off (Hinglish only, only before "<stream> (stream) mein/se"; "Wahi science jo aapko pasand hai" stays). */
export function withoutStrayWahi(message: string, lang: ReplyLang): string {
  return lang !== "hi-Latn" ? message : message.replace(/(^|[.!?]\s+|\n)Wahi\s+(science|commerce|arts)(?=\s+(?:stream\s+)?(?:mein|me|se)\s(?!jo\s))/gu, (_m, lead: string, w: string) => `${lead}${w[0]!.toUpperCase()}${w.slice(1)}`);
}
/** `shown` is the reply this line would follow: under the checked science-or-commerce card (w28), which says how the streams differ itself, there is no such line. */
export function mathsNeedLine(question: string, lang: ReplyLang, shown = ""): string {
  const card = shown === "" ? undefined : streamLeanReply(question, lang);
  if (card !== undefined && shown.includes(card.text)) return "";
  // Devanagari: "साइंस लूँ या कॉमर्स?" (the closed subject words of the shared reader are Latin only).
  const SC = "(?:साइंस|विज्ञान)", CO = "(?:कॉमर्स|कामर्स|वाणिज्य)", OR = "(?:या|बनाम)";
  const HI_CHOICE = new RegExp(`${SC}(?:\\s+[\\p{L}\\p{M}]+){0,2}\\s+${OR}\\s+${CO}|${CO}(?:\\s+[\\p{L}\\p{M}]+){0,2}\\s+${OR}\\s+${SC}`, "u");
  if (HI_CHOICE.test(question) && !/अलावा|(?:कुछ|कोई)\s+और|आसान|मुश्किल|सैलरी|नौकरी|फीस/u.test(question) && !/\(about the earlier question: /u.test(question)) return MATHS_NEED.hi;
  const choice = fieldChoice(question);
  if (choice === undefined || !choice.pair.some((w) => /^(?:science|विज्ञान|साइंस)$/iu.test(w)) || !choice.pair.some((w) => /^(?:commerce|कॉमर्स)$/iu.test(w)) || fieldHint(question) === "") return "";
  return MATHS_NEED[lng(lang)];
}
// ---- 31 Dec (w28 T-09): "science or commerce?" with something said about the student's own interest ----
// A gentle lean from what they said, what would change it, one fact and one question. The closed word list decides: EVERY word must be known, so a parent, a fear, a mark, a fee, a country, a third stream or a
// stream already taken leaves the message to the model, and so do two interests that pull apart, a negated interest, and maths alone (it fits both streams).
const leanNorm = (t: string): string => t.normalize("NFC").replace(/\u093C/gu, "").toLowerCase().replace(/[’'`]/gu, "");
const wordSet = (t: string): ReadonlySet<string> => new Set(leanNorm(t).split(/\s+/u));
const LEAN_SCI = wordSet("science sciences pcm pcb साइंस साइन्स विज्ञान"), LEAN_COM = wordSet("commerce कॉमर्स कामर्स वाणिज्य");
const LEAN_OR = wordSet("or ya vs versus या बनाम"), LEAN_AND = wordSet("and aur और"), LEAN_CONFUSED = wordSet("between confused confuse confusion beech बीच कन्फ्यूज कन्फ्यूज़ कन्फ्यूजन दुविधा उलझन");
/** Words that open a new part of the sentence; each part is read on its own. */
const LEAN_SPLIT = wordSet("| and aur but par lekin magar because kyunki kyuki since as if agar isliye so और पर लेकिन मगर क्योंकि अगर इसलिए");
const LEAN_MATHS = wordSet("math maths mathematics गणित मैथ मैथ्स");
const LEAN_NEG = wordSet("not dont no never nahi nahin nhi नहीं नही"), LEAN_WEAK = wordSet("weak kamzor kamjor hard difficult tough mushkil kathin bad poor hate कमज़ोर कमजोर मुश्किल कठिन");
const LEAN_GOOD = wordSet("good strong great love like enjoy best achha accha achhi acchi acha pasand psand अच्छा अच्छी अच्छे पसंद"), LEAN_OKAY = wordSet("okay ok fine average decent theek thik thaak thak aata aati ठीक ठाक आता आती");
const LEAN_WANT = wordSet("likes loves enjoying interest interests interested intrest intrested passion passionate fond keen drawn want wanna become becoming be pasnd shauk shouk ruchi banna banne chahta chahti chahte रुचि रूचि शौक दिलचस्पी इंटरेस्ट बनना बनने चाहता चाहती चाहते");
const LEAN_FILL = wordSet("can easily padhne padhna i im ive am me my a an the to of in at on for is are it do does have has which what one should would shall take choose pick go select opt stream streams subject subjects better right help please pls hi hello so very really quite also too more most feel think own start run study work career " +
  "mujhe mujhko muje main mai mein me mere mera meri ko ka ki ke k hai h hain hoon hun hu hoo ho lu lun loon lo le lena leni lene chunu chunun chunna chuno chunna kya kaun kaunsa kaunsi konsa konsi kon si sa sahi rahega rahegi chahiye karu karun karna karne karni hota hoti lagta lagti lagte bahut bohot bahot bht thoda thodi zyada jyada bhi hi toh to apna apni khud shuru batao bataiye bata do liye se whether unsure " +
  "मैं मै मुझे मुझको मेरा मेरी मेरे को का की के में है हैं हूँ हूं हू हो से लूँ लूं लू लेना लेनी लेने ले लो चुनूँ चुनूं चुनना क्या कौन कौनसा कौनसी सा सी सही रहेगा रहेगी चाहिए करूँ करूं करना करने करनी होता होती लगता लगती बहुत थोड़ा थोड़ी ज़्यादा ज्यादा भी ही तो अपना अपनी खुद शुरू बताओ बताइए लिए");
type LeanKind = "business" | "tech" | "bio";
const LEAN_INTERESTS: ReadonlyArray<{ kind: LeanKind; words: ReadonlySet<string>; label: Words }> = [
  { kind: "business", words: wordSet("business entrepreneurship entrepreneur startup बिज़नेस बिजनेस व्यापार"), label: { en: "business", hl: "business", hi: "बिज़नेस" } },
  { kind: "business", words: wordSet("account accounts accounting accountancy अकाउंट अकाउंट्स अकाउंटेंसी"), label: { en: "accounts", hl: "accounts", hi: "अकाउंट्स" } },
  { kind: "business", words: wordSet("finance banking फाइनेंस बैंकिंग"), label: { en: "finance", hl: "finance", hi: "फाइनेंस" } },
  { kind: "business", words: wordSet("economics अर्थशास्त्र इकोनॉमिक्स"), label: { en: "economics", hl: "economics", hi: "अर्थशास्त्र" } },
  { kind: "tech", words: wordSet("engineering engineer btech इंजीनियरिंग इंजीनियर बीटेक"), label: { en: "engineering", hl: "engineering", hi: "इंजीनियरिंग" } },
  { kind: "tech", words: wordSet("computer computers coding programming software कंप्यूटर कम्प्यूटर कोडिंग प्रोग्रामिंग"), label: { en: "computers", hl: "computers", hi: "कंप्यूटर" } },
  { kind: "tech", words: wordSet("technology tech robotics टेक्नोलॉजी तकनीक रोबोटिक्स"), label: { en: "technology", hl: "technology", hi: "टेक्नोलॉजी" } },
  { kind: "tech", words: wordSet("physics फिजिक्स फ़िज़िक्स भौतिकी"), label: { en: "physics", hl: "physics", hi: "फ़िज़िक्स" } },
  { kind: "bio", words: wordSet("biology bio biotech biotechnology बायोलॉजी बायो जीवविज्ञान"), label: { en: "biology", hl: "biology", hi: "बायोलॉजी" } },
  { kind: "bio", words: wordSet("medicine medical mbbs doctor nursing pharmacy मेडिकल मेडिसिन डॉक्टर डाक्टर नर्सिंग फार्मेसी"), label: { en: "medicine", hl: "medicine", hi: "मेडिसिन" } },
];
type LeanMaths = "good" | "okay" | "weak" | "unsaid";
const LEAN_IN_11 = /(?<![\p{L}\p{M}\d])(?:(?:i\s?a?'?m|already|studying|currently)\s+(?:already\s+)?(?:in\s+)?(?:an?\s+)?(?:class\s+)?11(?:th)?|after\s+(?:class\s+)?11(?:th)?|(?:class\s+)?11(?:th)?(?:\s+class)?\s+(?:(?:mein|me|main|ka|ki)\s+(?:student\s+)?(?:hoon|hun|hu|hoo|hon|padh(?:t[aie]|\s+(?:rah|rh)[aie]))|ke\s+baad)|(?:कक्षा\s+)?11(?:वीं|वी)?(?:\s+कक्षा)?\s+(?:(?:में|का|की)\s+(?:छात्र\s+|छात्रा\s+)?(?:हूँ|हूं|हू|पढ[\p{L}\p{M}]*)|के\s+बाद))(?![\p{L}\p{M}\d])/u;
/** A part that asks about maths ("kya business ke liye maths chahiye") instead of telling something about the student. */
const LEAN_ASKS = wordSet("kya chahiye क्या चाहिए"), LEAN_AUX = wordSet("is do does should will can"), LEAN_SAYER = wordSet("i we math maths mathematics");
function leanAsks(p: readonly string[]): boolean {
  const k = p.findIndex((y) => LEAN_AUX.has(y));
  return p.some((y) => LEAN_ASKS.has(y)) || (k >= 0 && !(k > 0 && LEAN_SAYER.has(p[k - 1]!)));
}
/** What a science-or-commerce message says about the student: the one kind of interest, its names, and how they put their maths. undefined = not this ask, or not sure. */
function streamLean(question: string): { kind: LeanKind; labels: Words[]; maths: LeanMaths } | undefined {
  if (question.length > 200) return undefined;
  const t = leanNorm(question).replace(/जीव\s+विज्ञान/gu, "जीवविज्ञान").replace(/b\.\s?tech/gu, "btech").replace(/\//gu, " or ").replace(/&/gu, " and ").replace(/[-–—]/gu, " ").replace(/[?!.,;:।()"“”\n]/gu, " | ").replace(/\s+/gu, " ").trim()
    .replace(/not sure|dont know|pata nahi|samajh nahi aa rah[ai]|पता नहीं|समझ नहीं आ रह[ाी]/gu, "unsure").replace(/(?:after )?(?:class |कक्षा )?(?<![\d])(?:1[01](?: ?(?:th|वीं|वी))?|tenth|दसवीं)(?![\p{L}\p{M}\d%])(?: class)?(?: ke baad| के बाद)?/gu, " ");
  // 31 Dec (review): already in class 11, or past it, is a change of stream, not this first choice ("11th mein science lun ya commerce" still is the first choice).
  if (LEAN_IN_11.test(question.toLowerCase())) return undefined;
  const w = t.split(" ").filter((x) => x !== "");
  // The choice itself: one science word and one commerce word with "or" between them ("and" only when the message says it is torn between the two), nothing else in between.
  const s = w.findIndex((x) => LEAN_SCI.has(x)), c = w.findIndex((x) => LEAN_COM.has(x));
  if (s < 0 || c < 0 || Math.abs(s - c) > 7) return undefined;
  const from = Math.min(s, c), to = Math.max(s, c), between = w.slice(from + 1, to);
  const joined = between.some((x) => LEAN_OR.has(x)) || (between.some((x) => LEAN_AND.has(x)) && w.some((x) => LEAN_CONFUSED.has(x)));
  if (!joined || !between.every((x) => LEAN_FILL.has(x) || LEAN_OR.has(x) || LEAN_AND.has(x) || x === "|") || (s > 0 && /^(?:computers?|कंप्यूटर|कम्प्यूटर)$/u.test(w[s - 1]!))) return undefined;
  const rest = [...w.slice(0, from), "|", ...w.slice(to + 1)];
  const found = new Set<(typeof LEAN_INTERESTS)[number]>();
  let maths: LeanMaths = "unsaid", bare = false, negated = false, part: string[] = [];
  for (const x of [...rest, "|"]) {
    if (!LEAN_SPLIT.has(x)) { part.push(x); continue; }
    const p = part; part = [];
    const liked = LEAN_INTERESTS.filter((i) => p.some((y) => i.words.has(y))), saysMaths = p.some((y) => LEAN_MATHS.has(y));
    if (!p.every((y) => LEAN_FILL.has(y) || LEAN_CONFUSED.has(y) || LEAN_MATHS.has(y) || LEAN_NEG.has(y) || LEAN_WEAK.has(y) || LEAN_GOOD.has(y) || LEAN_OKAY.has(y) || LEAN_WANT.has(y) || liked.some((i) => i.words.has(y)))) return undefined;
    const no = p.some((y) => LEAN_NEG.has(y)), weak = p.some((y) => LEAN_WEAK.has(y)), okay = p.some((y) => LEAN_OKAY.has(y)), good = p.some((y) => LEAN_GOOD.has(y));
    if (no || weak) {
      // "not weak", "business nahi" and a "no" about nothing named are never guessed at: only maths may be the thing that is hard.
      if ((no && weak) || !saysMaths || liked.length > 0) return undefined;
      maths = "weak"; negated = true; continue;
    }
    if (saysMaths && !okay && !good && !p.some((y) => LEAN_WANT.has(y)) && leanAsks(p)) return undefined;
    if (saysMaths && maths !== "weak") maths = okay ? "okay" : good || p.some((y) => LEAN_WANT.has(y)) ? "good" : maths;
    if ((saysMaths || liked.length > 0) && !okay && !good && !p.some((y) => LEAN_WANT.has(y))) bare = true;
    for (const i of liked) found.add(i);
  }
  const kinds = new Set([...found].map((i) => i.kind));
  // "physics and maths nahi pasand": a bare word beside a "no" may belong to it. Two kinds pull apart; hard maths and a wish for engineering need a talk, not a card.
  if (kinds.size !== 1 || (bare && negated)) return undefined;
  const kind = [...kinds][0]!;
  if ((kind === "tech" && maths === "weak") || toldDoubt(question) || HARD_LINE_RE.test(question)) return undefined;
  return { kind, labels: [...found].slice(0, 2).map((i) => i.label), maths };
}
const LEAN_SRC = src("w28-cbse-curriculum", "CBSE Academic · Curriculum 2026-27", CBSE_SRC.url!);
const LEAN_TEXT = {
  en: { and: " and ", yours: "The choice is yours; two things to weigh:",
    commerce: (x: string, m: LeanMaths) => m === "weak" ? `From what you say, Commerce looks like the more direct path: you are interested in ${x}, and many schools let you take it without maths`
      : `From what you say, Commerce with Maths looks like the more direct path: you are interested in ${x}, and ${m === "okay" ? "if maths feels okay, the maths in commerce is usually manageable" : m === "good" ? "your maths will be useful there too" : "keeping maths with it leaves finance, data and economics courses open"}`,
    tech: (x: string) => `From what you say, Science with Maths (PCM) looks like the more direct path: you feel drawn to ${x}, and this is the usual way into engineering and technology, with maths and physics every day`,
    bio: (x: string) => `From what you say, Science with Biology (PCB) looks like the more direct path: you feel drawn to ${x}, and this is the usual way into medicine, nursing, pharmacy and biotech`,
    toScience: "Science (PCM) is the better fit if you feel drawn to engineering or technology, because it has maths and physics every day",
    toCommerce: "Commerce is the better fit if business interests you more; with maths and Informatics Practices it also leads to BCA and business-tech courses",
    bioToCommerce: "Commerce is the better fit if business interests you more; there you study accountancy, business studies and economics", pcmb: "To keep engineering open as well, PCMB has maths along with biology", pcb: "PCB is physics, chemistry and biology: maths is not one of its subjects, though physics uses some calculation",
    closes: "Leaving maths closes some doors: " },
  hl: { and: " aur ", yours: "Faisla aapka hai, bas yeh do baatein dekh lein:",
    commerce: (x: string, m: LeanMaths) => m === "weak" ? `Aapki baaton se Commerce zyada seedha raasta lagta hai: ${x} mein interest hai, aur kai schools mein commerce bina maths ke bhi milta hai`
      : `Aapki baaton se Commerce with Maths zyada seedha raasta lagta hai: ${x} mein interest hai, aur ${m === "okay" ? "maths theek-thaak ho to commerce ka maths sambhal jaata hai" : m === "good" ? "achha maths wahan bhi kaam aata hai" : "maths saath rakhne se finance, data aur economics ke courses khule rehte hain"}`,
    tech: (x: string) => `Aapki baaton se Science with Maths (PCM) zyada seedha raasta lagta hai: aapka mann ${x} ki taraf hai, aur engineering ya technology ka aam raasta yahi hai, jisme roz maths aur physics hota hai`,
    bio: (x: string) => `Aapki baaton se Science with Biology (PCB) zyada seedha raasta lagta hai: aapka mann ${x} ki taraf hai, aur medicine, nursing, pharmacy aur biotech ka aam raasta yahi hai`,
    toScience: "Science (PCM) tab behtar hai jab engineering ya technology ki taraf mann ho, kyunki usme roz maths aur physics hota hai",
    toCommerce: "Commerce tab behtar hai jab business mein zyada interest ho; maths aur Informatics Practices ke saath wahan se BCA aur business-tech courses bhi khulte hain",
    bioToCommerce: "Commerce tab behtar hai jab business mein zyada interest ho; wahan accountancy, business studies aur economics padhte hain", pcmb: "Engineering ka raasta bhi khula rakhna ho to PCMB mein biology ke saath maths bhi hota hai", pcb: "PCB mein physics, chemistry aur biology hote hain: maths alag subject nahi hai, bas physics mein thodi calculation hoti hai",
    closes: "Maths chhodne se kuch raaste band hote hain: " },
  hi: { and: " और ", yours: "फ़ैसला आपका है, बस ये दो बातें देख लें:",
    commerce: (x: string, m: LeanMaths) => m === "weak" ? `आपकी बातों से कॉमर्स ज़्यादा सीधा रास्ता लगता है: ${x} में रुचि है, और कई स्कूलों में कॉमर्स बिना गणित के भी मिलता है`
      : `आपकी बातों से कॉमर्स विद मैथ्स ज़्यादा सीधा रास्ता लगता है: ${x} में रुचि है, और ${m === "okay" ? "गणित ठीक-ठाक हो तो कॉमर्स का गणित सँभल जाता है" : m === "good" ? "अच्छा गणित वहाँ भी काम आता है" : "गणित साथ रखने से फाइनेंस, डेटा और अर्थशास्त्र के कोर्स खुले रहते हैं"}`,
    tech: (x: string) => `आपकी बातों से साइंस विद मैथ्स (पीसीएम) ज़्यादा सीधा रास्ता लगता है: आपका मन ${x} की तरफ़ है, और इंजीनियरिंग या टेक्नोलॉजी का आम रास्ता यही है, जिसमें रोज़ गणित और फ़िज़िक्स होता है`,
    bio: (x: string) => `आपकी बातों से साइंस विद बायोलॉजी (पीसीबी) ज़्यादा सीधा रास्ता लगता है: आपका मन ${x} की तरफ़ है, और मेडिसिन, नर्सिंग, फार्मेसी और बायोटेक का आम रास्ता यही है`,
    toScience: "साइंस (पीसीएम) तब बेहतर है जब इंजीनियरिंग या टेक्नोलॉजी की तरफ़ मन हो, क्योंकि उसमें रोज़ गणित और फ़िज़िक्स होता है",
    toCommerce: "कॉमर्स तब बेहतर है जब बिज़नेस में ज़्यादा रुचि हो; गणित और इन्फॉर्मेटिक्स प्रैक्टिसेस के साथ वहाँ से बीसीए और बिज़नेस-टेक कोर्स भी खुलते हैं",
    bioToCommerce: "कॉमर्स तब बेहतर है जब बिज़नेस में ज़्यादा रुचि हो; वहाँ अकाउंटेंसी, बिज़नेस स्टडीज़ और अर्थशास्त्र पढ़ते हैं", pcmb: "इंजीनियरिंग का रास्ता भी खुला रखना हो तो पीसीएमबी में बायोलॉजी के साथ गणित भी होता है", pcb: "पीसीबी में फ़िज़िक्स, केमिस्ट्री और बायोलॉजी होते हैं: गणित अलग विषय नहीं है, बस फ़िज़िक्स में थोड़ी गणना होती है",
    closes: "गणित छोड़ने से कुछ रास्ते बंद होते हैं: " },
} as const;
/** The one question that would change the lean, with the buttons that answer it; each button's own message moves on and never brings the card back. */
const LEAN_ASK = {
  business: {
    en: { ask: "Do you also feel drawn to engineering or technology, or is it mainly business?", chips: [["Engineering or technology too", "I feel drawn to engineering and technology as well as business. Which stream keeps both open?"], ["Mainly business", "It is mainly business for me. Which subjects should I take in commerce?"], ["Not sure yet", "How do I find out which stream suits me?"]] },
    hl: { ask: "Kya aapka mann engineering ya technology ki taraf bhi hai, ya zyada business ki taraf?", chips: [["Engineering ya technology bhi", "Mera mann engineering aur technology ki taraf bhi hai aur business ki taraf bhi. Kaun si stream mein dono raaste khule rahenge?"], ["Zyada business", "Mera mann zyada business ki taraf hai. Commerce mein kaun se subjects lun?"], ["Abhi pakka nahi", "Kaise pata karun ki mere liye kaun si stream sahi rahegi?"]] },
    hi: { ask: "क्या आपका मन इंजीनियरिंग या टेक्नोलॉजी की तरफ़ भी है, या ज़्यादा बिज़नेस की तरफ़?", chips: [["इंजीनियरिंग या टेक्नोलॉजी भी", "मेरा मन इंजीनियरिंग और टेक्नोलॉजी की तरफ़ भी है और बिज़नेस की तरफ़ भी। किस स्ट्रीम में दोनों रास्ते खुले रहेंगे?"], ["ज़्यादा बिज़नेस", "मेरा मन ज़्यादा बिज़नेस की तरफ़ है। कॉमर्स में कौन से विषय लूँ?"], ["अभी पक्का नहीं", "कैसे पता करूँ कि मेरे लिए कौन सी स्ट्रीम सही रहेगी?"]] },
  },
  tech: {
    en: { ask: "Would you enjoy maths and physics every day, or does business interest you more?", chips: [["Maths and physics every day", "I would enjoy maths and physics every day. What can I study after science with maths?"], ["Business more", "Business interests me more. Which subjects should I take in commerce?"], ["Not sure yet", "How do I find out which stream suits me?"]] },
    hl: { ask: "Kya roz maths aur physics padhna achha lagega, ya business mein zyada interest hai?", chips: [["Roz maths aur physics", "Mujhe roz maths aur physics padhna achha lagega. Science with maths ke baad kya padh sakte hain?"], ["Business zyada", "Mera interest business mein zyada hai. Commerce mein kaun se subjects lun?"], ["Abhi pakka nahi", "Kaise pata karun ki mere liye kaun si stream sahi rahegi?"]] },
    hi: { ask: "क्या रोज़ गणित और फ़िज़िक्स पढ़ना अच्छा लगेगा, या बिज़नेस में ज़्यादा रुचि है?", chips: [["रोज़ गणित और फ़िज़िक्स", "मुझे रोज़ गणित और फ़िज़िक्स पढ़ना अच्छा लगेगा। साइंस विद मैथ्स के बाद क्या पढ़ सकते हैं?"], ["बिज़नेस ज़्यादा", "मेरी रुचि बिज़नेस में ज़्यादा है। कॉमर्स में कौन से विषय लूँ?"], ["अभी पक्का नहीं", "कैसे पता करूँ कि मेरे लिए कौन सी स्ट्रीम सही रहेगी?"]] },
  },
  bio: {
    en: { ask: "Would you enjoy studying biology every day, or does business interest you more?", chips: [["Biology every day", "I would enjoy biology every day. What can I study after science with biology?"], ["Business more", "Business interests me more. Which subjects should I take in commerce?"], ["Not sure yet", "How do I find out which stream suits me?"]] },
    hl: { ask: "Kya roz biology padhna achha lagega, ya business mein zyada interest hai?", chips: [["Roz biology", "Mujhe roz biology padhna achha lagega. Science with biology ke baad kya padh sakte hain?"], ["Business zyada", "Mera interest business mein zyada hai. Commerce mein kaun se subjects lun?"], ["Abhi pakka nahi", "Kaise pata karun ki mere liye kaun si stream sahi rahegi?"]] },
    hi: { ask: "क्या रोज़ बायोलॉजी पढ़ना अच्छा लगेगा, या बिज़नेस में ज़्यादा रुचि है?", chips: [["रोज़ बायोलॉजी", "मुझे रोज़ बायोलॉजी पढ़ना अच्छा लगेगा। साइंस विद बायोलॉजी के बाद क्या पढ़ सकते हैं?"], ["बिज़नेस ज़्यादा", "मेरी रुचि बिज़नेस में ज़्यादा है। कॉमर्स में कौन से विषय लूँ?"], ["अभी पक्का नहीं", "कैसे पता करूँ कि मेरे लिए कौन सी स्ट्रीम सही रहेगी?"]] },
  },
} as const;
/** The checked reply to "science or commerce?" when the message also says what the student likes (T-09); undefined for a bare choice and for anything else. One full stop only: the two-sentence cut keeps every line. */
export function streamLeanReply(question: string, lang: ReplyLang): FixedGuestReply | undefined {
  const said = streamLean(question);
  if (said === undefined) return undefined;
  const l = lng(lang), t = LEAN_TEXT[l], x = said.labels.map((y) => y[l]).join(t.and), next = LEAN_ASK[said.kind][l];
  const lead = said.kind === "business" ? t.commerce(x, said.maths) : t[said.kind](x);
  const rows = said.kind === "bio" ? [t.bioToCommerce, said.maths === "weak" ? t.pcb : t.pcmb] : said.kind === "tech" ? [t.toCommerce, cap(commerceMaths(l))]
    : said.maths === "weak" ? [`${t.closes}${COMMERCE_MATHS[l].ask}`, t.toScience] : [t.toScience, cap(commerceMaths(l))];
  return { text: [`${lead}${l === "hi" ? "।" : "."} ${t.yours}`, ...rows.map((r) => `- ${r}`)].join("\n"), ask: next.ask, chips: next.chips.map(([label, ask]) => ({ label, ask })), sources: withSources([LEAN_SRC]), general: false };
}
/** The checked fixed reply of a guest ask, in the student's language, or undefined: sports career, the stream guide for computers, science or commerce with an interest told, a careers list for economics, drawing or maths, the work of an actuary or a data scientist. */
export function guestFixedReply(question: string, lang: ReplyLang, state: ReasonState = { told: false, asked: false }, ctx: EntranceCtx = {}): FixedGuestReply | undefined {
  const law = lawCareerReply(question, lang, ctx);
  if (law !== undefined) return law;
  const sports = sportsCareerReply(question, lang);
  if (sports !== undefined) return { ...sports, general: false };
  const drone = dronePilotReply(question, lang);
  if (drone !== undefined) return drone;
  const pilotCost = pilotCostReply(question, lang);
  if (pilotCost !== undefined) return pilotCost;
  const stream = streamGuide(question, state, lang);
  if (stream !== undefined) return stream;
  const lean = streamLeanReply(question, lang);
  if (lean !== undefined) return lean;
  const topic = careerListTopic(question);
  if (topic !== undefined) return listReply(topic, lang);
  const work = careerWorkTopic(question);
  if (work !== undefined) { const r = WORK_REPLY[work], l = lng(lang); return { text: r.text[l], ask: r.ask[l], chips: [], sources: withSources(r.sources), general: r.general }; }
  return undefined;
}

// ---- 30 Dec (w16): a girl told that a field is not for girls ----
/** The writer's own words that she is a girl. */
const GIRL_SELF_RE = /(?<![\p{L}\p{M}])(?:(?:i\s+am|i\s?m|as|being|because\s+im)\s+(?:a\s+)?girl|(?:main?|mein|me)\s+(?:ek\s+)?ladki\s+(?:hoon|hun|hu|hoo|hon)|ladki\s+(?:hoon|hun|hu|hoo|hon)|(?:मैं|मै)\s+(?:एक\s+)?(?:लडकी|लडकी)\s+(?:हूँ|हूं|हु)|(?:लडकी|लडकी)\s+(?:हूँ|हूं|हु))(?![\p{L}\p{M}])/u;
/** Or: her own people say it to her ("my father told me girls should not ...", "mujhe ghar wale bolte hain ladkiyan ..."). */
const GIRL_TOLD_RE = /(?<![\p{L}\p{M}])(?:tells?|told|telling)\s+me(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])mujhe(?![\p{L}\p{M}]).*(?<![\p{L}\p{M}])(?:bolt[ei]|kehte|kehti|kahte|kahti|mana|bol|keh|kah)(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])मुझे(?![\p{L}\p{M}]).*(?<![\p{L}\p{M}])(?:बोलते|बोलती|कहते|कहती|मना|बोल|कह)(?![\p{L}\p{M}])/u;
const GIRL_NAMED_RE = /(?<![\p{L}\p{M}])(?:girls?|ladki(?:yon|yo|yan|ya)?|लडकी|लडकियों|लडकियाँ|लडकियां|लडकी|लडकियों|लडकियाँ|लडकियां)(?![\p{L}\p{M}])/u;
const GIRL_FIELDS = "engineering engineer btech medicine medical mbbs doctor pilot science pcm math maths coding computer computers software technology architecture architect law lawyer commerce mechanical civil electrical इंजीनियरिंग इंजीनियर मेडिकल डॉक्टर पायलट साइंस विज्ञान गणित मैथ्स कोडिंग कंप्यूटर आर्किटेक्चर वकील वकालत कानून कॉमर्स".split(" ");
const GIRL_BAN_RE = new RegExp([
  String.raw`(?<![\p{L}\p{M}])(?:shouldnt|should\s+not|must\s+not|not\s+(?:meant\s+)?for|not\s+(?:a\s+)?(?:good|safe|suitable|right)|(?:dont|do\s+not)\s+(?:take|do|choose|study|join|pick|become)|told\s+me\s+not|not\s+to\s+(?:take|do|choose|study|join|pick|become)|(?:cant|cannot|can\s+not)\s+(?:do|take|study|become|be))(?![\p{L}\p{M}])`,
  String.raw`(?<![\p{L}\p{M}])(?:(?:nahi|nahin|nhi)\s+(?:karni|karna|leni|lena|banna|padhni|padhna)\s+(?:chahiye|chahie)|mat\s+(?:karo|karna|lo|lena|le|kar|padho|padhna|bano|banna)|mana\s+(?:kar|karte|karti|kiya|hai)|(?:ke|k)\s+liye\s+(?:nahi|nahin|nhi)|(?:safe|theek|thik|sahi|achhi|achha|acchi|accha)\s+(?:nahi|nahin|nhi)|(?:nahi|nahin|nhi)\s+(?:kar|le|ban|padh)\s+sakt[iey])(?![\p{L}\p{M}])`,
  String.raw`(?<![\p{L}\p{M}])(?:नहीं\s+(?:करनी|करना|लेनी|लेना|बनना|पढनी|पढना)\s+चाहिए|मत\s+(?:करो|करना|लो|लेना|पढो|पढना|बनो|बनना)|मना\s+(?:कर|करते|करती|किया|है)|के\s+लिए\s+नहीं|(?:सुरक्षित|ठीक|सही|अच्छी|अच्छा)\s+नहीं|नहीं\s+(?:कर|ले|बन|पढ)\s+सकत[ीे])(?![\p{L}\p{M}])`,
].join("|"), "u");
/** Somebody says it, or it is said of all girls: without one of the two it is her own doubt or choice. */
const GIRL_SAID_RE = /(?<![\p{L}\p{M}])(?:says?|saying|said|tells?|telling|told|(?<!i\s)thinks?|bolt[ei]|bola|kehte|kehti|kaha|kahte|kahti|mana|(?:bol|keh|kah)\s+rah[ei])(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:बोलते|बोलती|बोला|कहते|कहती|कहा|मना|(?:बोल|कह)\s+रह[ेी])(?![\p{L}\p{M}])/u;
const GIRL_ALL_RE = /(?<![\p{L}\p{M}])(?:girls|ladki(?:yon|yo|yan|ya)|लडकियों|लडकियाँ|लडकियां)(?![\p{L}\p{M}])/u;
/** A yes/no question of fact: "is engineering not safe", "kya ladkiyon ko ... nahi karni chahiye" ("what should I do" and "kya karun" are asks for help). */
const GIRL_FACT_Q_RE = new RegExp(String.raw`(?<![\p{L}\p{M}])(?:(?:is|are|can|could|should|must|will|would)\s+(?:it|this|that|girls?|a\s+girl|the|being|field|career|${GIRL_FIELDS.join("|")})|(?:do|does)\s+(?:girls?|a\s+girl))(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:kya|क्या)(?!\s+(?:kar|करू|करूँ|करूं|करना|करें|करे)|$)(?![\p{L}\p{M}])`, "u");
const GIRL_STUDY_RE = /^(?:study|studying|padh\p{L}*|पढ[\p{L}\p{M}]*)$/u;
/**
 * 30 Dec (w16 review): the fixed reply is given only when EVERY word of the message is one of these: a girl, a field, "my family says", "should not". Any other word (a brother, a friend, "unsafe", "run away",
 * "touch", "phone", NDA, "which", "good for girls?" with a place) leaves the message to the model, its rule for girls and the normal hard-moment path.
 */
const GIRL_KNOWN = new Set([...GIRL_FIELDS, ...("i im am a an as being my me mine because since so and but or that this it is are be the for to in on of do does doing done not no dont doesnt should shouldnt must can cant cannot could would will take takes taking study studying choose choosing join joining pick become becoming want wants like " +
  "girl girls father mother dad mom mum mummy papa parents family relatives grandparents people everyone everybody they say says saying said tell tells telling told think thinks keep keeps only just really very good safe suitable right meant field fields career course branch stream degree job what now then still try " +
  "main mai mein me mujhe mujhse mere meri mera mujhko ek ladki ladkiyon ladkiyo ladkiyan ladkiya hoon hun hu hoo hon ho hai hain he h ko ke k ki ka se par pe liye nahi nahin nhi karni karna karne karo kar karte karti karu karun karoon karoonga chahiye chahie chahti chahte leni lena lene lo le padhni padhna padhne padho padh banna banne bano ban sakti sakte sakta sakti mat mana kiya " +
  "kyunki kyuki kyonki kyoki kyuki chunki isliye ghar gharwale gharwalon wale walon wali maa pitaji mumma parivar rishtedar rishtedaar log sab sabhi aisa aise yeh ye yahi wo woh bolte bolti bol bola kehte kehti keh kaha kah kahte kahti rahe rahi raha toh to aur lekin magar kya ab abhi phir bhi hi safe theek thik sahi achhi achha acchi accha pasand khud " +
  "मैं मै मुझे मुझसे मेरे मेरी मेरा एक लड़की लड़कियों लड़कियाँ लड़कियां लडकी लडकियों लडकियाँ लडकियां हूँ हूं हु हो है हैं को के की का कि से में पर लिए नहीं मत करनी करना करने करो कर करते करती करूँ करूं चाहिए चाहती चाहते लेनी लेना लेने लो ले पढ़नी पढ़ना पढ़ने पढ़ो पढ़ बनना बनने बनो बन सकती सकते मना किया क्योंकि इसलिए घर घरवाले घरवालों वाले वालों माँ मां पापा पिताजी मम्मी परिवार रिश्तेदार लोग सब सभी ऐसा ऐसे यह ये वो बोलते बोलती बोल बोला कहते कहती कह कहा रहे रही तो और लेकिन मगर क्या अब अभी फिर भी ही सुरक्षित ठीक सही अच्छी अच्छा पसंद खुद").split(" ")].map((w) => w.normalize("NFC").replace(/\u093C/gu, "")));
const GIRL_FIELDS_PLAIN = new Set(GIRL_FIELDS.map((w) => w.normalize("NFC").replace(/\u093C/gu, "")));
const GIRL_REPLY = {
  en: { text: "Being a girl is no reason to leave a field; girls study and work in this field too, and what counts is what you enjoy and can do\nYou could say to your family: I have thought about this carefully and I would like to try it, so please hear me out", ask: "What do you yourself like about it?" },
  hl: { text: "Ladki hona kisi field ko chhodne ki wajah nahi hai; ladkiyan is field mein bhi padhti aur kaam karti hain, aur zaroori yeh hai ki aapko kya pasand hai aur aap kya kar sakti hain\nAap ghar walon se keh sakti hain: Maine iske baare mein achhe se socha hai aur main ise try karna chahti hoon, kripya meri baat sunein", ask: "Aapko khud ismein kya pasand hai?" },
  hi: { text: "लड़की होना किसी फ़ील्ड को छोड़ने की वजह नहीं है; लड़कियाँ इस फ़ील्ड में भी पढ़ती और काम करती हैं, और ज़रूरी यह है कि आपको क्या पसंद है और आप क्या कर सकती हैं\nआप घरवालों से कह सकती हैं: मैंने इस बारे में अच्छे से सोचा है और मैं इसे आज़माना चाहती हूँ, कृपया मेरी बात सुनिए", ask: "आपको खुद इसमें क्या पसंद है?" },
} as const;
/** A girl (by her own words, or told so by her own family) who is told that a study or career field is not for girls: the checked reply. Undefined for any other message: another person's story, a question of fact, a hard moment. */
export function girlFieldReply(question: string, lang: ReplyLang): { text: string; ask: string } | undefined {
  const t = question.normalize("NFC").replace(/\u093C/gu, "").toLowerCase().replace(/[’'`]/gu, "").replace(/b\.\s?tech/gu, "btech").replace(/[?!.,;:।()"“”\-–—…]/gu, " ").replace(/\s+/gu, " ").trim();
  if (t === "" || t.length > 220) return undefined;
  const words = t.split(" ");
  if (!words.every((w) => GIRL_KNOWN.has(w)) || !words.some((w) => GIRL_FIELDS_PLAIN.has(w))) return undefined;
  if (!GIRL_NAMED_RE.test(t) || !GIRL_BAN_RE.test(t) || !(GIRL_SELF_RE.test(t) || GIRL_TOLD_RE.test(t))) return undefined;
  // 30 Dec, second look: her own doubt ("I am a girl and I can't do maths"), a question of fact ("is engineering not safe?") and a ban on study as a whole are not this story
  if (!GIRL_SAID_RE.test(t) && !GIRL_ALL_RE.test(t)) return undefined;
  if (GIRL_FACT_Q_RE.test(t)) return undefined;
  if (words.some((w, i) => GIRL_STUDY_RE.test(w) && !words.slice(Math.max(0, i - 2), i + 3).some((x) => GIRL_FIELDS_PLAIN.has(x)))) return undefined;
  if (crisisGuard(question).level !== "none" || stressSignal(question) || HARD_LINE_RE.test(question)) return undefined;
  const r = GIRL_REPLY[lng(lang)];
  return { text: r.text, ask: r.ask };
}

// ---- 29 Dec (w7 T-02): an open stream question with only a liking asks why first ----
const STREAM_WORD_RE = /(?<![\p{L}\p{M}])streams?(?![\p{L}\p{M}])|स्ट्रीम|स्ट्रीम्स/iu;
const STREAM_CHOOSE_RE = /(?<![\p{L}\p{M}])(?:choose|pick|take|select|which|kaun\s*s[ia]|konsi|kaunsi|lun|lu|chunu|chunun|chuno)(?![\p{L}\p{M}])|चुन|कौन\s*सी|कौनसी|लूं|लूँ|लेनी|लेना/iu;
/** The student wants the answer itself, a list or a comparison now: "just tell me", "directly", "compare", "all streams". */
const DIRECT_ASK_RE = /(?<![\p{L}\p{M}])(?:just\s+tell|tell\s+me\s+(?:directly|straight)|directly|straight|bas\s+bata\w*|seedha\s+bata\w*|compare|comparison|difference|all\s+(?:the\s+)?streams|list|without\s+asking|don'?t\s+ask|no\s+questions)(?![\p{L}\p{M}])|सीधे|बस\s+बता|तुलना|फर्क|अंतर|सभी\s+स्ट्रीम|सारी\s+स्ट्रीम/iu;
const STREAM_WHY = {
  en: { say: "That is a good place to start, and several streams keep that door open. What do you enjoy most about it?", chips: ["Building things or coding", "Solving problems and maths", "Understanding how things work"] },
  hl: { say: "Yeh ek achhi shuruaat hai, aur kai streams mein yeh raasta khula rehta hai. Aapko ismein sabse zyada kya pasand hai?", chips: ["Cheezein banana ya coding", "Problems aur maths solve karna", "Samajhna ki cheezein kaise kaam karti hain"] },
  hi: { say: "यह एक अच्छी शुरुआत है, और कई स्ट्रीम में यह रास्ता खुला रहता है। आपको इसमें सबसे ज़्यादा क्या पसंद है?", chips: ["चीज़ें बनाना या कोडिंग", "समस्याएँ और गणित हल करना", "यह समझना कि चीज़ें कैसे काम करती हैं"] },
} as const;
const STREAM_WHY_ASK = {
  en: ["I enjoy building things and coding. Which stream should I choose?", "I enjoy solving problems and maths. Which stream should I choose?", "I enjoy understanding how things work. Which stream should I choose?"],
  hl: ["Mujhe cheezein banana aur coding pasand hai. Kaun si stream chunun?", "Mujhe problems aur maths solve karna pasand hai. Kaun si stream chunun?", "Mujhe samajhna pasand hai ki cheezein kaise kaam karti hain. Kaun si stream chunun?"],
  hi: ["मुझे चीज़ें बनाना और कोडिंग पसंद है। कौन सी स्ट्रीम चुनूँ?", "मुझे समस्याएँ और गणित हल करना पसंद है। कौन सी स्ट्रीम चुनूँ?", "मुझे यह समझना पसंद है कि चीज़ें कैसे काम करती हैं। कौन सी स्ट्रीम चुनूँ?"],
} as const;
/**
 * 29 Dec (w8 T-02): the realistic streams for a liking, one short sentence before the question. Suggestions in "usual way in" words, never "only" or a promise;
 * a liking with no row here keeps the plain STREAM_WHY text.
 */
const STREAM_LIKINGS: ReadonlyArray<{ re: RegExp; label: Words; en: string; hl: string; hi: string }> = [
  { re: /comput|(?<![\p{L}\p{M}])cod(?:e|ing)(?![\p{L}\p{M}])|programming|कंप्यूटर|कम्प्यूटर|कोडिंग/iu, label: { en: "computers", hl: "computers", hi: "कंप्यूटर" },
    en: "Science with maths (PCM, with computer science) is the usual way in; commerce with maths and informatics practices also leads to BCA and business-tech courses.",
    hl: "Science with maths (PCM, computer science ke saath) aam raasta hai; maths aur informatics practices ke saath commerce se bhi BCA aur business-tech courses ka raasta khulta hai.",
    hi: "गणित के साथ साइंस (पीसीएम, कंप्यूटर साइंस के साथ) आमतौर पर अपनाया जाने वाला रास्ता है; गणित और इन्फॉर्मेटिक्स प्रैक्टिसेस के साथ कॉमर्स से भी बीसीए और बिज़नेस-टेक कोर्स का रास्ता खुलता है।" },
  { re: /biolog|जीव\s*विज्ञान|बायोलॉजी/iu, label: { en: "biology", hl: "biology", hi: "बायोलॉजी" },
    en: "Science with biology (PCB) is the usual way in for medicine, nursing, pharmacy and biotech; PCMB keeps engineering open as well.",
    hl: "Biology ke saath science (PCB) medicine, nursing, pharmacy aur biotech ka aam raasta hai; PCMB se engineering ka raasta bhi khula rehta hai.",
    hi: "बायोलॉजी के साथ साइंस (पीसीबी) मेडिसिन, नर्सिंग, फार्मेसी और बायोटेक का आम रास्ता है; पीसीएमबी से इंजीनियरिंग का रास्ता भी खुला रहता है।" },
  { re: /draw|(?<![\p{L}\p{M}])art(?![\p{L}\p{M}])|design|sketch|paint|ड्रॉइं|ड्राइं|चित्र|कला|डिज़ाइन|डिजाइन/iu, label: { en: "drawing and design", hl: "drawing aur design", hi: "ड्रॉइंग और डिज़ाइन" },
    en: "Arts or humanities is a common home for drawing and design, and design courses (through exams such as UCEED, NID and NIFT) take students from most streams, so science or commerce stay open too.",
    hl: "Drawing aur design ke liye arts ya humanities aam hai, aur design courses (UCEED, NID, NIFT jaise exams se) zyadatar streams ke students ko lete hain, isliye science ya commerce bhi khule rehte hain.",
    hi: "ड्रॉइंग और डिज़ाइन के लिए आर्ट्स या ह्यूमैनिटीज़ आम रास्ता है, और डिज़ाइन कोर्स (यूसीड, एनआईडी, निफ्ट जैसी परीक्षाओं से) ज़्यादातर स्ट्रीम के छात्रों को लेते हैं, इसलिए साइंस या कॉमर्स भी खुले रहते हैं।" },
  { re: /math|गणित|मैथ/iu, label: { en: "maths", hl: "maths", hi: "गणित" },
    en: "Science with maths (PCM) is the usual way in; commerce with maths also leads to economics, statistics and finance courses.",
    hl: "Maths ke saath science (PCM) aam raasta hai; maths ke saath commerce se bhi economics, statistics aur finance courses ka raasta khulta hai.",
    hi: "गणित के साथ साइंस (पीसीएम) आम रास्ता है; गणित के साथ कॉमर्स से भी अर्थशास्त्र, सांख्यिकी और फाइनेंस कोर्स का रास्ता खुलता है।" },
  { re: /business|money|finance|accounts?(?![\p{L}\p{M}])|accountancy|trading|बिज़नेस|बिजनेस|पैसे|फाइनेंस|अकाउंट|व्यापार/iu, label: { en: "business and money", hl: "business aur paise", hi: "बिज़नेस और पैसे" },
    en: "Commerce (with accountancy, business studies and economics) is the usual way in; adding maths keeps finance, data and economics courses open.",
    hl: "Commerce (accountancy, business studies aur economics ke saath) aam raasta hai; maths jodne se finance, data aur economics courses khule rehte hain.",
    hi: "कॉमर्स (अकाउंटेंसी, बिज़नेस स्टडीज़ और अर्थशास्त्र के साथ) आम रास्ता है; गणित जोड़ने से फाइनेंस, डेटा और अर्थशास्त्र के कोर्स खुले रहते हैं।" },
];
const STREAM_WHY_GENERIC_CHIPS = {
  en: ["The hands-on side", "The ideas behind it", "Using it to help people"],
  hl: ["Hands-on wala hissa", "Uske peeche ke ideas", "Logon ki madad karna"],
  hi: ["हाथ से करने वाला हिस्सा", "उसके पीछे के विचार", "लोगों की मदद करना"],
} as const;
const STREAM_WHY_GENERIC_ASK = {
  en: (lab: string) => [`I enjoy the hands-on side of ${lab}. Which stream should I choose?`, `I enjoy the ideas behind ${lab}. Which stream should I choose?`, `I enjoy using ${lab} to help people. Which stream should I choose?`],
  hl: (lab: string) => [`Mujhe ${lab} ka hands-on hissa pasand hai. Kaun si stream chunun?`, `Mujhe ${lab} ke peeche ke ideas pasand hain. Kaun si stream chunun?`, `Mujhe ${lab} se logon ki madad karna pasand hai. Kaun si stream chunun?`],
  hi: (lab: string) => [`मुझे ${lab} का हाथ से करने वाला हिस्सा पसंद है। कौन सी स्ट्रीम चुनूँ?`, `मुझे ${lab} के पीछे के विचार पसंद हैं। कौन सी स्ट्रीम चुनूँ?`, `मुझे ${lab} से लोगों की मदद करना पसंद है। कौन सी स्ट्रीम चुनूँ?`],
} as const;
/** Streams a student may name: two or more means a comparison, not an open question. */
const STREAM_NAMES: ReadonlyArray<RegExp> = [/\bsciences?\b|विज्ञान|साइंस/iu, /\bcommerce\b|कॉमर्स/iu, /\barts\b|\bhumanities\b|आर्ट्स/iu, /\bpcmb?\b|\bpcb\b/iu, /\bvocational\b|वोकेशनल/iu];
/** Another person the question speaks about: the student's own facts are not theirs (29 Dec w7 fix 3 and 4). */
const PERSON_EN = String.raw`(?<![\p{L}\p{M}])(?:my\s+(?:brother|sister|friend|son|daughter|cousin|classmate|child|kid|nephew|niece|wife|husband|mom|mother|dad|father)|he|she|him|his|her|they|them|their|mera\s+(?:bhai|dost|beta|cousin)|meri\s+(?:behen|bahan|dost|beti)|mere\s+(?:dost|bhai|bete)|uska|uski|usko|woh|wo)(?![\p{L}\p{M}])`;
const PERSON_HI = String.raw`(?<![\p{L}\p{M}])(?:मेरा\s+(?:भाई|दोस्त|बेटा)|मेरी\s+(?:बहन|दोस्त|बेटी)|मेरे\s+(?:दोस्त|भाई|बेटे)|उसकी|उसका|उसे|वह|वो)(?![\p{L}\p{M}])`;
const OTHER_PERSON_RE = new RegExp(`${PERSON_EN}|${PERSON_HI}`, "iu");
/** Words that turn the ask into something else: a direct demand, a negation, "can I", or another person. */
const NOT_BARE_RE = new RegExp([
  String.raw`(?<![\p{L}\p{M}])(?:just|only|bas|sirf|can\s+i|could\s+i|may\s+i|kya\s+main|(?:do|does|did|is|am|are|was|were|have|has|can|could|would|should)(?:n['’]?t|\s+not)|cannot|can['’]?t|not|never|hate|hates|dislike|dislikes|nah?in?)(?![\p{L}\p{M}])`,
  PERSON_EN,
  String.raw`(?<![\p{L}\p{M}])(?:नहीं|मत|सिर्फ|केवल|बस|क्या\s+मैं)(?![\p{L}\p{M}])`, PERSON_HI,
].join("|"), "iu");
/** A target career or a become-word: the student already has a goal, so the model answers with it. */
const GOAL_RE = /(?<![\p{L}\p{M}])(?:become|becoming|want\s+to\s+be|wanna\s+be|banna|banne|banu|career|careers)(?![\p{L}\p{M}])|बनना|बनने|बनूं|बनूँ|करियर/iu;
/** 29 Dec (w7 fix 3): the bare case only: one liked thing, no target career, one stream at most, nothing that asks for the answer itself. */
function bareStreamAsk(text: string): boolean {
  if (NOT_BARE_RE.test(text) || GOAL_RE.test(text) || careerFieldNamesIn(text).length > 0) return false;
  if (STREAM_NAMES.filter((re) => re.test(text)).length >= 2) return false;
  const words = text.normalize("NFC").split(/[^\p{L}\p{M}.]+/u);
  if (words.some((w) => ALIASES.some(([re]) => re.test(w)))) return false;
  // one liked thing: two closed subject words (maths and computers) are a wider ask
  return pathlynksSubjectWords(text).filter((w) => !STREAM_NAMES.some((re) => re.test(w)) && !STREAM_WORD_RE.test(w)).length <= 1;
}
/**
 * The first reply to an open stream question ("which stream should I choose if I like computers?") that gives only a liking: one friendly line, ONE
 * question about what they enjoy in it, and 3 buttons; the streams come after the answer. undefined when the student asks for the answer itself, the reason
 * is already told or asked, or the message is no stream choice or names no liking.
 */
export function streamWhyReply(text: string, state: ReasonState, lang: ReplyLang): { say: string; chips: { label: string; ask: string }[] } | undefined {
  if (state.told || state.asked || text.length > 160 || !STREAM_WORD_RE.test(text) || !STREAM_CHOOSE_RE.test(text) || !LIKING_RE.test(text) || DIRECT_ASK_RE.test(text) || FRAME_RE.test(text) || !bareStreamAsk(text)) return undefined;
  const l = lng(lang), t = STREAM_WHY[l];
  const own = text.replace(/(?<![\p{L}\p{M}])streams?(?![\p{L}\p{M}])|स्ट्रीम/giu, " ");
  const liking = STREAM_LIKINGS.find((x) => x.re.test(own));
  // The question is the same line as before; only the sentence that names the streams is new.
  const question = t.say.slice(t.say.search(l === "hi" ? /आपको इसमें सबसे/u : l === "hl" ? /Aapko ismein sabse/u : /What do you enjoy most/u));
  if (liking === undefined) return { say: t.say, chips: t.chips.map((label, i) => ({ label, ask: STREAM_WHY_ASK[l][i]! })) };
  if (liking.label.en === "computers") return { say: `${liking[l]} ${question}`, chips: t.chips.map((label, i) => ({ label, ask: STREAM_WHY_ASK[l][i]! })) };
  const lab = liking.label[l];
  return { say: `${liking[l]} ${question}`, chips: STREAM_WHY_GENERIC_CHIPS[l].map((label, i) => ({ label, ask: STREAM_WHY_GENERIC_ASK[l](lab)[i]! })) };
}

/** 29 Dec (w9 T-02): words that may stand around the liked subjects in an answer to "which stream?"; any other word means the student said more, and the model answers. */
const LIKING_FILLER_RE = /^(?:i|im|m|am|do|really|also|both|mostly|like|love|enjoy|interested|interest|in|at|good|and|or|my|favou?rite|subjects?|are|is|the|yes|well|mujhe|mujhko|muje|mera|meri|mere|main|ko|aur|ya|dono|mein|me|pasand|psand|hai|hain|h|ruchi|shauk|studies|studying|with|मुझे|मुझको|मेरी|मेरा|मैं|को|और|या|दोनों|में|पसंद|है|हैं|रुचि|शौक|विषय|हाँ)$/iu;
/** Is this an open "which stream should I take?" with nothing more in it? */
export const opensStream = (q: string | undefined): boolean => q !== undefined && q.length <= 160 && STREAM_WORD_RE.test(q) && STREAM_CHOOSE_RE.test(q) && !DIRECT_ASK_RE.test(q) && bareStreamAsk(q);
/** 30 Dec (w14): "which stream suits me?" in any of the three languages (also "kaun si stream sahi rahegi", "कौन सी स्ट्रीम सही रहेगी?"), asked for the student's own self; a direct ask for a list or a comparison, or an ask for a brother or a friend, is not this. */
const FOR_SELF_RE = /(?<![\p{L}\p{M}])(?:i|me|my|mine|mujhe|mujhko|muje|mere|mera|meri|main|mai|lu|lun|loon|chunu|chunun|10\s*th|tenth|class\s*10)(?![\p{L}\p{M}])|मेरे|मेरी|मेरा|मुझे|मुझको|मैं|लूँ|लूं|चुनूँ|चुनूं|10\s*वीं|दसवीं/iu;
const FOR_OTHER_RE = /(?<![\p{L}\p{M}])(?:brother|sister|sibling|friend|cousin|son|daughter|child|bhai|behen|behan|dost|beta|beti)(?![\p{L}\p{M}])|भाई|बहन|दोस्त|बेटे|बेटा|बेटी/iu;
export const asksStreamFit = (q: string): boolean => STREAM_WORD_RE.test(q) && FOR_SELF_RE.test(q) && !FOR_OTHER_RE.test(q) && !DIRECT_ASK_RE.test(q) && (STREAM_CHOOSE_RE.test(q) || /(?<![\p{L}\p{M}])(?:suits?|fits?|best|right|sahi|rahegi|rahega|theek)(?![\p{L}\p{M}])|सही|ठीक|रहेगी|रहेगा/iu.test(q));
/** The kinds of saved fact that say what a student likes or wants to become (never a budget goal or the marks of a subject). */
const LIKED_OR_GOAL_KEY_RE = /^(?!.*(?:budget|mark|score|fee|percent)).*(?:interest|goal|subject|hobb|favou?rite|activit|extracurricular|aspiration|ambition|dream)/iu;
/** Only what the student LIKES (never a goal, a dream or a career): the profile's words that may stand after "your interest in". */
const PROFILE_LIKED_KEY_RE = /^(?!.*(?:budget|mark|score|fee|percent|goal|aspiration|ambition|dream|career)).*(?:interest|subject|hobb|favou?rite|activit|extracurricular)/iu;
/** The hint for that ask when memory holds such a fact: it holds no student value and no digit (the model reads the facts from memory). */
export function streamKnownHint(question: string, facts: readonly { key: string; value: string }[]): string {
  if (!asksStreamFit(question) || !facts.some((f) => LIKED_OR_GOAL_KEY_RE.test(f.key) && f.value.trim() !== "")) return "";
  return " (The student asks which stream suits them and memory holds what they like or want to become: name one or two of those saved facts with their saved values, say plainly what they point to as a suggestion the student decides, never as an assessment result and never as an order, then ask ONE question. Do not give a generic list of streams. In a Hindi reply write the stream names in Devanagari: साइंस, कॉमर्स, आर्ट्स, ह्यूमैनिटीज़.)";
}
/** Maths and commerce subjects together point at one stream that keeps both. */
const MATHS_AND_BUSINESS = { en: "Commerce with maths keeps both together.", hl: "Commerce with maths mein dono saath chalte hain.", hi: "गणित के साथ कॉमर्स में दोनों साथ चलते हैं।" } as const;
/**
 * The answer to a bare "Which stream should I take after 10th?" when the student's next message only names what they like ("I like maths and business"): the realistic streams
 * for each liked subject, from the same table as the why-first line. undefined when the last question was no open stream question, or when the message says anything more.
 */
export function streamLikingReply(text: string, streamAsked: boolean, lang: ReplyLang): { say: string; ask: string } | undefined {
  if (!streamAsked || text.length > 120 || FRAME_RE.test(text) || STREAM_WORD_RE.test(text)) return undefined;
  const words = text.normalize("NFC").split(/[^\p{L}\p{M}]+/u).filter((w) => w !== "" && !LIKING_FILLER_RE.test(w));
  const likings = STREAM_LIKINGS.filter((x) => words.some((w) => x.re.test(w)));
  if (likings.length === 0 || likings.length > 2 || !words.every((w) => likings.some((x) => x.re.test(w)))) return undefined;
  const l = lng(lang), en = likings.map((x) => x.label.en);
  const row = (x: (typeof STREAM_LIKINGS)[number]): string => (likings.length === 1 ? x[l] : l === "en" ? `For ${x.label.en}: ${x.en}` : l === "hl" ? `${cap(x.label.hl)} ke liye: ${x.hl}` : `${x.label.hi} के लिए: ${x.hi}`);
  const lead = en.includes("maths") && en.includes("business and money") ? [MATHS_AND_BUSINESS[l]] : [];
  return { say: [...lead, ...likings.map(row)].join("\n\n"),
    ask: l === "en" ? "Do you already have a career in mind, or shall we look at careers that use what you like?" : l === "hl" ? "Kya aapke mann mein koi career hai, ya hum aapki pasand wale careers dekhein?" : "क्या आपके मन में कोई करियर है, या हम आपकी पसंद वाले करियर देखें?" };
}

// ---- 29 Dec (w7 S-HI): the CBSE subject name, and the known class and interest said in the opening words ----
/** The CBSE subject is "Informatics Practices"; the model writes "Information Practices", "Informatics Practice" and the like. */
export function withSubjectNames(text: string): string {
  // 29 Dec (w7 fix 6): "Informatics" is the subject already, only its spelling is mended; "Information" is mended only where the reply talks about school.
  const school = SCHOOL_TALK_RE.test(text);
  return text
    .replace(/\b(Informat(?:ics|ion|ic)|Informatic)\s+Practi(?:ces|ce|ses|se)\b/giu, (m, w: string) => (/^informatics$/iu.test(w) ? (/Practices$/u.test(m) ? m : "Informatics Practices") : school ? "Informatics Practices" : m))
    .replace(/(इ(?:न्|ं)फ़?ॉर्मे)(शन|टिक्स)(\s+प्रैक्टि(?:सेस|सेज़?|स|सिस))/gu, (m, _a: string, k: string) => (k === "टिक्स" || school ? "इन्फॉर्मेटिक्स प्रैक्टिसेस" : m));
}
const SCHOOL_TALK_RE = /(?<![\p{L}\p{M}])(?:cbse|icse|class(?:es)?|grade|stream|streams|subjects?|science|commerce|arts|humanities|physics|chemistry|maths?|mathematics|biology|english|computer\s+science|accountancy|economics|school|11th|12th|10th)(?![\p{L}\p{M}])|सीबीएसई|कक्षा|क्लास|स्ट्रीम|विषय|साइंस|विज्ञान|कॉमर्स|भौतिकी|रसायन|गणित|जीव\s+विज्ञान|अंग्रेज़ी|स्कूल|11वीं|12वीं|10वीं/iu;
const STAGE_TALK_RE = /(?<![\p{L}\p{M}])(?:streams?|subjects?|careers?|courses?|vishay|subject\s+chun\w*)(?![\p{L}\p{M}])|स्ट्रीम|विषय|करियर|कोर्स/iu;
/**
 * The class and the liked field the student's signed or confirmed facts hold, said once in the opening words of a stream, subject or career answer
 * ("Since you are in class 10 and like computers, here is what fits you."). Nothing is added when the facts hold neither, when the question is
 * about something else, or when the reply already says them.
 */
export function withKnownBasis(text: string, question: string, facts: readonly { key: string; value: string; source?: string }[], lang: ReplyLang, earlier: readonly string[] = [], talk: readonly string[] = []): string {
  if (!STAGE_TALK_RE.test(question) || FACT_ASK_RE.test(question) || OTHER_PERSON_RE.test(question)) return text;
  // 30 Dec (w16): a parent who spoke of their child is not told "you are in class N".
  if ([question, ...talk].some((t) => childWordIn(t) !== undefined)) return text;
  // 29 Dec (w7 fix 4): said once per chat, on the first reply that would carry it.
  if (earlier.some((a) => BASIS_OPEN_RE.test(a.trimStart()))) return text;
  const told = facts.filter((f) => /^(?:interests?|field_of_interest|liked_subjects?|favou?rite_subjects?)$/iu.test(f.key)).flatMap((f) => f.value.split(/[,;/]/u)).map((v) => v.trim().toLowerCase());
  if (told.some((v) => v.length >= 3 && text.toLowerCase().includes(v))) return text; // the reply already speaks of what the student told
  // 29 Dec (w8 S-HI): a class the student said in this talk may be named; it is theirs, not the site's record.
  // Only where the site's record holds a class: the student's words then replace the empty "class in your profile" line; they open no line of their own.
  const hasClassFact = facts.some((f) => /^(?:grade|class|standard|academic_level)$/iu.test(f.key));
  const saidGrade = hasClassFact ? [question, ...[...talk].reverse()].filter((t) => !OTHER_PERSON_RE.test(t)).map(classSaid).find((n) => n !== undefined) : undefined;
  const grade = saidGrade ?? facts.filter((f) => /^(?:grade|class|standard|academic_level)$/iu.test(f.key)).map((f) => /(?<!\d)(1[0-2]|[6-9])(?!\d)/u.exec(f.value.normalize("NFKC"))?.[1]).find((n) => n !== undefined);
  const likes = facts.filter((f) => /^(?:interests?|field_of_interest|liked_subjects?|favou?rite_subjects?)$/iu.test(f.key)).flatMap((f) => f.value.split(/[,;/]/u))
    .map((v) => v.trim().toLowerCase()).filter(knownInterest).slice(0, 2);
  const l = lng(lang);
  const said = (w: string): boolean => text.toLowerCase().includes(w.toLowerCase());
  const g = grade !== undefined && !new RegExp(`(?:class|कक्षा|क्लास|${grade}\\s*(?:th|वीं))\\s*${grade}?`, "iu").test(text.slice(0, 200)) ? grade : undefined;
  const likeList = likes.filter((v) => !said(v));
  // A reply that already speaks of the student's interest opens on it; adding the class beside it would say the same twice.
  if (likes.length > 0 && likeList.length === 0) return text;
  if (g === undefined && likeList.length === 0) return text;
  const like = joinNames(likeList, l);
  const plural = likeList.length > 1;
  const parts: string[] = [];
  // 29 Dec (w7 review 2): the saved turn never holds a value of the site's signed record, so a class that comes from the profile is spoken of, not written out.
  if (g !== undefined && saidGrade === undefined && facts.some((f) => /^(?:grade|class|standard|academic_level)$/iu.test(f.key) && f.source !== undefined && f.source !== "student-confirmed")) {
    const both = likeList.length > 0;
    // 29 Dec (w8 S-HI): "Going by the class in your profile, here is what fits you." says nothing; with no liking told, no opening line is written.
    if (!both) return text;
    return `${l === "en" ? `Going by the class in your profile${both ? ` and your interest in ${like}` : ""}, here is what fits you.`
      : l === "hl" ? `Aapke profile ki class${both ? ` aur ${like} mein aapki ruchi` : ""} ko dekhkar, yeh aapke liye hai.`
        : `आपकी प्रोफ़ाइल की कक्षा${both ? ` और ${like} में आपकी रुचि` : ""} को देखकर, यह आपके लिए है।`} ${text}`;
  }
  if (l === "en") { if (g !== undefined) parts.push(`are in class ${g}`); if (likeList.length > 0) parts.push(`like ${like}`); }
  else if (l === "hl") { if (g !== undefined) parts.push(`aap class ${g} mein hain`); if (likeList.length > 0) parts.push(`aapko ${like} pasand ${plural ? "hain" : "hai"}`); }
  else { if (g !== undefined) parts.push(`आप कक्षा ${g} में हैं`); if (likeList.length > 0) parts.push(`आपको ${like} पसंद ${plural ? "हैं" : "है"}`); }
  // 29 Dec (w9 S-HI): with only the class known, "Since you are in class 10, here is what fits you." promises a fit the class alone cannot show.
  if (likeList.length === 0) return `${l === "en" ? `You are in class ${g}, so this is a good time to think about it.` : l === "hl" ? `Aap class ${g} mein hain, toh yeh sochne ka sahi samay hai.` : `आप कक्षा ${g} में हैं, तो यह सोचने का सही समय है।`} ${text}`;
  const open = l === "en" ? `Since you ${parts.join(" and ")}, here is what fits you.`
    : l === "hl" ? `Kyunki ${parts.join(" aur ")}, yeh aapke liye hai.`
      : `क्योंकि ${parts.join(" और ")}, यह आपके लिए है।`;
  return `${open} ${text}`;
}
/**
 * The class (6 to 12) a student's own message names as theirs: "class 10", "grade 9", "10th grade", "in 10th", "10वीं में हूँ", "कक्षा 10"; Devanagari digits read too.
 * A bare "9th" is a date, a rank or a floor just as often, so it counts only beside a class word or a "studying in" word (w8 review).
 */
const CLASS_SAID_RES: readonly RegExp[] = [
  /(?<![\p{L}\p{M}\d])(?:class|grade|std|standard|कक्षा|क्लास)\s*(\d{1,2})(?!\d|\s*(?:th\s+)?(?:students?|friends?))/iu,
  /(?<![\d.])(\d{1,2})\s*(?:th|वीं|वी)\s*(?:class|grade|std|standard|कक्षा|क्लास)(?![\p{L}\p{M}])/iu,
  /(?<![\p{L}\p{M}])(?:am|i['’]?m|study|studying|now|currently|reading)\s+(?:now\s+|currently\s+|studying\s+)*in\s+(?:the\s+)?(\d{1,2})th(?![\p{L}\p{M}])(?!\s+(?:floor|rank|place|position|row|street|block|sector|month|week|year|semester|sem)(?![\p{L}\p{M}]))/iu,
  /(?<![\d.])(\d{1,2})\s*(?:th|वीं|वी)\s*(?:mein|me|mai|main|में)\s+(?:hoon|hun|hu|hoo|hai|hain|padh\p{L}*|हूँ|हूं|हैं|है|पढ[\p{L}\p{M}]*)(?![\p{L}\p{M}])/iu,
];
/** A class that is over, or that is only spoken of as a later point ("after class 12"), is not the class the student is in. */
const CLASS_OVER_RE = /(?<![\p{L}\p{M}])(?:after|passed|finished|completed|cleared|done\s+with|until|till|before)\s+(?:my\s+|the\s+)?(?:class|grade|std|standard)?\s*\d{1,2}|(?:class|grade|कक्षा|क्लास)\s*\d{1,2}(?:th|वीं)?\s*(?:ke\s+baad|के\s+बाद|pass(?![\p{L}\p{M}])|पास)|\d{1,2}(?:th|वीं)\s*(?:class\s+|grade\s+|कक्षा\s+|क्लास\s+)?(?:ke\s+baad|के\s+बाद|pass(?![\p{L}\p{M}])|पास)/giu;
function classSaid(t: string): string | undefined {
  const x = t.normalize("NFKC").replace(/[\u0966-\u096F]/gu, (d) => String(d.charCodeAt(0) - 0x966)).replace(CLASS_OVER_RE, " ");
  const n = Number(CLASS_SAID_RES.map((re) => re.exec(x)?.[1]).find((v) => v !== undefined));
  return n >= 6 && n <= 12 ? String(n) : undefined;
}
/** The opening line withKnownBasis writes, in any language: an earlier reply that carries it means it was already said. */
const BASIS_OPEN_RE = /^(?:(?:Since you |Going by the class |Kyunki aap|Aapke profile ki class|क्योंकि आप|आपकी प्रोफ़ाइल की कक्षा)[^.।]{0,160}(?:here is what fits you\.|yeh aapke liye hai\.|यह आपके लिए है।)|You are in class \d+, so this is a good time|Aap class \d+ mein hain, toh yeh sochne|आप कक्षा \d+ में हैं, तो यह सोचने)/u;
const NOT_AN_INTEREST_RE = /(?<![\p{L}\p{M}])(?:not|no|never|hate|hates|dislike|dislikes|don['’]?t|nahi|nahin)(?![\p{L}\p{M}])|नहीं|health|mental|anxiet|stress|depress|therap|trauma|panic|sad|lonel|disorder|cancer/iu;
/** An interest the code already knows as a school subject, field or career word (the closed list of classify.ts), alone: never a health word, a negation or a sentence. */
function knownInterest(v: string): boolean {
  if (v === "" || v.length > 30 || NOT_AN_INTEREST_RE.test(v)) return false;
  const items = fieldOptionItems(pathlynksSubjectWords(v), 12);
  return items.length === 1 && items[0] === v.replace(/\s+/gu, " ");
}

/**
 * 30 Dec (w14): a reply to a signed-in student never says "your maths", "your strong biology" or "your marks are good" when no such subject or mark is in the saved
 * facts or in the student's own messages. A subject said as the student's own becomes a plain need ("maths and physics in Class 12"); a sentence that claims good or
 * bad marks is dropped. What the student gave stays, and so does ordinary advice ("keep your grades up", "take your maths test", "if your maths is weak").
 * `given`: "key: value" of each saved fact and the student's own messages.
 */
const W0 = "(?<![\\p{L}\\p{M}])", W1 = "(?![\\p{L}\\p{M}])";
const OWN_SUBJECTS: readonly { re: string; given?: string; notAfter?: string }[] = [
  { re: "maths?|mathematics|गणित|मैथ्स|मैथ", given: "pcmb?" },
  { re: "physics|भौतिकी|भौतिक\\s+विज्ञान|फिजिक्स|फ़िज़िक्स", given: "pc[mb]|pcmb" },
  { re: "chemistry|रसायन\\s+विज्ञान|रसायन|केमिस्ट्री", given: "pc[mb]|pcmb" },
  { re: "biology|जीव\\s*विज्ञान|बायोलॉजी", given: "bio|pcm?b" },
  { re: "computer\\s+science|कंप्यूटर\\s+(?:साइंस|विज्ञान)", given: "computers?|coding|programming|कंप्यूटर|कम्प्यूटर" },
  { re: "economics|अर्थशास्त्र" },
  { re: "history|इतिहास" },
  { re: "geography|भूगोल" },
  { re: "science|विज्ञान|साइंस", given: "pc[mb]|pcmb", notAfter: "(?<!(?:computer|data|political|कंप्यूटर|डेटा|जीव|भौतिक|रसायन)\\s+)" },
];
const SUBJECT_GIVEN = OWN_SUBJECTS.map((x) => ({ word: new RegExp(`^(?:${x.re})$`, "iu"), said: new RegExp(`${W0}${x.notAfter ?? ""}(?:${x.re}${x.given ? `|${x.given}` : ""})${W1}`, "iu") }));
const OWN_WORD = "(?:your|aapki|aapke|aapka|आपकी|आपके|आपका)";
const OWN_SUBJECT_ALT = OWN_SUBJECTS.map((x) => `(?:${x.re})`).join("|");
const OWN_QUALITY = "(?:strong|good|best|solid|excellent|top)";
/** Words after the subject that make it a test, a class or a choice, not something the student has. */
const NOT_OWNED_AFTER_RE = /^\s+(?:(?:ka|ki|ke|का|की|के)\s+)?(?:interests?|ruchi|रुचि|tests?|exams?|papers?|scores?|requirements?|levels?|streams?|options?|choices?|teachers?|tutors?|degrees?|courses?|class(?:es)?(?!\s*\d)|syllabus|textbooks?|notes|projects?|of|परीक्षा|टेस्ट|स्कोर|पेपर|टीचर|शिक्षक|स्ट्रीम|कोर्स|विकल्प)(?![\p{L}\p{M}])/iu;
/** "if your maths is weak", "is your maths strong": asked or supposed, not said. */
const SUPPOSED_BEFORE_RE = /(?<![\p{L}\p{M}])(?:if|whether|unless|once|when|is|are|agar|yadi|jab|अगर|यदि|जब)\s+$/iu;
const OWN_RUN_RE = new RegExp(`${W0}(${OWN_WORD})\\s+((?:${OWN_QUALITY}\\s+)?(?:${OWN_SUBJECT_ALT})${W1}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+(?:and|aur|और|&)\\s+)(?:${OWN_SUBJECT_ALT})${W1})*)`, "giu");
const MARK_WORD = "(?:marks|grades?|percentage|अंक|नंबर|मार्क्स)";
const MARK_JUDGED = "(?:good|strong|high|higher|great|excellent|top|solid|impressive|low|weak|average|enough|achhe|acche|achhi|achchhe|badhiya|kam|अच्छे|अच्छा|मज़बूत|बेहतरीन|शानदार|कम)";
/** "your marks in physics are strong", "your maths score is high", "aapke marks achhe hain", "आपके विज्ञान में अच्छे अंक हैं": a claim about marks. */
const OWN_MARKS_CLAIM_RE = new RegExp(`(?<before>^|.*?[^\\p{L}\\p{M}])${OWN_WORD}\\s+(?:`
  + `(?:[\\p{L}\\p{M}\\d]+\\s+){0,3}?(?:${MARK_WORD}|(?:${OWN_SUBJECT_ALT})\\s+scores?)(?:\\s+(?:in|for)\\s+[^.,;:?!]{1,40}?)?\\s+(?:are|were|is|was|look|looks|show|shows)\\s+(?:(?:already|very|quite|really|also|so|you|a)\\s+){0,2}${MARK_JUDGED}`
  + `|(?:[\\p{L}\\p{M}\\d]+\\s+){0,4}?${MARK_WORD}\\s+(?:(?:bahut|kaafi|kafi|bhi|बहुत|काफ़ी|काफी|भी)\\s+){0,2}${MARK_JUDGED}\\s+(?:hain|hai|हैं|है)`
  + `|(?:[\\p{L}\\p{M}\\d]+\\s+){0,4}?${MARK_JUDGED}\\s+${MARK_WORD}\\s+(?:hain|hai|हैं|है))${W1}`, "iu");
const MARKS_SUPPOSED_RE = /(?<![\p{L}\p{M}])(?:if|whether|unless|once|when|until|sure|ensure|check|agar|yadi|jab|अगर|यदि|जब)(?![\p{L}\p{M}])/iu;
/** The student gave marks: a marks word, or a score with its figure ("grade 10" is a class, "a high score" is a wish). */
const MARKS_GIVEN_RE = /(?<![\p{L}\p{M}])(?:marks|percent(?:age|ile)?|c?gpa|grades|अंक|अंकों|नंबर|मार्क्स|प्रतिशत)(?![\p{L}\p{M}])|\d\s*%|(?<![\p{L}\p{M}])scor(?:e|es|ed)(?![\p{L}\p{M}])[^\d\n]{0,12}\d/iu;
const OWN_QUALITY_RE = new RegExp(`^${OWN_QUALITY}\\s+`, "iu");
const OWN_SPLIT_RE = /\s*,\s*(?:and\s+)?|\s+(?:and|aur|और|&)\s+/iu;
export function withoutOwnedSubjects(text: string, given: readonly string[]): string {
  const said = given.join("\n").normalize("NFC").replace(/_/gu, " ");
  const subjectGiven = (word: string): boolean => SUBJECT_GIVEN.some((x) => x.word.test(word.trim().replace(/\s+/gu, " ")) && x.said.test(said));
  const allGiven = (run: string): boolean => run.replace(OWN_QUALITY_RE, "").split(OWN_SPLIT_RE).every(subjectGiven);
  const marksGiven = MARKS_GIVEN_RE.test(said);
  const fixed = (sentence: string): string | undefined => {
    const claim = marksGiven ? null : OWN_MARKS_CLAIM_RE.exec(sentence);
    if (claim && !MARKS_SUPPOSED_RE.test(claim.groups?.before ?? "")) return undefined;
    return sentence.replace(OWN_RUN_RE, (all, _own: string, run: string, at: number) => {
      const before = sentence.slice(0, at);
      if (allGiven(run) || SUPPOSED_BEFORE_RE.test(before) || NOT_OWNED_AFTER_RE.test(sentence.slice(at + all.length))) return all;
      return /[\p{L}\p{M}]/u.test(before) ? run : run.replace(/^\p{L}/u, (c) => c.toUpperCase());
    });
  };
  return text.normalize("NFC").split("\n").map((line) => line.split(/(?<=[.!?।])\s+/u).flatMap((x) => fixed(x) ?? []).join(" ")).join("\n").replace(/\n{3,}/gu, "\n\n").trim();
}
/** One plain sentence naming the entrance test, added only when the reply does not name it already. */
export function withEntrance(question: string, text: string, lang: ReplyLang, ctx: EntranceCtx = {}): string {
  const c = entranceCareer(question, ctx);
  if (c?.exam === undefined || c.exam.re.test(text) || text === streamLeanReply(question, lang)?.text || text === lawCareerReply(question, lang, ctx)?.text) return text;
  const l = lng(lang);
  const line = entranceSentences(c.exam, l);
  return `${text.trimEnd()} ${line}`;
}

/** One question that moves the student on, from the entrance test the reply named; "" when the question is no such ask. */
export function entranceAsk(question: string, lang: ReplyLang, ctx: EntranceCtx = {}): string {
  const c = entranceCareer(question, ctx);
  if (c?.exam === undefined) return "";
  const l = lng(lang);
  // 29 Dec (w7 fix): the exam is named by its own short name in the table, never the first word of its long text.
  const name = c.exam.short[l];
  return l === "en" ? `Would you like to know how to start preparing for ${name}?`
    : l === "hl" ? `Kya aap jaanna chahenge ki ${name} ki taiyaari kaise shuru karein?`
      : `क्या आप जानना चाहेंगे कि ${name} की तैयारी कैसे शुरू करें?`;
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
/** A fee, eligibility, salary or other fact question: the answer is the fact, no reason question beside it. */
const FACT_ASK_RE = /(?<![\p{L}\p{M}])(?:how\s+many\s+years|how\s+long|kitne\s+saal|duration|years?|fees?|cost|salary|salaries|pay|eligib\w*|cut-?offs?|age\s+limit|qualifications?|syllabus|exam\s+dates?|kharcha|kharch|vetan)(?![\p{L}\p{M}])|फीस|सैलरी|वेतन|योग्यता|कितने\s+साल/iu;
const REASON_TOLD_RE = /(?<![\p{L}\p{M}])(?:because|since|as\s+i|kyunki|kyonki|isliye|isliye)(?![\p{L}\p{M}])|क्योंकि|इसलिए/iu;

/** What the earlier turns of the chat say about the reason: told by the student, or already asked by us. Booleans only, so a guest's earlier words never cross. */
export interface ReasonState { readonly told: boolean; readonly asked: boolean }
export function reasonState(seen: readonly { q: string; a: string }[]): ReasonState {
  return { told: seen.some((t) => REASON_TOLD_RE.test(t.q) || LIKING_RE.test(t.q)), asked: seen.some((t) => REASON_Q_RE.test(t.a) || t.a.includes(ASK_MARK)) };
}
/**
 * One short question about the reason or the liked part, for a career answer that ends with no question. "" when the reply already
 * asks something, the reason is already told, a reason question was asked earlier in the chat, or no career is in the talk.
 */
export function reasonAsk(input: { text: string; said: string; hasAsk: boolean; hasOptions?: boolean; state: ReasonState; lang: ReplyLang; careerAsk: boolean }): string {
  if (input.hasAsk || input.hasOptions === true || input.state.told || input.state.asked || REASON_TOLD_RE.test(input.text) || LIKING_RE.test(input.text) || FACT_ASK_RE.test(input.text)) return "";
  const names = careerNamesIn(input.said);
  if (names.length === 0) return "";
  const l = lng(input.lang);
  const sides = names.length === 1 ? SIDES[names[0]!]?.[l] : undefined;
  if (sides !== undefined) return l === "en" ? `Which part of being a ${names[0]} draws you more: ${sides[0]}, or ${sides[1]}?` : l === "hl" ? `${names[0]} ke kaun se hisse mein aapki ruchi zyada hai: ${sides[0]}, ya ${sides[1]}?` : `${names[0]} के किस हिस्से में आपकी रुचि ज़्यादा है: ${sides[0]}, या ${sides[1]}?`;
  if (names.length >= 2) return l === "en" ? `Which of these draws you more: ${names[0]} or ${names[1]}?` : l === "hl" ? `Inmein se kaun aapko zyada kheenchta hai: ${names[0]} ya ${names[1]}?` : `इनमें से कौन आपको ज़्यादा खींचता है: ${names[0]} या ${names[1]}?`;
  return l === "en" ? ASK_MARK : l === "hl" ? "Aapko ismein kya kheenchta hai?" : "आपको इसमें क्या खींचता है?";
}
/** Marker that no reply carries by chance: the neutral question, so a later turn knows it was asked. */
const ASK_MARK = "What draws you to it?";

const SYNONYMS: Readonly<Record<string, RegExp>> = {
  computers: /comput|cod(?:e|ing)|program|software|app\b|web|site|page|html|script|कंप्यूटर|कोड|प्रोग्राम/iu,
  computer: /comput|cod(?:e|ing)|program|software|app\b|web|site|page|html|script|कंप्यूटर|कोड|प्रोग्राम/iu,
  drawing: /draw|sketch|illustrat|design|art\b|figma|mockup|visual|ड्रॉइं|ड्राइं|स्केच|चित्र|डिज़ाइन|डिजाइन/iu,
};
const mentions = (text: string, word: string): boolean => (SYNONYMS[word] ?? new RegExp(word.replace(/s$/u, "").slice(0, 6), "iu")).test(text);
const TWO_PROJECTS_RE = /\b(?:project|idea)\s*(?:1|2|one|two)\b|\b(?:first|second)\s+(?:small\s+)?(?:project|idea)\b|\btwo\s+(?:separate\s+|small\s+|mini[- ]?)*(?:projects|ideas)\b|\bdual[- ]track\b/iu;

/** The fault of a project reply for two interests the student named: "" when it is ONE project whose sentence holds both. */
export function projectFault(text: string, pair: readonly [string, string]): string {
  const body = text.split(/\n+(?:You can also use|आप PathLynks)/u)[0]!;
  const both = body.split(/(?<=[.!?।])\s+/u).some((sent) => mentions(sent, pair[0]) && mentions(sent, pair[1]));
  if (TWO_PROJECTS_RE.test(body) || !both) {
    return `Give ONE small project that uses both ${pair[0]} and ${pair[1]} together in the same piece of work, with 3 or 4 first steps they can do in a week; never two separate projects.`;
  }
  return "";
}
/** The message itself names both interests, or says both/together after two liked ones. Never for one interest, a resume or "two ideas". */
export function asksCombinedProject(text: string, pair: readonly [string, string]): boolean {
  if (!/(?<![\p{L}\p{M}])(?:projects?|idea|ideas|try)(?![\p{L}\p{M}])|प्रोजेक्ट|आइडिया/iu.test(text) || /\bresume\b|\bcv\b|\btwo\s+(?:project|idea)/iu.test(text)) return false;
  return (mentions(text, pair[0]) && mentions(text, pair[1])) || /(?<![\p{L}\p{M}])(?:both|together|combine|combines|combining|dono|saath|साथ|दोनों)(?![\p{L}\p{M}])/iu.test(text);
}

// ---- 30 Dec (w16 X2): "which careers match me best?" with no assessment finished: lines built in code from the saved details ----
// Decided: code builds the whole list (no model call). The same saved details then give the same names in the same order on every device and every run, the first text comes at once
// (no 8 s wait for a model), and a reason can only be the student's own saved words. A detail the table does not know gives no line; fewer than two lines leave the model path as it was.
interface Direction { readonly re: RegExp; readonly name: Words; readonly work: Words }
const W_ = (re: string): RegExp => new RegExp(re, "iu");
const B_ = String.raw`(?<![\p{L}\p{M}])`, E_ = String.raw`(?![\p{L}\p{M}])`;
const DIRECTIONS: readonly Direction[] = [
  { re: W_(`${B_}(?:drones?|robot\\p{L}*|uav|aeroplanes?|airplanes?|aircraft|arduino)${E_}|ड्रोन|रोबोट`), name: { en: "Drone and robotics engineering", hl: "Drone aur robotics engineering", hi: "ड्रोन और रोबोटिक्स इंजीनियरिंग" },
    work: { en: "This work is about designing, programming and testing machines that move on their own.", hl: "Is kaam mein aisi machines design, program aur test ki jaati hain jo khud chalti hain.", hi: "इस काम में ऐसी मशीनें डिज़ाइन, प्रोग्राम और टेस्ट की जाती हैं जो अपने आप चलती हैं।" } },
  { re: W_(`${B_}(?:cod(?:e|ing|er)|programm\\p{L}*|software|apps?|python|java\\p{L}*|computers?|web\\s*(?:site|dev\\p{L}*)|games?|gaming)${E_}|कोडिंग|कंप्यूटर|कम्प्यूटर|सॉफ्टवेयर|प्रोग्रामिंग`), name: { en: "Software development", hl: "Software development", hi: "सॉफ्टवेयर डेवलपमेंट" },
    work: { en: "This work is about writing programs and apps that solve real problems.", hl: "Is kaam mein aise programs aur apps likhe jaate hain jo asli problems solve karte hain.", hi: "इस काम में ऐसे प्रोग्राम और ऐप लिखे जाते हैं जो असली समस्याएँ हल करते हैं।" } },
  { re: W_(`${B_}(?:space|astronom\\p{L}*|rockets?|isro|physics|stars?)${E_}|अंतरिक्ष|फिजिक्स|भौतिकी`), name: { en: "Space science and aerospace engineering", hl: "Space science aur aerospace engineering", hi: "स्पेस साइंस और एयरोस्पेस इंजीनियरिंग" },
    work: { en: "This work is about studying space and building the machines that fly there.", hl: "Is kaam mein space ko samjha jaata hai aur wahan udne wali machines banayi jaati hain.", hi: "इस काम में अंतरिक्ष को समझा जाता है और वहाँ उड़ने वाली मशीनें बनाई जाती हैं।" } },
  { re: W_(`${B_}(?:maths?|mathematics|numbers?|statistic\\p{L}*|data|puzzles?|logic)${E_}|गणित|डेटा|पहेली`), name: { en: "Data science", hl: "Data science", hi: "डेटा साइंस" },
    work: { en: "This work is about finding patterns in numbers and using them to answer questions.", hl: "Is kaam mein numbers ke patterns dhoondhe jaate hain aur unse sawaalon ke jawab diye jaate hain.", hi: "इस काम में संख्याओं के पैटर्न खोजे जाते हैं और उनसे सवालों के जवाब दिए जाते हैं।" } },
  { re: W_(`${B_}(?:biolog\\p{L}*|medic\\p{L}*|anatomy|chemistry|health\\p{L}*|nurs\\p{L}*)${E_}|बायोलॉजी|केमिस्ट्री|जीव\\p{L}*`), name: { en: "Medicine and life sciences", hl: "Medicine aur life sciences", hi: "मेडिसिन और लाइफ़ साइंसेज़" },
    work: { en: "This work is about understanding the body and living things, and using that to care for people or to do research.", hl: "Is kaam mein sharir aur jeevon ko samjha jaata hai, aur logon ki dekhbhal ya research mein use kiya jaata hai.", hi: "इस काम में शरीर और जीवों को समझा जाता है, और लोगों की देखभाल या रिसर्च में इस्तेमाल किया जाता है।" } },
  { re: W_(`${B_}(?:draw\\p{L}*|sketch\\p{L}*|paint\\p{L}*|art|design\\p{L}*|animat\\p{L}*|graphics?|photograph\\p{L}*)${E_}|ड्रॉइंग|ड्राइंग|आर्ट|डिज़ाइन|डिजाइन`), name: { en: "Design and animation", hl: "Design aur animation", hi: "डिज़ाइन और एनिमेशन" },
    work: { en: "This work is about turning ideas into pictures, products and moving images people enjoy.", hl: "Is kaam mein ideas ko pictures, products aur moving images mein badla jaata hai.", hi: "इस काम में विचारों को तस्वीरों, प्रोडक्ट और चलती छवियों में बदला जाता है।" } },
  { re: W_(`${B_}(?:writ\\p{L}*|stor(?:y|ies)|reading|books?|journalis\\p{L}*|news|blog\\p{L}*|poet\\p{L}*|english)${E_}|लिखना|कहानी|पत्रकार`), name: { en: "Writing and journalism", hl: "Writing aur journalism", hi: "लेखन और पत्रकारिता" },
    work: { en: "This work is about finding facts and stories and telling them clearly to many people.", hl: "Is kaam mein facts aur kahaniyan dhoondh kar bahut logon ko saaf tareeke se batayi jaati hain.", hi: "इस काम में तथ्य और कहानियाँ खोजकर बहुत लोगों को साफ़ तरीके से बताई जाती हैं।" } },
  { re: W_(`${B_}(?:business|entrepreneur\\p{L}*|startups?|selling|sales|accounts?|accounting|financ\\p{L}*|invest\\p{L}*|stocks?|econom\\p{L}*|commerce)${E_}|बिज़नेस|बिजनेस|अकाउंट|फाइनेंस|कॉमर्स`), name: { en: "Business and finance", hl: "Business aur finance", hi: "बिज़नेस और फाइनेंस" },
    work: { en: "This work is about running or advising businesses and handling money with care.", hl: "Is kaam mein business chalaye ya sambhale jaate hain aur paise ko dhyan se handle kiya jaata hai.", hi: "इस काम में बिज़नेस चलाए या सँभाले जाते हैं और पैसे को ध्यान से सँभाला जाता है।" } },
  { re: W_(`${B_}(?:psycholog\\p{L}*|counsel\\p{L}*|teach\\p{L}*|helping\\s+(?:people|others)|social\\s+work\\p{L}*|volunteer\\p{L}*)${E_}|मनोविज्ञान|काउंसलिंग`), name: { en: "Psychology and counselling", hl: "Psychology aur counselling", hi: "मनोविज्ञान और काउंसलिंग" },
    work: { en: "This work is about understanding people and helping them through listening and guidance.", hl: "Is kaam mein logon ko samjha jaata hai aur sunkar aur margdarshan dekar unki madad ki jaati hai.", hi: "इस काम में लोगों को समझा जाता है और सुनकर व मार्गदर्शन देकर उनकी मदद की जाती है।" } },
  { re: W_(`${B_}(?:sports?|cricket|football|badminton|athlet\\p{L}*|fitness|gym|running)${E_}|खेल|क्रिकेट|फुटबॉल`), name: { en: "Sports and fitness", hl: "Sports aur fitness", hi: "खेल और फ़िटनेस" },
    work: { en: "This work is about training, coaching or managing people in sport and fitness.", hl: "Is kaam mein sport aur fitness mein logon ko train, coach ya manage kiya jaata hai.", hi: "इस काम में खेल और फ़िटनेस में लोगों को ट्रेन, कोच या मैनेज किया जाता है।" } },
  { re: W_(`${B_}(?:music|sing\\p{L}*|danc\\p{L}*|theatre|acting|film\\p{L}*|guitar|piano)${E_}|संगीत|गाना|नृत्य|डांस`), name: { en: "Music, film and performing arts", hl: "Music, film aur performing arts", hi: "संगीत, फ़िल्म और परफ़ॉर्मिंग आर्ट्स" },
    work: { en: "This work is about creating and performing music, films or stage shows.", hl: "Is kaam mein music, films ya stage shows banaye aur perform kiye jaate hain.", hi: "इस काम में संगीत, फ़िल्में या स्टेज शो बनाए और पेश किए जाते हैं।" } },
  { re: W_(`${B_}(?:law|debat\\p{L}*|politic\\p{L}*|civil\\s+serv\\p{L}*|upsc|ias)${E_}|कानून|राजनीति`), name: { en: "Law and public service", hl: "Law aur public service", hi: "कानून और जन सेवा" },
    work: { en: "This work is about knowing the rules and using them to protect people and run public services.", hl: "Is kaam mein niyam jaankar unse logon ki suraksha aur sarkari sevaon ka kaam chalaya jaata hai.", hi: "इस काम में नियम जानकर उनसे लोगों की सुरक्षा और सरकारी सेवाओं का काम चलाया जाता है।" } },
  { re: W_(`${B_}(?:cars?|bikes?|engines?|mechanic\\p{L}*|electronics?|circuits?|machines?|engineering|construction)${E_}|इंजीनियरिंग|मैकेनिक`), name: { en: "Mechanical and electronics engineering", hl: "Mechanical aur electronics engineering", hi: "मैकेनिकल और इलेक्ट्रॉनिक्स इंजीनियरिंग" },
    work: { en: "This work is about designing and improving machines, vehicles and electronic devices.", hl: "Is kaam mein machines, vehicles aur electronic devices design aur behtar kiye jaate hain.", hi: "इस काम में मशीनें, वाहन और इलेक्ट्रॉनिक उपकरण डिज़ाइन और बेहतर किए जाते हैं।" } },
  { re: W_(`${B_}(?:environment\\p{L}*|nature|wildlife|animals?|farming|agricultur\\p{L}*|climate)${E_}|पर्यावरण|जानवर|खेती`), name: { en: "Environment and wildlife science", hl: "Environment aur wildlife science", hi: "पर्यावरण और वन्यजीव विज्ञान" },
    work: { en: "This work is about studying nature and finding ways to protect it.", hl: "Is kaam mein prakriti ko samjha jaata hai aur use bachane ke tareeke dhoondhe jaate hain.", hi: "इस काम में प्रकृति को समझा जाता है और उसे बचाने के तरीके खोजे जाते हैं।" } },
  { re: W_(`${B_}(?:cook\\p{L}*|chef|food|baking|hotel\\p{L}*)${E_}|खाना|कुकिंग`), name: { en: "Hospitality and food", hl: "Hospitality aur food", hi: "हॉस्पिटैलिटी और फ़ूड" },
    work: { en: "This work is about food, hotels and looking after guests.", hl: "Is kaam mein khana, hotels aur mehmaanon ki dekhbhal hoti hai.", hi: "इस काम में खाना, होटल और मेहमानों की देखभाल होती है।" } },
];
const REASONS = {
  goal: { en: () => "this is the goal you saved", hl: () => "yeh aapka saved goal hai", hi: () => "यह आपका सेव किया हुआ लक्ष्य है" },
  interest: { en: (v: string) => `you like ${v}`, hl: (v: string) => `aapko ${v} pasand hai`, hi: (v: string) => `आपको ${v} पसंद है` },
  activity: { en: (v: string) => `you take part in ${v}`, hl: (v: string) => `aap ${v} mein hissa lete hain`, hi: (v: string) => `आप ${v} में हिस्सा लेते हैं` },
  subject: { en: (v: string) => `${v} is a subject you named`, hl: (v: string) => `${v} aapka bataya hua subject hai`, hi: (v: string) => `${v} आपका बताया हुआ विषय है` },
  study: { en: (v: string) => `you want to study ${v}`, hl: (v: string) => `aap ${v} padhna chahte hain`, hi: (v: string) => `आप ${v} पढ़ना चाहते हैं` },
  strength: { en: (v: string) => `${v} is a strength you named`, hl: (v: string) => `${v} aapki bataayi hui taakat hai`, hi: (v: string) => `${v} आपकी बताई हुई ताकत है` },
  other: { en: (v: string) => `you told me about ${v}`, hl: (v: string) => `aapne ${v} ke baare mein bataya`, hi: (v: string) => `आपने ${v} के बारे में बताया` },
} as const;
type ReasonKind = Exclude<keyof typeof REASONS, "goal">;
const KIND_ORDER: readonly ReasonKind[] = ["interest", "activity", "subject", "study", "strength", "other"];
// ---- 30 Dec (w16 X2 repair): ONE guard for every code answer of this unit. The code answers only when it is sure; in every doubtful case the old model path answers. ----
const HARD_MOMENT_RE = /(?<![\p{L}\p{M}])(?:scared|afraid|fear\p{L}*|darr\p{L}*|dar\s+lag\p{L}*|give\s+up|giving\s+up|nothing\s+works?|hopeless|worthless|failure|hit\s+me|beat\s+me|beats\s+me|beating\s+me|cry(?:ing)?|cried|rona|ro\s+rah[ai]|panic\p{L}*|depress\p{L}*|anxi\p{L}*|suicid\p{L}*)(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:डर|हार|मारते|मारता|मारती|रोना|रो\s+रह[ाी]|निराश)/iu;
/** A hard moment, stress, a distressed or personal matter (family, health, faith, another person) in the message: no list, no stream guide, no saved-plan line; the model answers. */
export const toldDoubt = (text: string): boolean => { const t = text.normalize("NFKC"); return HARD_MOMENT_RE.test(t) || stressSignal(t) || personalMatter(t) || TALK_OTHER_PERSON_RE.test(t); };
const NEG_RE = /(?<![\p{L}\p{M}])(?:no|not|never|nope|hate[sd]?|hating|dislike[sd]?|bored|boring|weak|poor|bad|worst|nahi|nahin|nhi|nahee|mat|cannot|cant|dont|wont|without|bina|avoid\p{L}*|afraid|scared|useless|difficult|hard|tough|struggl\p{L}*|tired)(?![\p{L}\p{M}])|n['’]t(?![\p{L}\p{M}])|नहीं|नही|नापसंद|(?<![\p{L}\p{M}])मत(?![\p{L}\p{M}])|नफरत|कमज़ोर|कमजोर|बोर|मुश्किल|कठिन/iu;
const TOLD_FILLER_RE = /^\W*(?:idk|i\s+don['’]?t\s+know|don['’]?t\s+know|dont\s+know|not\s+sure|unsure|anything|any|everything|nothing|none|n\/a|na|whatever|something|kuch\s+bhi|pata\s+nahi|पता\s+नहीं|कुछ\s+भी|कुछ\s+नहीं)\W*$/iu;
const MONEY_RE = /(?<![\p{L}\p{M}])(?:money|rich|wealth\p{L}*|salary|salaries|earn\p{L}*|income|lakhs?|crores?|paisa|paise|dollars?|rupees?|fees?|loan|budget|cash|profit)(?![\p{L}\p{M}])|₹|पैसा|पैसे|कमाना|कमाई|अमीर/iu;
const SENSITIVE_VALUE_RE = /(?<![\p{L}\p{M}])(?:mental|health|illness|ill|sick|disease|cancer|disab\p{L}*|therapy|stress\p{L}*|trauma\p{L}*|depress\p{L}*|anxiety|anxious|adhd|autis\p{L}*|diabet\p{L}*|epilep\p{L}*|asthma\p{L}*|pregnan\p{L}*|bima+r\p{L}*|medication|religio\p{L}*|caste|prayer|god|bhagwan|allah|mandir|masjid|mosque|temple|church|gurudwara|puja|namaz|bhakti)(?![\p{L}\p{M}])|बीमार\p{L}*|डिप्रेशन|अवसाद|कैंसर|डायबिटीज|मिर्गी|धर्म|जाति|तनाव|मंदिर|मस्जिद|गुरुद्वार|चर्च|भगवान|अल्लाह|नमाज/iu;
/** An injury, an operation or a hospital stay the student went through ("after my surgery"); an interest in surgery as work is not one. */
const OWN_BODY_RE = /(?<![\p{L}\p{M}])(?:my|after|since|had|having|due\s+to|because\s+of|mer[ie]|meri)\s+(?:an?\s+|the\s+|my\s+|knee\s+|leg\s+|heart\s+|eye\s+)*(?:surger\p{L}*|operation|accident|injur\p{L}*|hospital(?:s|i[sz]\p{L}*)?|fracture\p{L}*)(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:was|were|been|am|stay\p{L}*|admitted|spent|months?|weeks?|days?)\s+(?:(?!work|volunteer|intern|help|train|teach)[\p{L}\p{N}]+\s+){0,3}(?:in|to|at)\s+(?:an?\s+|the\s+)?hospital(?![\p{L}\p{M}])|hospital(?:i[sz]ed|\s+(?:me(?:in)?\s+(?:bharti|admit|tha|thi|raha|rahi)|stay|bed))(?![\p{L}\p{M}])|अस्पताल\s+में\s+(?:भर्ती|एडमिट|था|थी|रहा|रही)|(?<![\p{L}\p{M}])(?:surgery|operation|accident|injury|fracture|chot)\s+(?:ke\s+baad|ki\s+wajah|hui|hua|lagi)|एक्सीडेंट|चोट|(?:मेर[ीाे]|अपन[ीाे])\s+(?:[\p{L}\p{M}]+\s+){0,2}(?:ऑपरेशन|सर्जरी|दुर्घटना)|(?:ऑपरेशन|सर्जरी|दुर्घटना)\s+(?:के\s+बाद|की\s+वजह|हुआ|हुई|हो\s+ग)/iu;
/** A saved value on health, faith or an own injury: never said back. */
export const privateValue = (value: string): boolean => { const v = value.normalize("NFKC"); return SENSITIVE_VALUE_RE.test(v) || OWN_BODY_RE.test(v); };
/** 31 Dec (w22 review): told words that may be quoted back to the student: nothing private, no hard moment, nothing about another person's trouble. */
export const mayQuoteBack = (text: string): boolean => !(privateValue(text) || toldDoubt(text) || personalMatter(text) || TALK_OTHER_PERSON_RE.test(text));
const PLACE_VALUE_RE = /(?:^|\s)(?:in|at|near|from|to)\s+[A-Z][a-z]+/u;
const BAD_KEY_RE = /(?<![\p{L}])(?:dislike\p{L}*|weak\p{L}*|difficult\p{L}*|hard|struggl\p{L}*|fear\p{L}*|worr\p{L}*|avoid\p{L}*|hate\p{L}*|father|mother|parents?|brother|sister|friend|family|sibling|relative|dad|mom|uncle|aunt|teacher|wish|concern\p{L}*|problem\p{L}*|negative|not|no|worst)(?![\p{L}])/iu;
/** A saved detail (key and value) may be said back only when it is a plain positive liking or career name: not negated, not about another person, health, faith, money, a country or a place, and no filler. */
export function plainSaved(key: string, value: string): boolean {
  const v = value.normalize("NFKC").trim();
  if (v === "" || BAD_KEY_RE.test(key)) return false;
  return !(NEG_RE.test(v) || TOLD_FILLER_RE.test(v) || MONEY_RE.test(v) || privateValue(v) || HARD_MOMENT_RE.test(v) || personalMatter(v) || TALK_OTHER_PERSON_RE.test(v) || countriesInLocalized(value).length > 0 || PLACE_VALUE_RE.test(value));
}
const GOAL_VERB_RE = /(?<![\p{L}\p{M}])(?:earn|settle|become|becoming|want|wants|wanna|get|make|be|work|study|go|going|join|do|doing|cure|help|live|rich|famous|my|our|i|me|banna|banu|kamana)(?![\p{L}\p{M}])/iu;
const CAREER_SUFFIX_RE = /(?:er|or|ist|ian|ant|eer|ect|ogist|ician|nurse|chef|pilot|lawyer|officer|banker|doctor|engineer|developer|designer|artist)$/iu;
/** The saved goal only when it is a career the table knows, a direction, or a short career-like name (1 to 4 words, letters only, no verb); else undefined. */
const goalName = (goal: string | undefined): string | undefined => {
  if (goal === undefined) return undefined;
  const g = goal.trim().replace(/\s+/gu, " ");
  if (g === "" || !plainSaved("career_goal", g)) return undefined;
  if (careerOf(g) !== undefined) return g;
  if (!/^[\p{L}\p{M}]+(?:\s[\p{L}\p{M}]+){0,3}$/u.test(g) || GOAL_VERB_RE.test(g)) return undefined;
  return directionOf(g) !== undefined || CAREER_SUFFIX_RE.test(g) ? g : undefined;
};
const EXCL_BEFORE_RE = /(?<![\p{L}\p{M}])(?:not|no|other\s+than|besides|except|excluding|apart\s+from|without|bored\s+of|tired\s+of|sick\s+of|hate|dislike|don['’]?t\s+(?:like|want)|do\s+not\s+(?:like|want)|nahi\s+chahiye|no\s+more)\s+(?:the\s+|any\s+|about\s+|a\s+|an\s+)*([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+){0,2})/giu;
const EXCL_AFTER_RE = /([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)\s+(?:ke\s+alawa|ke\s+siwa|ke\s+siva|ko\s+chhod\s*(?:kar|ke)?|nahi\s+chahiye|nahin\s+chahiye|नहीं\s+चाहिए|के\s+अलावा|को\s+छोड़कर|के\s+सिवा)/giu;
const EXCL_STOP = new Set(["please", "about", "careers", "career", "which", "what", "that", "this", "them", "from", "with", "need", "want", "like", "tell", "show", "give", "best", "match", "again", "batao", "bataiye", "karo"]);
const stemsOf = (t: string): string[] => t.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter((w) => w.length >= 4 && !EXCL_STOP.has(w)).map((w) => w.slice(0, 4));
/** What the student rules out in THIS message ("not drones", "other than pilot", "pilot ke alawa"): the fragments after or before the cue. */
const ruledOut = (said: string | undefined): string[] => said === undefined ? [] : [...said.normalize("NFC").matchAll(EXCL_BEFORE_RE), ...said.normalize("NFC").matchAll(EXCL_AFTER_RE)].map((m) => m[1]!.trim());
/** The fragment names the detail itself: the same career, or a shared word. */
const namesIt = (frag: string, part: string): boolean => {
  const c = careerOf(frag), mine = new Set(stemsOf(part));
  return (c !== undefined && careerOf(part)?.name === c.name) || stemsOf(frag).some((w) => mine.has(w));
};
const fragHits = (frags: readonly string[], parts: readonly string[]): boolean => frags.some((frag) => {
  const d = directionOf(frag);
  return parts.some((p) => namesIt(frag, p) || (d !== undefined && directionOf(p) === d));
});
const isRuledOut = (said: string | undefined, parts: readonly string[]): boolean => fragHits(ruledOut(said), parts);
/**
 * 31 Dec (w30 review): what the student took back EARLIER in this chat ("actually I don't like drones anymore", "mujhe pilot nahi banna"): a saved detail or goal that names it is not said back or built on.
 * Only words of dislike or "no longer" count; "careers other than pilot" asked for others and took nothing back. The LAST word on a thing counts, so "I love drones again" brings it back.
 * A dislike of a teacher, a class time or a competition takes back nothing, and a dislike of a neighbour ("not drones") hides a detail of the same direction only when the student said nothing about that detail itself.
 */
const TAKEN_BACK_RE = /(?<![\p{L}\p{M}])(?:bored\s+(?:of|with|by)|tired\s+of|sick\s+of|hate|dislike|stopped\s+liking|no\s+longer\s+(?:like|enjoy|want|into|interested\s+in)|not\s+(?:interested\s+in|into)|never\s+(?:really\s+)?liked|used\s+to\s+(?:like|love|enjoy)|(?:do\s+not|don['’]?t)\s+(?:really\s+|even\s+)?(?:like|love|enjoy|want))\s+(?:to\s+(?:be(?:come)?|do|study)\s+)?(?:the\s+|any\s+|about\s+|my\s+|a\s+|an\s+)*([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+){0,2})/giu;
const TAKEN_BACK_AFTER_RE = /([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)\s+(?:(?:ab|अब)\s+)?(?:pasand\s+nahin?|nahin?\s+(?:pasand|chahiye|banna|karna)|se\s+(?:ab\s+)?bore|(?:is|are)\s+(?:(?:so|now|too|really|just|very)\s+)*boring|पसंद\s+नहीं|नहीं\s+(?:पसंद|चाहिए|बनना|करना)|से\s+(?:अब\s+)?बोर)(?![\p{L}\p{M}])/giu;
const LIKED_RE = /(?<![\p{L}\p{M}])(?:love|like|enjoy|interested\s+in|fond\s+of)\s+(?:the\s+|my\s+|a\s+|an\s+)*([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+){0,2})/giu;
const LIKED_AFTER_RE = /([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)\s+(?:(?:ab|phir\s+se|bahut|अब|फिर\s+से|बहुत)\s+)*(?:pasand\s+hain?|पसंद\s+हैं?)(?![\p{L}\p{M}])/giu;
/** "not", "never" or "used to" right before a liking word. */
const NEGATED_BEFORE_RE = /(?:n['’]?t|(?<![\p{L}\p{M}])(?:not|never|no\s+longer|used\s+to|nahin?|नहीं))\s+(?:[\p{L}\p{M}]+\s+)?$/iu;
const CLAUSE_END_RE = /\s+(?:but|because|since|though|par|lekin|magar|लेकिन|पर|and\s+(?:i|love|like|enjoy|want))(?![\p{L}\p{M}]).*$/iu;
const ABOUT_ANOTHER_RE = /(?<![\p{L}\p{M}])(?:teachers?|sir|madam|class(?:es)?|timings?|competitions?|exams?|tests?|homework|tuitions?|coaching|periods?|marks|fees?|books?|syllabus|school|college)(?![\p{L}\p{M}])/iu;
const isTakenBack = (earlier: readonly string[], parts: readonly string[]): boolean => {
  let last: "no" | "yes" | undefined, near = false;
  for (const t of earlier) {
    const s = t.normalize("NFC").slice(0, 600), says: { at: number; end: number; frag: string; yes: boolean }[] = [];
    for (const m of s.matchAll(TAKEN_BACK_RE)) { const frag = m[1]!.replace(CLAUSE_END_RE, ""); says.push({ at: m.index, end: m.index + m[0].length - m[1]!.length + frag.length, frag, yes: false }); }
    for (const m of s.matchAll(TAKEN_BACK_AFTER_RE)) says.push({ at: m.index, end: m.index + m[0].length, frag: m[1]!, yes: false });
    const no = [...says];
    for (const m of [...s.matchAll(LIKED_RE), ...s.matchAll(LIKED_AFTER_RE)]) if (!no.some((n) => m.index >= n.at && m.index < n.end) && !NEGATED_BEFORE_RE.test(s.slice(Math.max(0, m.index - 40), m.index))) says.push({ at: m.index, end: 0, frag: m[1]!.replace(CLAUSE_END_RE, ""), yes: true });
    for (const x of says.sort((a, b) => a.at - b.at)) {
      if (!x.yes && ABOUT_ANOTHER_RE.test(x.frag)) continue;
      if (parts[0] !== undefined && namesIt(x.frag, parts[0])) last = x.yes ? "yes" : "no";
      else if (!x.yes && fragHits([x.frag], parts)) near = true;
    }
  }
  return last === "no" || (last === undefined && near);
};
/** The saved detail keys that may lead to a direction: never a budget, country, health, family, money or name detail (CAREER_DETAIL_KEY), and not a level, an intake, a class or a test. */
const TOLD_KEY_RE = /^(?!.*(?:budget|countr|health|medical|name|income|fee|famil|loan|(?:^|_)rate|level|intake|destination|city|school|class|grade|board|exam|test)).*(?:interest|hobb|passion|activit|curricular|club|skill|strength|subject|major|career|goal|course|study|programme|program|field|stream|degree)/iu;
const kindOfKey = (key: string): ReasonKind => /interest|hobb|passion/iu.test(key) ? "interest" : /activit|curricular|club/iu.test(key) ? "activity" : /subject/iu.test(key) ? "subject" : /course|study|programme|program|major|field|stream|degree/iu.test(key) ? "study" : /skill|strength/iu.test(key) ? "strength" : "other";
// ---- 30 Dec (w20 told): the saved details said back as one sentence; Hindi shows the student's own common words in Devanagari ----
/** A small closed map of common interest and subject words, for Hindi texts only; a word outside it stays as typed. */
const HI_WORDS: Readonly<Record<string, string>> = {
  computers: "कंप्यूटर", computer: "कंप्यूटर", "computer science": "कंप्यूटर साइंस", coding: "कोडिंग", programming: "प्रोग्रामिंग", maths: "गणित", math: "गणित", mathematics: "गणित",
  science: "विज्ञान", physics: "भौतिकी", chemistry: "रसायन विज्ञान", biology: "जीव विज्ञान", commerce: "कॉमर्स", economics: "अर्थशास्त्र", business: "बिज़नेस", drawing: "ड्रॉइंग",
  design: "डिज़ाइन", music: "संगीत", dance: "नृत्य", sports: "खेल", cricket: "क्रिकेट", reading: "पढ़ना", writing: "लिखना", robotics: "रोबोटिक्स", drones: "ड्रोन",
  medicine: "मेडिकल", medical: "मेडिकल", "building drones": "ड्रोन बनाना", gaming: "गेमिंग", photography: "फ़ोटोग्राफ़ी", "coding club": "कोडिंग क्लब", "robotics club": "रोबोटिक्स क्लब",
};
/** A Hindi word that is a verb noun ("reading") reads oddly in "you take part in ..." or "... is a subject you named"; a few nouns (sports) read oddly as a subject. These keep the "Label: value" form. */
const HI_VERBISH: ReadonlySet<string> = new Set(["reading", "writing", "building drones"]);
const HI_ODD_SUBJECT: ReadonlySet<string> = new Set(["sports", "cricket", "drones", "gaming", "coding club", "robotics club"]);
const AND_SPLIT = /\s+(?:and|aur|और)\s+/iu;
const hiWord = (v: string): string => v.trim().replace(/\s+/gu, " ").split(AND_SPLIT).map((w) => HI_WORDS[w.toLowerCase()] ?? w).join(" और ");
const inLang = (v: string, l: "en" | "hl" | "hi"): string => l === "hi" ? hiWord(v) : v.split(AND_SPLIT).join(l === "hl" ? " aur " : " and ");
/** In the "Label: value" end a Hindi text swaps a value only when the map knows every part of it; free text stays exactly as the student typed it. */
const inLangFree = (v: string, l: "en" | "hl" | "hi"): string => l === "hi" && v.split(AND_SPLIT).every((w) => HI_WORDS[w.trim().toLowerCase()] !== undefined) ? hiWord(v) : v;
const hiOdd = (kind: ReasonKind, v: string): boolean => {
  const w = v.trim().replace(/\s+/gu, " ").toLowerCase();
  return kind === "interest" || kind === "other" ? false : kind === "activity" ? HI_VERBISH.has(w) : HI_VERBISH.has(w) || HI_ODD_SUBJECT.has(w);
};
/** The phrase of a detail for a reply, or the plain "other" phrase when the Hindi word would read oddly in this kind of phrase. */
const reasonOf = (kind: ReasonKind, l: "en" | "hl" | "hi", v: string): string => REASONS[l === "hi" && hiOdd(kind, v) ? "other" : kind][l](inLang(v, l));
const GOAL_IS = { en: (v: string) => `your goal is ${v}`, hl: (v: string) => `aapka goal ${v} hai`, hi: (v: string) => `आपका लक्ष्य ${v} है` } as const;
const JOIN_AND = { en: "and", hl: "aur", hi: "और" } as const;
const FIRST_PERSON_RE = /(?<![\p{L}\p{M}])(?:i|i'm|im|my|me|we|our|us|main|mai|mujhe|mujhko|mera|meri|mere|hum|humein)(?![\p{L}\p{M}])|मैं|मुझे|मुझको|मेरा|मेरी|मेरे|हम/iu;
const GOAL_VERB_START_RE = /^(?:become|becoming|be|want|wants|wanna|to|banna|banana|banu|banunga|banungi)(?![\p{L}\p{M}])|^(?:बनना|बनाना|बनूँगा|बनूंगा|बनूँगी|बनूंगी|चाहता|चाहती)/iu;
/** A bare web address ("evil.com"), not a degree ("B.Com", "B.Tech") or a tool name ("node.js"). */
const BARE_SITE_RE = /(?<![\p{L}\d])[\p{L}\d-]{2,}(?:\.[\p{L}\d-]+)*\.(?:com|net|org|in|io|co|me|info|biz|xyz|online|site|app|dev|link|ly|gg|tk|ru|cn|shop|top)(?![\p{L}\d])(?:\/\S*)?/giu;
/** A saved value enters a natural sentence only as a short plain phrase: 2 to 40 characters of letters, digits, spaces and & - ' . ; at most five words, one optional "and"; no first-person or sentence word, no "or", no unsure word. */
export function plainPhrase(value: string): boolean {
  if (/[\r\n\t]/u.test(value.trim()) || value.normalize("NFKC").search(BARE_SITE_RE) >= 0) return false;
  const v = value.normalize("NFKC").replace(/\s+/gu, " ").trim();
  if (/^(?:love|loves|loving|like|likes|liking|enjoy|enjoys|prefer|prefers|interested|into|ignore|say|tell)(?![\p{L}\p{M}])/iu.test(v)) return false;
  if (v.length < 2 || v.length > 40 || !/^[\p{L}\p{M}\d&'. -]+$/u.test(v) || v.split(" ").length > 5) return false;
  if (FIRST_PERSON_RE.test(v) || TOLD_FILLER_RE.test(v) || /(?<![\p{L}\p{M}])(?:or|ya|या)(?![\p{L}\p{M}])/iu.test(v) || (v.split(AND_SPLIT).length > 2)) return false;
  return !/(?<![\p{L}\p{M}])(?:not|no|sure|unsure|know|nahi|nahin|पता|नहीं)(?![\p{L}\p{M}])/iu.test(v);
}
/** A free-text value for the "Label: value" end: no link, no markdown, one line, no semicolon, at most 80 characters; "" when nothing is left. */
const cleanFree = (v: string): string => v.normalize("NFKC").replace(/\[([^\]]*)\]\([^)]*\)/gu, "$1").replace(/(?:https?:\/\/|www\.)\S+/giu, " ").replace(BARE_SITE_RE, " ").replace(/[\[\]()<>*_`#|~\\]/gu, " ").replace(/;/gu, ",").replace(/\s+/gu, " ").trim().slice(0, 80).trim();
/** The one goal said as "your goal is ...": the key `career_goal` first, then the first other goal-like key; the rest go to the "Label: value" end. */
const isGoalKey = (key: string): boolean => /goal|career/iu.test(key) && kindOfKey(key) === "other";
/**
 * The saved details (already limited by the caller to the ones that may be shown) as one sentence, without its full stop: "your goal is pilot, you like building drones, and ...".
 * A value enters it only when `plainPhrase` says so; every other value, and a detail with no phrase, keeps "label: value" at the end (cleaned: no link, no markdown, one line). An empty value is left out.
 */
const TOLD_SAID_MAX = 8;
export function toldFactsSentence(facts: readonly { key: string; value: string; label: string }[], lang: ReplyLang): string {
  const l = lng(lang), phrases: string[] = [], plain: string[] = [];
  const all = facts.filter((f) => cleanFree(f.value) !== "").map((f) => ({ ...f, kind: kindOfKey(f.key), goal: isGoalKey(f.key), ok: plainPhrase(f.value) && plainSaved(f.key, f.value) }))
    // the same detail saved twice is said once
    .filter((f, i, all) => all.findIndex((x) => x.kind === f.kind && x.goal === f.goal && cleanFree(x.value).toLowerCase() === cleanFree(f.value).toLowerCase()) === i);
  const mine = all.slice(0, TOLD_SAID_MAX), more = all.length - mine.length;
  const goalFacts = mine.filter((x) => x.goal && x.ok && !GOAL_VERB_START_RE.test(x.value.trim()));
  const goalOne = goalFacts.find((x) => /^career_goal$/iu.test(x.key)) ?? goalFacts[0];
  if (goalOne !== undefined) phrases.push(GOAL_IS[l](l === "hi" ? PATH_HI[careerOf(goalOne.value)?.name ?? ""] ?? hiWord(goalOne.value) : goalOne.value.trim().replace(/\s+/gu, " ")));
  for (const k of KIND_ORDER.filter((x) => x !== "other")) for (const f of mine.filter((x) => !x.goal && x.kind === k)) {
    if (f.ok && !(l === "hi" && hiOdd(k, f.value))) phrases.push(reasonOf(k, l, f.value.trim().replace(/\s+/gu, " "))); else plain.push(`${f.label}: ${inLangFree(cleanFree(f.value), l)}`);
  }
  for (const f of mine) if (f !== goalOne && (f.goal || f.kind === "other")) plain.push(`${f.label}: ${inLangFree(cleanFree(f.value), l)}`);
  const head = phrases.length < 3 ? phrases.join(` ${JOIN_AND[l]} `) : `${phrases.slice(0, -1).join(", ")}, ${JOIN_AND[l]} ${phrases.at(-1)}`;
  // never a silent cut: what is not said here is counted, with the place where it can be read
  const rest = more === 0 ? "" : l === "en" ? `${more} more under "What I remember"` : l === "hl" ? `${more} aur baatein "What I remember" mein hain` : `${more} और बातें "What I remember" में हैं`;
  return [head, ...plain, rest].filter((x) => x !== "").join("; ");
}
const sentenceCase = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const directionOf = (value: string): Direction | undefined => DIRECTIONS.find((d) => d.re.test(value));
const nameIn = (d: Direction | undefined, l: "en" | "hl" | "hi"): string | undefined => d?.name[l];
export interface ToldItem { readonly name: string; readonly reason: string }
/** The same line in every language: one id for a direction name or a career name, whatever the language of the reply that showed it. */
export const toldCanon = (name: string): string => {
  const d = DIRECTIONS.find((x) => x.name.en === name || x.name.hl === name || x.name.hi === name);
  if (d !== undefined) return `d:${d.name.en}`;
  const en = Object.entries(PATH_HI).find(([, hi]) => hi === name)?.[0];
  return `c:${(en ?? careerOf(name)?.name ?? name).toLowerCase()}`;
};
/**
 * The two or three lines of the careers list, from the saved goal (line 1, always the student's own) and the saved details the student told (student-confirmed, the closed key list above,
 * no digit, no country), by direction. Two details that lead to the same direction share a line. `undefined` when fewer than two lines come out.
 */
export function toldCareerItems(facts: readonly { key: string; value: string; source?: string }[], goal0: string | undefined, lang: ReplyLang, said?: string, earlier: readonly string[] = []): ToldItem[] | undefined {
  const l = lng(lang);
  if (said !== undefined && (toldDoubt(said) || MONEY_RE.test(said) || ruledOut(said).some((frag) => ORDINAL_POSITIONS.some(([re]) => frag.toLowerCase().split(/[^\p{L}\p{M}]+/u).some((w) => re.test(w)))))) return undefined;
  const goal = goalName(goal0) !== undefined && !isRuledOut(said, [goal0!, ...(careerOf(goal0!) ? [careerOf(goal0!)!.name] : [])]) && !isTakenBack(earlier, [goal0!]) ? goal0 : undefined;
  const details = facts.filter((f) => f.source === "student-confirmed" && TOLD_KEY_RE.test(f.key) && !/goal/iu.test(f.key) && f.value.trim() !== "" && f.value.trim().length <= 50 && !/\d/u.test(f.value) && countriesInLocalized(f.value).length === 0
    && plainSaved(f.key, f.value) && plainPhrase(f.value) && !isRuledOut(said, [f.value, directionOf(f.value)?.name.en ?? ""]) && !isTakenBack(earlier, [f.value, directionOf(f.value)?.name.en ?? ""]))
    .map((f) => ({ kind: kindOfKey(f.key), value: f.value.trim().replace(/\s+/gu, " ") }))
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  const lines: { key: string; name: string; reasons: string[] }[] = [];
  const goalDirection = goal === undefined ? undefined : directionOf(goal);
  if (goal !== undefined) {
    const row = careerOf(goal);
    const name = row !== undefined ? (l === "hi" ? PATH_HI[row.name] ?? sentenceCase(row.name) : sentenceCase(row.name)) : sentenceCase(goal);
    lines.push({ key: "goal", name, reasons: [REASONS.goal[l]()] });
  }
  for (const f of details) {
    const d = directionOf(f.value);
    if (d === undefined) continue;
    const target = d === goalDirection ? lines.find((x) => x.key === "goal") : lines.find((x) => x.key === d.name.en) ?? (lines.length < 3 ? (lines.push({ key: d.name.en, name: d.name[l], reasons: [] }), lines.at(-1)) : undefined);
    if (target !== undefined && target.reasons.length < 3 && !target.reasons.includes(reasonOf(f.kind, l, f.value))) target.reasons.push(reasonOf(f.kind, l, f.value));
  }
  const items = lines.filter((x) => x.reasons.length > 0).slice(0, 3).map((x) => ({ name: x.name, reason: x.reasons.slice(0, 2).join(l === "en" ? ", and " : l === "hl" ? ", aur " : ", और ") }));
  return items.length >= 2 ? items : undefined;
}
// ---- 31 Dec (w30 subject): the Subject Selection reply says, from what the student TOLD, which subjects to look at first ----
type SubjectId = "physics" | "chemistry" | "maths" | "cs" | "biology" | "accountancy" | "business" | "economics";
const SUBJECT_NAME: Readonly<Record<SubjectId, Words>> = {
  physics: { en: "Physics", hl: "Physics", hi: "फिजिक्स" }, chemistry: { en: "Chemistry", hl: "Chemistry", hi: "केमिस्ट्री" }, maths: { en: "Maths", hl: "Maths", hi: "गणित" },
  cs: { en: "Computer Science", hl: "Computer Science", hi: "कंप्यूटर साइंस" }, biology: { en: "Biology", hl: "Biology", hi: "बायोलॉजी" },
  accountancy: { en: "Accountancy", hl: "Accountancy", hi: "अकाउंटेंसी" }, business: { en: "Business Studies", hl: "Business Studies", hi: "बिज़नेस स्टडीज़" }, economics: { en: "Economics", hl: "Economics", hi: "इकोनॉमिक्स" },
};
/** The closed map: direction (English name) to the class 11-12 subjects the code already names for it (PCM + Computer Science for technology, PCB for medicine, commerce subjects for business). A direction not here gives no line. */
const DIRECTION_SUBJECTS: Readonly<Record<string, readonly SubjectId[]>> = {
  "Drone and robotics engineering": ["physics", "maths", "cs"], "Software development": ["maths", "cs"], "Space science and aerospace engineering": ["physics", "maths"], "Data science": ["maths", "cs"],
  "Medicine and life sciences": ["biology", "chemistry", "physics"], "Business and finance": ["accountancy", "business", "economics"], "Mechanical and electronics engineering": ["physics", "maths"],
};
const CAREER_SUBJECTS: Readonly<Record<string, readonly SubjectId[]>> = {
  engineer: ["physics", "maths", "cs"], "software developer": ["maths", "cs"], cryptographer: ["maths", "cs"], doctor: ["biology", "chemistry", "physics"], nurse: ["biology", "chemistry"], pharmacist: ["biology", "chemistry"],
  "chartered accountant": ["accountancy", "business", "economics"], actuary: ["maths"],
};
/**
 * The sentence of the Subject Selection reply that comes from what the student told: "You told me you like building drones and want computer science. For those, look at Physics, Maths and Computer Science first."
 * Only the saved goal and the student-confirmed details of the closed key list, each with a mapped direction or career; a suggestion, never "required". undefined when nothing mapped is told (the general reply stands).
 */
export function subjectChoiceNote(facts: readonly { key: string; value: string; source?: string }[], goal0: string | undefined, lang: ReplyLang, said?: string, earlier: readonly string[] = []): string | undefined {
  if (said !== undefined && (toldDoubt(said) || MONEY_RE.test(said))) return undefined;
  const l = lng(lang);
  const picks: { reason: string; subjects: readonly SubjectId[] }[] = [];
  const goal = goalName(goal0) !== undefined && !isRuledOut(said, [goal0!, ...(careerOf(goal0!) ? [careerOf(goal0!)!.name] : [])]) && !isTakenBack(earlier, [goal0!]) ? goal0!.trim().replace(/\s+/gu, " ") : undefined;
  if (goal !== undefined) {
    const row = careerOf(goal), subjects = (row !== undefined ? CAREER_SUBJECTS[row.name] : undefined) ?? DIRECTION_SUBJECTS[directionOf(goal)?.name.en ?? ""];
    if (subjects !== undefined) picks.push({ reason: GOAL_IS[l](l === "hi" ? PATH_HI[row?.name ?? ""] ?? hiWord(goal) : goal), subjects });
  }
  const details = facts.filter((f) => f.source === "student-confirmed" && TOLD_KEY_RE.test(f.key) && !/goal/iu.test(f.key) && f.value.trim() !== "" && f.value.trim().length <= 50 && !/\d/u.test(f.value) && countriesInLocalized(f.value).length === 0
    && plainSaved(f.key, f.value) && plainPhrase(f.value) && !isRuledOut(said, [f.value, directionOf(f.value)?.name.en ?? ""]) && !isTakenBack(earlier, [f.value, directionOf(f.value)?.name.en ?? ""]))
    .map((f) => ({ kind: kindOfKey(f.key), value: f.value.trim().replace(/\s+/gu, " ") })).filter((f) => f.kind !== "other")
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  for (const f of details) {
    const subjects = DIRECTION_SUBJECTS[directionOf(f.value)?.name.en ?? ""];
    if (subjects !== undefined && picks.length < 2 && !(l === "hi" && hiOdd(f.kind, f.value))) picks.push({ reason: reasonOf(f.kind, l, f.value), subjects });
  }
  if (picks.length === 0) return undefined;
  const ids = [...new Set(picks.flatMap((p) => p.subjects))].slice(0, 4).map((s) => SUBJECT_NAME[s][l]);
  const list = (xs: readonly string[]): string => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${JOIN_AND[l]} ${xs.at(-1)}`;
  const reasons = picks.map((p) => p.reason).join(` ${JOIN_AND[l]} `);
  return l === "en" ? `You told me ${reasons}. For those, look at ${list(ids)} first.`
    : l === "hl" ? `Aapne bataya ki ${reasons}. Inke liye pehle ${list(ids)} dekhiye.` : `आपने बताया कि ${reasons}। इनके लिए पहले ${list(ids)} देखिए।`;
}
/** The chips of the list: the names in the order of the lines; tapping one asks why it fits. */
export const toldChips = (items: readonly { name: string }[], lang: ReplyLang): { label: string; ask: string }[] => {
  const l = lng(lang);
  return items.map((i) => ({ label: i.name, ask: l === "en" ? `Why does ${i.name} fit me?` : l === "hl" ? `${i.name} mere liye kyun sahi hai?` : `${i.name} मेरे लिए क्यों सही है?` }));
};
/** The lines of an earlier reply of this list ("- Name: reason"), or [] when it holds fewer than two. */
export function toldLinesOf(reply: string): ToldItem[] {
  const lines = [...reply.matchAll(/^- ([^:\n]{2,60}): ([^\n]{3,300})$/gmu)].map((m) => ({ name: m[1]!.trim(), reason: m[2]!.trim() }));
  return lines.length >= 2 ? lines : [];
}
const WHY_RE = /(?<![\p{L}\p{M}])(?:why|kyu|kyun|kyon|kyo|reason|explain|tell\s+me\s+more|more\s+about|samjha\p{L}*)(?![\p{L}\p{M}])|क्यों|क्यूँ|क्यूं|कारण|समझा\p{L}*|और\s+बताइए/iu;
const NOT_RE = /(?<![\p{L}\p{M}])(?:not|no|never|other\s+than|besides|except|excluding|apart|without|nahi|nahin|nhi|mat|alawa|siwa|siva|chhod\p{L}*)(?![\p{L}\p{M}])|n['’]t(?![\p{L}\p{M}])|नहीं|नही|(?<![\p{L}\p{M}])मत(?![\p{L}\p{M}])|अलावा|सिवा|छोड़\p{L}*/iu;
const LINE_NOUN_RE = /^(?:one|ones|career|option|line|item|wala|wali|wale|vala|vali|vale|number|idea|direction|suggestion|choice|करियर|विकल्प|वाला|वाली|वाले)$/iu;
/** True when the message asks why / for more about something: used to keep an unclear "why" about the list on the model path. */
export const toldAsksWhy = (text: string): boolean => WHY_RE.test(text);
/**
 * Which line of the last list the student means: only when the message asks why (or for more) about that line, the line is named or an ordinal stands next to "one / career / option / wala",
 * and nothing makes it doubtful (a negation, another person, a country). A number past the end of the list gives "beyond". undefined for anything else, so the model answers.
 */
export function toldLinePicked(text: string, lines: readonly ToldItem[]): number | "beyond" | undefined {
  const low = text.normalize("NFC").toLowerCase();
  if (!WHY_RE.test(low) || NOT_RE.test(low) || toldDoubt(text) || countriesInLocalized(text).length > 0) return undefined;
  const named = lines.findIndex((x) => low.includes(x.name.toLowerCase()));
  if (named >= 0) return named;
  const words = low.split(/[^\p{L}\p{M}]+/u).filter((w) => w !== "");
  for (let i = 0; i < words.length; i++) {
    const hit = ORDINAL_POSITIONS.find(([re]) => re.test(words[i]!));
    // 30 Dec (w21 review): "ye pehla mujhe kyun suit karta hai" / "पहला मुझे क्यों ..." points at the line too; "pehle mujhe samjhao" (first explain to me) does not.
    if (hit === undefined || !(LINE_NOUN_RE.test(words[i + 1] ?? "") || (/^(?:pehla|pahla|dusra|doosra|teesra|tisra|पहला|दूसरा|तीसरा)$/iu.test(words[i]!) && /^(?:mujhe|mujhko|mere|मुझे|मेरे)$/iu.test(words[i + 1] ?? "")))) continue;
    const at = hit[1] === -1 ? lines.length : hit[1];
    if (at >= 1 && at <= lines.length) return at - 1;
    if (at > lines.length) return "beyond";
  }
  return undefined;
}
/** What the work of a listed direction is, in one sentence (from the closed table, never the model); undefined for the student's own goal. */
export function toldWorkOf(name: string, lang: ReplyLang): string | undefined {
  const l = lng(lang);
  return DIRECTIONS.find((d) => d.name.en === name || d.name.hl === name || d.name.hi === name)?.work[l];
}
/** The way-in line for the saved goal: said only for a career the table has the way in for. */
export const toldGoalMore = (name: string, lang: ReplyLang): string => {
  const l = lng(lang);
  return careerOf(name) === undefined && !Object.values(PATH_HI).includes(name) ? "" : l === "en" ? "Ask me how to get there and I will show the usual way in." : l === "hl" ? "Mujhse poochiye wahan kaise pahunchein, main aam raasta dikha dunga." : "मुझसे पूछिए वहाँ कैसे पहुँचें, मैं आम रास्ता दिखा दूँगा।";
};
const CHECKED_SOURCE: Readonly<Record<string, string>> = { doctor: "NMC", "chartered accountant": "ICAI", actuary: "IAI", pilot: "IGRUA" };
const nb = (words: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})(?![\\p{L}\\p{M}])`, "iu");
/** For each checked goal, the small closed list of details that may stand beside its way-in fact (en, Hinglish and Hindi forms). */
const FITS_GOAL: Readonly<Record<string, RegExp>> = {
  pilot: nb("drones?|aeroplanes?|airplanes?|planes?|flying|fly|aviation|physics|maths?|mathematics|udna|jahaaz|jahaz|ड्रोन|हवाई\\s+जहाज़?|विमान|उड़ान|उड़ना|एविएशन|भौतिकी|फिजिक्स|गणित|मैथ्स"),
  doctor: nb("biology|science|helping\\s+people|chemistry|logon\\s+ki\\s+madad|जीव\\s+विज्ञान|बायोलॉजी|विज्ञान|साइंस|लोगों\\s+की\\s+मदद|रसायन\\s+विज्ञान|केमिस्ट्री"),
  "chartered accountant": nb("accounts?|accounting|commerce|maths?|mathematics|economics|अकाउंट\\p{L}*|कॉमर्स|गणित|मैथ्स|अर्थशास्त्र|इकोनॉमिक्स"),
  actuary: nb("maths?|mathematics|statistics|economics|गणित|मैथ्स|सांख्यिकी|स्टैटिस्टिक्स|अर्थशास्त्र|इकोनॉमिक्स"),
};
/** 31 Dec: the told details (and the signed subject lines) that stand beside a checked goal; one place for the why-answer and the straight why-answer. */
const goalBesides = (fits: RegExp, l: "en" | "hl" | "hi", facts: readonly { key: string; value: string; source?: string }[]) => {
  const own = facts.filter((f) => (f.source === undefined || f.source === "student-confirmed") && !isGoalKey(f.key) && kindOfKey(f.key) !== "other" && TOLD_KEY_RE.test(f.key) && plainPhrase(f.value) && plainSaved(f.key, f.value) && fits.test(f.value.normalize("NFKC")));
  const said = new Set(own.map((f) => f.value.trim().toLowerCase()));
  const signed = signedSubjects(facts).filter((s) => fits.test(s.normalize("NFKC")) && !said.has(s.toLowerCase())).map((s) => SIGNED_SUBJECT[l](inLang(s, l)));
  return { own, signed };
};
/**
 * The why-answer for the saved goal. For a career whose way in is a CHECKED fact of this repo (doctor, chartered accountant, actuary, pilot): that one fact with its source, and a told detail beside it
 * only when the detail is a plain phrase on the closed list of that goal; with none, the fact alone. Any other goal: the plain way-in offer. The way-in is never offered again after the fact is given.
 */
export const toldGoalWhy = (name: string, lang: ReplyLang, facts: readonly { key: string; value: string; source?: string }[] = []): string => {
  const l = lng(lang);
  const c = careerOf(name) ?? CAREERS.find((x) => PATH_HI[x.name] === name), source = c === undefined ? undefined : CHECKED_SOURCE[c.name];
  if (c === undefined || source === undefined) return toldGoalMore(name, lang);
  const route = ROUTES[c.route][l], art = /^[aeiou]/iu.test(c.name) ? "an" : "a", fits = FITS_GOAL[c.name]!;
  // 30 Dec (w21 S-WN): up to two details stand beside the fact: what the student told, and the subjects the signed profile holds (a subject name only, never a mark).
  const { own, signed } = goalBesides(fits, l, facts);
  const both = [...own.map((f) => reasonOf(kindOfKey(f.key) as ReasonKind, l, f.value.trim().replace(/\s+/gu, " "))), ...signed].slice(0, 2);
  const beside = both.length === 0 ? undefined : both.map((x, i) => (i === 0 ? sentenceCase(x) : x)).join(", ");
  return l === "en" ? `${beside ? `${beside}, and for ${art} ${c.name}` : `For ${art} ${c.name},`} the usual way in is ${route} (source: ${source}).`
    : l === "hl" ? `${beside ? `${beside}, aur ` : ""}${sentenceCase(c.name)} banne ka aam raasta hai ${route} (source: ${source}).`
    : `${both.length ? `${both.join(", ")}, और ` : ""}${PATH_HI[c.name]} बनने का आम रास्ता है ${route} (स्रोत: ${source})।`;
};
/** The subject names of the signed PathLynks profile ("Physics, Mathematics"): names only, a cut notice and anything that is not a plain phrase left out. */
const signedSubjects = (facts: readonly { key: string; value: string; source?: string }[]): string[] =>
  facts.filter((f) => f.source === "pathlynks" && f.key === "chosen_subjects").flatMap((f) => f.value.split(/\s*,\s*/u)).map((s) => s.trim()).filter((s) => /^\p{L}[\p{L}\p{M} &]{1,40}$/u.test(s) && !/more not shown|(?<![\p{L}\p{M}])(?:grades?|marks?|score\p{L}*|fail\p{L}*|pass\p{L}*|topper|weak|poor|good|best|distinction|rank)(?![\p{L}\p{M}])/iu.test(s) && plainPhrase(s)); // a subject name and nothing beside it
const SIGNED_SUBJECT = {
  en: (v: string) => `${v} is one of the subjects on your PathLynks profile`, hl: (v: string) => `${v} aapki PathLynks profile ke subjects mein hai`, hi: (v: string) => `${v} आपकी PathLynks प्रोफ़ाइल के विषयों में है`,
} as const;
const ONLY_GOAL = {
  en: "That is the only link I know so far; the Career Interest assessment under Know Yourself can tell us more.",
  hl: "Abhi mujhe bas yahi ek judaav pata hai; Know Yourself mein Career Interest assessment isse zyada bata sakta hai.",
  hi: "अभी मुझे बस यही एक जुड़ाव पता है; Know Yourself में Career Interest असेसमेंट इससे और बता सकता है।",
} as const;
const STRAIGHT = {
  en: { lead: (n: string) => `${n} comes first because you saved it as your goal.`, flying: "which is hands-on work with flying machines",
    care: "Be ready for this: flying training asks for class 12 with physics and maths and a medical check, and the full course at IGRUA costs ₹55 lakh.", ask: (n: string, pilot: boolean) => pilot ? "What draws you to flying: the machines, the travel, or something else?" : `What draws you to ${n}?`, also: (c: string) => `And ${c}.` },
  hl: { lead: (n: string) => `${n} sabse upar isliye hai kyunki aapne ise apna goal save kiya hai.`, flying: "jo flying machines ke saath hands-on kaam hai",
    care: "Dhyan rakhiye: pilot training ke liye 12th mein physics aur maths aur medical check chahiye, aur IGRUA mein poora course ₹55 lakh ka hai.", ask: (n: string, pilot: boolean) => pilot ? "Aapko flying mein kya khinchta hai: machines, safar, ya kuch aur?" : `Aapko ${n} mein kya khinchta hai?`, also: (c: string) => `Aur ${c}.` },
  hi: { lead: (n: string) => `${n} सबसे ऊपर इसलिए है क्योंकि आपने इसे अपना लक्ष्य सेव किया है।`, flying: "जो उड़ने वाली मशीनों के साथ हाथ से किया जाने वाला काम है",
    care: "ध्यान रखिए: पायलट ट्रेनिंग के लिए 12वीं में भौतिकी और गणित और मेडिकल जाँच चाहिए, और IGRUA में पूरा कोर्स ₹55 लाख का है।", ask: (n: string, pilot: boolean) => pilot ? "उड़ान में आपको क्या खींचता है: मशीनें, सफ़र, या कुछ और?" : `आपको ${n} में क्या खींचता है?`, also: (c: string) => `और ${c}।` },
} as const;
const FLYING_RE = nb("drones?|ड्रोन");
/**
 * 31 Dec (w24 S-WN): the why-answer for the line that is the student's own goal when no assessment is finished. It says straight that the goal, not a result, put it first; then ONE link to a saved
 * detail, only when a detail really stands beside the goal (a closed list for a checked goal, or the clause the list line already named); then the first real step. Nothing is invented.
 * `reason` = the list line's reason. Returns undefined when the line is not the goal line.
 */
export function toldGoalStraight(name: string, lang: ReplyLang, facts: readonly { key: string; value: string; source?: string }[], reason: string): string | undefined {
  const l = lng(lang), goalText = REASONS.goal[l]();
  if (!reason.startsWith(goalText)) return undefined;
  const c = careerOf(name) ?? CAREERS.find((x) => PATH_HI[x.name] === name), t = STRAIGHT[l];
  let link = "";
  if (c !== undefined && FITS_GOAL[c.name] !== undefined) {
    const { own, signed } = goalBesides(FITS_GOAL[c.name]!, l, facts), first = own[0];
    if (first !== undefined) { const v = first.value.trim().replace(/\s+/gu, " "), r = sentenceCase(reasonOf(kindOfKey(first.key) as ReasonKind, l, v)); link = FLYING_RE.test(v.normalize("NFKC")) ? `${r}, ${t.flying}.` : `${r}.`; }
    else if (signed[0] !== undefined) link = `${sentenceCase(signed[0])}.`;
  } else {
    const rest = reason.slice(goalText.length).replace(l === "hi" ? /^[,\s]*और\s*/u : /^[,\s]*(?:and|aur)\s+/iu, "").trim();
    if (rest !== "") link = sentenceCase(rest) + (l === "hi" ? "।" : ".");
  }
  // 31 Dec (w30 why): the link between what they told and the work, ONE checked point to be ready for (pilot only: the IGRUA facts of this file), and one question about their own reason; the Know Yourself card stands under it, once.
  const pilot = c?.name === "pilot";
  return `${t.lead(name)}${link ? ` ${link}` : ""}${pilot ? `\n\n${t.care}` : ""}\n\n${t.ask(name, pilot)}`;
}
/**
 * 30 Dec (w21 S-WN): what follows "X is on the list for this reason: ..." for a listed line. A direction line says what that work is; the goal line gives the checked way in with the details that stand beside it
 * (told or signed). When no detail connects to the goal, the text says that only the goal is known and names the one next step; `onlyGoal` tells the caller to attach the page.
 * `reason` = the line's own reason from the list: when it already names a told detail beside the goal ("..., and you take part in coding club"), the goal is not the only link (review).
 */
export function toldWhyMore(name: string, lang: ReplyLang, facts: readonly { key: string; value: string; source?: string }[], reason?: string): { text: string; onlyGoal: boolean; straight?: true; sources?: readonly Source[] } {
  // 31 Dec (w24 S-WN): the student's own goal line is answered straight (see toldGoalStraight); the Know Yourself page stands under it as the first step.
  const straight = reason === undefined ? undefined : toldGoalStraight(name, lang, facts, reason);
  // The pilot caution carries checked figures, so its two official pages go with it.
  if (straight !== undefined) return { text: straight, onlyGoal: true, straight: true, ...(straight.includes("IGRUA") ? { sources: PILOT_COST_SOURCES } : {}) };
  const work = toldWorkOf(name, lang);
  if (work !== undefined) return { text: work, onlyGoal: false };
  const why = toldGoalWhy(name, lang, facts), bare = toldGoalWhy(name, lang, []);
  if (why !== bare || (reason !== undefined && reason !== REASONS.goal[lng(lang)]())) return { text: why, onlyGoal: false };
  return { text: [ONLY_GOAL[lng(lang)], why].filter((x) => x !== "").join(" "), onlyGoal: true };
}
/** 30 Dec (w21 S-WN): the two careers a plan names: the names the student saw in the list when there was one, else the table careers the talk named. */
export const toldPlanNames = (replies: readonly string[]): string[] => { const heads = toldListHeads(replies); return heads.length > 0 ? heads : careersOfTalk(replies); };
/** 31 Dec (w30 why): the Know Yourself page line goes under the answer; a straight answer ends with its one question, so the page line goes before that last paragraph. */
export const toldWithPage = (text: string, page: string | undefined, straight?: boolean): string => {
  if (!page) return text;
  const cut = straight ? text.lastIndexOf("\n\n") : -1;
  return cut < 0 ? `${text}\n\n${page}` : `${text.slice(0, cut)}\n\n${page}${text.slice(cut)}`;
};
/** The first two names of the last reply that held a list, for the month plan ("for example Pilot and Robotics Engineer"). */
export const toldListHeads = (replies: readonly string[]): string[] => {
  const last = [...replies].reverse().map(toldLinesOf).find((x) => x.length > 0);
  return last === undefined ? [] : last.slice(0, 2).map((x) => x.name);
};

// ---- 30 Dec (w16 X2): the two plain stream questions of a SIGNED-IN student, answered in code (the guest answer is another unit's, streamGuide) ----
const SUBJECTS_WORD_RE = /(?<![\p{L}\p{M}])(?:subjects?|vishay\p{L}*)(?![\p{L}\p{M}])|विषय/iu;
const SCIENCE_WORD_RE = /(?<!(?:data|computer|political|social|life|food|material|environmental|earth|natural|library)\s+)(?<![\p{L}\p{M}])(?:science|sciences|pcm|pcb)(?![\p{L}\p{M}])|साइंस|विज्ञान/iu;
/** The stream question is answered in code only when the student says they are in class 10 (the pre-stream class), so a bare "which stream" keeps the model's answer. */
const CLASS_TEN_RE = /(?<![\p{L}\p{M}\d])(?:10\s*(?:th|वीं|वी)|tenth|(?:class|grade|std|standard|कक्षा|क्लास)\s*(?:no\.?\s*)?10|दसवीं)(?![\p{L}\p{M}\d])/iu;
const CLASS_UP_RE = /(?:class|grade|std|standard|कक्षा|क्लास)\s*(?:no\.?\s*)?(?:1[12]|xi{1,2})(?![\p{L}\p{M}\d])|(?<![\p{L}\p{M}\d])1[12]\s*(?:th|वीं|वी)(?![\p{L}\p{M}\d])|eleventh|twelfth|ग्यारहवीं|बारहवीं/iu;
const CLASS_PAST_RE = /(?<![\p{L}\p{M}])(?:last\s+year|was\s+in|were\s+in|passed|pass|completed|finished|done|after|before|previous|now\s+in|pichle|baad)(?![\p{L}\p{M}])|के\s+बाद|पिछले|पास/iu;
const STREAM_BLOCK_RE = /\d\s*%|(?<![\p{L}\p{M}])(?:percent\p{L}*|marks?|scored?|scoring|cgpa|rank|fail\p{L}*|compartment|backlog|supplementary|repeat\p{L}*|hate[sd]?|dislike[sd]?|weak|easy|easier|easiest|hardest|toughest|simplest|hard|difficult|tough|money|salary|salaries|paisa|earn\p{L}*|highest|pay|mushkil|aasaan|asaan|kamzor|bore|boring|want\s+to\s+(?:be|become)|wish\s+to\s+(?:be|become)|dream|banna|banana)(?![\p{L}\p{M}])|अंक|प्रतिशत|नंबर|फेल|आसान|मुश्किल|कमज़ोर|कमजोर|नापसंद|नफरत|बनना|बनाना/iu;
/** Class 10 NOW: said ("I am in class 10") or saved in the profile, never contradicted (a 11 or 12 said or saved, a past tense, "after"). */
const classTenNow = (text: string, facts: readonly { key: string; value: string }[]): boolean => {
  if (CLASS_UP_RE.test(text) || CLASS_PAST_RE.test(text)) return false;
  const saved = facts.filter((f) => /class|grade|standard/iu.test(f.key)).map((f) => /(?:^|[^\d])(\d{1,2})(?:[^\d]|$)/u.exec(f.value.normalize("NFKC"))?.[1] ?? (/ten|दस/iu.test(f.value) ? "10" : /eleven|twelf|ग्यारह|बारह/iu.test(f.value) ? "11" : "?"));
  if (saved.some((n) => n !== "10")) return false;
  return CLASS_TEN_RE.test(text); // a saved 10 alone does not open the code answer: the pre-existing model path keeps it (when in doubt, the model answers)
};
const WHICH_WORD_RE = /(?<![\p{L}\p{M}])(?:which|what|kaun\p{L}*|konse?|kya)(?![\p{L}\p{M}])|कौन|क्या/iu;
const COMPUTER_WORD_RE = /(?<![\p{L}\p{M}])(?:computers?|coding|code|programming|software)(?![\p{L}\p{M}])|कंप्यूटर|कम्प्यूटर|कोडिंग/iu;
/** "Which subjects should I take with Science?" asked for the student's own self (a degree, a college or a country makes it another question). */
export const asksScienceSubjects = (q: string): boolean => !STREAM_BLOCK_RE.test(q) && STREAM_NAMES.filter((re, i) => i !== 0 && i !== 3 && re.test(q)).length === 0 && q.length <= 200 && SUBJECTS_WORD_RE.test(q) && SCIENCE_WORD_RE.test(q) && WHICH_WORD_RE.test(q) && FOR_SELF_RE.test(q) && !FOR_OTHER_RE.test(q) && !DIRECT_ASK_RE.test(q)
  && !/(?<![\p{L}\p{M}])(?:degree|college|universit\p{L}*|abroad|btech|b\.tech|mbbs|neet|jee)(?![\p{L}\p{M}])|डिग्री|कॉलेज|यूनिवर्सिटी|विदेश/iu.test(q) && countriesInLocalized(q).length === 0;
const STREAM_OF_VALUE: ReadonlyArray<readonly [RegExp, 0 | 1 | 2]> = [
  [/(?<![\p{L}\p{M}])(?:computers?|coding|code|programm\p{L}*|software|robot\p{L}*|drones?|maths?|mathematics|physics|chemistry|biolog\p{L}*|science|engineer\p{L}*|doctor|medic\p{L}*|pilot|space|electronics?|tech\p{L}*|apps?|games?)(?![\p{L}\p{M}])|कंप्यूटर|कम्प्यूटर|कोडिंग|गणित|साइंस|विज्ञान|रोबोट|ड्रोन|पायलट|डॉक्टर|इंजीनियर/iu, 0],
  [/(?<![\p{L}\p{M}])(?:accounts?|accounting|business|financ\p{L}*|econom\p{L}*|commerce|invest\p{L}*|stocks?|bank\p{L}*|entrepreneur\p{L}*|ca)(?![\p{L}\p{M}])|बिज़नेस|बिजनेस|अकाउंट|फाइनेंस|कॉमर्स/iu, 1],
  [/(?<![\p{L}\p{M}])(?:history|politic\p{L}*|writ\p{L}*|psycholog\p{L}*|journalis\p{L}*|literature|sociology|geography|languages?|humanities|arts?)(?![\p{L}\p{M}])|इतिहास|राजनीति|लेखन|मनोविज्ञान|पत्रकार|आर्ट्स|ह्यूमैनिटीज़/iu, 2],
];
const STREAM_LABEL = { en: ["Science", "Commerce", "Humanities"], hl: ["Science", "Commerce", "Humanities"], hi: ["साइंस", "कॉमर्स", "ह्यूमैनिटीज़"] } as const;
const SIGNED_STREAMS = {
  en: { open: "Here is how the three streams usually look in class 11 and 12:",
    lines: ["- Science: if you like experiments, maths or computers; leads on to engineering, medicine, research",
      "- Commerce: if you like money, business or accounts; leads on to CA, BBA, finance",
      "- Humanities: if you like reading, writing or people; leads on to law, journalism, psychology, design"],
    saved: (v: string, stream: string) => `You told me ${v}, so ${stream} could be a good start.`,
    ask: "What do you enjoy most: experiments and numbers, business, or reading and writing?",
    chips: ["Experiments and numbers", "Business", "Reading and writing"], chipAsk: (c: string, _plural: boolean) => `I enjoy ${c.toLowerCase()}. Which stream should I choose?` },
  hl: { open: "Class 11 aur 12 mein teeno streams aam taur par aise hoti hain:",
    lines: ["- Science: agar aapko experiments, maths ya computers pasand hain; aage engineering, medicine, research",
      "- Commerce: agar aapko paisa, business ya accounts pasand hain; aage CA, BBA, finance",
      "- Humanities: agar aapko padhna, likhna ya logon se milna pasand hai; aage law, journalism, psychology, design"],
    saved: (v: string, stream: string) => `Aapne bataya tha ki ${v}, isliye ${stream} ek achhi shuruaat ho sakti hai.`,
    ask: "Aapko sabse zyada kya pasand hai: experiments aur numbers, business, ya padhna aur likhna?",
    chips: ["Experiments aur numbers", "Business", "Padhna aur likhna"], chipAsk: (c: string, plural: boolean) => `Mujhe ${c.toLowerCase()} pasand ${plural ? "hain" : "hai"}. Kaun si stream chunun?` },
  hi: { open: "कक्षा 11 और 12 में तीनों स्ट्रीम आम तौर पर ऐसी होती हैं:",
    lines: ["- साइंस: अगर आपको प्रयोग, गणित या कंप्यूटर पसंद हैं; आगे इंजीनियरिंग, डॉक्टरी, रिसर्च",
      "- कॉमर्स: अगर आपको पैसा, बिज़नेस या अकाउंट्स पसंद हैं; आगे सीए, बीबीए, फाइनेंस",
      "- ह्यूमैनिटीज़: अगर आपको पढ़ना, लिखना या लोगों से मिलना पसंद है; आगे कानून, पत्रकारिता, मनोविज्ञान, डिज़ाइन"],
    saved: (v: string, stream: string) => `आपने बताया था कि ${v}, इसलिए ${stream} एक अच्छी शुरुआत हो सकती है।`,
    ask: "आपको सबसे ज़्यादा क्या पसंद है: प्रयोग और संख्याएँ, बिज़नेस, या पढ़ना और लिखना?",
    chips: ["प्रयोग और संख्याएँ", "बिज़नेस", "पढ़ना और लिखना"], chipAsk: (c: string, plural: boolean) => `मुझे ${c} पसंद ${plural ? "हैं" : "है"}। कौन सी स्ट्रीम चुनूँ?` },
} as const;
const SIGNED_SUBJECTS = {
  en: { open: "These are the subjects people usually take with Science:",
    lines: ["- Physics, Chemistry and Maths: the usual base of Science, and together they decide how much of engineering and computing stays open",
      "- Computer Science or Informatics Practices: you can choose one of them if your school offers it, for coding and computer work",
      "- Maths: it keeps engineering, data and computing courses open, so it is worth keeping if you are unsure"],
    askComputers: "Which part of computers do you enjoy most: games, apps or solving puzzles?", askMaths: "How does Maths feel to you: easy, okay or hard?",
    chipsComputers: ["Games", "Apps", "Solving puzzles"], chipsMaths: ["Easy", "Okay", "Hard"], mathsAsk: ["Maths feels easy to me. Which stream should I choose?", "Maths feels okay to me. Which stream should I choose?", "Maths feels hard to me. Which stream should I choose?"] },
  hl: { open: "Science ke saath log aam taur par yeh subjects lete hain:",
    lines: ["- Physics, Chemistry aur Maths: Science ka aam base hai, aur teeno milkar tay karte hain ki engineering aur computing ke kitne raaste khule rahein",
      "- Computer Science ya Informatics Practices: agar school mein mile to inmein se ek chun sakte hain, coding aur computer ke kaam ke liye",
      "- Maths: isse engineering, data aur computing ke courses khule rehte hain, isliye agar pakka na ho to ise rakhna achha hai"],
    askComputers: "Computers ka kaunsa hissa aapko sabse zyada pasand hai: games, apps ya puzzles solve karna?", askMaths: "Maths aapko kaisi lagti hai: aasaan, theek-thaak ya mushkil?",
    chipsComputers: ["Games", "Apps", "Puzzles solve karna"], chipsMaths: ["Aasaan", "Theek-thaak", "Mushkil"], mathsAsk: ["Maths mujhe aasaan lagti hai. Kaun si stream chunun?", "Maths mujhe theek-thaak lagti hai. Kaun si stream chunun?", "Maths mujhe mushkil lagti hai. Kaun si stream chunun?"] },
  hi: { open: "साइंस के साथ लोग आम तौर पर ये विषय लेते हैं:",
    lines: ["- फिजिक्स, केमिस्ट्री और गणित: साइंस का आम आधार है, और तीनों मिलकर तय करते हैं कि इंजीनियरिंग और कंप्यूटिंग के कितने रास्ते खुले रहें",
      "- कंप्यूटर साइंस या इन्फॉर्मेटिक्स प्रैक्टिसेज़: अगर स्कूल में मिले तो इनमें से एक चुन सकते हैं, कोडिंग और कंप्यूटर के काम के लिए",
      "- गणित: इससे इंजीनियरिंग, डेटा और कंप्यूटिंग के कोर्स खुले रहते हैं, इसलिए पक्का न हो तो इसे रखना अच्छा है"],
    askComputers: "कंप्यूटर का कौन सा हिस्सा आपको सबसे ज़्यादा पसंद है: गेम, ऐप या पहेलियाँ सुलझाना?", askMaths: "गणित आपको कैसी लगती है: आसान, ठीक-ठाक या मुश्किल?",
    chipsComputers: ["गेम", "ऐप", "पहेलियाँ सुलझाना"], chipsMaths: ["आसान", "ठीक-ठाक", "मुश्किल"], mathsAsk: ["गणित मुझे आसान लगती है। कौन सी स्ट्रीम चुनूँ?", "गणित मुझे ठीक-ठाक लगती है। कौन सी स्ट्रीम चुनूँ?", "गणित मुझे मुश्किल लगती है। कौन सी स्ट्रीम चुनूँ?"] },
} as const;
/**
 * 30 Dec (w16 X2): a signed-in student's plain "which stream suits me?" (after class 10) and "which subjects with Science?" are answered here, in code: lines, not a paragraph; a suggestion,
 * never "must". The saved details (what they like, a goal, an activity) speak in one sentence after the lines, only as a suggestion. The question back asks what they enjoy, never what they just said.
 * The guest's answer is another function (streamGuide). Nothing is said about CBSE electives that cannot be taken together: that was not read on the board's page.
 */
export function signedStreamReply(text: string, lang: ReplyLang, facts: readonly { key: string; value: string; source?: string }[], waiting: readonly { key: string; value: string }[] = []): { say: string; chips: { label: string; ask: string }[] } | undefined {
  const l = lng(lang);
  if (toldDoubt(text) || STREAM_BLOCK_RE.test(text) || NOT_RE.test(text) || countriesInLocalized(text).length > 0 || careerNamesIn(text).length > 0 || !classTenNow(text, facts)) return undefined;
  if (asksScienceSubjects(text)) {
    const t = SIGNED_SUBJECTS[l], computers = COMPUTER_WORD_RE.test(text);
    const labels = computers ? t.chipsComputers : t.chipsMaths;
    return { say: [`${t.open}\n${t.lines.join("\n")}`, computers ? t.askComputers : t.askMaths].join("\n\n"), chips: labels.map((label) => ({ label, ask: label })) };
  }
  if (!asksStreamFit(text) || STREAM_NAMES.filter((re) => re.test(text)).length >= 2 || LIKING_RE.test(text) || OTHER_PERSON_RE.test(text)) return undefined;
  const t = SIGNED_STREAMS[l];
  const saved = facts.filter((f) => (f.source === undefined || f.source === "student-confirmed") && LIKED_OR_GOAL_KEY_RE.test(f.key) && f.value.trim() !== "" && f.value.trim().length <= 40 && !/\d/u.test(f.value) && countriesInLocalized(f.value).length === 0)
    .map((f) => ({ value: f.value.trim(), stream: STREAM_OF_VALUE.find(([re]) => re.test(f.value))?.[1] })).find((f) => f.stream !== undefined);
  const note = saved === undefined ? [] : [t.saved(saved.value, STREAM_LABEL[l][saved.stream!])];
  // 30 Dec (w17, S-HI): an interest that comes from the student's own PathLynks profile (not told in this chat) opens the answer with that interest and the class, and the stream that fits it
  // comes first with its reason. Neutral forms; nothing is said when the profile holds no such interest.
  const likedIn = (list: readonly { key: string; value: string }[]) => list.filter((f) => PROFILE_LIKED_KEY_RE.test(f.key))
    // one liking of a list ("Mathematics, Physics and Chemistry"), never the whole list
    .flatMap((f) => f.value.split(/[,;/&\n]|\s(?:and|aur|or)\s|\sऔर\s/u).map((v) => ({ ...f, value: v.trim() }))).filter((f) => f.value !== "" && f.value.length <= 40 && !/\d/u.test(f.value) && countriesInLocalized(f.value).length === 0 && plainSaved(f.key, f.value))
    .map((f) => ({ value: f.value.trim(), stream: STREAM_OF_VALUE.find(([re]) => re.test(f.value))?.[1] })).find((f) => f.stream !== undefined);
  const profile = saved !== undefined ? undefined : likedIn(facts.filter((f) => f.source === "pathlynks"));
  // 30 Dec (w19, S-HI): an interest the student only said in this chat (waiting for their yes) is named as something they said, never as saved; it leads the same way.
  const said = saved !== undefined || profile !== undefined ? undefined : likedIn(waiting);
  const known = profile ?? said;
  if (known !== undefined) {
    const i = known.stream!, v = inLang(known.value, l), name = STREAM_LABEL[l][i], m = SIGNED_SUBJECTS[l];
    // Science for computers: the subjects that go with it, as a suggestion.
    const withCs = i === 0 && COMPUTER_WORD_RE.test(v);
    const csNote = { en: " With Maths and Computer Science (if your school offers it), it keeps computing open.", hl: " Maths aur Computer Science (agar school mein mile) ke saath computing ka raasta khula rehta hai.", hi: " गणित और कंप्यूटर साइंस (अगर स्कूल में मिले) के साथ कंप्यूटिंग का रास्ता खुला रहता है।" }[l];
    const lead = said !== undefined
      ? { en: `You mentioned ${v}, so ${name}${withCs ? " (with Maths and Computer Science)" : ""} could be a good start. Here is how the three streams usually look in class 11 and 12:`,
          hl: `Aapne ${v} ke baare mein bataya, isliye ${name}${withCs ? " (maths aur computer science ke saath)" : ""} ek achhi shuruaat ho sakti hai. Class 11 aur 12 mein teeno streams aam taur par aise hoti hain:`,
          hi: `आपने ${v} के बारे में बताया, इसलिए ${name}${withCs ? " (गणित और कंप्यूटर साइंस के साथ)" : ""} एक अच्छी शुरुआत हो सकती है। कक्षा 11 और 12 में तीनों स्ट्रीम आम तौर पर ऐसी होती हैं:` }[l]
      : { en: `Going by your interest in ${v} and your class 10, ${name} looks like the best place to start.${withCs ? csNote : ""} Here is how the three streams usually look in class 11 and 12:`,
          hl: `Aapki ${v} mein ruchi aur class 10 ko dekhte hue ${name} sabse achhi shuruaat lagti hai.${withCs ? csNote : ""} Class 11 aur 12 mein teeno streams aam taur par aise hoti hain:`,
          hi: `आपकी ${v} में रुचि और कक्षा 10 को देखते हुए ${name} सबसे अच्छी शुरुआत लगती है।${withCs ? csNote : ""} कक्षा 11 और 12 में तीनों स्ट्रीम आम तौर पर ऐसी होती हैं:` }[l];
    const why = said !== undefined ? { en: `it fits what you mentioned about ${v}`, hl: `yeh aapki ${v} wali baat se milta hai`, hi: `यह ${v} वाली आपकी बात से मेल खाता है` }[l]
      : { en: `it fits your interest in ${v}`, hl: `yeh aapki ${v} mein ruchi se milta hai`, hi: `यह ${v} में आपकी रुचि से मेल खाता है` }[l];
    const lines = [...t.lines.map((x, k) => (k === i ? `${x}; ${why}` : x))];
    const ordered = [lines[i]!, ...lines.filter((_, k) => k !== i)];
    // The one question that would change the advice: for Science it is how maths feels; for the others what they enjoy most.
    if (i === 0) return { say: [`${lead}\n${ordered.join("\n")}`, m.askMaths].join("\n\n"), chips: m.chipsMaths.map((label, k) => ({ label, ask: m.mathsAsk[k]! })) };
    return { say: [`${lead}\n${ordered.join("\n")}`, t.ask].join("\n\n"), chips: t.chips.map((label, k) => ({ label, ask: t.chipAsk(label, k === 0) })) };
  }
  return { say: [`${t.open}\n${t.lines.join("\n")}`, ...note, t.ask].join("\n\n"), chips: t.chips.map((label, i) => ({ label, ask: t.chipAsk(label, i === 0) })) };
}

// ---- 31 Dec (w24 lines): "Which exams do I need?" after a chat about ONE country keeps that country ----
/** The closed frame of a short exam ask in English, Hinglish and Hindi: every word is a frame word, an exam word or a need word. */
const EXAM_ASK_WORDS: ReadonlySet<string> = new Set(("which what do does i we need needed must have has to take give is are it required require compulsory mandatory any exam exams test tests ielts toefl pte gre gmat sat duolingo there for the " +
  "kaun kaunsi kaunsa kaunse konsi konsa konse si se kya hai hain hogi hoga honge hongi deni dena dene padega padegi padenge chahiye chahie zaroori zaruri lagega lagegi mujhe hame hamein me mein ka ki ke aur and also " +
  "कौन कौनसी कौनसा कौनसे कौन-सी सी से सा क्या है हैं होगी होगा होंगे देनी देना देने पड़ेगा पड़ेगी पड़ेंगे चाहिए ज़रूरी जरूरी मुझे हमें परीक्षा परीक्षाएं परीक्षाएँ एग्ज़ाम एग्जाम टेस्ट आईईएलटीएस").split(" ").map((w) => w.normalize("NFC")));
const EXAM_ASK_NAME_RE = /(?<![\p{L}\p{M}])(?:exams?|tests?|ielts|toefl|pte|gre|gmat|sat|duolingo)(?![\p{L}\p{M}])|परीक्षा|परीक्षाएं|परीक्षाएँ|एग्ज़ाम|एग्जाम|टेस्ट|आईईएलटीएस/iu;
const EXAM_ASK_NEED_RE = /(?<![\p{L}\p{M}])(?:need(?:ed)?|must|required?|compulsory|mandatory|have\s+to|has\s+to|chahiye|chahie|deni|dena|dene|padeg[ai]|padenge|zaroori|zaruri)(?![\p{L}\p{M}])|देनी|देना|देने|पड़ेग|चाहिए|ज़रूरी|जरूरी/iu;
/** True for a short, closed "which exams do I need / is IELTS required" ask that names no country. */
export function examAsk(own: string): boolean {
  const t = own.normalize("NFC");
  if (t.trim().split(/\s+/u).length > 9 || countriesInLocalized(t).length > 0 || distressAsk(t) || sourceTurnUnsafe(t) || /[\d@[]|https?:/iu.test(t)) return false;
  if (!EXAM_ASK_NAME_RE.test(t) || !EXAM_ASK_NEED_RE.test(t)) return false;
  return (t.toLowerCase().match(/[\p{L}\p{M}-]+/gu) ?? []).every((w) => EXAM_ASK_WORDS.has(w.normalize("NFC")));
}
/**
 * The ONE country (closed list, in the engine's own spelling) of the last four earlier questions, for an exam ask. Two or more countries, none,
 * or any hard-moment turn among them: undefined, and the ask goes on its own. Only the closed country name ever crosses, never the earlier words.
 */
export function examAskCountry(context: readonly { q: string }[]): string | undefined {
  const recent = context.slice(-4);
  if (recent.some((t) => sourceTurnUnsafe(t.q) || distressAsk(t.q))) return undefined;
  const places = [...new Set(recent.flatMap((t) => countriesInLocalized(t.q)).filter((c) => c !== "india"))];
  return places.length === 1 ? places[0] : undefined;
}

// ---- 31 Dec (w28, S-HI): "which subjects should I take with Science?" from a student who likes computers ----
/** Every word such an ask may hold (after normAsk: lower case, no nukta, no punctuation). Any other word (biology, papa, college, Canada, darr) means the student said more, and the model answers. */
const SCI_COMP_WORDS: ReadonlySet<string> = new Set(normAsk("i im am a an the in and so also my me do like love enjoy interested interest into really very much good at with along computer computers coding code programming software science sciences pcm stream maths math mathematics " +
  "which what subject subjects should can could would will to take choose pick select opt for go of is are be best better right hi hello please tell suggest now after since because if as want class grade 10 10th 11 11th then combination " +
  "mujhe mujhko muje mera meri mere main maine mai mein hoon hun hu hai hain h ho ko ka ki ke se saath sath pasand psand achha accha achhe acche achhi lagta lagte lagti ruchi shauk kaun kaunse kaunsa kaunsi kon konse konsa konsi sa si kya " +
  "vishay lu lun loon lo le lene lena leni li raha rahi chahiye chahie chunu chunun chunna chunne chun sakta sakti sakte toh agar aur bhi bahut kaafi baad liye ab hi sahi theek rahega rahenge rahegi honge hoga batao bataiye bata ji yeh " +
  "मुझे मुझको मेरा मेरी मेरे मैं मैंने में हूँ हूं है हैं हो को का की के से साथ कंप्यूटर कम्प्यूटर कोडिंग प्रोग्रामिंग सॉफ्टवेयर पसंद अच्छा अच्छे अच्छी लगता लगते लगती रुचि शौक तो अगर और भी बहुत काफी साइंस विज्ञान पीसीएम स्ट्रीम गणित मैथ्स कौन कौनसे कौनसा कौनसी सा सी क्या " +
  "विषय विषयों सब्जेक्ट सब्जेक्ट्स लूँ लूं लेना लेने लेनी ले रहा रही चाहिए चुनूँ चुनूं चुनना चुनने चुन सकता सकती सकते कक्षा क्लास 10वीं 10वी दसवीं 11वीं 11वी ग्यारहवीं बाद लिए अब ही सही ठीक रहेगा रहेंगे होंगे होगा बताओ बताइए बताएँ जी यह कृपया").split(" "));
const SCI_COMP = "(?:computers?|coding|code|programming|software|कंप्यूटर|कम्प्यूटर|कोडिंग|प्रोग्रामिंग|सॉफ्टवेयर)";
/** The liking is said of computers: "I like (maths and) computers", "interested in coding"; "computers (mein) pasand", "computers achhe lagte". The gaps are a few words, so the read is linear. */
const SCI_COMP_LIKED: readonly RegExp[] = [new RegExp(`(?:^| )(?:like|love|enjoy|interested in|interest in|into|good at)(?: (?!with |which |what )[^ ]+){0,3} ${SCI_COMP}(?= |$)`, "u"),
  new RegExp(`(?:^| )${SCI_COMP}(?: (?!ke |के )[^ ]+){0,4} (?:pasand|psand|interest|ruchi|shauk|पसंद|रुचि|शौक|(?:achh[aei]|acch[ae]|अच्छ[ाेी]) (?:lag|लग)[^ ]*)(?= |$)`, "u")];
const SCI_COMP_ASKS = [/(?:^| )(?:science|sciences|pcm|साइंस|विज्ञान|पीसीएम)(?= |$)/u, /(?:^| )(?:subjects?|vishay|विषय|विषयों|सब्जेक्ट|सब्जेक्ट्स)(?= |$)/u,
  /(?:^| )(?:which|what|kaun[^ ]*|kon[^ ]*|कौन[^ ]*)(?= |$)|(?:^| )(?:kya (?:subjects?|vishay)|क्या (?:विषय|सब्जेक्ट))/u,
  /(?:^| )(?:take|choose|pick|select|opt|go|best|better|right|lu|lun|loon|lo|le|lene|lena|leni|chun[^ ]*|chahiye|chahie|sahi|theek|लूँ|लूं|ले|लेना|लेने|लेनी|चुन[^ ]*|चाहिए|सही|ठीक)(?= |$)/u] as const;
const SCI_COMP_REPLY: Words = {
  en: "If you like computers, this combination fits well in science: Physics, Chemistry and Maths, with Computer Science or Informatics Practices, whichever your school offers. Maths is the one most worth keeping, because it keeps engineering, data and computing courses open. It also helps to ask your school which of these subjects it offers.",
  hl: "Computers pasand hain to science mein yeh combination achha baithta hai: Physics, Chemistry aur Maths, saath mein Computer Science ya Informatics Practices, jo aapke school mein mile. Maths rakhna sabse faydemand hai, kyunki isse engineering, data aur computing ke courses khule rehte hain. Aapke school mein inmein se kaunse subjects milte hain, yeh bhi pooch lein.",
  hi: "कंप्यूटर पसंद हैं तो साइंस में विषयों का यह मेल अच्छा बैठता है: फिजिक्स, केमिस्ट्री और गणित, साथ में कंप्यूटर साइंस या इन्फॉर्मेटिक्स प्रैक्टिसेज़, जो आपके स्कूल में मिले। गणित रखना सबसे फ़ायदेमंद है, क्योंकि इससे इंजीनियरिंग, डेटा और कंप्यूटिंग के कोर्स खुले रहते हैं। आपके स्कूल में इनमें से कौन से विषय मिलते हैं, यह भी पूछ लें।",
};
/**
 * The checked reply, signed in or a guest: the combination as a suggestion, one question, three buttons (the question and the buttons of SIGNED_SUBJECTS). It says only what SIGNED_SUBJECTS and STREAM_GUIDE
 * already say; the source is the board's curriculum page (Computer Science, Informatics Practices). That colleges ask for maths in class 12 for computer courses is on no page read so far, so it is not said.
 */
export function scienceComputersReply(text: string, lang: ReplyLang): FixedGuestReply | undefined {
  if (text.length > 200) return undefined;
  const t = normAsk(text);
  if (t === "" || !t.split(" ").every((w) => SCI_COMP_WORDS.has(w)) || !SCI_COMP_LIKED.some((re) => re.test(t))) return undefined;
  // "computer science" is the liking, not the stream
  const own = t.replace(/(?:computers?|कंप्यूटर|कम्प्यूटर) (?:science|साइंस|विज्ञान)(?= |$)/gu, "computers");
  if (!SCI_COMP_ASKS.every((re) => re.test(own)) || toldDoubt(text) || distressAsk(text) || sourceTurnUnsafe(text) || crisisGuard(text).level !== "none") return undefined;
  const l = lng(lang), q = SIGNED_SUBJECTS[l];
  return { text: SCI_COMP_REPLY[l], ask: q.askComputers, chips: q.chipsComputers.map((label) => ({ label, ask: label })), sources: withSources([CBSE_SRC]), general: false };
}
