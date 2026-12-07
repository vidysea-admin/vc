/**
 * Product-first tool catalog (2 Dec 2026, unit B). A CLOSED list of the platform's own tools, built from `VIDYSEA_RECIPES` (navigate.ts).
 * The guest judge may name up to two ids; the engine renders fixed lines from this table (never model text). No link is invented: every
 * entry reads its label, purpose, auth and link from an existing recipe (see tests/tool-catalog.test.ts).
 */
import { A2UI_BASIC_CATALOG_V09, A2UI_VERSION, UiSurfaceSchema, type Source, type UiComponent, type UiSurface } from "@vc/schemas";
import { crisisGuard } from "../guards/crisis.js";
import { PATHLYNKS_PREPROD, VIDYSEA_PREPROD, VIDYSEA_RECIPES, recipeLink, type SiteSearch } from "./navigate.js";

export const CATALOG_INTENTS = ["find", "compare", "apply", "fund", "test-prep", "visa", "career", "stream"] as const;
export type CatalogIntent = (typeof CATALOG_INTENTS)[number];
export type CatalogPlatform = "vidysea" | "pathlynks";

export interface CatalogTool {
  readonly id: string;
  readonly label: string;
  readonly purpose: string;
  readonly auth: "guest" | "signed-in";
  /** The existing recipe path (with its `?section=` where the recipe has one). */
  readonly link: string;
  readonly intents: readonly CatalogIntent[];
  /** Id of the usual next tool. */
  readonly next?: string;
  readonly platform: CatalogPlatform;
  /** The `VIDYSEA_RECIPES` id this entry reads its label, purpose and link from. */
  readonly recipe: string;
  /** Hindi (Devanagari) and Roman Hinglish purposes, same meaning as `purpose`. */
  readonly purposeHi: string;
  readonly purposeHiLatn: string;
  /** `false` = the page has no chat widget on the live site yet, so the tool is never offered (see `toolsForSite`). Absent = mounted. */
  readonly widgetMounted?: false;
}

// [catalog id, recipe id, platform, intents, next]. Label, purpose, auth and link come from the recipe, so nothing here can drift or invent a page.
const SPEC: readonly (readonly [string, string, CatalogPlatform, readonly CatalogIntent[], string?])[] = [
  ["ai_finder", "ai_finder", "vidysea", ["find"], "university_finder"],
  ["university_finder", "university_finder", "vidysea", ["find"], "college_compare"],
  ["college_compare", "college_compare", "vidysea", ["compare"], "course_compare"],
  ["course_compare", "course_compare", "vidysea", ["compare"], "applications"],
  ["mbbs_guide", "mbbs_abroad", "vidysea", ["find"]],
  ["shortlist", "shortlist", "vidysea", ["find", "apply"], "applications"],
  ["journey_map", "journey_map", "vidysea", ["apply"], "applications"],
  ["applications", "applications", "vidysea", ["apply"], "documents"],
  ["documents", "documents", "vidysea", ["apply"], "visa"],
  ["profile_strength", "profile_strength", "vidysea", ["apply"], "documents"],
  ["scholarships", "scholarships", "vidysea", ["fund"], "scholarship_finder"],
  ["scholarship_finder", "scholarship_finder", "vidysea", ["fund"], "loan_estimator"],
  ["cost_calculator", "cost_calculator", "vidysea", ["fund"], "loan_estimator"],
  ["loan_estimator", "loan_estimator", "vidysea", ["fund"]],
  ["test_requirements", "test_requirements", "vidysea", ["test-prep"], "applications"],
  ["visa", "visa", "vidysea", ["visa"]],
  ["visa_readiness", "visa_readiness", "vidysea", ["visa"], "visa"],
  ["vidysea_career_library", "career_library", "vidysea", ["career"], "vidysea_discover"],
  ["vidysea_discover", "discover", "vidysea", ["career"], "vidysea_career_library"],
  ["career_library", "career_library", "pathlynks", ["career"], "discover"],
  ["discover", "discover", "pathlynks", ["career", "stream"], "my_matches"],
  ["my_matches", "my_matches", "pathlynks", ["career", "stream"], "subject_selection"],
  ["subject_selection", "subject_selection", "pathlynks", ["stream"], "my_roadmap"],
  ["my_roadmap", "my_roadmap", "pathlynks", ["career"]],
];

// Hindi and Hinglish purposes, keyed by catalog id (every entry must have both; tests enforce it).
const PURPOSE_HI: Readonly<Record<string, readonly [string, string]>> = {
  ai_finder: ["अपने देश, बजट और विषय के बारे में कुछ सवालों के जवाब दें और अपने लिए सही प्रोग्राम की रैंक वाली सूची पाएं।", "Apne desh, budget aur subject ke bare mein kuch sawalon ke jawab dein aur apne liye sahi programmes ki ranked list paayein."],
  university_finder: ["देश, विषय और बजट के हिसाब से यूनिवर्सिटी और प्रोग्राम खोजें, फिर फीस और जानकारी के लिए कोई नतीजा खोलें।", "Desh, subject aur budget ke hisab se universities aur programmes khojein, phir fees aur details ke liye koi result kholein."],
  college_compare: ["कॉलेज या यूनिवर्सिटी को रैंकिंग, फीस और बाकी बातों पर साथ-साथ रखकर देखें।", "Colleges ya universities ko ranking, fees aur baaki baaton par saath-saath rakhkar dekhein."],
  course_compare: ["कोर्स या प्रोग्राम को साथ-साथ रखकर देखें और अपने लक्ष्य के लिए सबसे सही चुनें।", "Courses ya programmes ko saath-saath rakhkar dekhein aur apne goal ke liye sabse sahi chunein."],
  mbbs_guide: ["MBBS की शुरुआत यहां से करें: भारत या विदेश चुनें, फिर अपना NEET स्कोर डालकर मेल खाते कॉलेज देखें।", "MBBS ki shuruaat yahan se karein: India ya abroad chunein, phir apna NEET score daalkar match karte colleges dekhein."],
  shortlist: ["आपके सेव किए प्रोग्राम, काउंसलर वेरिफिकेशन और प्राथमिकता के साथ।", "Aapke save kiye programmes, counsellor verification aur priority ke saath."],
  journey_map: ["एक प्रोग्राम के लिए रिसर्च से पहुंचने तक की पांच चरणों की कदम-दर-कदम योजना।", "Ek programme ke liye research se pahunchne tak ki paanch charanon ki kadam-dar-kadam yojana."],
  applications: ["हर शॉर्टलिस्ट किए प्रोग्राम के लिए आवेदन शुरू करें और उसे ट्रैक करें।", "Har shortlist kiye programme ke liye application shuru karein aur use track karein."],
  documents: ["अपने दस्तावेज़ अपलोड करें, काउंसलर के अनुरोधों का जवाब दें और चेकलिस्ट देखें।", "Apne documents upload karein, counsellor ke requests ka jawab dein aur checklist follow karein."],
  profile_strength: ["देखें कि एडमिशन के लिए आपकी प्रोफ़ाइल कितनी मज़बूत है और दस्तावेज़ों में कहां कमी है।", "Dekhein ki admission ke liye aapki profile kitni majboot hai aur documents mein kahan kami hai."],
  scholarships: ["AI से स्कॉलरशिप सुझाव, जिन्हें आप सेव और ट्रैक कर सकते हैं।", "AI se scholarship suggestions, jinhe aap save aur track kar sakte hain."],
  scholarship_finder: ["अपनी राष्ट्रीयता, लक्ष्य देश और क्षेत्र के आधार पर वे स्कॉलरशिप खोजें जिनके लिए आप पात्र हो सकते हैं।", "Apni nationality, target country aur field ke aadhar par woh scholarships khojein jinke liye aap eligible ho sakte hain."],
  cost_calculator: ["किसी यूनिवर्सिटी में पढ़ने की ट्यूशन, रहने और एकमुश्त लागत का अनुमान लगाएं।", "Kisi university mein padhne ki tuition, rehne aur ek-baar ki costs ka anumaan lagayein."],
  loan_estimator: ["अपनी फंडिंग की कमी, लोन की राशि, EMI और लेंडर के विकल्प देखें।", "Apni funding ki kami, loan amount, EMI aur lender options dekhein."],
  test_requirements: ["हर शॉर्टलिस्ट किए प्रोग्राम के लिए ज़रूरी टेस्ट, आपकी तारीखों और स्कोर के साथ।", "Har shortlist kiye programme ke liye zaroori tests, aapki dates aur scores ke saath."],
  visa: ["हर आवेदन के लिए वीज़ा चेकलिस्ट और स्टेटस।", "Har application ke liye visa checklist aur status."],
  visa_readiness: ["अपने वीज़ा दस्तावेज़ और फंड जांचें, फिर AI मॉक इंटरव्यू से अभ्यास करें।", "Apne visa documents aur funds jaanchein, phir AI mock interview se practice karein."],
  vidysea_career_library: ["श्रेणी के हिसाब से करियर देखें और किसी को खोलकर जानें कि उसमें क्या होता है।", "Category ke hisab se careers dekhein aur kisi ko kholkar jaanein ki usmein kya hota hai."],
  vidysea_discover: ["पांच छोटे सवालों के जवाब दें और देखें कि आपके काम करने के तरीके से कौन से करियर क्षेत्र मेल खाते हैं।", "Paanch chhote sawalon ke jawab dein aur dekhein ki aapke kaam karne ke tareeke se kaun se career areas match karte hain."],
  career_library: ["श्रेणी के हिसाब से करियर देखें और किसी को खोलकर जानें कि उसमें क्या होता है।", "Category ke hisab se careers dekhein aur kisi ko kholkar jaanein ki usmein kya hota hai."],
  discover: ["पांच छोटे सवालों के जवाब दें और देखें कि आपके काम करने के तरीके से कौन से करियर क्षेत्र मेल खाते हैं।", "Paanch chhote sawalon ke jawab dein aur dekhein ki aapke kaam karne ke tareeke se kaun se career areas match karte hain."],
  my_matches: ["अपनी शीर्ष करियर श्रेणियां देखें और जानें कि हर एक आपके कितने अनुकूल है।", "Apni top career categories dekhein aur jaanein ki har ek aapke kitni anukool hai."],
  subject_selection: ["अपनी करियर श्रेणियों के आधार पर विषय और बोर्ड की पसंद चुनें।", "Apni career categories ke aadhar par subjects aur board ki pasand chunein."],
  my_roadmap: ["अपने लक्ष्य यूनिवर्सिटी के लिए सुधार योजना और लक्ष्यों के साथ अपना करियर रोडमैप देखें।", "Apne target university ke liye improvement plan aur goals ke saath apna career roadmap dekhein."],
};
// The one entry whose recipe label is not accurate for the page (the shared /mbbs/student guide holds both the NEET and the abroad flows).
const OVERRIDE: Readonly<Record<string, { label: string; purpose: string }>> = {
  mbbs_guide: { label: "MBBS Guide for Students", purpose: "Start here for MBBS: choose India or abroad, then enter your NEET score to see matching colleges." },
};
/** Entries whose page has no chat widget on the live site yet, or that most students can not open; never offered until that changes.
 * my_roadmap: /my-roadmap goes to /404 until the student has a combined report (PathLynks tester, signed-in check, 2 Dec).
 * VC-74 (2 Dec): /mbbs/student now shows the chat (Vidysea site PR #205), so mbbs_guide is offered again. */
const NO_WIDGET: ReadonlySet<string> = new Set(["my_roadmap"]);

function build(): readonly CatalogTool[] {
  const out: CatalogTool[] = [];
  for (const [id, recipeId, platform, intents, next] of SPEC) {
    const r = VIDYSEA_RECIPES.find((x) => x.id === recipeId);
    const link = r ? recipeLink(r) : undefined;
    if (!r || link === undefined) continue; // a recipe that is gone or unsafe takes its catalog entry with it
    const ov = OVERRIDE[id];
    const hi = PURPOSE_HI[id];
    if (!hi) continue; // an entry without its Hindi and Hinglish purposes is not offered
    out.push(Object.freeze({
      id, label: ov?.label ?? r.label, purpose: ov?.purpose ?? r.purpose, purposeHi: hi[0], purposeHiLatn: hi[1], ...(NO_WIDGET.has(id) ? { widgetMounted: false as const } : {}), auth: r.auth === "public" ? "guest" : "signed-in", link,
      intents: Object.freeze([...intents]) as readonly CatalogIntent[], ...(next ? { next } : {}), platform, recipe: recipeId,
    }) as CatalogTool);
  }
  return Object.freeze(out);
}

export const TOOL_CATALOG: readonly CatalogTool[] = build();
const BY_ID: ReadonlyMap<string, CatalogTool> = new Map(TOOL_CATALOG.map((t) => [t.id, t]));

/** Only a known id resolves; anything else (including "__proto__" or a number) is undefined. */
export function catalogTool(id: unknown): CatalogTool | undefined {
  return typeof id === "string" ? BY_ID.get(id) : undefined;
}

/** The platform a partner key stands for; any other partner has no catalog. */
export function platformOfPartner(partner: string | undefined): CatalogPlatform | undefined {
  return partner === "vidysea-dev" ? "vidysea" : partner === "pathlynks-preprod" ? "pathlynks" : undefined;
}

/**
 * Strict parse of the judge's `tools` field: an array of strings, each a known id, de-duplicated, order kept. Anything that is not an array is
 * `undefined` (no tool verdict, so the old promo fallback applies); unknown ids and non-strings are dropped.
 */
export function parseJudgeTools(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids: string[] = [];
  for (const x of raw.slice(0, 20)) {
    const t = catalogTool(x);
    if (t && !ids.includes(t.id)) ids.push(t.id);
  }
  return ids;
}

/** The judge's ids narrowed to the current site, at most two. */
export function toolsForSite(ids: readonly string[], partner: string | undefined): CatalogTool[] {
  const platform = platformOfPartner(partner);
  if (!platform) return [];
  const out: CatalogTool[] = [];
  for (const id of ids) {
    const t = catalogTool(id);
    if (t && t.widgetMounted !== false && t.platform === platform && !out.includes(t)) out.push(t);
    if (out.length === 2) break;
  }
  return out;
}

/**
 * B2-5 (5 Dec, scorecard fix order): links by intent, decided in code. 19 of 54 non-stress guest answers carried a link because only the judge
 * model picked tools (none on a timeout or a "none" pick). A closed word table per intent, English, Roman Hinglish and Devanagari, read on NFD
 * lower-case text; first matching rows win, at most two tools, current site only. The caller keeps every existing exclusion (crisis, stress,
 * sign-in, decline, visa/application fee, small talk).
 */
// Pattern and text are both NFC, so a nukta letter (ज़, ढ़, फ़) matches however it was typed.
const W = (s: string) => new RegExp(s.normalize("NFC"), "iu");
const INTENT_RULES: readonly { readonly test: RegExp; readonly vidysea: readonly string[]; readonly pathlynks: readonly string[] }[] = [
  // Career choice: Discover quiz first, then the Career Library.
  { test: W(String.raw`\bcareers?\b|\bnaukri\b|\bjob\s+options?\b|\bkya\s+ban(?:u|oon|na)\b|\bwhat\s+should\s+i\s+become\b|\b(?:become|be)\s+an?\s+(?!better\b|good\b|happier\b|nicer\b|person\b|stronger\b|happy\b|free\b|alone\b|honest\b)[a-z]|\bafter\s+(?:12th|class\s+12|10th|graduation)\b|\b(?:12th|10th|graduation)\s+ke\s+baad\b|(?:12वीं|10वीं|बारहवीं)\s*के\s*बाद|\bconfused\s+about\s+(?:my\s+)?(?:future|career|options)\b|\bjobs?\s+(?:kaise|options|after|pays?)\b|\bwhich\s+jobs?\b|\bban(?:na|ne|u|oon)\s+(?:hai|ke|ka|kaise)\b|बनना|बनने|\bwhich\s+(?:field|stream)\b|\bstream\s+(?:after|choice|selection|for|lu|lun|lena|chun|choose)\b|\bkaise\s+ban(?:e|en|u|oon|na)\b|\bsalar(?:y|ies)\s+(?:kitni|kya|of|for|in|after|milti|hoti|range|package)\b|\b(?:how\s+much|average|starting|kitni)\s+salary\b|\bwhat\s+does\s+an?\s+[a-z]+(?:\s+[a-z]+)?\s+do\b|करियर|कैरियर|नौकरी|क्या\s*बन|कैसे\s*बन|सैलरी|वेतन`), vidysea: ["vidysea_discover", "vidysea_career_library"], pathlynks: ["discover", "career_library"] },
  // A field against a field ("engineering vs medical") is a career or stream choice, not a college comparison.
  { test: W(String.raw`(?=[\s\S]*(?:\bvs\.?\b|\bversus\b|\bor\b|\bya\b|\bbetter\b|\bkaun\s*sa\b|या|बेहतर))(?=[\s\S]*\b(?:engineering|medical|medicine|commerce|arts|science|humanities|law|design|business|management|finance|psychology)\b[\s\S]*\b(?:engineering|medical|medicine|commerce|arts|science|humanities|law|design|business|management|finance|psychology)\b)`), vidysea: ["vidysea_discover", "course_compare"], pathlynks: ["discover", "career_library"] },
  // English and admission tests.
  { test: W(String.raw`\b(?:ielts|toefl|pte|duolingo|gre|gmat|ucat|lsat|mcat)\b|\b(?:sat|act)\s+(?:score|scores|exam|test|prep|preparation|kya|क्या)|\bsat\s*(?:or|vs|\/)\s*act\b|आईईएलटीएस|टोफेल|जीआरई`), vidysea: ["test_requirements"], pathlynks: [] },
  // Course or college choice between options.
  { test: W(String.raw`(?=[\s\S]*(?:\bcompare\b|\bvs\.?\b|\bversus\b|\bbetter\b|\bdifference\s+between\b|\btulna\b|\bbehtar\b|तुलना|बेहतर))(?=[\s\S]*(?:\bcourses?\b|\bprogram(?:me)?s?\b|\bdegrees?\b|\bbranch\b|\b(?:b\.?tech|m\.?tech|bsc|msc|bba|bca|mba|ms|be|ba|bcom)\b|कोर्स))`), vidysea: ["course_compare"], pathlynks: [] },
  { test: W(String.raw`\bcompare\b|\bvs\.?\b|\bversus\b|\bdifference\s+between\b|\btulna\b|तुलना`), vidysea: ["college_compare"], pathlynks: [] },
  // Visa (a visa/application FEE ask never reaches here: the caller's topic guard drops it).
  { test: W(String.raw`\bvisas?\b|वीज़?ा|वीजा`), vidysea: ["visa_readiness"], pathlynks: [] },
  // Money: scholarships, loans and EMIs, then study cost.
  { test: W(String.raw`\bscholarships?\b|\bfunding\b|छात्रवृत्ति|स्कॉलरशिप`), vidysea: ["scholarship_finder", "loan_estimator"], pathlynks: [] },
  { test: W(String.raw`\bloans?\b|\bemi\b|लोन|ऋण`), vidysea: ["loan_estimator", "cost_calculator"], pathlynks: [] },
  { test: W(String.raw`\bfees?\b|\bcosts?\b|\btuition\b|\bexpenses?\b|\bbudget\s+(?:for|of|is|hai|kitna|mein|me)\b|\b(?:low|my|tight|limited)\s+budget\b|\bkharch[ae]?\b|\bpais[ae]\s+(?:kitn[ae]|lag|chahiye)|\b(?:kitn[ae]|study\s+ke\s+liye)\s+pais[ae]\b|पैस[ाे]|\bliving\s+(?:cost|expenses?)\b|फ़?ीस|खर्च|लागत`), vidysea: ["cost_calculator", "loan_estimator"], pathlynks: [] },
  // Finding where to study.
  { test: W(String.raw`\bmbbs\b|\bneet\b|एमबीबीएस`), vidysea: ["mbbs_guide"], pathlynks: [] },
  { test: W(String.raw`\buniversit(?:y|ies)\b|\bcolleges?\b|\bcourses?\b(?!\s+of\b)|\bprogram(?:me)?s?\b|\b(?:masters?|bachelors?)\s+(?:in|degree|abroad|from|program|programme|course|karna|kaise)\b|\b(?:do|doing|pursue|for)\s+(?:a\s+)?(?:masters?|bachelors?)\b|\ba\s+(?:masters|master's|bachelors|bachelor's)\b|\bnursing\b|\bcountry\s+to\s+study\b|\bcheapest\s+(?:country|countries|university|universities|college|colleges)\b|\bvidh?esh\b|\b(?:mba|btech|b\.tech|mtech|bsc|msc|phd)\b|\bms\s+(?:in|abroad|course|program|from|karna|kaise|degree)\b|\bstudy\s+(?:in|abroad)\b|\babroad\b|\bpadhai\b|\badmissions?\s+(?:in|for|process|kaise|abroad)\b|\b(?:get|take|apply\s+for)\s+admission\b|यूनिवर्सिटी|विश्वविद्यालय|मास्टर्स|मास्टर|बैचलर्स|बीटेक|एमबीए|कॉलेज|कोर्स|पढ़ाई|पढाई|विदेश|दाखिला|एडमिशन`), vidysea: ["ai_finder", "university_finder"], pathlynks: [] },
];
const PLATFORM_PRICE = /\bhow\s+much\s+(?:does|is|do|will)\s+(?:the\s+)?(?:vidysea|pathlynks)(?:\s+(?:cost|charge|subscription))?|\b(?:is|are)\s+(?:the\s+)?(?:vidysea|pathlynks)(?:\s+(?:tools|app|subscription))?\s+free\b|\b(?:cost|price|pricing|fees?|charges?|subscription)\s+(?:of\s+)?(?:the\s+)?(?:vidysea|pathlynks)(?:\s+subscription)?|\b(?:vidysea|pathlynks)(?:\s+(?:ka|ki|ke))?\s+(?:price|pricing|subscription|charges?|fees?|cost)\b|\b(?:vidysea|pathlynks)\s+(?:free|kitn[ae])\b(?:\s+(?:hai|ka|ki|ke))*/giu;
/** Contract: the caller applies the topic guard (`catalogToolGuard` in graph.ts: visa/application fee, small talk) and the reply-kind
 *  exclusions (crisis, stress, decline, sign-in, a "possible" verdict) BEFORE calling; this table alone would match "visa fee". */
export function intentToolsFor(text: string, partner: string | undefined): CatalogTool[] {
  const platform = platformOfPartner(partner);
  if (!platform) return [];
  const t0 = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase();
  // "How much does Vidysea cost?" / "Is Vidysea free?" ask about the platform itself: that phrase is removed and the rest of the ask is read,
  // so "Is Vidysea free to find universities in Canada?" still gets the finders and the price ask alone gets nothing.
  const t = t0.replace(PLATFORM_PRICE, " ");
  const ids: string[] = [];
  for (const rule of INTENT_RULES) {
    if (ids.length >= 2) break;
    if (rule.test.test(t)) for (const id of rule[platform]) if (!ids.includes(id)) ids.push(id);
  }
  return toolsForSite(ids, partner);
}

// 6 Dec (PL-57): "Okay, what should I do first?" after a career question names no intent of its own. A closed list of next-step phrases
// (English, Roman Hinglish, Devanagari) takes the tools of the earlier question instead. Only tool ids cross; nothing of the earlier text is shown.
const NEXT_STEP_RE = new RegExp(String.raw`^\s*(?:(?:ok(?:ay)?|so|then|fine|alright|theek\s+hai|accha|achha|to|toh|तो|ठीक\s*है|अच्छा)[\s,.!]+)?(?:what\s+(?:should|do|can)\s+i\s+do\s+(?:first|next|now)|what\s+(?:next|now|is\s+the\s+first\s+step|first)|where\s+(?:do|should|can)\s+i\s+start|how\s+(?:do|should)\s+i\s+(?:start|begin)|(?:the\s+)?first\s+step|(?:ab\s+)?(?:pehle|pahle|sabse\s+pehle|aage)\s+kya\s+(?:karu|karun|karoon|karna\s+(?:hai|chahiye)|kare|karein)|(?:shuru(?:aat)?\s+)?kaha(?:n|an)?\s+se\s+shuru(?:aat)?\s+(?:karu|karun|karoon|kare|karein)|(?:अब\s*)?(?:पहले|सबसे\s*पहले|आगे)\s*क्या\s*(?:करूँ|करूं|करना\s*(?:है|चाहिए)|करें)|(?:शुरुआत|शुरू)\s*कहा[ँं]?\s*से\s*(?:करूँ|करूं|करें))\s*[?.!]*\s*$`.normalize("NFC"), "iu");
/** The intent tools for a turn; a bare next-step follow-up reads the last earlier question instead (same table, same site). */
export function intentToolsForTurn(text: string, partner: string | undefined, context?: readonly { readonly q: string }[]): CatalogTool[] {
  const own = intentToolsFor(text, partner);
  if (own.length > 0) return own;
  const lastQ = context?.at(-1)?.q ?? "";
  if (lastQ === "" || !NEXT_STEP_RE.test((text ?? "").slice(0, 200).normalize("NFC"))) return [];
  return intentToolsFor(lastQ, partner);
}

/**
 * B2-1 step 1 (6 Dec 2026): the provisional line a guest sees within about a second, while the full answer is still being written. Code only:
 * one fixed sentence per reply language plus the tools `intentToolsFor` already picked. It never holds the student's words, and a stress,
 * distress or crisis-shaped text gets none (the real reply, with its helpline, is the only answer to those).
 * Hindi and Hinglish sentences: not yet vetted by a Hindi speaker.
 */
const LEAD_TEXT: Readonly<Record<Lang, string>> = Object.freeze({
  en: "Working on your answer. Meanwhile, this may help:",
  "hi-Latn": "Aapka jawab taiyaar ho raha hai. Tab tak yeh kaam aa sakta hai:",
  hi: "आपका जवाब तैयार हो रहा है। तब तक यह काम आ सकता है:",
});
export function leadFor(text: string, partner: string | undefined, lang: Lang): { text: string; tools: CatalogTool[] } | undefined {
  const raw = (text ?? "").slice(0, 2000);
  if (crisisGuard(raw).level !== "none") return undefined;
  if (DISTRESS.test(raw.normalize("NFC").toLowerCase().replace(/़/gu, ""))) return undefined;
  const tools = intentToolsFor(raw, partner);
  if (tools.length === 0) return undefined;
  return { text: LEAD_TEXT[lang] ?? LEAD_TEXT.en, tools };
}

// ---- B2-3 (5 Dec 2026): curated figures for drift-prone facts ----
// The same build gave the Germany blocked account as 11,904 euros (F9) and about 11,200 (H4). A figure that students act on comes from this
// table only: an official https source, the date it was read there, and one fixed line per reply language. The model is told the figure
// (figureHint) and the reply carries the fixed line. Re-check every row against its source before its asOf is a year old.
// Hindi and Hinglish lines: not yet vetted by a Hindi speaker.
export interface CuratedFigure {
  readonly id: string;
  readonly asOf: string;
  readonly source: { readonly title: string; readonly url: string };
  /** The figure in plain English for the model hint (no link). */
  readonly fact: string;
  readonly lines: Readonly<Record<Lang, string>>;
}
// Review 5 Dec: bare "funds", "expenses" and "maintenance" matched "scholarship funds" and "building maintenance"; they now need a funds context.
const MONEY_ASK = W(String.raw`\bblocked\s+account|\bsperrkonto|ब्लॉक्ड\s*अकाउंट|\bproof\s+of\s+(?:funds|finance|financial)|\bfinancial\s+(?:proof|requirements?)|\b(?:funds?|money|balance)\s+(?:needed|required|to\s+show|for\s+(?:the\s+)?(?:student\s+)?visa)|\bhow\s+(?:much|many)\s+(?:funds?|money)|\bmaintenance\s+funds?|\bvisa\s+funds?|\bbank\s+(?:balance|statement)|\bliving\s+(?:cost|costs|expenses)|\bcost\s+of\s+(?:living|studying|study)|\bcosts?\s+to\s+(?:study|live)|\bhow\s+much\s+(?:does|will|would)\s+it\s+cost|\btotal\s+cost|\bexpensive\b|\bbudget\s+(?:for|to|of|is|hai|kitna|mein|me)\b|\b(?:my|tight|limited|total)\s+budget\b|\bkharch(?:a|aa|e)?\b|खर्च|\bpais[ae]\b|पैस[ाे]|\brehne\s+ka\b|रहने\s*का`);
// A tuition or fee ask with no living-cost word is about the course, not the funds rule.
const TUITION_ONLY = W(String.raw`\btuition\b|ट्यूशन|\bfees?\b|फीस`);
const LIVING = W(String.raw`\bliving\b|\blive\b|\brehne\b|रहने|\bblocked\b|\bsperrkonto\b|ब्लॉक्ड|\bvisa\b|वीजा|\bfunds?\b|\bmaintenance\b|\bbank\b`);
// Text is read with the Devanagari nukta removed (ख़र्चा = खर्चा, वीज़ा = वीजा), so the patterns are written without it.
const VISA_FEE = W(String.raw`\bvisa\s+(?:fee|fees|charges?)\b|\bvisa\s+(?:ki|ka|ke)\s+(?:fee|fees)\b|वीजा\s*(?:की|का|के)\s*फीस`);
// Review 5 Dec: distress words the stress check misses ("dar lag raha", "घबराहट") never get a figure; the safety screen still runs.
// Cycle 2: "stressed", "thak gaya", "sab bekaar", "want to die", "jeene ka mann nahi" also missed the stress check.
const DISTRESS = W(String.raw`\b(?:scared|anxious|anxiety|panic|depressed|hopeless|stress|stressed|tension|overwhelmed|suicid\w*|ghabra\w*|ro\s+rah[ai]|bekaa?r|pareshaan|pareshan)\b|\bthak\s+(?:gaya|gayi|gai|chuka|chuki)\b|\bkhatam\s+kar|\b(?:want|wanna|going)\s+to\s+die\b|\bkill\s+myself\b|\bend\s+(?:my|it)\b|\bjeene\s+ka\s+mann?\b|\bmann?\s+nahi\s+lag|\bmar\s+ja|तनाव|परेशान|बेकार|थक\s*गय|जीने\s*का\s*मन|मन\s*नहीं\s*लग|खत्म\s*कर|\budaa?s\b|\bfeel\s+like\s+a\s+failure\b|\bsab\s+khatam\b|\bmeaningless\b|\bcan'?t\s+take\s+(?:it|this)\b|\bpointless\b|उदास|सब\s*खत्म|\bdar\s+lag|डर\s*लग|घबरा|मर\s*जा|रो\s*रह|आत्महत्या`);
const GERMANY = W(String.raw`\bgermany\b|\bdeutschland\b|\bjarman[iy]\b|\bberlin\b|\bmunich\b|जर्मनी|बर्लिन|म्यूनिख|\bblocked\s+account|\bsperrkonto|ब्लॉक्ड\s*अकाउंट`);
// Cycle 2: a blocked account or Sperrkonto ask that names another country ("Austria blocked account") is not the German rule.
const OTHER_COUNTRY = W(String.raw`\b(?:austria|canada|usa|u\.s\.a?|america|australia|france|ireland|netherlands|italy|spain|new\s+zealand|singapore|dubai|japan|sweden|switzerland)\b|ऑस्ट्रिया|कनाडा|अमेरिका|ऑस्ट्रेलिया|फ्रांस`);
const UK = W(String.raw`\buk\b|\bu\.k\.|\bunited\s+kingdom\b|\bbritain\b|\bengland\b|\blondon\b|\bscotland\b|\bwales\b|यूके|ब्रिटेन|इंग्लैंड|लंदन|यूनाइटेड\s*किंगडम`);
const DE_URL = "https://india.diplo.de/in-en/service/2756350-2756350";
const UK_URL = "https://www.gov.uk/student-visa/money";
export const FIGURES: readonly CuratedFigure[] = Object.freeze([
  Object.freeze({
    id: "de_blocked_account", asOf: "2026-12-05",
    source: Object.freeze({ title: "German Missions in India: student visa", url: DE_URL }),
    fact: "for a German student visa, the German Missions in India accept a blocked account (Sperrkonto) of €11,904 for the first year, with at most €992 released per month, as one proof of funds; a formal obligation letter from a sponsor in Germany or a German or EU scholarship can be used instead",
    lines: Object.freeze({
      en: `Official figure (German Missions in India, checked 5 Dec 2026): one accepted proof of funds for a German student visa is a blocked account (Sperrkonto) of €11,904 for the first year, with at most €992 released each month; a sponsor's formal obligation letter or a scholarship can be used instead. ${DE_URL}`,
      "hi-Latn": `Official figure (German Missions in India, 5 Dec 2026 ko check kiya): Germany student visa ke liye funds dikhane ka ek tareeka pehle saal ka €11,904 ka blocked account (Sperrkonto) hai, jisme se har mahine zyada se zyada €992 milte hain; iski jagah Germany mein rehne wale sponsor ka formal obligation letter ya scholarship bhi chal sakti hai. ${DE_URL}`,
      hi: `आधिकारिक आँकड़ा (भारत में जर्मन मिशन, 5 दिसंबर 2026 को जाँचा): जर्मनी के स्टूडेंट वीज़ा के लिए पैसे दिखाने का एक तरीका पहले साल के लिए €11,904 का ब्लॉक्ड अकाउंट (Sperrkonto) है, जिसमें से हर महीने ज़्यादा से ज़्यादा €992 निकाले जा सकते हैं; इसकी जगह जर्मनी में रहने वाले स्पॉन्सर का औपचारिक दायित्व पत्र या स्कॉलरशिप भी दी जा सकती है। ${DE_URL}`,
    }),
  }),
  Object.freeze({
    id: "uk_living_funds", asOf: "2026-12-05",
    source: Object.freeze({ title: "GOV.UK: Student visa, money you need", url: UK_URL }),
    fact: "for a UK Student visa, GOV.UK sets the money to support yourself at £1,570 a month for a course in London or £1,203 a month outside London, for up to 9 months, held for at least 28 days in a row; the course fee for one academic year is needed on top",
    lines: Object.freeze({
      en: `Official figure (GOV.UK, checked 5 Dec 2026): for a UK Student visa you show living money of £1,570 a month for a course in London or £1,203 a month outside London, for up to 9 months, held for at least 28 days in a row; the course fee is counted on top. ${UK_URL}`,
      "hi-Latn": `Official figure (GOV.UK, 5 Dec 2026 ko check kiya): UK Student visa ke liye rehne ka kharcha dikhana hota hai: London ke course par har mahine £1,570 aur London ke bahar har mahine £1,203, zyada se zyada 9 mahine ke liye, kam se kam 28 din lagatar account mein; course fee iske upar alag se. ${UK_URL}`,
      hi: `आधिकारिक आँकड़ा (GOV.UK, 5 दिसंबर 2026 को जाँचा): यूके स्टूडेंट वीज़ा के लिए रहने का खर्च दिखाना होता है: लंदन के कोर्स पर हर महीने £1,570 और लंदन के बाहर हर महीने £1,203, ज़्यादा से ज़्यादा 9 महीने के लिए, कम से कम 28 दिन लगातार खाते में; कोर्स की फीस इसके ऊपर अलग से। ${UK_URL}`,
    }),
  }),
]);
/** The one curated figure a money ask about Germany or the UK needs, or undefined (other places, both places, the visa fee, no money word).
 *  Contract: the caller applies the reply-kind exclusions (crisis, stress, decline, sign-in, a "possible" verdict). */
export function figureFor(text: string): CuratedFigure | undefined {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  if (!MONEY_ASK.test(t) || VISA_FEE.test(t) || DISTRESS.test(t)) return undefined;
  if (TUITION_ONLY.test(t) && !LIVING.test(t)) return undefined;
  const de = GERMANY.test(t);
  const uk = UK.test(t);
  if (de === uk || OTHER_COUNTRY.test(t)) return undefined;
  return FIGURES.find((f) => f.id === (de ? "de_blocked_account" : "uk_living_funds"));
}
export function figureLine(f: CuratedFigure, lang: Lang): string {
  return f.lines[lang];
}
export function figureSource(f: CuratedFigure): Source {
  return { id: `figure-${f.id}`, kind: "web", title: f.source.title, url: f.source.url };
}
/** Fixed text added to the model and web question: the model uses this figure and no other amount for it. */
export function figureHint(text: string): string {
  const f = figureFor(text);
  return f ? ` Official figure to use: ${f.fact} (checked ${f.asOf}). Use exactly this figure and give no other amount for it.` : "";
}

/** 6 Dec (PL-56): the reply already names this tool's page, as its full link or as the bare site path ("free to use: /career-library"). */
export function toolNamedIn(text: string, t: CatalogTool): boolean {
  const url = toolUrl(t);
  if (text.includes(url)) return true;
  const path = new URL(url).pathname;
  if (path === "/" || path === "") return false;
  const esc = path.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(`(?:^|[\\s(:])${esc}(?=$|[\\s).,?!;:।])`, "mu").test(text);
}

/** No-model route: the closed intent an existing classifier tool name stands for (signed-in turns have no judge). */
const CLASSIFIER_INTENT: Readonly<Record<string, CatalogIntent>> = Object.freeze({
  vidysea_applications: "apply", vidysea_journey_maps: "apply", vidysea_shortlisted_programmes: "find",
  vidysea_visa: "visa", vidysea_saved_scholarships: "fund", vidysea_favourites: "find", pathlynks_quest_progress: "career",
});
export function toolsForClassifierTool(tool: string | undefined, partner: string | undefined, signedIn = true): CatalogTool[] {
  const intent = tool ? CLASSIFIER_INTENT[tool] : undefined;
  const platform = platformOfPartner(partner);
  if (!intent || !platform) return [];
  const all = TOOL_CATALOG.filter((t) => t.platform === platform && t.widgetMounted !== false && t.intents.includes(intent));
  // A signed-in student gets the tools that work on their own data first; a guest gets the public ones first. Stable within each group.
  const first = signedIn ? "signed-in" : "guest";
  return [...all.filter((t) => t.auth === first), ...all.filter((t) => t.auth !== first)].slice(0, 2);
}

export function toolUrl(t: CatalogTool): string {
  return (t.platform === "vidysea" ? VIDYSEA_PREPROD : PATHLYNKS_PREPROD) + t.link;
}
export function toolSource(t: CatalogTool): Source {
  return { id: `catalog-${t.id}`, kind: "web", title: t.label, url: toolUrl(t) };
}

type Lang = "en" | "hi-Latn" | "hi";
const HEAD: Readonly<Record<CatalogPlatform, Readonly<Record<Lang, string>>>> = Object.freeze({
  vidysea: Object.freeze({ en: "You can also use these on Vidysea:", "hi-Latn": "Aap Vidysea par ye tools bhi use kar sakte hain:", hi: "आप Vidysea पर ये टूल भी इस्तेमाल कर सकते हैं:" }),
  pathlynks: Object.freeze({ en: "You can also use these on PathLynks:", "hi-Latn": "Aap PathLynks par ye tools bhi use kar sakte hain:", hi: "आप PathLynks पर ये टूल भी इस्तेमाल कर सकते हैं:" }),
});
// Review B (3 Dec): the single-tool line built in navigate.ts (guestToolPromo: "You can also use University Finder on Vidysea to ...") has no
// fixed head; it and the heads above all start a line with one of these lead-ins.
const TOOL_LEAD_RE = new RegExp("(?:^|\\n)[ \\t]*(?:You can also use [^\\n]{1,80}? on (?:Vidysea|PathLynks)(?![\\p{L}\\p{N}])" +
  "|Aap (?:Vidysea|PathLynks) (?:ka|par) [^\\n]{1,80}? bhi use kar sakte hain|आप (?:Vidysea|PathLynks) (?:का|पर) [^\\n]{1,80}? भी इस्तेमाल कर सकते हैं)", "u");
// A tool named inside the answer itself ("Try the AI University Finder."): the catalog's own multi-word labels, in their written case and
// longest first, are a tool name, not a topic. Review C (3 Dec): never a looser pattern, which also removed a country or university in front.
const TOOL_NAME_RE = new RegExp("(?<![\\p{L}\\p{N}])(?:" + [...new Set(TOOL_CATALOG.map((t) => t.label))].filter((l) => l.includes(" ")).sort((a, b) => b.length - a.length)
  .map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[ -]")).join("|") + ")(?![\\p{L}\\p{N}])", "gu");
/**
 * The text of a reply without its appended tool lines (from the fixed lead line to the end) and without tool names inside the answer. Used
 * when an earlier reply is read for the names and topics it listed.
 */
export function withoutToolLines(text: string): string {
  let cut = text.length;
  for (const byLang of Object.values(HEAD)) for (const head of Object.values(byLang)) { const at = text.indexOf(head); if (at >= 0 && at < cut) cut = at; }
  const lead = TOOL_LEAD_RE.exec(text);
  if (lead && lead.index < cut) cut = lead.index;
  return text.slice(0, cut).replace(TOOL_NAME_RE, "").trimEnd();
}
/**
 * Length rule: the real answer is never shortened to fit a tool. Try both tools, then drop the second, then the first; if not even one fits the
 * answer goes out alone (undefined). `signInLine` is the existing sign-in line, added once when a picked tool needs an account.
 */
export function fitToolLines(message: string, tools: readonly CatalogTool[], lang: Lang, signInLine: string, budget: number): { picked: CatalogTool[]; extra: string; signIn: boolean } | undefined {
  for (let n = tools.length; n > 0; n--) {
    const picked = tools.slice(0, n);
    const lines = renderToolLines(picked, lang);
    if (!lines) return undefined;
    const signIn = picked.some((t) => t.auth === "signed-in") && !message.includes(signInLine);
    const extra = lines + (signIn ? "\n" + signInLine : "");
    if (message.length + 2 + extra.length <= budget) return { picked, extra, signIn: picked.some((t) => t.auth === "signed-in") };
  }
  return undefined;
}
const AFTER_SIGN_IN: Readonly<Record<Lang, string>> = Object.freeze({ en: "(after sign-in)", "hi-Latn": "(sign-in ke baad)", hi: "(साइन-इन के बाद)" });
/** Fixed lines from the catalog: a lead in the reply language, then "label: purpose url" per tool (purpose in the reply language; a signed-in tool ends with "(after sign-in)"). Never model text. */
export function renderToolLines(tools: readonly CatalogTool[], lang: Lang): string | undefined {
  if (tools.length === 0) return undefined;
  const head = HEAD[tools[0]!.platform][lang];
  const purpose = (t: CatalogTool) => (lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose);
  return [head, ...tools.map((t) => `${t.label}: ${purpose(t)} ${toolUrl(t)}${t.auth === "signed-in" ? " " + AFTER_SIGN_IN[lang] : ""}`)].join("\n");
}

// ---- Unit C1 (3 Dec, Umesh: "naa button aa rha hai, naa koi google library ui"): the tools a reply names, as A2UI cards with an Open button ----
const OPEN: Readonly<Record<Lang, string>> = Object.freeze({ en: "Open", "hi-Latn": "Kholein", hi: "खोलें" });
/** 5 Dec: the title of the site search card (its text is the closed-list query). */
const SEARCH_TITLE: Readonly<Record<Lang, string>> = Object.freeze({ en: "Search on Vidysea", "hi-Latn": "Vidysea par search", hi: "Vidysea पर खोजें" });
const CATALOG_SOURCE_PREFIX = "catalog-";
// The guest word-pattern fallback (navigate.ts guestToolPromo) names its tool with a "vidysea-public-<path>" source; the same page is the same tool.
const PUBLIC_SOURCE_PREFIX = "vidysea-public-";
/**
 * The catalog tools among a reply's sources, in source order, at most 3, never one whose page has no chat widget. A source counts only when
 * VC's own code built it (a "catalog-" or "vidysea-public-" id) and its address is exactly the catalog's own page; a web source never does.
 */
export function toolsInSources(sources: readonly Source[]): CatalogTool[] {
  const out: CatalogTool[] = [];
  for (const s of sources) {
    if (out.length >= 3) break;
    let t: CatalogTool | undefined;
    if (s.id.startsWith(CATALOG_SOURCE_PREFIX)) t = BY_ID.get(s.id.slice(CATALOG_SOURCE_PREFIX.length));
    else if (s.id.startsWith(PUBLIC_SOURCE_PREFIX)) t = TOOL_CATALOG.find((c) => c.platform === "vidysea" && toolUrl(c) === s.url);
    if (t && t.widgetMounted !== false && s.url === toolUrl(t) && !out.includes(t)) out.push(t);
  }
  return out;
}
/**
 * One A2UI v0.9 surface: per tool a Card with its label, its purpose in the reply language (a signed-in tool shown to a guest adds
 * "(after sign-in)") and an Open button whose only action is `vc_open` with the catalog's own page address. Fixed catalog text, never model
 * text; validated before it is returned (undefined when there is no tool or the surface would not validate).
 */
export function toolCardsUi(tools: readonly CatalogTool[], lang: Lang, guest: boolean, search?: SiteSearch): UiSurface | undefined {
  const purpose = (t: CatalogTool) => (lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose);
  // 5 Dec: the site search card comes first; a plain search-page tool card would open the same page with the generic query, so it is dropped.
  const cards = [
    ...(search ? [{ title: SEARCH_TITLE[lang], text: search.label, url: search.url }] : []),
    ...tools
      .filter((t) => !(search && t.platform === "vidysea" && t.link.split("?")[0] === "/search"))
      .map((t) => ({ title: t.label, text: purpose(t) + (guest && t.auth === "signed-in" ? " " + AFTER_SIGN_IN[lang] : ""), url: toolUrl(t) })),
  ];
  if (cards.length === 0) return undefined;
  const components: UiComponent[] = [{ id: "root", component: "Column", children: cards.map((_, i) => `card${i}`) }];
  cards.forEach((c, i) => {
    components.push(
      { id: `card${i}`, component: "Card", child: `col${i}` },
      { id: `col${i}`, component: "Column", children: [`title${i}`, `text${i}`, `open${i}`] },
      { id: `title${i}`, component: "Text", text: c.title.slice(0, 300), variant: "h5" },
      { id: `text${i}`, component: "Text", text: c.text.slice(0, 300), variant: "body" },
      { id: `open${i}`, component: "Button", child: `openlabel${i}`, variant: "primary", action: { event: { name: "vc_open", context: { url: c.url } } } },
      { id: `openlabel${i}`, component: "Text", text: OPEN[lang] },
    );
  });
  const surface = [
    { version: A2UI_VERSION, createSurface: { surfaceId: "vc_tools", catalogId: A2UI_BASIC_CATALOG_V09 } },
    { version: A2UI_VERSION, updateComponents: { surfaceId: "vc_tools", components } },
  ];
  const parsed = UiSurfaceSchema.safeParse(surface);
  return parsed.success ? parsed.data : undefined;
}

// ---- Tool-location asks ("Can I take the career quiz without signing up?", "Where can I see my career roadmap?") ----
// A deterministic route that runs before the guest judge: the student asks WHERE a platform tool is, not for stored data, so the reply is the
// tool itself (fixed text), never the sign-in gate or site-help copy. Narrow on purpose: a tool noun plus a "where / can I / how do I" frame,
// and no own-results words.
const LOCATION_TOOLS: readonly { noun: string; hinglish?: string; vidysea?: string; pathlynks?: string }[] = [
  { noun: String.raw`(?:career|discovery)\s+(?:discovery\s+)?quiz`, vidysea: "vidysea_discover", pathlynks: "discover" },
  { noun: String.raw`career\s+library`, vidysea: "vidysea_career_library", pathlynks: "career_library" },
  { noun: String.raw`(?:career\s+)?roadmap`, pathlynks: "my_roadmap" },
  { noun: String.raw`(?:my|career)\s+matches`, hinglish: String.raw`(?:(?:my|career)\s+|(?<=\b(?:mere|apne)\s+))matches`, pathlynks: "my_matches" },
  { noun: String.raw`subject\s+selection`, pathlynks: "subject_selection" },
  // 3 Dec (Vidysea N5): "Where is the scholarship finder?" got "I don't know that page yet". Vidysea tools asked for by their own name.
  { noun: String.raw`scholarship\s+finder`, vidysea: "scholarship_finder" },
  { noun: String.raw`ai\s+university\s+finder`, vidysea: "ai_finder" },
  { noun: String.raw`university\s+finder`, vidysea: "university_finder" },
  { noun: String.raw`college\s+compare`, vidysea: "college_compare" },
  { noun: String.raw`course\s+compare`, vidysea: "course_compare" },
  { noun: String.raw`cost\s+calculator`, vidysea: "cost_calculator" },
  { noun: String.raw`loan\s+estimator`, vidysea: "loan_estimator" },
  { noun: String.raw`visa\s+readiness(?:\s+check(?:er)?)?`, vidysea: "visa_readiness" },
  // 2 Dec (Vidysea S1): the shortlist page, asked for as "my shortlist" or "my saved universities / programmes".
  // Review B: only the student's own list ("my ..."), and only when it ends the ask, so "my saved universities' fees" or "shortlist of top
  // colleges" stay with the normal route.
  { noun: String.raw`(?<=\bmy\s)(?:shortlist|saved\s+(?:universit(?:y|ies)|colleges?|programmes?|programs?|courses?))(?=(?:\s+(?:page|list|on\s+vidysea))?\s*[?.!]*\s*$)`, hinglish: "shortlist", vidysea: "shortlist" },
];
// 2 Dec (PathLynks r20): "is there a tool (on PathLynks) to help me select my subjects?" names the tool by its job, not its label.
const TOOL_FOR_JOB: readonly { job: string; pathlynks?: string; vidysea?: string }[] = [
  { job: String.raw`(?:select|choos(?:e|ing)|pick)(?:ing)?\s+(?:my\s+)?subjects`, pathlynks: "subject_selection" },
];
const toolForJobRe = (job: string): RegExp =>
  // Review B: "tool" only, and the job must end the ask, so "is there any option to select subjects after class 10 in CBSE?" stays a KB question.
  new RegExp(String.raw`\b(?:is|are)\s+there\s+(?:a|an|any)\s+tools?\b[^?.!]{0,50}\b${job}(?:\s+on\s+pathlynks)?\s*[?.!]*\s*$`, "iu");
// The tool noun must be the OBJECT of a location frame: "where is / can I find|see|take|use|open <noun>", "<noun> ... without signing up|in", or
// "is <noun> free". A noun inside a general or data ask ("a roadmap to become X", "change my roadmap goals", "matches I got") never matches.
const DET = String.raw`(?:(?:the|my|a|an|your|this)\s+)?`;
const locationRes = (noun: string): RegExp[] => [
  new RegExp(String.raw`\bwhere\s+(?:is|are|can\s+i\s+(?:find|see|take|use|open|access|start|get)|do\s+i\s+(?:find|see|take|use|open|access|start)|to\s+(?:find|see|take|use|open))\s+${DET}${noun}\b`, "iu"),
  new RegExp(String.raw`\b${noun}\b[^?.!]{0,40}\bwithout\s+(?:sign(?:ing)?|log(?:ging)?)\s*(?:up|in)\b`, "iu"),
  new RegExp(String.raw`\bis\s+${DET}${noun}\s+(?:free|available|open)\b`, "iu"),
  new RegExp(String.raw`\bcan\s+i\s+(?:take|use|try|open)\s+${DET}${noun}\b\s*[?.!]?\s*$`, "iu"),
];
// 7 Dec (PathLynks r26s): navigation asks, anchored at both ends: "how do I get to / take me to / open <noun>" and Hinglish "<noun> kahan hai".
// The whole message must be the ask, so "a roadmap for data science" or "Rahul ka roadmap" never matches.
const NAV_LEAD = String.raw`^\s*(?:(?:hi|hello|hey|ok|okay|so|and)[,!.\s]+)?(?:(?:please|pls|plz)\s+)?`;
const NAV_TAIL = String.raw`(?:\s+(?:please|pls|plz|bhai|yaar|sir|mam))?[\s?.!]*$`;
const NAV_PAGE = String.raw`(?:\s+(?:page|tool|section))?(?:\s+(?:on|in)\s+(?:pathlynks|vidysea|this\s+(?:site|website|platform)))?`;
const navRes = (noun: string, hinglish: string = noun): RegExp[] => [
  new RegExp(String.raw`${NAV_LEAD}(?:how\s+(?:(?:do|can)\s+i|to)\s+(?:get\s+to|go\s+to|reach|find|open|access)|(?:(?:can|could)\s+you\s+)?(?:take\s+me\s+to|open|go\s+to)|i\s+want\s+to\s+(?:open|go\s+to))\s+${DET}${noun}${NAV_PAGE}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:mera|meri|mere|apna|apni|apne)\s+)?${hinglish}(?:\s+(?:ka\s+|wala\s+)?page)?\s+(?:kahan|kaha|kidhar)(?:\s+(?:par|pe))?\s+(?:hai|hain|milega|milegi|milenge)${NAV_TAIL}`, "iu"),
];
// "saved" is a negative except as part of the shortlist noun ("my saved universities"), which names a page, not a data ask.
const LOCATION_NEGATIVE = /\b(?:got|change|edit|update|delet(?:e|ed|ing)|remov(?:e|ed|ing)|goals?|results?|scores?|marks?|answers?|reports?|saved(?!\s+(?:universit(?:y|ies)|colleges?|programmes?|programs?|courses?)\b)|previous|history|progress|status|attempt(?:ed)?|completed|finished)\b|\broadmap\s+(?:to|for)\b|\b(?:matches|shortlist)\s+of\b|\b(?:friend|brother|sister|cousin|classmate|someone|somebody|other\s+students?)(?:'s)?\b/iu;
// 3 Dec (Vidysea T-TC-1, S9): Hindi location asks, each anchored at both ends with fixed alternations. Not human-vetted.
const HI_WHERE = String.raw`(?:कहाँ|कहां)`;
const HI_CAN = String.raw`(?:कर\s+(?:सकता|सकती|सकते)\s+(?:हूँ|हूं|हैं)|करूँ|करूं|करें|करना\s+है)`;
const HINDI_LOCATION: readonly { re: RegExp; vidysea?: string; pathlynks?: string }[] = [
  { re: new RegExp(String.raw`^\s*(?:मैं\s+)?(?:विश्वविद्यालयों|यूनिवर्सिटीज़|यूनिवर्सिटीज|यूनिवर्सिटी|कॉलेजों|कॉलेज)\s+(?:की\s+)?(?:तुलना|कम्पेयर|कंपेयर)\s+${HI_WHERE}\s+${HI_CAN}[\s?.!।]*$`, "u"), vidysea: "college_compare" },
  { re: new RegExp(String.raw`^\s*(?:मेरी|मेरा)\s+(?:शॉर्टलिस्ट|शार्टलिस्ट|शोर्टलिस्ट)\s+${HI_WHERE}\s+(?:है|मिलेगी|देखूं|देखूँ)[\s?.!।]*$`, "u"), vidysea: "shortlist" },
  { re: new RegExp(String.raw`^\s*(?:स्कॉलरशिप|स्कालरशिप)\s+(?:फाइंडर|फ़ाइंडर)\s+${HI_WHERE}\s+(?:है|मिलेगा)[\s?.!।]*$`, "u"), vidysea: "scholarship_finder" },
];
/** The catalog tool a tool-location ask names on this site, or undefined (then the normal route runs). */
export function toolLocation(text: string, partner: string | undefined): CatalogTool | undefined {
  const platform = platformOfPartner(partner);
  const t = text ?? "";
  // Review (7 Dec): a longer message is never read by its first part alone.
  if (!platform || t.length > 300 || LOCATION_NEGATIVE.test(t)) return undefined;
  for (const e of LOCATION_TOOLS) {
    const id = e[platform];
    if (id && [...locationRes(e.noun), ...navRes(e.noun, e.hinglish)].some((re) => re.test(t))) return catalogTool(id);
  }
  for (const e of HINDI_LOCATION) {
    const id = e[platform];
    if (id && e.re.test(t)) return catalogTool(id);
  }
  for (const e of TOOL_FOR_JOB) {
    const id = e[platform];
    if (id && toolForJobRe(e.job).test(t)) return catalogTool(id);
  }
  return undefined;
}

// 2 Dec (PathLynks r20): the page that shows a data tool's records, for a signed-in student whose site VC cannot read yet.
// 3 Dec (Vidysea T-SI-7): a shortlist read that fails answers with the shortlist page, never a bare "can't see your data".
// 3 Dec (T-SI-9): the other Vidysea lists name their own pages too (favourites has no page of its own).
const DATA_TOOL_PAGE: Readonly<Record<string, string>> = Object.freeze({
  pathlynks_career_fit: "my_matches", vidysea_shortlisted_programmes: "shortlist", vidysea_applications: "applications", vidysea_journey_maps: "journey_map",
  vidysea_visa: "visa", vidysea_saved_scholarships: "scholarships",
});
/** The catalog page for a data tool on this partner's platform, or undefined (unknown tool, other platform, page without a widget). */
export function pageForDataTool(tool: string, partner: string | undefined): CatalogTool | undefined {
  const platform = platformOfPartner(partner);
  const t = catalogTool(Object.prototype.hasOwnProperty.call(DATA_TOOL_PAGE, tool) ? DATA_TOOL_PAGE[tool] : undefined);
  return t && platform && t.platform === platform && t.widgetMounted !== false ? t : undefined;
}
const CANT_READ: Readonly<Record<CatalogPlatform, Readonly<Record<Lang, string>>>> = Object.freeze({
  pathlynks: Object.freeze({ en: "I can't read your PathLynks results from the chat yet. You can see them here:", "hi-Latn": "Main abhi chat se aapke PathLynks results nahi padh sakta. Aap unhe yahan dekh sakte hain:", hi: "मैं अभी चैट से आपके PathLynks नतीजे नहीं पढ़ सकता। आप उन्हें यहां देख सकते हैं:" }),
  vidysea: Object.freeze({ en: "I can't read your Vidysea records from the chat yet. You can see them here:", "hi-Latn": "Main abhi chat se aapke Vidysea records nahi padh sakta. Aap unhe yahan dekh sakte hain:", hi: "मैं अभी चैट से आपके Vidysea रिकॉर्ड नहीं पढ़ सकता। आप उन्हें यहां देख सकते हैं:" }),
});
/** Fixed reply when a signed-in student's data can't be read: one honest line, then the page that shows it (never model text). */
export function renderDataPage(t: CatalogTool, lang: Lang): { message: string; sources: Source[] } {
  const purpose = lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose;
  return { message: `${CANT_READ[t.platform][lang]}\n${t.label}: ${purpose} ${toolUrl(t)}`, sources: [toolSource(t)] };
}

/** The one page line (label, purpose, link) under a list read from the site's own profile, with its source. */
export function renderDataPageLink(t: CatalogTool, lang: Lang): { line: string; sources: Source[] } {
  const purpose = lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose;
  return { line: `${t.label}: ${purpose} ${toolUrl(t)}`, sources: [toolSource(t)] };
}

/** Fixed reply for a location ask. A tool whose page has no widget yet is named with its sign-in note but never linked. `signedIn` drops the note. */
export function renderToolLocation(t: CatalogTool, lang: Lang, signedIn = false): { message: string; sources: Source[] } {
  const site = t.platform === "vidysea" ? "Vidysea" : "PathLynks";
  const purpose = lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose;
  const note = t.auth === "signed-in" && !signedIn ? " " + AFTER_SIGN_IN[lang] : "";
  const lead = t.auth === "guest" && !signedIn
    ?{ en: `You can open ${t.label} on ${site} without signing in.`, "hi-Latn": `Aap ${site} par ${t.label} bina sign-in kiye khol sakte hain.`, hi: `आप ${site} पर ${t.label} बिना साइन-इन किए खोल सकते हैं।` }[lang]
    : { en: `${t.label} is in your ${site} account${note}.`, "hi-Latn": `${t.label} aapke ${site} account mein hai${note}.`, hi: `${t.label} आपके ${site} अकाउंट में है${note}।` }[lang];
  if (t.widgetMounted === false) return { message: `${lead}\n${purpose}`, sources: [] };
  return { message: `${lead}\n${t.label}: ${purpose} ${toolUrl(t)}${note}`, sources: [toolSource(t)] };
}
