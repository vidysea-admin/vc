import { z } from "zod";
import type { DraftKey, DraftDocumentName, DraftOrigin } from "./student-api.js";

/**
 * 28 Dec 2026 (unit "form"): the saved application draft read against ONE real form, the UTS international postgraduate coursework application, Master of
 * Information Technology (C04295), Spring (July) 2027. A reviewed table plus a pure function. Nothing here reads a database, calls a model, saves or sends anything.
 * Source of the rules: plan 19 Dec, T-077 section 11.40 (reviewed 21 Dec 2026, synthetic review target).
 */
export type L3 = { en: string; hi: string; "hi-Latn": string };
const t = (en: string, hi: string, hiLatn: string): L3 => ({ en, hi, "hi-Latn": hiLatn });

/** Where the table was checked. The form version is the one noted on 21 Dec; it was not re-read on 28 Dec (the page was not fetched). */
export const UTS_FORM = Object.freeze({
  id: "uts-intl-pg-coursework",
  version: "400_036",
  versionDate: "October 2026",
  checkedOn: "2026-12-21",
  course: "Master of Information Technology",
  courseCode: "C04295",
  intake: "Spring (July) 2027",
  formUrl: "https://www.uts.edu.au/globalassets/shared-media/documents/international/uts-international-postgraduate-application-form.pdf",
  courseUrl: "https://www.uts.edu.au/courses/master-of-information-technology",
  guidanceUrl: "https://www.uts.edu.au/for-students/admissions-entry/how-to-apply/international-applicants",
});

/** What a field is: `draft` = a line of the draft may fill it; `fixed` = the form's own value, taken from the course match; `yours` = only the student can answer, never filled or guessed;
 *  `not_kept` = a detail VC never keeps (name, contact, passport, dates); `office` = for the university's office. */
export type UtsKind = "draft" | "fixed" | "yours" | "not_kept" | "office";
export interface UtsFieldDef { id: string; label: L3; kind: UtsKind; from?: DraftKey; check?: boolean; note?: keyof typeof NOTES }
export interface UtsSectionDef { id: string; part: string; label: L3; fields: readonly UtsFieldDef[]; documents: readonly DraftDocumentName[] }

/** The one-line rule of a field, shown beside it. Each says what VC does not do. */
const NOTES = {
  not_kept: t("VC does not keep this. Type it on the form as it is in your passport or papers.", "VC इसे नहीं रखता। फ़ॉर्म पर इसे अपने पासपोर्ट या कागज़ों के अनुसार खुद भरें।", "VC ise nahi rakhta. Form par ise apne passport ya kaagaz ke hisaab se khud bharein."),
  yours: t("Only you can answer this. VC never fills it and never guesses it.", "इसका जवाब सिर्फ़ आप दे सकते हैं। VC इसे न भरता है, न अंदाज़ा लगाता है।", "Iska jawab sirf aap de sakte hain. VC ise na bharta hai, na andaza lagata hai."),
  office: t("For the university's office. Leave it empty.", "यह यूनिवर्सिटी के दफ़्तर के लिए है। इसे खाली छोड़ें।", "Yeh university ke daftar ke liye hai. Ise khaali chhodein."),
  check: t("This is what your draft says. Check it against your own papers before you copy it.", "आपके ड्राफ्ट में यही लिखा है। कॉपी करने से पहले अपने कागज़ों से मिला लें।", "Aapke draft mein yahi likha hai. Copy karne se pehle apne kaagaz se mila lein."),
  empty: t("Not in your draft yet.", "अभी आपके ड्राफ्ट में नहीं है।", "Abhi aapke draft mein nahi hai."),
  citizenship: t("VC does not work this out from your country. This form is for international applicants: it does not take Australian or New Zealand citizens or Australian permanent residents.", "VC इसे आपके देश से नहीं निकालता। यह फ़ॉर्म अंतरराष्ट्रीय आवेदकों के लिए है: ऑस्ट्रेलियाई या न्यूज़ीलैंड के नागरिक और ऑस्ट्रेलिया के स्थायी निवासी इसमें नहीं आते।", "VC ise aapke desh se nahi nikalta. Yeh form international applicants ke liye hai: Australian ya New Zealand citizen aur Australia ke permanent resident ismein nahi aate."),
  subjects: t("UTS looks at how many of your subjects you passed, not at your average. Your result is shown as you gave it and is not turned into a pass rate.", "UTS देखता है कि आपने कितने विषय पास किए, औसत नहीं। आपका नतीजा वैसा ही दिखता है जैसा आपने बताया; उसे पास-दर में नहीं बदला गया।", "UTS dekhta hai ki aapne kitne subjects pass kiye, average nahi. Aapka result waisa hi dikhta hai jaisa aapne bataya; use pass rate mein nahi badla gaya."),
  components: t("Give the score of each part from your test report. An overall score alone does not show the parts.", "अपनी टेस्ट रिपोर्ट से हर हिस्से का स्कोर लिखें। सिर्फ़ कुल स्कोर से हिस्से पता नहीं चलते।", "Apni test report se har hisse ka score likhein. Sirf overall score se hisse pata nahi chalte."),
  hours: t("Write the hours per week from your own work letter. VC does not work out full-time from a job title.", "हफ़्ते के घंटे अपने काम के पत्र से लिखें। VC नौकरी के नाम से फ़ुल-टाइम तय नहीं करता।", "Hafte ke ghante apne kaam ke patra se likhein. VC job ke naam se full-time tay nahi karta."),
  statement: t("Check what UTS asks for your course before you treat a statement as needed. VC does not write it.", "UTS आपके कोर्स के लिए क्या माँगता है, यह देखकर ही स्टेटमेंट ज़रूरी मानें। VC उसे नहीं लिखता।", "UTS aapke course ke liye kya maangta hai, yeh dekhkar hi statement zaroori maanein. VC use nahi likhta."),
  optional: t("Optional. Leave it empty until you decide.", "वैकल्पिक। जब तक आप तय न करें, खाली छोड़ें।", "Optional. Jab tak aap tay na karein, khaali chhodein."),
} as const;
export const UTS_NOTES = NOTES;

const f = (id: string, label: L3, kind: UtsKind, extra: Partial<UtsFieldDef> = {}): UtsFieldDef => ({ id, label, kind, ...extra });

export const UTS_SECTIONS: readonly UtsSectionDef[] = Object.freeze([
  { id: "programme", part: "1", label: t("Programme and intake", "कोर्स और इनटेक", "Course aur intake"), documents: [], fields: [
    f("course", t("Programme", "कोर्स", "Course"), "fixed", { from: "course" }),
    f("intake", t("Intake", "इनटेक", "Intake"), "fixed", { from: "intake" }),
  ] },
  { id: "personal", part: "2", label: t("Personal and contact details", "निजी और संपर्क जानकारी", "Niji aur sampark jaankari"), documents: ["passport"], fields: [
    f("name", t("Name as in your passport", "पासपोर्ट के अनुसार नाम", "Passport ke hisaab se naam"), "not_kept"),
    f("birth", t("Date of birth", "जन्म की तारीख़", "Janm ki tarikh"), "not_kept"),
    f("contact", t("Email, phone and addresses", "ईमेल, फ़ोन और पते", "Email, phone aur pate"), "not_kept"),
  ] },
  { id: "citizenship", part: "3", label: t("Citizenship, visa and earlier UTS study", "नागरिकता, वीज़ा और UTS में पहले की पढ़ाई", "Citizenship, visa aur UTS mein pehle ki padhai"), documents: [], fields: [
    f("citizenship", t("Citizenship and applicant category", "नागरिकता और आवेदक की श्रेणी", "Citizenship aur applicant category"), "yours", { note: "citizenship" }),
    f("visa", t("Visa held or refused", "वीज़ा जो है या जो मना हुआ", "Visa jo hai ya jo mana hua"), "yours"),
    f("uts_status", t("Are you or were you a UTS student", "क्या आप UTS के छात्र हैं या थे", "Kya aap UTS ke student hain ya the"), "yours"),
  ] },
  { id: "study", part: "4", label: t("Study history", "पढ़ाई का ब्योरा", "Padhai ka byora"), documents: ["transcript", "degree_certificate"], fields: [
    f("qualification", t("Last qualification", "पिछली पढ़ाई", "Pichhli padhai"), "draft", { from: "qualification", check: true }),
    f("results", t("Results", "नतीजे", "Result"), "draft", { from: "score", check: true, note: "subjects" }),
    f("institution", t("Institution, country and award date", "संस्था, देश और डिग्री की तारीख़", "Sanstha, desh aur degree ki tarikh"), "not_kept"),
  ] },
  { id: "language", part: "5", label: t("English language", "अंग्रेज़ी भाषा", "English language"), documents: ["test_scores"], fields: [
    f("english_test", t("English test and overall score", "अंग्रेज़ी टेस्ट और कुल स्कोर", "English test aur overall score"), "draft", { from: "english_test", check: true }),
    f("english_parts", t("Score of each part and test date", "हर हिस्से का स्कोर और टेस्ट की तारीख़", "Har hisse ka score aur test ki tarikh"), "not_kept", { note: "components" }),
  ] },
  { id: "work", part: "6", label: t("Work experience", "काम का अनुभव", "Kaam ka anubhav"), documents: ["resume"], fields: [
    f("work", t("Roles and employers", "पद और नियोक्ता", "Pad aur employer"), "draft", { from: "work_experience", check: true }),
    f("work_hours", t("Hours per week and dates", "हफ़्ते के घंटे और तारीख़ें", "Hafte ke ghante aur tarikhein"), "not_kept", { note: "hours" }),
  ] },
  { id: "extras", part: "7 to 11", label: t("Credit, statement and support", "क्रेडिट, स्टेटमेंट और सहायता", "Credit, statement aur sahayata"), documents: ["statement_of_purpose", "recommendation_letters"], fields: [
    f("statement", t("Why this course (your own words)", "यह कोर्स क्यों (आपके अपने शब्द)", "Yeh course kyon (aapke apne shabd)"), "draft", { from: "why_course", check: true, note: "statement" }),
    f("credit", t("Credit for earlier study", "पहले की पढ़ाई का क्रेडिट", "Pehle ki padhai ka credit"), "yours", { note: "optional" }),
    f("sponsor", t("Sponsorship and access support", "प्रायोजन और सहायता", "Sponsorship aur sahayata"), "yours", { note: "optional" }),
  ] },
  { id: "declarations", part: "12 to 15", label: t("Source, history and declarations", "स्रोत, इतिहास और घोषणाएँ", "Source, history aur declarations"), documents: [], fields: [
    f("heard", t("How you heard about UTS", "UTS के बारे में कैसे पता चला", "UTS ke baare mein kaise pata chala"), "yours"),
    f("refusals", t("Earlier refusals", "पहले के इनकार", "Pehle ke inkaar"), "yours"),
    f("declaration", t("Declarations", "घोषणाएँ", "Declarations"), "yours"),
    f("signature", t("Signature and date", "हस्ताक्षर और तारीख़", "Signature aur tarikh"), "yours"),
    f("payment", t("Payment", "भुगतान", "Bhugtaan"), "yours"),
    f("agent", t("Agent or representative", "एजेंट या प्रतिनिधि", "Agent ya representative"), "yours"),
    f("office", t("For office use", "दफ़्तर के उपयोग के लिए", "Daftar ke upyog ke liye"), "office"),
  ] },
]);

export type UtsStatus = "filled" | "check" | "missing" | "yours" | "office";
/** Why a draft is not read against this form. `no_target` = no course and no university on it yet. */
export const UTS_BLOCKS = ["no_target", "other_course", "wrong_course_code", "wrong_intake"] as const;
export type UtsBlock = (typeof UTS_BLOCKS)[number];

const L3Schema = z.object({ en: z.string(), hi: z.string(), "hi-Latn": z.string() }).strict();
const FormInfo = z.object({ id: z.string(), version: z.string(), versionDate: z.string(), checkedOn: z.string(), course: z.string(), courseCode: z.string(), intake: z.string(), formUrl: z.string().url(), courseUrl: z.string().url(), guidanceUrl: z.string().url() }).strict();
export const UtsFieldSchema = z.object({
  id: z.string(), label: L3Schema, status: z.enum(["filled", "check", "missing", "yours", "office"]),
  value: z.string().max(2000).optional(), from: z.enum(["profile", "chat", "sheet"]).optional(), note: L3Schema.optional(),
}).strict();
export const UtsViewSchema = z.discriminatedUnion("mapped", [
  z.object({ mapped: z.literal(false), reason: z.enum(UTS_BLOCKS), form: FormInfo }).strict(),
  z.object({
    mapped: z.literal(true), form: FormInfo,
    sections: z.array(z.object({
      id: z.string(), part: z.string(), label: L3Schema, fields: z.array(UtsFieldSchema),
      documents: z.array(z.object({ name: z.string(), status: z.enum(["ready", "missing", "not_marked"]) }).strict()),
    }).strict()),
    counts: z.object({ total: z.number().int(), filled: z.number().int(), needYou: z.number().int(), missing: z.number().int(), check: z.number().int(), yours: z.number().int() }).strict(),
  }).strict(),
]);
export type UtsView = z.infer<typeof UtsViewSchema>;

const words = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const CODE_RE = /\bc\d{5}\b/i;
/** The programme is this one only when the whole text, minus its code, is its name. "Master of Information Technology Management" is another course. */
function isThisCourse(value: string): boolean {
  return words(value.replace(/\(?\bc\d{5}\b\)?/gi, "").replace(/\buts\b/gi, "").replace(/\buniversity of technology,? sydney\b/gi, "")) === "master of information technology"
    || (CODE_RE.exec(value)?.[0].toUpperCase() === UTS_FORM.courseCode && words(value.replace(CODE_RE, "")) === "");
}
const isUts = (value: string): boolean => /\buts\b|\buniversity of technology,? sydney\b/i.test(value);
/** Spring at UTS is July. Another season or month beside it, or another year, is another intake. */
function isThisIntake(value: string): boolean {
  return /\b(?:spring|july|jul)\b/i.test(value) && /\b2027\b/.test(value) && !/\b(?:autumn|fall|winter|summer|feb(?:ruary)?|mar(?:ch)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?)\b/i.test(value) && !/\b20(?!27\b)\d\d\b/.test(value);
}

export interface UtsDraftInput {
  lines: readonly { key: DraftKey; value: string; from: DraftOrigin }[];
  documents: readonly { name: DraftDocumentName; status: "ready" | "missing" }[];
}
const FROM = { saved: "profile", chat: "chat", typed: "sheet" } as const;

/**
 * The draft read against the UTS form. Pure. A draft for another course, university or intake is not reused: only the reason comes back. Citizenship, visa, test components, work hours
 * and every declaration are never filled, whatever the draft or the profile holds. A value is shown as the student gave it; nothing is converted, summed or compared with a cut-off.
 * The profile reaches the form only through the draft ("saved" lines are details the student confirmed before), so no other profile fact is read here.
 */
export function mapUtsForm(draft: UtsDraftInput): UtsView {
  const form = { ...UTS_FORM };
  const line = (key: DraftKey) => draft.lines.find((l) => l.key === key && l.value.trim() !== "");
  const course = line("course"), university = line("university"), intake = line("intake");
  if (!course && !university) return { mapped: false, reason: "no_target", form };
  if (university && !isUts(university.value) || course && !isThisCourse(course.value)) {
    const code = course && CODE_RE.exec(course.value)?.[0].toUpperCase();
    if (code !== undefined && code !== UTS_FORM.courseCode && words(course!.value.replace(CODE_RE, "")) === "master of information technology") return { mapped: false, reason: "wrong_course_code", form };
    return { mapped: false, reason: "other_course", form };
  }
  if (course && CODE_RE.test(course.value) && CODE_RE.exec(course.value)![0].toUpperCase() !== UTS_FORM.courseCode) return { mapped: false, reason: "wrong_course_code", form };
  if (intake && !isThisIntake(intake.value)) return { mapped: false, reason: "wrong_intake", form };
  const sections = UTS_SECTIONS.map((s) => ({
    id: s.id, part: s.part, label: s.label,
    fields: s.fields.map((d) => {
      const src = d.from === undefined ? undefined : line(d.from);
      const canned = d.kind === "fixed" && src ? (d.id === "course" ? `${UTS_FORM.course} (${UTS_FORM.courseCode})` : UTS_FORM.intake) : undefined;
      const status: UtsStatus = d.kind === "office" ? "office" : d.kind === "yours" || d.kind === "not_kept" ? "yours" : !src ? "missing" : d.check ? "check" : "filled";
      const note = d.note ? NOTES[d.note] : d.kind === "office" ? NOTES.office : d.kind === "yours" ? NOTES.yours : d.kind === "not_kept" ? NOTES.not_kept : status === "check" ? NOTES.check : status === "missing" ? NOTES.empty : undefined;
      return { id: d.id, label: d.label, status, ...(src ? { value: canned ?? src.value, from: FROM[src.from] } : {}), ...(note ? { note } : {}) };
    }),
    documents: s.documents.map((name) => ({ name, status: draft.documents.find((x) => x.name === name)?.status ?? "not_marked" as const })),
  }));
  const all = sections.flatMap((s) => s.fields).filter((x) => x.status !== "office");
  const n = (st: UtsStatus): number => all.filter((x) => x.status === st).length;
  const counts = { total: all.length, filled: n("filled") + n("check"), needYou: n("check") + n("yours") + n("missing"), missing: n("missing"), check: n("check"), yours: n("yours") };
  return { mapped: true, form, sections, counts };
}

/** The text of one section for copying into the real form: "label: value" for each field the draft filled. Nothing the student has to answer is in it. */
export function utsSectionText(section: { fields: readonly { label: L3; status: string; value?: string }[] }, lang: keyof L3): string {
  return section.fields.filter((x) => (x.status === "filled" || x.status === "check") && x.value !== undefined).map((x) => `${x.label[lang]}: ${x.value}`).join("\n");
}
