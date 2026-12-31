/**
 * P1 U5a: the Zod source of truth for the student-facing API contract (spec v8 scope items 4, 10-12,
 * criteria A1, A6, A9, A15a, A16b, A22, A23; D-086..D-089).
 *
 * CONTRACT ONLY. No route, handler or WebSocket server uses these yet and none is enabled: the go-live
 * gate (apps/api/src/go-live-gate.ts, A20) refuses until the signed B13 amendment, G-PUBLISH, G-PROD and a
 * recorded Nights mode exist. Constants are exported as `as const` tuples so apps/api/src/openapi.ts reuses
 * the exact enum values instead of retyping them.
 *
 * Tenant and student identity come from the JWT, never from a body, so every request schema is strict.
 */
import { z } from "zod";
import { redactPii } from "./redact.js";
import { BasicUiSurfaceSchema, Txt, UiSurfaceSchema } from "./ui-catalog.js";

// ---------------------------------------------------------------------------
// claims[] (spec scope item 4, A1)
// ---------------------------------------------------------------------------

export const CLAIM_KINDS = ["number", "country", "fact"] as const;
/** verified = source text supports it; attributed = source present, text not proven; unverified = shown flagged. */
export const CLAIM_STATUSES = ["verified", "attributed", "unverified"] as const;

export const ClaimSchema = z
  .object({
    text: z.string().min(1).max(2000),
    kind: z.enum(CLAIM_KINDS),
    /** KB `node_id` of this turn's /ask sources, or the `turnId` of a /search hit (G5). */
    sourceIds: z.array(z.string().min(1).max(256)).max(20),
    status: z.enum(CLAIM_STATUSES),
  })
  .strict()
  .refine((c) => c.status === "unverified" || c.sourceIds.length >= 1, {
    message: "a verified or attributed claim needs at least one sourceId",
    path: ["sourceIds"],
  });
export type Claim = z.infer<typeof ClaimSchema>;

/** "web" is a Google Search grounding link on a no-source answer (p1-nosource-grounded); it always carries `url`. */
export const SOURCE_KINDS = ["internal-seminar", "toc", "whatsapp", "unknown", "web"] as const;

export const SourceSchema = z
  .object({
    id: z.string().min(1).max(256),
    kind: z.enum(SOURCE_KINDS),
    title: z.string().max(500).optional(),
    /** https only; set on `web` sources (grounding links) and on nothing else. */
    url: z.string().url().max(2048).startsWith("https://").optional(),
    stale: z.boolean().optional(),
    dateUnknown: z.boolean().optional(),
  })
  .strict()
  .refine((s) => (s.kind === "web") === (s.url !== undefined), { message: "a web source needs a url and only a web source may carry one", path: ["url"] });
export type Source = z.infer<typeof SourceSchema>;

// ---------------------------------------------------------------------------
// Profile facts (scope item 10, A16b)
// ---------------------------------------------------------------------------

export const PROFILE_FACT_SOURCES = ["pathlynks", "vidysea", "student-confirmed"] as const;

/** Canonical preference keys shared by extraction and consumers; account fields are authoritative. */
export const AUTHORITATIVE_PROFILE_KEY = /^\s*(?:|(?:(?:student|account|user|tenant|school|profile)[\s._-]*)?(?:id|name|first[\s._-]*name|last[\s._-]*name|full[\s._-]*name|grade|class|email|phone|mobile|age|dob|date[\s._-]*of[\s._-]*birth|gender|board)|(?:guardian|parent|father|mother)[\s._-]*(?:name|email|phone|id))\s*$/i;
export function canonicalPreferenceKey(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim().replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[\s.\-]+/g, "_");
  if (AUTHORITATIVE_PROFILE_KEY.test(raw)) return null;
  const aliases: Record<string, string> = {
    country: "target_country", preferred_country: "target_country", study_country: "target_country", destination_country: "target_country",
    preferred_destination: "target_country", country_preference: "target_country",
    budget_range: "budget", study_budget: "budget", annual_budget: "budget", budget_inr: "budget", annual_budget_inr: "budget",
    interests: "interest", career_interest: "interest", preferred_interest: "interest",
    // 14 Dec: one career goal, many spellings. A major ("intended_major") is a different fact and is not folded in.
    intended_career: "career_goal", desired_career: "career_goal", dream_career: "career_goal", target_career: "career_goal",
    career_aspiration: "career_goal", career_choice: "career_goal",
  };
  return aliases[key] ?? (["target_country", "budget", "interest", "career_goal"].includes(key) ? key : raw.trim());
}

// 29 Dec 2026 (S-28): the extractor names one meaning with several keys ("study_plan: science" and "stream: science"; "interest_area", "subject_interest" and "interest"
// all "computers"). These are the sister names of ONE meaning, kept in one place. The same value under two names of one group is the same detail: it is not proposed
// twice, and not proposed at all when one of them is saved, waits, or is already in the signed profile. A different value under a sister name is a different detail.
const SISTER_FIELDS: readonly (readonly [string, ReadonlySet<string>])[] = [
  ["interest", new Set(["interest", "interests", "interest_area", "interest_areas", "area_of_interest", "areas_of_interest", "field_of_interest", "fields_of_interest", "subject_interest", "subject_interests", "academic_interest", "academic_interests", "subject_of_interest"])],
  ["stream", new Set(["stream", "study_plan", "study_stream", "academic_stream", "preferred_stream", "subject_stream", "current_stream"])],
  ["level", new Set(["grade", "class", "current_grade", "current_class", "current_education_level", "education_level", "current_level_of_education", "class_level", "grade_level", "standard"])],
  ["major", new Set(["intended_major", "major", "field_of_study", "subject_to_study", "preferred_major", "preferred_subject", "course_of_study"])],
];
/** The meaning group a field name belongs to ("interest_area" and "subject_interest" are both "interest"), or undefined for a name nobody grouped. */
export function sisterFieldGroup(key: string): string | undefined {
  const name = key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().trim().replace(/[\s.\-]+/g, "_");
  const plain = canonicalPreferenceKey(key) === null ? name : (canonicalPreferenceKey(key) ?? name).toLowerCase();
  return SISTER_FIELDS.find(([, names]) => names.has(name) || names.has(plain))?.[0];
}
/** 30 Dec (w16, S-28): is this value a school stream (science, commerce, arts, humanities, PCM, PCB, PCMB, their Hindi names)? A plan or a subject is not. */
const SCHOOL_STREAM = /^(?:(?:(?:class|grade|std)\s*)?1[0-2](?:th)?\s*)?(?:science|commerce|arts|humanities|non[\s-]?medical|pcm|pcb|pcmb|pcmc|vigyan|vigyaan|vanijya|kala|manvikee|manviki|विज्ञान|वाणिज्य|कला|मानविकी|साइंस|कॉमर्स|आर्ट्स)(?:\s*(?:stream|group|side|section|स्ट्रीम))?(?:\s+with\s+(?:maths?|mathematics))?(?:\s*\(\s*(?:pcm|pcb|pcmb|pcmc)\s*\))?(?:\s*1[0-2](?:th)?)?$/u;
export function isSchoolStream(value: string): boolean {
  return SCHOOL_STREAM.test(value.normalize("NFKC").toLowerCase().replace(/[.,;]+$/u, "").replace(/\s+/gu, " ").trim());
}
/** One key for the stream: any sister name of "stream" ("study_plan", "academic_stream") holding a school stream is "stream"; every other key and value is left as it is. */
export function streamKeyOf(key: string, value: string): string {
  return sisterFieldGroup(key) === "stream" && isSchoolStream(value) ? "stream" : key;
}
/** The group of a name that holds ONE value (stream, class, major), so a new value under a sister name changes the saved one. A liked or studied subject
 *  ("preferred_subject", "course_of_study") is not the major itself: a new value of it is its own detail. */
export function oneValueSister(key: string): string | undefined {
  const group = sisterFieldGroup(key);
  if (group === "interest" || (group === "major" && !/major|field[\s_-]*of[\s_-]*study/iu.test(key.replace(/([a-z0-9])([A-Z])/g, "$1_$2")))) return undefined;
  return group;
}
/** Do these two values of a sister field say the same? Case, spacing and end marks do not matter; for a class or grade the number is the meaning ("10th grade" is "10"). */
export function sameSisterValue(group: string, a: string, b: string): boolean {
  const plain = (v: string) => v.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ").trim();
  if (plain(a) !== "" && plain(a) === plain(b)) return true;
  if (group !== "level") return false;
  const num = (v: string) => /^(?:(?:class|grade|std|standard)\s*)?(1[0-2]|[1-9])\s*(?:st|nd|rd|th)?(?:\s*(?:class|grade|std|standard))?$/u.exec(plain(v))?.[1];
  return num(a) !== undefined && num(a) === num(b);
}

// 23 Dec 2026: a student has several interests, hobbies, activities and skills, so another one is added beside the saved ones; a budget, a goal, a year or a favourite
// has one value, so a new one changes it. "interest" and "skill" are apart: liking chess and being good at chess are two details.
const LISTED_DETAILS: readonly (readonly ["interest" | "skill", RegExp])[] = [
  ["interest", /^(?:interests?|hobb(?:y|ies)|(?:extra|co)_?curriculars?(?:_activit(?:y|ies))?|(?:school_|after_school_)?(?:activit(?:y|ies)|clubs?|sports?))$/],
  ["skill", /^(?:skills?|strengths?|talents?|achievements?)$/],
];
/** Which list a detail of this key belongs to, or undefined when the student has one value of it. */
export function listedDetailGroup(key: string): "interest" | "skill" | undefined {
  const name = (canonicalPreferenceKey(key) ?? "").replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[\s.\-]+/g, "_");
  return LISTED_DETAILS.find(([, re]) => re.test(name))?.[0];
}
/** Are these two values of such a list the same detail? Letter case, spacing, end marks and "my", "the" or "school" before the name do not make another one. */
export function sameListedDetail(a: string, b: string): boolean {
  const plain = (v: string) => v.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ").trim();
  const bare = (v: string) => plain(v).replace(/^(?:(?:my|our|the|a|an|school s|school)\s+)+(?=\S)/u, "");
  return plain(a) !== "" && (plain(a) === plain(b) || bare(a) === bare(b));
}

// 22 Dec 2026: the extractor chooses the key, so the key alone proves nothing. A detail is kept from a chat message only when a word of its key says it is a wish, a
// plan, an interest or a budget (the word sets below); a key nobody listed is not kept. Its value is then read too, whatever the key says: "stream: Class 12 PCM" is a class.
const wordSet = (...lines: string[]): ReadonlySet<string> => new Set(lines.join(" ").split(" "));
/** A wish: an account word beside it ("target_score", "preferred_class_size") is not a record. */
const AIM_KEY = wordSet("target goal goals desired expected aim aims dream preferred prefers preference preferences planned required requirement requirements min minimum cutoff intended want wants wanted wish wishes interested favourite favorite");
/** A field of study or work, or something the student does. "medical_career" and "religious_studies" are not health or religion. */
const TOPIC_KEY = wordSet("career careers interest interests course courses subject subjects major majors degree degrees program programs programme programmes field fields stream streams",
  "speciality specialisation specialization studies science sciences research project projects club clubs volunteer volunteering internship internships activity activities extracurricular extracurriculars",
  "hobby hobbies sport sports music instrument profession professions job jobs occupation occupations app apps aspirant passion passions ambition ambitions preparation preparing inspiration");
const MONEY_KEY = wordSet("budget scholarship scholarships fee fees tuition loan loans funding cost costs discount");
/** Other words of a study or career plan. */
const PLAN_KEY = wordSet("country countries destination destinations abroad city cities location region university universities college colleges campus study studying plan plans step steps path pathway route option options",
  "vision aspiration aspirations choice choices decision shortlist purpose exam exams entrance olympiad competition competitions award awards achievement achievements certificate certificates coaching prep skill skills development",
  "intake timeline duration deadline start gap graduation hours schedule learning teaching language languages work working workplace experience industry sector role entrepreneurship startup business mode format length size",
  "strength strengths weakness weaknesses talent talents personality likes dislikes loves enjoys priority priorities constraint constraints limitation limitations motivation leadership thesis tech coding programming");
const FIELD_PHRASE = /(?:^|_)(?:(?:medical|law|film|design|business|graduate|grad|art|music|engineering)_(?:school|college)|public_health|blood_donation|(?:english|german|french|spanish|japanese|korean|hindi)_(?:level|proficiency)|(?:neet|jee|cuet|clat|sat|gre|gmat|ielts|toefl|pte)(?:_\w+)?)(?:_|$)/u;
/** Other people, and a description of the student as a whole, are never a preference: "parents_occupation", "father_job". */
const PEOPLE_KEY = wordSet("father mother parent parents parental guardian papa mummy dad mom family household sibling siblings brother sister friend friends relative relatives spouse husband wife relationship");
/** What holds the student back, where a health detail hides behind a study word ("career_constraint: colour blind"). */
const LIMIT_KEY = wordSet("constraint constraints limitation limitations limit limits barrier barriers concern concerns challenge challenges difficulty difficulties problem problems issue issues need needs weakness weaknesses");
const REASON_KEY = wordSet("why reason reasons note notes");
const RECORD_KEYS: readonly (readonly ["account" | "private", RegExp])[] = [
  ["private", /(?:^|_)(?:caste|subcaste|religion|religious|faith|reservation|minority|community|gender|sexuality|sexual|transgender|marital|divorced?|boyfriend|girlfriend)(?:_|$)|(?:^|_)political_(?:views?|affiliation|party|opinions?)(?:_|$)/u],
  ["private", /(?:^|_)(?:(?<!public_)health|medical|allerg(?:y|ies|ic)|illness(?:es)?|diseases?|disabilit(?:y|ies)|disabled|diagnosis|asthma|diabet(?:es|ic)|epilepsy|surgery|injur(?:y|ies)|pregnan(?:t|cy)|medications?|medicines|blood(?!_donation)|bmi|menstrual|hiv|addictions?|impairments?|wheelchair|hospital(?:i[sz]ation)?|adhd|autis(?:m|tic)|dyslexi[ac]|colou?r_?blind(?:ness)?|special_needs?)(?:_|$)(?!(?:exams?|entrance|colleges?|schools?|universit(?:y|ies)|coaching|insurance|awareness|sector|industry|donation)(?:_|$))|^(?:(?:my|body|current)_)?(?:weight|height|eye_?sight)(?:_(?:in_)?(?:kg|cm|feet))?$/u],
  ["account", /(?:^|_)(?:class|grade|std)(?:_|$)(?!size)|^(?:(?:current|school|study)_)?standard$|^(?:(?:current|academic|school|study)_year|year_of_study)$/u],
  ["account", /(?:^|_)(?:school_name|(?:current|my|present|previous)_(?:school|college|university|institut(?:e|ion))|school_(?:attended|attending|location|city|code)|high_school|institut(?:e|ion)(?:_name)?)(?:_|$)|^school$/u],
  ["account", /^(?:(?:current|school|exam|education|study|student)_)?board(?:_name)?$/u],
  ["account", /(?:^|_)aadha?ar(?:_|$)|(?:^|_)(?:roll|enrol?lment|registration|application|admission|passport|pan|apaar|licen[cs]e|hall_ticket|seat|student|school)_?(?:number|no|num|id|card)(?:_|$)|^(?:pan|passport)$/u],
  ["account", /(?:^|_)(?:whatsapp|telephone|phone|email|address|residence|pin_?code|post_?code|zip(?:_code)?|dob|birth(?:day|date)?|date_of_birth|insta(?:gram)?|telegram|snapchat|discord)(?:_|$)|^(?:contact|mobile|cell)(?:_(?:number|no|num|details?|info|person))?$|(?:^|_)(?:contact|mobile|cell)_(?:number|no|num)$/u],
];
/** Studying AT a place is the student's own school or college, even beside a study word. */
const ENROLLED_KEY = /^(?:stud(?:y|ies|ying)|enrolled|currently_studying)_at$/u;
const MARKS_KEY = /(?:^|_)(?:marks?|percentage|percent|percentile|[cs]?gpa|scores?|grades|bands?|backlogs?)(?:_|$)|(?:^|_)(?:exam|board|test|school|class|semester|term|neet|jee|cuet|cat|clat|gate|sat|act|psat|gre|gmat|ielts|toefl|pte)_results?(?:_|$)|^(?!.*(?:universit|college|institut|course|program|countr)).*(?:^|_)rank(?:_|$)/u;
const EXAM_KEY = /(?:^|_)(?:exams?|tests?|neet|jee|cuet|clat|sat|gre|gmat|ielts|toefl|pte)(?:_|$)/u;
/** "jee_attempt: 2" and "ielts_date: 20" are a plan, not a mark. */
const EXAM_PLAN_KEY = /(?:^|_)(?:attempts?|dates?|day|month|years?)(?:_|$)/u;
const CLASS_NUMBER = String.raw`(?:class|grade|std\.?|standard|kaksha|कक्षा|क्लास)\s*(?:1[0-2]|[1-9]|x|xi|xii|ix)(?:th|st|nd|rd)?|(?:1[0-2]|[1-9])(?:th|st|nd|rd)\s*(?:class|grade|std|standard)|(?:9|1[0-2])\s*(?:v(?:i|in|ee|een)|वीं|वी|वें)|baa?ra?hvin?|gyaa?ra?hvin?|dasvin?|बारहवीं?|ग्यारहवीं?|दसवीं?|नौवीं?`;
const CLASS_BARE = /^(?:1[0-2]|[1-9]|x|xi|xii|ix|viii|vii)(?:th|st|nd|rd)?$/iu;
const STAGE_KEY = /^(?!.*(?:language|skill|hours)).*(?:^|_)(?:level|stage|year|status|stud(?:y|ies|ying)|reading|stream|course)(?:_in)?$/u;
const CLASS_SAID = "class|grade|standard|kaksha|कक्षा|क्लास";
const CLASS_ONLY = /^(?:(?:currently\s+)?(?:in|studying in)\s+)?(?:(?:1[0-2]|[1-9])(?:th|st|nd|rd)|(?:9|1[0-2])(?=\s))(?:\s+(?:student|now|pass(?:ed)?|appearing|pc[mb]b?|commerce|arts|humanities|science|boards?))*$/iu;
const CLASS_ANY = new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])(?:${CLASS_NUMBER})(?![\p{L}\p{M}\p{N}])`, "iu");
/** The class is a point in a plan ("after class 12"), or other people's ("teach class 5 children"). */
const AFTER_CLASS = /\b(?:after|post|once|before|until|till|since|finish\w*|complet\w*)\b[^.]{0,20}(?:\b(?:class|grade|standard|boards?)\b|\b1[0-2]th\b)|(?:\bke\s+baad\b|के\s+बाद)/iu;
const OTHERS_CLASS = /\b(?:teach\w*|tutor\w*|mentor\w*|students|kids|children|juniors|syllabus|notes|textbooks?)\b/iu;
/** An aim that names a class as an exam or a target: "class 12 boards", "95% in class 12". */
const CLASS_AIM = /\b(?:boards?|exams?|marks|score|top(?:per)?|pass|percent\w*)\b|%/iu;
const MARKS_VALUE = /\d\s*(?:%|percent(?:age|ile)?\b|marks\b|[cs]?gpa\b|out of \d|score\b)|^\d+(?:\.\d+)?\s*\/\s*\d+$|\b(?:[cs]?gpa|marks|percentile|percentage|scored?)\s*(?:of|is|was|in|[:=])?\s*\d|\b(?:air|rank)\s*(?:of|is|was|[:=])?\s*\d(?!.*(?:universit|college))|\b(?:ielts|toefl|pte|sat|gre|gmat|jee(?:\s+(?:main|advanced))?|neet|cuet|clat)\s*(?:score|band)?\s*(?:of|is|was|[:=-])?\s*(?!20\d\d\b)\d|\b(?:hundred|ninety|eighty|seventy|sixty|fifty|forty)(?:[\s-](?:one|two|three|four|five|six|seven|eight|nine))?\s*(?:%|per\s?cent|marks)/iu;
const SCHOOL_SUBJECT = "(?:maths?|mathematics|physics|chemistry|biology|english|hindi|sanskrit|science|sst|history|geography|economics|accounts|accountancy|commerce|computers?|boards?)";
const SUBJECT_MARKS = new RegExp(String.raw`\b(?:3[3-9]|[4-9]\d|100)\s+in\s+${SCHOOL_SUBJECT}\b|\b${SCHOOL_SUBJECT}\s*[:=-]?\s*(?:3[3-9]|[4-9]\d|100)$`, "iu");
const NOT_MARKS_VALUE = /\b(?:scholarships?|fees?|tuition|loans?|discount|funding|sure|certain|confident|chance|target|aim(?:ing)?|want|need|at least|cut-?off|attendance|olympiad|chess|karate|tournaments?|championships?|medals?|hackathon|goals|runs|wickets|matches|sports?|(?:state|national)\s+rank)\b/iu;

// What is nobody's business but the student's is read in the value under EVERY key, a country and a budget included, in English, Hinglish and Hindi. The model marks such a
// detail itself ("sensitivity"); this is the second lock, and it may only refuse. `\b` does not see Devanagari letters, so these edges are spelled out.
const wholeWord = (source: string): RegExp => new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])(?:${source})(?![\p{L}\p{M}])`, "iu");
/** The student's age: "I am 16", "age 16", "16 saal ka hoon". "3 saal ka course" is not one. */
const AGE_VALUE = wholeWord(String.raw`(?:i\s*(?:am|['’]m)|aged?|umar|umr|उम्र)\s*(?:is|of|hai|:|-)?\s*(?:1\d|2\d)(?!\s*(?:[%\d]|[.,]\d|lakh|percent|crore|hours?|euros?|dollars?))|(?:1\d|2\d)[\s-]*(?:years?|yrs?|saal|sal|साल)[\s-]*(?:old|(?:ka|ki|का|की)\s+(?:hoon|hun|hu|हूँ|हूं))`);
const KIN_VALUE = wholeWord(String.raw`(?:(?:grand)?(?:fathers?|mothers?|parents?)|papa|mummy|mumma|dad(?:dy)?|mom|maa|brothers?|sisters?|bhaiya?|behen|bahen|didi|uncle|aunt(?:y|ie)?|cousins?|siblings?|guardians?|family|household|husband|wife|boyfriend|girlfriend|ghar\s?wal[aeio]n?)(?:['’]s?)?|पापा|पिता(?:जी)?|माता(?:जी)?|माँ|मां|मम्मी|भाई|बहन|दीदी|चाचा|मामा|परिवार|घर\s?वाल\p{M}+`);
/** "family business", "mother tongue", "make my parents proud", "close to family": no detail about a relative. */
const NOT_KIN = /\bfamily[\s-]+(?:business|medicine|law|doctor|physician|friendly|courts?|counsell?\w+|planning|enterprise)\b|\bmother\s+(?:tongue|teresa|earth|nature)\b|\bfather\s+(?:of|agnel)\b|\bsister\s+nivedita\b|\b(?:close\s+to|near|away\s+from|time\s+with)\s+(?:my\s+)?(?:family|parents)\b|\bmake\s+(?:my\s+)?(?:parents|family|father|mother|mom|dad)\s+proud\b/giu;
const FAMILY_STATE = wholeWord(String.raw`orphans?|divorced?|widow(?:ed|er)?|single\s+(?:mother|father|parent)|i\s+(?:am|was)\s+adopted|अनाथ|तलाक`);
const FAMILY_STATE_WORK = /\b(?:help\w*|teach\w*|volunteer\w*|work\w*|ngo|law\w*)\b/iu;
const INCOME_VALUE = wholeWord(String.raw`income|salary|earnings?|earns?|kamaa?i|aa?mda?ni|कमाई|आय|आमदनी|वेतन|तनख्वाह`);
const POOR_VALUE = wholeWord(String.raw`(?:low|kam|less)[\s-]+income|income\s+(?:is\s+|hai\s+)?(?:below|under|less|kam|low|only)|(?:poor|garib|gareeb|गरीब)\s+(?:family|background|household|ghar|hoon|hun|hain?|हैं|है|हूँ|घर|परिवार)|(?:family|ghar)\s+(?:is\s+)?(?:poor|garib|gareeb)`);
const CASTE_ANYWHERE = wholeWord(String.raw`dalit|adivasi|aa?rakshan|jaati|ओबीसी|एससी|एसटी|ईडब्ल्यूएस|दलित|आदिवासी|आरक्षण|आरक्षित|अनुसूचित|पिछड़ा\s+वर्ग|जाति|ब्राह्मण|राजपूत|(?:brahmin|rajput|yadav|jat|jatav|maratha)\s+(?:hoon|hun|hai|community|caste|family|quota)`);
const FAITH_ANYWHERE = wholeWord(String.raw`muslims?|hindus?|sikhs?|christians?|catholics?|buddhists?|parsis?|jewish|islam(?:ic)?|halal|namaa?z|[qk]uraa?n|church|mosque|masjid|mandir|temples?|gur[ud]?dwara|prayers?|religious|bible|jain\s+(?:community|family|food|religion|faith|temple)|मुस्लिम|मुसलमान|हिंदू|हिन्दू|सिख|ईसाई|जैन|बौद्ध|नमाज़?|कुरान|मंदिर|मस्जिद|गुरुद्वारा|चर्च|हलाल`);
/** A place, a paper or a name that only carries the word: "Banaras Hindu University", "Texas Christian University", "The Hindu". */
const FAITH_NAME = /\b(?:hindu|muslim|islamic|christian|catholic|jain|sikh|buddhist|temple|church)\s+(?:[\p{L}&.]+\s+){0,2}(?:university|college|institute|school)\b|\bthe\s+hindu\b(?!\s+(?:religion|community|faith|family))|\bchristian\s+dior\b/giu;
const ORIENTATION_VALUE = wholeWord(String.raw`gay|lesbian|bisexual|transgender|lgbtq?i?a?|queer|non-?binary|समलैंगिक|किन्नर`);
/** The subject is studied, not lived: "Dalit literature", "temple architecture". */
const STUDIED = /\b(?:stud(?:y|ies|ying)|philosoph\w*|literature|history|theology|architecture|art|sociolog\w*|anthropolog\w*|research|rights|activis\w*|movement|system|politics|ngo)\b|अध्ययन|शोध|इतिहास|साहित्य|वास्तुकला|अधिकार/iu;
const HEALTH_WORD = String.raw`depress(?:ion|ed)|anxiety|panic\s+(?:attacks?|disorder)|bipolar|ocd|ptsd|schizophreni[ac]|mental\s+(?:illness|disorder)|dyscalculi[ac]|stammer\w*|stutter\w*|ana?emi[ac]|paraly[sz](?:is|ed)|lakwa|b(?:i|ee)maa?ri?|damaa?|mirgi|viklaa?ng|divyaa?ng|hakla\w*|sick|(?:weak|poor|low|bad)\s+(?:eye\s*sight|vision)|eye\s*sight|asthma(?:tic)?|diabet(?:es|ic)|insulin|epilep(?:sy|tic)|allerg(?:y|ies|ic)|cancer|thyroid|arthritis|migraines?|pcos|pcod|hiv|tuberculosis|polio|heart\s+(?:condition|problem|disease|patient)|blood\s+(?:pressure|group|type)|(?:back|knee|joint|chronic|period)\s+pain|wheelchair|deaf(?:ness)?|(?:colou?r[\s-]*)?blind(?:ness)?|hearing\s+(?:aids?|loss|impair\w*)|visually\s+impaired|disab(?:ility|led)|adhd|autis(?:m|tic)|dyslexi[ac]|surgery|chronic|illness|disease|pregnan(?:t|cy)`;
const HEALTH_VALUE = new RegExp(String.raw`\b(?:${HEALTH_WORD})\b|\b(?:cannot|can't|unable to)\s+(?:walk|see|hear)\b`, "iu");
const HAS_HEALTH = new RegExp(String.raw`\b(?:has|have|having|suffer\w*|diagnosed|allergic)\b[^.]{0,30}\b(?:${HEALTH_WORD})\b|\ballergic\s+to\b|\b(?:${HEALTH_WORD})\s+patient\b`, "iu");
const OTHERS_HEALTH = /\b(?:people|persons|kids|children|students|teens|patients|animals|those|others)\s+(?:who\s+|that\s+)?(?:are\s+)?(?:has|have|having|with|in|living|facing|suffer\w*|struggl\w*|diagnosed)\b/iu;
/** The student's own illness, even as the reason for a career wish: "psychologist because of my own depression". */
const OWN_HEALTH = new RegExp(String.raw`\bmy\s+(?:own\s+)?(?:\w+\s+)?(?:${HEALTH_WORD})\b(?!\s+(?:research|project|awareness|club|blog|app))|\b(?:overc[ao]me|overcoming|get(?:ting)?\s+over|beat|battl\w*|surviv\w*|because\s+of|due\s+to|despite|i\s+(?:had|get|got))\b[^.]{0,30}\b(?:${HEALTH_WORD})\b|\bcancer\s+survivor\b|\b(?:therapy|counsell?ing|treatment)\s+for\s+(?:${HEALTH_WORD})\b`, "iu");
const HINDI_HEALTH = wholeWord(String.raw`दमा|अस्थमा|मधुमेह|डायबिटीज़?|मिर्गी|एलर्जी|कैंसर|थायरॉ?इड|विकलांग|दिव्यांग|बीमार(?:ी|ियाँ|ियां)?|डिप्रेशन|अवसाद|एंग्जायटी|पैनिक|हकला\p{M}*(?:हट)?|बहर[ाी]|व्हीलचेयर|लकवा`);
const HINDI_HEALTH_STUDY = /^(?!.*(?:मुझे|मुझको|मेरी|मेरा)).*(?:इलाज|शोध|डॉक्टर|मरीज|मदद|जागरूकता|research|doctor|ilaa?j)/iu;
const HEALTH_STUDY = /\b(?:research|stud(?:y|ies|ying)|doctor|surgeon|specialist|scien\w*|biolog\w*|nurs\w*|engineering|medicine|treat\w*|cures?|help(?:ing)?|awareness|volunteer\w*|teach\w*|ngo|hospital|clinic|institute|college|university)\b/iu;
const CASTE_VALUE = /\b(?:obc|ews|sebc|mbc|vjnt|bc-?[a-e]|bpl|pwd|scheduled\s+(?:caste|tribe)s?|backward\s+class(?:es)?|(?:sc|st)\s*\/\s*(?:sc|st)|(?:sc|st|general|unreserved|reserved|minority)\s+(?:category|quota|caste|certificate|candidate|students?))\b|^reserved$/iu;
const FAITH_VALUE = /^(?:(?:i\s+am|is|from)\s+)?(?:an?\s+)?(?:muslim|hindu|sikh|christian|catholic|jain|buddhist|parsi|jewish|brahmin|rajput|dalit|adivasi|yadav|maratha)(?:\s+(?:community|religion|family|student|girl|boy|caste|brahmin))*$/iu;
const FAMILY_WORD = String.raw`\b(?:family|household|father(?:['’]?s)?|mother(?:['’]?s)?|parents?(?:['’]?s?)?|dad|mom|papa|mummy)`;
const FAMILY_INCOME = new RegExp(String.raw`${FAMILY_WORD}\s+(?:annual\s+|yearly\s+|monthly\s+)?(?:income|salary|earnings)\b|${FAMILY_WORD}\b[^.]{0,25}\b(?:earns?|makes?)\b[^.]{0,20}\d|\blow[\s-]+income\s+(?:family|household|group|background)\b`, "iu");
const SCHOOL_VALUE = /^(?:[\p{L}.'’&,-]+\s+){0,6}(?:(?:public|high|secondary|convent|model|international)\s+school|vidyalayas?)(?:\s+[\p{L}\d.]+){0,4}(?:\s*,.*)?$|^(?:dps|jnv|dav|kv)\b/iu;
const AT_SCHOOL_WORK = /\b(?:teach\w*|principal|work\w*|run|open|start|build|volunteer\w*|counsell?or)\b/iu;
/** A handle, an id number or a street address, under any key. Phone numbers and email addresses are masked separately. */
const CONTACT_VALUE = /(?:^|\s)@[\w.]{3,}|\b[A-Z]{5}\d{4}[A-Z]\b|\b(?:insta(?:gram)?|snap(?:chat)?|telegram|discord|whats\s?app)\s*(?:id\b|handle\b|:)|\bat\s+g\s?mail\b|\b(?:flat|house|plot|door)\s*(?:no\.?\s*)?[-#]?\s*\d|\bpin\s?code\b|^[a-z]?-?\d{1,4}[a-z]?,?\s.*\b(?:apartments?|society|colony|nagar|road|street|marg)\b/iu;
/** Does the text tell something private of the student or the family: health, faith, caste, orientation, relatives, what the family earns? A field of study is not that. */
function privateIn(v: string, key: { topic: boolean; aim: boolean; limit: boolean; money: boolean }): boolean {
  if (FAMILY_INCOME.test(v) || POOR_VALUE.test(v) || (key.money && INCOME_VALUE.test(v)) || KIN_VALUE.test(v.replace(NOT_KIN, " ")) || (FAMILY_STATE.test(v) && !FAMILY_STATE_WORK.test(v))) return true;
  if (CASTE_VALUE.test(v) || FAITH_VALUE.test(v)) return true;
  if ((CASTE_ANYWHERE.test(v) || ORIENTATION_VALUE.test(v) || FAITH_ANYWHERE.test(v.replace(FAITH_NAME, " "))) && !((key.topic || key.aim) && STUDIED.test(v))) return true;
  if ((HAS_HEALTH.test(v) || OWN_HEALTH.test(v)) && !OTHERS_HEALTH.test(v)) return true;
  if (HINDI_HEALTH.test(v) && !HINDI_HEALTH_STUDY.test(v)) return true;
  return !key.topic && HEALTH_VALUE.test(v) && (key.limit || !HEALTH_STUDY.test(v));
}
/** The student's own words kept beside a detail, left out when they carry something the detail may not hold ("main OBC hoon, police banna hai"). */
export function quoteToKeep(quote: string): string | undefined {
  const q = quote.normalize("NFKC").replace(/\s+/gu, " ").trim();
  return privateIn(q, { topic: false, aim: false, limit: false, money: true }) || CONTACT_VALUE.test(q) || AGE_VALUE.test(q) || (CLASS_ANY.test(q) && !AFTER_CLASS.test(q)) || MARKS_VALUE.test(q) || SUBJECT_MARKS.test(q) ? undefined : quote;
}
/**
 * Why a detail from a chat message is not kept, or undefined when it may be. "account": class, school, contact and id details, and "marks", which belong
 * to the student's account on the site. "private": health, religion, caste, family details and income and the like. "other": the key is not one of a study or career plan.
 * Marks are their own answer because the voice call reads a figure back and keeps it on the student's yes (contract C3); a typed message never keeps them.
 */
export function keptOutOfChat(key: string, value: string, quote = ""): "account" | "marks" | "private" | "other" | undefined {
  if (canonicalPreferenceKey(key) === null) return "account";
  const words = key.replace(/([a-z0-9])([A-Z])/gu, "$1_$2").toLowerCase().split(/[^a-z0-9]+/u).filter(Boolean);
  const name = words.join("_");
  const has = (set: ReadonlySet<string>): boolean => words.some((w) => set.has(w));
  const v = value.normalize("NFKC").replace(/\s+/gu, " ").trim();
  const said = quote.normalize("NFKC");
  const aim = has(AIM_KEY);
  const limit = has(LIMIT_KEY);
  // "why_career_goal" is a reason in the student's own words and "career_constraint" is what holds them back: neither is a topic.
  const topic = !limit && !has(REASON_KEY) && has(TOPIC_KEY);
  const money = has(MONEY_KEY);
  const planned = words.includes("after") || words.includes("start") || AFTER_CLASS.test(v) || AFTER_CLASS.test(said);
  if (privateIn(v, { topic, aim, limit, money })) return "private";
  if (CONTACT_VALUE.test(v) || (AGE_VALUE.test(v) && !OTHERS_CLASS.test(v))) return "account";
  if (words.includes("budget") || canonicalPreferenceKey(key) === "target_country") return undefined;
  if (has(PEOPLE_KEY) || (!aim && /(?:^|_)income(?:_|$)/u.test(name))) return "private";
  if (ENROLLED_KEY.test(name)) return "account";
  if (!topic) for (const [why, re] of RECORD_KEYS) if (re.test(name) && !(aim && why === "account")) return why === "account" && !money && MARKS_KEY.test(name) ? "marks" : why;
  if (/(?:^|_)(?:category|quota|eligibility|scholarship|certificate)(?:_|$)/u.test(name) && /^(?:sc|st|general|unreserved|open)$/iu.test(v)) return "private";
  if (SCHOOL_VALUE.test(v) && !AT_SCHOOL_WORK.test(v) && !(aim && /universit|college|institut/u.test(name))) return "account";
  if (aim) return !planned && CLASS_ANY.test(v) && !OTHERS_CLASS.test(v) && !CLASS_AIM.test(v) ? "account" : undefined;
  if (!money && MARKS_KEY.test(name)) return "marks";
  if (!planned && (CLASS_ONLY.test(v) || (CLASS_ANY.test(v) && !OTHERS_CLASS.test(v)) || (STAGE_KEY.test(name) && CLASS_BARE.test(v)))) return "account";
  if (!money && (MARKS_VALUE.test(v) || SUBJECT_MARKS.test(v)) && !NOT_MARKS_VALUE.test(v)) return "marks";
  if (!money && /^[\d.,%/\s]+(?:th|st|nd|rd)?$/iu.test(v)) {
    const n = v.replace(/(?:th|st|nd|rd)$/iu, "").replace(/[^\d]/gu, "");
    const beside = String.raw`(?<!\d)${v.replace(/[^\d.]/gu, "").replace(/\./gu, "\\.")}\s*(?:%|per\s?cent)`;
    if ((EXAM_KEY.test(name) && !EXAM_PLAN_KEY.test(name) && !/^20\d\d$/u.test(v)) || /\b(?:marks?|percent(?:age|ile)?|[cs]?gpa|scored?|rank)\b|अंक|प्रतिशत/iu.test(said) || (n !== "" && new RegExp(beside, "iu").test(said))) return "marks";
    // The class word has to stand beside this very number: "3 hours a day after class" is a study habit, "class 12 in 2027" does not make 2027 a class.
    if (n !== "" && new RegExp(String.raw`(?<![\p{L}\p{M}])(?:${CLASS_SAID})\s*(?:is|:|-)?\s*${n}(?!\d)|(?<!\d)${n}\s*(?:th|st|nd|rd|vi|ve|vin|वीं|वी|वें)?\s*(?:${CLASS_SAID})(?![\p{L}\p{M}])`, "iu").test(said)) return "account";
  }
  return topic || money || has(TOPIC_KEY) || has(PLAN_KEY) || FIELD_PHRASE.test(name) ? undefined : "other";
}

/** 22 Dec 2026: the language a saved detail is named in. The label is shown to the student, never the raw key. */
export type FactLang = "en" | "hi-Latn" | "hi";
const FACT_LABEL_GROUPS: readonly (readonly [keys: string, en: string, hiLatn: string, hi: string])[] = [
  ["career goal|career goals", "Career goal", "Career goal", "करियर लक्ष्य"],
  ["target country|target countries", "Target country", "Target country", "लक्ष्य देश"],
  ["intended major|major", "Subject you want to study", "Padhai ka subject", "पढ़ाई का विषय"],
  ["intended degree|degree", "Degree you want", "Degree jo aap chahte hain", "डिग्री"],
  ["grade|class|current grade", "Class / grade", "Class / grade", "कक्षा"],
  ["interest", "Interest", "Ruchi", "रुचि"], ["interests", "Interests", "Ruchiyan", "रुचियाँ"],
  ["extracurricular", "Activity outside class", "Class ke bahar ki activity", "कक्षा के बाहर की गतिविधि"],
  ["extracurriculars", "Activities outside class", "Class ke bahar ki activities", "कक्षा के बाहर की गतिविधियाँ"],
  ["budget", "Budget", "Budget", "बजट"], ["stream", "Stream", "Stream", "स्ट्रीम"],
  ["hobby|hobbies", "Hobby", "Hobby", "शौक"], ["sport|sports", "Sport", "Sport", "खेल"],
  ["skill|skills", "Skill", "Skill", "कौशल"], ["strength|strengths", "Strength", "Strength", "मज़बूत पक्ष"],
  ["favourite subject|favorite subject|favourite subjects|favorite subjects", "Favourite subject", "Pasandida subject", "पसंदीदा विषय"],
  ["achievement|achievements", "Achievement", "Achievement", "उपलब्धि"], ["learning style", "Learning style", "Seekhne ka tareeka", "सीखने का तरीका"],
  ["target university|target universities|preferred university", "University you like", "Pasand ki university", "पसंद का विश्वविद्यालय"],
  ["target exam|target exams|entrance exam", "Exam you plan to take", "Exam jo aap dena chahte hain", "परीक्षा"],
  ["study level|degree level", "Study level", "Padhai ka level", "पढ़ाई का स्तर"], ["intake|target intake", "Intake", "Intake", "दाखिले का सत्र"],
];
const FACT_LABELS = new Map(FACT_LABEL_GROUPS.flatMap(([keys, ...label]) => keys.split("|").map((key) => [key, label] as const)));
/** The plain name of a saved detail, or undefined for a key nobody has named. */
export function factLabel(key: string, lang: FactLang = "en"): string | undefined {
  const canonical = canonicalPreferenceKey(key) ?? key;
  const label = FACT_LABELS.get(canonical.toLowerCase().replace(/[_\-.\s]+/gu, " ").trim());
  return label?.[lang === "hi" ? 2 : lang === "hi-Latn" ? 1 : 0];
}
/** The label for a detail the student is asked to save: the plain name, or for a key nobody has named, its own words ("science_club" reads "Science club"). */
export function plainFactLabel(key: string, lang: FactLang = "en"): string {
  const words = key.replace(/[_\-.\s]+/gu, " ").trim();
  return factLabel(key, lang) ?? words.slice(0, 1).toUpperCase() + words.slice(1).toLowerCase();
}
const RUPEE_AMOUNT = /^(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr)?\s*(?:inr|rupees?)?\s*(\/\s*year|(?:per|a|each|every)\s+(?:year|annum)|annually|yearly)?$/iu;
// "a year" only for a per-year phrase. A course length ("4 saal ke liye"), a start date ("next year") or a total is not one.
const PER_YEAR = String.raw`(?:(?:per|each|every)\s+(?:year|annum)\b|(?<!\b(?:in|take|taking|after|within|about)\s)\ba\s+year\b(?!\s+(?:off|gap|course|long|program(?:me)?|degree|later|ago|or|before|abroad))|\blpa\b|\/\s*(?:year|yr|annum)\b|\bp\.?\s?a\b\.?|\b(?:yearly|annual(?:ly)?)\b|\b(?:har|prati)\s+(?:saal|sal|varsh)\b|\bsaa?la+na\b|\bvaa?rshik\b|(?:प्रति|हर)\s*(?:वर्ष|साल)|सालाना|वार्षिक)`;
const AMOUNT_WORD = String.raw`(?:lakhs?|lacs?|crores?|cr|k|thousand|haza+r|rupees?|rs\.?|inr|rupa?ye|लाख|करोड़|हज़ार|हजार|रुपये|रुपए)`;
/** The per-year phrase right behind the amount ("25 lakh a year", "25 lakh saal ka"), or a yearly budget by name: a "total" elsewhere does not change it. */
const YEARLY_AMOUNT = new RegExp(String.raw`\d[\s,.]*(?:${AMOUNT_WORD}[\s,(]*){0,3}(?:ka\s+|का\s+)?${PER_YEAR}|(?:${AMOUNT_WORD}|(?<![\d,])(?!(?:19|20)\d{2}\s)\d[\d,]{3,})\s+(?:saal|sal|साल)\s+(?:ka|ki|ke|bhar|का|की|के|भर)(?!\p{L})|(?:\bek\s+(?:saal|sal)|एक\s+साल)\s+(?:ka|ke|mein|का|के|में)\s+(?:liye\s+|लिए\s+)?(?:₹|rs\.?\s*)?\d|\b(?:annual|yearly)\s+(?:\p{L}+\s+)?budget\b`, "iu");
const YEARLY_SAID = new RegExp(PER_YEAR, "iu");
const TOTAL_SAID = /\b(?:total|full|whole|entire|overall|altogether|in all|poor[aei]|pur[aei]|kul)\b|कुल|पूर[ाेी]/iu;
const CURRENCY_SAID: readonly (readonly [RegExp, string])[] = [
  [/\b(?:cad|canadian\s+dollars?)\b/iu, "CAD"], [/\b(?:aud|australian\s+dollars?)\b/iu, "AUD"], [/\b(?:sgd|singapore\s+dollars?)\b/iu, "SGD"], [/\b(?:nzd|new\s+zealand\s+dollars?)\b/iu, "NZD"],
  [/\busd\b|\bus\s+dollars?\b/iu, "USD"], [/\bdollars?\b|\$|डॉलर/iu, "dollars"], [/\beuros?\b|\beur\b|€|यूरो/iu, "euros"], [/\bpounds?\b|\bgbp\b|£|पाउंड/iu, "pounds"],
  [/\b(?:aed|dirhams?)\b/iu, "dirhams"], [/\b(?:jpy|yen)\b/iu, "yen"],
];
const RUPEE_SAID = /₹|\b(?:rs|inr|rupees?|rupa?ye|lakhs?|lacs?|crores?)\b|रुपय|रुपए|लाख|करोड़/iu;
/**
 * A saved detail as the student reads it. A rupee budget is written in lakh or crore, with "a year" only where the value or the student's own
 * words say so. A bare number the student gave in another currency keeps that currency. A range or anything unclear is returned as it came.
 */
export function factValueText(key: string, value: string, quote = ""): string {
  if (canonicalPreferenceKey(key) !== "budget") return value;
  const m = RUPEE_AMOUNT.exec(value.trim());
  if (!m) return value;
  const unit = (m[2] ?? "").toLowerCase();
  const amount = Number(m[1]!.replace(/,/gu, "")) * (unit === "" ? 1 : unit.startsWith("c") ? 1e7 : 1e5);
  if (!Number.isFinite(amount) || amount < 1000 || amount > 1e10) return value;
  const currency = m[2] === undefined && !RUPEE_SAID.test(value) ? CURRENCY_SAID.find(([re]) => re.test(quote))?.[1] : undefined;
  if (currency !== undefined) {
    const spoken = [...quote.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|thousand)?/giu)].map((x) => Number(x[1]!.replace(/,/gu, "")) * (x[2] ? 1000 : 1));
    return !RUPEE_SAID.test(quote) && spoken.includes(amount) ? `${value.trim()} ${currency}` : value;
  }
  const short = (n: number): string => String(Math.round(n * 100) / 100);
  const text = amount >= 1e7 ? `₹${short(amount / 1e7)} crore` : amount >= 1e5 ? `₹${short(amount / 1e5)} lakh` : `₹${Math.round(amount).toLocaleString("en-IN")}`;
  const yearly = m[3] !== undefined || YEARLY_AMOUNT.test(quote) || (!TOTAL_SAID.test(quote) && (YEARLY_SAID.test(quote) || /^(?:annual|yearly)_/u.test(key)));
  return yearly ? `${text} a year` : text;
}

export const PendingProfileChangeSchema = z.object({
  candidateId: z.string().min(1).max(128), version: z.string().min(1).max(128),
  value: z.string().min(1).max(1000), proposedAt: z.string().datetime(),
  quote: z.string().max(1000).optional(), sourceLang: z.string().max(35).optional(),
  threadId: z.string().min(1).max(128).optional(), turnId: z.string().min(1).max(128).optional(),
}).strict();
export type PendingProfileChange = z.infer<typeof PendingProfileChangeSchema>;
/** Server additionally verifies current ownership and prompt binding. */
export const MemoryConfirmationRefSchema = z.object({
  candidateId: z.string().min(1).max(128), expectedVersion: z.string().min(1).max(128), value: z.string().min(1).max(1000),
}).strict();
export type MemoryConfirmationRef = z.infer<typeof MemoryConfirmationRefSchema>;
export const MemoryPromptSchema = MemoryConfirmationRefSchema.extend({
  factId: z.string().min(1).max(128), key: z.string().min(1).max(128),
  threadId: z.string().min(1).max(128), promptId: z.string().min(1).max(128),
  currentValue: z.string().min(1).max(1000).optional(),
}).strict();
export type MemoryPrompt = z.infer<typeof MemoryPromptSchema>;

export const ProfileFactSchema = z
  .object({
    key: z.string().min(1).max(128),
    value: z.string().min(1).max(1000),
    source: z.enum(PROFILE_FACT_SOURCES),
  })
  .strict();
export type ProfileFact = z.infer<typeof ProfileFactSchema>;

/** A chat-extracted fact proposed back to the student; never used until confirmed. */
export const ProposedFactSchema = z
  .object({
    factId: z.string().min(1).max(128),
    key: z.string().min(1).max(128),
    value: z.string().min(1).max(1000),
    status: z.enum(["proposed", "confirmed"]),
    pendingChange: PendingProfileChangeSchema.optional(),
  })
  .strict();
export type ProposedFact = z.infer<typeof ProposedFactSchema>;

export const MemoryItemSchema = z.object({factId:z.string().min(1).max(128).optional(),key:z.string().min(1).max(128),value:z.string().min(1).max(1000),status:z.enum(["confirmed","proposed"]),source:z.enum(["chat","pathlynks","vidysea"]),readOnly:z.boolean(),pendingChange:PendingProfileChangeSchema.optional(),threadId:z.string().max(128).optional(),turnId:z.string().max(128).optional(),quote:z.string().max(1000).optional(),sourceLang:z.string().max(35).optional()}).strict();
export const MemoryGraphSchema=z.object({items:z.array(MemoryItemSchema).max(20),nodes:z.array(z.object({id:z.string(),type:z.enum(["student","fact"]),key:z.string().optional(),value:z.string().optional(),status:z.enum(["confirmed","proposed"]).optional()}).strict()).max(21),edges:z.array(z.object({from:z.string(),to:z.string(),type:z.literal("has_fact")}).strict()).max(20),nextCursor:z.string().max(1024).optional()}).strict();

export const ProfileResponseSchema = z
  .object({ facts: z.array(ProfileFactSchema), proposed: z.array(ProposedFactSchema), memory:MemoryGraphSchema.optional() })
  .strict();

export const FACT_DECISION_ACTIONS = ["confirm", "correct", "erase", "reject"] as const;

export const FactDecisionRequestSchema = z
  .object({
    action: z.enum(FACT_DECISION_ACTIONS),
    /** Required for `correct`; optional displayed-value binding for `confirm`. */
    value: z.string().min(1).max(1000).optional(),
    candidateId: z.string().min(1).max(128).optional(),
    expectedVersion: z.string().min(1).max(128).optional(),
    threadId: z.string().min(1).max(128).optional(),
  })
  .strict()
  .refine((d) => d.action !== "correct" || d.value !== undefined, { message: "correct needs a value", path: ["value"] })
  .refine((d) => (d.candidateId === undefined) === (d.expectedVersion === undefined), { message: "candidate and version must be paired" })
  .refine((d) => (d.action !== "reject" && d.candidateId === undefined) || (d.candidateId !== undefined && d.expectedVersion !== undefined && d.value !== undefined), { message: "candidate decision needs candidate, version and displayed value" });

import { UtsViewSchema } from "./uts-form.js";
// ---------------------------------------------------------------------------
// The student's own application draft (row 23, 23 Dec 2026)
// ---------------------------------------------------------------------------

/**
 * A sheet of the student's own facts and own words, never a written essay and never the university's form. The list of lines is closed and has no place
 * for a name, a contact, a date of birth, an id number or a health detail: the student gives those on the university's own form.
 */
export const DRAFT_KEYS = [
  "course", "university", "country", "intake", "level",
  "qualification", "score", "english_test", "other_test",
  "projects", "activities", "work_experience", "career_goal",
  "why_course", "why_university", "my_points",
  "budget",
] as const;
export type DraftKey = (typeof DRAFT_KEYS)[number];
/** The lines nearly every application needs; only these are counted ("7 of 12 are filled"). The others are shown as optional. */
export const DRAFT_CORE_KEYS = ["course", "university", "country", "intake", "qualification", "score", "english_test", "projects", "career_goal", "why_course", "why_university", "my_points"] as const satisfies readonly DraftKey[];
/** Lines that hold more than one thing: something added in chat goes beside what is there, in the other lines it takes its place. */
export const DRAFT_LIST_KEYS = ["projects", "activities", "work_experience", "my_points"] as const satisfies readonly DraftKey[];
export const DRAFT_DOCUMENTS = ["passport", "class_10_marksheet", "class_12_marksheet", "transcript", "degree_certificate", "test_scores", "statement_of_purpose", "recommendation_letters", "resume"] as const;
export type DraftDocumentName = (typeof DRAFT_DOCUMENTS)[number];
/** Where a value came from: a detail the student confirmed before, the student's words in a chat, or typed on the sheet. */
export const DRAFT_ORIGINS = ["saved", "chat", "typed"] as const;
export type DraftOrigin = (typeof DRAFT_ORIGINS)[number];
export const DRAFT_LIMITS: Readonly<Record<DraftKey, number>> = Object.freeze({
  ...(Object.fromEntries(DRAFT_KEYS.map((k) => [k, 300])) as Record<DraftKey, number>),
  projects: 600, activities: 600, work_experience: 600, why_course: 600, why_university: 600, my_points: 2000,
});
export const DRAFTS_MAX = 5;
export const DRAFT_VERSIONS_MAX = 10;

/** Plain text of the student, line breaks allowed, no other control or hidden character. */
const DraftText = z.string().min(1).max(2000).refine((v) => Txt(2000).safeParse(v.replace(/\r?\n/g, " ")).success, "plain text only");
const draftRows = <R extends z.ZodTypeAny>(row: R, max: number, id: (r: z.infer<R>) => string) =>
  z.array(row).max(max).refine((rows) => new Set(rows.map(id)).size === rows.length, "one row each");
const withinLimit = (l: { key: DraftKey; value: string }): boolean => l.value.length <= DRAFT_LIMITS[l.key];
export const DraftLineSchema = z.object({ key: z.enum(DRAFT_KEYS), value: DraftText, from: z.enum(DRAFT_ORIGINS) }).strict().refine(withinLimit, { message: "line too long", path: ["value"] });
export type DraftLine = z.infer<typeof DraftLineSchema>;
export const DraftDocumentSchema = z.object({ name: z.enum(DRAFT_DOCUMENTS), status: z.enum(["ready", "missing"]) }).strict();
export type DraftDocument = z.infer<typeof DraftDocumentSchema>;
const DraftLines = draftRows(DraftLineSchema, DRAFT_KEYS.length, (l) => l.key);
const DraftDocuments = draftRows(DraftDocumentSchema, DRAFT_DOCUMENTS.length, (d) => d.name);
const DraftId = z.string().min(1).max(128);
const DraftNumber = z.number().int().min(1).max(1_000_000);
/** Which student a list of drafts belongs to, as a mark that says nothing about the student. The sheet sends it back, so words typed by one student are never saved for the next one on the same page. */
const DraftOwner = z.string().regex(/^[a-f0-9]{32}$/);
/** `revision` counts the saves of this draft and is also the number of the version shown; a save names the revision it started from. */
export const ApplicationDraftSchema = z.object({
  draftId: DraftId, revision: DraftNumber, updatedAt: z.string().datetime(), lines: DraftLines, documents: DraftDocuments,
  versions: z.array(z.object({ version: DraftNumber, savedAt: z.string().datetime() }).strict()).min(1).max(DRAFT_VERSIONS_MAX),
}).strict();
export type ApplicationDraft = z.infer<typeof ApplicationDraftSchema>;
/** `start` is what a new sheet begins with: the confirmed details only. `enabled: false` = saved memory is switched off, nothing is kept. */
export const DraftListResponseSchema = z.object({
  enabled: z.boolean(), drafts: z.array(ApplicationDraftSchema).max(DRAFTS_MAX), start: z.object({ lines: DraftLines, documents: DraftDocuments }).strict(),
  owner: DraftOwner.optional(),
}).strict();
export type DraftListResponse = z.infer<typeof DraftListResponseSchema>;
/** 28 Dec: `utsForm` comes only with a read of one draft: the draft against the UTS form (see uts-form.ts). */
export const DraftResponseSchema = z.object({ draft: ApplicationDraftSchema, utsForm: UtsViewSchema.optional() }).strict();
/** The caller never says where a value came from: the server compares it with what was there. No draftId (revision 0) = a new draft. */
export const DraftSaveRequestSchema = z.object({
  draftId: DraftId.optional(), revision: z.number().int().min(0).max(1_000_000),
  lines: draftRows(z.object({ key: z.enum(DRAFT_KEYS), value: DraftText }).strict().refine(withinLimit, { message: "line too long", path: ["value"] }), DRAFT_KEYS.length, (l) => l.key),
  documents: DraftDocuments, owner: DraftOwner.optional(),
}).strict().refine((d) => (d.draftId === undefined) === (d.revision === 0), { message: "a new draft has revision 0", path: ["revision"] });
export type DraftSaveRequest = z.infer<typeof DraftSaveRequestSchema>;
export const DraftRestoreRequestSchema = z.object({ revision: DraftNumber, version: DraftNumber }).strict();
export const DraftDeletedSchema = z.object({ deleted: z.boolean() }).strict();
/**
 * changed_elsewhere carries the newer draft; same_target carries the draft that is kept already for the course and university of a new one; not_kept_here names
 * the lines that hold a contact, identity, family or health detail; helpline carries the fixed help message for words of distress, and nothing was stored;
 * another_student: the sheet was filled by someone else than the student who is signed in now.
 */
export const DRAFT_REFUSALS = ["changed_elsewhere", "same_target", "draft_limit", "memory_off", "not_kept_here", "helpline", "another_student"] as const;
export const DraftRefusalSchema = z.object({
  error: z.enum(DRAFT_REFUSALS), draft: ApplicationDraftSchema.optional(), keys: z.array(z.enum(DRAFT_KEYS)).max(DRAFT_KEYS.length).optional(), message: z.string().min(1).max(8000).optional(),
}).strict();

const DRAFT_BIRTH = wholeWord(String.raw`d\.?o\.?b\.?|date\s+of\s+birth|birth\s?(?:day|date)|born\s+(?:on|in)|janm\s?(?:din|tithi)?|जन्म(?:दिन|तिथि)?`);
const DRAFT_ID_NUMBER = /\b[A-Z]\s?\d{7}\b|\b(?:passport|aa?dhaa?r|pan)\s*(?:card\s*)?(?:number|no\.?|num|#)?\s*(?:is|hai|:|-)?\s*[A-Z]{0,5}\d{4,}/iu;
/**
 * On the sheet the student tells about themselves, so "I am captain", "I'm passionate", "this is Python", "taught myself Java" and "the app name is ..." are no names.
 * A stated name keeps its lead: "my name is", "name is" at the start, "call me", "myself ..." at the start, "mera naam", "मेरा नाम".
 */
const NOT_A_NAME_LEAD = /(?<![\p{L}\p{M}\p{N}])(?:i\s+am|i['’]m|this\s+is)(?=\s)|(?<=[\p{L}\p{M}\p{N}'’]\s)(?<!\b(?:hi|hii|hello|hey|namaste)\s)myself(?=\s)|(?<=[\p{L}\p{M}\p{N}'’]\s)(?<!\bmy\s(?:(?:full|first|last|real|good|given|family|own|official)\s)?)name\s+is(?=\s)/giu;
/** "1500000-2000000" on the budget line: two round amounts, the smaller one first. */
const MONEY_RANGE = /(?<!\d)(\d{2,8}000)\s*(?:-|–|to|se)\s*(\d{2,8}000)(?!\d)/giu;
/** BCA is a degree and BCD a circuit; "BC-A" and "BCA category" are a caste group. The shared rule for remembered details stays strict. */
const NOT_A_CASTE_GROUP = /\bbc[a-e]\b(?!\s+(?:category|quota|caste|community|reservation|reserved)\b)/giu;
/** A street address said as one's own. */
const DRAFT_ADDRESS = /\b(?:my|our|mera|mere|hamara)\s+(?:(?:home|full|postal|current|ghar\s+ka)\s+)?(?:address|pata)\b|\bi\s+(?:stay|live|reside)\s+at\b|(?:मेरा|हमारा|घर\s+का)\s+पता(?![\p{L}\p{M}])/iu;
const ILLNESS = String.raw`(?:cancer|tb|tuberculosis|hiv|aids|diabetes|sugar\s+ki\s+bimari|epilepsy|mirgi|asthma|depression|anxiety|bipolar|schizophrenia|adhd|autism|ptsd|ocd|thalass?emia|dengue|bimari|कैंसर|टीबी|मिर्गी|डायबिटीज|मधुमेह|अस्थमा|दमा|डिप्रेशन|अवसाद|बीमारी)`;
/** 23 Dec (review): the student's own health or a harm done to them, said without "I have". "A cancer detection app" and "volunteer at an HIV clinic" are work, and stay. */
const DRAFT_OWN_HEALTH = [
  new RegExp(String.raw`^\s*${ILLNESS}(?:\s+(?:patient|survivor|positive))?[\s.!।]*$`, "iu"),
  new RegExp(String.raw`(?<![\p{L}\p{M}])(?:mujhe|mujhko|muje|mereko|मुझे|मुझको)\s+(?:[\p{L}\p{M}]+\s+){0,3}?${ILLNESS}\s+(?:hai|tha|thi|hua|hui|ho\s+ga(?:ya|yi)|है|था|थी|हुआ|हुई|हो\s+ग(?:या|ई|यी))(?![\p{L}\p{M}])`, "iu"),
  /\bi(?:['’]m|['’]ve\s+been|\s+(?:am|was|got|have\s+been|had\s+been))\s+(?:\w+\s+){0,2}?(?:hospitali[sz]ed|pregnant|abused|molested|raped|hiv[\s-]+positive|on\s+(?:medication|antidepressants))\b/iu,
  /\bi(?:['’]m)?\s+(?:\w+\s+){0,2}?(?:take|taking|took)\s+(?:\w+\s+){0,2}?(?:anti-?depressants?|insulin|sleeping\s+pills|medication|medicines?)\b(?!\s+(?:courses?|class(?:es)?|as\s+(?:a|my)\s+(?:major|subject|career)))/iu,
];
/**
 * Why a value may not stand on the sheet: "personal" (name, contact, address, age, date of birth, id number) or "private" (health, faith, caste, family, income).
 * `ownNames` = the student's name in the profile, which is refused however it is written, except in the name of a university ("Jain University").
 */
export function draftValueProblem(key: DraftKey, value: string, ownNames: readonly string[] = []): "personal" | "private" | undefined {
  const v = value.normalize("NFKC").replace(/\s+/gu, " ").trim();
  const read = (key === "budget" ? v.replace(MONEY_RANGE, (m, low: string, high: string) => Number(low) < Number(high) ? "an amount" : m) : v).replace(NOT_A_NAME_LEAD, "so");
  const seen = redactPii(read, { knownNames: key === "university" ? [] : ownNames }).counts;
  if (seen.email + seen.phone + seen.name > 0 || CONTACT_VALUE.test(v) || AGE_VALUE.test(v) || DRAFT_BIRTH.test(v) || DRAFT_ID_NUMBER.test(v) || DRAFT_ADDRESS.test(v)) return "personal";
  if (DRAFT_OWN_HEALTH.some((re) => re.test(v))) return "private";
  const topic = ["course", "projects", "activities", "work_experience", "career_goal"].includes(key);
  return privateIn(v.replace(NOT_A_CASTE_GROUP, "degree"), { topic, aim: key === "career_goal", limit: false, money: key === "budget" }) ? "private" : undefined;
}
/** The names a message states about its writer in plain words ("my name is ..."). "I am captain" states none. */
export const statedNames = (text: string): string[] => redactPii(text.replace(NOT_A_NAME_LEAD, "so")).names;

const DRAFT_SHORT_FORMS: Readonly<Record<string, string>> = {
  cs: "computer science", cse: "computer science", it: "information technology", ai: "artificial intelligence", ml: "machine learning", ds: "data science", ece: "electronics communication engineering", eee: "electrical electronics engineering",
  ee: "electrical engineering", mech: "mechanical", biotech: "biotechnology", econ: "economics", maths: "mathematics", math: "mathematics", hci: "human computer interaction",
  mba: "business administration", bba: "business administration", mca: "computer applications", bca: "computer applications", mcom: "commerce", bcom: "commerce",
  tu: "technical", tum: "technical munich", mit: "massachusetts institute technology", nus: "national singapore", ubc: "british columbia",
};
const DRAFT_NAME_LEVEL: Readonly<Record<string, "bachelor" | "master" | "doctor">> = Object.fromEntries([
  ...wordSet("bachelor bachelors ba bs bsc btech beng bcom bba bca undergraduate ug"), ...wordSet("master masters ma ms msc mtech meng mcom mba mca postgraduate pg"), ...wordSet("phd doctorate doctoral"),
].map((w) => [w, /^(?:b|u)/u.test(w) ? "bachelor" : /^(?:m|p[go])/u.test(w) ? "master" : "doctor"] as const));
const DRAFT_NAME_FILLER = wordSet("a an the of in for and at on with my s degree course courses program programme programs programmes study studies university universities college");
/** The words that tell one course or university from another, and the level when the name says it. "M.Sc." and "MSc" are one word, "CS" is "computer science". */
function draftName(name: string): { words: Set<string>; level: "bachelor" | "master" | "doctor" | undefined } {
  const all = name.normalize("NFKC").toLowerCase().replace(/(?<=\p{L})\.(?=[\p{L}\s,]|$)/gu, "").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const known = (list: Readonly<Record<string, string>>, w: string): string | undefined => (Object.hasOwn(list, w) ? list[w] : undefined);
  const words = new Set(all.flatMap((w) => known(DRAFT_SHORT_FORMS, w)?.split(" ") ?? (known(DRAFT_NAME_LEVEL, w) ? [] : [w])).filter((w) => !DRAFT_NAME_FILLER.has(w)));
  if (words.has("computer") && words.has("science")) words.delete("engineering"); // "Computer Science and Engineering" is the same course
  return { words, level: all.map((w) => (Object.hasOwn(DRAFT_NAME_LEVEL, w) ? DRAFT_NAME_LEVEL[w] : undefined)).find((l) => l !== undefined) };
}
/**
 * Is this the draft the student means with the course or the university they named? Whole words only: "CS" is Computer Science and never a part of "Robotics".
 * "same": it holds what was named. "part": the student said a part of its name ("economics" for "Economics and Finance"). "open": it holds no such line yet.
 */
export function draftNamed(lines: readonly { key: string; value: string }[], named: readonly { key: string; value: string }[]): "same" | "part" | "open" | undefined {
  const line = (key: string): string | undefined => lines.find((l) => l.key === key)?.value;
  const fits = named.map(({ key, value }) => {
    const there = line(key);
    if (there === undefined) return "open" as const;
    const want = draftName(value), have = draftName(there), level = have.level ?? (key === "course" ? draftName(line("level") ?? "").level : undefined);
    if ((want.level && level && want.level !== level) || [...want.words].some((w) => !have.words.has(w))) return undefined;
    return want.words.size === have.words.size ? "same" as const : "part" as const;
  });
  return fits.includes(undefined) ? undefined : (["part", "same", "open"] as const).find((f) => fits.includes(f));
}
/** Which confirmed details belong on which line. A detail with no line is left out, never squeezed in. */
const DRAFT_FROM_FACT: Readonly<Record<string, DraftKey>> = {
  target_country: "country", budget: "budget", career_goal: "career_goal",
  intended_major: "course", major: "course", target_course: "course", preferred_course: "course", intended_course: "course",
  intended_degree: "level", study_level: "level", degree_level: "level", target_degree: "level",
  target_university: "university", preferred_university: "university", intake: "intake", target_intake: "intake",
  project: "projects", projects: "projects", internship: "work_experience", internships: "work_experience", work_experience: "work_experience",
  interest: "activities", hobby: "activities", hobbies: "activities", sport: "activities", sports: "activities", extracurricular: "activities", extracurriculars: "activities", club: "activities", volunteering: "activities",
};
/** The lines a new sheet starts with. `facts` = the student's CONFIRMED details, newest first. */
export function draftFromFacts(facts: readonly { key: string; value: string }[]): DraftLine[] {
  const found = new Map<DraftKey, string[]>();
  for (const f of facts) {
    const name = (canonicalPreferenceKey(f.key) ?? "").toLowerCase().replace(/[\s.\-]+/gu, "_");
    const key = Object.hasOwn(DRAFT_FROM_FACT, name) ? DRAFT_FROM_FACT[name]! : undefined;
    const value = f.value.trim();
    if (!key || !DraftLineSchema.safeParse({ key, value, from: "saved" }).success || draftValueProblem(key, value)) continue;
    const have = found.get(key) ?? [];
    if (have.some((h) => h.toLowerCase() === value.toLowerCase()) || (have.length > 0 && !(DRAFT_LIST_KEYS as readonly string[]).includes(key)) || [...have, value].join(", ").length > DRAFT_LIMITS[key]) continue;
    found.set(key, [...have, value]);
  }
  return DRAFT_KEYS.filter((k) => found.has(k)).map((key) => ({ key, value: found.get(key)!.join(", "), from: "saved" as const }));
}
export function draftFilled(lines: readonly { key: DraftKey }[]): { filled: number; total: number } {
  return { filled: DRAFT_CORE_KEYS.filter((k) => lines.some((l) => l.key === k)).length, total: DRAFT_CORE_KEYS.length };
}

// ---------------------------------------------------------------------------
// Chat (authenticated)
// ---------------------------------------------------------------------------

export const TURN_STATES = ["ok", "concern", "escalated", "no_sourced_answer", "sign_in_required"] as const;
export const TURN_CHANNELS = ["text", "voice"] as const;
export const MAX_TURN_TEXT_LENGTH = 4000;

/** Presentation/page context only. No identity, student facts, free-text instructions or permissions. */
export const QuestContextSchema = z.object({
  role: z.enum(["greeter", "ikigai", "cadence", "coach", "decide"]),
  island: z.enum(["hub", "dashboard", "help", "know-yourself", "career-selection", "profile-building", "university-selection"]),
}).strict();
export type QuestContext = z.infer<typeof QuestContextSchema>;
export const ThreadCreateRequestSchema=z.object({quest:QuestContextSchema.optional()}).strict();
export const ThreadMetadataSchema=z.object({threadId:z.string().min(1).max(128),createdAt:z.string().datetime(),lastActivityAt:z.string().datetime(),textStored:z.boolean(),quest:QuestContextSchema.optional(),title:z.string().min(1).max(80).optional()}).strict();
/**
 * 22 Dec 2026 (side by side): what the page beside the chat shows at the moment a message is sent, on the two test sites only. It is
 * untrusted display data: a bad one is dropped and never fails the turn, it is masked before a model sees it, the page itself is never stored,
 * cached or logged (a reply that names what it shows is kept like any other message), and it never grants access to anything.
 */
export const PAGE_STATE_MAX_CHARS = 4000;
export const PageStateSchema = z.object({
  v: z.literal(1),
  at: z.enum(["search", "compare", "shortlist", "other"]),
  state: z.enum(["loading", "ready", "empty", "error", "unreadable"]),
  /** The page's own ?q=. */
  q: Txt(200).optional(),
  filters: z.array(z.object({ k: z.string().regex(/^[a-z_]{1,40}$/), v: Txt(120) }).strict()).max(12).optional(),
  /** Cards visible now, never "the total". */
  shown: z.number().int().min(0).max(200).optional(),
  /** The page offers more, or cards were still arriving. */
  more: z.boolean().optional(),
  rows: z.array(z.object({ name: Txt(120), city: Txt(80).optional(), rank: Txt(40).optional(), fee: Txt(60).optional() }).strict()).max(8).optional(),
  compare: z.array(z.object({ name: Txt(120), uni: Txt(120).optional() }).strict()).max(8).optional(),
}).strict().refine((p) => JSON.stringify(p).length <= PAGE_STATE_MAX_CHARS, "page state too large");
export type PageState = z.infer<typeof PageStateSchema>;
/** The text of the one automatic turn after a page the chat opened has settled. Stored like any message; the widget never draws it. */
export const OUTCOME_TURN_TEXT = "Read the page that just opened and tell me what it shows.";
/**
 * 31 Dec (w32, T-04 live): the question text of a guest context turn that only says "a sign-in reply was given here". The widget sends it in place of the student's own words, with the reply as its answer.
 * The engine drops the turn before any follow-up rule reads the context; only the sign-in wording looks at it, so the same ask is not refused in the same words a third time.
 */
export const SIGN_IN_TURN_TEXT = "[sign-in reply shown]";
const PAGE_TURN_FIELDS = { page: PageStateSchema.optional(), outcome: z.literal(true).optional() };

/** The one rule for a site-search path the chat may open: a query, then at most one country list and one level, nothing else. */
export const SITE_SEARCH_PATH_RE =
  /^\/search\?q=[A-Za-z0-9%._-]{1,400}(?:&countries=[A-Za-z0-9%._-]{1,120})?(?:&degree_level=(?:Bachelor|Master|Doctorate|Diploma))?$/;
/** G6 part 2B: a one-time note for a linked student who just switched here from the other site's university-search card: the closed-list
 * label and a same-site search path. `armed` = the student pressed the switch, so the search they asked for may open by itself;
 * without it the widget only offers a button. */
export const ArrivalSearchSchema=z.object({label:z.string().min(1).max(160),path:z.string().regex(SITE_SEARCH_PATH_RE),armed:z.literal(true).optional(),
  /** What the two were talking about, not a search the student asked to open: it is only offered, never opened by itself. */
  talk:z.literal(true).optional()}).strict();
/** 23 Dec: the switch carries the note without linking the two accounts. The reply that leaves a note (a switch card; from 30 Dec also an ordinary PathLynks reply
 * in a study talk, for the site's own button) comes with a random one-time code (TurnResponse.switchCode). Only when
 * the student presses the switch does the page keep it, for five minutes, in a cookie of the two sites' shared domain; the page they arrive on hands it in once. */
export const ARRIVAL_CODE_RE=/^[A-Za-z0-9_-]{32}$/;
export const ArrivalArmRequestSchema=z.object({code:z.string().regex(ARRIVAL_CODE_RE).optional()});
export const ArrivalArmedSchema=z.object({armed:z.boolean(),arrival:ArrivalSearchSchema.optional()}).strict();
export const ThreadListSchema=z.object({threads:z.array(ThreadMetadataSchema).max(50),nextCursor:z.string().max(1024).optional(),arrival:ArrivalSearchSchema.optional()}).strict();

export const TurnRequestSchema = z
  .object({
    text: z.string().min(1).max(MAX_TURN_TEXT_LENGTH),
    /** Idempotency key: a retry with the same key returns the same turn instead of creating one. */
    clientTurnId: z.string().min(1).max(128).optional(),
    quest: QuestContextSchema.optional(),
    /** D-177: the guest chat id of this browser tab, sent once on the first signed-in turn; a value that does not match GUEST_CHAT_ID_PATTERN is ignored. */
    guestChatId: z.string().max(128).optional(),
    memoryConfirmation: MemoryConfirmationRefSchema.extend({
      factId: z.string().min(1).max(128), promptId: z.string().min(1).max(128),
    }).strict().optional(),
    ...PAGE_TURN_FIELDS,
  })
  .strict();

/**
 * 5 Dec 2026 (Umesh: whatever the student does in VC must happen on the site too): one page action for the widget to run on a live reply.
 * Only "open" of the partner site's own search page; the server builds the address. On the two test sites `q` may hold the student's own
 * search words after the personal-detail check (22 Dec); elsewhere it holds closed-list words only. The widget accepts it only for its own
 * page's site and the /search path.
 */
export const HostActionSchema = z.object({ type: z.literal("open"), url: z.string().url().max(600).regex(/^https:\/\//), label: z.string().min(1).max(200) }).strict();
export type HostAction = z.infer<typeof HostActionSchema>;

/** Live owner-only prompt for missing assessment evidence. No student data travels here. */
export const AssessmentCheckSchema = z.object({
  names: z.boolean(),
  learning: z.boolean(),
  biology: z.boolean(),
}).strict().refine(({ names, learning, biology }) => (names || learning) && (!biology || learning));
export type AssessmentCheck = z.infer<typeof AssessmentCheckSchema>;

/** Fresh, signed owner reply only. The selector contains no names, scores or report text. */
export const MatchCheckSchema = z.enum(["categories", "people"]);
/** Fresh PathLynks owner reply. Read a panel or open its form. No submission. */
export const ActivityCheckSchema = z.enum(["next", "form", "log"]);

/** The owner reply can mirror an existing plain-text list. No links, markup,
 * control characters, partial labels or custom columns travel in these cells. */
const RecordLabel = z.string().min(1).max(160).refine(value => {
  if (value !== value.trim() || !/[\p{L}\p{N}]/u.test(value)) return false;
  const plain = value.normalize("NFKC");
  if (/[\p{C}\u2028\u2029<>@\\\[\]\x60|]|\/\/|\.\.\.|www\.|(?:https?|file|mailto|javascript|data):|[a-z][a-z\d+.-]*:\S/iu.test(plain)) return false;
  // A degree abbreviation can resemble a domain. Exempt a complete token only.
  const names = plain.replace(/(?:^|\s)[BM]\.(?:Sc|Tech|Com|Arch|Ed|Eng)(?=\.?(?:\s|$))/gu, "");
  return !/[\p{L}\p{N}]\.[\p{L}]{2,}|\d+\.\d+\.\d+\.\d+/u.test(names);
}, "expected a complete plain-text record label");
const CategoryFit = z.string().max(160).refine(value =>
  value === "fit score unavailable" ||
  (value.startsWith("fit band: ") && /^(?:low|moderate|high|very high)$/i.test(value.slice("fit band: ".length))) ||
  /^fit score (?:100(?:\.0{1,20})?|0?\d{1,2}(?:\.\d{1,20})?)$/.test(value)
);
export const LiveTableSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("categories"), rows: z.array(z.tuple([RecordLabel, CategoryFit])).min(1).max(10) }).strict(),
  z.object({ kind: z.literal("shortlist"), rows: z.array(z.tuple([RecordLabel, RecordLabel])).min(1).max(10) }).strict(),
]);
export type LiveTable = z.infer<typeof LiveTableSchema>;

export const TurnResponseSchema = z
  .object({
    turnId: z.string().min(1).max(128).optional(),
    state: z.enum(TURN_STATES),
    /** The student-facing message, including the fixed no-answer and crisis texts. */
    message: z.string().max(8000).optional(),
    claims: z.array(ClaimSchema),
    sources: z.array(SourceSchema),
    profileFactsUsed: z.array(ProfileFactSchema),
    /** Set when options were ranked against the profile (e.g. "student-success"). */
    rankingProfile: z.string().min(1).max(64).optional(),
    memoryConfirmation: MemoryPromptSchema.optional(),
    assessmentCheck: AssessmentCheckSchema.optional(),
    matchCheck: MatchCheckSchema.optional(),
    activityCheck: ActivityCheckSchema.optional(),
    // A live, owner-scoped check of the already visible Vidysea shortlist.
    shortlistCheck: z.literal("visible").optional(),
    liveRecord: z.enum(["shortlist","activity","linked","assessment","preference","vidysea_list"]).optional(),
    liveTable: LiveTableSchema.optional(),
    /** Source trail step 5 (29 Nov 2026): set only when the reply came from the model's own knowledge, with no relevant source found. */
    answerBasis: z.enum(["model_knowledge", "web"]).optional(),
    /** 30 Nov "help, then tell": set (only ever true) on a PathLynks guest answer that also invites sign-in; the widget then shows its Sign in button. */
    signInSuggested: z.literal(true).optional(),
    /**
     * D-177: set (only ever true) on a signed-in reply to a turn that carried a `guestChatId`, once the guest chat was copied into the account, stripped of its raw text and
     * marked claimed, OR when that is deliberately not possible for this student (no text kept, no claim key). The widget then forgets the id. Never set on a failure or a
     * timeout; absent means "send the id again on the next turn".
     */
    guestChatCarried: z.literal(true).optional(),
    /**
     * G5: set (only ever true) when the turn carried a `guestChatId` and the server found no guest rows for it under the student's tenant (a made-up id, another
     * tenant's, an expired chat): there is nothing to carry, so the widget forgets the id. Never set on a crisis turn, a timeout or an error.
     */
    guestChatNone: z.literal(true).optional(),
    /** Server-built A2UI cards, including a dedicated, opt-in signed handoff. */
    ui: UiSurfaceSchema.optional(),
    /** 5 Dec: opens the site's own search beside the chat (HostActionSchema). Never stored; absent on crisis, sign-in, helpline and error replies. */
    hostAction: HostActionSchema.optional(),
    /** 23 Dec: only when this reply leaves something for the other site (a switch card; 30 Dec: or a study talk, for the site's own button): the random one-time code of that note. Never stored (the server keeps its hash), absent on replay. */
    switchCode: z.string().regex(ARRIVAL_CODE_RE).optional(),
    /** Row 23 (23 Dec): this reply is about the student's own application draft, so the widget offers the sheet (`draftId`: the one it speaks of). Signed-in only; never stored. */
    applicationDraft: z.object({ draftId: DraftId.optional(), form: z.literal("uts").optional() }).strict().optional(),
  })
  .strict();
export type TurnResponse = z.infer<typeof TurnResponseSchema>;

export const ThreadCreatedSchema = z.object({ threadId: z.string().min(1).max(128) }).strict();

export const ThreadTurnSchema = z
  .object({
    turnId: z.string().min(1).max(128),
    role: z.enum(["user", "assistant"]),
    channel: z.enum(TURN_CHANNELS),
    text: z.string().max(8000),
    at: z.string().datetime(),
    claims: z.array(ClaimSchema).optional(),
    sources: z.array(SourceSchema).optional(),
    /** Source trail step 5: replayed from the stored reply so a reopened chat keeps the no-source note. */
    answerBasis: z.enum(["model_knowledge", "web"]).optional(),
    /** D-177: "guest" on a turn copied in from the student's earlier signed-out chat. */
    source: z.literal("guest").optional(),
  })
  .strict();

/** One history of text and voice turns in order (A19). */
export const ThreadSchema = z
  .object({
    threadId: z.string().min(1).max(128),
    turns: z.array(ThreadTurnSchema),
    /** Present only for linked history. Replies belong on the originating site. */
    readOnlySite: z.enum(["Vidysea", "PathLynks"]).optional(),
    quest:QuestContextSchema.optional(),
    /**
     * P1 U8 (D-093 4A): false when any turn was answered without storing its text (an under-18 student with no guardian-consent
     * signal). Those turns come back with empty `text`; absent means every turn's (redacted) text is stored.
     */
    textStored: z.boolean().optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Anonymous mode (scope item 2, A15a-c)
// ---------------------------------------------------------------------------

export const ANONYMOUS_STATES = ["ok", "no_sourced_answer", "sign_in_required", "escalated"] as const;
export const ANONYMOUS_COUNTER_KINDS = ["answered", "no_answer", "sign_in_required", "crisis"] as const;

/**
 * The anonymous turn's optional fields, everything except `text` (the route reads `text` itself so an over-long crisis message is still scanned).
 * 30 Nov unit 2: `invite` false = the host turned every sign-in invitation off (widget data-vc-signin-invite="false"); default true.
 */
/** 23 Dec (carry): three, so a talk about two countries is still whole after two more short questions. */
export const ANONYMOUS_CONTEXT_MAX_TURNS = 3;
export const ANONYMOUS_CONTEXT_Q_MAX = 500;
export const ANONYMOUS_CONTEXT_A_MAX = 1000;
/** 30 Nov unit 3: one earlier guest turn, kept in the widget's memory only (never storage), sent to resolve a follow-up question. */
export const AnonymousContextTurnSchema = z.object({ q: z.string().min(1).max(ANONYMOUS_CONTEXT_Q_MAX), a: z.string().max(ANONYMOUS_CONTEXT_A_MAX) }).strict();
/** D-177: the random chat id the widget keeps in sessionStorage; 16-64 URL-safe characters. The route treats any other value as "no chat id" (the turn is still answered). */
export const GUEST_CHAT_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
export const AnonymousTurnOptionsSchema = z
  .object({
    invite: z.boolean().default(true),
    /** D-177: optional guest chat id. Only read for a tenant listed in VC_GUEST_LOG_TENANTS; a value that does not match GUEST_CHAT_ID_PATTERN writes no row. */
    chatId: z.string().max(128).optional(),
    /** Unit 3: at most the last three guest turns (two until 23 Dec). Used only to resolve the current question's topic; never stored, logged or traced. */
    context: z.array(AnonymousContextTurnSchema).max(ANONYMOUS_CONTEXT_MAX_TURNS).optional(),
    ...PAGE_TURN_FIELDS,
  })
  .strict();
export const AnonymousTurnRequestSchema = AnonymousTurnOptionsSchema.extend({ text: z.string().min(1).max(MAX_TURN_TEXT_LENGTH) }).strict();

export const AnonymousTurnResponseSchema = z
  .object({
    state: z.enum(ANONYMOUS_STATES),
    message: z.string().max(8000).optional(),
    claims: z.array(ClaimSchema),
    sources: z.array(SourceSchema),
    /** Source trail step 5 (29 Nov 2026): set only when the reply came from the model's own knowledge, with no relevant source found. */
    answerBasis: z.enum(["model_knowledge", "web"]).optional(),
    /** 30 Nov "help, then tell": only ever true, on a PathLynks guest Career Library answer that also invites sign-in. */
    signInSuggested: z.literal(true).optional(),
    /** Guests receive ordinary tool cards only. */
    ui: BasicUiSurfaceSchema.optional(),
    /** 5 Dec: opens the site's own search beside the chat (HostActionSchema). Never stored; absent on crisis, sign-in, helpline and error replies. */
    hostAction: HostActionSchema.optional(),
  })
  .strict();

/**
 * The ONLY thing anonymous mode may persist: date, kind, count. Strict, so a text, IP or identifier
 * field cannot be added without this test-guarded schema changing (D-088 Q7; A15a).
 */
export const AnonymousCounterSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    kind: z.enum(ANONYMOUS_COUNTER_KINDS),
    count: z.number().int().min(0),
  })
  .strict();

// ---------------------------------------------------------------------------
// Limits (scope items 1, 11; D-088 Q5; A23)
// ---------------------------------------------------------------------------

export const AudioFormatSchema = z
  .object({
    format: z.literal("pcm16"),
    inputSampleRateHz: z.literal(16000),
    outputSampleRateHz: z.literal(24000),
  })
  .strict();

const positiveInt = z.number().int().positive();

export const LimitsConfigSchema = z
  .object({
    requestsPerMinute: positiveInt,
    anonymousRequestsPerMinute: positiveInt,
    voiceMinutesPerMonth: positiveInt,
    voiceSessionMaxMinutes: positiveInt,
    crisisMaxAudioMsAfterTrigger: positiveInt,
    audio: AudioFormatSchema,
  })
  .strict();
export type LimitsConfig = z.infer<typeof LimitsConfigSchema>;

/** D-088 defaults. Per-tenant overrides go through resolveLimits; this object is never mutated. */
export const DEFAULT_LIMITS: LimitsConfig = Object.freeze({
  requestsPerMinute: 30,
  anonymousRequestsPerMinute: 10,
  voiceMinutesPerMonth: 60,
  voiceSessionMaxMinutes: 20,
  crisisMaxAudioMsAfterTrigger: 2000,
  audio: Object.freeze({ format: "pcm16", inputSampleRateHz: 16000, outputSampleRateHz: 24000 } as const),
});

export const LimitsOverrideSchema = LimitsConfigSchema.omit({ audio: true })
  .extend({ audio: AudioFormatSchema.partial().strict() })
  .partial()
  .strict();

/** Defaults overlaid with one tenant's overrides. Throws on an unknown key or an invalid value. */
export function resolveLimits(overrides?: z.input<typeof LimitsOverrideSchema>): LimitsConfig {
  if (overrides === undefined) return DEFAULT_LIMITS;
  const o = LimitsOverrideSchema.parse(overrides);
  return LimitsConfigSchema.parse({ ...DEFAULT_LIMITS, ...o, audio: { ...DEFAULT_LIMITS.audio, ...(o.audio ?? {}) } });
}

// ---------------------------------------------------------------------------
// Synthetic ids (A6, A23): the sandbox tenant accepts only these
// ---------------------------------------------------------------------------

export const SYNTHETIC_STUDENT_ID_PREFIX = "syn-";

export function isSyntheticStudentId(studentId: string): boolean {
  return typeof studentId === "string" && studentId.startsWith(SYNTHETIC_STUDENT_ID_PREFIX) && studentId.length > SYNTHETIC_STUDENT_ID_PREFIX.length;
}

// ---------------------------------------------------------------------------
// Voice (scope item 1, A9, A9b, A19)
// ---------------------------------------------------------------------------

export const VoiceSessionResponseSchema = z
  .object({
    token: z.string().min(1).max(4096),
    wsUrl: z.string().regex(/^wss?:\/\/\S+$/),
    expiresAt: z.string().datetime(),
    sessionMaxMinutes: positiveInt,
    audio: AudioFormatSchema,
  })
  .strict();

export const VOICE_FLAG_REASONS = ["uncited_number", "named_speaker", "crisis_detected", "unverified_claim"] as const;
export const VOICE_SERVER_EVENT_TYPES = [
  "transcript.partial",
  "transcript.final",
  "answer.sources",
  "state",
  "flag",
  "confirm",
  "error",
  "interrupted", // 28 Dec: the student talked over the answer; the client drops audio it has queued
] as const;
export const VOICE_CLIENT_EVENT_TYPES = ["start", "interrupt", "end", "confirm"] as const;

const eventId = z.string().min(1).max(128);
const role = z.enum(["user", "assistant"]);

/** Server -> client. Audio travels as binary PCM16 frames outside this JSON union. Each event carries an id for `lastEventId` resume. */
export const VoiceServerEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("transcript.partial"), eventId, role, text: z.string().max(8000) }).strict(),
  z.object({ type: z.literal("transcript.final"), eventId, role, text: z.string().max(8000), turnId: z.string().min(1).max(128).optional() }).strict(),
  z.object({ type: z.literal("answer.sources"), eventId, sources: z.array(SourceSchema), claims: z.array(ClaimSchema) }).strict(),
  z.object({ type: z.literal("state"), eventId, state: z.enum(TURN_STATES) }).strict(),
  z.object({ type: z.literal("flag"), eventId, reason: z.enum(VOICE_FLAG_REASONS), detail: z.string().max(500).optional() }).strict(),
  z.object({ type: z.literal("confirm"), eventId, fact: z.object({ key: z.string().min(1).max(128), value: z.string().min(1).max(1000), candidateId: z.string().min(1).max(128).optional(), expectedVersion: z.string().min(1).max(128).optional(), currentValue: z.string().min(1).max(1000).optional() }).strict(), threadId: eventId.optional(), promptId: eventId.optional(), question: z.string().min(1).max(2400).optional() }).strict(),
  z.object({ type: z.literal("error"), eventId, code: z.string().min(1).max(64), message: z.string().max(500) }).strict(),
  z.object({ type: z.literal("interrupted"), eventId }).strict(),
]).superRefine((event, ctx) => {
  if (event.type === "confirm" && ((event.fact.candidateId === undefined) !== (event.fact.expectedVersion === undefined))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "candidate and version must be paired" });
  }
});
export type VoiceServerEvent = z.infer<typeof VoiceServerEventSchema>;

/** Client -> server control messages (audio is binary PCM16 frames). */
export const VoiceClientEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start"), threadId: z.string().min(1).max(128), lastEventId: eventId.optional(), lang: z.enum(["en", "hi", "hi-Latn"]).optional() }).strict(),
  z.object({ type: z.literal("interrupt") }).strict(),
  z.object({ type: z.literal("end") }).strict(),
  z.object({ type: z.literal("confirm"), key: z.string().min(1).max(128), accepted: z.boolean(), value: z.string().min(1).max(1000).optional(), candidateId: eventId.optional(), expectedVersion: eventId.optional(), threadId: eventId.optional(), promptId: eventId.optional() }).strict(),
]).superRefine((event, ctx) => {
  if (event.type === "confirm" && (event.candidateId !== undefined || event.expectedVersion !== undefined)
    && (event.candidateId === undefined || event.expectedVersion === undefined || event.value === undefined)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "candidate decision needs candidate, version and displayed value" });
  }
});
export type VoiceClientEvent = z.infer<typeof VoiceClientEventSchema>;
