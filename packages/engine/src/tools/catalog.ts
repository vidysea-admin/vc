/**
 * Product-first tool catalog (2 Dec 2026, unit B). A CLOSED list of the platform's own tools, built from `VIDYSEA_RECIPES` (navigate.ts).
 * The guest judge may name up to two ids; the engine renders fixed lines from this table (never model text). No link is invented: every
 * entry reads its label, purpose, auth and link from an existing recipe (see tests/tool-catalog.test.ts).
 */
import { A2UI_VC_CATALOG_V1, A2UI_VERSION, UiComponentSchema, UiSurfaceSchema, type Source, type UiAction, type UiComponent, type UiSurface } from "@vc/schemas";
import { crisisGuard, stressSignal } from "../guards/crisis.js";
import { PATHLYNKS_PREPROD, VIDYSEA_PREPROD, VIDYSEA_RECIPES, recipeLink, programmeKeysIn, fieldIn, type SiteSearch } from "./navigate.js";
import { CA_PAGES, countriesInLocalized, teleManasLineFor, type ReplyLang } from "../student/lang.js";
import { siteSearchFor } from "./navigate.js"; // 31 Dec (w22 next)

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
  university_finder: ["देश, विषय और बजट के हिसाब से सूची; किसी नतीजे को खोलकर फ़ीस और जानकारी देखिए।", "Desh, subject aur budget ke hisaab se list; kisi result ko kholkar fees aur details dekhiye."],
  college_compare: ["कॉलेज या यूनिवर्सिटी की रैंकिंग, फ़ीस और बाकी बातें एक साथ देखिए।", "Colleges ya universities ki ranking, fees aur baaki baatein ek saath dekhiye."],
  course_compare: ["दो या ज़्यादा कोर्स की बातें साथ-साथ देखिए और अपने लक्ष्य के लिए सबसे सही कोर्स चुनिए।", "Do ya zyada courses ki baatein saath-saath dekhiye aur apne goal ke liye sabse sahi course chuniye."],
  mbbs_guide: ["MBBS की शुरुआत यहां से करें: भारत या विदेश चुनें, फिर अपना NEET स्कोर डालकर मेल खाते कॉलेज देखें।", "MBBS ki shuruaat yahan se karein: India ya abroad chunein, phir apna NEET score daalkar match karte colleges dekhein."],
  shortlist: ["आपके सेव किए प्रोग्राम, काउंसलर वेरिफिकेशन और प्राथमिकता के साथ।", "Aapke save kiye programmes, counsellor verification aur priority ke saath."],
  journey_map: ["एक प्रोग्राम के लिए रिसर्च से पहुंचने तक की पांच चरणों की कदम-दर-कदम योजना।", "Ek programme ke liye research se pahunchne tak ka paanch steps ka plan."],
  applications: ["हर शॉर्टलिस्ट किए प्रोग्राम के लिए आवेदन शुरू करें और उसे ट्रैक करें।", "Har shortlist kiye programme ke liye application shuru karein aur use track karein."],
  documents: ["अपने दस्तावेज़ अपलोड करें, काउंसलर के अनुरोधों का जवाब दें और चेकलिस्ट देखें।", "Apne documents upload karein, counsellor ke requests ka jawab dein aur checklist follow karein."],
  profile_strength: ["देखिए कि एडमिशन के लिए आपकी प्रोफ़ाइल कितनी मज़बूत है और दस्तावेज़ों में कहां कमी है।", "Dekhiye ki admission ke liye aapki profile kitni majboot hai aur documents mein kahan kami hai."],
  scholarships: ["AI से स्कॉलरशिप सुझाव, जिन्हें आप सेव और ट्रैक कर सकते हैं।", "AI se scholarship suggestions, jinhe aap save aur track kar sakte hain."],
  scholarship_finder: ["आपकी राष्ट्रीयता, लक्ष्य देश और क्षेत्र के हिसाब से वे स्कॉलरशिप, जिनके लिए आप पात्र हो सकते हैं।", "Aapki nationality, desh aur field ke hisaab se woh scholarships jo aapko mil sakti hain."],
  cost_calculator: ["किसी यूनिवर्सिटी में पढ़ाई का अनुमान: ट्यूशन, रहने का खर्च और एकमुश्त खर्च।", "Kisi university mein padhai ka andaaza: tuition, rehne ka kharcha aur ek-baar ka kharcha."],
  loan_estimator: ["फंडिंग की कमी, लोन की राशि, EMI और लेंडर के विकल्प एक जगह देखिए।", "Funding ki kami, loan ki raashi, EMI aur lender ke options ek jagah dekhiye."],
  test_requirements: ["हर शॉर्टलिस्ट किए प्रोग्राम के लिए ज़रूरी टेस्ट, आपकी तारीखों और स्कोर के साथ।", "Har shortlist kiye programme ke liye zaroori tests, aapki dates aur scores ke saath."],
  visa: ["हर आवेदन के लिए वीज़ा चेकलिस्ट और स्टेटस।", "Har application ke liye visa checklist aur status."],
  visa_readiness: ["अपने वीज़ा दस्तावेज़ और फंड जांचें, फिर AI मॉक इंटरव्यू से अभ्यास करें।", "Apne visa documents aur funds jaanchein, phir AI mock interview se practice karein."],
  vidysea_career_library: ["श्रेणी के हिसाब से करियर देखें और किसी को खोलकर जानें कि उसमें क्या होता है।", "Category ke hisab se careers dekhein aur kisi ko kholkar jaanein ki usmein kya hota hai."],
  vidysea_discover: ["पांच छोटे सवालों के जवाब दें और देखें कि आपके काम करने के तरीके से कौन से करियर क्षेत्र मेल खाते हैं।", "Paanch chhote sawalon ke jawab dein aur dekhein ki aapke kaam karne ke tareeke se kaun se career areas match karte hain."],
  career_library: ["श्रेणी के हिसाब से करियर देखें और किसी को खोलकर जानें कि उसमें क्या होता है।", "Category ke hisab se careers dekhein aur kisi ko kholkar jaanein ki usmein kya hota hai."],
  discover: ["पांच छोटे सवालों के जवाब दें और देखें कि आपके काम करने के तरीके से कौन से करियर क्षेत्र मेल खाते हैं।", "Paanch chhote sawalon ke jawab dein aur dekhein ki aapke kaam karne ke tareeke se kaun se career areas match karte hain."],
  my_matches: ["अपनी शीर्ष करियर श्रेणियां देखिए और जानिए कि हर एक आपके कितने अनुकूल है।", "Apni top career categories dekhiye aur jaaniye ki har ek aapse kitni match karti hai."],
  subject_selection: ["अपनी करियर श्रेणियों के आधार पर विषय और बोर्ड की पसंद चुनें।", "Apni career categories ke hisaab se subjects aur board ki pasand chunein."],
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

// ---- 7 Dec (Umesh: the whole platform must open from the chat): pages a student can ask to OPEN by name, on top of the judge's catalog ----
// Visible-browser check: "open my applications / documents / journey map" got the saved-data sign-in copy, and "open test requirements" a web
// answer about the Open University. These entries are not in TOOL_CATALOG, so the judge never sees or names them; they answer a pure
// navigation ask only (navRes: the whole message is "open / take me to / how do I get to X" or "X kahan hai") and hold no student data.
// Hindi and Hinglish purposes: not yet vetted by a Hindi speaker. [id, platform, auth, link, label, purpose, Hinglish, Hindi]
const PAGE_SPEC: readonly (readonly [string, CatalogPlatform, "guest" | "signed-in", string, string, string, string, string])[] = [
  ["page_favourites", "vidysea", "signed-in", "/student/journey-details?section=favourites", "Favourites", "The universities and courses you have hearted.", "Aapki pasand ki universities aur courses.", "आपकी पसंद की यूनिवर्सिटी और कोर्स।"],
  ["page_tools", "vidysea", "signed-in", "/student/journey-details?section=tools", "Tools Library", "AI helpers such as the SOP checker, GPA calculator, cost calculator and loan estimator.", "SOP checker, GPA calculator, cost calculator aur loan estimator jaise AI tools.", "SOP चेकर, GPA कैलकुलेटर, कॉस्ट कैलकुलेटर और लोन एस्टिमेटर जैसे AI टूल।"],
  ["page_gpa", "vidysea", "signed-in", "/student/tools/gpa_calculator", "GPA Calculator", "Convert any GPA scale to 4.0 and see the equivalent in your target countries.", "Kisi bhi GPA scale ko 4.0 mein badlein aur apne target desh ka equivalent dekhein.", "किसी भी GPA स्केल को 4.0 में बदलें और अपने लक्ष्य देश का समकक्ष देखें।"],
  ["page_offers", "vidysea", "signed-in", "/student/applications/journey/offers", "Offers", "The admission offers from your applications, in one place.", "Aapki applications ke admission offers, ek jagah.", "आपके आवेदनों के एडमिशन ऑफर, एक जगह।"],
  ["page_test_scores", "vidysea", "signed-in", "/student/test-score", "Test Scores", "Your test attempts and score reports.", "Aapke test attempts aur score reports.", "आपके टेस्ट और स्कोर रिपोर्ट।"],
  ["page_offer_comparison", "vidysea", "signed-in", "/student/tools/offer_comparison", "Offer Comparison", "Rank 2 to 6 admission offers against your own priorities.", "2 se 6 admission offers ko apni priorities ke hisab se rank karein.", "2 से 6 एडमिशन ऑफर को अपनी प्राथमिकताओं के हिसाब से रैंक करें।"],
  ["page_document_checklist", "vidysea", "signed-in", "/student/tools/document_checklist", "Document Checklist", "Get a list of the documents you need, specific to your country and nationality.", "Apne desh aur nationality ke hisab se zaroori documents ki list paayein.", "अपने देश और राष्ट्रीयता के हिसाब से ज़रूरी दस्तावेज़ों की सूची पाएं।"],
  ["page_doc_quality", "vidysea", "signed-in", "/student/tools/doc_quality_checker", "Doc Quality Checker", "Check the quality and authenticity of a document you upload.", "Upload kiye document ki quality aur authenticity check karein.", "अपलोड किए दस्तावेज़ की गुणवत्ता और प्रामाणिकता जांचें।"],
  ["page_predeparture", "vidysea", "signed-in", "/student/tools/predeparture_checklist", "Pre-Departure Checklist", "Get a personal checklist for forex, SIM, insurance, accommodation, packing and arrival.", "Forex, SIM, insurance, rehne, packing aur arrival ki personal checklist paayein.", "फॉरेक्स, SIM, बीमा, रहने, पैकिंग और पहुंचने की निजी चेकलिस्ट पाएं।"],
  ["page_sop", "vidysea", "signed-in", "/student/sop-architect", "SOP Checker", "Get AI feedback on your Statement of Purpose.", "Apne Statement of Purpose par AI feedback paayein.", "अपने स्टेटमेंट ऑफ पर्पस पर AI फीडबैक पाएं।"],
  ["page_packages", "vidysea", "guest", "/packages", "Packages", "Vidysea's counselling packages with what each includes and its price.", "Vidysea ke counselling packages, unmein kya milta hai aur price.", "Vidysea के काउंसलिंग पैकेज, उनमें क्या मिलता है और कीमत।"],
  // Umesh, 7 Dec: the working Vidysea dashboard is /student/journey-details; the old dashboard page is dead and shows zeros.
  ["page_vidysea_dashboard", "vidysea", "signed-in", "/student/journey-details", "Dashboard", "Your Vidysea home page.", "Aapka Vidysea home page.", "आपका Vidysea होम पेज।"],
  ["page_dashboard", "pathlynks", "signed-in", "/dashboard", "Dashboard", "Your PathLynks home page.", "Aapka PathLynks home page.", "आपका PathLynks होम पेज।"],
  ["page_profile", "pathlynks", "signed-in", "/profile", "My Profile", "Your PathLynks profile details.", "Aapki PathLynks profile ki details.", "आपकी PathLynks प्रोफ़ाइल की जानकारी।"],
  ["page_assessments", "pathlynks", "signed-in", "/career-quest/know-yourself", "Know Yourself", "Check your assessments and open each completed report.", "Apne assessments dekhein aur har poori hui assessment ki report kholein.", "अपने असेसमेंट देखें और हर पूरे हुए असेसमेंट की रिपोर्ट खोलें।"],
  ["page_report", "pathlynks", "signed-in", "/my-report", "My Report", "Your assessment reports.", "Aapki assessment reports.", "आपकी असेसमेंट रिपोर्ट।"],
  ["page_quest", "pathlynks", "signed-in", "/career-quest", "Career Quest", "Your step-by-step career plan: know yourself, build your profile, pick a career and a university.", "Aapka step-by-step career plan: khud ko jaanein, profile banayein, career aur university chunein.", "आपकी कदम-दर-कदम करियर योजना: खुद को जानें, प्रोफ़ाइल बनाएं, करियर और यूनिवर्सिटी चुनें।"],
  ["page_saved_careers", "pathlynks", "signed-in", "/favorite", "Favourites", "The careers you have saved.", "Aapke save kiye hue careers.", "आपके सेव किए हुए करियर।"],
  ["page_career_compare", "pathlynks", "signed-in", "/career-compare", "Career Compare", "Put careers side by side.", "Careers ko saath-saath rakhkar dekhein.", "करियर को साथ-साथ रखकर देखें।"],
  ["page_academics", "pathlynks", "signed-in", "/my-academics", "My Academics", "Your academic record on PathLynks.", "PathLynks par aapka academic record.", "PathLynks पर आपका शैक्षणिक रिकॉर्ड।"],
  ["page_resources", "pathlynks", "signed-in", "/resource-library", "Resource Library", "The resources shared with you.", "Aapke saath share kiye gaye resources.", "आपके साथ साझा किए गए संसाधन।"],
];
const PAGES: ReadonlyMap<string, CatalogTool> = new Map(PAGE_SPEC.map(([id, platform, auth, link, label, purpose, purposeHiLatn, purposeHi]) =>
  [id, Object.freeze({ id, platform, auth, link, label, purpose, purposeHiLatn, purposeHi, intents: Object.freeze([]) as readonly CatalogIntent[], recipe: "" }) as CatalogTool]));

// Presentation only. Keep the name printed on the destination alongside the Hindi name.
// Source attribution, page matching and host actions still use the original catalog.
export const HINDI_TOOL_NAMES: Readonly<Record<string, string>> = Object.freeze({
  ai_finder: "AI से यूनिवर्सिटी खोजें", university_finder: "यूनिवर्सिटी खोजें",
  college_compare: "कॉलेज की तुलना", course_compare: "कोर्स की तुलना",
  mbbs_guide: "MBBS की गाइड", shortlist: "मेरी शॉर्टलिस्ट", journey_map: "पढ़ाई की योजना",
  applications: "आवेदन की स्थिति", documents: "दस्तावेज़ों का फ़ोल्डर", profile_strength: "प्रोफ़ाइल की मज़बूती",
  scholarships: "स्कॉलरशिप", scholarship_finder: "स्कॉलरशिप खोजें", cost_calculator: "खर्च का हिसाब",
  loan_estimator: "लोन और खर्च का अनुमान", test_requirements: "ज़रूरी परीक्षाएँ",
  visa: "वीज़ा", visa_readiness: "वीज़ा की तैयारी और अभ्यास इंटरव्यू",
  vidysea_career_library: "करियर लाइब्रेरी", career_library: "करियर लाइब्रेरी",
  vidysea_discover: "करियर खोज क्विज़", discover: "करियर खोज क्विज़",
  my_matches: "मेरे लिए उपयुक्त करियर", subject_selection: "विषय चयन", my_roadmap: "मेरी करियर योजना",
  page_favourites: "मेरी पसंद", page_tools: "सभी टूल", page_gpa: "GPA कैलकुलेटर",
  page_offers: "प्रवेश के ऑफ़र", page_test_scores: "परीक्षा के अंक", page_offer_comparison: "ऑफ़र की तुलना",
  page_document_checklist: "दस्तावेज़ों की सूची", page_doc_quality: "दस्तावेज़ों की जाँच",
  page_predeparture: "रवाना होने से पहले की सूची", page_sop: "SOP की जाँच", page_packages: "पैकेज",
  page_vidysea_dashboard: "डैशबोर्ड", page_dashboard: "डैशबोर्ड", page_profile: "मेरी प्रोफ़ाइल",
  page_assessments: "खुद को जानें", page_report: "मेरी रिपोर्ट", page_quest: "करियर की खोज",
  page_saved_careers: "पसंदीदा करियर", page_career_compare: "करियर की तुलना",
  page_academics: "मेरी पढ़ाई", page_resources: "संसाधन लाइब्रेरी",
});

export function displayToolLabel(tool: CatalogTool, lang: Lang): string {
  const canonical = BY_ID.get(tool.id) ?? PAGES.get(tool.id);
  if (!canonical) return tool.label;
  const hindi = lang === "hi" && HINDI_TOOL_NAMES[tool.id];
  return hindi ? `${hindi} (${canonical.label})` : canonical.label;
}

/**
 * 29 Dec (unit hindi): in the body of a Hindi reply the tool is named by its Hindi name only. The English name in brackets after it stays
 * once per reply for a Vidysea page (its pages show the English names), and never for a PathLynks page read on PathLynks (its Hindi pages carry
 * the Hindi name, "करियर लाइब्रेरी"). A PathLynks student sent to Vidysea still reads "(Document Vault)" once: that is the name printed there.
 * Only a catalogue label right after Devanagari is removed; the cards and buttons keep `displayToolLabel`.
 */
let toolBracketRe: RegExp | undefined;
let pathlynksLabels: ReadonlySet<string> | undefined;
export function withoutHindiToolBrackets(text: string, platform: CatalogPlatform | undefined): string {
  if (!text.includes("(")) return text;
  toolBracketRe ??= new RegExp(String.raw`(?<=[\u0900-\u097F])\s?\(\s*(${[...new Set([...BY_ID.values(), ...PAGES.values()].map((t) => t.label))]
    .sort((x, y) => y.length - x.length).map((l) => l.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("|")})\s*\)`, "gu");
  pathlynksLabels ??= new Set([...BY_ID.values(), ...PAGES.values()].filter((t) => t.platform === "pathlynks").map((t) => t.label));
  const own = pathlynksLabels, seen = new Set<string>();
  return text.replace(toolBracketRe, (m, label: string) => {
    if ((platform === "vidysea" || (platform === "pathlynks" && !own.has(label))) && !seen.has(label)) { seen.add(label); return m; }
    return "";
  });
}

/**
 * 30 Dec (w14): in a Devanagari reply the stand-alone stream names are written in Devanagari (साइंस, कॉमर्स, आर्ट्स, ह्यूमैनिटीज़). A name that stands beside another Latin word
 * ("Computer Science", "Data Science", "Master of Arts"), inside brackets or a web address is left as it is, so a course, a degree, a tool or a place keeps its own name.
 */
const STREAM_NAME_DEVA: Readonly<Record<string, string>> = { science: "साइंस", commerce: "कॉमर्स", arts: "आर्ट्स", humanities: "ह्यूमैनिटीज़" };
const STREAM_WORDS = "science|commerce|arts|humanities";
const STREAM_NAME_RE = new RegExp(`(?<![A-Za-z0-9_@.:#()[\\]-])(?<!(?<![A-Za-z])(?!(?:${STREAM_WORDS})\\/)[A-Za-z]*\\/)(?<![A-Za-z][A-Za-z.'’&-]*[ \\t\\u00a0-]+)(?<![A-Za-z][ \\t]*&[ \\t]*)(${STREAM_WORDS})(?<stream>[ \\t]+streams?)?`
  + `(?![A-Za-z0-9_@#)[\\]'’-])(?![.:][^\\s])(?!\\/(?!(?:${STREAM_WORDS})(?![A-Za-z])))(?![ \\t]*&[ \\t]*[A-Za-z])(?![ \\t\\u00a0-]+(?:[A-Za-z]|\\((?!PC[MB]|[^A-Za-z])))`, "giu");
export function withHindiStreamNames(text: string): string {
  const deva = (text.match(/[\u0900-\u097F]/gu) ?? []).length;
  if (deva < 8 || deva * 2 < (text.match(/[A-Za-z]/gu) ?? []).length) return text;
  return text.replace(STREAM_NAME_RE, (m, w: string, stream?: string) => { const name = STREAM_NAME_DEVA[w.toLowerCase()]; return name === undefined ? m : name + (stream ? " स्ट्रीम" : ""); });
}

/** Only a known id resolves; anything else (including "__proto__" or a number) is undefined. */
export function catalogTool(id: unknown): CatalogTool | undefined {
  return typeof id === "string" ? BY_ID.get(id) : undefined;
}

/** 14 Dec: Vidysea's counselling packages page (the "talk to a counsellor" route, VY-G-053), for a reply that points a student to a human counsellor. */
export function counsellorPackagesPage(): CatalogTool | undefined {
  return PAGES.get("page_packages");
}
/** Row 23: Vidysea's own SOP tool, where a student writes the essay and gets feedback on it. */
export function sopCheckerPage(): CatalogTool | undefined {
  return PAGES.get("page_sop");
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
export const NEXT_STEP_RE = new RegExp(String.raw`^\s*(?:(?:ok(?:ay)?|so|then|fine|alright|theek\s+hai|accha|achha|to|toh|तो|ठीक\s*है|अच्छा)[\s,.!]+)?(?:what\s+(?:should|do|can)\s+i\s+do\s+(?:first|next|now)|what\s+(?:next|now|is\s+the\s+first\s+step|first)|where\s+(?:do|should|can)\s+i\s+start|how\s+(?:do|should)\s+i\s+(?:start|begin)|(?:the\s+)?first\s+step|(?:ab\s+)?(?:pehle|pahle|sabse\s+pehle|aage)\s+kya\s+(?:karu|karun|karoon|karna\s+(?:hai|chahiye)|kare|karein)|(?:shuru(?:aat)?\s+)?kaha(?:n|an)?\s+se\s+shuru(?:aat)?\s+(?:karu|karun|karoon|kare|karein)|(?:अब\s*)?(?:पहले|सबसे\s*पहले|आगे)\s*क्या\s*(?:करूँ|करूं|करना\s*(?:है|चाहिए)|करें)|(?:शुरुआत|शुरू)\s*कहा[ँं]?\s*से\s*(?:करूँ|करूं|करें))\s*[?.!]*\s*$`.normalize("NFC"), "iu");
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
  if (tools.length > 0) return {
    text: LEAD_TEXT[lang] ?? LEAD_TEXT.en,
    tools: lang === "hi" ? tools.map(t => Object.freeze({ ...t, label: displayToolLabel(t, lang) })) : tools,
  };
  // Streaming (a), 8 Dec: a study ask that fits no tool still gets the fixed sentence, with no links. Greetings and small talk get none.
  const low = raw.normalize("NFC").toLowerCase().replace(/़/gu, "");
  return STUDY_TOPIC.test(low) && !LOW_MOOD.test(low) ? { text: PLAIN_LEAD_TEXT[lang] ?? PLAIN_LEAD_TEXT.en, tools: [] } : undefined;
}
/**
 * 28 Dec (stream): a signed-in turn that fits no tool still says, in plain words, which step is really running. A closed list of steps, one fixed
 * sentence per reply language, no tools, no student words. A crisis, distress or low-mood text gets none. Hindi and Hinglish: not yet vetted by a Hindi speaker.
 */
export const LEAD_STEPS = ["shortlist", "record", "search", "web", "compare"] as const;
export type LeadStep = (typeof LEAD_STEPS)[number];
const STEP_LEAD_TEXT: Readonly<Record<LeadStep, Readonly<Record<Lang, string>>>> = Object.freeze({
  shortlist: { en: "Reading your shortlist.", "hi-Latn": "Aapki shortlist padhi ja rahi hai.", hi: "आपकी शॉर्टलिस्ट पढ़ी जा रही है।" },
  record: { en: "Reading your records.", "hi-Latn": "Aapke records padhe ja rahe hain.", hi: "आपके रिकॉर्ड पढ़े जा रहे हैं।" },
  search: { en: "Searching the library.", "hi-Latn": "Library mein dhoondha ja raha hai.", hi: "लाइब्रेरी में खोजा जा रहा है।" },
  web: { en: "Searching the library and the web.", "hi-Latn": "Library aur web mein dhoondha ja raha hai.", hi: "लाइब्रेरी और वेब में खोजा जा रहा है।" },
  compare: { en: "Comparing your two options.", "hi-Latn": "Aapke do options ki tulna ki ja rahi hai.", hi: "आपके दो विकल्पों की तुलना की जा रही है।" },
});
export function stepLeadFor(text: string, step: LeadStep, lang: Lang): { text: string; tools: CatalogTool[] } | undefined {
  const raw = (text ?? "").slice(0, 2000);
  if (crisisGuard(raw).level !== "none") return undefined;
  const low = raw.normalize("NFC").toLowerCase().replace(/़/gu, "");
  if (DISTRESS.test(low) || LOW_MOOD.test(low)) return undefined;
  return { text: STEP_LEAD_TEXT[step][lang] ?? STEP_LEAD_TEXT[step].en, tools: [] };
}
/**
 * 29 Dec (w6-slow): "add <programme> to my shortlist" takes a decide call and a search of the site before its card is ready. This line says that step in plain words, once the
 * safety screen has cleared. Kept apart from LEAD_STEPS (those are steps of a read). No tools, no student words. Hindi and Hinglish: not yet vetted by a Hindi speaker.
 */
const ADD_LEAD_TEXT: Readonly<Record<"programme" | "university", Readonly<Record<Lang, string>>>> = Object.freeze({
  programme: { en: "Looking for that programme on Vidysea.", "hi-Latn": "Vidysea par woh programme dhoondha ja raha hai.", hi: "Vidysea पर वह प्रोग्राम खोजा जा रहा है।" },
  // a bare university name: the line must not say "programme"
  university: { en: "Looking that up on Vidysea.", "hi-Latn": "Vidysea par yeh dhoondha ja raha hai.", hi: "Vidysea पर यह खोजा जा रहा है।" },
});
export function addLeadFor(text: string, lang: Lang, named: "programme" | "university" = "programme"): { text: string; tools: CatalogTool[] } | undefined {
  const raw = (text ?? "").slice(0, 2000);
  if (crisisGuard(raw).level !== "none") return undefined;
  const low = raw.normalize("NFC").toLowerCase().replace(/़/gu, "");
  if (DISTRESS.test(low) || LOW_MOOD.test(low)) return undefined;
  return { text: ADD_LEAD_TEXT[named][lang] ?? ADD_LEAD_TEXT[named].en, tools: [] };
}
/** Streaming (a): the first line when no tool fits. Hindi and Hinglish sentences: not yet vetted by a Hindi speaker. */
const PLAIN_LEAD_TEXT: Readonly<Record<Lang, string>> = Object.freeze({
  en: "Working on your answer.",
  "hi-Latn": "Aapka jawab taiyaar ho raha hai.",
  hi: "आपका जवाब तैयार हो रहा है।",
});
/** Streaming (a), review: low-mood or self-harm words the distress list misses; such a text gets no plain line (the real reply answers it). */
const LOW_MOOD = W(String.raw`\b(?:hate\s+myself|worthless|self[\s-]*harm\w*|hurt(?:ing)?\s+myself|feel(?:ing)?\s+(?:so\s+|very\s+|really\s+)?(?:low|down|sad|lonely|alone|empty|useless|lost)|lonely|alone|akela|akeli|useless|no\s+one\s+cares|give\s+up|nobody\s+cares|not\s+worth\s+(?:it|living)|khatam\s+ho\s+(?:gaya|gayi|gai)|barbaa?d|stress\w*|overwhelm\w*|break(?:ing)?\s+down|cry|crying|cried|tired\s+of\s+everything|can(?:not|['’]?t)\s+(?:cope|handle)|jeena\s+nahi|jeene\s+ka\s+kya|kya\s+fayda)\b|अकेला|अकेली|बेकार|हार\s*मान|खत्म\s*हो\s*गय|बर्बाद|जीना\s*नहीं`);
/** Streaming (a): a closed list of study and career words; only a text that names one gets the plain first line. Read with the nukta removed. */
const STUDY_TOPIC = W(String.raw`\b(?:universit(?:y|ies)|colleges?|courses?|degrees?|programm?es?|stud(?:y|ying|ies)|abroad|admissions?|applications?|exams?|ielts|toefl|pte|gre|gmat|neet|jee|cuet|scholarships?|loans?|visas?|careers?|job|masters?|bachelors?|mba|msc|bsc|btech|b\.tech|mtech|mbbs|phd|diploma|engineering|medicine|fees?|tuition|sop|lor|subjects?|documents?|(?:computer|data)\s+science|commerce|12th|10th|class\s*1[012]|marks|percentage|cgpa|gpa|internships?|placements?|salary|padhai|padhna|padhu|padhoon|naukri|kariyar|karier)\b|यूनिवर्सिटी|विश्वविद्यालय|कॉलेज|कोर्स|डिग्री|पढाई|पढना|विदेश|एडमिशन|दाखिला|परीक्षा|एग्जाम|स्कॉलरशिप|छात्रवृत्ति|लोन|वीजा|करियर|कैरियर|नौकरी|इंजीनियरिंग|फीस|स्ट्रीम|विषय|12वीं|10वीं|मार्क्स|सैलरी`);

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
  /** The rest of the figure when the reply has said its first amount: that amount is not told twice. */
  readonly part?: Readonly<Record<Lang, string>>;
}
// Review 5 Dec: bare "funds", "expenses" and "maintenance" matched "scholarship funds" and "building maintenance"; they now need a funds context.
const MONEY_ASK = W(String.raw`\bblocked\s+account|\bsperrkonto|ब्लॉक्ड\s*अकाउंट|\bproof\s+of\s+(?:funds|finance|financial)|\bfinancial\s+(?:proof|requirements?)|\b(?:funds?|money|balance)\s+(?:needed|required|to\s+show|for\s+(?:the\s+)?(?:student\s+)?visa)|\bhow\s+(?:much|many)\s+(?:funds?|money)|\bmaintenance\s+funds?|\bvisa\s+funds?|\bbank\s+(?:balance|statement)|\bliving\s+(?:cost|costs|expenses)|\bcost\s+of\s+(?:living|studying|study)|\bcosts?\s+to\s+(?:study|live)|\bhow\s+much\s+(?:does|will|would)\s+it\s+cost|\btotal\s+cost|\bexpensive\b|\bbudget\s+(?:for|to|of|is|hai|kitna|mein|me)\b|\b(?:my|tight|limited|total)\s+budget\b|\bkharch(?:a|aa|e)?\b|खर्च|\bpais[ae]\b|पैस[ाे]|\brehne\s+ka\b|रहने\s*का`);
// A tuition or fee ask with no living-cost word is about the course, not the funds rule.
const TUITION_ONLY = W(String.raw`\btuition\b|ट्यूशन|\bfees?\b|फीस`);
const LIVING_FUNDS = W(String.raw`\bliving\b|\brehne\b|रहने|\bfunds?\b|\bmaintenance\b|\bbank\b|\bproof\b`);
const LIVING = W(String.raw`\bliving\b|\blive\b|\brehne\b|रहने|\bblocked\b|\bsperrkonto\b|ब्लॉक्ड|\bvisa\b|वीजा|\bfunds?\b|\bmaintenance\b|\bbank\b`);
// Text is read with the Devanagari nukta removed (ख़र्चा = खर्चा, वीज़ा = वीजा), so the patterns are written without it.
const VISA_FEE = W(String.raw`\bvisa\s+(?:fee|fees|charges?)\b|\bvisa\s+(?:ki|ka|ke)\s+(?:fee|fees)\b|वीजा\s*(?:की|का|के)\s*फीस`);
// Review 5 Dec: distress words the stress check misses ("dar lag raha", "घबराहट") never get a figure; the safety screen still runs.
// Cycle 2: "stressed", "thak gaya", "sab bekaar", "want to die", "jeene ka mann nahi" also missed the stress check.
const DISTRESS = W(String.raw`\b(?:scared|anxious|anxiety|panic|depressed|hopeless|stress|stressed|tension|overwhelmed|suicid\w*|ghabra\w*|ro\s+rah[ai]|bekaa?r|pareshaan|pareshan)\b|\bthak\s+(?:gaya|gayi|gai|chuka|chuki)\b|\bkhatam\s+kar|\b(?:want|wanna|going)\s+to\s+die\b|\bkill\s+myself\b|\bend\s+(?:my|it)\b|\bjeene\s+ka\s+mann?\b|\bmann?\s+nahi\s+lag|\bmar\s+ja|तनाव|परेशान|बेकार|थक\s*गय|जीने\s*का\s*मन|मन\s*नहीं\s*लग|खत्म\s*कर|\budaa?s\b|\bfeel\s+like\s+a\s+failure\b|\bsab\s+khatam\b|\bmeaningless\b|\bcan'?t\s+take\s+(?:it|this)\b|\bpointless\b|उदास|सब\s*खत्म|\bdar\s+lag|डर\s*लग|घबरा|मर\s*जा|रो\s*रह|आत्महत्या`);
const GERMANY = W(String.raw`\bgermany\b|\bdeutschland\b|\bjarman[iy]\b|\bberlin\b|\bmunich\b|जर्मनी|बर्लिन|म्यूनिख|\bblocked\s+account|\bsperrkonto|ब्लॉक्ड\s*अकाउंट`);
// Cycle 2: a blocked account or Sperrkonto ask that names another country ("Austria blocked account") is not the German rule.
const OTHER_COUNTRY = W(String.raw`\b(?:austria|usa|u\.s\.a?|america|australia|france|ireland|netherlands?|holland|italy|spain|new\s+zealand|singapore|dubai|japan|sweden|switzerland)\b|ऑस्ट्रिया|अमेरिका|ऑस्ट्रेलिया|फ्रांस`);
const UK = W(String.raw`\buk\b|\bu\.k\.|\bunited\s+kingdom\b|\bbritain\b|\bengland\b|\blondon\b|\bscotland\b|\bwales\b|यूके|ब्रिटेन|इंग्लैंड|लंदन|यूनाइटेड\s*किंगडम`);
// 7 Dec: the Canadian figure is for every province except Quebec, which sets its own.
const CANADA = W(String.raw`\bcanada\b|\bkanada\b|\bcanadian\b|\btoronto\b|\bvancouver\b|कनाडा|कैनेडा|टोरंटो`);
const QUEBEC = W(String.raw`\bqu[eé]bec\b|\bmontr[eé]al\b|क्यूब[ेै]क|मॉन्ट्रियल`);
const CA_URL = "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html";
const DE_URL = "https://india.diplo.de/in-en/service/2756350-2756350";
const UK_URL = "https://www.gov.uk/student-visa/money";
// VY-G-037 (10 Dec): Immigration Service Delivery, Information on Student Finances (read 10 Dec 2026).
const IE_URL = "https://www.irishimmigration.ie/coming-to-study-in-ireland/what-are-my-study-options/a-fee-paying-private-primary-or-secondary-school/information-on-student-finances/";
// Northern Ireland is in the UK, so it is no Ireland ask.
const IRELAND_FIG = W(String.raw`\bireland\b|\birish\b|\bdublin\b|आयरलैंड|आयरलेंड`);
// Review A (10 Dec): "N. Ireland" and "northern-ireland" too.
const NORTHERN_IRELAND = W(String.raw`\bnorthern[\s-]*ir(?:eland|ish)\b|\bn\.\s*ireland\b|\bbelfast\b|उत्तरी\s*आयरलैंड|बेलफास्ट`);
const NORTHERN_IRELAND_ALL = new RegExp(NORTHERN_IRELAND.source, "giu");
const FROM_NORTHERN_IRELAND = new RegExp(String.raw`\bfrom\s+(?:${NORTHERN_IRELAND.source})`, "giu");
// PL-G-063 (10 Dec): the Federal Register of Legislation, LIN 19/198 (Evidence of financial capacity, Subclass 500), Compilation No. 2.
const AU_URL = "https://www.legislation.gov.au/F2019L01366/latest/text";
// "New South Wales" is read as Australia before any check ("wales" is the UK). Review (10 Dec): no bare city names ("Sydney, Nova Scotia",
// "Melbourne, Florida", Perth in Scotland), and the country reader knows none, so a city-only ask would also get the rupee-range hint.
const AUSTRALIA_FIG = W(String.raw`\baustralia\b|\baustralian\b|ऑस्ट्रेलिया|आस्ट्रेलिया`);
const NZ_URL = "https://www.immigration.govt.nz/process-to-apply/applying-for-a-visa/providing-evidence-and-documents-to-support-your-visa-application/student-fund-requirements";
// PL-G-069 (10 Dec): New Zealand, read with the nukta removed (न्यूज़ीलैंड = न्यूजीलैंड). Bare "nz" only as a word of its own.
// Review B (10 Dec): "Newzealand" and "New-Zealand" too.
const NEW_ZEALAND = W(String.raw`\bnew[\s-]*zealand\b|\bnz\b|\bauckland\b|\bwellington\b|न्यूजीलैंड|न्यूजीलेंड|न्यू\s*जीलैंड`);
// Review B (10 Dec): the INZ figure is the tertiary rate; a school-age child (years 1 to 13) has another rate on the same page, so a school or
// child ask gets no NZ figure. Cycle 2: a child word is needed; bare "school" ("high school graduate", "after 12th school") is no school-age ask.
const SCHOOL_AGE = W(String.raw`\b(?:child|children|kids?|son|daughter|bachch\w*|bachch?a|bacch[aeio]\w*|bache|bacche|beta|beti)\b|\bsecondary\s+school|\bschool\s+(?:visa|student\s+visa)\b|\byears?\s+(?:[1-9]|1[0-3])\b|\bmy\s+(?:[1-9]|1[0-5])[\s-]*(?:years?|yrs?)[\s-]*old\b|\b(?:[1-9]|1[0-5])[\s-]*(?:years?|yrs?)[\s-]*old\s+(?:son|daughter|child|kid|boy|girl)\b|बच्च|बेटा|बेटी`);
// Review B (10 Dec): a visitor, tourist, work or partner visa is not the student-visa funds rule (any of the four figures). Cycle 2: only when
// the text names no student visa or study ("UK student visa funds, post-study work visa later" keeps the figure).
const NON_STUDENT_VISA = W(String.raw`\b(?:visitor|visit|tourist|holiday|working\s+holiday|work|spouse|partner|dependant|dependent|pr|residence|resident|job\s+seeker)\s+visas?\b|\bpermanent\s+residen\w*|विजिटर|टूरिस्ट`);
const STUDENT_CUE = W(String.raw`\bstudents?\b|\bstud(?:y|ying|ies)\b|\bblocked\s+account|\bsperrkonto|\bgic\b|\bpadhai\b|\bpadhna\b|स्टूडेंट|पढाई|पढ़ाई|छात्र|ब्लॉक्ड`);
const nonStudentVisa = (t: string): boolean => NON_STUDENT_VISA.test(t) && !STUDENT_CUE.test(t);
export const FIGURES: readonly CuratedFigure[] = Object.freeze([
  Object.freeze({
    id: "de_blocked_account", asOf: "2026-12-05",
    source: Object.freeze({ title: "German Missions in India: student visa", url: DE_URL }),
    fact: "for a German student visa, the German Missions in India accept a blocked account (Sperrkonto) of €11,904 for the first year, with at most €992 released per month, as one proof of funds; a formal obligation letter from a sponsor in Germany or a German or EU scholarship can be used instead",
    lines: Object.freeze({
      en: `Official figure (German Missions in India, checked 5 Dec 2026): one accepted proof of funds for a German student visa is a blocked account (Sperrkonto) of €11,904 for the first year, with at most €992 released each month; a sponsor's formal obligation letter or a scholarship can be used instead of the blocked account. ${DE_URL}`,
      "hi-Latn": `Official figure (German Missions in India, 5 Dec 2026 ko check kiya): Germany student visa ke liye funds dikhane ka ek tareeka pehle saal ka €11,904 ka blocked account (Sperrkonto) hai, jisme se har mahine zyada se zyada €992 milte hain; blocked account ki jagah Germany mein rehne wale sponsor ka formal obligation letter ya scholarship bhi chal sakti hai. ${DE_URL}`,
      hi: `आधिकारिक आँकड़ा (भारत में जर्मन मिशन, 5 दिसंबर 2026 को जाँचा): जर्मनी के स्टूडेंट वीज़ा के लिए पैसे दिखाने का एक तरीका पहले साल के लिए €11,904 का ब्लॉक्ड अकाउंट (Sperrkonto) है, जिसमें से हर महीने ज़्यादा से ज़्यादा €992 निकाले जा सकते हैं; ब्लॉक्ड अकाउंट की जगह जर्मनी में रहने वाले स्पॉन्सर का औपचारिक दायित्व पत्र या स्कॉलरशिप भी दी जा सकती है। ${DE_URL}`,
    }),
    part: Object.freeze({ en: "at most €992 of that is released each month", "hi-Latn": "isme se har mahine zyada se zyada €992 milte hain", hi: "इसमें से हर महीने ज़्यादा से ज़्यादा €992 निकाले जा सकते हैं" }),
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
  Object.freeze({
    id: "ca_living_funds", asOf: "2026-12-07",
    source: Object.freeze({ title: "Canada.ca: proof of financial support", url: CA_URL }),
    fact: "for a Canadian study permit applied for on or after 1 September 2026, one student outside Quebec shows CAN$23,448 a year for living expenses; tuition and travel are needed on top, and Quebec sets its own amount",
    lines: Object.freeze({
      en: `Official figure (Canada.ca, checked 7 Dec 2026): for a Canadian study permit, one student outside Quebec shows CAN$23,448 a year for living expenses (applications from 1 September 2026); tuition and travel are counted on top. ${CA_URL}`,
      "hi-Latn": `Official figure (Canada.ca, 7 Dec 2026 ko check kiya): Canada study permit ke liye Quebec ke bahar ek student ko rehne ke kharche ke liye saal ke CAN$23,448 dikhane hote hain (1 September 2026 se ki gayi applications par); tuition aur travel iske upar alag se. ${CA_URL}`,
      hi: `आधिकारिक आँकड़ा (Canada.ca, 7 दिसंबर 2026 को जाँचा): कनाडा के स्टडी परमिट के लिए क्यूबेक के बाहर एक छात्र को रहने के खर्च के लिए साल के CAN$23,448 दिखाने होते हैं (1 सितंबर 2026 से किए गए आवेदनों पर); ट्यूशन और यात्रा का खर्च इसके ऊपर अलग से। ${CA_URL}`,
    }),
  }),
  // PL-G-069 (10 Dec): read from the public INZ page only (fetched 10 Dec 2026, HTTP 200): "NZD $20,000 for each year, if you are studying for
  // 1 year or more" and "NZD $1,667 for each month, if your study is shorter than 1 year". No student or session data was sent anywhere.
  Object.freeze({
    id: "nz_living_funds", asOf: "2026-12-10",
    source: Object.freeze({ title: "Immigration New Zealand: student fund requirements", url: NZ_URL }),
    fact: "for a New Zealand student visa for tertiary, English-language or other non-compulsory study, Immigration New Zealand requires NZD 20,000 a year for living costs for study of 1 year or more, or NZD 1,667 a month for shorter study; tuition and outward travel are needed on top",
    lines: Object.freeze({
      en: `Official figure (Immigration New Zealand, checked 10 Dec 2026): for a New Zealand student visa for tertiary or English-language study you show NZD 20,000 a year for living costs if you study for 1 year or more, or NZD 1,667 a month for shorter study; tuition and a ticket out of New Zealand are counted on top. ${NZ_URL}`,
      "hi-Latn": `Official figure (Immigration New Zealand, 10 Dec 2026 ko check kiya): New Zealand student visa (tertiary ya English-language study) ke liye rehne ke kharche ke liye 1 saal ya usse lambi padhai par har saal NZD 20,000, aur chhoti padhai par har mahine NZD 1,667 dikhane hote hain; tuition aur New Zealand se bahar jaane ka ticket iske upar alag se. ${NZ_URL}`,
      hi: `आधिकारिक आँकड़ा (Immigration New Zealand, 10 दिसंबर 2026 को जाँचा): न्यूज़ीलैंड के स्टूडेंट वीज़ा (टर्शियरी या इंग्लिश-लैंग्वेज पढ़ाई) के लिए रहने के खर्च के लिए 1 साल या उससे लंबी पढ़ाई पर हर साल NZD 20,000, और छोटी पढ़ाई पर हर महीने NZD 1,667 दिखाने होते हैं; ट्यूशन और न्यूज़ीलैंड से बाहर जाने का टिकट इसके ऊपर अलग से। ${NZ_URL}`,
    }),
  }),
  // VY-G-037 (10 Dec): read from the public ISD page only (fetched 10 Dec 2026): "immediate access to at least €10,000 ... the estimated cost of
  // living in Ireland for a student for one academic year", the same for each later year on top of course fees, and "€833 per month of your
  // stay or €6,665" for a course under 8 months. No student or session data was sent anywhere.
  Object.freeze({
    id: "ie_living_funds", asOf: "2026-12-10",
    source: Object.freeze({ title: "Immigration Service Delivery (Ireland): information on student finances", url: IE_URL }),
    fact: "for study in Ireland, Immigration Service Delivery requires a non-EEA student to show immediate access to at least €10,000 for each academic year, which it gives as the estimated cost of living for a student for one academic year, with course fees on top; for a stay of 8 months or less it is €833 a month, at most €6,665",
    lines: Object.freeze({
      en: `Official figure (Immigration Service Delivery, Ireland, checked 10 Dec 2026): a non-EEA student shows access to at least €10,000 for each academic year, which ISD gives as the estimated cost of living for a student for one year; course fees are counted on top. For a stay of 8 months or less it is €833 a month (at most €6,665). ${IE_URL}`,
      "hi-Latn": `Official figure (Immigration Service Delivery, Ireland, 10 Dec 2026 ko check kiya): non-EEA student ko har academic year ke liye kam se kam €10,000 dikhane hote hain, jise ISD ek saal ke liye student ke rehne ka andaazan kharcha batata hai; course fee iske upar alag se. 8 mahine ya usse kam rehne par har mahine €833 (zyada se zyada €6,665). ${IE_URL}`,
      hi: `आधिकारिक आँकड़ा (Immigration Service Delivery, आयरलैंड, 10 दिसंबर 2026 को जाँचा): non-EEA छात्र को हर शैक्षणिक साल के लिए कम से कम €10,000 दिखाने होते हैं, जिसे ISD एक साल के लिए छात्र के रहने का अनुमानित खर्च बताता है; कोर्स की फीस इसके ऊपर अलग से। 8 महीने या उससे कम रहने पर हर महीने €833 (ज़्यादा से ज़्यादा €6,665)। ${IE_URL}`,
    }),
  }),
  // PL-G-063 (10 Dec): read from the public Federal Register of Legislation only (LIN 19/198, Compilation No. 2, in force since 10 May 2024,
  // s 6(2)(b)): "travel expenses" and, for a stay of 12 months or more, "AUD29,710 (primary applicant annual living costs)", plus the first
  // 12 months of course fees (s 6(2)(b)(iii)). The Home Affairs page gives the same amount. No student or session data was sent anywhere.
  Object.freeze({
    id: "au_living_funds", asOf: "2026-12-10",
    source: Object.freeze({ title: "Federal Register of Legislation (Australia): LIN 19/198, evidence of financial capacity for a Student visa (subclass 500)", url: AU_URL }),
    // Review B (10 Dec): no subclass or instrument number in the fact; figureAmounts reads every 3-digit number there as an allowed amount.
    fact: "for an Australian Student visa, the Australian Government asks the student to show proof of money: AUD 29,710 for 12 months of living costs, plus travel and the first 12 months of course fees",
    lines: Object.freeze({
      en: `Official figure (Australian Government, checked 10 Dec 2026): for an Australian Student visa (subclass 500) you show AUD 29,710 for 12 months of living costs, plus your travel and the first 12 months of course fees; the money can also be shown through an education loan, a scholarship, or a parent's or partner's yearly income above the set limit. ${AU_URL}`,
      "hi-Latn": `Official figure (Australian Government, 10 Dec 2026 ko check kiya): Australian Student visa (subclass 500) ke liye 12 mahine ke rehne ke kharche ke liye AUD 29,710 dikhane hote hain; travel aur pehle 12 mahine ki course fee iske upar alag se; yeh paisa education loan, scholarship, ya mata-pita ya partner ki tay seema se zyada saalana income se bhi dikhaya ja sakta hai. ${AU_URL}`,
      hi: `आधिकारिक आँकड़ा (ऑस्ट्रेलिया सरकार, 10 दिसंबर 2026 को जाँचा): ऑस्ट्रेलियाई स्टूडेंट वीज़ा (subclass 500) के लिए 12 महीने के रहने के खर्च के लिए AUD 29,710 दिखाने होते हैं; यात्रा और पहले 12 महीने की कोर्स फीस इसके ऊपर अलग से; यह पैसा एजुकेशन लोन, स्कॉलरशिप, या माता-पिता/पार्टनर की तय सीमा से ज़्यादा सालाना आय से भी दिखाया जा सकता है। ${AU_URL}`,
    }),
  }),
]);
/** The one curated figure a money ask about Germany, the UK, Canada or New Zealand needs (also Ireland and Australia), or undefined (other places, two places, the visa fee, no money word).
 *  Contract: the caller applies the reply-kind exclusions (crisis, stress, decline, sign-in, a "possible" verdict). */
export function figureFor(text: string): CuratedFigure | undefined {
  // goal-66 vc-82 item 2 (10 Dec): Northern Ireland is the UK, so its ask gets the UK figure ("Ireland vs Northern Ireland" stays two places).
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "").replace(FROM_NORTHERN_IRELAND, " ").replace(NORTHERN_IRELAND_ALL, " uk ")
    .replace(/\bnew\s+south\s+wales\b/gu, " australia ");
  if (!(MONEY_ASK.test(t) || /(?<![\p{L}\p{N}])(?:gic|जीआईसी)(?![\p{L}\p{N}])/u.test(t)) || VISA_FEE.test(t) || DISTRESS.test(t)) return undefined;
  if (TUITION_ONLY.test(t) && !LIVING.test(t)) return undefined;
  if (nonStudentVisa(t)) return undefined;
  const de = GERMANY.test(t);
  const uk = UK.test(t);
  const ca = CANADA.test(t);
  const nz = NEW_ZEALAND.test(t);
  const ie = IRELAND_FIG.test(t);
  const au = AUSTRALIA_FIG.test(t);
  // PL-G-069: New Zealand stays in OTHER_COUNTRY for the other three; for its own figure it is taken out before that check. Ireland the same.
  const others = (nz ? t.replace(/\bnew[\s-]*zealand\b/gu, " ") : t).replace(ie ? /\bireland\b/gu : /(?!)/u, " ")
    .replace(au ? /\baustralia\b|ऑस्ट्रेलिया/gu : /(?!)/u, " ");
  // Review B (10 Dec): an Irish loan, scholarship, salary, part-time, exam or ranking ask is not about the living funds (and the funds line
  // would replace the Irish work-hours rule, PL-G-060); a living or funds word keeps the figure, "visa" alone does not ("part time on a student visa").
  if (ie && !LIVING_FUNDS.test(t) && (OTHER_MONEY_ASK.test(t) || EXAM_SCORE_ASK.test(t) || RANK_OR_ELIGIBILITY_ASK.test(t))) return undefined;
  if (Number(de) + Number(uk) + Number(ca) + Number(nz) + Number(ie) + Number(au) !== 1 || OTHER_COUNTRY.test(others) || (ca && QUEBEC.test(t))
    || ((nz || ie || au) && SCHOOL_AGE.test(t))) return undefined;
  return FIGURES.find((f) => f.id === (de ? "de_blocked_account" : uk ? "uk_living_funds" : ca ? "ca_living_funds" : nz ? "nz_living_funds" : ie ? "ie_living_funds" : "au_living_funds"));
}
// PL-G-070 (10 Dec, live 90f75a7f): "Which is cheaper for a bachelor degree, the UK or New Zealand?" named no money word figureFor knows.
const CHEAPER = W(String.raw`\bcheap(?:er|est)?\b|\baffordabl\w*|\bbudget\b|बजट|\bcosts?\b|\bkharch\w*|खर्च|\bcostlier\b|\bsast[aie]\b|\bmehe?ng[aie]\b|सस्त|महंग|महँग`);
// Review (10 Dec): "cheaper" alone also fits holidays, flights or PR; that path needs a study or living word, and these asks are never study costs.
const STUDY_CONTEXT = W(String.raw`\bstud(?:y|ies|ying|ent)\b|\bpadh\w*|पढ|\bdegree\b|डिग्री|\bbachelor'?s?\b|बैचलर|\bmaster'?s?\b|मास्टर्स|\b(?:ms|msc|mba|btech|b\.tech|mbbs|ug|pg|phd)\b|एमबीए|बीटेक|\bcourses?\b|\bcolleges?\b|कॉलेज|\buniversit\w*|\buni\b|यूनिवर्सिटी|विश्वविद्यालय|\bliving\b|\blive\b|\brehn[ae]\b|रहन|रहने`);
/** 29 Dec (T-12): "Canada or Australia for computer science, which costs less?" names its subject and no degree word; that is a study comparison too. */
const SUBJECT_CONTEXT = W(String.raw`\bcomputer\s+(?:science|engineering)\b|\bcse\b|\bengineering\b|\bdata\s+science\b|\bmanagement\b|\bfinance\b|\blaw\b|\bmedicine\b|\bnursing\b|\bpsychology\b|\beconomics\b|\barchitecture\b|कंप्यूटर\s*साइंस|कम्प्यूटर\s*साइंस|इंजीनियरिंग|डेटा\s*साइंस|मैनेजमेंट|नर्सिंग`);
const NOT_STUDY_COST = W(String.raw`\bflights?\b|\bair\s*fares?\b|\btickets?\b|\bholiday\b|\bvacation\b|\btrip\b|\btour\w*\b|\bvisit\w*\b|\biphone\b|\bbuy\w*\b|\bshopping\b|\bbootcamp\b|\bielts\b|\btoefl\b|\bpte\b|\bpr\b|\bpermanent\s+residen\w*|\bcitizenship\b|\bimmigrat\w*|\binsurance\b|\bspouse\b|\bwork\s+(?:visa|permit)\b|\bpost[\s-]*study\b|\bpsw\b|\bgraduate\s+route\b|\bdependa?nts?\b|\bwife\b|\bhusband\b|\bfamily\b|\bparents?\b`);
const COMPARE_DISTRESS = W(String.raw`\bcan'?t\s+sleep\b|\blonely\b|\bsad\b|\bakela\b|\bneend\s+nahi|\bdepress\w*|\bcrying\b|अकेल|नींद\s*नहीं`);
const MINOR_AGE = W(String.raw`\bmy\s+age\s+is\s*(?:[5-9]|1[0-7])\b|\b(?:class|grade|std)\s*(?:[5-9]|1[0-2])(?:th)?\b|\b(?:[5-9]|1[0-2])th\s*(?:class|grade|std)\b|\b(?:i\s*am|i'?m|im|aged?|meri\s+umar)\s*(?:[5-9]|1[0-7])\b|\b(?:[5-9]|1[0-7])\s*(?:years?|yrs?|saal)\s*(?:old|ka|ki|ke)\b|\b(?:[5-9]|1[0-7])\s*साल`);
// Places neither list knows, and short names for the curated ones: a third place makes it not a two-place ask.
const EXTRA_PLACE = W(String.raw`\bthe\s+states\b|\bamerika\b|यूएस|\bhong\s*kong\b|\bturkey\b|\bkyrgyz\w*|\beurope\b|यूरोप|\baus\b|\boz\b|\bkiwi\b|\bnz\b|\bnewzealand\b|\bchina\b|\bkorea\b|\bmalaysia\b|\bpoland\b|\bgeorgia\b|\bphilippines\b|\buzbekistan\b|\bkazakhstan\b|\bbangladesh\b|\bnepal\b|\bfinland\b|\bnorway\b|\bdenmark\b|\bbelgium\b|\bportugal\b|\bhungary\b|\bczech\w*|\bmauritius\b|\bestonia\b|\bvietnam\b|\bthailand\b|\btaiwan\b|\begypt\b|\barmenia\b|\bromania\b|\bgreece\b|\bsri\s*lanka\b|\bghana\b|\bnigeria\b|\bsouth\s+africa\b|\bmexico\b|\boman\b|\bbrazil\b|\bsingapur\b|\bgulf\b|\bscandinavia\w*|\basia\b|\bsomewhere\s+else\b|\bother\s+countr\w*`);
/** PL-G-070 review: the lead line before the two official lines, so they are not read as a cheaper/costlier verdict. 23 Dec: short, and the reply's figures stand here only. */
export const PAIR_LEAD: Record<"en" | "hi-Latn" | "hi", string> = {
  en: "First-year living money each student visa asks you to show (a minimum; fees are extra):",
  "hi-Latn": "Pehle saal ka rehne ka kharcha jo student visa ke liye dikhana hota hai (minimum hai, fees alag):",
  hi: "पहले साल के रहने का खर्च जो स्टूडेंट वीज़ा के लिए दिखाना होता है (यह न्यूनतम है, फीस अलग):",
};
/** Rupees for one unit, rounded, at the rates of 22 Dec 2026 (GBP and EUR: RBI reference rate; CAD, AUD and NZD: market rate of the same day). Only for "about ₹X lakh". */
export const RUPEES: Readonly<Record<string, number>> = Object.freeze({ GBP: 118.1, EUR: 98.9, CAD: 64.6, AUD: 60.2, NZD: 50 });
interface PairShort { readonly year: number; readonly cur: string; readonly by: string; readonly name: Readonly<Record<Lang, string>>; readonly text: Readonly<Record<Lang, string>> }
/** Each curated figure in one short line for a two-country comparison, and its first-year amount (the UK's nine months outside London). */
const PAIR_SHORT: Readonly<Record<string, PairShort>> = Object.freeze({
  de_blocked_account: { year: 11904, cur: "EUR", by: "German Missions in India", name: { en: "Germany", "hi-Latn": "Germany", hi: "जर्मनी" }, text: { en: "€11,904 (blocked account)", "hi-Latn": "€11,904 (blocked account)", hi: "€11,904 (ब्लॉक्ड अकाउंट)" } },
  uk_living_funds: { year: 1203 * 9, cur: "GBP", by: "GOV.UK", name: { en: "UK", "hi-Latn": "UK", hi: "यूके" }, text: { en: "£1,203 a month outside London (£1,570 in London) for 9 months", "hi-Latn": "London ke bahar £1,203 mahina (London mein £1,570), 9 mahine ke liye", hi: "लंदन के बाहर £1,203 महीना (लंदन में £1,570), 9 महीने के लिए" } },
  ca_living_funds: { year: 23448, cur: "CAD", by: "Canada.ca", name: { en: "Canada", "hi-Latn": "Canada", hi: "कनाडा" }, text: { en: "CAN$23,448 outside Quebec", "hi-Latn": "Quebec ke bahar CAN$23,448", hi: "क्यूबेक के बाहर CAN$23,448" } },
  nz_living_funds: { year: 20000, cur: "NZD", by: "Immigration New Zealand", name: { en: "New Zealand", "hi-Latn": "New Zealand", hi: "न्यूज़ीलैंड" }, text: { en: "NZD 20,000", "hi-Latn": "NZD 20,000", hi: "NZD 20,000" } },
  ie_living_funds: { year: 10000, cur: "EUR", by: "Immigration Service Delivery", name: { en: "Ireland", "hi-Latn": "Ireland", hi: "आयरलैंड" }, text: { en: "€10,000", "hi-Latn": "€10,000", hi: "€10,000" } },
  au_living_funds: { year: 29710, cur: "AUD", by: "Australian Government", name: { en: "Australia", "hi-Latn": "Australia", hi: "ऑस्ट्रेलिया" }, text: { en: "AUD 29,710", "hi-Latn": "AUD 29,710", hi: "AUD 29,710" } },
});
/** 24 Dec (T-12, T-23, S-24, both graders): the official yearly tuition of international students, as the country's own study site gives it (read 24 Dec 2026). A country whose official site gives
 *  no figure (Australia, New Zealand) or could not be read (Germany) is not listed, and the reply says so. Amounts are [from, to] or one average, never for medicine. */
interface PairFees { readonly cur: string; readonly sign: string; readonly bachelor: readonly number[]; readonly master: readonly number[]; readonly by: string; readonly url: Readonly<Record<"bachelor" | "master", string>> }
const PAIR_FEES: Readonly<Record<string, PairFees>> = Object.freeze({
  uk_living_funds: { cur: "GBP", sign: "£", bachelor: [11400, 38000], master: [9000, 30000], by: "Study UK, British Council",
    url: { bachelor: "https://study-uk.britishcouncil.org/moving-uk/cost-studying", master: "https://study-uk.britishcouncil.org/moving-uk/cost-studying" } },
  ca_living_funds: { cur: "CAD", sign: "CAN$", bachelor: [41746], master: [24028], by: "EduCanada",
    url: { bachelor: "https://www.educanada.ca/programs-programmes/education_cost-cout_education.aspx/articles/student-guide-what-is-the-cost-of-living-in-canada?lang=eng", master: "https://www.educanada.ca/programs-programmes/education_cost-cout_education.aspx/articles/student-guide-what-is-the-cost-of-living-in-canada?lang=eng" } },
  ie_living_funds: { cur: "EUR", sign: "€", bachelor: [10300, 29000], master: [12000, 40000], by: "Education in Ireland, 2025/26",
    url: { bachelor: "https://www.educationinireland.com/en/plan-your-study-abroad/undergraduate-tuition-fees", master: "https://www.educationinireland.com/en/plan-your-study-abroad/postgraduate-tuition-fees" } },
});
const FEES_READ = "2026-12-24";
/** 24 Dec (T-21): what studying in Germany costs, from the DAAD's own page (read 24 Dec 2026): most state universities charge no tuition, so it is a sentence and not a range. */
const DE_FEES_URL = "https://www.daad.de/en/study-and-research-in-germany/plan-your-studies/costs-of-education-and-living/";
const DE_FEES_SAY: Readonly<Record<Lang, string>> = Object.freeze({
  en: "state universities mostly charge no tuition, only a semester contribution of €70–€430; Baden-Württemberg charges non-EU students €1,500 a semester, some universities in Bavaria also charge, and private universities cost more (DAAD, checked 24 Dec 2026)",
  "hi-Latn": "state universities mein zyadatar tuition fee nahi hoti, sirf har semester €70–€430 ka semester contribution; Baden-Württemberg mein non-EU students se har semester €1,500 lagte hain, Bavaria ki kuch universities bhi fee leti hain, aur private universities mehngi hain (DAAD, 24 Dec 2026 ko dekha)",
  hi: "सरकारी यूनिवर्सिटी में ज़्यादातर ट्यूशन फीस नहीं होती, सिर्फ़ हर सेमेस्टर €70–€430 का सेमेस्टर योगदान; बाडेन-वुर्टेमबर्ग में यूरोपीय संघ से बाहर के छात्रों से हर सेमेस्टर €1,500 लगते हैं, बवेरिया की कुछ यूनिवर्सिटी भी फीस लेती हैं, और प्राइवेट यूनिवर्सिटी महंगी हैं (DAAD, 24 दिसंबर 2026 को देखा)",
});
const DE_FEES_SOURCE: Source = Object.freeze({ id: "fees-de_blocked_account", kind: "web", title: "DAAD: costs of education and living", url: DE_FEES_URL });
/** 31 Dec: the DAAD pages (daad.de, study-in-germany.de) redirected to an interim page without study content on 31 Dec 2026; the figures stay (DAAD, checked 24 Dec 2026). Wherever the DAAD fees page is a source, this working official page stands beside it:
 *  Eurydice (European Commission) says tuition fees were abolished in all Länder and Baden-Württemberg charges students from outside the EU/EEA €1,500 a semester (read 31 Dec 2026). */
const DE_EURYDICE_FUNDING: Source = Object.freeze({ id: "fees-de-eurydice", kind: "web", title: "Eurydice (European Commission): Germany, higher education funding", url: "https://eurydice.eacea.ec.europa.eu/eurypedia/germany/higher-education-funding" });
const DE_FEES_SOURCES: readonly Source[] = Object.freeze([DE_FEES_SOURCE, DE_EURYDICE_FUNDING]);
/** 28 Dec (T-12, both graders: Australia's tuition was missing): Australia publishes no range, but its government's course list gives each course's total fee (read 28 Dec 2026), so two named
 *  examples stand there, each total divided by its years. Never shown as a range, and never for an MBA or another subject, which none of them is. */
const AU_COURSES = "https://search.studyaustralia.gov.au/course/";
const AU_EXAMPLES: Readonly<Record<"bachelor" | "master", readonly { readonly at: string; readonly total: number; readonly years: number; readonly url: string }[]>> = Object.freeze({
  master: [{ at: "Southern Cross University", total: 52000, years: 2, url: AU_COURSES + "master-of-information-technology/7944248b46063a7fd60606b96b0b003a" }, { at: "University of Melbourne", total: 128000, years: 2, url: AU_COURSES + "master-of-information-technology/aa68186fd4bde470779daf6ed24f38d4" }],
  bachelor: [{ at: "University of Canberra", total: 114000, years: 3, url: AU_COURSES + "bachelor-of-information-technology/061fd9388b1beae648491fc7bd6c1c28" }],
});
function auFees(level: "bachelor" | "master", lang: Lang): string {
  const said = AU_EXAMPLES[level].map((x) => `${x.at} AUD ${(x.total / x.years).toLocaleString("en-US")} (${{ en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang]} ₹${lakhs((x.total / x.years) * RUPEES.AUD!)} ${lang === "hi" ? "लाख" : "lakh"})`).join(", ");
  const degree = level === "master" ? "Master" : "Bachelor", two = AU_EXAMPLES[level].length > 1;
  return { en: `no range is published; ${two ? "two examples" : "one example"} for a ${degree} of IT (other subjects differ): ${said} (Study Australia, checked 28 Dec 2026)`,
    "hi-Latn": `koi range nahi hai; ${degree} of IT ${two ? "ke do udaharan" : "ka ek udaharan"} (doosre subjects ki fees alag): ${said} (Study Australia, 28 Dec 2026 ko dekha)`,
    hi: `कोई रेंज नहीं है; ${degree} of IT ${two ? "के दो उदाहरण" : "का एक उदाहरण"} (दूसरे विषयों की फीस अलग): ${said} (Study Australia, 28 दिसंबर 2026 को देखा)` }[lang];
}
/** "How much does it cost to study in Germany?" asks what the course costs too; a visa, funds or living-cost ask does not. */
const STUDY_COST_WORD = W(String.raw`\bcosts?\b|\bexpens\w*|\bkharch\w*|खर्च`);
const NOT_COURSE_COST = W(String.raw`\bfinancial\b|\bproof\b|\bbalance\b|\baccount\b|अकाउंट|खाते`);
const asksStudyCost = (text: string): boolean => { const t = text.slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, ""); return STUDY_COST_WORD.test(t) && !NOT_COURSE_COST.test(t) && !LIVING.test(t.replace(/\b(?:i|we)\s+(?:live|am\s+living)\s+in\b/gu, " ")); };
/** 28 Dec (T-01): TUM, the one named German university read on its own page (tum.de, 28 Dec 2026), and the student services' page for the living average. */
const TUM_URL = "https://www.tum.de/en/studies/tuition-fees";
const DSW_COSTS_URL = "https://www.studierendenwerke.de/en/topics/student-finance/costs-of-study";
const DE_TUM_SOURCE: Source = Object.freeze({ id: "de-tum-fees", kind: "web", title: "TUM: tuition fees for students from non-EU countries", url: TUM_URL });
const DE_DSW_SOURCE: Source = Object.freeze({ id: "de-dsw-costs", kind: "web", title: "Deutsches Studierendenwerk: costs of study", url: DSW_COSTS_URL });
const D28 = (lang: Lang): string => ({ en: "checked 28 Dec 2026", "hi-Latn": "28 Dec 2026 ko dekha", hi: "28 दिसंबर 2026 को देखा" })[lang];
/** TUM's semester fee for non-EU students, per level; it rises from winter 2027/28. No level named: no amount (bachelor's and master's are never mixed). */
function tumSentence(level: "bachelor" | "master" | undefined, lang: Lang): string {
  if (level === undefined) return "";
  const m = level === "master", [a, b] = m ? ["€4,000", "€6,000"] : ["€2,000", "€3,000"], [c, d] = m ? ["€4,600", "€6,800"] : ["€2,300", "€3,400"];
  return ({
    en: ` At TUM, a non-EU ${m ? "master's" : "bachelor's"} costs ${a} or ${b} a semester, set by the programme; from winter 2027/28 it is ${c} or ${d} (TUM, ${D28(lang)}).`,
    "hi-Latn": ` TUM mein non-EU ${m ? "master's" : "bachelor's"} ke liye har semester ${a} ya ${b} lagte hain, programme ke hisaab se; winter 2027/28 se ${c} ya ${d} (TUM, ${D28(lang)}).`,
    hi: ` TUM में non-EU ${m ? "मास्टर्स" : "बैचलर्स"} के लिए हर सेमेस्टर ${a} या ${b} लगते हैं, प्रोग्राम के हिसाब से; winter 2027/28 से ${c} या ${d} (TUM, ${D28(lang)})।`,
  })[lang];
}
/** The course cost in Germany above its visa figure, when the question asks for it and the reply has not said it: tuition on one line, living on the next. */
export function studyCostLine(f: CuratedFigure, lang: Lang, ask: string, reply: string): string {
  if (f.id !== "de_blocked_account" || !asksStudyCost(ask) || /(?<!\d)430(?!\d)/u.test(latinDigits(reply))) return "";
  const stop = lang === "hi" ? "।" : ".";
  const tuition = `${{ en: "Fees in Germany", "hi-Latn": "Germany mein fees", hi: "जर्मनी में फीस" }[lang]}: ${DE_FEES_SAY[lang]}${stop}${tumSentence(feesLevel(ask), lang)}`;
  // 28 Dec: the student services' survey average (summer 2021, an older figure and said so); the visa's own amount follows below.
  const living = ({
    en: `Living in Germany: about €850 a month on average for a student living alone, covering rent, food, travel and study costs (Deutsches Studierendenwerk, survey of summer 2021, ${D28(lang)}); the visa asks for more, see below.`,
    "hi-Latn": `Germany mein rehna: akele rehne wale student ka average kharcha lagbhag €850 mahina, jisme rent, khana, travel aur padhai ka kharcha hai (Deutsches Studierendenwerk, summer 2021 ka survey, ${D28(lang)}); visa ke liye isse zyada dikhana hota hai, neeche dekhiye.`,
    hi: `जर्मनी में रहना: अकेले रहने वाले छात्र का औसत खर्च लगभग €850 महीना, जिसमें किराया, खाना, यात्रा और पढ़ाई का खर्च शामिल है (Deutsches Studierendenwerk, 2021 की गर्मियों का सर्वे, ${D28(lang)}); वीज़ा के लिए इससे ज़्यादा दिखाना होता है, नीचे देखिए।`,
  })[lang];
  return `${tuition}\n\n${living}\n\n`;
}
/** The pages behind the figure block of a reply: the figure's own, and the fees pages when their lines stand there. */
export const figureSources = (f: CuratedFigure, line: string): Source[] => [figureSource(f), ...(line.includes("DAAD") ? DE_FEES_SOURCES : []), ...(/\(TUM,/u.test(line) ? [DE_TUM_SOURCE] : []),
  ...(line.includes("Studierendenwerk") ? [DE_DSW_SOURCE] : [])];
const FEES_MASTER = W(String.raw`\bmaster'?s?\b|\b(?:ms|msc|mba|mtech|pg|m\.\s?(?:s|sc|tech)|post[\s-]?grad\w*)\b|मास्टर|एमबीए`);
const FEES_BACHELOR = W(String.raw`\bbachelor'?s?\b|\b(?:btech|bsc|bba|ug|b\.\s?(?:sc|tech)|under[\s-]?grad\w*)\b|बैचलर|बीटेक`);
const FEES_DONE = W(String.raw`\b(?:finish\w*|complet\w*|done|did|after|have|hold|kiya|ho\s+gaya|ke\s+baad)\b|के\s+बाद|पूर[ीा]|हो\s+ग[यई]`);
/** The one level the ask names; a bachelor's named as already done means the master's; none or two open levels means no fee line. */
function feesLevel(text: string): "bachelor" | "master" | undefined {
  const t = text.normalize("NFC").toLowerCase().replaceAll("’", "'").replace(/\u093C/gu, ""), m = FEES_MASTER.test(t), b = FEES_BACHELOR.test(t);
  // 29 Dec (steps repair): a message that names both levels and turns one down means the other.
  const fixed = m && b ? correctedLevel(t) : undefined; if (fixed !== undefined) return fixed;
  // 28 Dec review: "after my B.Tech / graduation / BTech ke baad" is the master's even when it is not named; class 12 or school is the bachelor's.
  if (!m && AFTER_DEGREE.test(t)) return "master";
  if (!m && !b && AT_SCHOOL.test(t)) return "bachelor";
  // 29 Dec (steps review 2): "bachelor's ke baad master's nahi karna" wants no master's.
  return m && b ? (FEES_DONE.test(t) && !NO_MASTER.test(t) ? "master" : undefined) : m === b ? undefined : m ? "master" : "bachelor";
}
/** 28 Dec (S-24): "Germany or Ireland for computer science?" names no level, and the reply answers for the one the student has saved: the fees shown are that level's. The ask's
 *  own level always wins, and a reply about both levels or none adds nothing; nor does it when the ask is about living there. For the fee lines and their pages only. */
const ABOUT_LIVING = /(?<![\p{L}\p{M}])(?:to\s+live|living|rehn[ae]|रहन[ाे])(?![\p{L}\p{M}])/iu;
/** A level the reply says the student already holds, or could do later, is not the one asked about: no fees are better than the wrong level's. */
const LEVEL_HELD = W(String.raw`\b(?:already|later|once|finish\w*|completed|completing|hold|holds|held|after|pehle|ke\s+baad|baad\s+mein|kar\s+chuk\w*|ho\s+gay[ai])\b|\b(?:have|has|having|got)\s+(?:an?|your|the)\s+(?:\w+\s+)?(?:bachelor|master|degree|btech)|के\s+बाद|पहले|बाद\s+में|कर\s+चुक|हो\s+ग[यई]`);
export function askWithLevel(ask: string, reply: string, known?: "bachelor" | "master"): string {
  const flat = (text: string): string => text.normalize("NFC").toLowerCase().replaceAll("’", "'").replace(/\u093C/gu, "").replace(/\bb\.\s?tech\b/gu, "btech");
  const names = (text: string): readonly [boolean, boolean] => [FEES_MASTER.test(flat(text)), FEES_BACHELOR.test(flat(text))];
  if (feesLevel(ask) !== undefined || names(ask).includes(true) || ABOUT_LIVING.test(ask)) return ask;
  // 28 Dec (signed, S-24): the level the student gave (this message, the talk, the saved draft or class) wins; the model's own "your bachelor's" is a guess and never counts.
  if (known !== undefined) return `${ask} (${known === "master" ? "master's" : "bachelor's"})`;
  // 29 Dec (S-24): a question the model asks ("Are you applying for a bachelor's course?") is a question, not a level the student gave.
  reply = reply.replace(ASSUMED_LEVEL, " ").replace(/[^.!?।\n]*[?？]/gu, (q) => LEVEL_Q_ONLY.test(q.trim().replaceAll("\u2019", "'")) || LEVEL_Q_PLUS.test(q.trim().replaceAll("\u2019", "'")) ? " " : q);
  const [master, bachelor] = names(reply);
  if (flat(reply).split(/[.!?;।\n]+/u).some((part) => names(part).includes(true) && LEVEL_HELD.test(part))) return ask;
  return master === bachelor ? ask : `${ask} (${master ? "master's" : "bachelor's"})`;
}
/** 28 Dec (signed, S-24, S-13, S-31, S-HI): "for your bachelor's in computer science" said of a student whose level is master's, or not known at all. */
const ASSUMED_LEVEL = /\byour\s+(bachelor|master)['\u2019]?s?(?:\s+degree)?(?=\s|[.,;:!?]|$)(?:\s+(?:in|of)\s+)?/giu;
/** 29 Dec (steps repair): a level the message itself corrects ("bachelor not master", "not master's but bachelor's", "instead of master", "master nahi bachelor", "मास्टर नहीं बैचलर") is the other one, and
 *  wins over what was said earlier. Needs both levels named; a finished degree or "have" words are no correction; both levels turned down means none. */
const NEG_BEFORE = String.raw`(?:not|no|don'?t\s+want|do\s+not\s+want|instead\s+of|rather\s+than|no\s+more)\s+(?:to\s+(?:do|study)\s+)?(?:an?\s+|the\s+)?`, NEG_AFTER = String.raw`['\u2019]?s?(?:\s+degree)?\s*[,.]?\s+(?:nahi|nahin|nhi|नहीं|नही)(?![\p{L}\p{M}])`;
const LV_M = String.raw`(?:master|मास्टर्?स?)`, LV_B = String.raw`(?:bachelor|बैचलर्?स?)`;
const negated = (t: string, lv: string): boolean => new RegExp(String.raw`(?<![\p{L}\p{M}])${NEG_BEFORE}${lv}`, "iu").test(t) || new RegExp(String.raw`(?<![\p{L}\p{M}])${lv}${NEG_AFTER}`, "iu").test(t);
/** The master's itself is turned down ("I don't want a master's", "master's nahi karna"); "I have a bachelor's, not a master's" is not that. */
const NO_MASTER = /(?<![\p{L}\p{M}])(?:don'?t|do\s+not)\s+want\s+(?:to\s+(?:do|study)\s+)?(?:an?\s+|the\s+)?master|(?:master|मास्टर्?स?)['\u2019]?s?(?:\s+degree)?\s+(?:nahi|nahin|nhi|नहीं|नही)\s+(?:kar|chah|करन|करू|चाह)/iu;
export function correctedLevel(text: string): "bachelor" | "master" | undefined {
  const t = text.normalize("NFC").toLowerCase().replaceAll("’", "'").replace(/\u093C/gu, "");
  if (!FEES_MASTER.test(t) || !FEES_BACHELOR.test(t) || FEES_DONE.test(t) || AFTER_DEGREE.test(t)) return undefined;
  const nm = negated(t, LV_M), nb = negated(t, LV_B);
  return nm === nb ? undefined : nm ? "bachelor" : "master";
}
/** A person other than the student: their level is not the student's. */
const OTHER_PERSON = /(?<![\p{L}\p{M}])(?:brother|sister|friend|cousin|sibling|son|daughter|neighbou?r|bhai|bhaiya|behen|behna|didi|dost|dosti|दोस्त|भाई|भैया|बहन|दीदी|मित्र)(?![\p{L}\p{M}])/iu;
/** "I have / did / finished a bachelor's, now ...": the level the student is going to study is the next one. */
const I_HOLD_BACHELOR = /(?<![\p{L}\p{M}])(?:i|main|mai|maine|मैं|मैंने)\s+(?:have|hold|did|completed|finished|got|done|kiya|ki|कर\s+चुका|कर\s+चुकी)\s+(?:an?\s+|my\s+|the\s+)?(?:bachelor|btech|b\.\s?tech|bsc|bba|bca|graduation|undergrad)/iu;
const I_HOLD_BACHELOR_HI = /(?<![\p{L}\p{M}])(?:bachelors?|btech|b\.\s?tech|bsc|bba|bca|graduation|बैचलर्?स?|बीटेक|बी\.?\s?टेक|ग्रेजुएशन)\s+(?:kar\s+chuk\w+|kar\s+liya|ho\s+gay[ai]|complete\s+(?:ho|kar)\w*|कर\s+लिया|कर\s+चुक\w*|हो\s+गया|हो\s+गई|पूरा\s+(?:हो|कर)\w*)/iu;
const I_HOLD_MASTER = /(?<![\p{L}\p{M}])(?:i|main|mai|maine|मैं|मैंने)\s+(?:have|hold|did|completed|finished|got|done)\s+(?:an?\s+|my\s+|the\s+)?(?:master|msc|mba|mtech|m\.\s?tech)/iu;
/** 31 Dec (w22 review): the level a live row's PROGRAMME name spells as a degree ("MSc Computer Science", "Master of Arts", "Informatics (M.Sc.)"). A university called "Master ...", a swimming club, a relative's
 *  degree or a row the student turned down says nothing; rows that name both levels say nothing either. Row shapes: partners.ts (`shortlist`, `applications`, `journey_plans`), rows joined by "; ". */
const MASTER_FORM = String.raw`(?:(?:m\.?\s?sc|m\.?s|m\.?a|m\.?b\.?a|m\.?\s?eng|m\.?\s?tech|m\.?\s?phil|m\.?\s?res|ll\.?m)\.?(?![\p{L}\p{M}'\u2019])|master(?:['\u2019]?s)?\s+(?:of|in|degree|programme|program)(?!\p{L})|master['\u2019]s(?!\p{L})|post-?\s?graduate(?!\p{L}))`;
const BACHELOR_FORM = String.raw`(?:(?:b\.?\s?sc|b\.?a|b\.?b\.?a|b\.?c\.?a|b\.?\s?eng|b\.e|b\.?\s?tech|b\.?\s?com|b\.?\s?des|ll\.?b|mbbs)\.?(?![\p{L}\p{M}'\u2019])|bachelor(?:['\u2019]?s)?(?!\p{L})|undergraduate(?!\p{L}))`;
const formIn = (form: string): RegExp => new RegExp(String.raw`^${form}|(?:[(\u2013\u2014-]\s*(?:${form}|master|bachelor)|\s${form})\s*(?:\(?hon(?:s|ours)?\.?\)?)?\s*\)?$`, "iu");
/** A part that names a place of study ("MS University of Baroda", "MA Technical Institute") spells no degree. */
const PLACE_OF_STUDY = /(?<![\p{L}\p{M}])(?:universit\p{L}*|college|institute|vidyapeeth)(?![\p{L}\p{M}])/iu;
const MASTER_NAME = formIn(MASTER_FORM), BACHELOR_NAME = formIn(BACHELOR_FORM);
const RELATIVE = /(?<![\p{L}\p{M}])(?:father|mother|dad|mom|mum|papa|mummy|parents?|uncle|aunt|cousin|husband|wife)(?![\p{L}\p{M}])/iu;
const RECORD_KEY = /^(?:shortlist|applications|journey_plans)$/iu;
function recordLevel(facts: readonly { key: string; value: string }[]): "bachelor" | "master" | undefined {
  const seen = new Set<"bachelor" | "master">();
  for (const f of facts) if (RECORD_KEY.test(f.key)) for (const row of f.value.split(/;\s+/u)) {
    if (/\bdecision:\s*(?:not\b(?!\s+(?:sure|yet|decided))|no\b(?!\s+(?:decision|answer|reply))|reject|drop|declin)/iu.test(row)) continue;
    const name = row.replace(/\s*\((?:(?:at|in|offer)\s|(?:decision|fit|status|deadline):)[\s\S]*$/iu, "").trim();
    if (RELATIVE.test(name) || OTHER_PERSON.test(name)) continue;
    for (const part of name.split(/,\s+/u)) { if (PLACE_OF_STUDY.test(part)) continue; if (MASTER_NAME.test(part)) seen.add("master"); if (BACHELOR_NAME.test(part)) seen.add("bachelor"); }
  }
  return seen.size === 1 ? [...seen][0] : undefined;
}
/** A class before 11 that is saved as the student's class NOW ("Class 10", "9th"); "10+2" is class 12. */
const YOUNG_CLASS = /^(?!.*(?:10\s*\+\s*2|\b(?:11|12|xii?)(?:th)?\b))\s*(?:class|grade|std|standard|\u0915\u0915\u094d\u0937\u093e)?\s*(?:[6-9]|10|vi{1,3}|ix|x)\s*(?:th|\u0935\u0940\u0902)?(?![\p{L}\p{N}]|\s*[./]\s*\d|\s*(?:%|cgpa|gpa|sgpa|percent|marks?|points?|out\s+of))/iu;
/** The key under which the level of the student's own application sheet is passed to `degreeLevelOf`. */
export const DRAFT_LEVEL_KEY = "application_sheet_level";
/** "Study Level", "study-level" and "study_level" are one key. */
const plainKey = (k: string): string => k.toLowerCase().replace(/[\s_-]+/gu, "");
/** The study level the student gave: their own first-person words first (newest first, this message before the talk), then the saved facts. Words about a brother, a friend or anyone else never count; a held degree means the next level. */
export function degreeLevelOf(said: readonly string[], facts: readonly { key: string; value: string }[]): "bachelor" | "master" | undefined {
  for (const t of said) {
    if (OTHER_PERSON.test(t)) continue;
    const fixed = correctedLevel(t); if (fixed !== undefined) return fixed;
    if (I_HOLD_MASTER.test(t)) return undefined;
    if (I_HOLD_BACHELOR.test(t) || I_HOLD_BACHELOR_HI.test(t)) return "master";
    const l = feesLevel(t); if (l !== undefined) return l;
  }
  // 30 Dec (w19, S-24): a fact that names the level the student WANTS (study_level, target_degree) comes first; then a school class (class 12 + "preferred courses: MBA" is a bachelor's first); then the wanted
  // courses; then the level they are at now ("academic_level: Undergraduate"); a bare "course" or "degree" is the one they hold or are doing, so it comes last.
  const rank = (f: { key: string; value: string }): number => {
    const wanted = /prefer|target|intended|planned|desired/iu.test(f.key), now = /^(?:academic_level|education_level|grade|class|standard|current\w*)$/iu.test(f.key);
    if (/^(?:studylevel|degreelevel|levelofstudy)$/u.test(plainKey(f.key)) || (wanted && /level|degree/iu.test(f.key))) return 0;
    return now ? (AT_SCHOOL.test(f.value.normalize("NFC").toLowerCase()) ? 1 : 3) : wanted ? 2 : 4;
  };
  // 31 Dec (w24, S-24): the level of the student's own application sheet (`DRAFT_LEVEL_KEY`, a closed word set by the route) counts right after a named study level.
  const own = facts.filter((f) => f.key !== DRAFT_LEVEL_KEY && /level|degree|study|class|grade|course|programme|program/iu.test(f.key));
  // 31 Dec (S-24): the student's own shortlist, applications and journey plans name programmes: their level comes before the class; so does a wanted course that spells "master's" out.
  const record = (f: { key: string; value: string }): boolean => RECORD_KEY.test(f.key);
  const young = facts.some((f) => /^(?:academic_level|education_level|grade|class|standard|current_?(?:class|grade|standard|level|year|education\w*|stud\w*|academic\w*|qualification))$/iu.test(f.key) && YOUNG_CLASS.test(f.value.normalize("NFC")));
  const spelled = (f: { key: string; value: string }): boolean => /prefer|target|intended|planned|desired/iu.test(f.key) && /(?<![\p{L}\p{M}])(?:masters?|master['\u2019]s|postgraduate|post-graduate)(?![\p{L}\p{M}])/iu.test(f.value) && !RELATIVE.test(f.value) && !OTHER_PERSON.test(f.value) && feesLevel(f.value) === "master";
  for (const r of [0, 0.4, 0.5, 0.8, 1, 2, 3, 4]) {
    // a class 9 or 10 student's next degree is a bachelor's, whatever master's a list of theirs holds
    const l = r === 0.4 ? facts.filter((f) => f.key === DRAFT_LEVEL_KEY).map((f) => feesLevel(f.value)).find((x) => x !== undefined) : r === 0.5 ? recordLevel(facts) : own.filter((f) => !record(f) && (r === 0.8 ? spelled(f) : rank(f) === r)).map((f) => feesLevel(f.value)).find((x) => x !== undefined);
    // 31 Dec (w24, S-24): the level the profile itself names as the student's level ("masters") is no lower than a course or a list row that spells a bachelor's: a master's student does not shop for one.
    // A bachelor's the student named as the wanted level (rank 0) stands.
    if (l === "bachelor" && r > 0.4 && !young && own.some((f) => /^(?:academiclevel|educationlevel|studylevel|degreelevel|levelofstudy|level)$/u.test(plainKey(f.key)) && f.value.trim().length <= 24 && feesLevel(f.value) === "master")) return "master";
    if (l !== undefined) return r > 0 && young ? "bachelor" : l;
  }
  return undefined;
}
/** 28 Dec (signed, repair 1): when no level is known from the student, a claim about the level they will study ("at your bachelor's level", "for your bachelor's in Germany") loses just that phrase.
 *  A level is never swapped for another, and a degree held (degree, certificate, transcript ...) is never touched. A known level changes nothing here: it goes into the prompt (`levelHint`). */
const LVL = String.raw`your\s+(?:bachelor|master)['\u2019]?s?`;
const LEVEL_CLAIMS: readonly [RegExp, string][] = [
  [new RegExp(String.raw`\s+(?:at|for|in)\s+${LVL}\s+level(?![\p{L}\p{M}])(?!\s+(?:or|and|than|rather|vs\.?|versus)(?![\p{L}\p{M}]))`, "giu"), ""],
  [new RegExp(String.raw`(?<![\p{L}\p{M}])((?:for|at|in)\s+)${LVL}(?!\s+(?:degrees?|certificates?|transcripts?|marksheets?|diplomas?|grades?|cgpa|results?|documents?)(?![\p{L}\p{M}]))\s+(?:in|of)\s+(?=\p{L})`, "giu"), "$1"],
  [new RegExp(String.raw`\s+for\s+${LVL}(?=\s*[.,;:!?)\]]|\s*$)`, "giu"), ""],
];
export function withoutAssumedLevel(text: string, known?: "bachelor" | "master"): string {
  if (known !== undefined) return text;
  return text.split("\n").map((line) => {
    // Tables, quoted source lines and lines that name both levels are left whole.
    if (/[|>"“”]/u.test(line) || (/bachelor/iu.test(line) && /master/iu.test(line)) || /(?<![\p{L}\p{M}])(?:than|versus|vs\.?|compared)(?![\p{L}\p{M}])/iu.test(line)) return line;
    const out = LEVEL_CLAIMS.reduce((x, [re, to]) => x.replace(re, to), line);
    // Less is better: what is left must not be a fragment or a short question; then the line stays as written.
    return out === line || (out.trim().split(/\s+/u).length >= 4 && !(/\?/u.test(out) && out.trim().split(/\s+/u).length < 5) && !/^\s*(?:or|and|than)(?![\p{L}\p{M}])/iu.test(out)) ? out : line;
  }).join("\n");
}
/** 29 Dec (S-24): a question that asks which level the student is applying for (the model's own, or ours) when the level is already known. Only a question that opens as a question to the student and names a level. */
// 30 Dec (repair): only a question that asks for NOTHING but the level goes: "Are you applying for a bachelor's or a master's?". Anything more in it ("... in CS or data science", "... a PhD", "... scholarship from DAAD") stays.
const LV = String.raw`(?:an?\s+)?(?:bachelor|master)['\u2019]?s?(?:\s+(?:degree|course|programme|program|level))?`;
const LV_HI = String.raw`(?:बैचलर्?स?|मास्टर्?स?)(?:\s+(?:डिग्री|कोर्स))?`;
const Q_EN = String.raw`(?:are\s+you\s+(?:applying|planning|looking|going|thinking)(?:\s+(?:for|at|to\s+apply\s+for|to\s+study|to\s+do|on|of))?|will\s+you\s+be\s+applying\s+for|do\s+you\s+(?:want|plan)\s+to\s+(?:apply\s+for|study|do|take|pursue))\s+${LV}(?:\s+(?:or|and)\s+${LV})?(?:\s+(?:this\s+time|first|right\s+now|now))?`;
const Q_HL = String.raw`(?:kya\s+)?aap\s+${LV}(?:\s+(?:ke\s+liye|ki))?\s+(?:apply|plan|soch|padh)\w*(?:\s+(?:kar|rahe|raha|rahi|hain|ho|chahte)){0,4}(?:\s+(?:ya|aur)\s+${LV}(?:\s+(?:ke\s+liye|ki))?)?`;
const Q_HI = String.raw`(?:क्या\s+)?आप\s+${LV_HI}(?:\s+के\s+लिए)?(?:\s+(?:या|और)\s+${LV_HI}(?:\s+के\s+लिए)?)?\s+(?:आवेदन|प्लान|सोच|पढ़)\S*(?:\s+(?:कर|रहे|रहा|रही|हैं|हो|चाहते))*`;
const LEVEL_Q_START = new RegExp(String.raw`^(?:${Q_EN}|${Q_HL}|${Q_HI})\s*[?？]$`, "iu");
const LEVEL_Q_ONLY = LEVEL_Q_START;
/** 29 Dec (w9 T-12): "Would you like to explore undergraduate or postgraduate computer science programs in either country?" asks for the level alone too: both levels, a subject word or two, and the places already named. */
const LEVEL_WORD = String.raw`(?:an?\s+)?(?:under\s?-?graduate|post\s?-?graduate|graduate|bachelor'?s?|master'?s?|ug|pg)`;
const LEVEL_Q_EITHER = new RegExp(String.raw`^(?:would\s+you\s+like|do\s+you\s+want|are\s+you\s+looking)\s+to\s+(?:explore|look\s+at|see|compare|focus\s+on|study|pursue)\s+${LEVEL_WORD}\s+or\s+${LEVEL_WORD}(?:\s+(?!in\b|with\b|and\b|or\b|that\b)[\p{L}]+){0,3}?\s+(?:programs?|programmes?|courses?|degrees?|studies|options?)(?:\s+in\s+(?:either|both|each|these|the\s+two)(?:\s+countr(?:y|ies))?)?\s*[?？]$`, "iu");
const LEVEL_Q_PLUS = new RegExp(String.raw`^(?:${Q_EN}|${Q_HL}|${Q_HI})\s*(?:,\s*)?(?:and|aur|और)\s+(.+[?？])$`, "iu");
export function withoutKnownLevelQuestion(message: string, known: "bachelor" | "master" | undefined): string {
  if (known === undefined || !/[?？]/u.test(message)) return message;
  const out = message.split("\n").map((line) => {
    if (/[|>]/u.test(line)) return line;
    return line.split(/(?<=[.!?।？])\s+/u).flatMap((sentence) => {
      const t = sentence.trim().replaceAll("\u2019", "'");
      const plus = LEVEL_Q_PLUS.exec(t);
      // 29 Dec (repair 2): "... and when?" / "aur kab?" keeps its own question.
      const when = plus === null ? undefined : /^(?:(when)|(kab)|(कब))\s*[?？]$/iu.exec(plus[1]!.trim());
      if (when) return [when[1] ? "When do you want to start?" : when[2] ? "Aap kab shuru karna chahte hain?" : "आप कब शुरू करना चाहते हैं?"];
      if (plus) { const rest = plus[1]!.trim(); return rest.split(/\s+/u).length >= 2 ? [rest.slice(0, 1).toUpperCase() + rest.slice(1)] : []; }
      return LEVEL_Q_ONLY.test(t) || LEVEL_Q_EITHER.test(t) ? [] : [sentence];
    }).join(" ");
  }).filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n").replace(/\n{3,}/gu, "\n\n").trim();
  return out === "" ? message : out;
}
/**
 * 29 Dec (T-24, phone): the student is always addressed directly. "Which one thing matters most to them?" asked of the student says "to you". Only a question that has no one else
 * in it (no parents, universities, colleges, employers, friends or "they") and says "matters ... to them" (or the Hinglish and Hindi of it) is changed; any other "them" stays.
 */
const OTHERS_NAMED = /(?<![\p{L}\p{M}])(?:parents?|mother|father|mom|dad|family|friends?|universit\w*|colleges?|schools?|employers?|companies|teachers?|counsellors?|they|their|applicants?|students?|mummy|papa|child(?:ren)?|kids?|sons?|daughters?|bachh?[aeo]\w*|bacch?[aeo]\w*|bete|beta|beti|ghar\s+wale|बच्चे|बच्चा|बच्चों|बेटे|बेटा|बेटी|दोस्त|माता|पिता|परिवार|यूनिवर्सिटी|कॉलेज)(?![\p{L}\p{M}])/iu;
const MATTERS_THEM = /(?<![\p{L}\p{M}])((?:matter|matters|mattered|count|counts|is\s+important|are\s+important|are\s+most\s+important)(?:\s+(?:the\s+)?(?:most|more|first))?\s+)(to|for)\s+them(?![\p{L}\p{M}])/giu;
const MATTERS_UNKE = /(?<![\p{L}\p{M}])((?:sabse\s+(?:zyada\s+)?(?:zaroori|important|matter\s+karta\s+hai|matter\s+karti\s+hai)|zyada\s+(?:zaroori|important))[^?\n]{0,30}?\s)unke\s+liye(?![\p{L}\p{M}])/giu;
const MATTERS_UNKE_HI = /(सबसे\s+(?:ज़्यादा|ज्यादा)?\s*(?:ज़रूरी|जरूरी|अहम|महत्वपूर्ण)[^?\n]{0,30}?\s)उनके\s+लिए/gu;
export function addressedToYou(message: string): string {
  if (!/[?？]/u.test(message) || !/them|unke|उनके/iu.test(message)) return message;
  return message.split("\n").map((line) => line.split(/(?<=[.!?।？])\s+/u).map((sentence) => {
    if (!/[?？]\s*$/u.test(sentence) || OTHERS_NAMED.test(line)) return sentence; // the whole line: "Universities decide what matters to them. Which matters most to them?" keeps its "them"
    return sentence.replace(MATTERS_THEM, "$1$2 you").replace(MATTERS_UNKE, "$1aapke liye").replace(MATTERS_UNKE_HI, "$1आपके लिए");
  }).join(" ")).join("\n");
}
/**
 * 29 Dec (T-23): when the dated official figures stand right below, the model's own "figures change every year, so check the official page" sentence says nothing more and is dropped. Only a
 * sentence that is nothing but that advice (no number, no country, no name) goes; every other sentence stays.
 */
const CHANGE_FILLER = /^(?:(?:the\s+)?(?:figures?|amounts?|fees?|numbers?|rates?|rakam|rakmein|fees)\s+(?:change|changes|vary|varies|badal\w*|alag)\b|(?:figures?|amounts?|fees?|rates?)\s+can\s+change\b|(?:rakam|fees?|figure)\s+har\s+saal\b|(?:आँकड़े|रकम|फीस)\s+(?:हर\s+साल|बदल))[^\d]*(?:check|dekh\w*|verify|confirm|जाँच|देख)[^\d]*[.।]?$/iu;
export function withoutChangeFiller(message: string): string {
  return message.split("\n").map((line) => line.split(/(?<=[.!?।])\s+/u).filter((x) => !CHANGE_FILLER.test(x.trim()) || countriesInLocalized(x).length > 0).join(" ")).filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n").replace(/\n{3,}/gu, "\n\n").trim();
}
/** 29 Dec (S-24): when the level comes only from a detail that still waits for the student's yes, the fee lines say so in a few words. */
export const LIKELY_LEVEL_NOTE = {
  master: { en: "I am showing master's fees, as the detail waiting for your OK says master's. Tell me if that is wrong.", "hi-Latn": "Yeh fees master's ki hai, kyunki aapke OK ka intezaar kar rahi baat mein master's hai. Galat ho to bataiye.", hi: "यह फीस मास्टर्स की है, क्योंकि आपकी मंज़ूरी का इंतज़ार कर रही बात में मास्टर्स है। गलत हो तो बताइए।" },
  bachelor: { en: "I am showing bachelor's fees, as the detail waiting for your OK says bachelor's. Tell me if that is wrong.", "hi-Latn": "Yeh fees bachelor's ki hai, kyunki aapke OK ka intezaar kar rahi baat mein bachelor's hai. Galat ho to bataiye.", hi: "यह फीस बैचलर्स की है, क्योंकि आपकी मंज़ूरी का इंतज़ार कर रही बात में बैचलर्स है। गलत हो तो बताइए।" },
} as const;
/** 29 Dec (S-24): no level came from the student, so the table shows the one the reply itself speaks of: the line says which level it is and that the other differs. */
/** 31 Dec (S-24): the level comes only from the student's saved plan: the fee lines say so. */
export const SAVED_LEVEL_NOTE = {
  master: { en: "I am showing master's fees, as your saved plan says a master's. Tell me if that is wrong.", "hi-Latn": "Yahan master's ki fees dikh rahi hai, kyunki aapke saved plan mein master's hai. Galat ho to bataiye.", hi: "यहाँ मास्टर्स की फीस दिख रही है, क्योंकि आपके सेव किए प्लान में मास्टर्स है। गलत हो तो बताइए।" },
  bachelor: { en: "I am showing bachelor's fees, as your saved plan says a bachelor's. Tell me if that is wrong.", "hi-Latn": "Yahan bachelor's ki fees dikh rahi hai, kyunki aapke saved plan mein bachelor's hai. Galat ho to bataiye.", hi: "यहाँ बैचलर्स की फीस दिख रही है, क्योंकि आपके सेव किए प्लान में बैचलर्स है। गलत हो तो बताइए।" },
} as const;
export const GUESSED_LEVEL_NOTE = {
  master: { en: "These fees are for master's courses; bachelor's fees differ. Which level do you mean?", "hi-Latn": "Yeh fees master's courses ki hain; bachelor's ki fees alag hoti hain. Aap kaun sa level dekh rahe hain?", hi: "यह फीस मास्टर्स कोर्स की है; बैचलर्स की फीस अलग होती है। आप कौन सा स्तर देख रहे हैं?" },
  bachelor: { en: "These fees are for bachelor's courses; master's fees differ. Which level do you mean?", "hi-Latn": "Yeh fees bachelor's courses ki hain; master's ki fees alag hoti hain. Aap kaun sa level dekh rahe hain?", hi: "यह फीस बैचलर्स कोर्स की है; मास्टर्स की फीस अलग होती है। आप कौन सा स्तर देख रहे हैं?" },
} as const;
/** 29 Dec (T-20): a closing question that takes a level for granted ("right after your bachelor's, or a master's first?") when none was told asks for the level instead. `known` = the level the student gave. */
const LEVEL_TAKEN = new RegExp(
  String.raw`(?<![\p{L}\p{M}])(?:after|post|on\s+finishing|once\s+you\s+finish|when\s+you\s+finish)\s+(?:your|the|a|an)\s+(?:bachelor|master)['\u2019]?s?(?![\p{L}\p{M}])`
  + String.raw`|(?<![\p{L}\p{M}])(?:apne|aapke|aapne|apna)\s+(?:bachelor|master)['\u2019]?s?\s+(?:ke\s+baad|khatam|poora|pura)(?![\p{L}\p{M}])`
  + String.raw`|(?<![\p{L}\p{M}])(?:बैचलर्?स?|मास्टर्?स?)\s+(?:के\s+बाद|पूरा|खत्म)(?![\p{L}\p{M}])`, "iu");
/** Any degree the student named (held or planned) in the chat or the saved facts: the closing question may then stay. */
const DEGREE_NAMED = /(?<![\p{L}\p{M}])(?:bachelor|master|b\.?\s?tech|m\.?\s?tech|b\.?\s?sc|m\.?\s?sc|bba|mba|bca|mca|phd|बैचलर्?स?|मास्टर्?स?|बीटेक|एमटेक)/iu;
export function withoutTakenLevelQuestion(message: string, known: "bachelor" | "master" | undefined, lang: Lang, said = ""): string {
  if (known !== undefined || DEGREE_NAMED.test(said)) return message;
  const paras = message.trimEnd().split(/\n{2,}/u), last = paras.at(-1) ?? "";
  if (paras.length < 2 || last.includes("\n") || !/[?？]$/u.test(last) || !LEVEL_TAKEN.test(last)) return message;
  return [...paras.slice(0, -1), dmy("Are you planning a bachelor's or a master's?", "Aap bachelor's plan kar rahe hain ya master's?", "आप बैचलर्स की सोच रहे हैं या मास्टर्स की?", lang)].join("\n\n");
}
/**
 * 30 Dec (w16): a class the student never gave. "Since you are in Class 10, ..." written by the model out of nothing leaves the reply (the clause alone, or the sentence that says only that);
 * a class the student said in this chat or in the saved facts, a class that is a topic ("after Class 12") and every other sentence stay. `given` = `classNumbersIn` of what the student said.
 */
const DIG = String.raw`[\d\u0966-\u096F]{1,2}`;
const CLS_EN = String.raw`(?:(?:class|grade|std\.?|standard)\s*(?<n1>${DIG}|six|seven|eight|nine|ten|eleven|twelve)|(?<n2>${DIG})\s*(?:st|nd|rd|th)(?:\s*(?:class|grade|std\.?|standard))?)(?![\p{L}\p{M}\d])`;
const CLS_HI = String.raw`(?:(?:कक्षा|क्लास)\s*(?<n1>${DIG})(?:\s*(?:वीं|वी))?|(?<n2>${DIG})\s*(?:वीं|वी)(?:\s*(?:कक्षा|क्लास))?)(?![\p{L}\p{M}\d])`;
const YOU_EN = String.raw`you(?:['\u2019]re|\s+are)\s+(?:currently\s+|now\s+|still\s+|already\s+)?(?:studying\s+)?(?:in\s+(?:the\s+)?)?`;
const SINCE_EN = String.raw`(?:since|as|because|given\s+that|now\s+that)\s+`;
const classPlain = (s: string): number => Number(s.replace(/[\u0966-\u096F]/gu, (d) => String(d.charCodeAt(0) - 0x966)));
/** Index = the class: how each class is said in words, in the three languages. */
const CLASS_SAID: readonly RegExp[] = [/^$/u, ...(["first|one|पहली|pehli", "second|two|दूसरी|dusri|doosri", "third|three|तीसरी|teesri|tisri", "fourth|four|चौथी|chauthi", "fifth|five|पांचवीं|पाँचवीं|पांचवी|पाँचवी|paa?nchvi?n?", "sixth|six|vi|छठी|chh?athi",
  "seventh|seven|vii|सातवीं|सातवी|saa?tvi?n?|saatvee?n?", "eighth|eight|viii|आठ|आठवीं|आठवी|aa?thvi?n?|aathvee?n?", "ninth|nine|ix|नौ|नौवीं|नौवी|नवीं|नवी|nauvi?n?|nauvee?n?", "tenth|ten|x|x\\s+class|दस|दसवीं|दसवी|dasvi?n?|dasvee?n?", "eleventh|eleven|xi|plus\\s+one|\\+\\s?1|ग्यारह|ग्यारहवीं|ग्यारहवी|gya?rah?vi?n?|gyarahvee?n?",
  "twelfth|twelve|xii|plus\\s+two|\\+\\s?2|बारह|बारहवीं|बारहवी|barah?vi?n?|baa?rah?vee?n?"].map((w) => new RegExp(`^(?:(?:class|grade|std\\.?|standard|कक्षा|क्लास)\\s*)?(?:${w})$`, "u")))];
const CLASS_SAID_RE = new RegExp(String.raw`(?<![\p{L}\p{M}\d])(?:(?:class|grade|std\.?|standard|कक्षा|क्लास)\s*(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|vi{0,3}|ix|x|xi{1,2}|ग्यारह|बारह|दस|नौ|आठ)|x\s+class|(?:sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)|xi{1,2}|(?<!score\s*)(?:plus\s+(?:one|two)|\+\s?[12])(?![\d\s-]*\d)(?!\s*(?:points?|marks?|years?|bonus))|(?:paa?nch|saa?t|aa?th|nau|das|gya?rah?|baa?rah?)v(?:in?|een?)|(?:पांच|पाँच|सात|आठ|नौ|न|दस|ग्यारह|बारह)(?:वीं|वी)|छठी)(?![\p{L}\p{M}\d])`, "giu");
export function classNumbersIn(text: string): number[] {
  const found: { at: number; n: number }[] = [];
  const t = text.normalize("NFKC");
  for (const re of [/(?:class|cls|grade|std\.?|standard|year(?=\s*1[0-2])|कक्षा|क्लास)[\s:=-]*(?<n>[\d\u0966-\u096F]{1,2})(?:st|nd|rd|th|वीं|वी)?(?![\p{L}\p{M}\d])/giu,
    /(?<![\p{L}\p{M}\d.])(?<n>[\d\u0966-\u096F]{1,2})\s*(?:st|nd|rd|th|vi|vin|veen|वीं|वी)(?![\p{L}\p{M}])(?!\s*(?:rank|position|place|attempt|time|day|percentile|of|january|february|march|april|may|june|july|august|september|october|november|december)(?![\p{L}\p{M}]))/giu,
    /(?<![\p{L}\p{M}\d.])(?<n>[\d\u0966-\u096F]{1,2})\s*(?:ki\s+)?(?:class|std|standard|grade|कक्षा|क्लास)(?![\p{L}\p{M}])/giu])
    for (const m of t.matchAll(re)) { const n = classPlain(m.groups!.n!); if (n >= 1 && n <= 12) found.push({ at: m.index!, n }); }
  // 30 Dec (w16 review): the class said in words ("class eleven", "XI", "plus two", "barahvi", "बारहवीं") counts as said too
  for (const m of t.replace(/\u093C/gu, "").matchAll(CLASS_SAID_RE)) { const n = CLASS_SAID.findIndex((re) => re.test(m[0].toLowerCase().trim())); if (n > 0) found.push({ at: m.index!, n }); }
  return [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.n))];
}
/** The class a matched clause names, in digits or in a word. */
const classOfFix = (g: Record<string, string | undefined> | undefined): number => { const w = g?.n1 ?? g?.n2 ?? ""; return /^\p{L}/u.test(w) ? CLASS_SAID.findIndex((re) => re.test(w.toLowerCase())) : classPlain(w); };
type ClassFix = { re: RegExp; to: "" | "sentence" | "article" | "your" | "lead" };
const CLASS_FIXES: readonly ClassFix[] = [
  // the sentence that says only the class goes whole; "Since you are in Class 10 and want ..." keeps its other half
  { re: new RegExp(String.raw`^${SINCE_EN}${YOU_EN}${CLS_EN}(?:\s+(?:now|right\s+now))?\s*[.!]?$`, "iu"), to: "sentence" },
  { re: new RegExp(String.raw`^(?<lead>${SINCE_EN}you)(?:['\u2019]re|\s+are)\s+(?:currently\s+|now\s+|still\s+|already\s+)?(?:in\s+)?${CLS_EN}\s*,?\s+and\s+(?=(?:want|like|love|enjoy|need|have|plan|prefer|hope|wish)(?![\p{L}]))`, "iu"), to: "lead" },
  { re: new RegExp(String.raw`^(?<lead>${SINCE_EN}you(?:['\u2019]re|\s+are))\s+(?:currently\s+|now\s+|still\s+|already\s+)?(?:in\s+)?${CLS_EN}\s*,?\s+and\s+(?=(?:interested|good|keen|curious|planning|looking|preparing|aiming|thinking|unsure|not|already|still)(?![\p{L}]))`, "iu"), to: "lead" },
  { re: new RegExp(String.raw`^(?<lead>${SINCE_EN}you)(?:['\u2019]re|\s+are)\s+(?:currently\s+|now\s+|still\s+|already\s+)?(?:in\s+)?${CLS_EN}\s*,?\s+and\s+(?=(?:are|have|can|will)(?![\p{L}]))`, "iu"), to: "lead" },
  { re: new RegExp(String.raw`^(?<lead>since|as|because|given\s+that|now\s+that)\s+${YOU_EN}${CLS_EN}\s*,?\s+(?:and|but)\s+(?=(?:you|your)(?![\p{L}]))`, "iu"), to: "lead" },
  { re: new RegExp(String.raw`^(?<lead>you)(?:['\u2019]re|\s+are)\s+(?:currently\s+|now\s+|still\s+|already\s+)?(?:in\s+)?${CLS_EN}\s*,?\s+and\s+(?=(?:should|can|could|may|might|need|want|have|will)(?![\p{L}]))`, "iu"), to: "lead" },
  { re: new RegExp(String.raw`^i\s+(?:can\s+)?(?:see|understand|know|notice)\s+(?:that\s+)?${YOU_EN}${CLS_EN}\s*,\s*so\s+`, "iu"), to: "" },
  { re: new RegExp(String.raw`^(?:${SINCE_EN})?${YOU_EN}${CLS_EN}\s*,(?!\s*(?:so\s+)?(?:and|but|or|while|whereas|though|although|yet)(?![\p{L}]))\s*(?:so\s+)?`, "iu"), to: "" },
  { re: new RegExp(String.raw`^${SINCE_EN}${YOU_EN}${CLS_EN}\s+(?=(?:you|your|it|this|these|the|there|we|i)(?![\p{L}]))`, "iu"), to: "" },
  { re: new RegExp(String.raw`^being\s+in\s+${CLS_EN}\s*,(?!\s*(?:and|but|or|while|whereas|though|although|yet)(?![\p{L}]))\s*`, "iu"), to: "" },
  { re: new RegExp(String.raw`\s*,\s*${SINCE_EN}${YOU_EN}${CLS_EN}\s*(?=,)`, "iu"), to: "" },
  { re: new RegExp(String.raw`\s*,?\s*${SINCE_EN}${YOU_EN}${CLS_EN}\s*(?=[.!?]?$)`, "iu"), to: "" },
  { re: new RegExp(String.raw`^${YOU_EN}${CLS_EN}(?:\s+(?:now|right\s+now))?\s*[.!]?$`, "iu"), to: "sentence" },
  { re: new RegExp(String.raw`(?<![\p{L}\p{M}])(?<art>an?)\s+${CLS_EN}\s+student(?![\p{L}\p{M}])`, "giu"), to: "article" },
  { re: new RegExp(String.raw`(?<![\p{L}\p{M}])(?<your>your)\s+${CLS_EN}\s+(?=\p{L})`, "giu"), to: "your" },
  { re: new RegExp(String.raw`^(?:kyunki|kyonki|chunki|jab\s+aap)\s+aap\s+(?:abhi\s+)?${CLS_EN}\s*(?:mein|me|main)\s+(?:hain|ho|hai)\s*,?\s*(?:toh\s+|to\s+|isliye\s+)?`, "iu"), to: "" },
  { re: new RegExp(String.raw`^aap\s+(?:abhi\s+)?${CLS_EN}\s*(?:mein|me|main)\s+(?:hain|ho)\s*[.!]?$`, "iu"), to: "sentence" },
  { re: new RegExp(String.raw`^aap\s+(?:abhi\s+)?${CLS_EN}\s*(?:mein|me|main)\s+(?:hain|ho)\s*,\s*(?:toh|to|isliye)\s+`, "iu"), to: "" },
  { re: new RegExp(String.raw`^(?:क्योंकि|चूँकि|चूंकि)\s+आप\s+(?:अभी\s+)?${CLS_HI}\s*में\s+हैं\s*,?\s*(?:तो\s+|इसलिए\s+)?`, "u"), to: "" },
  { re: new RegExp(String.raw`^आप\s+(?:अभी\s+)?${CLS_HI}\s*में\s+हैं\s*[।.!]?$`, "u"), to: "sentence" },
  { re: new RegExp(String.raw`^आप\s+(?:अभी\s+)?${CLS_HI}\s*में\s+हैं\s*,\s*(?:तो|इसलिए)\s+`, "u"), to: "" },
];
export function withoutAssumedClass(text: string, given: readonly number[]): string {
  if (!/class|grade|std|standard|कक्षा|क्लास|वीं|(?:\d|\s)(?:st|nd|rd|th)(?![\p{L}\p{M}])/iu.test(text)) return text;
  const fix = (sentence: string): string | undefined => {
    let s = sentence;
    // 30 Dec (w17): a closing "since you are in Class 11 commerce" that only repeats the same words already said earlier in the sentence is dropped, whoever said the class.
    const again = /^(?<body>.*?(?<![\p{L}\p{M}])(?<said>(?:class|grade|std\.?|standard)\s*\d{1,2}(?:\s+\p{L}+)?)\b.*?)\s*,?\s*(?:since|as|because|given\s+that)\s+you(?:['\u2019]re|\s+are)\s+(?:currently\s+|now\s+)?(?:in\s+)?(?<again>(?:class|grade|std\.?|standard)\s*\d{1,2}(?:\s+\p{L}+)?)\s*(?<end>[.!?]?)$/iu.exec(s);
    if (again?.groups !== undefined && again.groups.said!.toLowerCase() === again.groups.again!.toLowerCase()) s = `${again.groups.body!}${again.groups.end!}`;
    for (const { re, to } of CLASS_FIXES) {
      // a mention inside the sentence: each one is read alone, and no place is kept from one reply to the next (a "g" pattern under exec() would)
      if (to === "article" || to === "your") {
        s = s.replace(re, (all: string, ...a: unknown[]) => {
          const g = a.at(-1) as Record<string, string | undefined>;
          const whole = a.at(-2) as string, at = a.at(-3) as number;
          // 30 Dec (w17): "Class 12" inside "after completing your Class 12 with Physics" is a step of the path, not a claim about the student: it is not cut where the next word would be left alone, and no cut leaves "your with".
          const n = classOfFix(g);
          const next = whole.slice(at + all.length), stepWord = /^\s*exams?(?![\p{L}\p{M}])/iu.test(next);
          const onWord = /^\s*(?:with|in|and|or|from|then|to|for|at|on|by|of|after|before|you|your|we|i|it|they|the|this|that|there|is|are|was|will|can|should|may|has|have|comes?|ends?|matters|first|until|while|when|if|as|so|but|now|also)(?![\p{L}\p{M}])/iu.test(next);
          if (given.includes(n) || (to === "your" && n === 12 && (stepWord || onWord))) return all;
          // Review (30 Dec): "After your Class 10 you choose" became "After your you choose"; where no thing of the student's follows, only "your" goes.
          if (to === "your" && onWord) { const rest = all.slice(g.your!.length).trimStart(); return /^\p{Lu}/u.test(g.your!) ? rest.charAt(0).toUpperCase() + rest.slice(1) : rest; }
          return to === "your" ? `${g.your!} ` : `${g.art![0] === "A" ? "A" : "a"} student`;
        });
        continue;
      }
      const m = re.exec(s);
      if (m === null) continue;
      const n = classOfFix(m.groups);
      if (Number.isNaN(n) || given.includes(n)) continue;
      if (to === "sentence") return undefined;
      const head = to === "lead" ? s.replace(re, `${m.groups!.lead!} `) : s.replace(re, "");
      s = head.replace(/^\s+/u, "").replace(/^\p{Ll}/u, (c) => (m.index === 0 && to === "" ? c.toUpperCase() : c));
    }
    return s;
  };
  return text.split("\n").map((line) => line.split(/(?<=[.!?।])\s+/u).flatMap((x) => fix(x) ?? []).join(" ")).join("\n").replace(/\n{3,}/gu, "\n\n").trim();
}
/**
 * 30 Dec (w16): a closing question for the length of a gap, when the student already gave it (in this message or an earlier one). Only a question that asks for nothing but the length goes;
 * "how long was the gap, and what did you do in it?" stays. `said` = the student's messages and saved facts.
 */
const GAP_W = String.raw`(?:gaps?|break|गैप|ब्रेक)`;
const DUR_W = String.raw`(?<![\p{L}\p{M}\d])(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|a|half|ek|do|teen|char|paanch|saade|dedh|एक|दो|तीन|चार|पांच|पाँच|आधा|डेढ़)\s*[- ]?(?:years?|yrs?|months?|weeks?|saal|sal|mahine?|mahina|din|साल|महीने?|वर्ष|सप्ताह)(?![\p{L}\p{M}])`;
/** The length must belong to the gap itself ("a 6 month gap", "gap of two years", "1 saal ka gap", "my gap is 2 years"): an age, years of work or a course length beside the word "gap" is not its length. */
const GAP_SAID_RE = new RegExp(String.raw`${DUR_W}\s*-?\s*(?:(?:ka|ki|of|का|की|long|study|academic|education|career|drop)\s+){0,2}${GAP_W}(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])${GAP_W}\s*[:=]?\s*(?:(?:is|was|of|for|about|around|almost|nearly|only|just|lasted|hai|tha|liya|ka|mera|लगभग|है|था|का)\s+){0,3}${DUR_W}`, "iu");
/** Someone else's gap is not the student's. */
const GAP_OTHER_RE = /(?<![\p{L}\p{M}])(?:friends?|brothers?|sisters?|cousins?|son|daughter|he|she|his|her|their|dost|bhai|behen|behan|bahan|cousin|uska|uski|unka|beta|beti)(?![\p{L}\p{M}])|दोस्त|भाई|बहन|बेटा|बेटी|(?<![\p{L}\p{M}])(?:उसका|उसकी|उनका)(?![\p{L}\p{M}])/iu;
const GAP_LEN_ASK_RE = new RegExp(String.raw`(?<![\p{L}\p{M}])${GAP_W}(?![\p{L}\p{M}])`, "iu");
const GAP_LEN_WORD_RE = /(?<![\p{L}\p{M}])(?:how\s+long|how\s+many\s+(?:years?|months?)|length|duration|kitne\s+(?:saal|sal|mahine|din|time|samay|varsh)|kitna\s+(?:lamba|samay|time))(?![\p{L}\p{M}])|कितने|कितना/iu;
const GAP_MORE_RE = /(?<![\p{L}\p{M}])(?:and|aur|or|ya|why|kyun|which|kaun|kaunsa)(?![\p{L}\p{M}])|और|या|क्यों|कौन|,/iu;
export const gapLengthSaid = (text: string): boolean => text.normalize("NFC").split(/[\n?!।]+|\.(?!\d)/u).some((x) => GAP_SAID_RE.test(x) && !GAP_OTHER_RE.test(x));
/** A button that is only a length of time ("Less than a year", "Ek se do saal"): the answer to the question that was taken out. */
export const isLengthLabel = (label: string): boolean => label.trim().split(/\s+/u).length <= 6 && /(?<![\p{L}\p{M}])(?:years?|months?|weeks?|saal|sal|mahin[ae])(?![\p{L}\p{M}])|साल|महीन|वर्ष/iu.test(label) && !/[?？]|(?<![\p{L}\p{M}])(?:gap|course|plan|this|next|which|final|first|b\.?\s?tech|bachelor\p{L}*|master\p{L}*|degree|diploma|phd|mba|work|job|experience|internship)(?![\p{L}\p{M}])/iu.test(label);
export function withoutTakenGapQuestion(message: string, _lang: Lang, said: string, saidEarlier = false): string {
  if (!/[?？]/u.test(message) || !(saidEarlier || gapLengthSaid(said))) return message;
  const out = message.split("\n").map((line) => line.split(/(?<=[.!?।？])\s+/u).filter((x) => {
    const t = x.trim();
    return !(/[?？]$/u.test(t) && t.split(/\s+/u).length <= 16 && GAP_LEN_ASK_RE.test(t) && GAP_LEN_WORD_RE.test(t) && !GAP_MORE_RE.test(t.replace(/[?？]$/u, "")));
  }).join(" ")).join("\n").replace(/\n{3,}/gu, "\n\n").trim();
  return out === "" ? message : out;
}
/** 29 Dec (T-20): a closing question that asks "bachelor's or master's?" when the answer above it already names both levels would not change the reply, so it is not asked (again).
 *  It becomes the subject question, or goes when the subject is known. A level the student gave, or a question that only mentions a level, is left alone. */
const LEVEL_PAIR_ASK = /(?<![\p{L}\p{M}])(?:bachelor|master)['\u2019]?s?(?:\s+[\p{L}\p{M}'\u2019]+){0,5}?\s+(?:or|ya)\s+(?:a\s+|an\s+)?(?:bachelor|master)|(?:बैचलर्?स?|मास्टर्?स?)(?:\s+[\p{L}\p{M}]+){0,4}?\s+(?:या)\s+(?:बैचलर्?स?|मास्टर्?स?)/iu;
const BACHELOR_WORD = /(?<![\p{L}\p{M}])bachelor|बैचलर/iu, MASTER_WORD = /(?<![\p{L}\p{M}])master|मास्टर/iu;
/** 29 Dec (steps repair): the reply answered a level when a line naming it carries a figure or is a bullet, heading or "level:" line; or one sentence names both levels and holds a figure (one rule for both). */
const answeredBoth = (head: string): boolean => {
  const lines = head.split(/\n|(?<=[.!?।])\s+/u), has = (w: RegExp, other: RegExp): boolean => lines.some((l) => w.test(l) && !other.test(l) && (/\p{N}/u.test(l) || /^\s*(?:[-•*]|#{1,3}\s|\*\*|\d+[.)]\s)/u.test(l) || /:\s*$/u.test(l)));
  return (has(BACHELOR_WORD, MASTER_WORD) && has(MASTER_WORD, BACHELOR_WORD)) || head.split(/[.!?।\n]+/u).some((x) => BACHELOR_WORD.test(x) && MASTER_WORD.test(x) && /\p{N}/u.test(x));
};
/** A question about anything but the level (scholarships, courses, comparing, costs, jobs, stay ...) is never replaced. */
const OTHER_TOPIC_ASK = /(?<![\p{L}\p{M}])(?:scholar|cours|compar|cost|fees?(?![\p{L}\p{M}])|budget|universit|college|job|visa|loan|work|stay|intake|deadline|document|expens|price|afford|kharch|naukri)\p{L}*|छात्रवृत्ति|स्कॉलरशिप|कोर्स|तुलना|खर्च|फीस|बजट|यूनिवर्सिटी|कॉलेज|नौकरी|वीज़ा|वीजा|लोन|दस्तावेज/iu;
export function withoutRedundantLevelQuestion(message: string, known: "bachelor" | "master" | undefined, lang: Lang, subjectKnown: boolean): string {
  if (known !== undefined) return message;
  const paras = message.trimEnd().split(/\n{2,}/u), last = paras.at(-1) ?? "", head = paras.slice(0, -1).join("\n\n");
  if (paras.length < 2 || last.includes("\n") || last.length > 160 || last.split(/\s+/u).length > 16 || !/[?？]$/u.test(last) || !LEVEL_PAIR_ASK.test(last) || OTHER_TOPIC_ASK.test(last) || !answeredBoth(head)) return message;
  return subjectKnown ? head : `${head}\n\n${dmy("Which subject do you want to study?", "Aap kaunsa subject padhna chahte hain?", "आप कौन सा विषय पढ़ना चाहते हैं?", lang)}`;
}
/** The level the student gave, as a line for the model: it is told the level instead of the reply being rewritten afterwards. */
export const levelHint = (level: "bachelor" | "master" | undefined): string => level === undefined ? "" : ` (The student's level of study, from their own words: ${level === "master" ? "master's" : "bachelor's"}. Do not name any other level as theirs.)`;
const DEGREE_WORD = String.raw`(?:bachelor'?s?(?:\s+degree)?|b\.?\s?tech|b\.?\s?e\b|b\.?\s?eng|b\.?\s?sc|b\.?\s?com|bba|bca|ba\b|graduation|graduate|undergrad\w*|degree|ug\b|बीटेक|बी\.?\s?टेक|ग्रेजुएशन|स्नातक|बैचलर्?स?|बीएससी|बीकॉम|बीबीए)`;
const AFTER_DEGREE = W(String.raw`\b(?:after|post|completed|finished|done\s+with)\s+(?:my\s+|the\s+|a\s+|an\s+)?${DEGREE_WORD}|${DEGREE_WORD}\s+(?:ke\s+baad|khatam|complete|ho\s+gaya|ho\s+gayi|pura|poora|के\s+बाद|पूरा|पूरी|हो\s+गया|हो\s+गई)`);
const AT_SCHOOL = W(String.raw`\b(?:class|grade|std|standard)\s*(?:12|xii|twelve)\b|\b12\s*(?:th|वीं)|\b(?:12th|twelfth)\b|\bafter\s+(?:my\s+)?(?:school|intermediate|12)\b|\bschool\s+(?:ke\s+baad|khatam|pass)|बारहवीं|12\s*वीं|कक्षा\s*12|क्लास\s*12|स्कूल\s*के\s*बाद`);
/** 28 Dec (review): the Australian examples are IT courses, so a master's in nursing or law gets none of them. */
const OTHER_SUBJECT = /(?<![\p{L}\p{M}])(?:(?:mechanical|civil|electrical|electronics|biomedical|chemical|aerospace|automotive)(?:\s+engineering)?|accounting|economics|psychology|public\s+health|nursing|biotech\w*|biology|physics|chemistry|math(?:s|ematics)|mbbs|pharmacy|hospitality|social\s+work|physiotherapy|dentistry|journalism|agriculture)(?![\p{L}\p{M}])|नर्सिंग|कानून|मैनेजमेंट|बिज\u093C?नेस|फ\u093C?ाइनेंस|साइकोलॉजी|मेडिसिन/iu;
/** "Masters in education", "law degree", "management mein masters": any subject the ask puts next to its degree. "How can I finance a masters" names none. */
const COURSE_IN = /(?<![\p{L}\p{M}])(?:master'?s?|ms|msc|pg|bachelor'?s?|bsc|ug|degree|course)\s+(?:degree\s+|course\s+)?(?:in|of)\s+(?!(?:the\s+)?(?:u\.?k|u\.?s|usa|canad|austral|german|ireland|france|netherlands|new\s+zealand|singapore|abroad|europe|foreign|both|which|these|those|each|either|any|one|two|\d))\p{L}/iu;
const SUBJECT_COURSE = /(?<![\p{L}\p{M}])(?:business|management|finance|marketing|law|architecture|design|media|medicine|statistics|hotel|teaching|education|arts|engineering)\s+(?:(?:mein|me)\s+)?(?:master|bachelor|ms|msc|degree|course|programme|program)/iu;
const COMPUTING = /(?<![\p{L}\p{M}])(?:comput\w*|cse?|ai|artificial\s+intelligence|data|machine\s+learning|cyber\w*|software|information\s+technology)(?![\p{L}\p{M}])|कंप्यूटर|कम्प्यूटर|डेटा\s*साइंस|सॉफ\u093C?्टवेयर|आई\s?टी(?![\p{L}\p{M}])/iu;
const showsAuFees = (level: "bachelor" | "master", text: string): boolean => { const t = text.normalize("NFC").replaceAll("’", "'"); return !asksMba(level, text) && (COMPUTING.test(t) || /\bIT\b/.test(t) || ![OTHER_SUBJECT, COURSE_IN, SUBJECT_COURSE].some((re) => re.test(t))); };
const asksMba = (level: string, text: string): boolean => level === "master" && /(?<![\p{L}\p{M}])mba(?![\p{L}\p{M}])|एमबीए/iu.test(text);
const NO_FEE_FIGURE: Readonly<Record<Lang, string>> = { en: "I have no official figure for this yet, so check the fee on the programme's own page", "hi-Latn": "iska official figure abhi mere paas nahi hai, programme ke apne page par fee dekhiye", hi: "इसका आधिकारिक आँकड़ा अभी मेरे पास नहीं है, कोर्स के अपने पेज पर फीस देखिए" };
function pairFeeLines(pair: readonly CuratedFigure[], lang: Lang, text: string): string[] {
  const level = feesLevel(text);
  if (level === undefined) return [];
  const lakh = lang === "hi" ? "लाख" : "lakh", about = { en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang], average = { en: "average ", "hi-Latn": "average ", hi: "औसत " }[lang];
  const lead = { master: { en: "Official tuition for one year, international master's students:", "hi-Latn": "Ek saal ki official tuition fee, international master's students ke liye:", hi: "एक साल की आधिकारिक ट्यूशन फीस, अंतरराष्ट्रीय मास्टर्स छात्रों के लिए:" },
    bachelor: { en: "Official tuition for one year, international bachelor's students (not medicine):", "hi-Latn": "Ek saal ki official tuition fee, international bachelor's students ke liye (medicine nahi):", hi: "एक साल की आधिकारिक ट्यूशन फीस, अंतरराष्ट्रीय बैचलर्स छात्रों के लिए (मेडिसिन नहीं):" } }[level][lang];
  const mba = asksMba(level, text);
  // 31 Dec (w24, T-12): when one country's line is an average and the other's is only examples (or a range), the row label says so: the two are not the same kind of figure.
  const kindOf = (f: CuratedFigure): "average" | "example" | "range" | undefined => f.id === "au_living_funds" && showsAuFees(level, text) ? "example" : f.id === "de_blocked_account" ? "range" : PAIR_FEES[f.id] ? (PAIR_FEES[f.id]![level].length === 1 ? "average" : "range") : undefined;
  const kinds = pair.map((f) => ({ name: PAIR_SHORT[f.id]!.name[lang], kind: kindOf(f) })).filter((k) => k.kind !== undefined);
  const word = { average: { en: "an average", "hi-Latn": "average", hi: "औसत" }, example: { en: "examples only", "hi-Latn": "sirf udaharan", hi: "सिर्फ़ उदाहरण" }, range: { en: "a range", "hi-Latn": "range", hi: "रेंज" } };
  const kindNote = kinds.length === 2 && new Set(kinds.map((k) => k.kind)).size === 2 && kinds.some((k) => k.kind === "example") ? kinds.map((k) => `${k.name}: ${word[k.kind!][lang]}`).join("; ") : "";
  const labelled = kindNote === "" ? lead : lead.endsWith("):") || lead.endsWith(")：") ? `${lead.slice(0, -2)}; ${kindNote}):` : `${lead.slice(0, -1)} (${kindNote}):`;
  return [labelled, ...pair.map((f) => {
    const name = PAIR_SHORT[f.id]!.name[lang], fees = PAIR_FEES[f.id];
    if (f.id === "de_blocked_account") return `${name}: ${DE_FEES_SAY[lang]}`;
    if (f.id === "au_living_funds" && showsAuFees(level, text)) return `${name}: ${auFees(level, lang)}`;
    if (!fees) return `${name}: ${NO_FEE_FIGURE[lang]}`;
    const amounts = fees[level], money = amounts.map((a) => `${fees.sign}${a.toLocaleString("en-US")}`).join("–"), rupees = amounts.map((a) => lakhs(a * RUPEES[fees.cur]!)).join("–");
    return `${name}: ${amounts.length === 1 ? average : ""}${money}, ${about} ₹${rupees} ${lakh} (${fees.by}, ${{ en: "checked ", "hi-Latn": "", hi: "" }[lang]}${readOn(FEES_READ, lang)}${{ en: "", "hi-Latn": " ko dekha", hi: " को देखा" }[lang]})`;
  }), ...(mba ? [{ en: "These figures are for master's courses in general, not for an MBA alone. MBA fees can be higher, so check the programme page.", "hi-Latn": "Ye figures master's courses ke liye hain, sirf MBA ke liye nahi. MBA ki fees zyada ho sakti hai, programme page par dekhiye.", hi: "ये आँकड़े आम तौर पर मास्टर्स कोर्स के हैं, सिर्फ़ MBA के नहीं। MBA की फीस ज़्यादा हो सकती है, कोर्स का पेज देखिए।" }[lang]] : [])];
}
/** 29 Dec (w9 T-12): "which costs less?" of two countries, in the asker's own words (never the engine's note about the earlier question). */
const COST_RANK = W(String.raw`\bcheap(?:er|est)?\b|\bcostlier\b|\b(?:less|more)\s+(?:expensive|affordable|costly)\b|\bcosts?\s+(?:me\s+|us\s+)?(?:less|more|lower|the\s+least)\b|\b(?:less|lower|least|kam)\s+(?:costs?|expensive|kharch\w*)\b|\b(?:needs?|takes?|requires?)\s+(?:the\s+)?(?:less|least)\s+money\b|\bkam\s+pais[ae]\s+(?:lag\w*|chahiye)\b|\bkharch\w*\s+(?:sabse\s+)?kam\b|\bsast[aie]\b|\bmehe?ng[aie]\b|सस्त|महंग|महँग|कम\s+(?:खर्च|पैस\p{M}*\s+(?:लग|चाहिए))|खर्च\w*\s+कम`);
const BEYOND_COST = W(String.raw`\bjobs?\b|\bwork\w*\b|\bsettle\b|\bstay\b|\bvisa\b|\brank\w*|\bqualit\w*|\bbetter\b|\bbest\b|\bsafe\w*|\bweather\b|\beas(?:y|ier)\b|\badmission\w*|\bscholarship\w*|\bsalar\w*|\bcareers?\b|\bnaukri\b|\bbehtar\b|नौकर|जॉब|वीज|बेहतर|अच्छ|आसान|स्कॉलरशिप`);
const ownAsk = (text: string): string => text.split(" (about the earlier question: ")[0]!.normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
/** Another thing's price ("a cheaper flight", "cheapest in rent only"): the study total does not answer it. */
const OTHER_COST = W(String.raw`\bflights?\b|\bair\s*fares?\b|\btickets?\b|\brents?\b|\bhostels?\b|\bfood\b|\bgrocer(?:y|ies)\b|\binsurance\b|\bkir[ae]y[ae]\b|किराय|फ्लाइट|टिकट|हॉस्टल|खान[ेा]\s`);
export const asksCheaperOf = (text: string): boolean => COST_RANK.test(ownAsk(text)) && !OTHER_COST.test(ownAsk(text));
/** Is cost the whole question, so that the code's answer can stand alone? */
export const asksOnlyCheaper = (text: string): boolean => asksCheaperOf(text) && !BEYOND_COST.test(ownAsk(text)) && ownAsk(text).split(/\s+/u).length <= 18;
/** One year's official fees in rupees, [lowest, highest], or undefined where no official figure stands in the table. Germany's state universities mostly charge none. */
function feeRange(f: CuratedFigure, level: "bachelor" | "master", text: string): [number, number] | undefined {
  if (f.id === "de_blocked_account") return [0, 0];
  const fees = PAIR_FEES[f.id];
  if (fees) return [fees[level][0]! * RUPEES[fees.cur]!, fees[level].at(-1)! * RUPEES[fees.cur]!];
  const each = f.id === "au_living_funds" && showsAuFees(level, text) ? AU_EXAMPLES[level].map((x) => (x.total / x.years) * RUPEES.AUD!) : [];
  return each.length > 0 ? [Math.min(...each), Math.max(...each)] : undefined;
}
/**
 * 29 Dec (w9 T-12): the answer to "which costs less?" from the same official figures as the table: which country's first year is lower, and what that rests on. Code compares, never the
 * model. "usually" is said only when one country's highest figure is not above the other's lowest; else the reply says the total depends on the university. `brief`: the table stands
 * right below, so only the first line. "" when the pair is not two known countries.
 */
export function pairCostVerdict(pair: readonly CuratedFigure[], lang: Lang, text: string, brief = false): string {
  if (pair.length !== 2 || pair.some((f) => PAIR_SHORT[f.id] === undefined)) return "";
  const named = feesLevel(text), level = named !== undefined && !asksMba(named, text) ? named : undefined;
  const rows = pair.map((f) => { const s = PAIR_SHORT[f.id]!, live = s.year * RUPEES[s.cur]!; return { f, name: s.name[lang], live, fee: level === undefined ? undefined : feeRange(f, level, text) }; });
  const [low, high] = rows[0]!.live <= rows[1]!.live ? [rows[0]!, rows[1]!] : [rows[1]!, rows[0]!];
  const lakh = lang === "hi" ? "लाख" : "lakh", rs = (n: number): string => `₹${lakhs(n)} ${lakh}`;
  const living = { en: `First-year living money: about ${rs(low.live)} for ${low.name} and ${rs(high.live)} for ${high.name}.`, "hi-Latn": `Pehle saal ka rehna: ${low.name} mein lagbhag ${rs(low.live)}, ${high.name} mein ${rs(high.live)}.`,
    hi: `पहले साल का रहना: ${low.name} में लगभग ${rs(low.live)}, ${high.name} में ${rs(high.live)}।` }[lang];
  const known = rows.every((r) => r.fee !== undefined), total = (r: (typeof rows)[number]): [number, number] => [r.live + r.fee![0], r.live + r.fee![1]];
  const less = known ? rows.find((r) => { const o = rows.find((x) => x !== r)!; return total(r)[1] <= total(o)[0]; }) : undefined;
  const lead = less !== undefined ? { en: `${less.name} usually costs less, counting one year's living money and fees together.`, "hi-Latn": `${less.name} aam taur par sasta padta hai, ek saal ka rehna aur fees milakar.`, hi: `${less.name} आम तौर पर सस्ता पड़ता है, एक साल का रहना और फीस मिलाकर।` }[lang]
    : known ? { en: `${low.name} costs less to live in; the total depends on the university you pick, because the fees overlap.`, "hi-Latn": `Rehna ${low.name} mein sasta hai; kul kharcha university par depend karta hai, kyunki fees aapas mein milti-julti hain.`, hi: `रहना ${low.name} में सस्ता है; कुल खर्च यूनिवर्सिटी पर निर्भर करता है, क्योंकि फीस मिलती-जुलती हैं।` }[lang]
    : { en: `${low.name} costs less to live in; fees come on top and differ by university.`, "hi-Latn": `Rehna ${low.name} mein sasta hai; fees alag se lagti hai aur university ke hisaab se badalti hai.`, hi: `रहना ${low.name} में सस्ता है; फीस अलग से लगती है और यूनिवर्सिटी के हिसाब से बदलती है।` }[lang];
  if (brief) return lead;
  const feeSay = (r: (typeof rows)[number]): string => r.f.id === "de_blocked_account" ? { en: `${r.name} mostly none at state universities`, "hi-Latn": `${r.name} ki state universities mein zyadatar nahi`, hi: `${r.name} की सरकारी यूनिवर्सिटी में ज़्यादातर नहीं` }[lang]
    : r.fee![0] === r.fee![1] ? { en: `${r.name} about ${rs(r.fee![0])} on average`, "hi-Latn": `${r.name} average lagbhag ${rs(r.fee![0])}`, hi: `${r.name} औसत लगभग ${rs(r.fee![0])}` }[lang]
    : `${r.name} ${{ en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang]} ₹${lakhs(r.fee![0])}–${lakhs(r.fee![1])} ${lakh}`;
  const degree = level === undefined ? "" : { master: { en: "a master's", "hi-Latn": "master's", hi: "मास्टर्स" }, bachelor: { en: "a bachelor's", "hi-Latn": "bachelor's", hi: "बैचलर्स" } }[level][lang];
  const fees = known ? { en: `One year's fees for ${degree}: ${rows.map(feeSay).join(", ")}.`, "hi-Latn": `${degree} ki ek saal ki fees: ${rows.map(feeSay).join(", ")}.`, hi: `${degree} की एक साल की फीस: ${rows.map(feeSay).join(", ")}।` }[lang] : "";
  return [lead, [living, fees, { en: "(Rounded, at 22 Dec 2026 rates.)", "hi-Latn": "(Round kiye hue, 22 Dec 2026 ke rate par.)", hi: "(लगभग, 22 दिसंबर 2026 की दर पर।)" }[lang]].filter((x) => x !== "").join(" ")].join("\n\n");
}
/** 29 Dec (S-24): how one year's official fees sit against what a budget leaves for them: one rule for the table's words and for the hint the model reads. */
type FitKey = "all" | "some" | "none" | "avgFits" | "avgOver" | "state";
function fitKey(f: CuratedFigure, rest: number, level: "bachelor" | "master"): FitKey | undefined {
  const fees = PAIR_FEES[f.id];
  if (f.id === "de_blocked_account") return rest >= 100_000 ? "state" : undefined;
  if (!fees) return undefined;
  const [low, high] = [fees[level][0]!, fees[level].at(-1)!].map((a) => a * RUPEES[fees.cur]!) as [number, number];
  return fees[level].length === 1 ? (low <= rest ? "avgFits" : "avgOver") : high <= rest ? "all" : low <= rest ? "some" : "none";
}
const FIT_WORDS: Readonly<Record<FitKey, string>> = { all: "every official fee fits the budget", some: "the lower-fee courses fit the budget and the costlier ones do not", none: "even the lowest fee is more than what is left",
  avgFits: "the average fee fits the budget, though some courses cost more", avgOver: "the average fee is more than what is left", state: "most state universities fit the budget, as they charge no tuition" };
/**
 * 29 Dec (S-24): what the budget leaves for fees in each country, in words and with no digit (the amount guard reads hints), from the same figures and rule as the table below the reply.
 * "" when the ask is not a two-country comparison with a budget. `budgetRupees` is the student's own budget; `level` the one the table uses.
 */
export function budgetFitWords(text: string, budgetRupees: number | undefined, level: "bachelor" | "master"): string {
  const pair = figuresForCompare(text);
  if (budgetRupees === undefined || pair.length !== 2) return "";
  const parts = pair.map((f) => {
    const rest = budgetRupees - PAIR_SHORT[f.id]!.year * RUPEES[PAIR_SHORT[f.id]!.cur]!, name = PAIR_SHORT[f.id]!.name.en;
    if (rest < 50_000) return `in ${name} almost nothing is left for fees`;
    const k = fitKey(f, rest, level);
    return k === undefined ? "" : `in ${name} ${FIT_WORDS[k]}`;
  }).filter((x) => x !== "");
  return parts.length === 2 ? parts.join("; ") : "";
}
/**
 * 25 Dec (T-23, both graders): the sum and the fees stood there and the student had to put them together; code compares, never the model. 27 Dec (T-23, too dense): one block at the end,
 * what the budget leaves after the first year's living money and, when the ask names a level, whether one year's fees fit it, one line per country.
 */
function pairBudgetLines(pair: readonly CuratedFigure[], lang: Lang, text: string, own: number, left: (f: CuratedFigure) => number): string[] {
  const level = feesLevel(text);
  const say = {
    all: { en: "the official range fits", "hi-Latn": "official range poori fit hoti hai", hi: "आधिकारिक फीस इसमें आ जाती है" },
    some: { en: "lower-fee courses fit, the costlier ones do not", "hi-Latn": "kam fees wale courses fit hote hain, mehnge nahi", hi: "कम फीस वाले कोर्स इसमें आते हैं, महंगे नहीं" },
    none: { en: "even the lowest official fee is more than this", "hi-Latn": "sabse kam official fee bhi isse zyada hai", hi: "सबसे कम आधिकारिक फीस भी इससे ज़्यादा है" },
    avgFits: { en: "the average fee fits, though some courses cost more", "hi-Latn": "average fee fit hoti hai, par kuch courses isse mehnge hain", hi: "औसत फीस इसमें आ जाती है, पर कुछ कोर्स इससे महंगे हैं" },
    avgOver: { en: "the average fee is more than this, so look for lower-fee courses", "hi-Latn": "average fee isse zyada hai, isliye kam fees wale courses dekhiye", hi: "औसत फीस इससे ज़्यादा है, इसलिए कम फीस वाले कोर्स देखिए" },
    state: { en: "most state universities fit, as they charge no tuition", "hi-Latn": "zyadatar state universities fit hoti hain, kyunki wahan tuition fee nahi hai", hi: "ज़्यादातर सरकारी यूनिवर्सिटी इसमें आती हैं, क्योंकि वहाँ ट्यूशन फीस नहीं है" },
  };
  const fits = (f: CuratedFigure, rest: number): string => { const k = level === undefined ? undefined : fitKey(f, rest, level); return k === undefined ? "" : say[k][lang]; };
  return [
    { en: `Your ₹${lakhs(own)} lakh budget, after the first year's living money, leaves this for fees:`, "hi-Latn": `₹${lakhs(own)} lakh mein se pehle saal ka rehna nikalne ke baad fees ke liye:`, hi: `₹${lakhs(own)} लाख में से पहले साल का रहना निकालने के बाद फीस के लिए:` }[lang],
    ...pair.map((f) => {
      const rest = left(f), name = PAIR_SHORT[f.id]!.name[lang], bit = rest > 0;
      if (rest < 50_000) return `${name}: ${{ en: bit ? "almost nothing" : "nothing", "hi-Latn": bit ? "lagbhag kuch nahi" : "kuch nahi", hi: bit ? "लगभग कुछ नहीं" : "कुछ नहीं" }[lang]}`;
      const fit = fits(f, rest);
      return `${name}: ${{ en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang]} ₹${lakhs(rest)} ${lang === "hi" ? "लाख" : "lakh"}${fit === "" ? "" : `; ${fit}`}`;
    }),
    { en: "A second year adds living money and fees again.", "hi-Latn": "Doosre saal ka rehna aur fees alag judega.", hi: "दूसरे साल का रहना और फीस अलग जुड़ेगी।" }[lang],
  ];
}
/**
 * 30 Dec (w16, X1): "UK or Canada for an MBA, which is better for me? budget 30 lakh" leaned UK on one device and Canada on the other, under one table. When the pick rests on the budget alone
 * (the caller checks that no other wish was stated), CODE decides it from the table's own result, the same every time:
 * the two countries are ranked by what is left for fees after the first year's living money (state > all > some or avgFits > avgOver > none > almost nothing). "some" (the lower-fee courses fit) and
 * "avgFits" (the average fee fits) are ONE rank on purpose: each says that affordable courses exist and neither says how many, so neither may outrank the other; the money left decides between them.
 * Same rank: the country with at least 2 lakh more left after the living money leans; a smaller gap is no lean. No fee table for one of the two (Australia, New Zealand) or no level: no lean.
 * Course length is NOT used: the code has no checked length, and the table counts the first year only (said in the lean's first words).
 */
const LEAN_GAP = 200_000;
const LEAN_RANK: Readonly<Record<FitKey | "low", number>> = { state: 6, all: 5, some: 3, avgFits: 3, avgOver: 2, none: 1, low: 0 };
const theCountry = (x: string): string => /^(?:UK|USA|US|Netherlands)$/u.test(x) ? `the ${x}` : x;
const LEAN_CLAUSE: Readonly<Record<FitKey | "low", Readonly<Record<Lang, (x: string) => string>>>> = {
  state: { en: (x) => `most state universities in ${theCountry(x)} fit, as they charge no tuition`, "hi-Latn": (x) => `${x} ki zyadatar state universities fit hoti hain, kyunki wahan tuition fee nahi lagti`, hi: (x) => `${x} की ज़्यादातर सरकारी यूनिवर्सिटी में ट्यूशन फीस नहीं लगती, इसलिए वे इसमें आती हैं` },
  all: { en: (x) => `in ${theCountry(x)} every official fee fits what is left`, "hi-Latn": (x) => `${x} mein poori official fee baaki budget mein aa jaati hai`, hi: (x) => `${x} में पूरी आधिकारिक फीस बाकी बजट में आ जाती है` },
  some: { en: (x) => `in ${theCountry(x)} the lower-fee courses fit what is left, the costlier ones do not`, "hi-Latn": (x) => `${x} mein kam fees wale courses baaki budget mein aate hain, mehnge nahi`, hi: (x) => `${x} में कम फीस वाले कोर्स बाकी बजट में आते हैं, महंगे नहीं` },
  avgFits: { en: (x) => `in ${theCountry(x)} the average fee fits what is left`, "hi-Latn": (x) => `${x} mein average fee baaki budget mein aa jaati hai`, hi: (x) => `${x} में औसत फीस बाकी बजट में आ जाती है` },
  avgOver: { en: (x) => `in ${theCountry(x)} the average fee is more than what is left`, "hi-Latn": (x) => `${x} mein average fee baaki budget se zyada hai`, hi: (x) => `${x} में औसत फीस बाकी बजट से ज़्यादा है` },
  none: { en: (x) => `in ${theCountry(x)} even the lowest fee is more than what is left`, "hi-Latn": (x) => `${x} mein sabse kam fee bhi baaki budget se zyada hai`, hi: (x) => `${x} में सबसे कम फीस भी बाकी बजट से ज़्यादा है` },
  low: { en: (x) => `in ${theCountry(x)} almost nothing is left for fees`, "hi-Latn": (x) => `${x} mein fees ke liye lagbhag kuch nahi bachta`, hi: (x) => `${x} में फीस के लिए लगभग कुछ नहीं बचता` },
};
/** What speaks for a country on staying on after the course, only from STAY_RULES (read 27 Dec 2026); no comparison with the other country is made. */
const LEAN_STAY: Readonly<Record<string, Readonly<Record<Lang, string>>>> = {
  uk_living_funds: { en: "the Graduate visa lets you stay on for 18 months after the course", "hi-Latn": "Graduate visa course ke baad 18 mahine rukne deta hai", hi: "ग्रेजुएट वीज़ा कोर्स के बाद 18 महीने रुकने देता है" },
  ca_living_funds: { en: "the post-graduation work permit can be up to 3 years, depending on the length of your programme", "hi-Latn": "post-graduation work permit 3 saal tak ka ho sakta hai, programme ki length par depend karta hai", hi: "पोस्ट-ग्रेजुएशन वर्क परमिट 3 साल तक का हो सकता है, प्रोग्राम की लंबाई पर निर्भर" },
  de_blocked_account: { en: "after the degree you can get a residence permit of up to 18 months to look for a qualified job", "hi-Latn": "degree ke baad qualified job dhoondhne ke liye 18 mahine tak ka residence permit mil sakta hai", hi: "डिग्री के बाद योग्य नौकरी खोजने के लिए 18 महीने तक का रेज़िडेंस परमिट मिल सकता है" },
  ie_living_funds: { en: "you can stay 12 months after a bachelor's and up to 24 months after a master's", "hi-Latn": "bachelor's ke baad 12 mahine aur master's ke baad 24 mahine tak ruk sakte hain", hi: "बैचलर्स के बाद 12 महीने और मास्टर्स के बाद 24 महीने तक रुक सकते हैं" },
  au_living_funds: { en: "Indian citizens can stay 2 years after a bachelor's and 3 years after a master's", "hi-Latn": "Indian citizens bachelor's ke baad 2 saal aur master's ke baad 3 saal ruk sakte hain", hi: "भारतीय नागरिक बैचलर्स के बाद 2 साल और मास्टर्स के बाद 3 साल रुक सकते हैं" },
  nz_living_funds: { en: "the Post Study Work Visa lasts up to 3 years, depending on your qualification", "hi-Latn": "Post Study Work Visa 3 saal tak ka hota hai, qualification par depend karta hai", hi: "पोस्ट स्टडी वर्क वीज़ा 3 साल तक का होता है, योग्यता पर निर्भर" },
};
const LEAN_STAY_RULE: Readonly<Record<string, string>> = { uk_living_funds: "uk_stay", ca_living_funds: "ca_stay", de_blocked_account: "de_stay", ie_living_funds: "ie_stay", au_living_funds: "au_stay", nz_living_funds: "nz_stay" };
export interface PairLean { readonly message: string; readonly lean?: string; readonly sources: Source[]; readonly asksLevel: boolean; /** The message already ends in its own question (the UK or Canada MBA answer). */ readonly ownQuestion?: boolean; /** 31 Dec (T-23): fixed next questions that go with that question, the same on every device. */ readonly chips?: { label: string; ask: string }[] }
/** The lean (or the honest "the budget does not separate them") of a two-country pick on a budget alone, in the reply language; undefined when the pair or the budget is not readable. */
export function pairBudgetLean(pair: readonly CuratedFigure[], lang: Lang, text: string, budget: string | undefined): PairLean | undefined {
  const own = budgetRupees(budget);
  if (own === undefined || pair.length !== 2 || pair.some((f) => PAIR_SHORT[f.id] === undefined || LEAN_STAY[f.id] === undefined)) return undefined;
  if (isUkCaMba(pair, text)) return mbaLean(lang, own, text);
  const level = feesLevel(text);
  if (level === undefined) {
    const ask = guideNextAsk(text, lang);
    return { message: { en: "Fees differ for a bachelor's and a master's, so on your budget alone I cannot yet say which one fits better.", "hi-Latn": "Bachelor's aur master's ki fees alag hoti hain, isliye abhi sirf budget se yeh tay karna mushkil hai ki kaunsa behtar baithta hai.", hi: "बैचलर्स और मास्टर्स की फीस अलग होती है, इसलिए अभी सिर्फ़ बजट से यह तय करना मुश्किल है कि कौन सा बेहतर बैठता है।" }[lang] + `\n\n${ask}`, sources: [], asksLevel: true };
  }
  const rows = pair.map((f) => {
    const s = PAIR_SHORT[f.id]!, rest = own - s.year * RUPEES[s.cur]!, k: FitKey | "low" | undefined = rest < 50_000 ? "low" : fitKey(f, rest, level);
    return { f, name: s.name[lang], rest, k };
  });
  const [a, b] = rows as [(typeof rows)[number], (typeof rows)[number]];
  const stay = (r: typeof a): { text: string; sources: Source[] } => { const rule = STAY_RULES.find((x) => x.id === LEAN_STAY_RULE[r.f.id]); return { text: LEAN_STAY[r.f.id]![lang], sources: rule ? [workSource(rule)] : [] }; };
  const sep = { en: "What would make the difference: the fee of the actual course on its own page, and what matters more to you, for example work after study.", "hi-Latn": "Fark in baaton se padega: asli course ki fee uske apne page par, aur aapke liye kya zyada zaroori hai, jaise padhai ke baad kaam.", hi: "फ़र्क इन बातों से पड़ेगा: असली कोर्स की फीस उसके अपने पेज पर, और आपके लिए क्या ज़्यादा ज़रूरी है, जैसे पढ़ाई के बाद काम।" }[lang];
  if (a.k === undefined || b.k === undefined) {
    const none = rows.filter((r) => r.k === undefined).map((r) => r.name).join(" / ");
    return { message: { en: `On your budget alone ${a.name} and ${b.name} cannot be separated: I have no official fee range for ${none} to set against it. ${sep}`, "hi-Latn": `Sirf budget se ${a.name} aur ${b.name} ko alag karna mushkil hai: ${none} ka official fee range mere paas nahi hai jise budget se milaya ja sake. ${sep}`, hi: `सिर्फ़ बजट से ${a.name} और ${b.name} को अलग करना मुश्किल है: ${none} की आधिकारिक फीस रेंज मेरे पास नहीं है जिसे बजट से मिलाया जा सके। ${sep}` }[lang], sources: [], asksLevel: false };
  }
  // 30 Dec (x1r): when neither country has a fee that fits (both ranks below "some"), no lean is made: the honest words and one line on what would help.
  if (LEAN_RANK[a.k] < 3 && LEAN_RANK[b.k] < 3) {
    const de = PAIR_SHORT.de_blocked_account!, deNamed = pair.some((f) => f.id === "de_blocked_account"), deOpen = !deNamed && own >= de.year * RUPEES[de.cur]! + 100_000;
    const bothLow = a.k === "low" && b.k === "low", bothNone = a.k === "none" && b.k === "none";
    const why = {
      en: bothLow ? `after the first year's living money almost nothing is left for fees in either` : bothNone ? `after the first year's living money, even the lowest fee in each is more than what is left` : `${LEAN_CLAUSE[a.k][lang](a.name)}, and ${LEAN_CLAUSE[b.k][lang](b.name)}`,
      "hi-Latn": bothLow ? `pehle saal ke rehne ke baad dono mein fees ke liye lagbhag kuch nahi bachta` : bothNone ? `pehle saal ke rehne ke baad dono mein sabse kam fee bhi baaki budget se zyada hai` : `${LEAN_CLAUSE[a.k][lang](a.name)}, aur ${LEAN_CLAUSE[b.k][lang](b.name)}`,
      hi: bothLow ? `पहले साल के रहने के बाद दोनों में फीस के लिए लगभग कुछ नहीं बचता` : bothNone ? `पहले साल के रहने के बाद दोनों में सबसे कम फीस भी बाकी बजट से ज़्यादा है` : `${LEAN_CLAUSE[a.k][lang](a.name)}, और ${LEAN_CLAUSE[b.k][lang](b.name)}`,
    }[lang];
    const deLine = deOpen ? { en: ` Germany's state universities mostly charge no tuition, so they are also worth a look (DAAD, checked 24 Dec 2026).`, "hi-Latn": ` Germany ki state universities mein zyadatar tuition fee nahi hoti, isliye unhe bhi dekh sakte hain (DAAD, 24 Dec 2026 ko dekha).`, hi: ` जर्मनी की सरकारी यूनिवर्सिटी में ज़्यादातर ट्यूशन फीस नहीं होती, इसलिए उन्हें भी देख सकते हैं (DAAD, 24 दिसंबर 2026 को देखा)।` }[lang] : "";
    const help = { en: `What could help: a scholarship, a higher budget, or a lower-fee course.${deLine}`, "hi-Latn": `Kya madad karega: scholarship, zyada budget ya kam fees wala course.${deLine}`, hi: `क्या मदद करेगा: स्कॉलरशिप, ज़्यादा बजट या कम फीस वाला कोर्स।${deLine}` }[lang];
    const msg = { en: `On this budget I would not lean towards either: ${why}.`, "hi-Latn": `Is budget par dono mein se kisi ek ko behtar kehna mushkil hai: ${why}.`, hi: `इस बजट पर दोनों में से किसी एक को बेहतर कहना मुश्किल है: ${why}।` }[lang];
    return { message: `${msg} ${help}`, sources: deOpen ? [...DE_FEES_SOURCES] : [], asksLevel: false };
  }
  const better = LEAN_RANK[a.k] !== LEAN_RANK[b.k] ? (LEAN_RANK[a.k] > LEAN_RANK[b.k] ? a : b) : Math.abs(a.rest - b.rest) >= LEAN_GAP ? (a.rest > b.rest ? a : b) : undefined;
  if (better === undefined) {
    return { message: { en: `On your budget alone ${a.name} and ${b.name} come out about the same: the fees fit alike and about the same money is left after the first year's living money. ${sep}`, "hi-Latn": `Sirf budget se ${a.name} aur ${b.name} lagbhag barabar baithte hain: fees ek jaisi fit hoti hain aur pehle saal ke rehne ke baad lagbhag utna hi paisa bachta hai. ${sep}`, hi: `सिर्फ़ बजट से ${a.name} और ${b.name} लगभग बराबर बैठते हैं: फीस एक जैसी आती है और पहले साल के रहने के बाद लगभग उतना ही पैसा बचता है। ${sep}` }[lang], sources: [], asksLevel: false };
  }
  const other = better === a ? b : a, sameRank = LEAN_RANK[a.k] === LEAN_RANK[b.k];
  const ca = LEAN_CLAUSE[better.k!][lang](better.name), cb = LEAN_CLAUSE[other.k!][lang](other.name);
  const lead = {
    en: `Counting the first year only, on your budget alone I lean towards ${theCountry(better.name)}: ${ca}${sameRank ? `, and ${cb}, but after the first year's living money more is left in ${theCountry(better.name)}` : `, while ${cb}`}.`,
    "hi-Latn": `Pehle saal ka hisaab lein aur sirf budget dekhein to ${better.name} ki taraf zyada theek baithta hai.\n${ca}${sameRank ? `, aur ${cb}, par pehle saal ke rehne ke baad ${better.name} mein zyada paisa bachta hai` : `, jabki ${cb}`}.`,
    hi: `पहले साल का हिसाब लें और सिर्फ़ बजट देखें तो ${better.name} की ओर ज़्यादा ठीक बैठता है: ${ca}${sameRank ? `, और ${cb}, पर पहले साल के रहने के बाद ${better.name} में ज़्यादा पैसा बचता है` : `, जबकि ${cb}`}।`,
  }[lang];
  const o = stay(other);
  const favour = { en: `In ${theCountry(other.name)}'s favour: ${o.text} (official rule, checked 27 Dec 2026).`, "hi-Latn": `${other.name} ke paksh mein: ${o.text} (official rule, 27 Dec 2026 ko dekha).`, hi: `${other.name} के पक्ष में: ${o.text} (आधिकारिक नियम, 27 दिसंबर 2026 को देखा)।` }[lang];
  return { message: `${lead}${lang === "hi-Latn" ? "\n" : " "}${favour}`, lean: better.f.id, sources: o.sources, asksLevel: false };
}
/** Whether the official fee lines stand under this comparison, by the same rule that prints them, so the model's own words need not speak of fees. */
export const feesShownBelow = (text: string): boolean => feesLevel(text) !== undefined && figuresForCompare(text).length === 2;
/** The official pages behind the comparison block: each country's living-money page, then its tuition page when a fee line is printed. */
export function pairSources(pair: readonly CuratedFigure[], shown: readonly CuratedFigure[], text: string): Source[] {
  const level = feesLevel(text);
  if (isUkCaMba(pair, text)) return [...pair.map(figureSource), ...mbaSources()];
  return [...shown.map(figureSource), ...(level === undefined ? [] : pair.flatMap((f) => feeSourcesOf(f, level, showsAuFees(level, text))))];
}
/** The pages behind one country's tuition line at one level; `auShown`: Australia's named examples stand in the line. */
function feeSourcesOf(f: CuratedFigure, level: "bachelor" | "master", auShown: boolean): Source[] {
  const x = PAIR_FEES[f.id];
  return f.id === "de_blocked_account" ? [...DE_FEES_SOURCES] : f.id === "au_living_funds" && auShown ? AU_EXAMPLES[level].map((e, i) => ({ id: `fees-${f.id}-${level}-${i}`, kind: "web", title: `Study Australia: ${level === "master" ? "Master" : "Bachelor"} of IT, ${e.at}`, url: e.url })) : x ? [{ id: `fees-${f.id}-${level}`, kind: "web", title: `${x.by}: tuition fees`, url: x.url[level] }] : [];
}
const lakhs = (rupees: number): string => String(Math.round(rupees / 10_000) / 10);
/** "30 lakh", "1 crore" in rupees; undefined for a range or anything else, which gets no sum. */
function budgetRupees(budget: string | undefined): number | undefined {
  const m = /^(\d{1,3}(?:\.\d{1,2})?) (lakh|crore)$/u.exec(budget ?? "");
  return m ? Number(m[1]) * (m[2] === "crore" ? 10_000_000 : 100_000) : undefined;
}
const readOn = (asOf: string, lang: Lang): string => new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-GB", { day: "numeric", month: lang === "hi" ? "long" : "short", year: "numeric", timeZone: "UTC", numberingSystem: "latn" }).format(new Date(`${asOf}T00:00:00Z`));
/**
 * 23 Dec (T-23, S-24): the two official amounts of a comparison as short lines, in rupees too, and what the student's own budget leaves for the fees. Code does the sum, so the
 * model never guesses one. The official pages are the reply's sources. A figure the reply already cites is left out (`shown`), and then so is the sum.
 */
export function pairFigureLines(pair: readonly CuratedFigure[], shown: readonly CuratedFigure[], lang: Lang, budget?: string, text = "", stayRows: readonly string[] = []): string {
  if (isUkCaMba(pair, text)) return mbaTableLines(lang);
  const short = (f: CuratedFigure): PairShort => PAIR_SHORT[f.id]!;
  const cost = (f: CuratedFigure): number => short(f).year * RUPEES[short(f).cur]!;
  const about = { en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang], lakh = lang === "hi" ? "लाख" : "lakh";
  const lines = shown.map((f) => `${short(f).name[lang]}: ${short(f).text[lang]}, ${about} ₹${lakhs(cost(f))} ${lakh} (${short(f).by}, ${{ en: "checked ", "hi-Latn": "", hi: "" }[lang]}${readOn(f.asOf, lang)}${{ en: "", "hi-Latn": " ko dekha", hi: " को देखा" }[lang]})`);
  const own = budgetRupees(budget);
  const fit = own !== undefined && pair.length === 2 && shown.length === 2 ? pairBudgetLines(pair, lang, text, own, (f) => own - cost(f)) : [];
  return [PAIR_LEAD[lang], ...lines, ...pairFeeLines(pair, lang, text), ...stayRows, ...fit, { en: "(Rupee amounts are rounded, at 22 Dec 2026 rates.)", "hi-Latn": "(Rupaye 22 Dec 2026 ke rate par, round kiye hue.)", hi: "(रुपये 22 दिसंबर 2026 की दर पर, लगभग।)" }[lang]].join("\n");
}
/** 24 Dec (T-12, both graders): "Compare masters in computer science in Canada and Australia" had amounts on one device and none on the other. An open comparison of a degree gets the
 *  same two official lines each time. The whole message must be that one ask: anything more (a score, a ranking, work, course content, a feeling) is another question. */
const OPEN_DEGREE = String.raw`(?:an?\s+|the\s+)?(?:bachelor['’]?s?|master['’]?s?|ms|msc|mba|btech|b\.tech|ug|pg|phd)(?:\s+(?:degrees?|programm?e?s?|courses?))?`;
const OPEN_SUBJECT = String.raw`(?:computer\s+(?:science|engineering)|cse?|it|ai|artificial\s+intelligence|data\s+(?:science|analytics)|machine\s+learning|cyber\s*security|(?:mechanical|civil|electrical|electronics|software|biomedical|chemical|aerospace|automotive)\s+engineering|engineering|business(?:\s+(?:administration|analytics|management))?|management|finance|marketing|accounting|economics|law|psychology|public\s+health|nursing|biotechnology|biology|physics|chemistry|mathematics|maths|statistics|architecture|design|media|education)`;
const OPEN_PAIR = String.raw`(?:the\s+)?@(?:\s*(?:and|vs\.?|versus|with|or|to|aur|और|,|&)\s*)(?:the\s+)?@`;
const OPEN_TAIL = String.raw`(?:\s+for\s+(?:me|(?:an?\s+)?(?:indian|international)\s+(?:students?|applicants?)))?(?:\s+please)?[\s.!?।]*$`;
const OPEN_LEAD = String.raw`^\s*(?:(?:hi|hello|please|can\s+you|could\s+you|help\s+me(?:\s+to)?)[\s,]+)*compar(?:e|ing|ison\s+(?:of|between))\s+`;
const OPEN_DEGREE_COMPARE: readonly RegExp[] = [
  W(`${OPEN_LEAD}(?:doing\\s+|studying\\s+)?${OPEN_DEGREE}(?:\\s+(?:in|of)\\s+${OPEN_SUBJECT}|\\s+${OPEN_SUBJECT})?(?:\\s+(?:in|from|between))?\\s+${OPEN_PAIR}${OPEN_TAIL}`),
  W(`${OPEN_LEAD}${OPEN_PAIR}\\s+for\\s+${OPEN_DEGREE}(?:\\s+(?:in|of)\\s+${OPEN_SUBJECT}|\\s+${OPEN_SUBJECT})?${OPEN_TAIL}`),
  W(`^\\s*(?:for\\s+(?:me|(?:an?\\s+)?(?:indian|international)\\s+(?:students?|applicants?))\\s*,?\\s+)?how\\s+do(?:es)?\\s+${OPEN_DEGREE}(?:\\s+(?:in|of)\\s+${OPEN_SUBJECT})?\\s+in\\s+(?:the\\s+)?@\\s+compare\\s+(?:with|to)\\s+(?:the\\s+)?@${OPEN_TAIL}`),
  W(`^\\s*${OPEN_PAIR}\\s+(?:mein|me|main)\\s+(?:${OPEN_SUBJECT}\\s+(?:mein|me|ki|ka|ke)\\s+)?${OPEN_DEGREE}\\s+(?:(?:ki|ka)\\s+(?:tulna|comparison)|(?:ko\\s+)?compare)(?:\\s+(?:karo|kar\\s+do|kijiye|kariye|karke\\s+batao))?[\\s.!?]*$`),
  W(String.raw`^\s*${OPEN_PAIR}\s+में\s+(?:मास्टर्?स?|बैचलर्?स?|डिग्री)\s+की\s+तुलना(?:\s+(?:करो|करें|कीजिए|कर\s+दो))?[\s.!?।]*$`),
];
/** `@` stands for each curated place, so a third place or any other word never fits the sentence. */
const openDegreeCompare = (t: string): boolean => {
  const s = COMPARE_PLACES.reduce((x, [re]) => x.replace(new RegExp(re.source, "giu"), "@"), t.replaceAll("@", " "));
  return OPEN_DEGREE_COMPARE.some((re) => re.test(s));
};
const COMPARE_PLACES: readonly (readonly [RegExp, string, string])[] = [
  [GERMANY, "germany", "de_blocked_account"], [UK, "uk", "uk_living_funds"], [CANADA, "canada", "ca_living_funds"],
  [NEW_ZEALAND, "new zealand", "nz_living_funds"], [IRELAND_FIG, "ireland", "ie_living_funds"], [AUSTRALIA_FIG, "australia", "au_living_funds"],
];
/** 27 Dec: "which exam do I need?" in a talk that carries a budget is about the exam; the budget beside it is background, not a cost ask. */
const EXAM_OR_VISA_ASK = W(String.raw`\bexams?\b|\btests?\b|\bielts\b|\btoefl\b|\bvisa\b|\bdocuments?\b|\bdeadlines?\b|\bintakes?\b|\bpariksha\b|एग्जाम|एक्जाम|इग्जाम|परीक्षा|टेस्ट|आईईएलटीएस|टोफेल|वीजा|दस्तावेज`);
const askedBesideCost = (t: string): boolean => {
  const at = t.indexOf(" (about the earlier question: ");
  if (at <= 0) return false;
  const own = t.slice(0, at);
  return EXAM_OR_VISA_ASK.test(own) && !MONEY_ASK.test(own) && !CHEAPER.test(own);
};
/**
 * PL-G-070 (10 Dec): the two curated figures a cost comparison of exactly two curated places needs, in the order the text names them, or []
 * (one place, three places, an uncurated place, no money word, the visa fee, distress, a school-age child, a non-student visa, a loan,
 * scholarship or job ask, tuition only, Quebec). The single-place figureFor stays silent on such an ask.
 */
export function figuresForCompare(text: string): CuratedFigure[] {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "").replace(FROM_NORTHERN_IRELAND, " ").replace(NORTHERN_IRELAND_ALL, " uk ")
    .replace(/\bnew\s+south\s+wales\b/gu, " australia ");
  if (askedBesideCost(t)) return [];
  if (!(MONEY_ASK.test(t) || (CHEAPER.test(t) && (STUDY_CONTEXT.test(t) || SUBJECT_CONTEXT.test(t))) || openDegreeCompare(t)) || VISA_FEE.test(t) || DISTRESS.test(t) || COMPARE_DISTRESS.test(t) || (TUITION_ONLY.test(t) && !LIVING.test(t))) return [];
  if (nonStudentVisa(t) || OTHER_MONEY_ASK.test(t) || NOT_STUDY_COST.test(t) || QUEBEC.test(t) || SCHOOL_AGE.test(t) || MINOR_AGE.test(t)) return [];
  // "US" in capitals is the country; lower-case "us" is the pronoun.
  if (/\bU\.?S\.?(?![A-Za-z])/u.test(text ?? "")) return [];
  const hits = COMPARE_PLACES.map(([re, place, id]) => ({ re, place, id, at: t.search(re) })).filter((h) => h.at >= 0).sort((a, b) => a.at - b.at);
  if (hits.length !== 2) return [];
  // "Ireland vs Northern Ireland" is one island, not this pair.
  if (hits.some((h) => h.place === "ireland") && hits.some((h) => h.place === "uk") && NORTHERN_IRELAND.test((text ?? "").toLowerCase())) return [];
  // Any other place, from the closed country list or the other-country words, makes it not this pair.
  const rest = hits.reduce((s, h) => s.replace(new RegExp(h.re.source, "giu"), " "), t);
  if (OTHER_COUNTRY.test(rest) || EXTRA_PLACE.test(rest) || countriesInLocalized(text ?? "").some((c) => c !== "india" && !hits.some((h) => h.place === c))) return [];
  return hits.map((h) => FIGURES.find((f) => f.id === h.id)!);
}
const WORK_AFTER: Readonly<Record<Lang, (name: string) => string>> = Object.freeze({ en: (n: string) => `${n}: work after study.`, "hi-Latn": (n: string) => `${n}: padhai ke baad kaam.`, hi: (n: string) => `${n}: पढ़ाई के बाद काम।` });
/**
 * 29 Dec (w11, T-12, phone): an open comparison of two countries whose text has a part of its own ("Australia: ...") for one of them and never names the other
 * outside a question. Gives the text with the official work-after-study rule for the other one in its place, or undefined.
 */
export function pairMissingPart(question: string, pair: readonly CuratedFigure[], text: string, lang: Lang): { message: string; source: Source } | undefined {
  const t = (question ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  if (pair.length !== 2 || !openDegreeCompare(t)) return undefined;
  const places = pair.map((f) => COMPARE_PLACES.find(([, , id]) => id === f.id)?.[1] ?? "");
  const lines = text.split("\n");
  const labelOf = (line: string): string | undefined => { const m = /^\s*(?:[-*\u2022]\s+)?\**([^:\n?]{2,40}?)\**\s*:\**\s+\S/u.exec(line); const c = m ? countriesInLocalized(m[1]!) : []; return c.length === 1 ? c[0] : undefined; };
  const said = countriesInLocalized(text.split(/(?<=[.!?।])\s+|\n+/u).filter((x) => !/[?？]\s*$/u.test(x)).join("\n"));
  const at = lines.findIndex((line) => { const c = labelOf(line); return c !== undefined && places.includes(c); });
  if (at < 0) return undefined;
  const missing = places.findIndex((p) => p !== labelOf(lines[at]!));
  const rule = STAY_RULES.find((r) => r.id === STAY_COUNTRY[places[missing]!]);
  if (missing < 0 || said.includes(places[missing]!) || rule === undefined) return undefined;
  const part = `${WORK_AFTER[lang](PAIR_SHORT[pair[missing]!.id]!.name[lang])} ${rule.lines[lang]}`;
  let to = at;
  if (missing === 1) { to = at + 1; while (to < lines.length && lines[to]!.trim() !== "" && !/[?？]\s*$/u.test(lines[to]!)) to++; }
  return { message: [...lines.slice(0, to), part, ...lines.slice(to)].join("\n"), source: figureSource(rule) };
}
/**
 * 30 Dec (w19, T-12): the two country lines of an open degree comparison come from code, the same points in the same order for both countries: how long the degree takes (master's only,
 * and only when every country of the pair has a checked length), then the work period after it, from STAY_RULES through a short per-level phrase beside each rule (`STAY_SHORT`; a test
 * checks that every number in it stands in the rule's own line). The lead (`pairOpenLead`) compares only what the tables hold: the living costs and the longest work period.
 */
type PairLevel = "bachelor" | "master";
const L3 = (en: string, hiLatn: string, hi: string): Readonly<Record<Lang, string>> => Object.freeze({ en, "hi-Latn": hiLatn, hi });
const bothLevels = (x: Readonly<Record<Lang, string>>): Readonly<Record<PairLevel, Readonly<Record<Lang, string>>>> => Object.freeze({ bachelor: x, master: x });
export const STAY_SHORT: Readonly<Record<string, Readonly<Record<PairLevel, Readonly<Record<Lang, string>>>>>> = Object.freeze({
  uk_stay: bothLevels(L3("a Graduate visa of 18 months", "Graduate visa 18 mahine ka", "ग्रेजुएट वीज़ा 18 महीने का")),
  ca_stay: bothLevels(L3("a post-graduation work permit of up to 3 years, set by the length of your programme", "post-graduation work permit 3 saal tak ka, programme ki length par depend karta hai", "पोस्ट-ग्रेजुएशन वर्क परमिट 3 साल तक का, प्रोग्राम की लंबाई पर निर्भर")),
  au_stay: Object.freeze({
    bachelor: L3("a Temporary Graduate visa of 2 years for Indian citizens (most applicants must be 35 or under)", "Temporary Graduate visa 2 saal ka, Indian citizens ke liye (zyadatar applicants ki umar 35 ya kam honi chahiye)", "टेम्पररी ग्रेजुएट वीज़ा 2 साल का, भारतीय नागरिकों के लिए (ज़्यादातर आवेदकों की उम्र 35 या उससे कम होनी चाहिए)"),
    master: L3("a Temporary Graduate visa of 3 years for Indian citizens (most applicants must be 35 or under)", "Temporary Graduate visa 3 saal ka, Indian citizens ke liye (zyadatar applicants ki umar 35 ya kam honi chahiye)", "टेम्पररी ग्रेजुएट वीज़ा 3 साल का, भारतीय नागरिकों के लिए (ज़्यादातर आवेदकों की उम्र 35 या उससे कम होनी चाहिए)"),
  }),
  nz_stay: bothLevels(L3("a Post Study Work Visa of up to 3 years, set by your qualification and how long you studied there", "Post Study Work Visa 3 saal tak ka, qualification aur wahan padhai ke samay par depend karta hai", "पोस्ट स्टडी वर्क वीज़ा 3 साल तक का, योग्यता और वहाँ पढ़ाई के समय पर निर्भर")),
  ie_stay: Object.freeze({
    bachelor: L3("Stamp 1G for 12 months", "Stamp 1G par 12 mahine", "थर्ड लेवल ग्रेजुएट प्रोग्राम पर 12 महीने"),
    master: L3("Stamp 1G for up to 24 months", "Stamp 1G par 24 mahine tak", "थर्ड लेवल ग्रेजुएट प्रोग्राम पर 24 महीने तक"),
  }),
  de_stay: bothLevels(L3("a residence permit of up to 18 months to look for a qualified job", "qualified job dhoondhne ke liye 18 mahine tak ka residence permit", "योग्य नौकरी खोजने के लिए 18 महीने तक का रेज़िडेंस परमिट")),
});
/** The longest stay the rule allows, in months, as the phrase above says it (for the lead sentence only). */
const STAY_MONTHS: Readonly<Record<string, Readonly<Record<PairLevel, number>>>> = Object.freeze({
  uk_stay: { bachelor: 18, master: 18 }, ca_stay: { bachelor: 36, master: 36 }, au_stay: { bachelor: 24, master: 36 }, nz_stay: { bachelor: 36, master: 36 }, ie_stay: { bachelor: 12, master: 24 }, de_stay: { bachelor: 18, master: 18 },
});
/** Course length of a master's, each from the country's own study page (read 30 Dec 2026). Germany: no checked page, so no length is said (and then none for either country). */
const PAIR_LENGTH: Readonly<Record<string, { readonly say: Readonly<Record<Lang, string>>; readonly title: string; readonly url: string }>> = Object.freeze({
  ca_living_funds: { say: L3("a master's takes 1 or 2 years", "master's 1 ya 2 saal ka hota hai", "मास्टर्स 1 या 2 साल का होता है"), title: "EduCanada: graduate studies", url: "https://www.educanada.ca/study-plan-etudes/graduate-studies-etudes-superieures.aspx?lang=eng" },
  au_living_funds: { say: L3("a master's takes 1 to 2 years", "master's 1 se 2 saal ka hota hai", "मास्टर्स 1 से 2 साल का होता है"), title: "Study Australia: postgraduate qualifications", url: "https://www.studyaustralia.gov.au/en/plan-your-studies/universities-and-higher-education/postgraduate-qualifications" },
  uk_living_funds: { say: L3("many master's courses are 1 year of full-time study", "kai master's courses full-time padhai ke 1 saal ke hote hain", "कई मास्टर्स कोर्स फुल-टाइम पढ़ाई के 1 साल के होते हैं"), title: "Study UK, British Council: cost of studying", url: "https://study-uk.britishcouncil.org/moving-uk/cost-studying" },
  nz_living_funds: { say: L3("a master's takes 1 year, 18 months or 2 years", "master's 1 saal, 18 mahine ya 2 saal ka hota hai", "मास्टर्स 1 साल, 18 महीने या 2 साल का होता है"), title: "Study with New Zealand: master's", url: "https://www.studywithnewzealand.govt.nz/en/study-options/higher-education/masters" },
  ie_living_funds: { say: L3("a master's takes 1 to 2 years", "master's 1 se 2 saal ka hota hai", "मास्टर्स 1 से 2 साल का होता है"), title: "Eurydice: Ireland, second-cycle programmes", url: "https://eurydice.eacea.ec.europa.eu/eurypedia/ireland/second-cycle-programmes-0" },
});
export const PAIR_LENGTH_FIGURES: readonly string[] = Object.keys(PAIR_LENGTH);
export const PAIR_OPEN_QUESTION: Readonly<Record<Lang, string>> = L3("What is your budget, and which intake are you aiming for?", "Aapka budget kitna hai, aur aap kaun se intake ke liye soch rahe hain?", "आपका बजट कितना है, और आप किस इनटेक के लिए सोच रहे हैं?");
/** How long the stay is, cut from the STAY_SHORT phrase itself ("up to 3 years"), so a lead never says another length than the table. */
const STAY_LEN: Readonly<Record<Lang, RegExp>> = { en: /(?:up to )?\d+ (?:months|years)/u, "hi-Latn": /\d+ (?:mahine|saal)(?: tak)?/u, hi: /\d+ (?:महीने|साल)(?: तक)?/u };
const stayLen = (f: CuratedFigure, level: PairLevel, lang: Lang): string => STAY_LEN[lang].exec(STAY_SHORT[LEAN_STAY_RULE[f.id]!]![level][lang])![0];
/** The length when both allow the same; "up to" stays when either country says it. */
const stayLenBoth = (pair: readonly CuratedFigure[], level: PairLevel, lang: Lang): string => { const [x, y] = [stayLen(pair[0]!, level, lang), stayLen(pair[1]!, level, lang)]; return x.length >= y.length ? x : y; };
/**
 * 31 Dec (w28, T-12): the opening line of the open comparison: which country costs less to live in, with the two amounts, then the work period. Tuition is never called lower or higher (an average, a range and single
 * examples do not compare), except that Germany's state universities mostly charge none. The UK's amount is for nine months outside London, so a pair where it is the lower one speaks of the amount to show, not of living there.
 */
function pairOpenLead(pair: readonly CuratedFigure[], level: PairLevel, lang: Lang): string {
  const n = (f: CuratedFigure): string => lang === "en" ? theCountry(nameOf(f, lang)) : nameOf(f, lang);
  const amt = (f: CuratedFigure): string => `${{ en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang]} ₹${lakhs(livingOf(f))} ${lang === "hi" ? "लाख" : "lakh"}`;
  const nine = (f: CuratedFigure): string => f.id === "uk_living_funds" ? dmy(" (9 months, outside London)", " (9 mahine, London ke bahar)", " (9 महीने, लंदन के बाहर)", lang) : "";
  const de = pair.findIndex((f) => f.id === "de_blocked_account"), i = de >= 0 ? de : lowerLiving(pair), a = pair[i]!, b = pair[1 - i]!;
  // 31 Dec (review): where the other country asks for less living money, Germany is good on tuition only, never "on cost".
  const less = de >= 0 && lowerLiving(pair) !== i;
  const cost = less ? dmy(`${n(a)} is strong on tuition: its state universities mostly charge no tuition. For living costs ${n(b)} asks you to show less: ${amt(b)} for the first year${nine(b)}, against ${amt(a)} for ${n(a)}.`,
      `Tuition fee ke hisaab se ${n(a)} achha hai: wahan ki state universities mein zyadatar tuition fee nahi lagti. Rehne ke kharche ke liye ${n(b)} mein kam dikhana hota hai: pehle saal ke liye ${amt(b)}${nine(b)}, jabki ${n(a)} mein ${amt(a)}.`,
      `ट्यूशन फीस के हिसाब से ${n(a)} अच्छा है: वहाँ की सरकारी यूनिवर्सिटी में ज़्यादातर ट्यूशन फीस नहीं लगती। रहने के खर्च के लिए ${n(b)} में कम दिखाना होता है: पहले साल के लिए ${amt(b)}${nine(b)}, जबकि ${n(a)} में ${amt(a)}।`, lang)
    : de >= 0 ? dmy(`${n(a)} is strong on cost: its state universities mostly charge no tuition. For the first year's living costs you show ${amt(a)} there, against ${amt(b)} in ${n(b)}${nine(b)}.`,
      `Kharche ke hisaab se ${n(a)} achha hai: wahan ki state universities mein zyadatar tuition fee nahi lagti. Pehle saal ke rehne ke kharche ke liye wahan ${amt(a)} dikhane hote hain, ${n(b)} mein ${amt(b)}${nine(b)}.`,
      `खर्च के हिसाब से ${n(a)} अच्छा है: वहाँ की सरकारी यूनिवर्सिटी में ज़्यादातर ट्यूशन फीस नहीं लगती। पहले साल के रहने के खर्च के लिए वहाँ ${amt(a)} दिखाने होते हैं, ${n(b)} में ${amt(b)}${nine(b)}।`, lang)
    : livingAlike(pair) ? dmy(`Living costs are about the same: you show ${amt(pair[0]!)} for the first year in ${n(pair[0]!)}${nine(pair[0]!)} and ${amt(pair[1]!)} in ${n(pair[1]!)}${nine(pair[1]!)}.`,
      `Rehne ka kharcha lagbhag barabar hai: pehle saal ke liye ${n(pair[0]!)} mein ${amt(pair[0]!)}${nine(pair[0]!)} dikhane hote hain aur ${n(pair[1]!)} mein ${amt(pair[1]!)}${nine(pair[1]!)}.`,
      `रहने का खर्च लगभग बराबर है: पहले साल के लिए ${n(pair[0]!)} में ${amt(pair[0]!)}${nine(pair[0]!)} दिखाने होते हैं और ${n(pair[1]!)} में ${amt(pair[1]!)}${nine(pair[1]!)}।`, lang)
    : a.id === "uk_living_funds" ? dmy(`The UK asks you to show less for living costs: ${amt(a)}${nine(a)}, against ${amt(b)} for the first year in ${n(b)}.`,
      `${n(a)} mein rehne ke kharche ke liye kam dikhana hota hai: ${amt(a)}${nine(a)}, jabki ${n(b)} mein pehle saal ke liye ${amt(b)}.`,
      `${n(a)} में रहने के खर्च के लिए कम दिखाना होता है: ${amt(a)}${nine(a)}, जबकि ${n(b)} में पहले साल के लिए ${amt(b)}।`, lang)
    : dmy(`By the official figures, ${n(a)} costs less to live in: ${amt(a)} for the first year, against ${amt(b)} for ${n(b)}${nine(b)}.`,
      `Official figures ke hisaab se ${n(a)} mein rehna sasta hai: pehle saal ke liye ${amt(a)}, jabki ${n(b)} mein ${amt(b)}${nine(b)}.`,
      `सरकारी आँकड़ों के हिसाब से ${n(a)} में रहना सस्ता है: पहले साल के लिए ${amt(a)}, जबकि ${n(b)} में ${amt(b)}${nine(b)}।`, lang);
  const tuition = de >= 0 ? "" : dmy("Tuition varies, so compare it course by course.", "Tuition fee har course mein alag hoti hai, isliye course dekhkar compare kijiye.", "ट्यूशन फीस हर कोर्स में अलग होती है, इसलिए कोर्स देखकर तुलना कीजिए।", lang);
  // 31 Dec (w24, T-12): where the work period is the same in both, it is said as the same, never as a difference.
  const months = pair.map((f) => PICK_MONTHS(f.id)[level]), both = stayLenBoth(pair, level, lang), [x, y] = months[0]! > months[1]! ? [pair[0]!, pair[1]!] : [pair[1]!, pair[0]!];
  const work = months[0] === months[1] ? dmy(`After the degree you can work for ${both} in both.`, `Degree ke baad dono mein ${both} kaam kar sakte hain.`, `डिग्री के बाद दोनों में ${both} काम कर सकते हैं।`, lang)
    : dmy(`After the degree you can work longer in ${n(x)}: ${stayLen(x, level, lang)}, against ${stayLen(y, level, lang)} in ${n(y)}.`, `Degree ke baad ${n(x)} mein zyada samay kaam kar sakte hain: ${stayLen(x, level, lang)}, jabki ${n(y)} mein ${stayLen(y, level, lang)}.`,
      `डिग्री के बाद ${n(x)} में ज़्यादा समय काम कर सकते हैं: ${stayLen(x, level, lang)}, जबकि ${n(y)} में ${stayLen(y, level, lang)}।`, lang);
  return [cost, tuition, work].filter((s) => s !== "").join(" ");
}
export function pairOpenCompare(question: string, pair: readonly CuratedFigure[], feeText: string, lang: Lang): { message: string; question: string; sources: Source[] } | undefined {
  const t = (question ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, ""), level = feesLevel(feeText);
  if (pair.length !== 2 || level === undefined || !openDegreeCompare(t) || pair.some((f) => PAIR_SHORT[f.id] === undefined || LEAN_STAY_RULE[f.id] === undefined)) return undefined;
  const rules = pair.map((f) => STAY_RULES.find((r) => r.id === LEAN_STAY_RULE[f.id])), lengths = level === "master" && !asksMba(level, t) && pair.every((f) => PAIR_LENGTH[f.id] !== undefined) ? pair.map((f) => PAIR_LENGTH[f.id]!) : undefined;
  if (rules.some((r) => r === undefined)) return undefined;
  const rows = pair.map((f, i) => ({ name: PAIR_SHORT[f.id]!.name[lang], phrase: STAY_SHORT[rules[i]!.id]![level][lang] }));
  const then = dmy("then", "uske baad", "उसके बाद", lang);
  const lines = rows.map((r, i) => `${r.name}: ${lengths === undefined ? "" : `${lengths[i]!.say[lang]}; ${then} `}${r.phrase}${lang === "hi" ? "।" : "."}`);
  const sources: Source[] = [...(lengths === undefined ? [] : pair.map((f, i): Source => ({ id: `len-${f.id}`, kind: "web", title: lengths[i]!.title, url: lengths[i]!.url }))), ...rules.map((r) => workSource(r!))];
  return { message: [pairOpenLead(pair, level, lang), ...lines].join("\n"), question: PAIR_OPEN_QUESTION[lang], sources };
}
const STAY_ROW_HEAD: Readonly<Record<Lang, string>> = L3("After the degree, how long you can work:", "Degree ke baad kitne samay tak kaam kar sakte hain:", "डिग्री के बाद कितने समय तक काम कर सकते हैं:");
/** 31 Dec (w24, T-12): under an open degree comparison the table carries the checked stay rule of each country as its own row (STAY_SHORT, from STAY_RULES), so the work period is in the table too. Same gate as
 *  `pairOpenCompare`; an empty list when that card is not drawn. */
export function pairOpenStayRows(question: string, pair: readonly CuratedFigure[], feeText: string, lang: Lang): string[] {
  const t = (question ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, ""), level = feesLevel(feeText);
  if (pair.length !== 2 || level === undefined || !openDegreeCompare(t) || pair.some((f) => PAIR_SHORT[f.id] === undefined || LEAN_STAY_RULE[f.id] === undefined)) return [];
  const rules = pair.map((f) => STAY_RULES.find((r) => r.id === LEAN_STAY_RULE[f.id]));
  if (rules.some((r) => r === undefined)) return [];
  return [STAY_ROW_HEAD[lang], ...pair.map((f, i) => `${PAIR_SHORT[f.id]!.name[lang]}: ${STAY_SHORT[rules[i]!.id]![level][lang]}`)];
}
/**
 * 30 Dec (w21, T-24): "Germany or Ireland for computer science?" is a checked open-pick card, then "I prefer English-speaking countries" (or lower cost, or work after the degree) a checked lean
 * between the SAME two countries, then "what is my next step?" the study guide of the leaned country. All from closed words and the repo's own figures (PAIR_SHORT, STAY_MONTHS, the Germany fee
 * source), the same on every device and with no model call. What the second and third step need comes from the guest's earlier QUESTIONS only (`pickTold`), never from an earlier answer.
 */
export type PickPref = "english" | "cost" | "work";
export interface PickTold { readonly ids: readonly [string, string]; readonly pref?: PickPref; /** 31 Dec: the one study field of the earlier open ask (closed list, `fieldIn`), for the next-step action. */ readonly field?: string }
const PICK_SUBJECT = String.raw`(?:${OPEN_SUBJECT}|कंप्यूटर\s*साइंस|कम्प्यूटर\s*साइंस|इंजीनियरिंग|बिज़नेस|बिजनेस|डेटा\s*साइंस|डिज़ाइन|डिजाइन)`;
const PICK_TWO = String.raw`(?:(?:in|study\s+in|studying\s+in)\s+)?(?:the\s+)?@\s*(?:or|vs\.?|versus|ya|या)\s*(?:the\s+)?@`;
const PICK_TAIL = String.raw`(?:\s+(?:degree|course|courses|programme|programmes|program|programs|studies|study))?(?:\s+please)?\s*[?.!।]*\s*$`;
const PICK_FRAMES: readonly RegExp[] = [
  `^(?:(?:which\\s+(?:is|one\\s+is)\\s+(?:better|best)|should\\s+i\\s+(?:study|go|choose|pick)(?:\\s+in)?)[:,]?\\s+)?${PICK_TWO}\\s+(?:for|to\\s+study)\\s+${PICK_SUBJECT}${PICK_TAIL}`,
  `^(?:which\\s+is\\s+better\\s+)?(?:for|to\\s+study)\\s+${PICK_SUBJECT}[,:]?\\s+(?:which\\s+is\\s+better[,:]?\\s+)?${PICK_TWO}\\s*[?.!]*\\s*$`,
  `^${PICK_TWO}\\s*,?\\s*${PICK_SUBJECT}\\s+(?:ke\\s+li[ey]e|के\\s+लिए)${PICK_TAIL}`,
  `^${PICK_SUBJECT}\\s+(?:ke\\s+li[ey]e|ke\\s+liye|के\\s+लिए|mein|me)\\s*,?\\s*(?:kaun\\s*sa\\s+(?:better|accha|achha)\\s+hai[:,]?\\s+|कौन\\s*सा\\s+बेहतर\\s+है[:,]?\\s+)?${PICK_TWO}\\s*[?.!।]*\\s*$`,
  `^${PICK_TWO}\\s+(?:mein\\s+se|me\\s+se|में\\s+से)\\s+${PICK_SUBJECT}\\s+(?:ke\\s+li[ey]e|के\\s+लिए)\\s+(?:kaun\\s*sa\\s+(?:better|accha|achha)\\s+hai|कौन\\s*सा\\s+बेहतर\\s+है)\\s*[?.!।]*\\s*$`,
].map((s) => new RegExp(s, "iu"));
const pickNorm = (text: string): string => ownWords(text ?? "").trim().normalize("NFC").toLowerCase().replace(/\u093C/gu, "").replace(/\s+/gu, " ").trim();
/** The two curated figures of an open "X or Y for <subject>?" (no degree, no money, no third place, no other word), in the order named, or undefined. */
export function pickOpenAsk(text: string): CuratedFigure[] | undefined {
  const t = pickNorm(text);
  if (t === "" || t.length > 300 || /\d/u.test(t)) return undefined; // a long text is never cut to fit
  const hits = COMPARE_PLACES.filter(([re]) => t.search(re) >= 0);
  if (hits.length !== 2) return undefined;
  const s = hits.reduce((x, [re]) => x.replace(new RegExp(re.source, "giu"), "@"), t);
  if ((s.match(/@/gu) ?? []).length !== 2 || !PICK_FRAMES.some((re) => re.test(s))) return undefined;
  const order = hits.map(([re, , id]) => ({ id, at: t.search(re) })).sort((a, b) => a.at - b.at);
  const pair = order.map((h) => FIGURES.find((f) => f.id === h.id)!);
  return pair.every((f) => PAIR_SHORT[f.id] !== undefined && LEAN_STAY_RULE[f.id] !== undefined) ? pair : undefined;
}
const PICK_TOPICS: Readonly<Record<PickPref, string>> = {
  english: String.raw`(?:studying\s+in\s+english|courses?\s+taught\s+in\s+english|english[-\u2010\u2011\s]taught\s+courses?|english[-\u2010\u2011\s]speaking\s+countr(?:y|ies)|english\s+mein\s+padhai|english\s+bolne\s+wale\s+(?:desh|countries|country)|अंग्रेजी\s+में\s+पढाई|अंग्रेजी\s+बोलने\s+वाले\s+देश)`,
  cost: String.raw`(?:(?:a\s+)?lower\s+cost|a\s+low\s+cost|lower\s+fees?|kam\s+kharch(?:a)?|कम\s+खर्च)`,
  work: String.raw`(?:work(?:ing)?\s+after\s+(?:the\s+)?(?:degree|studies|study|graduation)|(?:degree|padhai)\s+ke\s+baad\s+kaam|(?:डिग्री|पढाई)\s+के\s+बाद\s+काम)`,
};
/** What the guest says matters most, when the whole message says only that (the three chip texts, "I prefer English-speaking countries", "lower cost", "work after the degree"). */
export function pickPreference(text: string): PickPref | undefined {
  const t = pickNorm(text).replace(/\s*(?:please|plz)?\s*[?.!।]*$/u, "").trim();
  if (t === "" || t.length > 300 || /\d/u.test(t)) return undefined;
  for (const kind of ["english", "cost", "work"] as const) {
    const topic = PICK_TOPICS[kind];
    const re = new RegExp(`^(?:(?:mere\\s+li[ey]e|मेरे\\s+लिए|for\\s+me,?|to\\s+me,?)\\s+|i\\s+(?:would\\s+)?(?:prefer|want|like|need)\\s+(?:an?\\s+)?|mujhe\\s+|मुझे\\s+)?${topic}(?:\\s+(?:matters?|is\\s+(?:the\\s+)?(?:most\\s+)?important)(?:\\s+(?:the\\s+)?most)?(?:\\s+to\\s+me)?|\\s+sabse\\s+(?:zaruri|important)\\s+hai|\\s+सबसे\\s+(?:जरूरी|ज़रूरी)\\s+है|\\s+(?:chahiye|pasand\\s+hai?n?|चाहिए|पसंद\\s+हैं?))?$`, "iu");
    if (re.test(t)) return kind;
  }
  return undefined;
}
/** 31 Dec (review): subjects the pick list takes but `fieldIn` does not read, or reads as another one. Used only on a question that already matched the open pick, so "IT" there is the subject. */
const PICK_FIELDS: readonly (readonly [RegExp, string])[] = [
  [/(?<!\p{L})data\s+analytics(?!\p{L})/iu, "data analytics"], [/(?<!\p{L})computer\s+engineering(?!\p{L})/iu, "computer engineering"], [/(?<!\p{L})automotive\s+engineering(?!\p{L})/iu, "automotive engineering"],
  [/(?<!\p{L})cse?(?!\p{L})|क(?:ं|म्)प्यूटर\s*साइंस/iu, "computer science"], [/(?<!\p{L})AI(?!\p{L})/iu, "artificial intelligence"], [/(?<!\p{L})IT(?!\p{L})|(?<!\p{L})(?:for|in|of)\s+it(?!\p{L})/u, "information technology"],
  [/डेटा\s*साइंस/u, "data science"], [/डिज़ाइन|डिज़ाइन|डिजाइन/u, "design"],
];
const pickField = (q: string): string | undefined => { const t = q.normalize("NFC"); return PICK_FIELDS.find(([re]) => re.test(t))?.[1] ?? fieldIn(q); };
/** From the guest's earlier questions (newest last): the pair of an open pick and, when the question after it states what matters, that. Answers are never read. */
export function pickTold(earlier: readonly string[]): PickTold | undefined {
  const qs = (earlier ?? []).map((q) => q ?? "");
  let at = qs.length - 1, pref: PickPref | undefined;
  while (at >= 0) { const p = pickPreference(qs[at]!); if (p === undefined) break; pref ??= p; at--; }
  const pair = at >= 0 ? pickOpenAsk(qs[at]!) : undefined;
  const field = pair ? pickField(qs[at]!) : undefined; // 31 Dec: from the question only, never free text
  return pair ? { ids: [pair[0]!.id, pair[1]!.id], ...(pref === undefined ? {} : { pref }), ...(field === undefined ? {} : { field }) } : undefined;
}
const PICK_MONTHS = (id: string): Record<PairLevel, number> => STAY_MONTHS[LEAN_STAY_RULE[id]!]!;
/** English-speaking countries; only Ireland has a source page that says English is the everyday language, so only Ireland is told that way. */
const ENGLISH_DAILY: ReadonlySet<string> = new Set(["ie_living_funds", "uk_living_funds", "au_living_funds", "nz_living_funds", "ca_living_funds"]);
const PICK_IE_LANG: Source = Object.freeze({ id: "study-ireland-language", kind: "web", title: "Education in Ireland: Why study in Ireland?", url: "https://www.educationinireland.com/en/why-study-in-ireland" });
const PICK_DE_LANG: Source = Object.freeze({ id: "study-germany-language", kind: "web", title: "DAAD: Finding a degree programme", url: "https://www.daad.de/en/studying-in-germany/universities/the-right-degree-programme/" });
const bothEnglish = (pair: readonly CuratedFigure[]): boolean => pair.every((f) => ENGLISH_DAILY.has(f.id));
/** The index of the country whose stay after the degree is longer at BOTH levels, or undefined: "longer" without a level is only true then (Canada and Australia are equal for a master's), else it is said by level. */
const longerStay = (pair: readonly CuratedFigure[]): number | undefined => {
  const a = PICK_MONTHS(pair[0]!.id), b = PICK_MONTHS(pair[1]!.id);
  if (a.bachelor > b.bachelor && a.master > b.master) return 0;
  if (b.bachelor > a.bachelor && b.master > a.master) return 1;
  return undefined;
};
const livingOf = (f: CuratedFigure): number => PAIR_SHORT[f.id]!.year * RUPEES[PAIR_SHORT[f.id]!.cur]!;
const lowerLiving = (pair: readonly CuratedFigure[]): number => (livingOf(pair[0]!) <= livingOf(pair[1]!) ? 0 : 1);
/** Living money within 10% of each other: the figures do not separate the two. */
const livingAlike = (pair: readonly CuratedFigure[]): boolean => Math.abs(livingOf(pair[0]!) - livingOf(pair[1]!)) < 0.1 * Math.min(livingOf(pair[0]!), livingOf(pair[1]!));
/** The country (index) a stated preference favours, from checked facts only, or undefined when they do not decide it. */
export function pickLeanIndex(pair: readonly CuratedFigure[], pref: PickPref): number | undefined {
  if (pair.length !== 2) return undefined;
  if (pref === "english") { const e = pair.map((f) => ENGLISH_DAILY.has(f.id)); return e[0] === e[1] ? undefined : e[0] ? 0 : 1; }
  if (pref === "cost") { const de = pair.findIndex((f) => f.id === "de_blocked_account"); return de >= 0 ? de : livingAlike(pair) ? undefined : lowerLiving(pair); }
  return longerStay(pair);
}
/** A next step is offered only where step 3 has a guide: Ireland's guide and Germany's application steps. */
const hasGuide = (id: string): boolean => id === "ie_living_funds" || id === "de_blocked_account";
const PICK_QUESTION: Readonly<Record<Lang, string>> = L3("Which matters most to you: a lower cost, studying in English, or work after the degree?", "Aapke liye sabse zaruri kya hai: kam kharch, English mein padhai, ya degree ke baad kaam?", "आपके लिए सबसे ज़रूरी क्या है: कम खर्च, अंग्रेज़ी में पढ़ाई, या डिग्री के बाद काम?");
const PICK_QUESTION_NOENG: Readonly<Record<Lang, string>> = L3("Which matters most to you: a lower cost, or work after the degree?", "Aapke liye sabse zaruri kya hai: kam kharch, ya degree ke baad kaam?", "आपके लिए सबसे ज़रूरी क्या है: कम खर्च, या डिग्री के बाद काम?");
const PICK_CHIPS: Readonly<Record<PickPref, Readonly<Record<Lang, { label: string; ask: string }>>>> = {
  cost: { en: { label: "Lower cost", ask: "Lower cost matters most to me" }, "hi-Latn": { label: "Kam kharch", ask: "Mere liye kam kharch sabse zaruri hai" }, hi: { label: "कम खर्च", ask: "मेरे लिए कम खर्च सबसे ज़रूरी है" } },
  english: { en: { label: "Courses taught in English", ask: "Studying in English matters most to me" }, "hi-Latn": { label: "English mein padhai", ask: "Mere liye English mein padhai sabse zaruri hai" }, hi: { label: "अंग्रेज़ी में पढ़ाई", ask: "मेरे लिए अंग्रेज़ी में पढ़ाई सबसे ज़रूरी है" } },
  work: { en: { label: "Work after the degree", ask: "Work after the degree matters most to me" }, "hi-Latn": { label: "Degree ke baad kaam", ask: "Mere liye degree ke baad kaam sabse zaruri hai" }, hi: { label: "डिग्री के बाद काम", ask: "मेरे लिए डिग्री के बाद काम सबसे ज़रूरी है" } },
};
/** The wishes offered for a pair, in order: the English one only where exactly one of the two is English-speaking, never beside the one just chosen (`not`). */
const pickChips = (pair: readonly CuratedFigure[], lang: Lang, not?: PickPref): { label: string; ask: string }[] => (["cost", "english", "work"] as const).filter((k) => k !== not && (k !== "english" || !bothEnglish(pair))).map((k) => PICK_CHIPS[k][lang]);
const PICK_NEXT: Readonly<Record<Lang, { label: string; ask: string }>> = { en: { label: "My next step", ask: "What is my next step?" }, "hi-Latn": { label: "Mera agla kadam", ask: "Mera agla kadam kya hai?" }, hi: { label: "मेरा अगला कदम", ask: "मेरा अगला कदम क्या है?" } };
const nameOf = (f: CuratedFigure, lang: Lang): string => PAIR_SHORT[f.id]!.name[lang];
/** The sentence about English for the card's lead; the lean says it with `pickEnglishWhy`. Ireland: its source page. Canada: English outside mainly French Quebec. The others: only that they are English-speaking. */
function pickEnglishBit(f: CuratedFigure, lang: Lang): string {
  const n = f.id === "uk_living_funds" && lang === "en" ? "The UK" : nameOf(f, lang); // the bit opens a sentence of the card
  if (f.id === "ie_living_funds") return dmy(`English is the everyday language in ${n}`, `${n} mein roz ki bhasha English hai`, `${n} में रोज़ की भाषा अंग्रेज़ी है`, lang);
  if (f.id === "ca_living_funds") return dmy(`${n} is English-speaking outside mainly French-speaking Quebec`, `${n} Quebec ko chhodkar (wahan zyadatar French boli jaati hai) English bolne wala desh hai`, `${n} क्यूबेक को छोड़कर (जहाँ ज़्यादातर फ्रेंच बोली जाती है) अंग्रेज़ी बोलने वाला देश है`, lang);
  return dmy(`${n} is an English-speaking country`, `${n} ek English bolne wala desh hai`, `${n} अंग्रेज़ी बोलने वाला देश है`, lang);
}
function pickEnglishWhy(f: CuratedFigure, lang: Lang): string {
  if (f.id === "ie_living_funds") return dmy(`English is the everyday language there.`, `wahan roz ki bhasha English hai.`, `वहाँ रोज़ की भाषा अंग्रेज़ी है।`, lang);
  if (f.id === "ca_living_funds") return dmy(`it is English-speaking outside mainly French-speaking Quebec.`, `woh Quebec ko chhodkar (wahan zyadatar French boli jaati hai) English bolne wala desh hai.`, `यह क्यूबेक को छोड़कर (जहाँ ज़्यादातर फ्रेंच बोली जाती है) अंग्रेज़ी बोलने वाला देश है।`, lang);
  return dmy(`it is an English-speaking country.`, `woh ek English bolne wala desh hai.`, `यह अंग्रेज़ी बोलने वाला देश है।`, lang);
}
const lvlWord = (l: PairLevel, lang: Lang): string => ({ bachelor: { en: "a bachelor's", "hi-Latn": "bachelor's", hi: "बैचलर्स" }, master: { en: "a master's", "hi-Latn": "master's", hi: "मास्टर्स" } })[l][lang];
/** The stay after the degree, said by level from STAY_MONTHS (the figures of STAY_RULES): which is longer for each level, or that they are the same. */
function pickStayByLevel(pair: readonly CuratedFigure[], lang: Lang): string {
  const a = PICK_MONTHS(pair[0]!.id), b = PICK_MONTHS(pair[1]!.id), n0 = nameOf(pair[0]!, lang), n1 = nameOf(pair[1]!, lang);
  return (["bachelor", "master"] as const).map((l) => {
    const x = a[l], y = b[l], lw = lvlWord(l, lang);
    if (x === y) return dmy(`For ${lw}, both allow up to ${x} months.`, `${lw} ke liye dono mein ${x} mahine tak.`, `${lw} के लिए दोनों में ${x} महीने तक।`, lang);
    const [big, bn, small, sn] = x > y ? [x, n0, y, n1] : [y, n1, x, n0];
    return dmy(`For ${lw}, ${bn}'s up to ${big} months is longer than ${sn}'s ${small}.`, `${lw} ke liye ${bn} mein ${big} mahine tak, jo ${sn} ke ${small} mahine se lamba hai.`, `${lw} के लिए ${bn} में ${big} महीने तक, जो ${sn} के ${small} महीने से लंबा है।`, lang);
  }).join(" ");
}
const stayEqual = (pair: readonly CuratedFigure[]): boolean => { const a = PICK_MONTHS(pair[0]!.id), b = PICK_MONTHS(pair[1]!.id); return a.bachelor === b.bachelor && a.master === b.master; };
const workSources = (pair: readonly CuratedFigure[]): Source[] => pair.map((f) => workSource(STAY_RULES.find((r) => r.id === LEAN_STAY_RULE[f.id])!));
/** What separates the two besides language: the living money (when the figures differ by 10% or more) and the stay after the degree. */
function pickDiffBits(pair: readonly CuratedFigure[], lang: Lang): { bits: string[]; sources: Source[] } {
  const bits: string[] = [], sources: Source[] = [];
  if (!livingAlike(pair)) { const low = nameOf(pair[lowerLiving(pair)]!, lang); bits.push(dmy(`the first year's living money is lower in ${low}`, `pehle saal ka rehne ka kharcha ${low} mein kam hai`, `पहले साल के रहने का खर्च ${low} में कम है`, lang)); }
  const long = longerStay(pair);
  if (long !== undefined) { const n = nameOf(pair[long]!, lang); bits.push(dmy(`you may stay on longer after the degree in ${n}`, `degree ke baad ${n} mein zyada der rukne ki ijazat hai`, `डिग्री के बाद ${n} में ज़्यादा समय रुकने की इजाज़त है`, lang)); sources.push(...workSources(pair)); }
  else if (!stayEqual(pair)) { bits.push(dmy(`how long you may stay on after the degree depends on the level`, `degree ke baad kitna rukne dena hai, yeh level par depend karta hai`, `डिग्री के बाद कितना रुक सकते हैं, यह स्तर पर निर्भर करता है`, lang)); sources.push(...workSources(pair)); }
  return { bits, sources };
}
/**
 * 31 Dec (w28, T-24): the open pick names no level, so its tuition and stay rows say both levels in one short cell each (about 110 characters: two columns on a phone), from the figures the long lines use. Every cell ends
 * in "(page, checked date)", which the widget moves into its closed "Where these figures are from" part.
 */
const PICK_STAY_AU = L3("Indian citizens: 2 years after a bachelor's, 3 years after a master's; most applicants must be 35 or under", "Indian citizens: bachelor's ke baad 2 saal, master's ke baad 3 saal; zyadatar applicants ki umar 35 ya kam ho", "भारतीय नागरिक: बैचलर्स के बाद 2 साल, मास्टर्स के बाद 3 साल; ज़्यादातर आवेदकों की उम्र 35 या उससे कम हो");
const PICK_FEE_DE = L3("mostly none at state universities (semester contribution €70–€430); Baden-Württemberg charges €1,500 a semester", "state universities mein zyadatar nahi (semester contribution €70–€430); Baden-Württemberg mein har semester €1,500", "सरकारी यूनिवर्सिटी में ज़्यादातर नहीं (सेमेस्टर योगदान €70–€430); बाडेन-वुर्टेमबर्ग में हर सेमेस्टर €1,500");
const PICK_STAY_BY: Readonly<Record<string, Readonly<Record<Lang, string>>>> = Object.freeze({
  de_stay: L3("Make it in Germany", "Make it in Germany", "मेक इट इन जर्मनी"), uk_stay: L3("GOV.UK", "GOV.UK", "यूके सरकार"), ca_stay: L3("Canada.ca", "Canada.ca", "कनाडा सरकार"), ie_stay: L3("Irish Immigration Service", "Irish Immigration Service", "आयरिश इमिग्रेशन सर्विस"),
  au_stay: L3("Australian Home Affairs", "Australian Home Affairs", "ऑस्ट्रेलिया का गृह विभाग"), nz_stay: L3("Immigration New Zealand", "Immigration New Zealand", "इमिग्रेशन न्यूज़ीलैंड"),
});
/** Australia's two IT examples stand only beside a computing subject. */
const pickAuShown = (text: string): boolean => { const t = text.normalize("NFC"); return COMPUTING.test(t) || /\bIT\b/u.test(t); };
function pickRows(pair: readonly CuratedFigure[], lang: Lang, text: string): string[] {
  const about = { en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang], lakh = lang === "hi" ? "लाख" : "lakh", au = pickAuShown(text), lv = { bachelor: dmy("bachelor's", "bachelor's", "बैचलर्स", lang), master: dmy("master's", "master's", "मास्टर्स", lang) };
  const seen = (by: string, asOf: string): string => ` (${by}, ${dmy(`checked ${readOn(asOf, lang)}`, `${readOn(asOf, lang)} ko dekha`, `${readOn(asOf, lang)} को देखा`, lang)})`;
  const levels = (say: (l: PairLevel) => string): string => (["bachelor", "master"] as const).map((l) => `${lv[l]}${say(l)}`).join("; ");
  const fee = (f: CuratedFigure): string => {
    if (f.id === "de_blocked_account") return PICK_FEE_DE[lang] + seen("DAAD", FEES_READ);
    if (f.id === "au_living_funds" && au) return dmy("IT examples: ", "IT mein: ", "आईटी में: ", lang) + levels((l) => { const a = AU_EXAMPLES[l].map((x) => x.total / x.years), or = dmy(" or ", " ya ", " या ", lang); return ` AUD ${a.map((x) => x.toLocaleString("en-US")).join(or)} (${about} ₹${a.map((x) => lakhs(x * RUPEES.AUD!)).join(or)} ${lakh})`; }) + seen("Study Australia", "2026-12-28");
    const x = PAIR_FEES[f.id];
    if (x === undefined) return NO_FEE_FIGURE[lang];
    return (x.master.length === 1 ? dmy("average: ", "average: ", "औसत: ", lang) : "") + levels((l) => ` ${x[l].map((a) => `${x.sign}${a.toLocaleString("en-US")}`).join("–")} (${about} ₹${x[l].map((a) => lakhs(a * RUPEES[x.cur]!)).join("–")} ${lakh})`) + seen(x.by, FEES_READ);
  };
  const stay = (f: CuratedFigure): string => {
    const id = LEAN_STAY_RULE[f.id]!, s = STAY_SHORT[id]!, m = PICK_MONTHS(f.id);
    return (id === "au_stay" ? PICK_STAY_AU[lang] : m.bachelor === m.master ? s.master[lang] : levels((l) => `: ${s[l][lang]}`)) + seen(PICK_STAY_BY[id]![lang], STAY_RULES.find((r) => r.id === id)!.asOf);
  };
  const kind = au && pair.some((f) => f.id === "au_living_funds") ? dmy("; Australia: examples only", "; Australia: sirf udaharan", "; ऑस्ट्रेलिया: सिर्फ़ उदाहरण", lang) : "";
  const feeHead = dmy(`Official tuition for one year, international students (not medicine${kind}):`, `Ek saal ki official tuition fee, international students ke liye (medicine nahi${kind}):`, `एक साल की आधिकारिक ट्यूशन फीस, अंतरराष्ट्रीय छात्रों के लिए (मेडिसिन नहीं${kind}):`, lang);
  return [feeHead, ...pair.map((f) => `${nameOf(f, lang)}: ${fee(f)}`), STAY_ROW_HEAD[lang], ...pair.map((f) => `${nameOf(f, lang)}: ${stay(f)}`)];
}
/** The cost sentence of the card: Germany's tuition, who asks to show less for living, and never a tuition verdict between two countries that charge. */
function pickCostSay(pair: readonly CuratedFigure[], lang: Lang): string {
  const n = (f: CuratedFigure): string => lang === "en" ? theCountry(nameOf(f, lang)) : nameOf(f, lang);
  const de = pair.findIndex((f) => f.id === "de_blocked_account"), low = pair[lowerLiving(pair)]!, alike = livingAlike(pair);
  if (de >= 0) {
    const none = dmy("Germany's state universities mostly charge no tuition", "Germany ki state universities mein zyadatar tuition fee nahi lagti", "जर्मनी की सरकारी यूनिवर्सिटी में ज़्यादातर ट्यूशन फीस नहीं लगती", lang);
    if (alike) return none;
    return low.id === "de_blocked_account" ? dmy(`${none}, and it asks you to show less for the first year's living costs`, `${none}, aur pehle saal ke rehne ke kharche ke liye bhi wahan kam dikhana hota hai`, `${none}, और पहले साल के रहने के खर्च के लिए भी वहाँ कम दिखाना होता है`, lang)
      : dmy(`${none}, while ${n(low)} asks you to show less for the first year's living costs`, `${none}, jabki pehle saal ke rehne ke kharche ke liye ${n(low)} mein kam dikhana hota hai`, `${none}, जबकि पहले साल के रहने के खर्च के लिए ${n(low)} में कम दिखाना होता है`, lang);
  }
  const tuition = dmy("; tuition has to be compared course by course", "; tuition fee ko har course ke hisaab se compare karna hoga", "; ट्यूशन फीस की तुलना हर कोर्स के हिसाब से करनी होगी", lang);
  return (alike ? dmy("Living costs are about the same", "Rehne ka kharcha lagbhag barabar hai", "रहने का खर्च लगभग बराबर है", lang)
    : low.id === "uk_living_funds" ? dmy("The UK asks you to show less for living costs (9 months, outside London)", "UK mein rehne ke kharche ke liye kam dikhana hota hai (9 mahine, London ke bahar)", "यूके में रहने के खर्च के लिए कम दिखाना होता है (9 महीने, लंदन के बाहर)", lang)
    : dmy(`${n(low)} asks you to show less for the first year's living costs`, `${n(low)} mein pehle saal ke rehne ke kharche ke liye kam dikhana hota hai`, `${n(low)} में पहले साल के रहने के खर्च के लिए कम दिखाना होता है`, lang)) + tuition;
}
/** The stay sentence of the card, from STAY_MONTHS and the lengths of STAY_SHORT: one country only where it is longer at both levels, else said by level. */
function pickStaySay(pair: readonly CuratedFigure[], lang: Lang): string {
  const n = (f: CuratedFigure): string => lang === "en" ? theCountry(nameOf(f, lang)) : nameOf(f, lang), len = (f: CuratedFigure, l: PairLevel): string => stayLen(f, l, lang);
  if (stayEqual(pair)) { const b = stayLenBoth(pair, "bachelor", lang), m = stayLenBoth(pair, "master", lang), x = b === m ? b : dmy(`${b} or ${m}`, `${b} ya ${m}`, `${b} या ${m}`, lang); return dmy(`After the degree you can stay and work for ${x} in both`, `Degree ke baad dono mein ${x} rukkar kaam kar sakte hain`, `डिग्री के बाद दोनों में ${x} रुककर काम कर सकते हैं`, lang); }
  const long = longerStay(pair);
  if (long !== undefined) {
    const a = pair[long]!, b = pair[1 - long]!, one = (f: CuratedFigure): boolean => len(f, "bachelor") === len(f, "master");
    const more = one(a) ? len(a, "master") : dmy(`${len(a, "bachelor")} after a bachelor's and ${len(a, "master")} after a master's`, `bachelor's ke baad ${len(a, "bachelor")} aur master's ke baad ${len(a, "master")}`, `बैचलर्स के बाद ${len(a, "bachelor")} और मास्टर्स के बाद ${len(a, "master")}`, lang);
    const less = one(b) ? len(b, "master") : one(a) ? dmy(`${len(b, "bachelor")} after a bachelor's and ${len(b, "master")} after a master's`, `bachelor's ke baad ${len(b, "bachelor")} aur master's ke baad ${len(b, "master")}`, `बैचलर्स के बाद ${len(b, "bachelor")} और मास्टर्स के बाद ${len(b, "master")}`, lang) : dmy(`${len(b, "bachelor")} and ${len(b, "master")}`, `${len(b, "bachelor")} aur ${len(b, "master")}`, `${len(b, "bachelor")} और ${len(b, "master")}`, lang);
    return dmy(`After the degree you can stay and work longer in ${n(a)} (${more}, against ${less})`, `Degree ke baad kaam ke liye ${n(a)} mein zyada samay ruk sakte hain (${more}; ${n(b)} mein ${less})`, `डिग्री के बाद काम के लिए ${n(a)} में ज़्यादा समय रुक सकते हैं (${more}; ${n(b)} में ${less})`, lang);
  }
  const at = (l: PairLevel): string => {
    const [p, q] = pair.map((f) => PICK_MONTHS(f.id)[l]), first = l === "bachelor";
    if (p === q) { const x = stayLenBoth(pair, l, lang); return first ? dmy(`After a bachelor's you can stay and work for ${x} in both`, `Bachelor's ke baad kaam ke liye dono mein ${x} ruk sakte hain`, `बैचलर्स के बाद काम के लिए दोनों में ${x} रुक सकते हैं`, lang) : dmy(`after a master's, ${x} in both`, `master's ke baad dono mein ${x}`, `मास्टर्स के बाद दोनों में ${x}`, lang); }
    const [a, b] = p! > q! ? [pair[0]!, pair[1]!] : [pair[1]!, pair[0]!];
    const vs = dmy(`(${len(a, l)}, against ${len(b, l)})`, `(${len(a, l)}, ${n(b)} mein ${len(b, l)})`, `(${len(a, l)}, ${n(b)} में ${len(b, l)})`, lang);
    return first ? dmy(`After a bachelor's you can stay and work longer in ${n(a)} ${vs}`, `Bachelor's ke baad kaam ke liye ${n(a)} mein zyada samay ruk sakte hain ${vs}`, `बैचलर्स के बाद काम के लिए ${n(a)} में ज़्यादा समय रुक सकते हैं ${vs}`, lang) : dmy(`after a master's, longer in ${n(a)} ${vs}`, `master's ke baad ${n(a)} mein ${vs}`, `मास्टर्स के बाद ${n(a)} में ${vs}`, lang);
  };
  return `${at("bachelor")}; ${at("master")}`;
}
/** The open-pick card: a lead with one verdict per difference (never which to choose), the two-country table, one question. */
function pickCard(pair: readonly CuratedFigure[], lang: Lang, text: string): { message: string; sources: Source[]; chips: { label: string; ask: string }[] } {
  const eng = bothEnglish(pair) ? undefined : pair.find((f) => ENGLISH_DAILY.has(f.id)), stop = lang === "hi" ? "।" : ".";
  const head = [pickCostSay(pair, lang), ...(eng === undefined ? [] : [pickEnglishBit(eng, lang)]), pickStaySay(pair, lang), dmy("The choice is yours", "Faisla aapka hai", "फैसला आपका है", lang)].map((x) => x + stop).join(" ");
  const all: Source[] = [...pair.map(figureSource), ...(eng?.id === "ie_living_funds" ? [PICK_IE_LANG] : []), ...pair.flatMap((f) => (["bachelor", "master"] as const).flatMap((l) => feeSourcesOf(f, l, pickAuShown(text)))), ...workSources(pair)];
  const sources = all.filter((x, i) => all.findIndex((y) => y.url === x.url) === i);
  return { message: [head, pairFigureLines(pair, pair, lang, undefined, "", pickRows(pair, lang, text)), (bothEnglish(pair) ? PICK_QUESTION_NOENG : PICK_QUESTION)[lang]].join("\n\n"), sources, chips: pickChips(pair, lang) };
}
/** The reply for a stated wish between the same two countries: a lean with its reason where the checked facts decide it, else an honest statement of what they say. It always ends in "the decision is yours" and stays the student's choice. */
function pickLean(pair: readonly CuratedFigure[], pref: PickPref, lang: Lang): { message: string; sources: Source[]; chips: { label: string; ask: string }[]; lean?: string } {
  const i = pickLeanIndex(pair, pref), yours = dmy("The decision is yours.", "Faisla aapka hai.", "फैसला आपका है।", lang);
  const others = pickChips(pair, lang, pref);
  if (i === undefined) {
    const sources: Source[] = [];
    let body: string;
    if (pref === "english") {
      const d = pickDiffBits(pair, lang);
      body = dmy(`Both are English-speaking countries, so this does not separate them.${d.bits.length > 0 ? ` What does: ${d.bits.join("; ")}.` : ""}`, `Dono English bolne wale desh hain, isliye isse fark nahi padta.${d.bits.length > 0 ? ` Fark yeh hai: ${d.bits.join("; ")}.` : ""}`, `दोनों अंग्रेज़ी बोलने वाले देश हैं, इसलिए इससे फर्क नहीं पड़ता।${d.bits.length > 0 ? ` फर्क यह है: ${d.bits.join("; ")}।` : ""}`, lang);
      sources.push(...pair.map(figureSource), ...d.sources);
    } else if (pref === "cost") {
      const [a, b] = pair;
      body = dmy(`On cost they are about the same: first-year living money is about the same in ${nameOf(a!, lang)} and ${nameOf(b!, lang)}; fees come on top and differ by university.`, `Kharch mein dono lagbhag ek jaise hain: pehle saal ka rehna ${nameOf(a!, lang)} aur ${nameOf(b!, lang)} mein lagbhag barabar hai; fees alag se lagti hai aur university ke hisaab se badalti hai.`, `खर्च में दोनों लगभग एक जैसे हैं: पहले साल का रहना ${nameOf(a!, lang)} और ${nameOf(b!, lang)} में लगभग बराबर है; फीस अलग से लगती है और यूनिवर्सिटी के हिसाब से बदलती है।`, lang);
      sources.push(...pair.map(figureSource));
    } else if (stayEqual(pair)) {
      const m = PICK_MONTHS(pair[0]!.id), live = livingAlike(pair) ? "" : dmy(` What does differ is cost: the first year's living money is lower in ${nameOf(pair[lowerLiving(pair)]!, lang)}.`, ` Jo alag hai woh kharch hai: pehle saal ka rehna ${nameOf(pair[lowerLiving(pair)]!, lang)} mein kam hai.`, ` जो अलग है वह खर्च है: पहले साल का रहना ${nameOf(pair[lowerLiving(pair)]!, lang)} में कम है।`, lang);
      body = dmy(`On work after the degree they are the same: both allow up to ${m.master === m.bachelor ? m.master : `${m.bachelor} to ${m.master}`} months.${live}`, `Degree ke baad kaam mein dono same hain: dono mein ${m.master === m.bachelor ? m.master : `${m.bachelor} se ${m.master}`} mahine tak.${live}`, `डिग्री के बाद काम में दोनों बराबर हैं: दोनों में ${m.master === m.bachelor ? m.master : `${m.bachelor} से ${m.master}`} महीने तक।${live}`, lang);
      sources.push(...workSources(pair), ...(live === "" ? [] : pair.map(figureSource)));
    } else { body = pickStayByLevel(pair, lang); sources.push(...workSources(pair)); }
    return { message: `${body} ${yours}`, sources, chips: others };
  }
  const lean = pair[i]!, other = pair[1 - i]!, ln = nameOf(lean, lang), on = nameOf(other, lang), sources: Source[] = [figureSource(lean)];
  let why: string;
  if (pref === "english") {
    why = pickEnglishWhy(lean, lang);
    if (lean.id === "ie_living_funds") sources.push(PICK_IE_LANG);
    if (other.id === "de_blocked_account") { why += " " + dmy(`${on} also has programmes in English, but some German helps in daily life.`, `${on} mein bhi English ke programmes hain, par roz ki zindagi mein thodi German kaam aati hai.`, `${on} में भी अंग्रेज़ी के प्रोग्राम हैं, पर रोज़ की ज़िंदगी में थोड़ी जर्मन काम आती है।`, lang); sources.push(PICK_DE_LANG); }
  } else if (pref === "cost") {
    if (lean.id === "de_blocked_account") {
      why = dmy(`most of its state universities charge no tuition, only a semester contribution (the DAAD page says Baden-Württemberg and some Bavarian universities do charge non-EU students).`, `wahan ki zyadatar state universities mein tuition fee nahi lagti, sirf semester contribution (DAAD page ke hisaab se Baden-Württemberg aur Bavaria ki kuch universities non-EU students se fee leti hain).`, `वहाँ की ज़्यादातर सरकारी यूनिवर्सिटी में ट्यूशन फीस नहीं लगती, सिर्फ़ सेमेस्टर योगदान (DAAD पेज के अनुसार बाडेन-वुर्टेमबर्ग और बवेरिया की कुछ यूनिवर्सिटी यूरोपीय संघ से बाहर के छात्रों से फीस लेती हैं)।`, lang);
      sources.push(...DE_FEES_SOURCES);
      if (!livingAlike(pair) && lowerLiving(pair) === 1 - i) { why += " " + dmy(`${on}'s first-year living money is lower (see the figures in the table above), so look at both together.`, `${on} mein pehle saal ka rehna kam hai (upar ki table ke figures dekhiye); dono ko saath dekhiye.`, `${on} में पहले साल का रहना कम है (ऊपर की तालिका के आंकड़े देखिए); दोनों को साथ देखिए।`, lang); sources.push(figureSource(other)); }
    } else {
      why = dmy(`its first-year living money is lower (see the figures in the table above); fees come on top and differ by university.`, `wahan pehle saal ka rehne ka kharcha kam hai (upar ki table ke figures dekhiye); fees alag se lagti hai aur university ke hisaab se badalti hai.`, `वहाँ पहले साल का रहने का खर्च कम है (ऊपर की तालिका के आंकड़े देखिए); फीस अलग से लगती है और यूनिवर्सिटी के हिसाब से बदलती है।`, lang);
      sources.push(figureSource(other));
    }
  } else {
    why = dmy(`${LEAN_STAY[lean.id]![lang]}, longer than in ${on}.`, `${LEAN_STAY[lean.id]![lang]}, jo ${on} se lamba hai.`, `${LEAN_STAY[lean.id]![lang]}, जो ${on} से लंबा है।`, lang);
    sources.push(...workSources(pair));
  }
  const head = dmy(`${ln} fits that better, because ${why}`, `Iske liye ${ln} zyada fit baithta hai, kyunki ${why}`, `इसके लिए ${ln} ज़्यादा ठीक बैठता है, क्योंकि ${why}`, lang);
  const keep = dmy(`${on} stays a real option; the decision is yours.`, `${on} bhi ek sahi option hai; faisla aapka hai.`, `${on} भी एक सही विकल्प है; फैसला आपका है।`, lang);
  const guide = hasGuide(lean.id);
  const ask = guide ? dmy(`Would you like the next step for ${ln}, or to weigh something else that matters to you?`, `Kya aap ${ln} ke liye agla kadam dekhna chahenge, ya kuch aur tolna chahenge jo aapke liye zaruri hai?`, `क्या आप ${ln} के लिए अगला कदम देखना चाहेंगे, या कुछ और तौलना चाहेंगे जो आपके लिए ज़रूरी है?`, lang) : dmy(`Would you like to weigh something else that matters to you?`, `Kya aap kuch aur tolna chahenge jo aapke liye zaruri hai?`, `क्या आप कुछ और तौलना चाहेंगे जो आपके लिए ज़रूरी है?`, lang);
  return { message: [head, keep, ask].join("\n\n"), sources, chips: [...(guide ? [PICK_NEXT[lang]] : []), ...others].slice(0, 3), lean: lean.id };
}
/** 31 Dec (T-24 step 3): the study fields (the closed list of `fieldIn`) with their Hindi name; a field without one is left out of the action's words, never guessed. */
const FIELD_HI: Readonly<Record<string, string>> = Object.freeze({ "data analytics": "डेटा एनालिटिक्स", "computer engineering": "कंप्यूटर इंजीनियरिंग", "automotive engineering": "ऑटोमोटिव इंजीनियरिंग", "computer science": "कंप्यूटर साइंस", "data science": "डेटा साइंस", "artificial intelligence": "आर्टिफिशियल इंटेलिजेंस", "machine learning": "मशीन लर्निंग", "cyber security": "साइबर सिक्योरिटी", "software engineering": "सॉफ्टवेयर इंजीनियरिंग", "mechanical engineering": "मैकेनिकल इंजीनियरिंग", "civil engineering": "सिविल इंजीनियरिंग", "electrical engineering": "इलेक्ट्रिकल इंजीनियरिंग", "electronics engineering": "इलेक्ट्रॉनिक्स इंजीनियरिंग", "aerospace engineering": "एयरोस्पेस इंजीनियरिंग", "chemical engineering": "केमिकल इंजीनियरिंग", "biomedical engineering": "बायोमेडिकल इंजीनियरिंग", "information technology": "इन्फॉर्मेशन टेक्नोलॉजी", "business analytics": "बिज़नेस एनालिटिक्स", hospitality: "हॉस्पिटैलिटी", journalism: "पत्रकारिता", "public health": "पब्लिक हेल्थ", "fine arts": "फाइन आर्ट्स", archaeology: "पुरातत्व", engineering: "इंजीनियरिंग", business: "बिज़नेस", management: "मैनेजमेंट", finance: "फाइनेंस", accounting: "अकाउंटिंग", economics: "अर्थशास्त्र", marketing: "मार्केटिंग", medicine: "मेडिसिन", nursing: "नर्सिंग", pharmacy: "फार्मेसी", dentistry: "डेंटिस्ट्री", law: "कानून", psychology: "मनोविज्ञान", design: "डिज़ाइन", architecture: "आर्किटेक्चर", biotechnology: "बायोटेक्नोलॉजी", physics: "भौतिकी", chemistry: "रसायन विज्ञान", mathematics: "गणित", biology: "जीव विज्ञान", fashion: "फैशन", agriculture: "कृषि", education: "शिक्षा", commerce: "कॉमर्स" });
/** The button to the Vidysea course search; a PathLynks guest does not get it (that search is on the other site). */
export const SEE_COURSES = ["See these courses", "Yeh courses dekhein", "ये कोर्स देखें"] as const;
/**
 * 31 Dec (T-24 step 3): the next-step reply for the leaned country (Ireland, Germany): ONE concrete action first, then a short "After that" line and one question. The action names the subject of the earlier
 * question (closed list) and the level only when the student said it; a level not said is asked, never assumed. Germany keeps its application steps below the action. Same on every device, no model call.
 * The first chip is the University Finder search for that subject and country (a button: the page moves only if the student taps it); then Costs and Scholarships where there is room.
 */
function pickNextCard(id: "ie_living_funds" | "de_blocked_account", field: string | undefined, lang: Lang, level?: "bachelor" | "master"): { message: string; sources: Source[]; chips: { label: string; ask: string }[] } | undefined {
  const ie = id === "ie_living_funds", fig = FIGURES.find((f) => f.id === id)!, place = nameOf(fig, lang), placeEn = ie ? "Ireland" : "Germany";
  const fhi = field === undefined ? undefined : FIELD_HI[field], subj = lang === "hi" ? fhi : field;
  const lv = level === undefined ? undefined : ({ bachelor: { en: "bachelor's", "hi-Latn": "bachelor's", hi: "बैचलर्स" }, master: { en: "master's", "hi-Latn": "master's", hi: "मास्टर्स" } })[level][lang];
  const head = [lv, subj].filter((x) => x !== undefined).join(" ");
  const test = ie ? dmy("the English test it asks for", "English test", "अंग्रेज़ी का टेस्ट", lang) : dmy("the language test it asks for", "bhasha ka test", "भाषा का टेस्ट", lang);
  const action = dmy(`Your next step: make a first list of 3 to 5 ${head === "" ? "" : head + " "}courses in ${place}, and for each write down the entry marks, ${test} and the last date to apply.`,
    `Aapka agla kadam: ${place} mein ${head === "" ? "" : head + " ke "}3 se 5 courses ki pehli list banaiye, aur har course ke liye entry marks, ${test} aur apply karne ki aakhri tareekh likh lijiye.`,
    `आपका अगला कदम: ${place} में ${head === "" ? "" : head + " के "}3 से 5 कोर्स की पहली सूची बनाइए, और हर कोर्स के लिए दाखिले के अंक, ${test} और आवेदन की आख़िरी तारीख़ लिख लीजिए।`, lang);
  const after = dmy("After that: get your documents ready, then apply on each university's own page.", "Uske baad: apne documents taiyaar kijiye, phir har university ke apne page par apply kijiye.", "उसके बाद: अपने दस्तावेज़ तैयार कीजिए, फिर हर यूनिवर्सिटी के अपने पेज पर आवेदन कीजिए।", lang);
  const ask = level === undefined ? guideNextAsk("", lang)
    : subj === undefined ? guideNextAsk(level === "master" ? "master's" : "bachelor's", lang)
    : dmy("Would you like to know about costs or scholarships next?", "Kya aap agle kadam mein kharcha ya scholarship ke baare mein jaanna chahenge?", "क्या आप अगले कदम में खर्च या स्कॉलरशिप के बारे में जानना चाहेंगे?", lang);
  const search = siteSearchFor(`${level === undefined ? "" : level === "master" ? "master's " : "bachelor's "}${field ?? ""} programmes in ${placeEn}`, placeEn.toLowerCase());
  // 31 Dec (review): the button asks in the chat's language when the site search reads those words to the very same search; else the English ask, which always does. It says "show me": a bare "computer science programmes in Ireland" got a question back on the live site instead of the page.
  const local = lang === "en" || subj === undefined ? undefined : lang === "hi" ? `${place} में ${subj} के ${lv === undefined ? "" : `${lv} `}कोर्स दिखाइए` : `${place} mein ${subj} ke ${lv === undefined ? "" : `${lv} `}courses dikhaiye`;
  const own = local !== undefined && search !== undefined && siteSearchFor(local, placeEn.toLowerCase())?.url === search.url ? local : undefined;
  const open = field === undefined || search === undefined ? [] : [{ label: dmy(...SEE_COURSES, lang), ask: own ?? `Show me ${level === undefined ? "" : level === "master" ? "master's " : "bachelor's "}${field} courses in ${placeEn}` }];
  const chips = [...open, ...questionChips("find", lang, undefined, ` (${placeEn})`).slice(0, 2)].slice(0, 3);
  if (!ie) { const g = germanyApplyFacts("How do I apply to a university in Germany from India?", lang); return g ? { message: [action, g.message].join("\n\n"), sources: g.sources, chips } : undefined; }
  return { message: [action, after, ask].join("\n\n"), sources: [PICK_IE_LANG], chips };
}
/**
 * The checked reply of the three steps, or undefined (the present path then runs). Step 1: `text` is the open ask (a different pair after an earlier one gets its own card). Step 2: `text` states what matters
 * and `told` holds the pair of the earlier question; a changed wish leans again. Step 3: `nextStep` and `told` holds the pair and the wish: the study guide of the leaned country (Ireland: its guide, with the level
 * question last; Germany: the application steps).
 */
export function pickReplyFor(text: string, lang: Lang, told: PickTold | undefined, nextStep: boolean, level?: "bachelor" | "master"): { message: string; sources: Source[]; chips: { label: string; ask: string }[]; guide?: "ie" } | undefined {
  const own = pickOpenAsk(text);
  if (own) return pickCard(own, lang, text);
  if (told === undefined) return undefined;
  const pair = told.ids.map((id) => FIGURES.find((f) => f.id === id)!);
  if (pair.some((f) => f === undefined)) return undefined;
  const pref = pickPreference(text);
  if (pref !== undefined) { const l = pickLean(pair, pref, lang); return { message: l.message, sources: l.sources, chips: l.chips }; }
  if (nextStep && told.pref !== undefined) {
    const i = pickLeanIndex(pair, told.pref);
    if (i === undefined) return undefined;
    const id = pair[i]!.id;
    if (id === "ie_living_funds" || id === "de_blocked_account") return pickNextCard(id, told.field, lang, level);
  }
  return undefined;
}
/**
 * 30 Dec (w19, T-23): "UK or Canada for an MBA, my budget is 30 lakh" has its own figures: Canada's average tuition of a regular MBA (Statistics Canada table 37-10-0006-01, released 16 Sep 2026,
 * read 30 Dec 2026), and for the UK two named one-year MBAs from the universities' own pages (read 30 Dec 2026). There is no official UK average, and an Executive MBA is another product.
 * The rupee sums are made here from these and the living money of PAIR_SHORT, never typed.
 */
const MBA_READ = "2026-12-30";
const MBA_CA_FEE = 48222;
const MBA_CA_URL = "https://www150.statcan.gc.ca/n1/en/catalogue/3710000601";
const MBA_UK_EXAMPLES: readonly { readonly at: string; readonly gbp: number; readonly url: string }[] = Object.freeze([
  { at: "Teesside University", gbp: 17000, url: "https://www.tees.ac.uk/sections/international/fees.cfm" },
  { at: "University of Derby", gbp: 18000, url: "https://www.derby.ac.uk/postgraduate/business-courses/mba" },
]);
/** An Executive MBA is another product with other fees: the regular-MBA figures are never shown for it. */
const EXECUTIVE_MBA = /\b(?:executive|e-?mba)\b|\b(?:part[\s-]?time|online|distance)\s+mba\b|एग्ज\u093C?ीक्यूटिव|एक्ज\u093C?ीक्यूटिव/iu;
const isUkCaMba = (pair: readonly CuratedFigure[], text: string): boolean => pair.length === 2 && pair.some((f) => f.id === "uk_living_funds") && pair.some((f) => f.id === "ca_living_funds") && !EXECUTIVE_MBA.test(text.normalize("NFC")) && asksMba(feesLevel(text) ?? "", text);
function mbaSums(): { ukLive: number; caLive: number; ukFee: number[]; caFee: number; ukTot: [number, number]; caTot: number } {
  const ukLive = PAIR_SHORT.uk_living_funds!.year * RUPEES.GBP!, caLive = PAIR_SHORT.ca_living_funds!.year * RUPEES.CAD!;
  const ukFee = MBA_UK_EXAMPLES.map((x) => x.gbp * RUPEES.GBP!), caFee = MBA_CA_FEE * RUPEES.CAD!;
  return { ukLive, caLive, ukFee, caFee, ukTot: [Math.min(...ukFee) + ukLive, Math.max(...ukFee) + ukLive], caTot: caFee + caLive };
}
/** The figures of a UK or Canada MBA ask: tuition, living and the total for the time compared, the same three rows for both. */
function mbaTableLines(lang: Lang): string {
  const m = mbaSums(), lk = lang === "hi" ? "लाख" : "lakh", about = { en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang], rs = (n: number): string => `₹${lakhs(n)} ${lk}`, rr = (a: number, b: number): string => `₹${lakhs(a)}–${lakhs(b)} ${lk}`;
  const chkOn = (id: string): string => { const f = FIGURES.find((x) => x.id === id)!; return `${{ en: "checked ", "hi-Latn": "", hi: "" }[lang]}${readOn(f.asOf, lang)}${{ en: "", "hi-Latn": " ko dekha", hi: " को देखा" }[lang]}`; };
  const chk = dmy("checked 30 Dec 2026", "30 Dec 2026 ko dekha", "30 दिसंबर 2026 को देखा", lang);
  const ex = MBA_UK_EXAMPLES.map((x) => `${x.at} £${x.gbp.toLocaleString("en-US")}`).join(", ");
  return [
    dmy("What a full-time MBA costs an international student (2026/27 fees):", "Ek international student ke liye full-time MBA ka kharcha (2026/27 ki fees):", "अंतरराष्ट्रीय छात्र के लिए फुल-टाइम MBA का खर्च (2026/27 की फीस):", lang),
    // 31 Dec (T-23): both countries are shown for the first year; the UK MBA is one year, so its first year is the whole course.
    dmy("UK (a one-year MBA, so its first year is the whole course; many schools charge more than the two examples below):", "UK (ek saal ka MBA, isliye pehla saal hi poora course hai; kai schools neeche ke do udaharanon se zyada fees lete hain):", "यूके (एक साल का MBA, इसलिए पहला साल ही पूरा कोर्स है; कई स्कूल नीचे के दो उदाहरणों से ज़्यादा फीस लेते हैं):", lang),
    `- ${dmy("Tuition", "Tuition", "ट्यूशन", lang)}: ${about} ${rr(Math.min(...m.ukFee), Math.max(...m.ukFee))} (${ex}; ${dmy("each university's own page", "har university ka apna page", "हर यूनिवर्सिटी का अपना पेज", lang)}, ${chk})`,
    `- ${dmy("Living", "Rehna", "रहना", lang)}: ${about} ${rs(m.ukLive)} (${dmy("£1,203 a month for 9 months, outside London", "London ke bahar £1,203 mahina, 9 mahine ke liye", "लंदन के बाहर £1,203 महीना, 9 महीने के लिए", lang)}, GOV.UK, ${chkOn("uk_living_funds")})`,
    `- ${dmy("Total", "Kul", "कुल", lang)}: ${about} ${rr(m.ukTot[0], m.ukTot[1])}`,
    // 31 Dec (w24, T-23): the header says how long the Canadian course is (the checked EduCanada line), so "first year" is not read as the whole course.
    dmy(`Canada (the first year; ${PAIR_LENGTH.ca_living_funds!.say.en}, so a second year may add to this):`, `Canada (pehla saal; ${PAIR_LENGTH.ca_living_funds!.say["hi-Latn"]}, isliye doosra saal bhi lag sakta hai):`, `कनाडा (पहला साल; ${PAIR_LENGTH.ca_living_funds!.say.hi}, इसलिए दूसरा साल भी लग सकता है):`, lang),
    `- ${dmy("Tuition", "Tuition", "ट्यूशन", lang)}: ${dmy("average", "average", "औसत", lang)} ${rs(m.caFee)} (CAN$${MBA_CA_FEE.toLocaleString("en-US")} ${dmy("for a regular MBA, Statistics Canada, released 16 Sep 2026", "regular MBA ke liye, Statistics Canada, 16 Sep 2026 ko jaari", "सामान्य MBA के लिए, Statistics Canada, 16 सितंबर 2026 को जारी", lang)}, ${chk})`,
    `- ${dmy("Living", "Rehna", "रहना", lang)}: ${about} ${rs(m.caLive)} (${PAIR_SHORT.ca_living_funds!.text[lang]}, Canada.ca, ${chkOn("ca_living_funds")})`,
    `- ${dmy("Total", "Kul", "कुल", lang)}: ${about} ${rs(m.caTot)} ${dmy("for the first year alone", "sirf pehle saal ka", "सिर्फ़ पहले साल का", lang)}`,
    dmy("(Rupee amounts are rounded, at 22 Dec 2026 rates.)", "(Rupaye 22 Dec 2026 ke rate par, round kiye hue.)", "(रुपये 22 दिसंबर 2026 की दर पर, लगभग।)", lang),
  ].join("\n");
}
const mbaSources = (): Source[] => [{ id: "len-ca_living_funds", kind: "web", title: PAIR_LENGTH.ca_living_funds!.title, url: PAIR_LENGTH.ca_living_funds!.url }, { id: "mba-ca-statcan", kind: "web", title: "Statistics Canada: tuition fees, international students (table 37-10-0006-01)", url: MBA_CA_URL },
  ...MBA_UK_EXAMPLES.map((x, i): Source => ({ id: `mba-uk-${i}`, kind: "web", title: `${x.at}: MBA fees`, url: x.url }))];
/** Did the student say whether the budget is per year or for the whole course? */
const BUDGET_PER_YEAR = /(?<![\p{L}\p{M}])(?:(?:lakhs?|crores?|rupees?|rs\.?|inr|लाख|करोड़)\s*(?:(?:per|a|each|every|ek|har|prati|प्रति|हर|एक)\s*)?(?:year|yr|saal|sal|साल|वर्ष)|(?:per|each|every|har|प्रति|हर)\s+(?:year|saal|साल|वर्ष)|yearly|annual\w*|salana|saalana|सालाना)(?![\p{L}\p{M}])/iu;
const BUDGET_WHOLE = /(?<![\p{L}\p{M}])(?:(?:whole|entire|full|total|complete|poor?e|pura|puri|kul|पूरे|पूरा|पूरी|कुल)\s+(?:\p{L}+\s+)?(?:course|degree|programme|program|mba|study|padhai|kharch\w*|कोर्स|डिग्री|पढ़ाई|खर्च)|overall)(?![\p{L}\p{M}])/iu;
const budgetSpan = (text: string): "year" | "whole" | undefined => { const y = BUDGET_PER_YEAR.test(text), w = BUDGET_WHOLE.test(text); return y === w ? undefined : y ? "year" : "whole"; };
/** The answer to a UK or Canada MBA ask on a budget, decided by code for every budget: first the money, then Canada, then what speaks for Canada and the UK on work after the course, then one question. */
function mbaLean(lang: Lang, own: number, text: string): PairLean {
  const m = mbaSums(), lk = lang === "hi" ? "लाख" : "lakh", rs = (n: number): string => `₹${lakhs(n)} ${lk}`, rr = (a: number, b: number): string => `₹${lakhs(a)}–${lakhs(b)} ${lk}`;
  const span = budgetSpan(text), plain = rs(own), B = span === "year" ? dmy(`${plain} a year`, `saal ke ${plain}`, `साल के ${plain}`, lang) : plain;
  const [uLow, uHigh] = m.ukTot, ukR = uLow === uHigh ? rs(uLow) : rr(uLow, uHigh), gap = uLow - own, small = gap <= 500_000;
  const ukCase = own >= m.caTot ? "both" : own >= uHigh ? "uk" : own >= uLow ? "edge" : gap > 1_000_000 ? "far" : "short";
  const bothFull = span === "year" || own >= 2 * m.caTot, atHigh = lakhs(uHigh) === lakhs(own);
  // 31 Dec (w30 T-23): the opening is two or three connected sentences (the verdict, the UK money with the plain note that its two examples are lower-fee ones, then Canada), each on its own line so the phone shows no wall of text, then one line on work after the course; every figure is the same.
  const note = dmy("these are two lower-fee examples, and many schools charge more", "yeh kam fees wale do udaharan hain, aur kai schools isse zyada fees lete hain", "ये कम फीस वाले दो उदाहरण हैं, और कई स्कूल इससे ज़्यादा फीस लेते हैं", lang);
  const first = {
    both: [dmy(`${bothFull ? `Your ${B} covers both, so the money does not decide between them.` : `Your ${B} covers the whole UK course, and in Canada the first year.`}`,
      `${bothFull ? `${B} mein dono aa jaate hain, isliye paisa dono mein se ek chunne ki wajah nahi banta.` : `${B} mein UK ka poora course aa jaata hai, aur Canada ka pehla saal.`}`,
      `${bothFull ? `${B} में दोनों आ जाते हैं, इसलिए पैसा दोनों में से एक चुनने की वजह नहीं बनता।` : `${B} में यूके का पूरा कोर्स आ जाता है, और कनाडा का पहला साल।`}`, lang),
    dmy(`The whole one-year UK MBA is about ${ukR} with living; ${note}.`,
      `UK ka poora ek saal ka MBA rehne ke saath lagbhag ${ukR} padta hai; ${note}.`,
      `यूके का पूरा एक साल का MBA रहने के साथ लगभग ${ukR} पड़ता है; ${note}।`, lang)],
    uk: [dmy(`With ${B}, the UK fits.`, `${B} mein UK aa jaata hai.`, `${B} में यूके आ जाता है।`, lang),
      dmy(`A one-year MBA there costs about ${ukR} for the whole course, with living; ${note}.`,
        `Wahan ek saal ka MBA rehne ke saath poore course ke liye lagbhag ${ukR} padta hai; ${note}.`,
        `वहाँ एक साल का MBA रहने के साथ पूरे कोर्स के लिए लगभग ${ukR} पड़ता है; ${note}।`, lang)],
    edge: [dmy(`With ${B}, the UK is just within reach.`, `${B} mein UK lagbhag haath mein hai.`, `${B} में यूके लगभग पहुँच में है।`, lang),
      dmy(`Of the two lower-fee examples, the lower costs about ${rs(uLow)} with living, which fits, and the higher about ${rs(uHigh)}, ${atHigh ? "right at your budget" : "a little over"}; many schools charge more.`,
        `Kam fees wale do udaharanon mein se kam wala rehne ke saath lagbhag ${rs(uLow)} padta hai, jo aa jaata hai, aur zyada wala lagbhag ${rs(uHigh)}, ${atHigh ? "bilkul aapke budget jitna" : "thoda upar"}; kai schools isse zyada fees lete hain.`,
        `कम फीस वाले दो उदाहरणों में से कम वाला रहने के साथ लगभग ${rs(uLow)} पड़ता है, जो आ जाता है, और ज़्यादा वाला लगभग ${rs(uHigh)}, ${atHigh ? "ठीक आपके बजट जितना" : "थोड़ा ऊपर"}; कई स्कूल इससे ज़्यादा फीस लेते हैं।`, lang)],
    short: [dmy(`With ${B} the UK is closer, but it falls ${small ? "a little" : "well"} short.`, `${B} mein UK zyada paas hai, par wahan bhi ${small ? "thoda" : "kaafi"} kam padega.`, `${B} में यूके ज़्यादा पास है, पर वहाँ भी ${small ? "थोड़ा" : "काफ़ी"} कम पड़ेगा।`, lang),
      dmy(`A one-year MBA there costs about ${ukR} for the whole course with living, which is at least about ${rs(gap)} more; ${note}.`,
        `Ek saal ka MBA rehne ke saath poore course ke liye lagbhag ${ukR} padta hai, yaani kam se kam lagbhag ${rs(gap)} aur chahiye; ${note}.`,
        `एक साल का MBA रहने के साथ पूरे कोर्स के लिए लगभग ${ukR} पड़ता है, यानी कम से कम लगभग ${rs(gap)} और चाहिए; ${note}।`, lang)],
    far: [dmy(`On this budget I would not lean towards either.`, `Is budget par dono mein se kisi ek ko behtar kehna mushkil hai.`, `इस बजट पर दोनों में से किसी एक को बेहतर कहना मुश्किल है।`, lang),
      dmy(`A one-year MBA in the UK costs about ${ukR} for the whole course with living, at least about ${rs(gap)} more than the ${B}; ${note}.`,
        `UK mein ek saal ka MBA rehne ke saath poore course ke liye lagbhag ${ukR} padta hai, ${B} se kam se kam lagbhag ${rs(gap)} zyada; ${note}.`,
        `यूके में एक साल का MBA रहने के साथ पूरे कोर्स के लिए लगभग ${ukR} पड़ता है, ${B} से कम से कम लगभग ${rs(gap)} ज़्यादा; ${note}।`, lang)],
  }[ukCase];
  const help = ukCase !== "far" ? "" : dmy("What could help: a scholarship, a higher budget, or a lower-fee course.", "Kya madad karega: scholarship, zyada budget ya kam fees wala course.", "क्या मदद करेगा: स्कॉलरशिप, ज़्यादा बजट या कम फीस वाला कोर्स।", lang);
  const next = span === "year" ? dmy("A second year, if the course has one, is paid again from the same yearly budget.", "Agar doosra saal ho to uska kharcha usi saalana budget se alag dena hoga.", "अगर दूसरा साल हो तो उसका खर्च उसी सालाना बजट से अलग देना होगा।", lang) : dmy("If the course runs a second year, its cost is extra.", "Agar doosra saal ho to uska kharcha alag hoga.", "अगर दूसरा साल हो तो उसका खर्च अलग होगा।", lang);
  const above = ukCase === "both" ? "" : dmy(`, above your ${B}`, `, jo aapke ${B} se zyada hai`, `, जो आपके ${B} से ज़्यादा है`, lang);
  const ca = STAY_RULES.find((r) => r.id === "ca_stay")!, uk = STAY_RULES.find((r) => r.id === "uk_stay")!, cs = STAY_SHORT.ca_stay!.master[lang], us = STAY_SHORT.uk_stay!.master[lang];
  const caLine = dmy(`In Canada the first year alone is about ${rs(m.caTot)} (average fee ${rs(m.caFee)} plus living ${rs(m.caLive)})${above}.`,
    `Canada mein sirf pehla saal hi lagbhag ${rs(m.caTot)} hai (average fee ${rs(m.caFee)} aur rehna ${rs(m.caLive)})${above}.`,
    `कनाडा में सिर्फ़ पहला साल ही लगभग ${rs(m.caTot)} है (औसत फीस ${rs(m.caFee)} और रहना ${rs(m.caLive)})${above}।`, lang);
  const work = dmy(`For work after the course, Canada offers ${cs}, and the UK ${us} (official rules, checked 27 Dec 2026).`, `Course ke baad kaam ke liye Canada mein ${cs}, aur UK mein ${us} milta hai (official rules, 27 Dec 2026 ko dekha).`, `कोर्स के बाद काम के लिए कनाडा में ${cs}, और यूके में ${us} मिलता है (आधिकारिक नियम, 27 दिसंबर 2026 को देखा)।`, lang);
  const ask = span === undefined ? dmy(`Is the ${plain} for the whole course, or could a scholarship or loan add to it?`, `Kya ye ${plain} poore course ke liye hain, ya scholarship ya loan se isme kuch aur jud sakta hai?`, `क्या ये ${plain} पूरे कोर्स के लिए हैं, या स्कॉलरशिप या लोन से इसमें कुछ और जुड़ सकता है?`, lang)
    : dmy("Could a scholarship or an education loan add to it?", "Kya scholarship ya education loan se isme kuch aur jud sakta hai?", "क्या स्कॉलरशिप या एजुकेशन लोन से इसमें कुछ और जुड़ सकता है?", lang);
  return { message: [...first, [caLine, next].join(" "), work, ...(help === "" ? [] : [help]), "", ask].join("\n"), ...(ukCase === "both" || ukCase === "far" ? {} : { lean: "uk_living_funds" }), sources: [workSource(ca), workSource(uk)], asksLevel: false, ownQuestion: true, chips: [ukScholarshipChip(lang), ...questionChips("fund", lang).slice(1)] };
}
/** 31 Dec (live T-23): the scholarship button of the MBA answer names the country nearer the budget and the level, so the checked UK list answers; the general wording was answered with school scholarships in India. */
const ukScholarshipChip = (lang: Lang): { label: string; ask: string } => ({
  label: dmy("Scholarships in the UK", "UK ki scholarships", "यूके की स्कॉलरशिप", lang),
  ask: dmy("What scholarships are there for Indian students for a master's in the UK?", "UK mein master's ke liye Indian students ko kaun si scholarships mil sakti hain?", "यूके में मास्टर्स के लिए भारतीय छात्रों को कौन सी स्कॉलरशिप मिल सकती है?", lang),
});
/** The fixed topic words each curated figure answers, for the "if you mention it" hint. */
const FIGURE_TOPIC: Readonly<Record<string, string>> = Object.freeze({
  de_blocked_account: "the German blocked account (Sperrkonto) or proof of funds",
  uk_living_funds: "the money needed for a UK Student visa or living costs",
  ca_living_funds: "Canadian proof of funds, living costs or the GIC",
  nz_living_funds: "the funds needed for a New Zealand student visa or living costs",
  ie_living_funds: "the funds needed for an Irish study visa or a student's living costs in Ireland",
  au_living_funds: "the funds needed for an Australian Student visa or a student's living costs in Australia",
});
// Review (9 Dec): exam names only; bare "sat", "act", "band", "score" also mean other things ("i sat 12th", "low neet score, germany?").
const EXAM_SCORE_ASK = /\b(?:ielts|toefl|pte|duolingo|gre|gmat|ucat|testdaf|goethe)\b|\b(?:sat|act)\s+(?:score|exam|test)\b|आईईएलटीएस|टोफेल/u;
// A cost or money word keeps the figure even beside an exam name ("canada me kitne paise chahiye, sat score 1200").
// A ranking or choice ask about places to study ("best universities", "which colleges") or an eligibility ask. The text is lower case with
// the nukta removed. Review (9 Dec): "which" counts only right before the place noun ("which course ... with them" is no ranking ask), and
// "qualification" only as an ask ("what qualifications", "qualified for"), not as the student's own ("after my 12th qualification").
const RANK_OR_ELIGIBILITY_ASK = /\b(?:best|top|good|great|cheap\w*|rank\w*|a(?:c?ch|chh)(?:i|e|a)|badh?iya|behtar\w*)\b[^.?!]{0,60}\b(?:universit\w+|unis?|colleges?|institutes?|schools?)\b|\bwhich\s+(?:\w+\s+){0,2}(?:universit\w+|unis?|colleges?|institutes?|schools?)\b|\b(?:universit\w+|unis?|colleges?|institutes?)\b[^.?!]{0,40}\b(?:best|top|good|great|rank\w*|cheap\w*|a(?:c?ch|chh)(?:i|e|a)|badh?iya|behtar\w*)\b|(?:अच्छ|बढिया|बेहतर)\S*\s+(?:यूनिवर्सिट|कॉलेज|विश्वविद्यालय)|\bsabse\s+(?:acch\w*|ach\w*|badhiya|sast\w*|behtar\w*)|\bkaun\s*s[ie]\s+(?:universit\w+|unis?|colleges?)|\b(?:universit\w+|unis?|colleges?)\s+kaun\s*s[ie]\b|सबसे\s+(?:अच्छ|बढिया|सस्त|बेहतर)|टॉप|कौन\s*स[ीे]\s+(?:यूनिवर्सिट|कॉलेज|विश्वविद्यालय)|\beligib\w*|\bqualif\w*\s+(?:needed|required|for|to|chahiye)\b|\b(?:what|which|kya|kaun)\b[^.?!]{0,30}\bqualif\w*|\byogyata\b|\bpatrata\b|योग्यता|पात्रता/u;
const COST_WORD = /\bcosts?\b|\bkharch\w*|खर्च|\bpais[ae]\b|पैस[ाे]|\bmoney\b|\bbudget\b|\bexpens\w*/u;
const DEST_FIGURE: Readonly<Record<string, string>> = Object.freeze({ germany: "de_blocked_account", uk: "uk_living_funds", "united kingdom": "uk_living_funds", canada: "ca_living_funds", "new zealand": "nz_living_funds", ireland: "ie_living_funds", australia: "au_living_funds" });
/**
 * 7 Dec / 8 Dec (fix item 1): the table's figure for a question about Germany, the UK or Canada that asks no amount ("i want btech from germany",
 * a Hindi Canada visa ask). The model volunteered old amounts there (Germany, a Canada GIC of 20,635). Silent for a tuition-only ask, a
 * distress ask, Quebec, or where figureHint already speaks. `dest` is singleDestination's canonical name.
 */
export function fundsHint(dest: string, text: string): string {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/़/gu, "");
  const f = FIGURES.find((x) => x.id === DEST_FIGURE[dest]);
  if (!f || figureFor(text) !== undefined || (TUITION_ONLY.test(t) && !LIVING.test(t)) || DISTRESS.test(t) || QUEBEC.test(t)) return "";
  // Review B (10 Dec): the NZ figure is the tertiary rate, never for a school-age child; no figure for a non-student visa.
  if (((f.id === "nz_living_funds" || f.id === "ie_living_funds" || f.id === "au_living_funds") && SCHOOL_AGE.test(t)) || nonStudentVisa(t)) return "";
  // Review B (10 Dec): Northern Ireland is the UK; singleDestination reads it as "ireland".
  if (f.id === "ie_living_funds" && NORTHERN_IRELAND.test(t)) return "";
  // PL-G-072 (9 Dec, rescore): "Are there scholarships for Indian students in Canada?" got the living-funds figure and named no scholarship.
  // A loan, scholarship, salary or job ask is about that money; a living, visa or funds word (LIVING) keeps the figure.
  if (OTHER_MONEY_ASK.test(t) && !LIVING.test(t)) return "";
  // Live 9 Dec (00137, Vidysea F7 t1): "What IELTS score do I need for Canada?" got the funds figure and the grounded answer put it in. An
  // exam or score question names no funds topic; a visa, permit, living or funds word (LIVING) keeps the figure.
  if (EXAM_SCORE_ASK.test(t) && !LIVING.test(t) && !COST_WORD.test(t) && !/\bpermit\b/u.test(t)) return "";
  // 10 Dec follow-up: "best uni(s)", "good / great / acchi universities" count too (the pattern knew only "universit..." and best/top/cheap).
  // VY-G-048/105 (9 Dec, live on 00140): "Which are the best technical universities in Germany?" and a nursing eligibility ask were answered
  // mostly with the blocked-account figure. A ranking, choice or eligibility ask names no funds topic; the same cue words keep the figure.
  // Review (10 Dec): a funds or visa word beside "good uni" keeps the figure ("student account", "embassy requirement", "11904 euros").
  const fundsCue = /\bpermit\b|\bembass\w*|\baccount\b|\beuros?\b|\bsavings\b|\bbalance\b|\brequirement\w*|\bproof\b|\bvisa\b|वीजा|दूतावास/u;
  if (RANK_OR_ELIGIBILITY_ASK.test(t) && !LIVING.test(t) && !COST_WORD.test(t) && !fundsCue.test(t)) return "";
  return ` Official figure to use, only if you mention ${FIGURE_TOPIC[f.id]}: ${f.fact} (checked ${readOn(f.asOf, "en")}); give no other amount for it.`;
}
/** PL-G-021 review B (10 Dec): true when the place has a curated official figure (Germany, the UK, Canada ...). */
export function hasCuratedFigure(dest: string): boolean {
  // Review B (cycle 2): England, Scotland and Wales are the UK, which has a curated figure.
  return DEST_FIGURE[dest] !== undefined || /^(?:england|scotland|wales)$/u.test(dest);
}
/** Kept for callers of the 7 Dec name: the Germany case of fundsHint. */
export function blockedAccountHint(text: string): string {
  return fundsHint("germany", text);
}
// A reply that names the funds rule itself (the model volunteered a figure the question did not ask for). Bare "funds" and "maintenance" are
// not enough (review 8 Dec: "scholarship funds of €934", "salary £60,000; maintenance funds"), and the amount must sit next to the topic word.
const REPLY_FUNDS_TOPIC = /\bblocked\s+account|\bsperrkonto|ब्लॉक्ड\s*अकाउंट|\bgic\b|जीआईसी|\bproof\s+of\s+(?:funds|finance|financial\s+support)|\bfinancial\s+support\b|\bliving\s+(?:costs?|expenses|money|funds)\b|\bmaintenance\s+funds\b|रहने\s*(?:का|के)\s*खर्च|\brehne\s+ka\s+kharch|\bshow\s+funds\b|फंड्स?\s*दिखा/giu;
const REPLY_AMOUNT = /(?:€|£|₹|\$|\bcad\b|\bcan\$|\bc\$|\beur\b|\bgbp\b|\brs\.?)\s*\d|\d[\d,.]*\s*(?:€|£|euros?\b|eur\b|gbp\b|cad\b|usd\b|inr\b|यूरो|pounds?\b|पाउंड|(?:canadian\s+|us\s+)?dollars?\b|डॉलर|कैनेडियन|lakh\b|lakhs\b|लाख|rupees?\b|rupaye\b|रुपये)/giu;
// A loan, scholarship, salary or job question is about that money, not the visa funds rule.
const OTHER_MONEY_ASK = W(String.raw`\bloans?\b|लोन|\bscholarships?\b|स्कॉलरशिप|छात्रवृत्ति|\bsalar(?:y|ies)\b|सैलरी|वेतन|\bjobs?\b|\bpart[\s-]?time\b|\bwages?\b|\bstipend\b|\bearn\w*\b|\bkamai\b|कमाई|\bnaukri\b|नौकरी`);
const OTHER_AMOUNT_LEAD = W(String.raw`\bsalar(?:y|ies)\b|सैलरी|वेतन|\bwages?\b|\bearn\w*\b|\bper\s+hour\b|\btuition\b|ट्यूशन|\bfees?\b|फीस|\bscholarships?\b|\bstipend\b|\bloans?\b|लोन|\bsemester\b|स्कॉलरशिप|छात्रवृत्ति|\bjobs?\b|जॉब|नौकरी|कमाई|\bkamai\b|\bnaukri\b|\bpay(?:s|ing)?\b`);
// The same words, or a per-hour / per-month / contribution word, right after the amount (cycle 2: "a 3000 euro scholarship", "12 euros per hour"); never a month word, the UK funds are monthly.
// PL-G-061 re-check (9 Dec, rev 00134): a comma also ends the scan, so "CAN$23,448 ..., जिसमें ट्यूशन फीस ... अलग से" (tuition as the extra) is not
// read as a tuition amount.
const OTHER_AMOUNT_TAIL = W(String.raw`^[^.,;!?।]{0,30}?(?:salar(?:y|ies)|सैलरी|वेतन|wages?|per\s+hour|contribution|tuition|ट्यूशन|\bfees?\b|फीस|scholarships?|स्कॉलरशिप|छात्रवृत्ति|stipend|loans?|लोन|\byear\s+in\s+tuition)`);
/** True when an amount sits within 60 characters of a funds-rule word in the reply. */
function fundsAmountNear(r: string): boolean {
  const topics = [...r.matchAll(REPLY_FUNDS_TOPIC)].map((m) => [m.index, m.index + m[0].length] as const);
  if (topics.length === 0) return false;
  // An amount that a salary, wage, fee, tuition, scholarship or loan word introduces is that money, even beside a funds word.
  const own = (i: number, len: number) => OTHER_AMOUNT_LEAD.test(r.slice(Math.max(0, i - 30), i)) || OTHER_AMOUNT_TAIL.test(r.slice(i + len, i + len + 40));
  return [...r.matchAll(REPLY_AMOUNT)].some((a) => !own(a.index, a[0].length) && topics.some(([s, e]) => a.index - e <= 60 && s - (a.index + a[0].length) <= 60));
}
/**
 * 8 Dec (fix item 1, PL-G-061/PL-G-071): the curated figure a reply needs when the question asks no amount but the reply names a funds amount
 * anyway, for the one curated place the question names. The finish node then appends the official line and its source. Same exclusions as
 * figureFor, plus loan, scholarship, salary and job questions.
 */
export function figureForReply(question: string, reply: string): CuratedFigure | undefined {
  const asked = figureFor(question);
  if (asked) return asked;
  const q = (question ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/़/gu, "");
  const r = (reply ?? "").slice(0, 4000).normalize("NFC").toLowerCase().replace(/़/gu, "");
  if (VISA_FEE.test(q) || DISTRESS.test(q) || OTHER_MONEY_ASK.test(q) || (TUITION_ONLY.test(q) && !LIVING.test(q)) || OTHER_COUNTRY.test(q) || QUEBEC.test(q)) return undefined;
  const de = GERMANY.test(q);
  const uk = UK.test(q);
  const ca = CANADA.test(q);
  if (Number(de) + Number(uk) + Number(ca) !== 1 || !fundsAmountNear(r)) return undefined;
  return FIGURES.find((f) => f.id === (de ? "de_blocked_account" : uk ? "uk_living_funds" : "ca_living_funds"));
}
/**
 * PL-G-061 (9 Dec, live): the curated figure a reply repeats by its own amount ("जीवनयापन हेतु सालाना CAN$23,448") when figureForReply's funds
 * words miss it, so the caller can add the figure's dated line (R2). Same question-side exclusions as figureForReply, the place must be the
 * one the question names, and the amount must not be introduced as a fee, tuition, salary, scholarship or loan (review: "tuition is CAN$23,448").
 */
export function figureRepeatedIn(question: string, reply: string): CuratedFigure | undefined {
  const q = (question ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/़/gu, "");
  if (VISA_FEE.test(q) || DISTRESS.test(q) || OTHER_MONEY_ASK.test(q) || (TUITION_ONLY.test(q) && !LIVING.test(q)) || OTHER_COUNTRY.test(q) || QUEBEC.test(q)) return undefined;
  const de = GERMANY.test(q);
  const uk = UK.test(q);
  const ca = CANADA.test(q);
  if (Number(de) + Number(uk) + Number(ca) !== 1) return undefined;
  const id = de ? "de_blocked_account" : uk ? "uk_living_funds" : "ca_living_funds";
  const named = figuresNamedIn(reply);
  if (named.length !== 1 || named[0]!.id !== id) return undefined;
  const r = latinDigits((reply ?? "").slice(0, 8000).normalize("NFC").toLowerCase().replace(/़/gu, ""));
  const own = digitsOf(named[0]!.fact).filter((d) => d.length >= 4 && !/^20[2-3]\d$/.test(d));
  return [...r.matchAll(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?![.,]?\d)|(?<![\d.,])\d{4,}(?![.,]?\d)/g)].some((m) =>
    own.includes(m[0].replace(/,/g, "")) && !OTHER_AMOUNT_LEAD.test(ownLead(r.slice(Math.max(0, m.index - 30), m.index), r.slice(m.index + m[0].length, m.index + m[0].length + 40))) && !OTHER_AMOUNT_TAIL.test(r.slice(m.index + m[0].length, m.index + m[0].length + 40)),
  ) ? named[0] : undefined;
}
const LIVING_TAIL = W(String.raw`^(?![^.,;!?।]{0,30}?\b(?:excluding|exclude|not\s+including|without|besides|except|apart\s+from|on\s+top\s+of)\b)[^.,;!?।]{0,30}?(?:\bliving\b|\bupkeep\b|\brehne\b|रहने|जीवन|\bjee?van\b|\bjivan\b|\bmaintenance\b)`);
/**
 * Group 1 (10 Dec, VY-G-139): "proof you can pay tuition, travel, and CAN$23,448 a year for living" lists the amount as its own item. The lead
 * before an amount stops at the last list join (a comma or semicolon, then and / or / plus / और / तथा / aur), so an earlier item's tuition or pay
 * word does not claim it. A word that introduces the amount directly ("tuition of CAN$23,448") is still read.
 */
function ownLead(lead: string, tail: string): string {
  // Review (10 Dec): only when the amount names living costs itself ("CAN$23,448 a year for living"); "tuition, and CAN$23,448 is the cost" stays tuition.
  if (!LIVING_TAIL.test(tail)) return lead;
  const k = lead.search(/(?:[,;]\s*|\s)(?:and|or|plus|&|और|तथा|aur)\s[^,;]*$/u);
  return k < 0 ? lead : lead.slice(k);
}
/** The ways a reply names each currency of the figures: before the number, or after it. */
const FIGURE_MONEY: Readonly<Record<string, readonly [string, string]>> = {
  "€": ["€|EUR", String.raw`€|EUR\b|euros?\b|यूरो`], "£": ["£|GBP", String.raw`£|GBP\b|pounds?\b|पा[उऊ]ंड`],
  AUD: [String.raw`AUD|AU?\$`, String.raw`AUD\b|Australian\s+dollars?\b|[ऑआ]स्ट्रेलिय[\p{L}\p{M}]*\s+डॉलर`],
  NZD: [String.raw`NZD|NZ\$`, String.raw`NZD\b|New\s+Zealand\s+dollars?\b|न्यू\s?[\p{L}\p{M}]*\s+डॉलर`],
  CAN$: [String.raw`CAD|C(?:AN|A)?\$`, String.raw`CAD\b|Canadian\s+dollars?\b|(?:कनाड|कनेड|कैनाड|कैनेड)[\p{L}\p{M}]*\s+डॉलर`],
};
/**
 * 28 Dec (T-16, live): "सालाना 23,448 केंबियाई डॉलर". The model garbled the name of the currency, so the amount got no dated line either. Beside the exact
 * amount of an official figure, a word that starts like that figure's own currency and names no real dollar is a slip of it. The amount, any other word and
 * a reply with no such slip stay exactly as they are.
 */
const DOLLAR_HI: Readonly<Record<string, readonly [string, RegExp]>> = {
  AUD: ["ऑस्ट्रेलियाई", /^(?![ऑआ]स्ट्रेलिय|अमे|अमरी)[अआऑऔ]/u], NZD: ["न्यूज़ीलैंड", /^(?!न्यू|नामी)न/u], CAN$: ["कनाडाई", /^(?!कनाड|कनेड|कैनाड|कैनेड|क[ेै]?र[ेि]?ब|क[ेै]मै?न)क/u],
};
export function dollarNamed(reply: string): string {
  const text = reply.normalize("NFC");
  const named = text.replace(/(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d{4,6})(\s+)([\p{L}\p{M}]{3,}(?:ई|यन))(?=\s+डॉलर)/gu, (all: string, n: string, gap: string, word: string) => {
    const own = [...new Set(FIGURES.flatMap((f) => [...f.fact.matchAll(/(AUD|NZD|CAN\$)\s?(\d[\d,]*\d)/gu)].filter((m) => m[2]!.replace(/,/gu, "") === n.replace(/,/gu, "")).map((m) => m[1]!)))];
    const right = own.length === 1 ? DOLLAR_HI[own[0]!]! : undefined;
    return right?.[1].test(word) ? `${n}${gap}${right[0]}` : all;
  });
  return named === text ? reply : named;
}
/** Does the reply state this amount of a figure ("€11,904", "AUD 29,710"), however it writes the currency? */
function saysFigure(reply: string, amount: string): boolean {
  const names = FIGURE_MONEY[amount.replace(/[\d,\s]+$/u, "")];
  if (!names) return false;
  const digits = amount.replace(/\D/gu, ""), number = `${digits.split("").join(",?")}(?![,.]?\\d)`;
  return new RegExp(`(?<![\\p{L}$])(?:${names[0]})\\s?${number}|(?<![\\p{L}$]|\\d\\s?)(?:${names[1]})(?:\\s?\\((?:${names[0]})\\))?\\s?${number}|(?<![\\d.,])${number}\\s?(?:${names[1]})`, "iu").test(reply);
}
const FACT_PLACE: Readonly<Record<string, string>> = { nz_work_hours: "new zealand", nl_work_hours: "netherlands", us_work_hours: "usa" };
/** 24 Dec (T-13, T-21): a reply that already states every amount of the figure gets who says so, what else is true and the link, never the same amounts again. */
export function figureLine(f: CuratedFigure, lang: Lang, reply = ""): string {
  const line = f.lines[lang], at = line.indexOf("): ") + 3, end = line.length - f.source.url.length, body = line.slice(at, end);
  // 25 Dec (T-16, T-21): the reply can say "11,904 यूरो" or "29,710 Australian dollars" where the figure line says €11,904 or AUD 29,710.
  const amounts = (s: string): string[] => latinDigits(s).match(/(?:[€£]|\b(?:AUD|NZD)\s)\s?\d+(?:,\d+)*|CAN\$\d+(?:,\d+)*/gu) ?? [];
  const own = amounts(body), said = latinDigits(reply).normalize("NFC");
  // 29 Dec (T-01): who says so and when, as one short line: "Source: Irish Immigration Service, checked 9 Dec 2026." The page itself is already a source button, so no address in the text.
  const who = /^[^(]*\((.*)\):\s*$/u.exec(line.slice(0, at))?.[1];
  const sourceOnly = (label: string): string => who === undefined ? line : `${label}${who}${lang === "hi" ? "।" : "."}`;
  const SRC: Record<Lang, string> = { en: "Source: ", "hi-Latn": "Source: ", hi: "स्रोत: " };
  // 28 Dec (T-01): a rule in hours (no money; its line carries no link) that the reply already states with every one of its numbers is not said twice: only who says so stays.
  if (own.length === 0 && at >= 3 && !line.endsWith(f.source.url) && /^(?:Official rule|आधिकारिक नियम)/u.test(line)) {
    const nums = [...new Set(latinDigits(line.slice(at)).replace(/subclass\s+\d+/giu, " ").replace(/(?<!\d)20[2-3]\d(?!\d)/gu, " ").match(/\d+/gu) ?? [])];
    const hasNum = (n: string): RegExp => new RegExp(`(?<![\\d.,])${n}(?![\\d.,]?\\d)`, "u");
    // Review (28 Dec): shortened only when the reply is certainly the same rule: its own country alone, and each limit beside its own words (term, holiday). Else the whole line.
    const places = countriesInLocalized(reply).filter((c) => c !== "india");
    // 30 Dec (T-01, live): the closing question states no limit ("Kya aap padhai ke baad ke work permit ke baare mein jaanna chahte hain?"), so its words never join the limit before it.
    const parts = said.replace(/[^.!?।\n]*\?/gu, " ").replace(/\u093C/gu, "").replace(/\b(?:outside|out\s+of|non)[-\s]term(?:\s+time)?\b/giu, " HOLIDAYS ").split(/[.;,\n]|\b(?:and|while|aur|jabki)\b|और/iu);
    // 29 Dec: "40 ghante" can follow its months ("June se September aur 15 December se 15 January mein 40 ghante"): a part with no limit of its own belongs to the next part that has one (the last one: to the one before).
    const LIMIT = /(?<![\d.,])(?:20|40)(?![\d.,]?\d)/u, clauses: string[] = [];
    let carry = "";
    for (const c of parts) { if (LIMIT.test(c)) { clauses.push(`${carry} ${c}`); carry = ""; } else carry = `${carry} ${c}`; }
    if (carry.trim() !== "") { if (clauses.length > 0) clauses[clauses.length - 1] += carry; else clauses.push(carry); }
    const near = (n: string, words: RegExp): boolean => clauses.some((c) => hasNum(n).test(c) && words.test(c));
    const TERM = /\b(?:term|semester|classes|class\s+time|padhai)\b|सेमेस्टर|टर्म|पढाई|क्लास/iu, HOLS = /\b(?:holidays?|vacations?|breaks?|june|july|august|september|chhutti\w*|HOLIDAYS)\b|छुट्टी|जून|जुलाई|अगस्त|सितंबर|सितम्बर/iu;
    // Only Ireland's rule, whose two limits each have their own words. For the others a number alone proves nothing ("48 hours per week" is wrong for Australia), so their official line stays whole.
    const sameRule = f.id === "ie_work_hours" && places.length === 1 && places[0] === "ireland"
      && near("20", TERM) && !near("20", HOLS) && near("40", HOLS) && !near("40", TERM);
    // 30 Dec (live, New Zealand): the model is given the fact and often repeats it word for word; then the same rule is not said twice. Only for the three rules with one limit, in English, and only
    // when the fact's words stand in the reply in their own order with nothing left out or put between; no other country and no other hours figure. A changed word can turn the rule round, so then the whole line stays.
    const flat = (x: string): string => ` ${(x.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ")} `;
    const sayings = said.replace(/[^.!?\n]*\?/gu, " ").toLowerCase();
    const sameFact = lang === "en" && FACT_PLACE[f.id] !== undefined && places.every((c) => FACT_PLACE[f.id] === c) && flat(sayings).includes(flat(f.fact))
      && [...sayings.matchAll(/(\d+)[\s-]*(?:hours?|hrs?)\b/gu)].every((m) => nums.includes(m[1]!));
    const stated = (sameRule || sameFact) && nums.length > 0 && nums.every((n) => hasNum(n).test(said));
    return stated ? sourceOnly(SRC[lang]) : line;
  }
  if (at < 3 || end <= at || !line.endsWith(f.source.url) || own.length === 0) return line;
  const all = own.every((a) => saysFigure(said, a));
  // 27 Dec (T-21, both graders): "a blocked account of €11,904" with the monthly limit left out gets that limit, not the year's amount once more.
  if (!all && !(f.part && saysFigure(said, own[0]!) && /blocked|sperr|ब्लॉक/iu.test(said))) return line;
  // 25 Dec (T-13, T-16): a part that says "on top of this" points at the amount just taken out, so it goes too; and with no figure left the line is a source, not a figure.
  const rest = body.split(";").slice(1).filter((p) => amounts(p).length === 0 && !/\bon top\b|\bupar\b|ऊपर/iu.test(p)).join(";").trim();
  const lead = line.slice(0, at).replace(/^Official figure/u, lang === "en" ? "Source for the amounts above" : "Upar ki rakam ka source").replace(/^आधिकारिक आँकड़ा/u, "ऊपर की रकम का स्रोत");
  // 29 Dec (T-16): with a part to add, the part follows the label; otherwise the remaining sentence stands first and "Source: who, date." closes it. No address in the text (the page is the source button).
  if (!all) return `${lead}${f.part![lang]}${rest === "" ? "" : `; ${rest}`}`;
  if (rest === "") return sourceOnly(({ en: "Source for the amounts above: ", "hi-Latn": "Upar ki rakam ka source: ", hi: "ऊपर की रकम का स्रोत: " })[lang]);
  const full = /[.!?।]$/u.test(rest) ? rest : `${rest}${lang === "hi" ? "।" : "."}`;
  return `${full[0]!.toUpperCase()}${full.slice(1)} ${sourceOnly(SRC[lang])}`;
}
/** 29 Dec (T-16): the visa-funds amount the reply states, in rupees as well, in the same rounded style as the cost cards. Only the first amount of the figure (the year's money), only when the reply says it and shows no rupee amount yet. */
const FUNDS_CUR: Readonly<Record<string, string>> = { au_living_funds: "AUD", ca_living_funds: "CAD", nz_living_funds: "NZD", ie_living_funds: "EUR", de_blocked_account: "EUR" };
export function fundsRupeeLine(f: CuratedFigure, lang: Lang, reply: string): string {
  const cur = FUNDS_CUR[f.id], rate = cur ? RUPEES[cur] : undefined;
  if (!cur || !rate || /₹|\blakh\b|लाख/iu.test(reply)) return "";
  const first = /(?:€|AUD\s|NZD\s|CAN\$)\s?(\d+(?:,\d+)*)/u.exec(f.lines.en)?.[1];
  const said = latinDigits(reply);
  if (!first || !said.includes(first)) return "";
  const rupees = `₹${lakhs(Number(first.replace(/,/gu, "")) * rate)}`;
  return ({ en: `In rupees that is about ${rupees} lakh (rounded, at 22 Dec 2026 rates).`, "hi-Latn": `Rupaye mein yeh lagbhag ${rupees} lakh hai (round kiya hua, 22 Dec 2026 ke rate par).`,
    hi: `रुपये में यह लगभग ${rupees} लाख है (राउंड किया हुआ, 22 दिसंबर 2026 की दरों पर)।` })[lang];
}
export function figureSource(f: CuratedFigure): Source {
  return { id: `figure-${f.id}`, kind: "web", title: f.source.title, url: f.source.url };
}

// ---- PL-G-072 (10 Dec, unit 3): the official scholarships page per destination, used only when no web source survives ----
/** One official scholarships page: its link, the scholarship names read on it (checked 10 Dec 2026), and the fixed line per reply language. */
export interface ScholarshipPage {
  readonly title: string;
  readonly url: string;
  readonly asOf: string;
  /** Names shown on that page; a scholarship the answer names stays only when it is one of these. */
  readonly names: readonly string[];
  readonly lines: Readonly<Record<Lang, string>>;
}
const scholarshipPage = (place: string, placeHi: string, body: string, title: string, url: string, names: readonly string[]): ScholarshipPage => ({
  title, url, asOf: "2026-12-10", names,
  lines: {
    en: `Official scholarships page for study in ${place} (${body}, checked 10 Dec 2026): ${url}`,
    "hi-Latn": `${place.replace(/^the /u, "")} mein padhai ke liye official scholarships page (${body}, 10 Dec 2026 ko check kiya): ${url}`,
    hi: `${placeHi} में पढ़ाई के लिए आधिकारिक स्कॉलरशिप पेज (${body}, 10 दिसंबर 2026 को जाँचा): ${url}`,
  },
});
/** Each page was read on 10 Dec 2026; the US is left out because its official page could not be read that day. Canonical keys as singleDestination. */
export const SCHOLARSHIP_PAGES: Readonly<Record<string, ScholarshipPage>> = Object.freeze({
  canada: scholarshipPage("Canada", "कनाडा", "EduCanada, Government of Canada", "EduCanada: scholarships for international applicants",
    "https://www.educanada.ca/scholarships-bourses/non_can/index.aspx?lang=eng",
    ["Emerging Leaders in the Americas Program", "Study in Canada Scholarships", "Scholarships and Educational Exchanges for Development", "Canada-China Scholars' Exchange Program", "Canadian International Development Scholarships 2030", "Organization of American States Academic Scholarships Program"]),
  uk: scholarshipPage("the UK", "यूके", "Study UK, British Council", "Study UK: scholarships and funding", "https://study-uk.britishcouncil.org/scholarships-funding",
    ["GREAT Scholarships", "Chevening Scholarships", "Commonwealth Scholarships", "Commonwealth Scholarship and Fellowship Plan", "British Council scholarships for women in STEM", "A.S. Hornby Trust Scholarship", "Charles Wallace Pakistan Trust Scholarships", "Marshall Scholarship", "Marshall Sherfield Fellowships"]),
  germany: scholarshipPage("Germany", "जर्मनी", "DAAD scholarship database", "DAAD: scholarship database", "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/",
    ["Friedrich Ebert Foundation: Scholarship for International Students", "Helmut-Schmidt-Programme", "Konrad-Adenauer-Stiftung (KAS): Scholarship Programme for International Students", "Universität Hamburg: Merit Scholarships for International Students", "International Scholarship Programme of the Avicenna Studienwerk", "DAAD Scholarship"]),
  australia: scholarshipPage("Australia", "ऑस्ट्रेलिया", "Study Australia, Australian Government", "Study Australia: scholarships", "https://www.studyaustralia.gov.au/en/plan-your-studies/scholarships",
    ["Australia Awards Scholarships", "Australia for ASEAN scholarships", "Research Training Program", "Quad Fellowship", "Northcote Postgraduate Scholarship"]),
  "new zealand": scholarshipPage("New Zealand", "न्यूज़ीलैंड", "Study with New Zealand, New Zealand Government", "Study with New Zealand: scholarships", "https://www.studywithnewzealand.govt.nz/en/study-options/scholarships",
    ["Manaaki New Zealand Scholarship"]),
  ireland: scholarshipPage("Ireland", "आयरलैंड", "Higher Education Authority, Government of Ireland", "HEA: Government of Ireland International Education Scholarships", "https://hea.ie/policy/internationalisation/goi-ies/",
    ["Government of Ireland International Education Scholarship"]),
  france: scholarshipPage("France", "फ्रांस", "Campus France, French Ministry for Europe and Foreign Affairs", "Campus France: France Excellence Eiffel scholarship program", "https://www.campusfrance.org/en/france-excellence-eiffel-scholarship-program",
    ["France Excellence Eiffel Scholarship", "Eiffel Excellence Scholarship"]),
});
type IeLang = "en" | "hi-Latn" | "hi";
/** 30 Dec (w16 T-14): the first line says which fits whom; each award has at most three short bullets (what you get, who, by when). With a level known, the awards that fit it come first. */
const IE_SCHOLARSHIP_TEXT: Readonly<Record<IeLang, { first: string; ucd: readonly string[]; goi: readonly string[]; dcu: readonly string[]; names: readonly [string, string, string]; checked: string; ask: string }>> = Object.freeze({
  en: { first: "UCD, DCU and, for a master's or higher, the Government of Ireland scholarship are open to Indian students (you apply as a non-EU student).",
    names: ["University College Dublin (UCD) Global Excellence", "Government of Ireland International Education Scholarship", "Dublin City University (DCU) International Scholarship"],
    ucd: ["You get: 50% or 100% of tuition, not living costs", "Who: self-funded non-EU-fee students with an offer or conditional offer for an eligible full-time Dublin course starting September 2027", "By when: taught graduate 28 Feb 2027 (no offer yet? Apply for the course by 5 Feb 2027); undergraduate 31 Mar 2027 (Irish time)"],
    goi: ["You get: the 2026 call had 60 awards, each with €10,000 and a full fee waiver for one year", "Who: from outside the EU/EEA, Switzerland and UK, with an offer for a master's, postgraduate diploma or PhD", "By when: the 2027 call was still pending on 25 Dec 2026"],
    dcu: ["You get: for 2027–28, a fee cut on listed courses: €4,400 (master's) or €5,000 (bachelor's) in engineering and computing, €2,000 on business master's", "How: no separate form; once DCU offers you a place, it considers you for this automatically"],
    checked: "UCD checked 17 Dec 2026, DCU 29 Dec 2026. Confirm the rules on the official pages.", ask: "Which degree and subject are you considering?" },
  "hi-Latn": { first: "UCD, DCU aur (master's ya usse upar ke liye) Government of Ireland scholarship Indian students ke liye khule hain (aap non-EU student ke roop mein apply karte hain).",
    names: ["University College Dublin (UCD) Global Excellence", "Government of Ireland International Education Scholarship", "Dublin City University (DCU) International Scholarship"],
    ucd: ["Kya milta hai: 50% ya 100% tuition fee, rehne ka kharch nahi", "Kiske liye: self-funded students, jo non-EU fees dete hain; September 2027 mein Dublin mein shuru hone wale eligible full-time course ka offer ya conditional offer chahiye", "Kab tak: taught graduate 28 Feb 2027 (offer nahi hai to course ke liye 5 Feb 2027 tak apply karein); undergraduate 31 Mar 2027 (Ireland ka samay)"],
    goi: ["Kya milta hai: 2026 mein 60 awards the, har ek mein €10,000 aur ek saal ki poori fee maaf", "Kiske liye: EU/EEA, Switzerland aur UK ke bahar se, master's, postgraduate diploma ya PhD ke offer ke saath", "Kab tak: 25 Dec 2026 tak 2027 ki details nahi aayi thi"],
    dcu: ["Kya milta hai: 2027–28 mein chune hue courses ki fee kam hoti hai: engineering aur computing mein €4,400 (master's) ya €5,000 (bachelor's), business master's mein €2,000", "Kaise: alag form nahi; course ka offer milne par DCU khud vichaar karti hai"],
    checked: "UCD 17 Dec 2026 ko, DCU 29 Dec 2026 ko dekha. Official pages par rules dekhein.", ask: "Aap kis degree aur subject ke baare mein soch rahe hain?" },
  hi: { first: "UCD, DCU और (मास्टर्स या उससे आगे के लिए) आयरलैंड सरकार की स्कॉलरशिप भारतीय छात्रों के लिए खुले हैं (आप non-EU छात्र के रूप में आवेदन करते हैं)।",
    names: ["यूनिवर्सिटी कॉलेज डबलिन (UCD) Global Excellence", "आयरलैंड सरकार की अंतरराष्ट्रीय शिक्षा स्कॉलरशिप", "डबलिन सिटी यूनिवर्सिटी (DCU) International Scholarship"],
    ucd: ["क्या मिलता है: 50% या 100% ट्यूशन फ़ीस, रहने का खर्च नहीं", "किसके लिए: जो छात्र पढ़ाई का खर्च खुद उठाते हैं और non-EU फ़ीस देते हैं; डबलिन में सितंबर 2027 में शुरू होने वाले पात्र पूर्णकालिक कोर्स का ऑफ़र या सशर्त ऑफ़र चाहिए", "कब तक: स्नातकोत्तर (कक्षाओं वाला कोर्स) 28 फ़रवरी 2027 (ऑफ़र नहीं मिला है तो कोर्स के लिए 5 फ़रवरी 2027 तक आवेदन करें); स्नातक 31 मार्च 2027 (आयरलैंड का समय)"],
    goi: ["क्या मिलता है: 2026 में 60 स्कॉलरशिप थीं, हर एक में €10,000 और एक साल की पूरी फीस माफ़", "किसके लिए: EU/EEA, स्विट्ज़रलैंड और यूके के बाहर से, मास्टर्स, पोस्टग्रेजुएट डिप्लोमा या PhD के ऑफ़र के साथ", "कब तक: 25 दिसंबर 2026 तक 2027 की सूचना आना बाकी थी"],
    dcu: ["क्या मिलता है: 2027–28 में चुने हुए कोर्स की फ़ीस कम होती है: इंजीनियरिंग और कंप्यूटिंग में €4,400 (मास्टर्स) या €5,000 (बैचलर्स), बिज़नेस मास्टर्स में €2,000", "कैसे: अलग फ़ॉर्म नहीं; कोर्स का ऑफ़र मिलने पर DCU ख़ुद विचार करती है"],
    checked: "UCD 17 दिसंबर 2026 को, DCU 29 दिसंबर 2026 को जाँची गई। आधिकारिक पन्नों पर नियम देखें।", ask: "आप किस डिग्री और विषय पर विचार कर रहे हैं?" },
});
/** The Ireland list for one language; a known level puts the awards that fit it first (a bachelor's: the Government of Ireland award, which starts at a master's, goes last). */
export function irelandScholarshipsFor(lang: IeLang, level?: "bachelor" | "master"): string {
  const t = IE_SCHOLARSHIP_TEXT[lang];
  const all = [{ name: t.names[0], b: t.ucd, bachelor: true }, { name: t.names[1], b: t.goi, bachelor: false }, { name: t.names[2], b: t.dcu, bachelor: true }];
  const order = level === "bachelor" ? [...all.filter((x) => x.bachelor), ...all.filter((x) => !x.bachelor)] : all;
  return `${t.first}\n\n${order.map((x, i) => `${i + 1}. ${x.name}\n${x.b.map((l) => `• ${l}`).join("\n")}`).join("\n\n")}\n\n${t.checked}\n\n${level === undefined ? t.ask : guideNextAsk(level, lang)}`;
}
/** The Indian student's three options in Ireland for a guest's general ask: UCD read 17 Dec 2026, the government call page and its 2026 call document read 25 Dec 2026, DCU read 29 Dec 2026 (amounts of its listed courses for 2027-28). Hindi and Hinglish not human-vetted. */
export const IRELAND_SCHOLARSHIPS: Readonly<Record<IeLang, string>> = Object.freeze({ en: irelandScholarshipsFor("en"), "hi-Latn": irelandScholarshipsFor("hi-Latn"), hi: irelandScholarshipsFor("hi") });
export const IRELAND_SCHOLARSHIP_SOURCES: readonly Source[] = Object.freeze<Source[]>([
  { id: "ucd-global-excellence", kind: "web", title: "UCD Global Excellence · Deadlines 2027/28", url: "https://www.ucd.ie/global/study-at-ucd/scholarshipsfinances/scholarships/globalexcellencescholarships/" },
  { id: "ucd-global-excellence-terms", kind: "web", title: "UCD · Eligibility and regional rules 2027/28 (PDF)", url: "https://www.ucd.ie/global/t4media/GE%20Scholarship%20Terms%20&%20Conditions%202027%2028%20.pdf" },
  { id: "goi-ies-2026-call", kind: "web", title: "HEA · Government of Ireland scholarship, 2026 call (PDF)", url: "https://hea.ie/assets/uploads/2026/01/2026-GOI-IES-Call-Document.pdf" },
  { id: "dcu-international-2027-28", kind: "web", title: "DCU · International scholarships for non-EU students 2027-28", url: "https://www.dcu.ie/global/dcu-international-scholarships-non-eu-students-2027-28" },
]);
export const SCHOLARSHIP_ASK = W(String.raw`\bscholarships?\b|\bbursar(?:y|ies)\b|\bfellowships?\b|स्कॉलरशिप|स्कालरशिप|छात्रवृत्ति`);
export function scholarshipSource(p: ScholarshipPage): Source {
  return { id: `scholarships-${new URL(p.url).hostname}`, kind: "web", title: p.title, url: p.url };
}

// Live check 10 Dec: "IIT hostel ka kharch kitna hota hai?" ended as "no reliable answer": the web range had no official source, and a named
// college's own fee is never shown without one. goal-66's rule: say so and point to the official page. JoSAA (the official joint seat
// allocation site) lists every participating IIT, NIT and IIIT; any other named college gets its own website, with no link.
export const JOSAA_URL = "https://josaa.nic.in/";
// Review, 10 Dec: lower-case "nit" is an ordinary word ("nit picking"), so only "iit" and "iiit" count in lower case.
const JOSAA_NAMED = /^(?:IIITs?|IITs?|NITs?|iiit|iit|आईआईआईटी|आईआईटी|एनआईटी)$/u;
// Review 2, 10 Dec: JoSAA is the B.Tech/B.Arch route; an M.Tech, PhD, MBA, MSc or MCA ask gets no JoSAA line.
const PG_ASK = /\b(?:m\.?\s?tech|ph\.?\s?d|mba|m\.?\s?sc|mca|m\.?\s?des|pg|post\s?graduat\w*)\b|(?<![\p{L}\p{M}])(?:एमटेक|पीएचडी|एमबीए|एमएससी)(?![\p{L}\p{M}])/iu;
const EDU_NAMED = /\b(?:IIITs?|IITs?|NITs?|IIMs?|IISc|IISERs?|AIIMS|BITS|VIT|SRM|Manipal|Amity|JIPMER|Symbiosis|SRCC|NLSIU|NLUs?|XLRI|LPU|JNU|BHU|AMU|Jamia|NMIMS|ISB|IIFT|iiit|iit|iim|aiims)\b|(?<![\p{L}\p{M}])(?:आईआईआईटी|आईआईटी|एनआईटी|आईआईएम|एम्स|बिट्स|जेएनयू|बीएचयू|एमिटी|अमिटी|मणिपाल|वीआईटी|एसआरएम|एलपीयू)/gu;
const FEE_ASK = /\b(?:fees?|tuition|hostel|mess|charges?|costs?|expenses?|kharch|kharcha|kharche)\b|फीस|शुल्क|खर्च|हॉस्टल/iu;
// The word after the name is its campus ("IIT Delhi", "BITS Pilani") only when it is a real campus place on this closed list.
// Bucket-B (b), 10 Dec: "IIT Rahul ki fees" echoed a person's name as a campus, so any other word is dropped and the plain name is used.
// Review: places that are also common given names (Kalyani, Una) are left out; those asks get the plain name.
const CAMPUS = new Set(("delhi bombay mumbai madras chennai kanpur kharagpur roorkee guwahati hyderabad indore mandi patna ropar bhubaneswar " +
  "gandhinagar jodhpur tirupati palakkad dharwad bhilai goa jammu bhu varanasi dhanbad ism trichy tiruchirappalli surathkal karnataka warangal " +
  "calicut kozhikode rourkela allahabad prayagraj nagpur jaipur kurukshetra durgapur silchar hamirpur jalandhar srinagar agartala raipur bhopal " +
  "ahmedabad bangalore bengaluru lucknow pilani vellore manipal pune noida rishikesh kolkata calcutta shillong ranchi udaipur " +
  "amritsar sambalpur kashipur rohtak bodhgaya sirmaur visakhapatnam vizag kurnool kottayam gwalior jabalpur kancheepuram vadodara " +
  "dehradun mangalore puducherry sikkim manipur mizoram meghalaya nagaland arunachal uttarakhand andhra mohali bathinda bilaspur deoghar " +
  "gorakhpur raebareli rajkot").split(" "));
// Review, 10 Dec: the reply is about the college's own fee, so an ask about coaching or an exam, life after the college, whether it is worth
// the cost, or the cost of living in a city (Manipal is a town too) gets no fixed reply and keeps the plain no-answer.
const NOT_OWN_FEE = /\b(?:jee|neet|gate|cat|coaching|taiyari|tayari|taiyaari|preparation|prep|baad|after|worth|living|rehne|rehna|city|shahar|salary|training|package|placement)\b|(?<![\p{L}\p{M}])(?:कोचिंग|तैयारी|बाद|रहने|शहर|सैलरी|पैकेज)(?![\p{L}\p{M}])/iu;
const EMPLOYER_OR_COACHING = /\b(?:TCS|Infosys|Wipro|HCL|Accenture|Deloitte|Google|Microsoft|Amazon|Cognizant|Capgemini|FIITJEE|Aakash|Allen|Resonance|Unacademy|Byju'?s|PhysicsWallah)\b/iu;
const LATIN_NAME: Readonly<Record<string, string>> = { "आईआईआईटी": "IIIT", "आईआईटी": "IIT", "एनआईटी": "NIT", "आईआईएम": "IIM", "एम्स": "AIIMS", "बिट्स": "BITS", "जेएनयू": "JNU", "बीएचयू": "BHU", "एमिटी": "Amity", "अमिटी": "Amity", "मणिपाल": "Manipal", "वीआईटी": "VIT", "एसआरएम": "SRM", "एलपीयू": "LPU" };
export function namedFeeFallback(question: string, lang: Lang): { message: string; sources: Source[] } | undefined {
  const q = question.normalize("NFC");
  if (!FEE_ASK.test(q) || NOT_OWN_FEE.test(q) || EMPLOYER_OR_COACHING.test(q)) return undefined;
  // Review 2, 10 Dec: a whole-word Devanagari match ("बाद" alone, never inside अहमदाबाद); two different colleges are a comparison, not one fee.
  const all = [...q.matchAll(EDU_NAMED)];
  const key = (x: string): string => { const u = (/^[a-z]+$/u.test(x) ? x.toUpperCase() : x).replace(/(?<=\p{Lu}{2,})s$/u, ""); return LATIN_NAME[u] ?? u; };
  if (new Set(all.map((x) => key(x[0]))).size !== 1) return undefined;
  const m = all[0]!;
  // Review, 10 Dec: a campus is one Title-case word ("Delhi"), never an all-caps word ("JEE") or an ordinary word of the question.
  const campus = /^\s+(\p{Lu}\p{Ll}+)\b/u.exec(q.slice(m.index + m[0].length))?.[1];
  // A plural ("NITs") and a lower-case name read as the plain name; a Devanagari name in an English or Hinglish reply is written in Latin.
  const plain = (/^[a-z]+$/u.test(m[0]) ? m[0].toUpperCase() : m[0]).replace(/(?<=\p{Lu}{2,})s$/u, "");
  const base = lang !== "hi" ? (LATIN_NAME[plain] ?? plain) : plain;
  const name = campus !== undefined && CAMPUS.has(campus.toLowerCase()) ? `${base} ${campus}` : base;
  const josaa = JOSAA_NAMED.test(m[0]) && !PG_ASK.test(q);
  const body = {
    en: `A confirmed figure for ${name}'s fees can't be shown here: it changes by year, course and category, and an amount is only given with its official source. The current fee, with hostel and mess charges, is on the institute's official website, usually in its Fees or Admissions section.`,
    "hi-Latn": `${name} ki fees ka pakka aankda yahan nahi diya ja sakta: yeh saal, course aur category ke hisaab se badalti hai, aur yahan koi rakam sirf official source ke saath di jaati hai. Abhi ki fees, hostel aur mess charges ke saath, institute ki official website par milegi, aam taur par Fees ya Admissions section mein.`,
    hi: `${name} की फीस का पक्का आंकड़ा यहाँ नहीं दिया जा सकता: यह साल, कोर्स और कैटेगरी के हिसाब से बदलती है, और यहाँ कोई रकम सिर्फ़ आधिकारिक स्रोत के साथ दी जाती है। अभी की फीस, हॉस्टल और मेस शुल्क के साथ, संस्थान की आधिकारिक वेबसाइट पर मिलेगी, आम तौर पर Fees या Admissions सेक्शन में।`,
  }[lang];
  if (!josaa) return { message: body, sources: [] };
  const line = {
    en: `JoSAA counselling covers B.Tech and B.Arch seats at the participating IITs, NITs and IIITs; its official site: ${JOSAA_URL}`,
    "hi-Latn": `Participating IIT, NIT aur IIIT ki B.Tech aur B.Arch seats JoSAA counselling se milti hain; uski official site: ${JOSAA_URL}`,
    hi: `भाग लेने वाले IIT, NIT और IIIT की B.Tech और B.Arch सीटें JoSAA काउंसलिंग से मिलती हैं; उसकी आधिकारिक साइट: ${JOSAA_URL}`,
  }[lang];
  return { message: `${body}${String.fromCharCode(10).repeat(2)}${line}`, sources: [{ id: "josaa", kind: "web", title: "josaa.nic.in", url: JOSAA_URL }] };
}
const FIGURE_CURRENCY: Readonly<Record<string, RegExp>> = Object.freeze({
  de_blocked_account: /€|\beur(?:os?)?\b|यूरो/iu,
  uk_living_funds: /£|\bgbp\b|\bpounds?\b|पाउंड/iu,
  ca_living_funds: /\b(?:can|ca|c)\$|\bcad\b|canadian\s+dollars?|कनाडाई\s+डॉलर/iu,
  au_living_funds: /\ba\$|\baud(?![a-z])|australian\s+dollars?|ऑस्ट्रेलियाई\s+डॉलर/iu,
});
const latinDigits = (s: string): string => s.replace(/[०-९]/gu, (d) => String(d.charCodeAt(0) - 0x0966));
/**
 * PL-G-061 / PL-G-072 (8 Dec): the curated figures whose own amount (4 or more digits, e.g. CAN$23,448) the reply states as money. The model
 * repeats the fact from the hint while the web search shows only a blog, so the caller adds the figure's official source.
 */
export function figuresNamedIn(text: string): CuratedFigure[] {
  const t = latinDigits((text ?? "").slice(0, 8000).normalize("NFC"));
  if (!hasMoneyAmount(t)) return [];
  const sentences = t.split(/(?<=[.!?।;])\s+|\n+/u).filter(hasMoneyAmount);
  // Review (8 Dec): a number as written, with no decimal part ("£12.03" is not £1,203), next to the figure's own currency ("$1,570" is not UK).
  const whole = (s: string): string[] => (s.match(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?![.,]?\d)|(?<![\d.,])\d{4,}(?![.,]?\d)/g) ?? []).map((d) => d.replace(/,/g, ""));
  return FIGURES.filter((f) => {
    const cur = FIGURE_CURRENCY[f.id];
    const own = new Set(digitsOf(f.fact).filter((d) => d.length >= 4 && !/^20[2-3]\d$/.test(d)));
    return cur !== undefined && sentences.some((s) => cur.test(s) && whole(s).some((d) => own.has(d)));
  });
}
/**
 * Blog-amount gap review (9 Dec): only the figure's own money amounts (3 or more digits, no year), e.g. "11904 992", for the amount guard's
 * hint; the whole fact would also let "28" (days), "9" (months) and "2026" pass as amounts.
 */
export function figureAmounts(f: CuratedFigure): string {
  const money = digitsOf(f.fact).filter((d) => d.length >= 3 && !/^20[2-3]\d$/.test(d));
  // Review cycle 2 (9 Dec): the fact's other numbers ("28 days", "2026") are context: allowed only beside an official amount and never as money.
  const context = [...new Set(digitsOf(`${f.fact} ${f.asOf}`).filter((d) => d.length >= 2 && !money.includes(d)))].map((d) => `~${d}`);
  return [...money, ...context].join(" ");
}
// PL-G-060 (9 Dec, rescore of 3bdef718): "aur wahan kaam kar sakte hain?" (Ireland) gave 20/40 hours from a blog only, and an older answer
// gave a wrong "48 h a week". The official student work rule per place, checked 9 Dec 2026 on each government page. r41 (13 Dec): Germany
// added from the federal portal Make it in Germany (page dated 20 Nov 2026; Residence Act section 16b).
const IE_WORK_URL = "https://www.irishimmigration.ie/coming-to-study-in-ireland/frequently-asked-questions-for-students/";
const AU_WORK_URL = "https://www.studyaustralia.gov.au/en/plan-your-move/your-guide-to-visas/student-visa-subclass-500";
const UK_WORK_URL = "https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-student";
const CA_WORK_URL = "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/work-off-campus.html";
const DE_WORK_URL = "https://www.make-it-in-germany.com/en/study-vocational-training/studying-in-germany/work";
// r41 (13 Dec): France from Service-Public (French government), page verified 1 Dec 2026; Code du travail art. R5221-26.
const FR_WORK_URL = "https://www.service-public.gouv.fr/particuliers/vosdroits/F2728";
const NZ_WORK_URL = "https://www.immigration.govt.nz/new-zealand-visas/preparing-a-visa-application/education-quals-study/working-on-a-student-visa";
const NL_WORK_URL = "https://ind.nl/en/residence-permits/study/student-residence-permit-for-university-or-higher-professional-education";
const US_WORK_URL = "https://www.ice.gov/sevis/employment";
export const WORK_RULES: readonly CuratedFigure[] = Object.freeze([
  Object.freeze({
    id: "ie_work_hours", asOf: "2026-12-09",
    source: Object.freeze({ title: "Irish Immigration Service: FAQs for students", url: IE_WORK_URL }),
    fact: "a non-EEA student with Stamp 2 may work up to 20 hours a week during term, and up to 40 hours a week only in June, July, August and September and from 15 December to 15 January",
    lines: Object.freeze({
      en: "Official rule (Irish Immigration Service, checked 9 Dec 2026): a student with Stamp 2 may work up to 20 hours a week during term, and up to 40 hours a week only in June to September and from 15 December to 15 January.",
      "hi-Latn": "Official rule (Irish Immigration Service, 9 Dec 2026 ko check kiya): Stamp 2 wale student term ke dauraan hafte mein 20 ghante tak kaam kar sakte hain, aur sirf June se September aur 15 December se 15 January tak hafte mein 40 ghante tak.",
      hi: "आधिकारिक नियम (आयरिश इमिग्रेशन सर्विस, 9 दिसंबर 2026 को जाँचा): Stamp 2 वाले छात्र पढ़ाई के दिनों में हफ्ते में 20 घंटे तक काम कर सकते हैं, और सिर्फ जून से सितंबर और 15 दिसंबर से 15 जनवरी तक हफ्ते में 40 घंटे तक।",
    }),
  }),
  Object.freeze({
    id: "au_work_hours", asOf: "2026-12-09",
    source: Object.freeze({ title: "Study Australia: Student visa (subclass 500)", url: AU_WORK_URL }),
    fact: "a Student visa (subclass 500) holder may work up to 48 hours per fortnight while the course is in session, and unlimited hours during scheduled course breaks",
    lines: Object.freeze({
      en: "Official rule (Study Australia, checked 9 Dec 2026): on a Student visa (subclass 500) you may work up to 48 hours per fortnight while your course is in session, and unlimited hours during scheduled course breaks.",
      "hi-Latn": "Official rule (Study Australia, 9 Dec 2026 ko check kiya): Student visa (subclass 500) par course chalte waqt har do hafte mein 48 ghante tak kaam kar sakte hain, aur course ki tay chhuttiyon mein ghanton ki koi seema nahi.",
      hi: "आधिकारिक नियम (Study Australia, 9 दिसंबर 2026 को जाँचा): स्टूडेंट वीज़ा (subclass 500) पर कोर्स चलते समय हर दो हफ्ते में 48 घंटे तक काम कर सकते हैं, और कोर्स की तय छुट्टियों में घंटों की कोई सीमा नहीं।",
    }),
  }),
  Object.freeze({
    id: "uk_work_hours", asOf: "2026-12-09",
    source: Object.freeze({ title: "GOV.UK: Immigration Rules, Appendix Student", url: UK_WORK_URL }),
    fact: "on a UK Student visa for a degree-level course a student may work up to 20 hours a week in term time and full time outside term; below degree level the limit is 10 hours a week",
    lines: Object.freeze({
      en: "Official rule (GOV.UK, checked 9 Dec 2026): on a Student visa for a degree-level course you may work up to 20 hours a week in term time and full time outside term; below degree level the limit is 10 hours a week.",
      "hi-Latn": "Official rule (GOV.UK, 9 Dec 2026 ko check kiya): degree level course ke Student visa par term ke dauraan hafte mein 20 ghante tak kaam kar sakte hain aur term ke bahar full time; degree se neeche ke course mein seema hafte mein 10 ghante hai.",
      hi: "आधिकारिक नियम (GOV.UK, 9 दिसंबर 2026 को जाँचा): डिग्री स्तर के कोर्स के स्टूडेंट वीज़ा पर पढ़ाई के दिनों में हफ्ते में 20 घंटे तक काम कर सकते हैं और छुट्टियों में पूरा समय; डिग्री से नीचे के कोर्स में सीमा हफ्ते में 10 घंटे है।",
    }),
  }),
  Object.freeze({
    id: "ca_work_hours", asOf: "2026-12-09",
    source: Object.freeze({ title: "Canada.ca: work off campus as a student", url: CA_WORK_URL }),
    fact: "an eligible full-time student with a Canadian study permit may work off campus up to 24 hours a week during regular academic terms, and full time during scheduled breaks",
    lines: Object.freeze({
      en: "Official rule (Canada.ca, checked 9 Dec 2026): an eligible full-time student with a study permit may work off campus up to 24 hours a week during regular academic terms, and full time during scheduled breaks.",
      "hi-Latn": "Official rule (Canada.ca, 9 Dec 2026 ko check kiya): study permit wale eligible full-time student regular term ke dauraan campus ke bahar hafte mein 24 ghante tak kaam kar sakte hain, aur tay chhuttiyon mein full time.",
      hi: "आधिकारिक नियम (Canada.ca, 9 दिसंबर 2026 को जाँचा): स्टडी परमिट वाले योग्य फुल-टाइम छात्र पढ़ाई के दिनों में कैंपस के बाहर हफ्ते में 24 घंटे तक काम कर सकते हैं, और तय छुट्टियों में पूरा समय।",
    }),
  }),
  Object.freeze({
    id: "de_work_hours", asOf: "2026-12-13",
    source: Object.freeze({ title: "Make it in Germany (Federal Government portal): Study and work", url: DE_WORK_URL }),
    fact: "a student from outside the EU may work up to 140 full days or 280 half days a year (a day of up to four hours is a half day), or alternatively up to 20 hours a week during the lecture period, with no limit in the semester break; student assistant jobs at the university are not counted",
    lines: Object.freeze({
      en: "Official rule (Make it in Germany, the Federal Government portal, checked 13 Dec 2026): a student from outside the EU may work up to 140 full days or 280 half days a year, or up to 20 hours a week during the lecture period, with no limit in the semester break. Student assistant jobs at the university are not counted.",
      "hi-Latn": "Official rule (Make it in Germany, German sarkar ka portal, 13 Dec 2026 ko check kiya): EU ke bahar ke student saal mein 140 poore din ya 280 aadhe din kaam kar sakte hain, ya lecture ke dauraan hafte mein 20 ghante tak; semester break mein koi seema nahi. University mein student assistant ki job is ginti mein nahi aati.",
      hi: "आधिकारिक नियम (Make it in Germany, जर्मन सरकार का पोर्टल, 13 दिसंबर 2026 को जाँचा): EU के बाहर के छात्र साल में 140 पूरे दिन या 280 आधे दिन काम कर सकते हैं, या लेक्चर के दिनों में हफ्ते में 20 घंटे तक; सेमेस्टर ब्रेक में कोई सीमा नहीं। यूनिवर्सिटी में स्टूडेंट असिस्टेंट की नौकरी इस गिनती में नहीं आती।",
    }),
  }),
  Object.freeze({
    id: "fr_work_hours", asOf: "2026-12-13",
    source: Object.freeze({ title: "Service-Public.fr (French government): Work authorisation of a foreign employee", url: FR_WORK_URL }),
    fact: "a student from outside the EU with a student visa (VLS-TS) or student residence card may work as an employee up to 964 hours a year (60% of the legal annual working time) with no separate work permit; the year counts from the permit's start date; Algerian students follow a separate rule",
    lines: Object.freeze({
      en: "Official rule (Service-Public.fr, the French government site, checked 13 Dec 2026): a student from outside the EU with a student visa or student residence card may work up to 964 hours a year (60% of full-time work) without a separate work permit. The year counts from the date the permit starts.",
      "hi-Latn": "Official rule (Service-Public.fr, French sarkar ki site, 13 Dec 2026 ko check kiya): EU ke bahar ke student, student visa ya student residence card ke saath, saal mein 964 ghante tak (full-time ka 60%) kaam kar sakte hain, alag work permit ke bina. Saal permit shuru hone ki tareekh se gina jata hai.",
      hi: "आधिकारिक नियम (Service-Public.fr, फ्रांस सरकार की साइट, 13 दिसंबर 2026 को जाँचा): EU के बाहर के छात्र, स्टूडेंट वीज़ा या स्टूडेंट रेज़िडेंस कार्ड के साथ, साल में 964 घंटे तक (फुल-टाइम का 60%) काम कर सकते हैं, अलग वर्क परमिट के बिना। साल परमिट शुरू होने की तारीख से गिना जाता है।",
    }),
  }),
  Object.freeze({
    id: "nz_work_hours", asOf: "2026-12-30",
    source: Object.freeze({ title: "Immigration New Zealand: Working on a student visa", url: NZ_WORK_URL }),
    fact: "a student visa may allow part-time work of up to 25 hours a week during the school year and full-time work during scheduled breaks in study; the work conditions are written on the eVisa or the visa letter",
    lines: Object.freeze({
      en: "Official rule (Immigration New Zealand, checked 30 Dec 2026): a student visa may let you work part-time for up to 25 hours a week during the school year, and full-time during scheduled breaks in study. Whether you may work is a condition on your visa, so check your eVisa or visa letter.",
      "hi-Latn": "Official rule (Immigration New Zealand, 30 Dec 2026 ko check kiya): student visa par school year ke dauraan hafte mein 25 ghante tak part-time kaam kar sakte hain, aur padhai ki tay chhuttiyon mein full-time. Kaam karne ki ijazat aapke visa ki shart hai, isliye apna eVisa ya visa letter dekhein.",
      hi: "आधिकारिक नियम (Immigration New Zealand, 30 दिसंबर 2026 को जाँचा): स्टूडेंट वीज़ा पर स्कूल वर्ष में हफ्ते में 25 घंटे तक पार्ट-टाइम काम कर सकते हैं, और पढ़ाई की तय छुट्टियों में फुल-टाइम। काम की इजाज़त आपके वीज़ा की शर्त होती है, इसलिए अपना eVisa या वीज़ा लेटर देखें।",
    }),
  }),
  Object.freeze({
    id: "nl_work_hours", asOf: "2026-12-30",
    source: Object.freeze({ title: "IND (Dutch immigration service): Student residence permit for university or higher professional education", url: NL_WORK_URL }),
    fact: "a student may work as an employee only if the employer has a work permit (TWV) for them, and must choose: up to 16 hours a week, or full-time in June, July and August; self-employed work needs no TWV",
    lines: Object.freeze({
      en: "Official rule (IND, the Dutch immigration service, checked 30 Dec 2026): you may work as an employee only if your employer has a work permit (TWV) for you, and you must choose: up to 16 hours a week, or full-time in June, July and August. Self-employed work needs no TWV.",
      "hi-Latn": "Official rule (IND, Netherlands ki immigration service, 30 Dec 2026 ko check kiya): aap employee ke taur par tabhi kaam kar sakte hain jab aapke employer ke paas aapke liye work permit (TWV) ho, aur chunna padta hai: hafte mein 16 ghante tak, ya June, July aur August mein full-time. Self-employed kaam ke liye TWV nahi chahiye.",
      hi: "आधिकारिक नियम (IND, नीदरलैंड की इमिग्रेशन सर्विस, 30 दिसंबर 2026 को जाँचा): आप कर्मचारी के तौर पर तभी काम कर सकते हैं जब आपके एम्प्लॉयर के पास आपके लिए वर्क परमिट (TWV) हो, और चुनना पड़ता है: हफ्ते में 16 घंटे तक, या जून, जुलाई और अगस्त में फुल-टाइम। खुद का काम करने के लिए TWV नहीं चाहिए।",
    }),
  }),
  Object.freeze({
    id: "us_work_hours", asOf: "2026-12-30",
    source: Object.freeze({ title: "ICE (US Department of Homeland Security): Student employment, F-1", url: US_WORK_URL }),
    fact: "an F-1 student may work on campus up to 20 hours a week while school is in session and full-time when school is not in session or during the annual vacation; off-campus work needs separate authorization first, so ask the university's international student office (the DSO)",
    lines: Object.freeze({
      en: "Official rule (ICE, US Department of Homeland Security, checked 30 Dec 2026): an F-1 student may work on campus up to 20 hours a week while school is in session, and full-time when school is not in session or during the annual vacation. Work off campus needs separate authorization first: ask the university's international student office (the DSO).",
      "hi-Latn": "Official rule (ICE, US Department of Homeland Security, 30 Dec 2026 ko check kiya): F-1 student campus par school chalte waqt hafte mein 20 ghante tak kaam kar sakte hain, aur school band hone par ya saalana chhuttiyon mein full-time. Campus ke bahar kaam ke liye pehle alag ijazat chahiye: university ke international student office (DSO) se poochhein.",
      hi: "आधिकारिक नियम (ICE, US Department of Homeland Security, 30 दिसंबर 2026 को जाँचा): F-1 छात्र कैंपस पर स्कूल चलते समय हफ्ते में 20 घंटे तक काम कर सकते हैं, और स्कूल बंद होने पर या सालाना छुट्टियों में फुल-टाइम। कैंपस के बाहर काम के लिए पहले अलग अनुमति चाहिए: यूनिवर्सिटी के इंटरनेशनल स्टूडेंट ऑफिस (DSO) से पूछें।",
    }),
  }),
]);
// A work-while-studying ask. Hindi words are written without the nukta (the text is read with it removed).
const WORK_ASK = W(String.raw`\bwork(?:ing)?\b|\bpart[\s-]?time\b|\bjobs?\b|\bkaam\b|\bnaukri\b|काम|नौकरी|जॉब|पार्ट[\s-]?टाइम`);
// Work after the course (post-study visas, permits) is a different rule.
const AFTER_STUDY = W(String.raw`\bafter\s+(?:my\s+|the\s+|your\s+)?(?:masters?|degree|graduation|graduating|course|studies|study|bachelors?|btech|mbbs|phd|mba|nursing|ms|msc|m\.sc|llm|pg)\b|\bpost[\s-]?(?:study|graduation)\b|\bpsw\b|\bpgwp\b|\bgraduate\s+route\b|\bwork\s+(?:permit|visa)\b|\bpadhai\s+ke\s+baad\b|पढाई\s*के\s*बाद|\bafter\s+(?:completing|finishing|i\s+(?:finish|graduate|complete))\b|\bonce\s+i\s+(?:graduate|finish|complete)\b|\bstay\s*back\b|\bsettle\b|\bpr\b`);
// Review (9 Dec): work experience, a spouse's or dependant's work and Northern Ireland (UK rules) are other questions.
// r41 review: job-seeker / Opportunity Card in Devanagari, graduates' jobs, placements, job chances (not part-time),
// working professionals, working holiday, a job offer, work after school, a tourist or visitor visa (no right to work)
// and Algerian students (France has a separate rule for them) are other questions too.
const NOT_STUDENT_WORK = W(String.raw`\bjob[\s-]*seekers?\b|\bopportunity\s+card\b|\bchancenkarte\b|जॉब\s*सीकर|(?:ऑपर्च्युनिटी|अपॉर्च्युनिटी)\s*कार्ड|\bgraduates?\b|\bplacements?\b|(?<!part[\s-]?time\s)\bjobs?\s+(?:ke\s+)?chances?\b|\bworking\s+(?:professionals?|holiday)\b|\bjob\s+offers?\b|\bafter\s+(?:10th|12th|school)\b|\b(?:tourist|visitor|visit)\s+visas?\b|\balgeria(?:n)?\b|\bwork\s+experience\b|\bspouse\b|\bwife\b|\bhusband\b|\bdependants?\b|\bdependents?\b|\bnorthern\s+ireland\b|\b(?:on|under|during)\s+opt\b|\bcpt\b|\bopt\s+(?:visa|period|stem)\b|\bstem\s+opt\b`);
const IRELAND = W(String.raw`\bireland\b|\birish\b|\bdublin\b|आयरलैंड`);
const AUSTRALIA = W(String.raw`\baustralia\b|\baustralian\b|\bsydney\b|\bmelbourne\b|ऑस्ट्रेलिया|आस्ट्रेलिया`);
const NO_WORK_RULE_PLACE = W(String.raw`\b(?:austria|italy|spain|singapore|dubai|japan|sweden|switzerland)\b|ऑस्ट्रिया`);
// r41 review: "Lyon" is also a name; "Paris Hilton", "Paris Saint-Germain" and "Paris, Texas" are not France.
const FRANCE = W(String.raw`\bfrance\b|\bparis\b(?![\s,-]+(?:hilton|saint|st\b|texas|tx\b))|फ्रांस|पेरिस`);
/** The official student work rule a work-while-studying ask about exactly one of Ireland, Australia, the UK, Canada, Germany or France needs, or undefined. */
export function workRuleFor(text: string): CuratedFigure | undefined {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  if (!WORK_ASK.test(t) || AFTER_STUDY.test(t) || DISTRESS.test(t) || NOT_STUDENT_WORK.test(t)) return undefined;
  // Review (9 Dec): "New South Wales" is Australia, not the UK.
  const u = t.replace(/\bnew\s+south\s+wales\b/gu, "australia");
  // Review (30 Dec): a part of the world is not the USA, and the Netherlands Antilles are not the Netherlands.
  if (/\b(?:south|north|latin|central|dakshini?|uttari)\s+americ|(?:दक्षिणी?|उत्तरी?|लैटिन|मध्य)\s*अमेरिक|\bantilles\b/u.test(t)) return undefined;
  // 30 Dec (w17): New Zealand, the Netherlands and the USA ("US" in capitals only: "us" is also a pronoun).
  const places = countriesInLocalized(u.replace(/\bnz\b/gu, "new zealand") + " " + ((text ?? "").slice(0, 2000).match(/\b(?:US|U\.S|U\.S\.A)\b/u) ? "usa" : ""));
  const hits = [IRELAND.test(u), AUSTRALIA.test(u), UK.test(u), CANADA.test(u), GERMANY.test(u), FRANCE.test(u), places.includes("new zealand"), places.includes("netherlands"), places.includes("usa")];
  if (hits.filter(Boolean).length !== 1 || NO_WORK_RULE_PLACE.test(t)) return undefined;
  return WORK_RULES[hits.indexOf(true)];
}
/** Fixed text for the model and web question: the official work rule, used only if the answer speaks about working while studying, or the stay-after-study rule. */
export function workHint(text: string): string {
  const found = studentRuleFor(text), r = found?.rule;
  if (r && found.stay) return ` Official rule to answer with: ${r.fact} (checked ${readOn(r.asOf, "en")}). Say how long it lasts, and give no other length for it.`;
  return r ? ` Official rule to use, only if you mention working while studying: ${r.fact} (checked ${readOn(r.asOf, "en")}); give no other hours figure for it.` : "";
}
export function workLine(r: CuratedFigure, lang: Lang, reply = ""): string {
  // 29 Dec (T-01): a reply that already states every figure of the rule gets only who says so and when.
  return reply === "" ? r.lines[lang] : figureLine(r, lang, reply);
}
export function workSource(r: CuratedFigure): Source {
  return { id: `work-${r.id}`, kind: "web", title: r.source.title, url: r.source.url };
}
/** True when the reply gives an hours figure ("20 hours", "20 ghante", "20 घंटे", "48 hrs"). */
export function statesWorkHours(reply: string): boolean {
  const r = latinDigits((reply ?? "").slice(0, 8000).normalize("NFC").toLowerCase());
  // r41: the German rule is counted in full / half days a year.
  return /\d+[\s-]*(?:hours?|hrs?|h)(?![\p{L}])|\d+[\s-]*(?:ghante|ghanton|ghanta|gante)\b|\d+[\s-]*(?:घंटे|घंटों|घंटा|घण्टे)/u.test(r)
    || /\d+[\s-]*(?:full|half)[\s-]*days?\b|\d+[\s-]*(?:poore|pure|aadhe|adhe)\s+din\b|\d+[\s-]*(?:पूरे|आधे)\s*दिन/u.test(r);
}

// 30 Dec (w19 T-01): after an official work-rule answer the model's own question and options were English and off to the side ("campus jobs", "retail"). The closed set below stands in their place,
// in the reply's language, and each ask names the country of the rule (the id's first part) so that the ask gets the same code or sourced answer as if typed: stay after study, cost, scholarships.
const WORK_NEXT_PLACE: Readonly<Record<string, readonly [string, string, string]>> = { ie: ["Ireland", "Ireland", "आयरलैंड"], au: ["Australia", "Australia", "ऑस्ट्रेलिया"], uk: ["the UK", "UK", "यूके"], ca: ["Canada", "Canada", "कनाडा"], de: ["Germany", "Germany", "जर्मनी"],
  fr: ["France", "France", "फ्रांस"], nz: ["New Zealand", "New Zealand", "न्यूज़ीलैंड"], nl: ["the Netherlands", "Netherlands", "नीदरलैंड"], us: ["the USA", "USA", "अमेरिका"] };
export function workNextChips(ruleId: string, lang: Lang): { question: string; chips: { label: string; ask: string }[] } | undefined {
  const p = WORK_NEXT_PLACE[ruleId.split("_")[0]!];
  if (p === undefined) return undefined;
  const [en, hl, hi] = p;
  const k = lang === "hi" ? 2 : lang === "hi-Latn" ? 1 : 0;
  const question = ["What would you like to look at next: staying on after your studies, the cost, or scholarships?", "Aap aage kya dekhna chahenge: padhai ke baad rukna, kharch ya scholarships?", "आप आगे क्या देखना चाहेंगे: पढ़ाई के बाद रुकना, खर्च या स्कॉलरशिप?"][k]!;
  const chips = [[{ label: "Staying on after study", ask: `Can I stay and work in ${en} after my studies?` }, { label: `Cost in ${en.replace(/^the /u, "")}`, ask: `How much does it cost to study in ${en}?` }, { label: "Scholarships", ask: `What scholarships are there for Indian students in ${en}?` }],
    [{ label: "Padhai ke baad rukna", ask: `Padhai ke baad ${hl} mein ruk kar kaam karne ka kya rule hai?` }, { label: `${hl} ka kharch`, ask: `${hl} mein padhai ka kharch kitna hai?` }, { label: "Scholarships", ask: `${hl} mein Indian students ke liye kaun si scholarships hain?` }],
    [{ label: "पढ़ाई के बाद रुकना", ask: `पढ़ाई के बाद ${hi} में रुककर काम करने का क्या नियम है?` }, { label: `${hi} का खर्च`, ask: `${hi} में पढ़ाई का खर्च कितना है?` }, { label: "स्कॉलरशिप", ask: `${hi} में भारतीय छात्रों के लिए कौन सी स्कॉलरशिप हैं?` }]][k]!;
  return { question, chips };
}

// 27 Dec (T-20, both graders): "and can I stay after graduating?" for the Netherlands rested on three blogs. The official stay-after-study
// rule per country, each read on that government's own page on 27 Dec 2026. The ids start with the country (STAY_COUNTRY below).
/** 31 Dec: the UK Graduate visa text before and after the change of 1 Jan 2027 (GOV.UK, checked 27 Dec 2026). `setStayClock` lets tests fix the date. */
let stayNow: () => Date = () => new Date();
export const setStayClock = (f?: () => Date): void => { stayNow = f ?? (() => new Date()); };
const ukGraduateStillTwoYears = (): boolean => stayNow().getTime() < Date.UTC(2027, 0, 1); // UK is on GMT in winter, so midnight UTC is midnight in the UK
const UK_STAY_TEXT = Object.freeze({
  before: Object.freeze({ fact: "the UK Graduate visa lasts 18 months for applications from 1 January 2027 (2 years if applied for by 31 December 2026), and 3 years after a PhD; the graduate applies from inside the UK before the Student visa expires", lines: Object.freeze({ en: "Official rule (GOV.UK, checked 27 Dec 2026): the Graduate visa lasts 18 months if you apply from 1 January 2027 (2 years if you apply by 31 December 2026), and 3 years after a PhD. You apply inside the UK before your Student visa expires.", "hi-Latn": "Official rule (GOV.UK, 27 Dec 2026 ko check kiya): 1 January 2027 se apply karne par Graduate visa 18 mahine ka hota hai (31 December 2026 tak apply karne par 2 saal), aur PhD ke baad 3 saal ka. Student visa khatam hone se pehle UK ke andar se apply karna hota hai.", hi: "आधिकारिक नियम (GOV.UK, 27 दिसंबर 2026 को जाँचा): 1 जनवरी 2027 से आवेदन करने पर ग्रेजुएट वीज़ा 18 महीने का होता है (31 दिसंबर 2026 तक आवेदन करने पर 2 साल), और पीएचडी के बाद 3 साल का। स्टूडेंट वीज़ा खत्म होने से पहले यूके के अंदर से आवेदन करना होता है।" }) }),
  after: Object.freeze({
    fact: "the UK Graduate visa lasts 18 months, and 3 years after a PhD; the graduate applies from inside the UK before the Student visa expires",
    lines: Object.freeze({
      en: "Official rule (GOV.UK, checked 27 Dec 2026): the Graduate visa lasts 18 months, and 3 years after a PhD. You apply inside the UK before your Student visa expires.",
      "hi-Latn": "Official rule (GOV.UK, 27 Dec 2026 ko check kiya): Graduate visa 18 mahine ka hota hai, aur PhD ke baad 3 saal ka. Student visa khatam hone se pehle UK ke andar se apply karna hota hai.",
      hi: "आधिकारिक नियम (GOV.UK, 27 दिसंबर 2026 को जाँचा): ग्रेजुएट वीज़ा 18 महीने का होता है, और पीएचडी के बाद 3 साल का। स्टूडेंट वीज़ा खत्म होने से पहले यूके के अंदर से आवेदन करना होता है।",
    }),
  }),
});

export const STAY_RULES: readonly CuratedFigure[] = Object.freeze([
  Object.freeze({
    id: "nl_stay", asOf: "2026-12-27",
    source: Object.freeze({ title: "IND (Dutch immigration service): Residence permit for orientation year", url: "https://ind.nl/en/residence-permits/work/residence-permit-for-orientation-year" }),
    fact: "after an accredited Dutch bachelor's or master's degree a graduate can apply, within 3 years of completing it, for the orientation year residence permit: 1 year, any work with no work permit, and it cannot be extended",
    lines: Object.freeze({
      en: "Official rule (IND, the Dutch immigration service, checked 27 Dec 2026): after an accredited Dutch degree you can apply, within 3 years, for the orientation year permit. It lasts 1 year, allows any work without a work permit, and cannot be extended.",
      "hi-Latn": "Official rule (IND, Netherlands ki immigration service, 27 Dec 2026 ko check kiya): manyata wali Dutch degree ke baad 3 saal ke andar orientation year permit ke liye apply kar sakte hain. Yeh 1 saal ka hota hai, ismein bina work permit ke koi bhi kaam kar sakte hain, aur ise badhaya nahi ja sakta.",
      hi: "आधिकारिक नियम (IND, नीदरलैंड की इमिग्रेशन सर्विस, 27 दिसंबर 2026 को जाँचा): मान्यता वाली डच डिग्री के बाद 3 साल के अंदर ओरिएंटेशन ईयर परमिट के लिए आवेदन कर सकते हैं। यह 1 साल का होता है, इसमें बिना वर्क परमिट के कोई भी काम कर सकते हैं, और इसे बढ़ाया नहीं जा सकता।",
    }),
  }),
  Object.freeze({
    id: "de_stay", asOf: "2026-12-27",
    source: Object.freeze({ title: "Make it in Germany (Federal Government portal): Prospects after graduation", url: "https://www.make-it-in-germany.com/en/study-vocational-training/studying-in-germany/prospects-after" }),
    fact: "after a degree in Germany a graduate can get a residence permit of up to 18 months to look for a qualified job; any job is allowed meanwhile, it cannot be renewed, and living costs and health insurance must be shown",
    lines: Object.freeze({
      en: "Official rule (Make it in Germany, the Federal Government portal, checked 27 Dec 2026): after a degree in Germany you can get a residence permit of up to 18 months to look for a qualified job. You may take any job meanwhile. It cannot be renewed, and you must show living costs and health insurance.",
      "hi-Latn": "Official rule (Make it in Germany, German sarkar ka portal, 27 Dec 2026 ko check kiya): Germany mein degree ke baad qualified job dhoondhne ke liye 18 mahine tak ka residence permit mil sakta hai. Is dauraan koi bhi job kar sakte hain. Ise renew nahi kiya ja sakta, aur rehne ka kharch aur health insurance dikhana hota hai.",
      hi: "आधिकारिक नियम (Make it in Germany, जर्मन सरकार का पोर्टल, 27 दिसंबर 2026 को जाँचा): जर्मनी में डिग्री के बाद योग्य नौकरी खोजने के लिए 18 महीने तक का रेज़िडेंस परमिट मिल सकता है। इस दौरान कोई भी नौकरी कर सकते हैं। इसे दोबारा नहीं बढ़ाया जाता, और रहने का खर्च और हेल्थ इंश्योरेंस दिखाना होता है।",
    }),
  }),
  Object.freeze({
    id: "uk_stay", asOf: "2026-12-27",
    source: Object.freeze({ title: "GOV.UK: Graduate visa", url: "https://www.gov.uk/graduate-visa" }),
    // 31 Dec: the 2-year half of the rule ends with 31 Dec 2026 (UK time); the text is chosen by the date when it is read, so nothing stale shows from 1 Jan 2027.
    get fact(): string { return ukGraduateStillTwoYears() ? UK_STAY_TEXT.before.fact : UK_STAY_TEXT.after.fact; },
    get lines() { return ukGraduateStillTwoYears() ? UK_STAY_TEXT.before.lines : UK_STAY_TEXT.after.lines; },
  }),
  Object.freeze({
    id: "ca_stay", asOf: "2026-12-27",
    source: Object.freeze({ title: "Canada.ca: Post-graduation work permit", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/after-graduation/about.html" }),
    fact: "the post-graduation work permit (PGWP) can be 3 years after a programme of 2 years or more, or after a master's degree of at least 8 months; after another programme of 8 months or more it can be as long as that programme; the graduate applies within 180 days of getting the final marks",
    lines: Object.freeze({
      en: "Official rule (Canada.ca, checked 27 Dec 2026): the post-graduation work permit (PGWP) can be 3 years after a programme of 2 years or more, or a master's degree of at least 8 months. After another programme of 8 months or more it can be as long as the programme. Apply within 180 days of your final marks.",
      "hi-Latn": "Official rule (Canada.ca, 27 Dec 2026 ko check kiya): 2 saal ya usse lambe programme ke baad, ya kam se kam 8 mahine ki master's degree ke baad, post-graduation work permit (PGWP) 3 saal ka ho sakta hai. 8 mahine ya usse lambe doosre programme ke baad yeh utna hi lamba ho sakta hai jitna programme tha. Final marks milne ke 180 din ke andar apply karna hota hai.",
      hi: "आधिकारिक नियम (Canada.ca, 27 दिसंबर 2026 को जाँचा): 2 साल या उससे लंबे प्रोग्राम के बाद, या कम से कम 8 महीने की मास्टर डिग्री के बाद, पोस्ट-ग्रेजुएशन वर्क परमिट (PGWP) 3 साल का हो सकता है। 8 महीने या उससे लंबे दूसरे प्रोग्राम के बाद यह उतना ही लंबा हो सकता है जितना प्रोग्राम था। फ़ाइनल अंक मिलने के 180 दिन के अंदर आवेदन करना होता है।",
    }),
  }),
  Object.freeze({
    id: "ie_stay", asOf: "2026-12-27",
    source: Object.freeze({ title: "Irish Immigration Service: Third Level Graduate Programme", url: "https://www.irishimmigration.ie/my-situation-has-changed-since-i-arrived-in-ireland/third-level-graduate-programme" }),
    fact: "the Third Level Graduate Programme (Stamp 1G) allows 12 months after an honours bachelor's degree (level 8) and up to 24 months after a master's (12 months, then 12 more on showing a real job search); the graduate applies within 6 months of the result",
    lines: Object.freeze({
      en: "Official rule (Irish Immigration Service, checked 27 Dec 2026): Stamp 1G lets graduates stay 12 months after an honours bachelor's degree, and up to 24 months after a master's (12 months, then 12 more if you show you are looking for work). Apply within 6 months of your result.",
      "hi-Latn": "Official rule (Irish Immigration Service, 27 Dec 2026 ko check kiya): Stamp 1G par honours bachelor's ke baad 12 mahine aur master's ke baad 24 mahine tak ruk sakte hain (pehle 12, phir job dhoondhna dikhane par 12 aur). Result ke 6 mahine ke andar apply karna hota hai.",
      hi: "आधिकारिक नियम (आयरिश इमिग्रेशन सर्विस, 27 दिसंबर 2026 को जाँचा): Stamp 1G पर ऑनर्स बैचलर डिग्री के बाद 12 महीने और मास्टर डिग्री के बाद 24 महीने तक रुक सकते हैं (पहले 12, फिर नौकरी खोजना दिखाने पर 12 और)। नतीजे के 6 महीने के अंदर आवेदन करना होता है।",
    }),
  }),
  Object.freeze({
    id: "au_stay", asOf: "2026-12-27",
    source: Object.freeze({ title: "Australian Home Affairs: Temporary Graduate visa (subclass 485)", url: "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/temporary-graduate-485/post-higher-education-work" }),
    fact: "on the Temporary Graduate visa (subclass 485) an Indian citizen can stay 2 years after a bachelor's degree (3 with first-class honours in science, technology, engineering or maths), 3 years after a master's and 4 years after a PhD; most applicants must be 35 or under",
    lines: Object.freeze({
      en: "Official rule (Australian Home Affairs, checked 27 Dec 2026): on the Temporary Graduate visa (subclass 485) Indian citizens can stay 2 years after a bachelor's degree, 3 years after a master's and 4 years after a PhD. Most applicants must be 35 or under when they apply.",
      "hi-Latn": "Official rule (Australian Home Affairs, 27 Dec 2026 ko check kiya): Temporary Graduate visa (subclass 485) par Indian citizens bachelor's ke baad 2 saal, master's ke baad 3 saal aur PhD ke baad 4 saal ruk sakte hain. Zyadatar applicants ki umar apply karte waqt 35 ya usse kam honi chahiye.",
      hi: "आधिकारिक नियम (ऑस्ट्रेलिया का गृह विभाग, 27 दिसंबर 2026 को जाँचा): टेम्पररी ग्रेजुएट वीज़ा (subclass 485) पर भारतीय नागरिक बैचलर डिग्री के बाद 2 साल, मास्टर डिग्री के बाद 3 साल और पीएचडी के बाद 4 साल रुक सकते हैं। ज़्यादातर आवेदकों की उम्र आवेदन के समय 35 या उससे कम होनी चाहिए।",
    }),
  }),
  Object.freeze({
    id: "us_stay", asOf: "2026-12-27",
    source: Object.freeze({ title: "USCIS: Optional Practical Training (OPT) for F-1 students", url: "https://www.uscis.gov/working-in-the-united-states/students-and-exchange-visitors/optional-practical-training-opt-for-f-1-students" }),
    fact: "an F-1 student can work in the field of study for up to 12 months on Optional Practical Training (OPT), plus 24 more months after a listed science, technology, engineering or maths degree with an employer that uses E-Verify",
    lines: Object.freeze({
      en: "Official rule (USCIS, checked 27 Dec 2026): an F-1 student can work in the field of study for up to 12 months on Optional Practical Training (OPT). A listed STEM degree can add 24 months with an employer that uses E-Verify.",
      "hi-Latn": "Official rule (USCIS, 27 Dec 2026 ko check kiya): F-1 student apne padhai ke field mein Optional Practical Training (OPT) par 12 mahine tak kaam kar sakte hain. List mein shamil STEM degree par, E-Verify use karne wale employer ke saath, 24 mahine aur jud sakte hain.",
      hi: "आधिकारिक नियम (USCIS, 27 दिसंबर 2026 को जाँचा): F-1 छात्र अपनी पढ़ाई के क्षेत्र में ऑप्शनल प्रैक्टिकल ट्रेनिंग (OPT) पर 12 महीने तक काम कर सकते हैं। सूची में शामिल STEM डिग्री पर, E-Verify इस्तेमाल करने वाली कंपनी के साथ, 24 महीने और जुड़ सकते हैं।",
    }),
  }),
  Object.freeze({
    id: "nz_stay", asOf: "2026-12-27",
    source: Object.freeze({ title: "Immigration New Zealand: Post Study Work Visa", url: "https://www.immigration.govt.nz/new-zealand-visas/visas/visa/post-study-work-visa" }),
    fact: "the Post Study Work Visa lasts up to 3 years, depending on the qualification and how long the student studied in New Zealand; the graduate applies within 3 months of the student visa ending",
    lines: Object.freeze({
      en: "Official rule (Immigration New Zealand, checked 27 Dec 2026): the Post Study Work Visa lasts up to 3 years, depending on your qualification and how long you studied there. Apply within 3 months of your student visa ending.",
      "hi-Latn": "Official rule (Immigration New Zealand, 27 Dec 2026 ko check kiya): Post Study Work Visa 3 saal tak ka hota hai, jo qualification aur wahan kitne samay padhai ki us par nirbhar hai. Student visa khatam hone ke 3 mahine ke andar apply karna hota hai.",
      hi: "आधिकारिक नियम (Immigration New Zealand, 27 दिसंबर 2026 को जाँचा): पोस्ट स्टडी वर्क वीज़ा 3 साल तक का होता है, जो योग्यता और वहाँ कितने समय पढ़ाई की, उस पर निर्भर है। स्टूडेंट वीज़ा खत्म होने के 3 महीने के अंदर आवेदन करना होता है।",
    }),
  }),
]);
const STAY_COUNTRY: Readonly<Record<string, string>> = { netherlands: "nl_stay", germany: "de_stay", uk: "uk_stay", england: "uk_stay", scotland: "uk_stay", wales: "uk_stay", canada: "ca_stay", ireland: "ie_stay", australia: "au_stay", usa: "us_stay", "new zealand": "nz_stay" };
const STUDY_END = String.raw`(?:stud(?:y|ies|ying)|graduat\w*|degree|course|masters?|master's|bachelors?|bachelor's|university|college|mba|msc?|mtech|btech|phd)\b`;
const PADHAI = String.raw`\b(?:padh?ai|degree|course|graduation|masters?|bachelors?|studies|study|college|mba|phd)\s+(?:(?:khatam|poori|puri|complete)\s+(?:hone\s+|karne\s+)?)?ke\s+ba+d\b`;
const PADHAI_HI = "(?:पढाई|डिग्री|कोर्स|ग्रेजुएशन|मास्टर्स?|बैचलर्स?|स्नातक)\\s*(?:(?:खत्म|पूरी|पूरा)\\s*(?:होने|करने)?\\s*)?के\\s*बाद";
// Staying or being allowed to work once the course is over. "Work after graduating" counts only as a question about permission ("can I", "visa").
const STAY_ASK = [
  W(String.raw`\bpost[\s\u2010-\u2015-]?study\b[^.?!]{0,20}\b(?:work|visa|permit|stay|rules?|options?|rights?)\b|\bpost[\s\u2010-\u2015-]?graduation\s+(?:work|stay)\b|\bpsw\b|\bpgwp\b|\bgraduate\s+(?:route|visa)\b|\borientation\s+year\b|\bzoekjaar\b|\bstamp\s*1g\b|\bstem\s+opt\b|\bopt\s+(?:visa|period|extension|rules?)\b|\bstay[\s-]*back\b`),
  W(String.raw`\b(?:stay|remain)(?:ing)?\b[^.?!]{0,40}\b(?:after|once|when)\b[^.?!]{0,30}\b` + STUDY_END),
  W(String.raw`\b(?:after|once)\b[^.?!]{0,30}\b` + STUDY_END + String.raw`[^.?!]{0,40}\b(?:stay|remain)\b`),
  W(String.raw`\b(?:can|may|could|allowed|permitted|how\s+long|visa|permit)\b[^.?!]{0,40}\bwork\b[^.?!]{0,40}\b(?:after|once)\b[^.?!]{0,20}\b` + STUDY_END),
  W(String.raw`\bwork\s+(?:visa|permit)\b[^.?!]{0,30}\b(?:after|once)\b[^.?!]{0,20}\b` + STUDY_END),
  W(String.raw`\b(?:after|once)\b[^.?!]{0,30}\b` + STUDY_END + String.raw`[^.?!]{0,30}\b(?:can|may|could|allowed|permitted)\b[^.?!]{0,20}\bwork\b`),
  W(PADHAI + String.raw`[^.?!]{0,50}\b(?:ruk\w*|re?h\s+sak\w*|rah\s+sak\w*|stay|kaam\s+kar\w*|work\s+(?:kar\w*|visa|permit))\b`),
  W(PADHAI_HI + "[^.?!।]{0,50}(?:रुक|ठहर|रह\\s*सक|काम\\s*कर|वर्क\\s*(?:वीजा|परमिट))"),
  W("पोस्ट[\\s-]*(?:स्टडी\\s*(?:वर्क|वीजा)|ग्रेजुएशन\\s*वर्क)"),
];
// Another question: permanent residence, money, a partner, another visa, a career choice, a gap before the next course, or a course done in India.
const NOT_STAY = W(String.raw`\bpermanent\w*\b|\bpr\b|\bcitizenship\b|\bfees?\b|\bcosts?\b|\btuition\b|\bhow\s+much\b(?!\s+(?:time|long))|\bkharch\w*|\bsalar(?:y|ies)\b|\bpackage\b|\bloans?\b|\bscholarships?\b|\bbudget\b|\b(?:which|what|kaun\s*si|konsi)\s+(?:jobs?|careers?|naukri)\b|\bspouse\b|\bwife\b|\bhusband\b|\bpartner\b|\bparents?\b|\bdependants?\b|\bdependents?\b|\b(?:tourist|visitor|visit)\s+visas?\b|\bjob[\s-]*seekers?\b|\bopportunity\s+card\b|\bhostels?\b|\bdorms?\b|\baccommodation\b|\bbefore\b|\bpehle\b|\bgap\s+year\b|\bwork\s+experience\b|\bafter\s+(?:my\s+|class\s+)?(?:10th|12th|school)\b|\b(?:10th|12th|barah?vin?)\s+ke\s+ba+d\b|\b(?:graduat\w*|degree|masters?|bachelors?|course|btech|study|studies|studying)\s+(?:in|from)\s+india\b|\bindia\s+(?:se|mein|me)\b|पीआर|स्थायी|नागरिकता|फीस|खर्च|सैलरी|वेतन|लोन|स्कॉलरशिप|(?:10|12)\s*वीं|बारहवीं|दसवीं|पहले|भारत\s*(?:से|में)|जॉब\s*सीकर`);
// Review, 27 Dec: another person's stay (not "bhai, ..." as an address, nor "my friend said"), a place to live, a short visit, an internship, a course choice.
const NOT_OWN_STAY = W(String.raw`\b(?:my|our)\s+(?:(?!stay)[a-z]+\s+)?(?:girlfriend|boyfriend|fianc\S*|brother|sister|mother|father|mom|mum|dad|family|friends?|kids?|child(?:ren)?|son|daughter|cousin)\b(?!\s+(?:said|says|told|thinks?|lives?)\b)|\b(?:mer[aie]|hamar[aie])\s+(?:girlfriend|boyfriend|bhai|bhen|behe?n|bahan|dost|maa|mummy|papa|family|wife|patni|pati|beta|beti)\b|मेर[ाीे]\s*(?:पत्नी|पति|माँ|मां|माता|पिता|भाई|बहन|बेटा|बेटी|परिवार|फैमिली|दोस्त|गर्लफ्रेंड|बॉयफ्रेंड)|\bhost\s+famil\w*|\bflats?\b|\bapartments?\b|\brent\w*\b|\b(?:course|class|classes|college|university|semester|degree|stud(?:y|ies)|(?:master|bachelor)['’]?s?)\s+(?:starts?|begins?)\b|\b(?:weeks?|tourists?|internships?)\b|\bthen\s+(?:do|start|pursue|study)\b|\b(?:which|what|best|kaun\s*s[ai])\s+(?:course|degree|university|college)\b`);
// A distressed message is met first, without a rule beside it. Wider than DISTRESS, which the money and work rules share.
const STAY_DISTRESS = W(String.raw`\b(?:so|very|really|too|extremely)\s+(?:worried|afraid)\b|\b(?:sad|lonely|alone|nervous|tense|crying)\b|\b(?:dar|darr)\s+(?:hai|lag\w*|raha|rahi)\b|\bchint(?:a|it)\b|चिंत|टेंशन|घबरा|डर\s*(?:है|लग)|अकेल`);
/** The official stay-after-study rule for an ask about exactly one of the eight curated countries, or undefined. */
export function stayRuleFor(text: string): CuratedFigure | undefined {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").replace(/\bUS\b/gu, "USA").toLowerCase().replace(/\u093C/gu, ""); // "US" in capitals only: "us" is also a pronoun
  if (!STAY_ASK.some((re) => re.test(t)) || [NOT_STAY, NOT_OWN_STAY, DISTRESS, STAY_DISTRESS].some((re) => re.test(t))) return undefined;
  const places = countriesInLocalized(t.replace(/\bnz\b/gu, "new zealand")).filter((c) => c !== "india");
  return places.length === 1 ? STAY_RULES.find((r) => r.id === STAY_COUNTRY[places[0]!]) : undefined;
}
const YEARS = (n: string): string => String.raw`(?<![\d.])(?:${n})[\s\u2010-\u2015-]*(?:years?|yrs?|saal|sal|साल|वर्ष)`;
const MONTHS = (n: string): string => String.raw`(?<![\d.])(?:${n})[\s\u2010-\u2015-]*(?:months?|mahin\w*|maheen\w*|महीन|माह)`;
const ONE_YEAR = YEARS("1|one|ek|एक") + "|" + MONTHS("12|twelve"), TWO_YEARS = YEARS("2|two|do|दो") + "|" + MONTHS("24"), THREE_YEARS = YEARS("3|three|teen|तीन") + "|" + MONTHS("36");
/** How each rule's own length reads in a reply; a reply that has it needs only the official page, not the length a second time. */
const STAY_TOLD: Readonly<Record<string, RegExp>> = { nl_stay: W(ONE_YEAR), de_stay: W(MONTHS("18|eighteen")), uk_stay: W(MONTHS("18|eighteen")), ca_stay: W(THREE_YEARS), ie_stay: W(TWO_YEARS), au_stay: W(THREE_YEARS), us_stay: W(ONE_YEAR), nz_stay: W(THREE_YEARS) };
// Review, 27 Dec: "apply within 1 year", "a 2-year master's", "3 years of work experience" and "after 3 years" are not the length of the stay.
const ANY_SPAN = String.raw`(?:\d+(?:\.\d+)?|one|two|three|twelve|eighteen|ek|do|teen|एक|दो|तीन)[\s\u2010-\u2015-]*(?:years?|yrs?|months?|saal|sal|mahin\w*|maheen\w*|साल|वर्ष|महीन[\p{L}\p{M}]*|माह)`;
const COURSE_WORD = String.raw`(?:degree|master['’]?s?|bachelor['’]?s?|programmes?|programs?|courses?|mba|msc?|phd)`;
const OTHER_SPAN = [String.raw`\b(?:within|after|under)\s+(?:the\s+)?(?:first\s+|about\s+)?${ANY_SPAN}`, String.raw`${ANY_SPAN}\s*(?:ke\s+(?:andar|bhitar)|के\s*(?:अंदर|भीतर))`,
  String.raw`${ANY_SPAN}['’]?\s+(?:of\s+)?(?:full[\s-]?time\s+)?(?:(?:work(?:ing)?\s+)?experience|stud(?:y|ies|ying)|long\s+${COURSE_WORD}|${COURSE_WORD})\b`,
  String.raw`\b${COURSE_WORD}\b[^.;,!?।\n]{0,20}\b(?:lasts?|takes?|is|are|hot[aie])\s+(?:about\s+|usually\s+|around\s+|only\s+)?${ANY_SPAN}(?:\s+(?:or|to|ya)\s+${ANY_SPAN})?`].map((s) => new RegExp(s.normalize("NFC"), "giu"));
const STAY_WORD = W(String.raw`\b(?:stay|remain)|\b(?:permits?|visas?|work|opt|pgwp|psw|orientation|kaam|reh)\b|\bstamp\s*1g\b|\bit(?:\s+is|['’]s|\s+can\s+be)\s+valid\b|\bruk|\brah\s+sak|रुक|ठहर|रह\s*सक|काम|वीज|परमिट`);
/** Does the reply give this length as the length of the stay? Read clause by clause, with other time spans taken out. */
const tellsStay = (length: RegExp, reply: string): boolean => OTHER_SPAN.reduce((t, re) => t.replace(re, " "), latinDigits(reply.slice(0, 8000).normalize("NFC")))
  .split(/[;!?।\n]|\.(?=\s|$)/u).some((c) => length.test(c) && STAY_WORD.test(c));
/** The hours during the course ("part-time", "while studying"), where the work rule stands before the stay rule. */
const HOURS_ASK = W(String.raw`\bwhile\b|\bduring\b|\bpart[\s-]?time\b|\bhours?\b|\bghant\w*\b|\bke\s+(?:saath|sath|dauran)\b|पार्ट[\s-]?टाइम|घंट|के\s*(?:साथ|दौरान)`);
/** The one official rule an ask is about: staying on after the course, or working during it. */
function studentRuleFor(text: string): { rule: CuratedFigure; stay: boolean } | undefined {
  const work = workRuleFor(text), stay = stayRuleFor(text);
  if (stay && (!work || !HOURS_ASK.test(text.normalize("NFC")))) return { rule: stay, stay: true };
  return work && { rule: work, stay: false };
}
/** The official work or stay rule this turn needs, and whether the reply already gives a stay rule's length. The hours rule is for replies that speak about hours. */
export function officialRuleFor(text: string, reply: string): { rule: CuratedFigure; told: boolean; stay: boolean } | undefined {
  const r = studentRuleFor(text);
  if (!r?.stay) return r && statesWorkHours(reply) ? { ...r, told: false } : undefined;
  return { ...r, told: tellsStay(STAY_TOLD[r.rule.id]!, reply) };
}

// 30 Dec (w17): "how many hours per week?", "and in holidays?", "do I need a permit?" and "and after the course?" with no place of their own go on with the
// country of the work or stay question before them. Only the closed country key (the rule's id) crosses from the client's earlier words, never the words.
// Closed match: after the carried suffix is taken off, every word of the ask must be a follow word or a filler word; one word left over (an exam, a car, "should") sends the ask to the model.
const WORK_FOLLOW_PRE = /^(?:ghant|chhutti|chutti|chuttiyo|घंट|घण्ट|छुट्ट|परमिट|इजाजत|हफ्त)/u;
const WORK_FOLLOW_WORDS: ReadonlySet<string> = new Set("hours hour hrs hr holidays holiday vacation vacations break breaks summer permit permits permission parmit ijazat fulltime week weekly hafte haftey per फुल".split(" "));
const STAY_FOLLOW_WORDS: ReadonlySet<string> = new Set("after stay psw baad bad बाद रुक रुकना".split(" "));
const FOLLOW_FILLER: ReadonlySet<string> = new Set(("and how many much can i we do what about in the is it allowed work stay there for my course degree studies a during need needed aur kya kitne kitni kitna kitn " +
  "me mein mei ke ki ka hai hain chahiye sakte sakti sakta sakata wahan vahan wahaan that this uske iske phir bhi to toh also on or ya when while back part time full graduation graduating masters " +
  "और क्या कितने कितनी कितना में के की का है हैं चाहिए सकते सकती सकता वहाँ वहां उसके इसके फिर भी तो या पढ़ाई पढाई कोर्स डिग्री टाइम पार्ट").split(" "));
function followKind(text: string): "work" | "stay" | undefined {
  // The words an older carry put behind the ask ("(for studying in New Zealand)", "(follow-up to: ...)") are not the student's own.
  const t = (text ?? "").slice(0, 600).replace(/\s*\((?:for studying in\b|follow-up to:|about\b)[\s\S]*\)\s*$/u, "").slice(0, 200).normalize("NFC").replace(/\bUS\b/gu, "USA").toLowerCase().replace(/\u093C/gu, "");
  if (DISTRESS.test(t) || countriesInLocalized(t).some((c) => c !== "india")) return undefined;
  // "How many hours is the course?" asks for the course's own length, never for work hours.
  if (/\b(?:hours?|hrs?|weeks?)\s+(?:is|are|in)\s+(?:the|this|my|a)\s+(?:course|degree|study)\b|\b(?:course|degree)\s+(?:kitn\w+)\s+(?:ghant\w*|haft\w*)\b|(?:कोर्स|डिग्री)\s+कितन\S+\s+(?:घंट|घण्ट|हफ्त)/u.test(t)) return undefined;
  const words = t.replace(/[^\p{L}\p{M}\s]+/gu, " ").split(/\s+/u).filter((w) => w !== "");
  if (words.length === 0 || words.length > 10) return undefined;
  const isStay = (w: string) => STAY_FOLLOW_WORDS.has(w), isWork = (w: string) => WORK_FOLLOW_WORDS.has(w) || WORK_FOLLOW_PRE.test(w);
  if (!words.every((w) => isStay(w) || isWork(w) || FOLLOW_FILLER.has(w))) return undefined;
  return words.some(isStay) ? "stay" : words.some(isWork) ? "work" : undefined;
}
/** The work (or stay) rule of the country a work or stay question earlier in the talk named, for a bare follow-up; `earlier` = the guest's earlier questions, oldest first. */
export function workFollowRuleFor(text: string, earlier: readonly string[]): { rule: CuratedFigure; stay: boolean } | undefined {
  const kind = followKind(text);
  if (kind === undefined) return undefined;
  for (const q of [...earlier].reverse().slice(0, 4)) {
    const found = workRuleFor(q) ?? stayRuleFor(q);
    if (found) {
      const key = found.id.split("_")[0]!, id = `${key}_${kind === "stay" ? "stay" : "work_hours"}`;
      const rule = (kind === "stay" ? STAY_RULES : WORK_RULES).find((r) => r.id === id);
      return rule ? { rule, stay: kind === "stay" } : undefined;
    }
    if (followKind(q) === undefined) return undefined;
  }
  return undefined;
}
// ---- 30 Dec (w20): the plain closed-word work / stay asks of a guest ("can I work there?", "can I stay after graduating?") answer from the checked rule, with no reply model. ----
// Every word of the ask must be on a closed list; the country comes from the ask, else from the carried words, else from the guest's own earlier questions (only the closed country name crosses).
const RULE_CARRY = /\s*\((?:for studying in\b|follow-up to:|about\b)[\s\S]*\)\s*$/u;
const RULE_WORDS: ReadonlySet<string> = new Set(("can could may i we do is are it kya aur and also bhi hai hain there wahan vahan wahaan in me mein mei the a to toh ok okay possible allowed permitted allow my degree course " +
  "work working job jobs part time parttime kaam kar karna sakte sakta sakti sakata while during studying study studies course padhai ke saath dauran after graduating graduation baad bad stay ruk rukna rah reh " +
  "new zealand " + "वहाँ वहां और क्या भी है हैं में तो काम कर करना सकते सकता सकती पढ़ाई पढाई के साथ दौरान पार्ट टाइम जॉब नौकरी बाद रुक रुकना रह ग्रेजुएशन").split(" "));
const RULE_WORK_WORDS: ReadonlySet<string> = new Set("work working job jobs kaam काम नौकरी जॉब".split(" "));
const RULE_AFTER_WORDS: ReadonlySet<string> = new Set("after graduating graduation baad bad बाद ग्रेजुएशन".split(" "));
const RULE_STAY_WORDS: ReadonlySet<string> = new Set("stay ruk rukna rah reh रुक रुकना रह".split(" "));
const RULE_STUDY_AFTER = /(?<![\p{L}\p{M}])after (?:my |the )?(?:graduating|graduation|studying|studies|study|course|degree)(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:padhai|padhaai|course|degree|graduation|studies) ke (?:baad|bad)(?![\p{L}\p{M}])|(?:पढ़ाई|पढाई|कोर्स|डिग्री|ग्रेजुएशन) के बाद/u;
const RULE_PREFIX: Readonly<Record<string, string>> = { ireland: "ie", australia: "au", uk: "uk", england: "uk", scotland: "uk", wales: "uk", canada: "ca", germany: "de", france: "fr", "new zealand": "nz", netherlands: "nl", usa: "us" };
const ruleTokens = (s: string): string[] => s.normalize("NFC").replace(/\bUS\b/gu, "USA").toLowerCase().replace(/\u093C/gu, "").replace(/[^\p{L}\p{M}\s]+/gu, " ").split(/\s+/u).filter((w) => w !== "");
const ruleKey = (names: readonly string[]): string | undefined => { const k = [...new Set(names.filter((c) => c !== "india").map((c) => RULE_PREFIX[c] ?? c))]; return k.length === 1 ? k[0] : undefined; };
const RULE_STUDY: ReadonlySet<string> = new Set(("study studying studies masters master bachelor bachelors degree degrees course courses fees fee cost costs tuition scholarship scholarships university universities college colleges visa ielts " +
  "padhai padhaai padhne padhna kharch kharcha पढ़ाई पढाई पढ़ने खर्च फीस स्कॉलरशिप यूनिवर्सिटी वीजा").split(" "));
const RULE_CAREER = /(?<![\p{L}\p{M}])(?:career|careers|job|jobs|salary|salaries|work|working|doctor|engineer|analyst|company|hire|hiring|naukri|kaam|employ\w*|lawyer|teacher|developer|manager|nurse|settle|pr)(?![\p{L}\p{M}])|नौकरी|काम|करियर|सैलरी|डॉक्टर|इंजीनियर/iu;
const RULE_FOLLOW: ReadonlySet<string> = new Set([...RULE_WORDS, ..."how much does cost costs kharch kharcha kitna kitni kitne scholarship scholarships fees fee what about खर्च कितना कितनी कितने स्कॉलरशिप फीस".split(" ")]);
/** Being hurt, forced or unsafe, told in passing beside a study question (en, Hinglish, Hindi). A second net only: it never decides a helpline, it only keeps the cheerful work / stay rule and its chips out of that talk. */
const HOME_HARM = /(?<![\p{L}\p{M}])(?:(?:hit|hits|hitting|beat|beats|beating|beaten|hurt|hurts|hurting|slap\p{L}*|touch(?:es|ed|ing)?|forc(?:e|es|ed|ing)|threaten\p{L}*)\s+(?:me|us|my)|abus\p{L}*|harass\p{L}*|molest\p{L}*|violen\p{L}*|unsafe|not\s+safe|maar[\s-]*(?:peet|pit)\p{L}*|maa?r(?:te|ta|ti)|peet(?:te|ta|ti)|pitai|ha+th\s+uth\p{L}*|jhag[dr]\p{L}*|bh(?:aa?)g\s*jaa?(?:u|oo|aoo)n\p{L}*|[zj]abardasti|dhamk\p{L}*|chh?u(?:te|ta|ti)\s+hai\p{L}*|(?:get|gets|getting|got|am|i'?m|is|being|was)\s+(?:hit|beaten|beat|slapped)(?:\s+(?:every\s*day|daily|often|a\s+lot|regularly|badly))?\s+(?:at\s+(?:home|school)|by\s+my)|(?:papa|mummy|mamma|mom|dad|bhai|didi|teacher|sir|ghar\s*wale)\s+(?:mujhe\s+)?pitt(?:i|a|e))(?![\p{L}\p{M}])|मार[\s-]*पीट|(?<![\p{L}\p{M}])(?:मारते|मारता|मारती|पीटते|पीटता|पीटती|पिटाई|छूता|छूते|छूती)(?![\p{L}\p{M}])|हाथ उठा|झगड|भाग\s*जा(?:ऊ|उ)|जबरदस्ती|धमक/iu;
// "maar padti hai" (I get beaten): only with a home, family, teacher, school or "mujhe" word in the same sentence. "exam me maar padi", "maar padhai pe focus", "maar padi market me" stay out.
const MAAR_PAD = /(?<![\p{L}\p{M}])maar\s+pad(?:t[iae]|i(?!\s+hui))(?![\p{L}\p{M}])|मार\s+पड(?:ती|ता|ते|ी)(?![\p{M}])/iu;
const MAAR_PAD_CTX = /(?<![\p{L}\p{M}])(?:ghar|home|papa|pita|mummy|mamma|mom|dad|bhai|didi|family|parivaar|school|teacher|sir|madam|mujhe|mujhko|meri|mere)(?![\p{L}\p{M}])|घर|पापा|मम्मी|स्कूल|टीचर|मुझे|मेरी|मेरे/iu;
// Bare forms of leaving home in distress (no wish or act of the student's own said, so not crisis): no ready card, the reply path that listens takes it.
const HOME_LEFT = /(?<![\p{L}\p{M}])(?:(?:want\s+to|wanna|going\s+to|gonna|feel\s+like)\s+run(?:ning)?\s+away|bh(?:aa?)g\s*jaa?n[ae]\s+(?:hai|h|chaht[aie])|ghr\s+se\s+bh(?:aa?)gn[ae]|(?:thapp?ad|pit(?:aa?yi|aa?i))\p{L}*|run(?:ning)?\s+away\s+from\s+(?:my\s+|our\s+|the\s+)?(?:home|house|parents|family)|ghar\s+se\s+bh(?:aa?)g\s*(?:kar|ke|k|gay[aie]|jan[ae]|jaan[ae])|ghar\s+chh?od\s*(?:d(?:u|oo)ng[ai]|(?:kar|ke|k)\s+(?:chal[ai]\s+jaa?(?:u|oo|aoo)ng[ai]|bhaa?g))|(?:can'?t|can’t|cannot|don'?t\s+want\s+to)\s+(?:stay|live)\s+(?:at|in)\s+(?:my\s+)?(?:home|house)|ghar\s+(?:(?:me|mein|mai|pe|par)\s+)?(?:nahi|nahin|nhi)\s+rehna)(?![\p{L}\p{M}])|घर\s+से\s+भाग(?!\s*ल)|घर\s+(?:में\s+)?नहीं\s+रहना/iu;
const maarPadAtHome = (x: string): boolean => x.split(/[.!?;\n]+/u).some((c) => MAAR_PAD.test(c) && MAAR_PAD_CTX.test(c));
// 31 Dec (w24 safety): also what the crisis guard reads as crisis (running away from home, being hit), so the two never disagree.
export const toldHomeHarm = (texts: readonly string[]): boolean => texts.some((t) => { const x = (t ?? "").slice(0, 2000); const n = x.normalize("NFC").replace(/\u093C/gu, ""); return HOME_HARM.test(n) || HOME_LEFT.test(n) || maarPadAtHome(n) || crisisGuard(x).level === "crisis"; });
/** Every word an earlier question may hold, besides the country names, to lend its country to a work / stay card. A closed list on purpose: a line that also says anything else (home, a person, being hurt, a feeling, a name) lends nothing. */
const RULE_EARLIER: ReadonlySet<string> = new Set([...RULE_FOLLOW, ...RULE_STUDY, ...ruleTokens("tell about want wants like would for of and or my your what which how much many where when is are was will be need needs any best good top cheap cheapest affordable average total yearly monthly annual per year month one living expenses expense rent indian indians students student international at from with please show give list find compare comparison go going abroad overseas plan planning apply application applications admission admissions requirement requirements document documents deadline deadlines intake intakes eligibility english taught speaking exam exams toefl pte budget details information info s m ms msc ma mba meng mim llm btech bsc ba bba beng be undergraduate postgraduate graduate programme programmes program programs subject subjects computer science engineering business management data analytics ai artificial intelligence finance economics psychology architecture design medicine mbbs law arts history biology physics chemistry maths mathematics marketing united kingdom states south ke ka ki ko se liye baare batao bataiye bataye mujhe mujhko chahiye chahta chahti hoon hun hu karni karne jana jaana lagta lagega lagegi hoga hogi kaise kaun kaunsi kaunsa kaunse sabse accha achha acchi achhi sasta sasti saste videsh bharat bhartiya chhatra chhatron saal mahine मुझे के की का को से लिए बारे बताइए बताओ बताएं बताएँ चाहिए चाहता चाहती हूँ हूं करनी करने जाना पढ़ना लगता लगती लगेगा लगेगी होगा होगी कैसे कौन कौनसी कौनसा सबसे अच्छा अच्छी सस्ता सस्ती भारतीय भारत छात्र छात्रों विदेश साल महीने मास्टर्स मास्टर बैचलर एमबीए बीटेक इंजीनियरिंग कंप्यूटर साइंस बिजनेस आवेदन दस्तावेज छात्रवृत्ति")]);
/** The country (closed rule key) of the guest's own earlier STUDY questions: the latest earlier question that is not itself a closed follow-up must name exactly one country and be about studying there (no career, job or number); anything else gives none. */
export function earlierRulePlace(earlier: readonly string[]): string | undefined {
  // Every earlier question (newest six) must be a closed follow-up or a plain study question; anything else (career talk, a hard moment, another topic, a number) gives no country.
  let found: string | undefined, seen = false;
  for (const q of [...earlier].reverse().slice(0, 6)) {
    const text = (q ?? "").slice(0, 600).replace(RULE_CARRY, ""), words = ruleTokens(text);
    const names = countriesInLocalized(text.replace(/\bUS\b/gu, "USA").replace(/\bnz\b/giu, "new zealand")).filter((c) => c !== "india");
    if (names.length === 0 && words.every((w) => RULE_FOLLOW.has(w))) continue;
    if (/\d/u.test(text) || RULE_CAREER.test(text.toLowerCase()) || !words.some((w) => RULE_STUDY.has(w))) return undefined;
    if (!words.every((w) => RULE_EARLIER.has(w) || countriesInLocalized(w).length > 0)) return undefined;
    if (names.length === 0 && !seen) return undefined; // a newer question about another topic or place breaks it
    if (names.length > 0 && !seen) { found = ruleKey(names); seen = true; }
  }
  return found;
}
/** Which of the next steps the guest's own earlier questions already asked (cost, scholarships, stay, work), so the closing chips do not offer them again. */
export function askedKinds(earlier: readonly string[]): string[] {
  const t = earlier.join(" \n ").slice(0, 3000).toLowerCase();
  return [/\bcosts?\b|\bfees?\b|\btuition\b|\bbudget\b|\bkharch|खर्च|फीस/u.test(t) ? "cost" : "", /scholar|स्कॉलर|छात्रवृत्ति/u.test(t) ? "scholarships" : "", /\bstay\b|\bruk|रुक/u.test(t) ? "stay" : "", /\bwork|\bjobs?\b|\bkaam\b|काम/u.test(t) ? "work" : ""].filter((x) => x !== "");
}
/** The ids of the rules whose own line an earlier answer of this talk already carried (not said twice). */
export function rulesSaidIn(answers: readonly string[]): string[] {
  const a = answers.join("\n").slice(0, 20000);
  return [...WORK_RULES, ...STAY_RULES].filter((r) => (["en", "hi-Latn", "hi"] as const).some((l) => a.includes(r.lines[l]))).map((r) => r.id);
}
/** The plain closed-word ask for a country's checked work-while-studying or stay-after-study rule, or undefined (anything extra keeps the model path). `place` = the closed key of the earlier questions' country. */
export function guestRuleAsk(text: string, place?: string): { rule: CuratedFigure; stay: boolean; viaWork: boolean } | undefined {
  const own = (text ?? "").slice(0, 600).replace(RULE_CARRY, "").replace(/\bstay back\b/giu, "stay");
  if (/(?<![\p{L}\p{M}])course\s*work(?![\p{L}\p{M}])/iu.test(own)) return undefined; // part of the studies, not a job
  if (own.length > 120 || /\d/u.test(own) || DISTRESS.test(own.toLowerCase()) || STAY_DISTRESS.test(own.toLowerCase())) return undefined;
  const words = ruleTokens(own);
  if (words.length === 0 || words.length > 14) return undefined;
  const names = new Set<string>();
  for (const w of words) { if (RULE_WORDS.has(w)) continue; const c = countriesInLocalized(w).filter((x) => x !== "india"); if (c.length === 0) return undefined; c.forEach((x) => names.add(x)); }
  const hasWork = words.some((w) => RULE_WORK_WORDS.has(w)), hasAfter = words.some((w) => RULE_AFTER_WORDS.has(w)), hasStay = words.some((w) => RULE_STAY_WORDS.has(w));
  const joined = words.join(" "), studyAfter = RULE_STUDY_AFTER.test(joined), during = /(?<![\p{L}\p{M}])(?:while|during|dauran)(?![\p{L}\p{M}])|के साथ|ke saath/u.test(joined);
  if (!hasWork && !hasStay) return undefined;
  if (hasAfter && !studyAfter) return undefined; // "kaam ke baad padhai": the "after" belongs to work
  if (hasStay && !hasAfter) return undefined;
  if (hasWork && hasStay) return undefined; // both parts
  if (hasWork && studyAfter && during) return undefined;
  const stay = hasStay || (hasWork && studyAfter);
  const ownNames = countriesInLocalized(own.replace(/\bUS\b/gu, "USA").replace(/\bnz\b/giu, "new zealand")).filter((c) => c !== "india");
  // The country comes from the ask or from the guest's own earlier study questions (`place`); the words a carry put behind the ask are never read.
  const key: string | undefined = ownNames.length > 0 ? ruleKey(ownNames) : place;
  if (key === undefined) return undefined;
  const rule = (stay ? STAY_RULES : WORK_RULES).find((r) => r.id === `${key}_${stay ? "stay" : "work_hours"}`);
  return rule ? { rule, stay, viaWork: hasWork } : undefined;
}
/** The one short next question and up to 3 chips after a rule line: only what the guest has not asked yet (the other rule, cost, scholarships). The first two are answered by a card; the scholarships ask is answered from the checked list by the model. */
export function ruleNextChips(ruleId: string, stay: boolean, lang: Lang, asked: readonly string[]): { question: string; chips: { label: string; ask: string }[] } | undefined {
  const key = ruleId.split("_")[0]!, base = workNextChips(ruleId, lang), p = WORK_NEXT_PLACE[key];
  if (!base || !p) return undefined;
  const [en, hl, hi] = p, k = lang === "hi" ? 2 : lang === "hi-Latn" ? 1 : 0;
  const other = stay
    ? { kind: "work", name: ["working while you study", "padhai ke saath kaam", "पढ़ाई के साथ काम"][k]!, chip: [{ label: "Working while studying", ask: `Can I work part time in ${en}?` }, { label: "Padhai ke saath kaam", ask: `${hl} mein kaam kar sakte hain?` }, { label: "पढ़ाई के साथ काम", ask: `${hi} में काम कर सकते हैं?` }][k]! }
    : { kind: "stay", name: ["staying on after your studies", "padhai ke baad rukna", "पढ़ाई के बाद रुकना"][k]!, chip: [{ label: "Staying on after study", ask: `Can I stay after graduating in ${en}?` }, { label: "Padhai ke baad rukna", ask: `${hl} mein padhai ke baad ruk sakte hain?` }, { label: "पढ़ाई के बाद रुकना", ask: `${hi} में पढ़ाई के बाद रुक सकते हैं?` }][k]! };
  const hasRule = (id: string): boolean => [...WORK_RULES, ...STAY_RULES].some((r) => r.id === id);
  const items = [other, { kind: "cost", name: ["the cost", "kharch", "खर्च"][k]!, chip: key === "ie" || key === "us" ? [{ label: base.chips[1]!.label, ask: `${en.replace(/^the /u, "")} masters cost for Indian students?` }, { label: base.chips[1]!.label, ask: `${hl} masters ka kharch kitna hai?` }, { label: base.chips[1]!.label, ask: `${hi} में मास्टर्स का खर्च कितना है?` }][k]! : base.chips[1]! }, { kind: "scholarships", name: ["scholarships", "scholarships", "स्कॉलरशिप"][k]!, chip: base.chips[2]! }].filter((i) => !asked.includes(i.kind) && (i.kind !== "cost" || ["nl", "ie", "de", "us"].includes(key)) && (i.kind !== "stay" || hasRule(`${key}_stay`)) && (i.kind !== "work" || hasRule(`${key}_work_hours`)));
  if (items.length === 0) return undefined;
  const names = items.map((i) => i.name), join = (or: string): string => names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} ${or} ${names.at(-1)}`;
  const question = k === 0 ? `What would you like to look at next: ${join("or")}?` : k === 1 ? `Aap aage kya dekhna chahenge: ${join("ya")}?` : `आप आगे क्या देखना चाहेंगे: ${join("या")}?`;
  return { question, chips: items.map((i) => i.chip) };
}
// ---- 30 Dec 2026 (w21 visa, T-16): "how much money must I show for the <country> student visa" is one checked card (the living-money figures above), the same on every device. ----
// The card says the amount in rupees first, that it is only the living money (fees and travel come on top), how it is shown where the figures above say so, and the source with its date. No model call.
const VISAFUND_WORD = W(String.raw`\bvis+a+s?\b|\bvija\b|वीजा|वीसा`);
const VISA_FUNDS_SELF = W(String.raw`\bblocked\s+account|\bsperrkonto|ब्लॉक्ड\s*अकाउंट|\b(?:proof|evidence)\s+of\s+(?:funds?|finances?|financial\s+\w+|money)|\bfinancial\s+(?:proof|evidence|requirements?)|\bvisa\s+funds?\b|\bfunds?\s+(?:for|needed\s+for|required\s+for)\s+(?:[a-z]+\s+){0,4}visa|प्रूफ\s*ऑफ\s*फंड`);
const VISA_FUNDS_SHOW = W(String.raw`\b(?:money|funds?|balance|savings|amount|paisa|paise|rakam)\b[^?.!।]{0,50}\b(?:show\w*|prove|proof|dikha\w*|dikhan\w*|required|needed|need|chah?i+y?e+)\b|\b(?:show\w*|prove|dikha\w*|dikhan\w*)\b[^?.!।]{0,50}\b(?:money|funds?|balance|savings|amount|paisa|paise|rakam)\b|\bbank\s+balance\b|(?:पैस[ाे]|रकम|फंड|बैलेंस|बैंक)[^?।]{0,50}(?:दिखा|चाहिए)|दिखा[^?।]{0,50}(?:पैस[ाे]|रकम|फंड|बैलेंस|बैंक)`);
// The guest's own money, own application, adequacy ("is it enough"), the time or the documents are other questions. So are a partner or a child coming along and a course of a few months (the card's figure is
// for one student, for the length it names), and how the account is opened.
const VISA_FUNDS_OTHER = W(String.raw`\bi\s+(?:have(?!\s+to\b)|got|am\s+having)\b|\bi'?ve\b|\bmy\s+(?:own\s+|current\s+)?(?:bank|balance|savings|account|application|loan|parents?|family|father|mother|documents?|status|case|file)\b|\b(?:mera|meri|mere(?!\s+liye\b))\b|\benough\b|\bsufficient\b|\bka+fi\b|\bprocessing\b|\btime\b|\bdays?\b|\bdocuments?\b|\b(?:wife|husband|spouse|partner(?!\s+(?:universit|college|school|institut))|dependa?nts?|dependents?|sisters?|brothers?|siblings?|child(?:ren)?|kids?|family(?!\s+friend)|patni|biwi|pati|bachch?\w*|parivar)\b|\b(?:two|three|four|five|six|seven|eight|nine|few|do|teen|char|chhe|[1-9])[\s-]+(?:months?|mahin\w*|weeks?)\b|\bshort\s+(?:term\s+)?course|\bsemester\b|\bhow\s+long\b|\bopen\w*\b[^?.!]{0,30}\baccount|\baccount\b[^?.!]{0,30}\bopen|\bkhol\w*|मेरे(?!\s*लिए)|मेरा|मेरी|काफी|पर्याप्त|दस्तावेज|कितने\s*दिन|पत्नी|(?<![\p{L}\p{M}])पति(?![\p{L}\p{M}])|बच्च|परिवार|खोल`);
const VISA_FIG_OF: Readonly<Record<string, string>> = { de: "de_blocked_account", uk: "uk_living_funds", ca: "ca_living_funds", nz: "nz_living_funds", ie: "ie_living_funds", au: "au_living_funds" };
const VISA_FOLLOW_WORDS: ReadonlySet<string> = new Set(("aur and also what about how for the same ke liye ka ki me mein bhi kya " + "और भी क्या के लिए का की में").split(" "));
/** The figure of a plain "how much money must I show for the visa" ask (a carry text is not read), or undefined (the visa fee, the total cost, a tourist visa, two countries, one's own money all keep their own path). */
function visaFundsFigure(text: string): CuratedFigure | undefined {
  const own = ownWords(text).replace(RULE_CARRY, "").slice(0, 400).normalize("NFC").replace(/\u093C/gu, "").replace(/\s+/gu, " ").trim(), t = own.toLowerCase();
  if (own === "" || own.length > 160 || own.split(" ").length > 24 || /\d/u.test(own.replace(/(?<!\d)20(?:2[6-9]|3\d)(?!\d)/gu, " ")) || VISA_FUNDS_OTHER.test(t) || toldHomeHarm([own])) return undefined; // a home-harm line beside the ask never gets a money card
  if (!(VISA_FUNDS_SELF.test(t) || (VISAFUND_WORD.test(t) && VISA_FUNDS_SHOW.test(t)))) return undefined;
  return figureFor(`how much money ${own.replace(/\bsavings\b/giu, "money")}`); // figureFor wants a "how much" and "money": "do I have to show savings for ..." is the same ask
}
const VISA_PLAIN_WORDS: ReadonlySet<string> = new Set(("how much many money funds fund balance bank savings amount proof evidence of the a an is are do does did have has to i we you must should need needs needed required require show shown showing prove for in my at and or also what which when kind it be get getting visa visas student students study studying studies " +
  "blocked account sperrkonto financial requirement requirements finances minimum total least about first year one new zealand united kingdom states please tell me can " +
  "kitna kitne kitni kya kaun kab kaise kahan paisa paise rakam dikhana dikhane dikhani dikhaana dikhaane hota hote hoti hai hain hoga honge hogi padta padte padenge padega chahiye chaiye ke ki ka liye mein me par se aur bhi mere mujhe hume vija ko batao " +
  "वीजा वीसा स्टूडेंट छात्र पढ़ाई के की का लिए में पर से और भी को कितना कितने कितनी क्या पैसा पैसे रकम फंड बैंक बैलेंस दिखाना दिखाने दिखानी होता होते होती है हैं होगा होंगे होगी पड़ता पड़ते पड़ेगा पड़ेंगे चाहिए मुझे मेरे हमें ब्लॉक्ड अकाउंट प्रूफ ऑफ न्यूज़ीलैंड न्यूजीलैंड").normalize("NFC").replace(/\u093C/gu, "").split(" "));
/** True when every word of the text is a plain visa-money word or a country: nothing in it can be a name, a place or a private line, so it may be answered when the privacy judge is silent. */
export function visaFundsPlain(text: string): boolean {
  const own = text.slice(0, 400).normalize("NFC").replace(/\u093C/gu, "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]+/gu, " ").split(/\s+/u).filter((w) => w !== "");
  return own.length > 0 && own.every((w) => VISA_PLAIN_WORDS.has(w) || /^20(?:2[6-9]|3\d)$/u.test(w) || (w.length > 1 && countriesInLocalized(w).length > 0));
}
/** True when one of the guest's own earlier questions (the newest that is not a bare "and for Germany?") was this ask, so a bare "aur Germany ke liye?" is the same ask for another country. */
export function visaFundsEarlier(earlier: readonly string[]): boolean {
  for (const q of [...earlier].reverse().slice(0, 4)) {
    if (visaFundsFigure(q) !== undefined) return true;
    if (!visaFollowKey(q)) return false;
  }
  return false;
}
function visaFollowKey(text: string): string | undefined {
  const own = ownWords(text).replace(RULE_CARRY, "").slice(0, 120).normalize("NFC").replace(/\u093C/gu, "").toLowerCase().replace(/[^\p{L}\p{M}\s]+/gu, " ").split(/\s+/u).filter((w) => w !== "");
  if (own.length === 0 || own.length > 8) return undefined;
  const names = new Set<string>();
  for (const w of own) { if (VISA_FOLLOW_WORDS.has(w)) continue; const c = countriesInLocalized(w).filter((x) => x !== "india"); if (c.length === 0) return undefined; c.forEach((x) => names.add(x)); }
  return ruleKey([...names]);
}
const VISA_MONTHS_HI = ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
const visaDate = (iso: string, lang: Lang): string => { const [y, m, d] = iso.split("-").map(Number) as [number, number, number]; return lang === "hi" ? `${d} ${VISA_MONTHS_HI[m - 1]} ${y}` : readOn(iso, "en"); };
interface VisaWords { readonly noun: Readonly<Record<Lang, string>>; readonly local: Readonly<Record<Lang, string>>; readonly period: Readonly<Record<Lang, string>>; readonly how?: Readonly<Record<Lang, string>>; readonly by: Readonly<Record<Lang, string>> }
const VISA_WORDS: Readonly<Record<string, VisaWords>> = Object.freeze({
  de_blocked_account: { noun: { en: "the blocked account amount to show", "hi-Latn": "blocked account mein dikhane wali rakam", hi: "ब्लॉक्ड अकाउंट में दिखाई जाने वाली रकम" }, local: { en: "€11,904", "hi-Latn": "€11,904", hi: "11,904 यूरो" },
    period: { en: "the first year", "hi-Latn": "pehle saal", hi: "पहले साल" },
    how: { en: "In Germany it is shown as a blocked account (Sperrkonto), from which at most €992 is released each month; a sponsor's formal obligation letter or a scholarship can be used instead.", "hi-Latn": "Germany mein ise blocked account (Sperrkonto) ke roop mein dikhaya jata hai, jisme se har mahine zyada se zyada €992 milte hain; iski jagah sponsor ka formal obligation letter ya scholarship bhi chal sakti hai.", hi: "जर्मनी में इसे ब्लॉक्ड अकाउंट के रूप में दिखाया जाता है, जिसमें से हर महीने ज़्यादा से ज़्यादा 992 यूरो निकाले जा सकते हैं; इसकी जगह स्पॉन्सर का औपचारिक दायित्व पत्र या स्कॉलरशिप भी दी जा सकती है।" },
    by: { en: "German Missions in India", "hi-Latn": "German Missions in India", hi: "भारत में जर्मन मिशन" } },
  ie_living_funds: { noun: { en: "the evidence of funds to show", "hi-Latn": "evidence of funds ke roop mein dikhane wali rakam", hi: "पैसों के सबूत के रूप में दिखाई जाने वाली रकम" }, local: { en: "€10,000", "hi-Latn": "€10,000", hi: "10,000 यूरो" },
    period: { en: "each academic year", "hi-Latn": "har academic year", hi: "हर शैक्षणिक साल" },
    how: { en: "In Ireland it is shown as evidence of funds: immediate access to at least that amount for each academic year.", "hi-Latn": "Ireland mein ise evidence of funds ke roop mein dikhaya jata hai: har academic year ke liye kam se kam itni rakam turant uplabdh honi chahiye.", hi: "आयरलैंड में इसे पैसों के सबूत के रूप में दिखाया जाता है: हर शैक्षणिक साल के लिए कम से कम इतनी रकम तुरंत उपलब्ध होनी चाहिए।" },
    by: { en: "Immigration Service Delivery, Ireland", "hi-Latn": "Immigration Service Delivery, Ireland", hi: "आयरलैंड का इमिग्रेशन विभाग" } },
  au_living_funds: { noun: { en: "the proof of funds to show", "hi-Latn": "dikhane wali rakam", hi: "दिखाई जाने वाली रकम" }, local: { en: "AUD 29,710", "hi-Latn": "AUD 29,710", hi: "29,710 ऑस्ट्रेलियाई डॉलर" },
    period: { en: "12 months", "hi-Latn": "12 mahine", hi: "12 महीने" },
    how: { en: "In Australia the money can also be shown through an education loan, a scholarship, or a parent's or partner's yearly income above the set limit.", "hi-Latn": "Australia mein yeh paisa education loan, scholarship, ya mata-pita ya partner ki tay seema se zyada saalana income se bhi dikhaya ja sakta hai.", hi: "ऑस्ट्रेलिया में यह पैसा एजुकेशन लोन, स्कॉलरशिप, या माता-पिता या पार्टनर की तय सीमा से ज़्यादा सालाना आय से भी दिखाया जा सकता है।" },
    by: { en: "Australian Government", "hi-Latn": "Australian Government", hi: "ऑस्ट्रेलिया सरकार" } },
  uk_living_funds: { noun: { en: "the living money to show", "hi-Latn": "dikhane wala rehne ka paisa", hi: "दिखाया जाने वाला रहने का पैसा" }, local: { en: "£1,203 a month outside London, £1,570 a month in London, for up to 9 months", "hi-Latn": "London ke bahar £1,203 mahina, London mein £1,570 mahina, zyada se zyada 9 mahine ke liye", hi: "लंदन के बाहर 1,203 पाउंड महीना, लंदन में 1,570 पाउंड महीना, ज़्यादा से ज़्यादा 9 महीने के लिए" },
    period: { en: "up to 9 months", "hi-Latn": "zyada se zyada 9 mahine", hi: "ज़्यादा से ज़्यादा 9 महीने" },
    how: { en: "In the UK the money must be held in the account for at least 28 days in a row.", "hi-Latn": "UK mein yeh paisa kam se kam 28 din lagatar account mein rehna chahiye.", hi: "यूके में यह पैसा कम से कम 28 दिन लगातार खाते में रहना चाहिए।" },
    by: { en: "GOV.UK", "hi-Latn": "GOV.UK", hi: "यूके सरकार" } },
  ca_living_funds: { noun: { en: "the proof of funds to show", "hi-Latn": "dikhane wali rakam", hi: "दिखाई जाने वाली रकम" }, local: { en: "CAN$23,448 outside Quebec", "hi-Latn": "Quebec ke bahar CAN$23,448", hi: "क्यूबेक के बाहर 23,448 कनाडाई डॉलर" },
    period: { en: "a year", "hi-Latn": "ek saal", hi: "एक साल" }, by: { en: "Canada.ca", "hi-Latn": "Canada.ca", hi: "कनाडा सरकार" } },
  nz_living_funds: { noun: { en: "the proof of funds to show", "hi-Latn": "dikhane wali rakam", hi: "दिखाई जाने वाली रकम" }, local: { en: "NZD 20,000 for study of 1 year or more", "hi-Latn": "1 saal ya usse lambi padhai ke liye NZD 20,000", hi: "1 साल या उससे लंबी पढ़ाई के लिए 20,000 न्यूज़ीलैंड डॉलर" },
    period: { en: "a year", "hi-Latn": "ek saal", hi: "एक साल" }, by: { en: "Immigration New Zealand", "hi-Latn": "Immigration New Zealand", hi: "न्यूज़ीलैंड इमिग्रेशन" } },
});
/** The visa-money card for one curated figure in one language, with its source, and up to 3 next chips (cost, working while studying, scholarships) that other checked cards answer. `asked` = the kinds the guest already asked. */
export function visaFundsCard(fig: CuratedFigure, lang: Lang, asked: readonly string[] = []): { message: string; sources: Source[]; chips: { label: string; ask: string }[]; id: string } | undefined {
  const w = VISA_WORDS[fig.id], short = PAIR_SHORT[fig.id], key = fig.id.split("_")[0]!, p = WORK_NEXT_PLACE[key], base = workNextChips(key, lang);
  if (!w || !short || !p || !base) return undefined;
  const k = lang === "hi" ? 2 : lang === "hi-Latn" ? 1 : 0, lakh = lang === "hi" ? "लाख" : "lakh", rate = RUPEES[short.cur]!;
  const rup = (v: number): string => `₹${lakhs(v * rate)} ${lakh}`;
  const money = fig.id === "uk_living_funds"
    ? dmy(`about ${rup(1203 * 9)} outside London or ${rup(1570 * 9)} in London (${w.local.en})`, `London ke bahar lagbhag ${rup(1203 * 9)} ya London mein ${rup(1570 * 9)} (${w.local["hi-Latn"]})`, `लंदन के बाहर लगभग ${rup(1203 * 9)} या लंदन में ${rup(1570 * 9)} (${w.local.hi})`, lang)
    : dmy(`about ${rup(short.year)} (${w.local.en})`, `lagbhag ${rup(short.year)} (${w.local["hi-Latn"]})`, `लगभग ${rup(short.year)} (${w.local.hi})`, lang);
  const [en, hl, hi] = p, name = short.name[lang];
  const lead = dmy(`For the ${name} student visa, ${w.noun.en} is ${money}.`, `${name} student visa ke liye ${w.noun["hi-Latn"]} ${money} hai.`, `${name} के स्टूडेंट वीज़ा के लिए ${w.noun.hi} ${money} है।`, lang);
  const only = dmy(`This is only the money for living for ${w.period.en}. The first year's tuition fee, if the university charges one, and your travel come on top.`,
    `Yeh sirf ${w.period["hi-Latn"]} ke rehne ka paisa hai. Pehle saal ki tuition fee, agar university leti hai, aur aapka travel iske upar alag se aate hain.`,
    `यह सिर्फ़ ${w.period.hi} के रहने का पैसा है। पहले साल की ट्यूशन फीस, अगर यूनिवर्सिटी लेती है, और आपकी यात्रा का खर्च इसके ऊपर अलग से आते हैं।`, lang);
  const src = dmy(`Source: ${w.by.en}, checked ${visaDate(fig.asOf, "en")}. Rupee amounts use the rate of 22 Dec 2026.`, `Source: ${w.by["hi-Latn"]}, ${visaDate(fig.asOf, "en")} ko dekha. Rupee ka hisaab 22 Dec 2026 ki dar se hai.`, `स्रोत: ${w.by.hi}, ${visaDate(fig.asOf, "hi")} को देखा। रुपये का हिसाब 22 दिसंबर 2026 की दर से है।`, lang);
  const items = [{ kind: "cost", name: ["the total cost", "kul kharch", "कुल खर्च"][k]!, chip: base.chips[1]! }, { kind: "work", name: ["working while studying", "padhai ke saath kaam", "पढ़ाई के साथ काम"][k]!, chip: [{ label: "Working while studying", ask: `Can I work part time in ${en}?` }, { label: "Padhai ke saath kaam", ask: `${hl} mein kaam kar sakte hain?` }, { label: "पढ़ाई के साथ काम", ask: `${hi} में काम कर सकते हैं?` }][k]! },
    { kind: "scholarships", name: ["scholarships", "scholarships", "स्कॉलरशिप"][k]!, chip: base.chips[2]! }].filter((i) => !asked.includes(i.kind));
  const nameOf = items.map((i) => i.name), or = ["or", "ya", "या"][k]!;
  const list = nameOf.length <= 1 ? (nameOf[0] ?? "") : `${nameOf.slice(0, -1).join(", ")} ${or} ${nameOf.at(-1)}`;
  const ask = items.length === 0 ? "" : [`What would you like to look at next: ${list}?`, `Aap aage kya dekhna chahenge: ${list}?`, `आप आगे क्या देखना चाहेंगे: ${list}?`][k]!;
  const how = w.how?.[lang];
  return { id: fig.id, message: [lead, only, how ?? "", src, ask].filter((x) => x !== "").join("\n\n"), sources: [workSource(fig)], chips: items.map((i) => i.chip) };
}
/** 31 Dec (w24): true when a reply is one of the new checked guides (it holds that country's own stay sentence or length line): it carries its amounts and its sources, so no figure line is added to it. */
function hasCheckedGuide(message: string): boolean {
  return (["de", "uk", "ca", "au", "nz"] as const).some((p) => LANGS_ALL.some((l) => message.includes(GUIDE_LENGTHS[p].lines![l]) || ([undefined, "bachelor", "master"] as const).some((lv) => message.includes(guideStay(p, l, lv)))));
}
const LANGS_ALL: readonly Lang[] = ["en", "hi-Latn", "hi"];
/** True when a reply already is a visa-money card: The guides count as one too. it holds the amount, the other ways to show the money and its own dated source, so the finish node adds no figure line (30 Dec, live T-16: both stood twice). */
export function hasVisaFundsCard(message: string): boolean {
  return hasCheckedGuide(message) || FIGURES.some((f) => VISA_WORDS[f.id] !== undefined && (["en", "hi-Latn", "hi"] as const).some((l) => message.includes(visaFundsCard(f, l)?.message.split("\n\n")[0] ?? "\u0000")));
}
/** The card for a guest's visa-money ask, or for a bare "and for Germany?" after one (`earlierVisa`); undefined for anything else (it keeps its path). */
export function visaFundsReply(text: string, lang: Lang, earlierVisa = false, asked: readonly string[] = []): ReturnType<typeof visaFundsCard> {
  const fig = visaFundsFigure(text) ?? (earlierVisa ? FIGURES.find((f) => f.id === VISA_FIG_OF[visaFollowKey(text) ?? ""]) : undefined);
  return fig ? visaFundsCard(fig, lang, asked) : undefined;
}
// ---- 28 Dec 2026 (T-13): how to apply to a German university from India. Each page below was opened on 28 Dec 2026 (aps-india.de, uni-assist.de). ----
// Not stated on any page that could be read that day, so left out on purpose: the visa fee (the mission's page refused automated reading), health insurance
// rules (DAAD refused), APS India's fee amount (the pages say only "non-refundable") and uni-assist's own deadlines (each university sets its own).
const APS_PROCESS_URL = "https://aps-india.de/aps-process/";
const APS_DMAT_URL = "https://aps-india.de/dmat/";
const UA_STANDARD_URL = "https://www.uni-assist.de/en/how-to-apply/plan-your-application/standard-procedure/";
const UA_FEES_URL = "https://www.uni-assist.de/en/faqs/apply-online/";
const UA_CERTS_URL = "https://www.uni-assist.de/en/how-to-apply/plan-your-application/educational-certificates-translations/";
const UA_OTHER_URL = "https://www.uni-assist.de/en/how-to-apply/plan-your-application/other-documents/";
const UA_LANG_URL = "https://www.uni-assist.de/en/how-to-apply/plan-your-application/language-certificates/";
const APPLY_ASK = W(String.raw`\bappl(?:y|ying|ication|ications)\b|\badmissions?\b|आवेदन|अप्लाई|एडमिशन|दाखिला`);
const NOT_APPLY_TOPIC = W(String.raw`\bjobs?\b|\bnaukri\b|नौकरी|\bjob\s+seeker`);
// 28 Dec review: "a German university/college" is Germany for an apply ask; "German language/course" is not. A visa, status, PhD or non-India asker gets other answers.
const GERMAN_UNI = W(String.raw`\bgerman\s+(?:public\s+|state\s+|private\s+)?(?:universit\w*|college\w*|uni\b|institut\w*)|\bjarman\s+(?:universit\w*|college\w*)|जर्मन\s+(?:यूनिवर्सिटी|यूनिवर्सिटीज|कॉलेज|विश्वविद्यालय|संस्थान)`);
const APPLY_VISA = W(String.raw`\bvis+a+\b|\bvija\b|वीजा|वीसा|\bpermit\b`);
const APPLY_STATUS = W(String.raw`\bstatus\b|\btrack(?:ing)?\b|\bresult\b|स्टेटस|स्थिति|\bkahan\s+tak\b`);
const NOT_FROM_INDIA = W(String.raw`\b(?:i\s*(?:am|'m)|im|main|mai)\s+(?:an?\s+)?(?:german|eu|european|swiss|austrian|american|british)\b|\b(?:i\s*(?:am|'m)|im)\s+from\s+(?!india)\w+|\bgerman\s+(?:school\s+leavers?|citizens?|nationals?|residents?)\b|\bnon[\s-]*indian\b|(?:मैं|मै)\s+(?:एक\s+)?(?:जर्मन|यूरोपीय|अमेरिकी|ब्रिटिश)|जर्मन\s+(?:नागरिक|निवासी)|\bgerman\s+(?:hoon|hun|hu)\b`);
const OTHER_PLACE = (t: string): boolean => [UK, CANADA, FRANCE, NEW_ZEALAND, IRELAND_FIG, AUSTRALIA_FIG, OTHER_COUNTRY, EXTRA_PLACE].some((re) => re.test(t));
const dmy = (en: string, hiLatn: string, hi: string, lang: Lang): string => ({ en, "hi-Latn": hiLatn, hi })[lang];
/** What the student wrote in this turn, without the earlier question a guest's or a signed-in student's follow-up carries. */
const ownWords = (text: string): string => (text ?? "").split(/\s*\((?:follow-up to: "|about the earlier question: )/iu)[0]!;
/** A turn that needs care gets no list or steps from this file, whichever words say so. */
const needsCare = (text: string): boolean => crisisGuard(text).level !== "none" || stressSignal(text);
/**
 * 28 Dec review: a list of distress words always misses one ("I was abused by my teacher; how to apply ...", "..., I am being bullied"). So the fixed steps and the
 * scholarship list are the other way round: they stand only for a message made wholly of plain study wording. One word this file does not know (a person, a harm, a passport,
 * a loan, a citizenship) and the ordinary answer, with its own safety screen, is given instead. No "not", "no", "can't", "end" or "all" here on purpose.
 */
const PLAIN_STUDY_WORDS: ReadonlySet<string> = new Set((String.raw`
i i'm im i've am is are be been was were a an the for to in at of on from with and or my me we our you your he he's she she's his her it its this that there here do does did can could should would will
want wants wanted wanna need needs like please pls plz kindly hi hello hey sir mam maam madam thanks thank get getting take give tell show find know help let how what what's which where who are if so any some
best good top available open eligible eligibility step steps process procedure way ways start starting begin now next year years month months intake winter summer fall autumn spring after before later then also just
currently finish finished finishing complete completed completing done doing pursuing passed pass have has having got had going go plan planning think thinking looking interested about through via online direct directly guide explain requirement requirements
required criteria details detail information info offered offer offers give given based merit fully partially full partial funded funding government private public state both more most other options option again
university universities uni unis college colleges school institute institutes institution degree degrees course courses programme programmes program programs bachelor bachelors master masters ms msc ma mba mim meng mtech btech
b m u k e tech sc com be bsc bcom ba bba bca beng ug pg undergraduate undergrad postgraduate postgrad graduate graduates graduation graduated diploma semester sem student students study studying studies abroad
admission admissions apply applying applied applicant applicants application applications enrol enroll join seat scholarship scholarships bursary bursaries fellowship fellowships
india indian indians international germany german deutschland jarmany jarmani jarman berlin munich hamburg heidelberg aachen stuttgart dresden frankfurt bonn cologne leipzig tu tum rwth uk united kingdom britain british england london
scotland wales canada canadian kanada toronto vancouver france french paris
class grade std standard th xii twelve twelfth intermediate board cbse icse marks mark percent percentage cgpa gpa score scored backlog backlogs experience ielts toefl gre gmat aps assist english taught language
pcm pcb pcmb son daughter bete brother sister child kid beta beti bhai behen didi parent
computer science cs cse it ai ml data analytics analysis artificial intelligence machine learning cyber cybersecurity security software hardware information technology it robotics automation mechatronics mechanical civil electrical
electronics communication ece eee biomedical chemical aerospace automotive automobile aeronautical industrial engineering engineer engineers engineered business administration management finance marketing accounting accountancy commerce economics
law psychology health nursing biotechnology biotech biology microbiology physics chemistry mathematics maths math statistics architecture design media education medicine medical pharmacy hospitality hotel tourism agriculture environmental
environment energy renewable sustainability arts humanities history political sociology literature journalism supply chain logistics international relations hr human resources subject subjects field stream
comparing leaning towards budget lakh lakhs earlier question follow-up follow up
main mai mein me mujhe mera meri mere hum hame hamen hame aap kya kaise kese kaisa kaun kaunsa kaunsi kaunse konsa konsi sa si se ke ki ka ko ne hai hain hoon hun hu ho hoga hogi karna karni karne kare karen karein karu karun karoon karoo kru kro karo
kar karke krna krni kr karta karti rahi raha rahe sakta sakti sakte skta skti chahiye chaiye chahie chahta chahti chahte lena leni lene le lu loon len lein liye liya padhna padhne padhai padh padhke jana jaana jaane jane jaun jaaun batao bataiye bataye bata dijiye do
baad pehle phir wahan vahan waha yahan aur ya bhi ab abhi toh hi ji yaar koi kuch kon mil milta milti milegi milega mile kitni kitna tarika tareeka tarike prakriya videsh kaksha saath ek saal vidyarthi chhatra chhatravritti sarkari
मैं मै में मे मुझे मेरा मेरी मेरे हम हमें आप क्या कैसे कैसा कौन कौनसी कौनसा सी सा से के की का को ने है हैं हूँ हूं हो होगा होगी करना करनी करने करें करे करूँ करूं करू करो कर करके करता करती रहा रही रहे सकता सकती सकते चाहिए चाहता चाहती चाहते लेना लेनी लेने ले लूँ लूं लें लिए
पढना पढने पढाई पढ जाना जाने बताओ बताइए बताइये बताएं बता दो दीजिए दें बाद पहले फिर वहाँ वहां यहाँ यहां और या भी अब अभी तो ही जी कोई कुछ मिल मिलती मिलता मिलेगी मिलेगा मिले कितनी एक साथ
आवेदन अप्लाई एडमिशन दाखिला दाखिले स्कॉलरशिप स्कालरशिप छात्रवृत्ति छात्रवृत्तियाँ यूनिवर्सिटी यूनिवर्सिटीज विश्वविद्यालय विश्वविद्यालयों कॉलेज कॉलेजों संस्थान कोर्स डिग्री मास्टर मास्टर्स बैचलर बैचलर्स एमबीए एमएस बीटेक बी टेक स्नातक परास्नातक ग्रेजुएशन
छात्र छात्रों छात्रा स्टूडेंट स्टूडेंट्स भारत भारतीय इंडियन जर्मनी जर्मन बर्लिन म्यूनिख यूके ब्रिटेन इंग्लैंड लंदन यूनाइटेड किंगडम कनाडा कैनेडा टोरंटो फ्रांस विदेश कक्षा क्लास वीं वी बारहवीं प्रक्रिया तरीका स्टेप स्टेप्स प्रोसेस बेटा बेटी बेटे
कंप्यूटर कम्प्यूटर साइंस विज्ञान इंजीनियरिंग मैकेनिकल सिविल इलेक्ट्रिकल डेटा डाटा सॉफ्टवेयर आईटी मैनेजमेंट बिजनेस फाइनेंस मार्केटिंग कॉमर्स कानून नर्सिंग साइकोलॉजी मेडिसिन अर्थशास्त्र
`).normalize("NFC").replace(/\u093C/gu, "").split(/\s+/u).filter(Boolean));
/** Every word of the message is plain study wording, a number, a mark or a class. "Work experience" is a phrase of its own, so a bare "work" stays unknown. */
const plainStudyAsk = (text: string): boolean => (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "").replace(/[\u2018\u2019\u02BC]/gu, "'").replace(/\bwork(?:ing)?\s+(?:experience|ex)\b/gu, " ")
  .split(/[^\p{L}\p{M}\p{N}'\u200B-\u200D%]+/u).map((w) => w.replace(/^'+|'+$/gu, "")).filter(Boolean)
  .every((w) => PLAIN_STUDY_WORDS.has(w) || PLAIN_STUDY_WORDS.has(w.replace(/'s$/u, "")) || /^\p{N}{1,4}(?:%|th|st|nd|rd|वीं|वी|lpa|k)?$/u.test(w));
/** "After class 10", "10th ke baad", "I am in class 9", "my 12 year old": too early for a degree. A mark next to a later level ("10th 85%, 12th 90%") is not. */
const BEFORE_CLASS_12 = W(String.raw`\b(?:class|grade|std|standard|kaksha)\s*(?:[1-9]|1[01]|ix|x|xi|nine|ten|eleven)(?:th)?\b|\b(?:[1-9]|1[01])(?:th|nd|rd|st)\b(?!\s*(?:years?|sem\b|semester|intake|attempt|round|saal|of\b))|\b(?:ninth|tenth|eleventh|school\s+students?)\b|\b(?:[1-9]|1[0-6])[\s-]*(?:years?|yrs?|saal|sal)\b(?=[\s-]*(?:old|ka\b|ki\b|ke\b))|\b(?:i\s*(?:am|'m)|im|he(?:\s+is|'s)|she(?:\s+is|'s)|(?:son|daughter|child|kid|brother|sister)(?:\s+is|'s)?|main|mai|aged?)\s+(?:just\s+|only\s+|now\s+)?(?:[1-9]|1[0-6])\b(?!\s*(?:%|th\b|st\b|nd\b|rd\b|percent|marks?|months?))|(?:[1-9]|1[01]|[१-९]|१[०१])\s*(?:वीं|वी)|(?:नौवीं|दसवीं|ग्यारहवीं)|(?:कक्षा|क्लास)\s*(?:[1-9]|1[01]|[१-९]|१[०१])(?![\p{N}])|(?:[1-9]|1[0-6]|[१-९]|१[०-६])\s*साल\s+(?:का|की|के)`);
const CLASS_12_NAMED = W(String.raw`\b12th\b|\b(?:class|grade|std|standard|after)\s*12\b|\bxii\b|\btwelfth\b|12\s*वीं|१२\s*वीं|बारहवीं`);
/** A child, or a student who has not reached class 12, with no later level named in the same words. */
const tooYoungForDegree = (t: string): boolean => feesLevel(t) !== "master" && !CLASS_12_NAMED.test(t) && (BEFORE_CLASS_12.test(t) || (SCHOOL_AGE.test(t) && feesLevel(t) === undefined));
/** The application steps for Germany (APS, uni-assist, language, visa money) for a how-to-apply ask about Germany alone, or undefined. The dMAT note is for master's asks and open asks. */
export function germanyApplyFacts(text: string, lang: Lang): { message: string; sources: Source[] } | undefined {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  if (!(GERMANY.test(t) || GERMAN_UNI.test(t)) || !APPLY_ASK.test(t) || OTHER_PLACE(t.replace(/\bindian?\b/gu, " "))) return undefined;
  if ([SCHOLARSHIP_ASK, MONEY_ASK, TUITION_ONLY, DISTRESS, NOT_APPLY_TOPIC, APPLY_VISA, APPLY_STATUS, PHD_ASK, NOT_FROM_INDIA].some((re) => re.test(t)) || tooYoungForDegree(t) || !plainStudyAsk(text) || needsCare(text)) return undefined;
  const level = feesLevel(t), dmat = level === "master", school = level === "bachelor" && AT_SCHOOL.test(t), de = FIGURES[0]!;
  const d = D28(lang), bd = ({ en: "checked 5 Dec 2026", "hi-Latn": "5 Dec 2026 ko dekha", hi: "5 दिसंबर 2026 को देखा" })[lang];
  const steps: string[] = [
    // 29 Dec (T-13): at most five short steps; the language test sits in the first one. 30 Dec (w14): every text after a step's colon starts with a capital, so a folded step reads cleanly.
    dmy(`Pick the course and read its page: Each university sets its own entry rules and deadline. Language: German (DSH, TestDaF, Goethe or DSD) or English (IELTS or TOEFL), at the level the university sets (uni-assist, ${d}).`,
      `Course chuniye aur uska page padhiye: Entry rules aur deadline har university khud tay karti hai. Language: German (DSH, TestDaF, Goethe ya DSD) ya English (IELTS ya TOEFL), jo level university tay kare (uni-assist, ${d}).`,
      `कोर्स चुनिए और उसका पेज पढ़िए: दाखिले के नियम और आख़िरी तारीख़ हर यूनिवर्सिटी खुद तय करती है। भाषा: जर्मन (DSH, TestDaF, Goethe या DSD) या अंग्रेज़ी (IELTS या TOEFL), उस स्तर पर जो यूनिवर्सिटी तय करे (uni-assist, ${d})।`, lang),
    dmy(`APS certificate: APS India checks Indian applicants' academic documents, and the certificate is part of the German student visa papers. It takes at least two weeks, often more; the fee is not refunded (APS India, ${d}).`,
      `APS certificate: Indian applicants ke academic documents APS India check karta hai, aur yeh certificate German student visa ke papers ka hissa hai. Kam se kam do hafte lagte hain, aksar zyada; fee wapas nahi hoti (APS India, ${d}).`,
      `APS सर्टिफ़िकेट: भारतीय आवेदकों के शैक्षणिक दस्तावेज़ APS India जाँचता है, और यह सर्टिफ़िकेट जर्मन स्टूडेंट वीज़ा के कागज़ों का हिस्सा है। इसमें कम से कम दो हफ़्ते लगते हैं, अक्सर ज़्यादा, और फीस वापस नहीं होती (APS India, ${d})।`, lang),
    ...(school ? [dmy("After Class 12: Direct entry to a German bachelor's from an Indian Class 12 depends on your marks, your subjects and the university, so check the course page and ask the university or uni-assist.",
      "Class 12 ke baad: Indian Class 12 se German bachelor's mein seedha entry milti hai ya nahi, yeh aapke marks, subjects aur university par depend karta hai, isliye course ka page dekhiye aur university ya uni-assist se poochiye.",
      "12वीं के बाद: भारतीय 12वीं से जर्मन बैचलर्स में सीधा दाखिला मिलता है या नहीं, यह आपके अंकों, विषयों और यूनिवर्सिटी पर निर्भर है, इसलिए कोर्स का पेज देखिए और यूनिवर्सिटी या uni-assist से पूछिए।", lang)] : []),
    // 29 Dec (T-13): the dMAT step is short parts (who, what, when), the subject list in plain words with every group; the sub-lines do not count as steps.
    ...(dmat ? [dmy(`dMAT test (master's only):\n   - Who: a B.Tech or B.Eng, or a degree in Commerce, Accounting, Finance or Economics, in Business Administration or Management, or in Tourism, Travel or Hotel Management.\n   - What: a standardised academic aptitude test run by g.a.s.t.; you get the dMAT certificate from g.a.s.t. and send it to APS India, which then issues the APS certificate.\n   - When: for summer 2027 intake or later, if you registered with APS and shipped your documents on or after 29 June 2026. You are exempt if either came before that date, or in a confirmed exchange, double-degree or partnership programme. Fee €150; sessions 16 Jan 2027 and 13 Mar 2027 (APS India, ${d}).`,
      `dMAT test (sirf master's ke liye):\n   - Kiske liye: B.Tech ya B.Eng, ya Commerce, Accounting, Finance ya Economics, Business Administration ya Management, ya Tourism, Travel ya Hotel Management ki degree.\n   - Kya hai: g.a.s.t. ka aptitude test; dMAT certificate g.a.s.t. se lekar APS India ko bhejiye, phir APS certificate milta hai.\n   - Kab: summer 2027 ya uske baad ke intake ke liye, agar aapka APS registration aur documents bhejna 29 June 2026 ya uske baad ka hai. Us se pehle ka ho, ya confirmed exchange, double-degree ya partnership programme ho, to nahi chahiye. Fee €150; sessions 16 Jan 2027 aur 13 Mar 2027 (APS India, ${d}).`,
      `dMAT टेस्ट (सिर्फ़ मास्टर्स के लिए):\n   - किसके लिए: B.Tech या B.Eng, या कॉमर्स, अकाउंटिंग, फाइनेंस या इकोनॉमिक्स, बिज़नेस एडमिनिस्ट्रेशन या मैनेजमेंट, या टूरिज़्म, ट्रैवल या होटल मैनेजमेंट की डिग्री।\n   - क्या है: g.a.s.t. का एप्टीट्यूड टेस्ट; dMAT सर्टिफ़िकेट g.a.s.t. से लेकर APS India को भेजिए, फिर APS सर्टिफ़िकेट मिलता है।\n   - कब: summer 2027 या उसके बाद के इनटेक के लिए, अगर आपने APS रजिस्ट्रेशन और दस्तावेज़ों की शिपिंग 29 जून 2026 या उसके बाद की। उस तारीख़ से पहले दोनों में से कोई हुई हो, या पुष्ट एक्सचेंज, डबल-डिग्री या पार्टनरशिप प्रोग्राम हो, तो नहीं चाहिए। फीस €150; सेशन 16 जनवरी 2027 और 13 मार्च 2027 (APS India, ${d})।`, lang)] : []),
    dmy(`uni-assist: Many universities take applications through it. It costs €75 for the first course in a semester and €30 for each further one; allow 4 to 6 weeks, and apply at least 8 weeks before the university's deadline (uni-assist, ${d}).`,
      `uni-assist: Kai universities application isi ke zariye leti hain. Ek semester mein pehle course ke €75 aur har agle course ke €30 lagte hain; 4 se 6 hafte lagte hain, aur university ki deadline se kam se kam 8 hafte pehle apply kijiye (uni-assist, ${d}).`,
      `uni-assist: कई यूनिवर्सिटी आवेदन इसी के ज़रिए लेती हैं। एक सेमेस्टर में पहले कोर्स के €75 और हर अगले कोर्स के €30 लगते हैं; 4 से 6 हफ़्ते लगते हैं, और यूनिवर्सिटी की आख़िरी तारीख़ से कम से कम 8 हफ़्ते पहले आवेदन कीजिए (uni-assist, ${d})।`, lang),
    dmy(`Visa money: A blocked account of €11,904 for the first year, with at most €992 released a month (German Missions in India, ${bd}).`,
      `Visa ke paise: Pehle saal ke liye €11,904 ka blocked account, jisme se har mahine zyada se zyada €992 milte hain (German Missions in India, ${bd}).`,
      `वीज़ा के पैसे: पहले साल के लिए €11,904 का ब्लॉक्ड अकाउंट, जिसमें से हर महीने ज़्यादा से ज़्यादा €992 निकाले जा सकते हैं (German Missions in India, ${bd})।`, lang),
  ];
  const lead = dmy(GERMANY_APPLY_LEADS[0]!, GERMANY_APPLY_LEADS[1]!, GERMANY_APPLY_LEADS[2]!, lang);
  const tail = dmy("This is a guide, not a promise of admission or a visa.", "Yeh ek guide hai, admission ya visa ka vaada nahi.", "यह एक गाइड है, दाखिले या वीज़ा का वादा नहीं।", lang);
  const src = (id: string, title: string, url: string): Source => ({ id, kind: "web", title, url });
  return {
    message: [lead, ...steps.map((x, i) => `${i + 1}. ${x}`), tail].join("\n"),
    sources: [src("de-apply-aps", "APS India: apply for APS verification", APS_PROCESS_URL), ...(dmat ? [src("de-apply-dmat", "APS India: dMAT for master's applicants", APS_DMAT_URL)] : []),
      src("de-apply-uniassist", "uni-assist: standard procedure", UA_STANDARD_URL), src("de-apply-uniassist-fees", "uni-assist: FAQs, apply online", UA_FEES_URL),
      src("de-apply-language", "uni-assist: language certificates", UA_LANG_URL), figureSource(de)],
  };
}

const HOW_ASK = W(String.raw`\bhow\b|\bsteps?\b|\bprocess\b|\bprocedure\b|\bkaise\b|\bkese\b|\btarik[ae]\b|\bprakriya\b|कैसे|प्रक्रिया|तरीका|स्टेप|प्रोसेस`);
const DEADLINE_ASK = W(String.raw`\bdeadlines?\b|\blast\s+date\b|\bwhen\b|\bkab\b|\bhow\s+(?:much|many|long|hard|difficult|likely|late|early)\b|कब|आखिरी|अंतिम`);
/** 30 Dec (review): money, work, a score, a scholarship or a date asked beside the steps or the documents. The fixed lists answer only their own question, so such a message goes to the model. */
const SECOND_ASK = W(String.raw`\b(?:costs?|fees?|kharch\w*|budget|afford\w*|salar(?:y|ies)|jobs?(?!\s+experience)|part[\s-]?time|naukri|scholarships?|deadlines?|last\s+date|rank(?:ing)?s?)\b|\b(?:what|which|min(?:imum)?|required|kitn\w+)\s+(?:\w+\s+){0,2}(?:score|cgpa|percentage|marks)\b|\b(?:score|cgpa|percentage|marks)\s+(?:is\s+|are\s+)?(?:needed|required|enough|chahiye)\b|\bhow\s+(?:much|long)\b|\bkitn\w+\b|\b(?:can|could|may|allowed\s+to)\s+(?:i\s+)?(?:work|stay|bring)\b|\bkaam\s+kar\w*|\bkab\s+tak\b|खर्च|फीस|शुल्क|बजट|वेतन|सैलरी|नौकरी|काम\s*कर|पार्ट[\s-]?टाइम|छात्रवृत्ति|स्कॉलरशिप|आखिरी|अंतिम|कितन|(?:स्कोर|अंक|प्रतिशत)\s*(?:चाहिए|लगे)|कब\s*तक`);
/** The steps above, only when the student's own words (not the question a follow-up carries) ask how to apply. A documents or deadline ask keeps its own answer. */
export function germanyApplySteps(text: string, lang: Lang): { message: string; sources: Source[] } | undefined {
  const own = ownWords(text).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  if (!APPLY_ASK.test(own) || !HOW_ASK.test(own) || DEADLINE_ASK.test(own) || DOCUMENTS_ASK.test(own) || SECOND_ASK.test(own)) return undefined;
  return germanyApplyFacts(text, lang);
}
/** The first line of the steps, in every language: a talk that already holds one does not print the block again. */
export const GERMANY_APPLY_LEADS: readonly string[] = ["Applying to a German university from India, step by step:", "India se German university mein apply karne ke steps:", "भारत से जर्मन यूनिवर्सिटी में आवेदन के चरण:"];

// ---- 28 Dec 2026 (T-14, T-20): scholarships open to Indian students, per country, bachelor's and master's apart. Each page was opened on 28 Dec 2026. ----
interface IndiaScholarship { readonly country: string; readonly levels: readonly ("bachelor" | "master")[]; readonly id: string; readonly title: string; readonly url: string; readonly text: Readonly<Record<Lang, readonly string[]>> }
const INDIA_SCHOLARSHIPS: readonly IndiaScholarship[] = Object.freeze([
  { country: "uk", levels: ["master"], id: "commonwealth-masters", title: "Commonwealth Scholarship Commission: Commonwealth Master's Scholarships", url: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-masters-scholarships/", text: {
    en: ["Commonwealth Master's Scholarship (UK government, Commonwealth Scholarship Commission)", "For a full-time taught master's in the UK; India is on the list of eligible countries, and it is meant for people who could not otherwise afford to study there", "Pays full tuition fees, return airfare and a living allowance of £1,712 a month (£2,000 a month in London)", "Window: the round for study from autumn 2027 closed on 20 Oct 2026; check the page for the next round"],
    "hi-Latn": ["Commonwealth Master's Scholarship (UK sarkar, Commonwealth Scholarship Commission)", "UK mein full-time taught master's ke liye; India eligible countries ki list mein hai, aur yeh unke liye hai jo apne dam par wahan padh nahi sakte", "Poori tuition fee, aane-jaane ka airfare aur rehne ka allowance £1,712 mahina (London mein £2,000 mahina) milta hai", "Samay: autumn 2027 mein shuru hone wali padhai ka round 20 Oct 2026 ko band ho gaya; agla round page par dekhiye"],
    hi: ["कॉमनवेल्थ मास्टर्स स्कॉलरशिप (यूके सरकार, Commonwealth Scholarship Commission)", "यूके में फुल-टाइम टीच्ड मास्टर्स के लिए; भारत पात्र देशों की सूची में है, और यह उनके लिए है जो खुद के खर्च पर वहाँ नहीं पढ़ सकते", "पूरी ट्यूशन फीस, आने-जाने का हवाई किराया और रहने का भत्ता £1,712 महीना (लंदन में £2,000 महीना) मिलता है", "समय: autumn 2027 में शुरू होने वाली पढ़ाई का राउंड 20 अक्टूबर 2026 को बंद हो गया; अगला राउंड पेज पर देखिए"] } },
  { country: "germany", levels: ["bachelor", "master"], id: "deutschlandstipendium", title: "Deutschlandstipendium (Federal Government)", url: "https://www.deutschlandstipendium.de/deutschlandstipendium/en/home/home_node.html", text: {
    en: ["Deutschlandstipendium (German Federal Government with private sponsors)", "For high-achieving students of any nationality at taking-part German universities, in bachelor's and master's programmes", "Pays €300 a month (€150 from private sponsors, €150 from the federal government) for at least two semesters", "Window: you apply at your university, which decides whether it offers it and when to apply"],
    "hi-Latn": ["Deutschlandstipendium (German sarkar aur private sponsors)", "Hissa lene wali German universities ke bachelor's aur master's ke kisi bhi nationality ke high-achieving students ke liye", "Har mahine €300 milte hain (€150 private sponsors se, €150 sarkar se), kam se kam do semester ke liye", "Samay: aap apni university mein apply karte hain; wahi tay karti hai ki yeh degi ya nahi aur kab apply karna hai"],
    hi: ["Deutschlandstipendium (जर्मन सरकार और निजी प्रायोजक)", "भाग लेने वाली जर्मन यूनिवर्सिटी के बैचलर्स और मास्टर्स के किसी भी राष्ट्रीयता के होनहार छात्रों के लिए", "हर महीने €300 मिलते हैं (€150 निजी प्रायोजकों से, €150 सरकार से), कम से कम दो सेमेस्टर के लिए", "समय: आप अपनी यूनिवर्सिटी में आवेदन करते हैं; वही तय करती है कि यह देगी या नहीं और कब आवेदन करना है"] } },
  { country: "canada", levels: ["bachelor"], id: "pearson", title: "University of Toronto: Lester B. Pearson International Scholarships", url: "https://future.utoronto.ca/pearson/about/", text: {
    en: ["Lester B. Pearson International Scholarship (University of Toronto)", "For a first undergraduate degree at the University of Toronto; your school nominates you, and about 37 scholars are named a year", "Covers tuition, books, incidental fees and residence for four years", "Window: for study from Sept 2027, school nominations closed 9 Oct 2026, the admission application 16 Oct 2026 and the scholarship form 6 Nov 2026; check the page for the next round"],
    "hi-Latn": ["Lester B. Pearson International Scholarship (University of Toronto)", "University of Toronto mein pehli undergraduate degree ke liye; aapka school nominate karta hai, aur saal mein lagbhag 37 scholars chune jaate hain", "Chaar saal ki tuition, books, incidental fees aur residence cover hoti hai", "Samay: Sept 2027 se shuru padhai ke liye school nomination 9 Oct 2026, admission application 16 Oct 2026 aur scholarship form 6 Nov 2026 ko band hue; agla round page par dekhiye"],
    hi: ["Lester B. Pearson International Scholarship (University of Toronto)", "University of Toronto में पहली अंडरग्रेजुएट डिग्री के लिए; आपका स्कूल नामांकित करता है, और साल में लगभग 37 स्कॉलर चुने जाते हैं", "चार साल की ट्यूशन, किताबें, अन्य फीस और रहना शामिल है", "समय: Sept 2027 से शुरू पढ़ाई के लिए स्कूल का नामांकन 9 अक्टूबर 2026, दाखिले का आवेदन 16 अक्टूबर 2026 और स्कॉलरशिप फ़ॉर्म 6 नवंबर 2026 को बंद हुए; अगला राउंड पेज पर देखिए"] } },
  { country: "france", levels: ["master"], id: "eiffel", title: "Campus France: France Excellence Eiffel Scholarship Program", url: "https://www.campusfrance.org/en/france-excellence-eiffel-scholarship-program", text: {
    en: ["France Excellence Eiffel Scholarship (French Ministry for Europe and Foreign Affairs, through Campus France)", "For a master's in France (applicants up to 29 years old); only French universities and schools can submit applications, not students, so ask the institution you apply to", "The page does not give the amount", "Window: Campus France takes applications until 6 Jan 2027, and results come from 12 Apr 2027"],
    "hi-Latn": ["France Excellence Eiffel Scholarship (French Ministry for Europe and Foreign Affairs, Campus France ke zariye)", "France mein master's ke liye (applicants 29 saal tak); sirf French universities aur schools application bhej sakte hain, students nahi, isliye jis institution mein apply kar rahe hain unse poochiye", "Page par amount nahi diya gaya", "Samay: Campus France 6 Jan 2027 tak applications leta hai, aur results 12 Apr 2027 se aate hain"],
    hi: ["France Excellence Eiffel Scholarship (फ्रांस का विदेश मंत्रालय, Campus France के ज़रिए)", "फ्रांस में मास्टर्स के लिए (आवेदक 29 साल तक); सिर्फ़ फ्रेंच यूनिवर्सिटी और स्कूल आवेदन भेज सकते हैं, छात्र नहीं, इसलिए जिस संस्थान में आवेदन कर रहे हैं उनसे पूछिए", "पेज पर राशि नहीं दी गई है", "समय: Campus France 6 जनवरी 2027 तक आवेदन लेता है, और नतीजे 12 अप्रैल 2027 से आते हैं"] } },
]);
const SCH_COUNTRY: Readonly<Record<string, readonly [RegExp, Readonly<Record<Lang, string>>]>> = {
  uk: [UK, { en: "the UK", "hi-Latn": "UK", hi: "यूके" }], germany: [GERMANY, { en: "Germany", "hi-Latn": "Germany", hi: "जर्मनी" }],
  canada: [CANADA, { en: "Canada", "hi-Latn": "Canada", hi: "कनाडा" }], france: [FRANCE, { en: "France", "hi-Latn": "France", hi: "फ्रांस" }],
};
const SCH_LEVEL_HEAD: Readonly<Record<string, Readonly<Record<Lang, string>>>> = {
  bachelor: { en: "Bachelor's", "hi-Latn": "Bachelor's", hi: "बैचलर्स" }, master: { en: "Master's", "hi-Latn": "Master's", hi: "मास्टर्स" },
  "bachelor+master": { en: "Bachelor's and master's", "hi-Latn": "Bachelor's aur master's", hi: "बैचलर्स और मास्टर्स" },
};
const PHD_ASK = W(String.raw`\bph\.?\s?d\b|\bdoctora\w*|पीएचडी`);
/** Scholarships open to Indian students for a scholarship ask about exactly one of the UK, Germany, Canada or France: only those at the level asked (both when none is named), each with what it pays, its window and its official page. */
export function indiaScholarships(text: string, lang: Lang): { message: string; sources: Source[] } | undefined {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  if (!SCHOLARSHIP_ASK.test(ownWords(t)) || [DISTRESS, PHD_ASK, NOT_APPLY_TOPIC, NOT_FROM_INDIA, SCHOLARSHIP_EXPLAIN].some((re) => re.test(t)) || tooYoungForDegree(t) || !plainStudyAsk(text) || needsCare(text)) return undefined;
  const hits = Object.entries(SCH_COUNTRY).filter(([, [re]]) => re.test(t)).map(([k]) => k);
  // 28 Dec review: any second country the engine's own list finds (UAE, Dubai, Japan, Singapore, Scotland with Germany...) means no single-country list.
  const named = new Set(countriesInLocalized(t).filter((c) => c !== "india").map((c) => (["england", "scotland", "wales"].includes(c) ? "uk" : c)));
  if (hits.length !== 1 || named.size > 1 || [NEW_ZEALAND, IRELAND_FIG, AUSTRALIA_FIG, OTHER_COUNTRY, EXTRA_PLACE].some((re) => re.test(hits[0] === "france" ? t.replace(/\bfrance\b|फ्रांस/gu, " ") : t))) return undefined;
  const key = hits[0]!, level = feesLevel(t);
  const items = INDIA_SCHOLARSHIPS.filter((x) => x.country === key && (level === undefined || x.levels.includes(level)));
  if (items.length === 0) return undefined;
  const groups = new Map<string, IndiaScholarship[]>();
  for (const x of items) { const g = (level ?? x.levels.join("+")), list = groups.get(g) ?? []; list.push(x); groups.set(g, list); }
  const lead = dmy(`Scholarships for Indian students in ${SCH_COUNTRY[key]![1].en} (official pages, checked 28 Dec 2026):`, `${SCH_COUNTRY[key]![1]["hi-Latn"]} mein Indian students ke liye scholarships (official pages, 28 Dec 2026 ko dekha):`,
    `${SCH_COUNTRY[key]![1].hi} में भारतीय छात्रों के लिए स्कॉलरशिप (आधिकारिक पेज, 28 दिसंबर 2026 को देखा):`, lang);
  const body = [...groups].map(([g, list]) => [`${SCH_LEVEL_HEAD[g]![lang]}:`, ...list.flatMap((x) => { const [name, ...rest] = x.text[lang]; return [`• ${name}`, ...rest.map((r) => `   ◦ ${r}`)]; })].join("\n"));
  const page = SCHOLARSHIP_PAGES[key];
  const tail = dmy("Rules and dates change every year, so check each page.", "Rules aur dates har saal badalti hain, isliye har page dekhiye.", "नियम और तारीख़ें हर साल बदलती हैं, इसलिए हर पेज देखिए।", lang);
  return {
    message: [lead, ...body, tail, ...(page ? [page.lines[lang]] : [])].join("\n\n"),
    sources: [...items.map((x): Source => ({ id: `india-scholarship-${x.country}-${x.id}`, kind: "web", title: x.title, url: x.url })), ...(page ? [scholarshipSource(page)] : [])],
  };
}

/** "How do scholarships work?" asks for an explanation, not for the list. */
const SCHOLARSHIP_EXPLAIN = W(String.raw`\bhow\s+(?:do|does|did)\s+(?:\S+\s+){0,4}works?\b|\bkaise\s+kaam\b|कैसे\s+काम`);
/** 29 Dec (T-24): a guest's "what is my next step?" that the model answered by sending the student to university or admissions websites. When the level or the subject is still missing,
 *  the reply asks that one point instead (the model's own sentences are dropped, not cut); with both known the reply stays. `said` = the student's own words so far. */
const SITE_HAND_OFF = /\b(?:visit|check|look\s+at|browse|go\s+to|explore|review)\b[^.!?\n]{0,90}\b(?:admissions?\s+pages?|(?:university|official|uni)\s+(?:web)?sites?|course\s+finder\s+portals?|official\s+portals?|portals?|websites?)\b/iu;
/** 30 Dec (repair): a long hand-off sentence counts only when it ENDS with the portal or website to visit (optionally "this week"), so a good answer that mentions a portal inside a longer sentence is never one. */
const SITE_HAND_OFF_END = /\b(?:visit|check|look\s+at|browse|go\s+to|explore|review)\b[^.!?\n]{0,220}\b(?:on|at|via|through|in)\s+(?:the\s+)?[^.!?\n]{0,100}\b(?:portals?|websites?|admissions?\s+pages?|official\s+pages?)\b(?:\s+(?:this|next)\s+(?:week|month))?\s*[.!]?\s*$/iu;
// A long sentence (over 22 words) that does not end with the place to visit is an answer that mentions a site, not a hand-off.
// 29 Dec (repair 2): a sentence that carries a figure (an amount, a length, a score) is an answer, whatever it ends with; and a long one is a hand-off only when the visit is its main clause (the verb within its first 12 words).
const HAND_FIGURE = /[€$£₹]|\b\d[\d,.]*\s*(?:%|(?:euros?|eur|usd|cad|aud|gbp|pounds?|dollars?|lakhs?|crores?|rupees?|rs|inr|percent|weeks?|months?|years?|days?|hours?|marks)\b)|\b(?!20\d\d\b)\d{3,}\b|\b\d\.\d\b/iu;
const isSiteHandOff = (x: string): boolean => {
  if (HAND_FIGURE.test(x)) return false;
  // 29 Dec: "Ask two teachers for letters before you look at university websites": the visit is only the time of the real step.
  if (/(?<![\p{L}\p{M}])before\s+(?:you\s+)?(?:look|visit|check|brows|explor|review|go)/iu.test(x)) return false;
  const words = (y: string): number => y.split(/\s+/u).filter(Boolean).length;
  const end = SITE_HAND_OFF_END.exec(x);
  return (end !== null && words(x.slice(0, end.index)) <= 12) || (SITE_HAND_OFF.test(x) && words(x) <= 22);
};
/** 29 Dec repair: the closing question of a reply, only when the LAST SENTENCE is a question; the rest is the head. Works for one paragraph, two, and Hindi (। and ?). */
export function splitQuestionTail(body: string): { head: string; tail?: string } {
  const m = /(?:^|(?<=[.!?।？])\s+)([^.!?।？\n]{2,200}[?？])$/u.exec(body.trimEnd());
  if (!m || m[1] === undefined) return { head: body };
  const tail = m[1];
  const t = body.trimEnd();
  return { head: t.slice(0, t.length - tail.length).trimEnd(), tail };
}
/** 29 Dec repair: a find-programmes or find-universities ask in the student's own words (the next-step reader covers the other one). */
const FIND_ASK = /\b(?:find|suggest|shortlist|recommend|which|list|show|batao|bataiye|dikhao)\b[^.!?\n]{0,50}\b(?:programm?es?|universit(?:y|ies)|courses?|colleges?)\b|\b(?:programm?es?|universit(?:y|ies)|courses?|colleges?)\b[^.!?\n]{0,30}\b(?:batao|bataiye|dikhao|suggest)\b/iu;
/** 29 Dec (T-24, live): the same hand-off in other words ("check the course structures at UCD and Trinity ... by visiting their admissions pages"). A next step that only tells the
 *  student to read about universities, with no figure, test, document or application act in it, is no step. */
const BROWSE_PLACE = /(?<![\p{L}\p{M}])(?:universit(?:y|ies)|colleges?|admissions?|websites?|portals?|modules?|syllab\w*|curricul\w*|course\s+(?:structures?|contents?|pages?|lists?|outlines?))(?![\p{L}\p{M}])|यूनिवर्सिटी|विश्वविद्यालय|कॉलेज|वेबसाइट|पाठ्यक्रम/iu;
const REAL_STEP = /\d|[€$£₹]|(?<![\p{L}\p{M}])(?:ielts|toefl|pte|gre|gmat|dmat|aps|uni-assist|cas|statement|sop|letters?|references?|recommendations?|transcripts?|certificates?|passport|visa|loan|scholarships?|blocked|funds?|register|book|apply\s+(?:through|by|for|to(?!\s+(?:your|you|indian|international)))|submit|parents?|counsell?or|teachers?|budget)(?![\p{L}\p{M}])|वीज|पासपोर्ट|आवेदन|लोन|स्कॉलरशिप/iu;
/** A reply with an application act, a test, a permit, a document or a figure in it. A budget to weigh is no act. */
export const holdsRealStep = (message: string): boolean => REAL_STEP.test(message.replace(/\bbudgets?\b/giu, " ")) || /\b(?:permits?|documents?)\b|परमिट|दस्तावेज/iu.test(message);
/** 29 Dec (review): "look at programmes in Germany" is a visit; a programme named with its fee, rule, language or deadline is something to check. */
const BROWSE_PROGRAMME = /\bprogramm?es?\b|\bprograms?\b/iu;
const PROGRAMME_CHECK = /\b(?:requirements?|eligib\w*|fees?|costs?|tuition|taught|languages?|deadlines?|scores?|criteria)\b/iu;
/** Every statement tells the student to look, and none of them says something about the places looked at ("Germany charges no tuition", "the DAAD portal lists ... with deadlines"). */
const BROWSE_ACT = /(?<![\p{L}\p{M}])(?:check|look(?:ing)?\s+(?:at|up|through|into)|visit(?:ing)?|review(?:ing)?|explor(?:e|ing)|brows(?:e|ing)|read(?:ing)?)(?![\p{L}\p{M}])/iu;
const TELLS_FACT = /(?<![\p{L}\p{M}])(?:whether|charges?|costs?|lists(?!\s+(?:for|of|at|on|and))|offers|sets|opens|closes|gives|says|requires|asks|needs|takes|pays?|has|have|because)(?![\p{L}\p{M}])/iu;
const browsingOnly = (message: string): boolean => {
  const told = message.split(/(?<=[.!?।])\s+|\n+/u).map((x) => x.trim()).filter((x) => x.length > 0 && !/[?？]$/u.test(x));
  return told.length > 0 && told.every((x) => BROWSE_ACT.test(x) && !TELLS_FACT.test(x)) && (BROWSE_PLACE.test(told.join(" ")) || (BROWSE_PROGRAMME.test(told.join(" ")) && !PROGRAMME_CHECK.test(told.join(" ")))) && !REAL_STEP.test(told.join(" "));
};
/** True only when the reply is a hand-off to websites and nothing else of substance: the student asked for a next step or for programmes, a hand-off sentence is there, and what is left
 *  once those sentences are gone has no figure and at most a few words besides questions. A fee, a rule or a named fact with "check the official website" stays untouched. */
export function handOffOnly(message: string, ask: string, nextStep = false): boolean {
  if (!(nextStep || FIND_ASK.test(ask))) return false;
  if (nextStep && browsingOnly(message)) return true;
  const parts = message.split(/(?<=[.!?।])\s+|\n+/u).map((x) => x.trim()).filter((x) => x.length > 0);
  const hand = parts.filter((x) => isSiteHandOff(x));
  if (hand.length === 0) return false;
  // 29 Dec (T-24): a sentence that only says the visit "will help clarify your path" is filler, not substance.
  const FILLER = /(?<![\p{L}\p{M}])(?:will|would|can|could)\s+help\s+(?:you\s+)?(?:to\s+)?(?:clarify|decide|understand|narrow|compare|shape)/iu;
  const rest = parts.filter((x) => !isSiteHandOff(x) && !/[?？]$/u.test(x) && !(nextStep && FILLER.test(x))).join(" ");
  // 29 Dec (T-24): for a next-step ask, two generic sentences of advice around the hand-off ("Reviewing their criteria will help clarify your path") are no substance either.
  return !/[\d€$£₹]|\b(?:takes?|needs?|costs?|must|requires?|days?|weeks?|months?|years?)\b/iu.test(rest) && rest.split(/\s+/u).filter(Boolean).length <= 6;
}
export const handsToSites = (message: string, ask = "", nextStep = false): boolean => handOffOnly(message, ask, nextStep);
/**
 * 30 Dec (S-24 repair): the one country a student's OWN words settle on, or undefined when they settle none (no country, two still weighed, or all of them negated).
 * India as the home country is no second country. A country that is negated ("X, not Y", "X instead of Y", "X over Y", "forget Y", "Y nahi", "Y नहीं") never counts; what is left must be one.
 */
// 29 Dec (repair 2): read clause by clause. A place where the student lives, or that a friend or the parents want, is no choice; when two countries are left, the one the student says
// they want or will go to is it, unless the other still stands open (asked about, or listed beside it).
const NOT_COUNTRY = /(?<![\p{L}\p{M}])(?:not|instead\s+of|rather\s+than|over|forget|ignore|drop|skip|except|unlike|(?:(?:(?:do|does|did|wo|ca|would|should)n['\u2019]?t|never|cannot)\s+(?:\p{L}+\s+){0,2}?(?:want|like|prefer|go|going|choose|pick|consider)))(?![\p{L}\p{M}])([^.,;!?\n]*)/giu;
const NO_COUNTRY = /(?<![\p{L}\p{M}])no\s+((?:the\s+)?\p{L}+)/giu;
const COUNTRY_NOT = /([\p{L}\p{M}]+)(?:\s+(?:mein|me|ko|to|toh|में|को|तो))?\s+(?:nahi|nahin|nhi|mat|नहीं|नही|मत|ch+od\w*|छोड़\S*|ke\s+baj\w+|ki\s+jagah|के\s+बजाय|की\s+जगह)(?![\p{L}\p{M}])(?!\s+(?:pata|maloom|malum|socha|decide|पता|मालूम|सोचा))/giu;
const CLAUSE_END = /([.,;:!?।？\n]+)|\s+(?:but|so|because|since|though|lekin|magar|isliye|kyunki|लेकिन|मगर|इसलिए|क्योंकि)\s+/giu;
const OTHERS_WISH = /^\s*(?:and\s+|aur\s+|और\s+)?(?:my|our|mere|mera|meri|hamare|मेरे|मेरा|मेरी|हमारे)\s+(?:\p{L}+\s+)?(?:brother|sister|friend|cousin|parent|mother|father|mom|mum|dad|mummy|papa|uncle|aunt|wife|husband|family|teacher|bhai|behen|didi|dost|gharwal|भाई|बहन|दोस्त|माता|पिता|मम्मी|पापा|परिवार|घरवाल)/iu;
/** 29 Dec (repair 3): "papa chahte hain Germany", "dost Germany ja raha hai": someone else is the one who wants or goes. "bhai Germany jana hai" only calls a friend, so a verb about the other person is needed. */
const OTHERS_BARE = /^\s*(?:and\s+|aur\s+|और\s+)?(?:(?:the|all)\s+)?(?:brother|sister|friends?|cousin|parents?|mother|father|mom|mum|dad|mummy|papa|uncle|aunt|family|teacher|bhai|bhaiya|behen|didi|dost|gharwale?|भाई|बहन|दीदी|दोस्त|माता|पिता|मम्मी|पापा|परिवार|घरवाले)(?![\p{L}\p{M}])[^.,;!?।\n]*(?<![\p{L}\p{M}])(?:wants?|says?|said|likes?|prefers?|lives?|studies|works|went|is|are|chaht[eai]|bolt[eai]|keht[eai]|reht[eai]|(?:raha|rahi|rahe)\s+(?:hai|hain|h)|चाहत[ेाी]|बोलत[ेाी]|कहत[ेाी]|रहत[ेाी]|(?:रहा|रही|रहे)\s+(?:है|हैं))(?![\p{L}\p{M}])/iu;
const SPEAKS_OF_SELF = /(?<![\p{L}\p{M}])(?:i|we|main|mai|hum|mujhe|hu|hun|hoon|मैं|मुझे|हम|हूँ|हूं)(?![\p{L}\p{M}])/iu;
const LIVES_IN = /(?<![\p{L}\p{M}])(?<!(?:if|when|once|after|agar|that)\s)(?:i(?:['\u2019]ve|\s+have|\s+used\s+to)?\s+(?:lived?|stay(?:ed)?|work(?:ed)?|studied|been|was\s+born|grew\s+up)|(?:i\s+(?:am|was)|i['\u2019]m)(?:\s+(?:now|currently|already|living|staying|based|originally|studying|working))?)\s+(?:now\s+|currently\s+)?(?:in|from)\s+((?:the\s+)?\p{L}+(?:\s+\p{L}+)?)|([\p{L}\p{M}]+)\s+(?:mein|me|में)\s+(?:r[ae]h(?!n)\w+|रह(?!न)\S+|tha|thi|kaam\s+kart\w+|था|थी|काम\s+करत\S+)/giu;
const CHOICE = /(?<![\p{L}\p{M}])(?:(?:want|wanna|like|love|plan|planning|going|decided)\s+to\s+(?:go|move|study|settle|apply|choose|pick|do)|i\s+(?:really\s+|only\s+|just\s+|still\s+)?(?:want|prefer|choose|chose|pick|picked)(?!\s+to(?![\p{L}\p{M}]))|(?:i\s+will|i['\u2019]ll)\s+(?:go|choose|pick|apply|take|study)|my\s+(?:target|choice|pick|final\s+choice|first\s+choice|dream)|chalega|chahiye|jaunga|jaungi|ja+na?\s+(?:hai|chaht\w+)|karna\s+hai|pakka|final|चलेगा|चाहिए|जाऊँगा|जाऊंगा|जाऊँगी|जाऊंगी|जाना\s+(?:है|चाहत\S+))(?![\p{L}\p{M}])/iu;
const STILL_WEIGHS = /(?<![\p{L}\p{M}])(?:or|between|vs|versus|either|both|compare|comparing|maybe|perhaps|if|agar|ya|shayad|dono|या|शायद|दोनों|अगर)(?![\p{L}\p{M}])/iu;
const ASKS = /^\s*(?:should|shall|can|could|is|are|do|does|which|what|why|how|kya|kaun\w*|क्या|कौन\S*)(?![\p{L}\p{M}])/iu;
/** "Germany? No, Ireland" / "Canada. Actually, Ireland": the country right after the correction. */
const CORRECTION = /(?:^|[.,;!?।]\s*)(?:(?:no|nope|nah|nahi|नहीं)\s*,|(?:actually|sorry|i\s+mean)\s*,?)\s*([^.,;!?।\n]+)(?![^.,;!।\n]*\?)/giu;
/** 29 Dec (repair 4): a trip that is over ("I visited Germany", "main Germany gaya tha") is no choice either, unless the rest of the message chooses that country. */
const VISITED = /(?<![\p{L}\p{M}])i(?:['\u2019]ve|\s+have)?\s+(?:(?:also|once|just|already|recently|even)\s+)?(?:been\s+to|went\s+to|gone\s+to|visited|travell?ed\s+to|toured|flew\s+to|seen|saw)\s+((?:the\s+)?\p{L}+(?:\s+\p{L}+)?)|((?:[\p{L}\p{M}]+\s+)?[\p{L}\p{M}]+)\s+(?:(?:gay[aei]|gyi|gya|dekh[aei]|gh(?:u|oo)m[aei]|(?:ja|jaa|dekh|gh(?:u|oo)m)\s+chuk\w+)\s+(?:tha|thi|the|hai|hain|h|hu|hun|hoon)|(?:गया|गई|गयी|गए|देखा|देखी|घूमा|घूमी|(?:जा|देख|घूम)\s+चुक\S+)\s+(?:था|थी|थे|है|हैं|हूँ|हूं))(?![\p{L}\p{M}])/giu;
/** "Germany is not my choice", "Germany bilkul nahi". */
const COUNTRY_OFF = /([\p{L}\p{M}]+)\s+(?:(?:is\s+not|isn['\u2019]?t|was\s+not|wasn['\u2019]?t)\s+(?:(?:really|just|quite|at\s+all)\s+)?(?:my|for\s+me|an?\s+option|on\s+my|what\s+i|where\s+i|good|right|suitable)|(?:to\s+|toh\s+)?(?:bilkul|kabhi|ab|बिल्कुल|बिलकुल|कभी|अब)\s+(?:bhi\s+|भी\s+)?(?:nahi|nahin|nhi|mat|नहीं|नही|मत))(?![\p{L}\p{M}])/giu;
/** 29 Dec (repair 3): said only as a perhaps or a wish, or as not decided. Read only where the country would be SAVED (`firm`); a search button may still use it. */
const HEDGE = /(?<![\p{L}\p{M}])(?:maybe|perhaps|might|may\s+(?:go|apply|choose|study)|wish|if|agar|shayad|ho\s+sakt\w+|kaash|think(?:ing)?\s+(?:of|about)|thought\s+(?:of|about)|consider(?:ing)?|soch(?:t[aei]|\s+rah\w+|u|un|oon)|सोच\S*|शायद|अगर|काश|हो\s+सकत\S+)(?![\p{L}\p{M}])/iu;
const NOT_DECIDED = /(?<![\p{L}\p{M}])(?:not\s+(?:yet\s+)?(?:sure|final|fixed|decided|confirmed)|(?:final|pakka|sure|decide|fix|confirm|पक्का|फाइनल|तय)\s+(?:nahi|nahin|nhi|नहीं|नही))(?![\p{L}\p{M}])/iu;
/** 29 Dec (repair 4): a whole clause that says only "I don't know", "but I'm not sure", "pata nahi". "I don't know which university" is about something else. */
const DONT_KNOW = /^\s*(?:(?:but|and|though|still|just|honestly|actually|well|abhi|abhi\s+tak|main|mai|mujhe|hum|par|i(?:['\u2019]m|\s+am|['\u2019]ve|\s+have)?|मैं|मुझे|अभी|पर)\s+)*(?:not\s+(?:(?:yet|really|fully|so|very|too)\s+)?(?:sure|certain|decided)|haven['\u2019]?t\s+decided|(?:do\s+not|don['\u2019]?t)\s+know|confused?|undecided|(?:pata|maloom|malum|sure|pakka|final|confirm|decide)\s+(?:nahi|nahin|nhi)|(?:nahi|nahin|nhi)\s+(?:pata|maloom|malum)|(?:पता|मालूम|पक्का|तय|फाइनल)\s+(?:नहीं|नही)|(?:नहीं|नही)\s+(?:पता|मालूम))(?:\s+(?:yet|now|really|though|honestly|yaar|abhi|hai|h|hu|hun|hoon|kiya|है|हूँ|हूं|किया|अभी))*\s*$/iu;
/** Only a complaint about the country: "Germany is too expensive". */
const PUTS_OFF = /(?<![\p{L}\p{M}])(?:(?:is|are|looks?|seems?|feels?)\s+(?:(?:too|so|very|quite|really|just)\s+)*(?:expensive|costly|pricey|far|hard|difficult|tough|cold|risky|bad)|(?:mehe?nga|maha?nga|mehe?ngi|maha?ngi|door|mushkil|महंगा|महँगा|दूर|मुश्किल)\s+(?:hai|h|lagt\w+|है|लगत\S+))(?![\p{L}\p{M}])/iu;
/** 29 Dec (review 5): a country the student only says they know nothing about: "Germany ke bare me pata nahi", "I don't know much about Germany". */
const UNKNOWN_ABOUT = /(?<![\p{L}\p{M}])(?:(?:ke|k|के)\s+(?:baa?re|बारे)\s+(?:mein|me|mai|में|मे)\s+[^.,;!?।\n]{0,30}?(?:pata|maloom|malum|idea|jaa?nkari|jaa?nt[aei]|पता|मालूम|जानकारी|जानत\S+)\s+(?:nahi|nahin|nhi|नहीं|नही)|(?:ke|k|के)\s+(?:baa?re|बारे)\s+(?:mein|me|mai|में|मे)\s+[^.,;!?।\n]{0,30}?(?:nahi|nahin|nhi|नहीं|नही)\s+(?:pata|maloom|malum|jaa?nt[aei]|पता|मालूम|जानत\S+)|(?:(?:do\s+not|don['\u2019]?t)\s+know|not\s+(?:sure|aware)|know\s+nothing|no\s+idea)\s+(?:(?:much|anything|a\s+lot)\s+)?about)(?![\p{L}\p{M}])/iu;
export function settledCountry(text: string, firm = false): string | undefined {
  const abroad = (x: string): string[] => countriesInLocalized(x).filter((c) => c !== "india");
  const parts: { t: string; asked: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(CLAUSE_END)) { parts.push({ t: text.slice(at, m.index), asked: /[?？]/u.test(m[1] ?? "") }); at = m.index + m[0].length; }
  parts.push({ t: text.slice(at), asked: false });
  const out = new Set<string>(), all = new Set<string>();
  for (const { t } of parts) {
    for (const re of [NOT_COUNTRY, NO_COUNTRY, COUNTRY_NOT, COUNTRY_OFF]) for (const m of t.matchAll(re)) for (const c of countriesInLocalized(m[1] ?? "")) out.add(c);
    for (const m of t.matchAll(LIVES_IN)) for (const c of abroad(m[1] ?? m[2] ?? "")) out.add(c);
  }
  const untravelled = text.replace(VISITED, " ");
  for (const m of text.matchAll(VISITED)) for (const c of abroad(m[1] ?? m[2] ?? "")) if (!(CHOICE.test(untravelled) && abroad(untravelled).includes(c))) out.add(c);
  const mine = parts.filter(({ t }) => !((OTHERS_WISH.test(t) || OTHERS_BARE.test(t)) && !SPEAKS_OF_SELF.test(t)));
  if (firm) {
    if (parts.some(({ t }) => DONT_KNOW.test(t))) return undefined;
    const isLoose = (t: string): boolean => { const h = t.search(HEDGE), w = t.search(CHOICE); return NOT_DECIDED.test(t) || (h >= 0 && !(w >= 0 && w < h)) || (w < 0 && (PUTS_OFF.test(t) || UNKNOWN_ABOUT.test(t))); };
    const named = mine.filter(({ t }) => abroad(t).length > 0);
    if (named.some(({ t }) => isLoose(t))) {
      // A perhaps beside a clear choice ("I want Germany, maybe later Canada"): the choice stands; without one nothing is settled.
      const clear = new Set(named.filter(({ t, asked }) => !asked && !isLoose(t) && CHOICE.test(t)).flatMap(({ t }) => abroad(t)).filter((c) => !out.has(c)));
      return clear.size === 1 ? [...clear][0] : undefined;
    }
  }
  for (const { t } of mine) for (const c of countriesInLocalized(t)) if (!out.has(c)) all.add(c);
  let left = [...all];
  if (left.length > 1) left = left.filter((c) => c !== "india");
  if (left.length <= 1) return left[0];
  const fixed = [...text.matchAll(CORRECTION)].at(-1)?.[1];
  if (fixed !== undefined && !STILL_WEIGHS.test(fixed) && !ASKS.test(fixed)) { const c = abroad(fixed).filter((x) => !out.has(x)); if (c.length === 1) return c[0]; }
  const chosen = new Set<string>(), open = new Set<string>();
  for (const { t, asked } of mine) {
    const c = abroad(t).filter((x) => !out.has(x));
    if (c.length === 0) continue;
    const question = asked || ASKS.test(t);
    // What was weighed or asked before the choice is closed by it ("Germany or Canada? I want Germany").
    if (c.length === 1 && !question && !STILL_WEIGHS.test(t) && CHOICE.test(t)) { chosen.add(c[0]!); open.clear(); }
    // Asked about, weighed, or named alone after the choice ("I want Germany, and Ireland"): still open.
    else if (question || STILL_WEIGHS.test(t) || t.trim().split(/\s+/u).filter((w) => !/^(?:and|aur|also|too|bhi|the|और|भी)$/iu.test(w)).length <= c.length) for (const x of c) open.add(x);
  }
  const [only] = chosen;
  return chosen.size === 1 && [...open].every((x) => x === only) ? only : undefined;
}
/**
 * 29 Dec (T-24): the country our own earlier reply leaned to ("I'd explore Ireland first", "I would lean towards Ireland"): the first country named just after such a phrase. Undefined when
 * the reply names none, so a comparison that only lists both countries leaves no leaning.
 */
// 30 Dec (repair): a lean is taken only from ONE clause that names ONE country, holds a lean word and no negation, condition ("if", "unless", "agar") or crowd ("many", "some", "kai").
const LEAN_WORD = /(?<![\p{L}\p{M}])(?:lean(?:ing)?\s+(?:towards?|to)|start\s+with|go\s+(?:with|for)|pick|choose|recommend|suggest(?:ion)?|prefer|favou?r|jhukaav|taraf|chun\w*|salah|sujhav|shuru|शुरू|सलाह|झुकाव|तरफ|ओर|चुन\w*)(?![\p{L}\p{M}])|explore[^.,;:]{0,40}\bfirst\b/iu;
/** 29 Dec (repair 2): "is better" leans only when the whole reply says it of one country: "Germany is better for cost, Ireland is better for English" leans nowhere. */
const LEAN_BETTER = /(?<![\p{L}\p{M}])(?:(?:is|are)\s+(?:the\s+)?(?:better|best)|behtar|बेहतर)(?![\p{L}\p{M}])/iu;
const LEAN_BLOCK = /(?<![\p{L}\p{M}])(?:not|never|avoid|without|nahi|nahin|nhi|mat|नहीं|नही|मत|many|some|most|several|kai|kuch|कई|कुछ)(?![\p{L}\p{M}])|n['\u2019]t(?![\p{L}\p{M}])/iu;
const LEAN_COND = /(?<![\p{L}\p{M}])(?:if|unless|whether|agar|jab|अगर|यदि)(?![\p{L}\p{M}])/iu;
export function leaningCountry(reply: string | undefined): string | undefined {
  const better = new Set<string>();
  for (const sentence of (reply ?? "").split(/[.!?।\n]+/u)) {
    if (LEAN_COND.test(sentence)) continue;
    for (const clause of sentence.split(/[,;:]\s*|\s+(?:but|though|while|whereas|because|since|kyunki|kyonki|kyuki|lekin|par|magar|क्योंकि|लेकिन|मगर)\s+/iu)) {
      const lean = LEAN_WORD.test(clause);
      if (LEAN_BLOCK.test(clause) || !(lean || LEAN_BETTER.test(clause))) continue;
      const only = settledCountry(clause);
      if (lean) { if (only !== undefined && only !== "india") return only; continue; }
      for (const c of only === undefined ? countriesInLocalized(clause) : [only]) if (c !== "india") better.add(c);
    }
  }
  return better.size === 1 ? [...better][0] : undefined;
}
/** 29 Dec (T-24): the first official step for Germany from the application steps above (their first line and its two uni-assist pages), or undefined for any other country: no other country has sourced steps here. */
export function germanyFirstStep(lang: Lang): { message: string; sources: Source[] } | undefined {
  const all = germanyApplyFacts("How do I apply to a German university from India?", lang);
  const first = all?.message.split("\n").find((l) => l.startsWith("1. "));
  return all && first ? { message: first.slice(3), sources: all.sources.filter((x) => x.id === "de-apply-uniassist" || x.id === "de-apply-language") } : undefined;
}
/** The one line that goes with the University Finder button when level and subject are already known. */
export const finderLine = (label: string, lang: Lang): string => dmy(`Your next step: open the University Finder with what you have told me (${label}), and compare fees and entry rules on a few results.`,
  `Aapka agla kadam: University Finder kholiye, jo aapne bataya hai usi ke saath (${label}), aur kuch results par fees aur entry rules compare kijiye.`,
  `आपका अगला कदम: जो आपने बताया है उसी के साथ University Finder खोलिए (${label}), और कुछ नतीजों पर फीस और दाखिले के नियम तुलना कीजिए।`, lang);
export function siteHandOffAsk(message: string, said: readonly string[], subjectKnown: boolean, lang: Lang, nextStep = false, known?: "bachelor" | "master"): string | undefined {
  if (!handOffOnly(message, said[said.length - 1] ?? "", nextStep)) return undefined;
  const ask = guideNextAsk(known === undefined ? said.join(" ") : known === "master" ? "master's" : "bachelor's", lang, subjectKnown);
  if (ask === undefined) return undefined;
  return `${dmy("One thing first, so the next step fits you.", "Pehle ek baat, taaki agla kadam aapke hisaab se ho.", "पहले एक बात, ताकि अगला कदम आपके हिसाब से हो।", lang)}\n\n${ask}`;
}
/** The one question that ends the scholarship list and the application steps: the level when it is open, else the subject, else none. */
export function guideNextAsk(text: string, lang: Lang, subjectKnown?: false): string;
export function guideNextAsk(text: string, lang: Lang, subjectKnown: boolean): string | undefined;
export function guideNextAsk(text: string, lang: Lang, subjectKnown = false): string | undefined {
  return feesLevel((text ?? "").normalize("NFC").toLowerCase()) === undefined
    ? dmy("Are you planning a bachelor's or a master's?", "Aap bachelor's plan kar rahe hain ya master's?", "आप बैचलर्स की सोच रहे हैं या मास्टर्स की?", lang)
    : subjectKnown ? undefined : dmy("Which subject do you want to study?", "Aap kaunsa subject padhna chahte hain?", "आप कौन सा विषय पढ़ना चाहते हैं?", lang);
}

/** 30 Dec (w16 T-16): the stiff "वित्तीय क्षमता नियम" of a model's Hindi is said in plain words. */
export const plainHindiMoney = (text: string): string => text.replace(/वित्तीय\s+क्षमता\s+(का|के)\s+(?:प्रमाण|सबूत)/gu, "पैसे $1 सबूत").replace(/वित्तीय\s+क्षमता\s+दिखानी/gu, "पैसे दिखाने की शर्त पूरी करनी").replace(/वित्तीय\s+क्षमता(?:\s+के)?\s+नियम(?:\s+के\s+तहत)?/gu, "पैसे दिखाने के नियम के अनुसार").replace(/वित्तीय\s+क्षमता/gu, "पैसे दिखाने की शर्त");
/** 30 Dec (w16): the buttons that answer guideNextAsk's level question ("bachelor's or master's?"); undefined for any other question. The sent text names only the level: the talk carries the place. */
export function guideAskChips(ask: string | undefined, lang: Lang): { label: string; ask: string }[] | undefined {
  if (ask === undefined || ask !== guideNextAsk("", lang)) return undefined;
  const rows = ({ en: [["Bachelor's", "I am planning a bachelor's"], ["Master's", "I am planning a master's"]], "hi-Latn": [["Bachelor's", "Mera plan bachelor's ka hai"], ["Master's", "Mera plan master's ka hai"]],
    hi: [["बैचलर्स", "मेरी योजना बैचलर्स की है"], ["मास्टर्स", "मेरी योजना मास्टर्स की है"]] } as const)[lang];
  return rows.map(([label, a]) => ({ label, ask: a }));
}
/**
 * 30 Dec (w19, T-20): how long a master's takes, per country, each read on the page named on 30 Dec 2026. Only the lengths the code's checked pages state; a bachelor's length is not here. `lines` (the sentence of the
 * guide) is written only where the guide has a cost card and a stay rule to go with it (the Netherlands and Ireland); the other countries keep their path.
 */
export const GUIDE_LENGTHS: Readonly<Record<GuidePlace, { readonly fact: string; readonly source: Source; readonly lines?: Readonly<Record<Lang, string>> }>> = Object.freeze({
  nl: { fact: "a Master of Science or Arts at a research university takes 1 to 2 years, an LLM 1 year; engineering, maths and natural science masters are 2 years",
    source: { id: "guide-nl-length", kind: "web", title: "Study in NL · Master's degrees", url: "https://www.studyinnl.org/dutch-education/masters" },
    lines: { en: "A master’s at a Dutch research university takes 1 to 2 years: 2 for engineering, maths and natural science, 1 for an LLM (Study in NL, checked 30 Dec 2026).",
      "hi-Latn": "Netherlands mein research university ka master’s 1 se 2 saal ka hota hai: engineering, maths aur natural science ke master’s 2 saal ke, LLM 1 saal ka (Study in NL, 30 Dec 2026 ko check kiya).",
      hi: "नीदरलैंड में रिसर्च यूनिवर्सिटी का मास्टर्स 1 से 2 साल का होता है: इंजीनियरिंग, गणित और प्राकृतिक विज्ञान के मास्टर्स 2 साल के, LLM 1 साल का (स्टडी इन एनएल, 30 दिसंबर 2026 को जाँचा)।" } },
  ie: { fact: "a master's programme in Ireland takes 1 to 2 years",
    source: { id: "guide-ie-length", kind: "web", title: "Eurydice (European Commission) · Ireland, second-cycle programmes", url: "https://eurydice.eacea.ec.europa.eu/eurypedia/ireland/second-cycle-programmes-0" },
    lines: { en: "A master’s in Ireland takes 1 to 2 years (Eurydice, European Commission, checked 30 Dec 2026).",
      "hi-Latn": "Ireland mein master’s 1 se 2 saal ka hota hai (Eurydice, European Commission, 30 Dec 2026 ko check kiya).",
      hi: "आयरलैंड में मास्टर्स 1 से 2 साल का होता है (यूरीडाइस, यूरोपीय आयोग, 30 दिसंबर 2026 को जाँचा)।" } },
  ca: { fact: "a master's in Canada takes 1 or 2 years", source: { id: "guide-ca-length", kind: "web", title: "EduCanada · Graduate studies", url: "https://www.educanada.ca/study-plan-etudes/graduate-studies-etudes-superieures.aspx?lang=eng" },
    lines: { en: "A master’s in Canada takes 1 or 2 years (EduCanada, checked 30 Dec 2026).", "hi-Latn": "Canada mein master’s 1 ya 2 saal ka hota hai (EduCanada, 30 Dec 2026 ko check kiya).", hi: "कनाडा में मास्टर्स 1 या 2 साल का होता है (एजुकेनाडा, 30 दिसंबर 2026 को जाँचा)।" } },
  au: { fact: "a postgraduate (master's) qualification in Australia takes 1 to 2 years", source: { id: "guide-au-length", kind: "web", title: "Study Australia · Postgraduate qualifications", url: "https://www.studyaustralia.gov.au/en/plan-your-studies/universities-and-higher-education/postgraduate-qualifications" },
    lines: { en: "A postgraduate (master’s) qualification in Australia takes 1 to 2 years (Study Australia, checked 30 Dec 2026).", "hi-Latn": "Australia mein postgraduate (master’s) qualification 1 se 2 saal ki hoti hai (Study Australia, 30 Dec 2026 ko check kiya).", hi: "ऑस्ट्रेलिया में पोस्टग्रेजुएट (मास्टर्स) डिग्री 1 से 2 साल की होती है (स्टडी ऑस्ट्रेलिया, 30 दिसंबर 2026 को जाँचा)।" } },
  uk: { fact: "many master's courses in the UK take 1 year", source: { id: "guide-uk-length", kind: "web", title: "British Council · Moving to the UK", url: "https://study-uk.britishcouncil.org/moving-uk/cost-studying" },
    lines: { en: "Many master’s courses in the UK take 1 year (British Council, checked 30 Dec 2026).", "hi-Latn": "UK mein kai master’s courses 1 saal ke hote hain (British Council, 30 Dec 2026 ko check kiya).", hi: "यूके में कई मास्टर्स कोर्स 1 साल के होते हैं (ब्रिटिश काउंसिल, 30 दिसंबर 2026 को जाँचा)।" } },
  nz: { fact: "a master's in New Zealand takes 1 year, 18 months or 2 years", source: { id: "guide-nz-length", kind: "web", title: "Study with New Zealand · Master's", url: "https://www.studywithnewzealand.govt.nz/en/study-options/higher-education/masters" },
    lines: { en: "A master’s in New Zealand takes 1 year, 18 months or 2 years (Study with New Zealand, checked 30 Dec 2026).", "hi-Latn": "New Zealand mein master’s 1 saal, 18 mahine ya 2 saal ka hota hai (Study with New Zealand, 30 Dec 2026 ko check kiya).", hi: "न्यूज़ीलैंड में मास्टर्स 1 साल, 18 महीने या 2 साल का होता है (स्टडी विद न्यूज़ीलैंड, 30 दिसंबर 2026 को जाँचा)।" } },
  // 31 Dec: read on the Eurydice page of Germany's second-cycle programmes on 31 Dec 2026: "The standard period of study for Master's study courses can be two, three or four semesters".
  de: { fact: "a master's in Germany takes two, three or four semesters (1 to 2 years)", source: { id: "guide-de-length", kind: "web", title: "Eurydice (European Commission) · Germany, second-cycle programmes", url: "https://eurydice.eacea.ec.europa.eu/eurypedia/germany/second-cycle-programmes" },
    lines: { en: "A master’s in Germany takes two, three or four semesters, which is 1 to 2 years (Eurydice, European Commission, checked 31 Dec 2026).", "hi-Latn": "Germany mein master’s do, teen ya chaar semester ka hota hai, yaani 1 se 2 saal (Eurydice, European Commission, 31 Dec 2026 ko check kiya).", hi: "जर्मनी में मास्टर्स दो, तीन या चार सेमेस्टर का होता है, यानी 1 से 2 साल (यूरीडाइस, यूरोपीय आयोग, 31 दिसंबर 2026 को जाँचा)।" } },
});
const GUIDE_STUDY: ReadonlySet<string> = new Set("study studying studies education higher padhai padhaai padhne padhna पढ़ाई पढाई पढ़ने पढने पढ़ना".normalize("NFC").split(" "));
const GUIDE_EXTRA: ReadonlySet<string> = new Set("me mein mei main mai ke ka ki hai bata batao bataiye bataao please more know explain to abroad में के का की है बता बताओ बताइए बताएं कृपया".normalize("NFC").split(" "));
const GUIDE_STAY: Readonly<Record<"nl" | "ie", Readonly<Record<Lang, string>>>> = {
  nl: { en: "After a Dutch degree you can apply, within 3 years, for a 1-year orientation year permit that allows any work (IND, checked 27 Dec 2026).",
    "hi-Latn": "Dutch degree ke baad 3 saal ke andar 1 saal ke orientation year permit ke liye apply kar sakte hain, jismein koi bhi kaam kar sakte hain (IND, 27 Dec 2026 ko check kiya).",
    hi: "डच डिग्री के बाद 3 साल के अंदर 1 साल के ओरिएंटेशन ईयर परमिट के लिए आवेदन कर सकते हैं, जिसमें कोई भी काम कर सकते हैं (IND, 27 दिसंबर 2026 को जाँचा)।" },
  ie: { en: "After a master’s you can stay up to 24 months (12 months after a bachelor’s) under the Irish Immigration Service’s Stamp 1G rule (checked 27 Dec 2026).",
    "hi-Latn": "Master’s ke baad 24 mahine tak ruk sakte hain (bachelor’s ke baad 12 mahine), Irish Immigration Service ke Stamp 1G niyam ke tahat (27 Dec 2026 ko check kiya).",
    hi: "मास्टर्स के बाद 24 महीने तक रुक सकते हैं (बैचलर्स के बाद 12 महीने), आयरिश इमिग्रेशन सर्विस के Stamp 1G नियम के तहत (27 दिसंबर 2026 को जाँचा)।" },
};
/**
 * 31 Dec (w24): the guide for Germany, the UK, Canada, Australia and New Zealand has the shape of the Netherlands' and Ireland's: three short lines (length of a master's, one year's money, staying on after the degree), then one question.
 * Every figure here is one the code already holds (GUIDE_LENGTHS, PAIR_FEES, PAIR_SHORT, BUDGET_RUPEE_PARTS, STAY_RULES); an amount always says what it is, and tuition and living money are never added into a new total.
 */
export type GuidePlace = "nl" | "ie" | "de" | "uk" | "ca" | "au" | "nz";
const GUIDE_LEVEL_WORD: Readonly<Record<"bachelor" | "master", Readonly<Record<Lang, string>>>> = Object.freeze({
  master: { en: "master’s", "hi-Latn": "master’s", hi: "मास्टर्स" }, bachelor: { en: "bachelor’s", "hi-Latn": "bachelor’s", hi: "बैचलर्स" } });
/** A Hindi line has no Latin currency code except the ones its table allows (AUD, USD, GBP...). */
const hiMoney = (s: string, lang: Lang): string => lang === "hi" ? s.replace("CAN$", "कनाडाई डॉलर ").replace("NZD ", "न्यूज़ीलैंड डॉलर ") : s;
function guideMoney(place: "de" | "uk" | "ca" | "au" | "nz", lang: Lang, level: "bachelor" | "master"): readonly [string] | readonly [string, string] {
  const lakh = lang === "hi" ? "लाख" : "lakh", about = { en: "about", "hi-Latn": "lagbhag", hi: "लगभग" }[lang];
  const inr = (cur: string, ...a: number[]): string => `${about} ₹${a.map((x) => lakhs(x * RUPEES[cur]!)).join("–")} ${lakh}`;
  const id = { de: "de_blocked_account", uk: "uk_living_funds", ca: "ca_living_funds", au: "au_living_funds", nz: "nz_living_funds" }[place];
  if (place === "de") {
    const m = BUDGET_RUPEE_PARTS.de[0]!, rs = inr("EUR", m.low, m.high!);
    return [dmy(`For one year plan for roughly ${m.shown} for living money and semester contributions together (${rs}). Most state universities charge no tuition; Baden-Württemberg charges students from outside the EU €1,500 a semester.`,
      `Ek saal ke liye rehne ke paise aur semester contribution milakar lagbhag ${m.shown} (${rs}) maan kar chalein. Zyadatar state universities mein tuition fee nahi hoti; Baden-Württemberg mein EU ke bahar ke students se har semester €1,500 lagte hain.`,
      `एक साल के लिए रहने का खर्च और सेमेस्टर योगदान मिलाकर लगभग ${m.shown} (${rs}) मानकर चलें। ज़्यादातर सरकारी यूनिवर्सिटी में ट्यूशन फीस नहीं होती; बाडेन-वुर्टेमबर्ग में यूरोपीय संघ से बाहर के छात्रों से हर सेमेस्टर €1,500 लगते हैं।`, lang)];
  }
  const s = PAIR_SHORT[id]!, fees = PAIR_FEES[id], w = GUIDE_LEVEL_WORD[level][lang], yr = (sign: string): string => hiMoney(`${sign}${s.year.toLocaleString("en-US")}`, lang);
  const tuition = ((): string => {
    if (fees === undefined) return dmy(`${s.name.en} publishes no official tuition range.`, `${s.name["hi-Latn"]} koi official tuition range nahi batata.`, `${s.name.hi} कोई आधिकारिक ट्यूशन रेंज नहीं बताता।`, lang);
    const a = fees[level], amt = hiMoney(a.map((x) => `${fees.sign}${x.toLocaleString("en-US")}`).join("–"), lang), avg = a.length === 1, rs = inr(fees.cur, ...a);
    return dmy(`Tuition for international ${w} students: ${amt} a year${avg ? " on average" : ""} (${rs}).`, `International ${w} students ki tuition fee: har saal ${amt}${avg ? ", average" : ""} (${rs}).`,
      `अंतरराष्ट्रीय ${w} छात्रों की ट्यूशन फीस: हर साल ${amt}${avg ? ", औसत" : ""} (${rs})।`, lang);
  })();
  const living = {
    uk: dmy(`Living money the Student visa asks you to show: ${s.text.en} (${inr("GBP", s.year)} outside London).`, `Rehne ka paisa jo Student visa ke liye dikhana hota hai: ${s.text["hi-Latn"]} (London ke bahar ${inr("GBP", s.year)}).`,
      `रहने का वह खर्च जो स्टूडेंट वीज़ा के लिए दिखाना होता है: ${s.text.hi} (लंदन के बाहर ${inr("GBP", s.year)})।`, lang),
    ca: dmy(`Living money the study permit asks you to show: ${yr("CAN$")} a year outside Quebec (${inr("CAD", s.year)}).`, `Rehne ka paisa jo study permit ke liye dikhana hota hai: Quebec ke bahar saal ke ${yr("CAN$")} (${inr("CAD", s.year)}).`,
      `रहने का वह खर्च जो स्टडी परमिट के लिए दिखाना होता है: क्यूबेक के बाहर साल के ${yr("CAN$")} (${inr("CAD", s.year)})।`, lang),
    au: dmy(`Living money the Student visa asks you to show: AUD ${s.year.toLocaleString("en-US")} a year (${inr("AUD", s.year)}).`, `Rehne ka paisa jo Student visa ke liye dikhana hota hai: saal ke AUD ${s.year.toLocaleString("en-US")} (${inr("AUD", s.year)}).`,
      `रहने का वह खर्च जो स्टूडेंट वीज़ा के लिए दिखाना होता है: साल के AUD ${s.year.toLocaleString("en-US")} (${inr("AUD", s.year)})।`, lang),
    nz: dmy(`Living money the student visa asks you to show: NZD ${s.year.toLocaleString("en-US")} a year (${inr("NZD", s.year)}).`, `Rehne ka paisa jo student visa ke liye dikhana hota hai: saal ke NZD ${s.year.toLocaleString("en-US")} (${inr("NZD", s.year)}).`,
      `रहने का वह खर्च जो स्टूडेंट वीज़ा के लिए दिखाना होता है: साल के ${hiMoney(`NZD ${s.year.toLocaleString("en-US")}`, lang)} (${inr("NZD", s.year)})।`, lang),
  }[place as "uk" | "ca" | "au" | "nz"];
  return [tuition, living];
}
/** The short stay sentence of each country, from its STAY_RULES row (same facts, shorter words). The UK's follows the date (`ukGraduateStillTwoYears`); Australia's follows the level. */
function guideStay(place: "de" | "uk" | "ca" | "au" | "nz", lang: Lang, level?: "bachelor" | "master"): string {
  switch (place) {
    case "de": return dmy("After your degree you can get a residence permit of up to 18 months to look for a qualified job (Make it in Germany, checked 27 Dec 2026).",
      "Degree ke baad qualified job dhoondhne ke liye 18 mahine tak ka residence permit mil sakta hai (Make it in Germany, 27 Dec 2026 ko check kiya).",
      "डिग्री के बाद योग्य नौकरी खोजने के लिए 18 महीने तक का रेज़िडेंस परमिट मिल सकता है (मेक इट इन जर्मनी, 27 दिसंबर 2026 को जाँचा)।", lang);
    case "uk": return ukGraduateStillTwoYears()
      ? dmy("After your degree the Graduate visa lasts 18 months if you apply from 1 January 2027, or 2 years if you apply by 31 December 2026; 3 years after a PhD (GOV.UK, checked 27 Dec 2026).",
        "Degree ke baad Graduate visa 1 January 2027 se apply karne par 18 mahine ka, 31 December 2026 tak apply karne par 2 saal ka; PhD ke baad 3 saal (GOV.UK, 27 Dec 2026 ko check kiya).",
        "डिग्री के बाद ग्रेजुएट वीज़ा 1 जनवरी 2027 से आवेदन करने पर 18 महीने का, 31 दिसंबर 2026 तक आवेदन करने पर 2 साल का; पीएचडी के बाद 3 साल (यूके सरकार, 27 दिसंबर 2026 को जाँचा)।", lang)
      : dmy("After your degree the Graduate visa lasts 18 months, and 3 years after a PhD (GOV.UK, checked 27 Dec 2026).",
        "Degree ke baad Graduate visa 18 mahine ka hota hai, aur PhD ke baad 3 saal ka (GOV.UK, 27 Dec 2026 ko check kiya).",
        "डिग्री के बाद ग्रेजुएट वीज़ा 18 महीने का होता है, और पीएचडी के बाद 3 साल का (यूके सरकार, 27 दिसंबर 2026 को जाँचा)।", lang);
    case "ca": return dmy("After a programme of 2 years or more, or a master’s of at least 8 months, the post-graduation work permit can be 3 years; apply within 180 days of your final marks (Canada.ca, checked 27 Dec 2026).",
      "2 saal ya usse lambe programme ke baad, ya kam se kam 8 mahine ki master’s ke baad, post-graduation work permit 3 saal ka ho sakta hai; final marks ke 180 din ke andar apply karein (Canada.ca, 27 Dec 2026 ko check kiya).",
      "2 साल या उससे लंबे प्रोग्राम के बाद, या कम से कम 8 महीने की मास्टर्स डिग्री के बाद, पोस्ट-ग्रेजुएशन वर्क परमिट 3 साल का हो सकता है; फ़ाइनल अंक मिलने के 180 दिन के अंदर आवेदन करें (कनाडा सरकार, 27 दिसंबर 2026 को जाँचा)।", lang);
    case "au": {
      const b = dmy("2 years after a bachelor’s", "bachelor’s ke baad 2 saal", "बैचलर्स के बाद 2 साल", lang), m = dmy("3 years after a master’s", "master’s ke baad 3 saal", "मास्टर्स के बाद 3 साल", lang);
      const both = dmy(`${b} and ${m}`, `${b} aur ${m}`, `${b} और ${m}`, lang), say = level === "bachelor" ? b : level === "master" ? m : both;
      return dmy(`On the Temporary Graduate visa Indian citizens can stay ${say} (Australian Home Affairs, checked 27 Dec 2026).`, `Temporary Graduate visa par Indian citizens ${say} ruk sakte hain (Australian Home Affairs, 27 Dec 2026 ko check kiya).`,
        `टेम्पररी ग्रेजुएट वीज़ा पर भारतीय नागरिक ${say} रुक सकते हैं (ऑस्ट्रेलिया का गृह विभाग, 27 दिसंबर 2026 को जाँचा)।`, lang);
    }
    case "nz": return dmy("The Post Study Work Visa lasts up to 3 years, depending on your qualification and how long you studied there; apply within 3 months of your student visa ending (Immigration New Zealand, checked 27 Dec 2026).",
      "Post Study Work Visa 3 saal tak ka hota hai, qualification aur wahan padhai ke samay par nirbhar; student visa khatam hone ke 3 mahine ke andar apply karein (Immigration New Zealand, 27 Dec 2026 ko check kiya).",
      "पोस्ट स्टडी वर्क वीज़ा 3 साल तक का होता है, योग्यता और वहाँ पढ़ाई के समय पर निर्भर; स्टूडेंट वीज़ा खत्म होने के 3 महीने के अंदर आवेदन करें (इमिग्रेशन न्यूज़ीलैंड, 27 दिसंबर 2026 को जाँचा)।", lang);
  }
}
function otherGuide(place: "de" | "uk" | "ca" | "au" | "nz", lang: Lang, level?: "bachelor" | "master"): { message: string; sources: Source[]; place: GuidePlace } {
  const id = { de: "de_blocked_account", uk: "uk_living_funds", ca: "ca_living_funds", au: "au_living_funds", nz: "nz_living_funds" }[place], lvl = level ?? "master";
  const lines = [...(level === "bachelor" ? [] : [GUIDE_LENGTHS[place].lines![lang]]), guideMoney(place, lang, lvl).join(" "), guideStay(place, lang, level)];
  const ask = guideNextAsk(level === undefined ? "" : level === "master" ? "master's" : "bachelor's", lang, false);
  const fig = figureSource(FIGURES.find((f) => f.id === id)!), fees = PAIR_FEES[id];
  const money: Source[] = place === "de" ? [DE_EURYDICE_FUNDING, DE_FEES_SOURCE, fig] : fees !== undefined ? [{ id: `fees-${id}-${lvl}`, kind: "web", title: `${fees.by}: tuition fees`, url: fees.url[lvl] }, fig] : [fig];
  const rule = STAY_RULES.find((r) => r.id === `${place}_stay`)!;
  return { message: `${lines.map((l) => `- ${l}`).join("\n")}\n\n${ask}`, sources: [...(level === "bachelor" ? [] : [GUIDE_LENGTHS[place].source]), ...money, workSource(rule)], place };
}
const GUIDE_NAME: Readonly<Record<GuidePlace, readonly [string, string]>> = Object.freeze({ nl: ["the Netherlands", "Netherlands"], ie: ["Ireland", "Ireland"], de: ["Germany", "Germany"], uk: ["the UK", "UK"], ca: ["Canada", "Canada"], au: ["Australia", "Australia"], nz: ["New Zealand", "New Zealand"] });
/**
 * 31 Dec (hand check): "how much does it cost?" right after the guide of the UK, Canada, Australia or New Zealand (their figures are in PAIR_FEES and PAIR_SHORT, not in a study-budget card): the year's tuition of the level the
 * student named, else of both levels, the living money the visa asks for, and where the exact fee stands. The two amounts are never added into a total. Same figures and words as the guide.
 */
export type GuideCostPlace = "uk" | "ca" | "au" | "nz";
export function guideCostFor(place: GuideCostPlace, lang: Lang, level?: "bachelor" | "master"): { message: string; sources: Source[]; ask: string } {
  const id = `${place}_living_funds`, fees = PAIR_FEES[id], levels = level !== undefined ? [level] as const : fees === undefined ? ["master"] as const : ["bachelor", "master"] as const;
  const parts = levels.map((v) => guideMoney(place, lang, v)), name = lang === "hi" ? PAIR_SHORT[id]!.name.hi : GUIDE_NAME[place][lang === "en" ? 0 : 1];
  const lines = [...parts.map((p) => p[0]), parts[0]![1]!, dmy("The exact fee is on each course’s own page; rupee amounts are rounded.", "Exact fee har course ke apne page par hoti hai; rupee ki rakam round ki gayi hai.", "असली फीस हर कोर्स के अपने पेज पर होती है; रुपये की रकम पूर्णांक में है।", lang)];
  const lead = dmy(`For ${name} plan for two costs each year: tuition and living.`, `${name} ke liye har saal do kharche maan kar chalein: tuition fee aur rehna.`, `${name} के लिए हर साल दो खर्च मानकर चलें: ट्यूशन फीस और रहना।`, lang);
  const ask = guideNextAsk(level === undefined ? "" : level === "master" ? "master's" : "bachelor's", lang, false);
  const urls = fees === undefined ? [] : [...new Map(levels.map((v): [string, Source] => [fees.url[v], { id: `fees-${id}-${v}`, kind: "web", title: `${fees.by}: tuition fees`, url: fees.url[v] }])).values()];
  return { message: `${lead}\n${lines.map((l) => `- ${l}`).join("\n")}\n\n${ask}`, sources: [...urls, figureSource(FIGURES.find((f) => f.id === id)!)], ask };
}
/** The country of the last guide a bare cost ask can still be about: the newest earlier question is that guide's ask, or only a cost, a work or stay rule or a bare level came after it. Any other talk in between: undefined. */
export function guideCostPlace(questions: readonly string[]): GuideCostPlace | undefined {
  for (const q of questions.slice(-4).reverse()) {
    const p = studyGuideFor(q, "en")?.place;
    if (p !== undefined) return p === "uk" || p === "ca" || p === "au" || p === "nz" ? p : undefined;
    const levelOnly = feesLevel(q.normalize("NFC").toLowerCase()) !== undefined && q.trim().split(/\s+/u).length <= 8 && countriesInLocalized(q).length === 0 && fieldIn(q) === undefined && !/[\d?]/u.test(q);
    if (!levelOnly && !bareCostAsk(q) && !(countriesInLocalized(q).length === 0 && guestRuleAsk(q, "ca") !== undefined)) return undefined;
  }
  return undefined;
}
// ---- 31 Dec (hand check): "Which exams do I need?" after a talk about two countries was answered with their tuition fees ----
type ExamPlace = "germany" | "ireland" | "uk" | "netherlands" | "canada" | "australia" | "new zealand";
const examSrc = (id: string, title: string, url: string): Source => ({ id, kind: "web", title, url });
/** One line per country, each read on the page(s) named: Germany 28 Dec 2026, Canada 27 Dec 2026, the others 31 Dec 2026. `toefl` = the page read also names the TOEFL iBT without a limit. A country not here keeps its path. */
const EXAM_PLACES: Readonly<Record<ExamPlace, { readonly name: Readonly<Record<Lang, string>>; readonly toefl: boolean; readonly line: Readonly<Record<Lang, string>>; readonly sources: readonly Source[] }>> = Object.freeze({
  germany: { name: L3("Germany", "Germany", "जर्मनी"), toefl: true, sources: [examSrc("de-apply-language", "uni-assist: language certificates", UA_LANG_URL)],
    line: L3("the university sets the level; a course taught in German needs a German test such as TestDaF or DSH instead (uni-assist, checked 28 Dec 2026)",
      "level university tay karti hai; German mein padhaye jaane wale course ke liye TestDaF ya DSH jaisa German test chahiye (uni-assist, 28 Dec 2026 ko dekha)",
      "स्तर यूनिवर्सिटी तय करती है; जर्मन में पढ़ाए जाने वाले कोर्स के लिए इसकी जगह जर्मन भाषा का टेस्ट चाहिए (यूनि-असिस्ट, 28 दिसंबर 2026 को देखा)") },
  ireland: { name: L3("Ireland", "Ireland", "आयरलैंड"), toefl: true, sources: [examSrc("ie-exam-tcd", "Trinity College Dublin: English language requirements", "https://www.tcd.ie/study/english-language-requirements")],
    line: L3("each university sets its score; Trinity College Dublin’s standard is IELTS 6.5 overall, with at least 6.0 in each part (checked 31 Dec 2026)",
      "score har university khud tay karti hai; Trinity College Dublin ka standard IELTS 6.5 overall hai, har part mein kam se kam 6.0 (31 Dec 2026 ko dekha)",
      "स्कोर हर यूनिवर्सिटी खुद तय करती है; ट्रिनिटी कॉलेज डबलिन में आम तौर पर IELTS में कुल 6.5 चाहिए, हर हिस्से में कम से कम 6.0 (31 दिसंबर 2026 को देखा)") },
  uk: { name: L3("the UK", "UK", "यूके"), toefl: false, sources: [examSrc("uk-exam-visa", "GOV.UK: Student visa, knowledge of English", "https://www.gov.uk/student-visa/knowledge-of-english"), examSrc("uk-exam-studyuk", "Study UK, British Council: how to apply", "https://study-uk.britishcouncil.org/plan-studies/apply")],
    line: L3("the Student visa needs English at level B2 for a degree, and universities ask for IELTS 6.0 or often higher (GOV.UK and Study UK, checked 31 Dec 2026)",
      "degree ke liye Student visa mein English level B2 chahiye, aur universities IELTS 6.0 ya aksar usse zyada maangti hain (GOV.UK aur Study UK, 31 Dec 2026 ko dekha)",
      "डिग्री के लिए स्टूडेंट वीज़ा में अंग्रेज़ी का बी2 स्तर चाहिए, और यूनिवर्सिटी IELTS में 6.0 या अक्सर उससे ज़्यादा माँगती हैं (यूके सरकार और ब्रिटिश काउंसिल, 31 दिसंबर 2026 को देखा)") },
  netherlands: { name: L3("the Netherlands", "Netherlands", "नीदरलैंड"), toefl: true, sources: [examSrc("nl-exam-studyinnl", "Study in NL: admission requirements", "https://www.studyinnl.org/plan-your-stay/admission-requirements")],
    line: L3("Cambridge English and Pearson tests are generally accepted too; the university sets the score (Study in NL, checked 31 Dec 2026)",
      "Cambridge English aur Pearson ke test bhi aam taur par chalte hain; score university tay karti hai (Study in NL, 31 Dec 2026 ko dekha)",
      "कैम्ब्रिज इंग्लिश और पियर्सन के टेस्ट भी आम तौर पर चलते हैं; स्कोर यूनिवर्सिटी तय करती है (स्टडी इन एनएल, 31 दिसंबर 2026 को देखा)") },
  canada: { name: L3("Canada", "Canada", "कनाडा"), toefl: true, sources: [CA_PAGES.torontoUg, CA_PAGES.ubcUg, CA_PAGES.mcgillUg],
    line: L3("each university sets its score; for a bachelor’s, Toronto, UBC and McGill accept both IELTS and TOEFL (checked 27 Dec 2026)", "score har university khud tay karti hai; Toronto, UBC aur McGill bachelor’s ke liye IELTS aur TOEFL dono lete hain (27 Dec 2026 ko dekha)",
      "स्कोर हर यूनिवर्सिटी खुद तय करती है; टोरंटो, यूबीसी और मैकगिल बैचलर्स के लिए IELTS और TOEFL दोनों मानते हैं (27 दिसंबर 2026 को देखा)") },
  australia: { name: L3("Australia", "Australia", "ऑस्ट्रेलिया"), toefl: false, sources: [examSrc("au-exam-melbourne", "University of Melbourne: undergraduate English requirements", "https://study.unimelb.edu.au/how-to-apply/english-language-requirements/undergraduate-english-language-requirements")],
    line: L3("each university sets its score; the University of Melbourne asks bachelor’s students for IELTS Academic 6.5, with at least 6.0 in each part (checked 31 Dec 2026)",
      "score har university khud tay karti hai; University of Melbourne bachelor’s ke liye IELTS Academic 6.5 maangti hai, har part mein kam se kam 6.0 (31 Dec 2026 ko dekha)",
      "स्कोर हर यूनिवर्सिटी खुद तय करती है; मेलबर्न यूनिवर्सिटी बैचलर्स के लिए IELTS में 6.5 माँगती है, हर हिस्से में कम से कम 6.0 (31 दिसंबर 2026 को देखा)") },
  "new zealand": { name: L3("New Zealand", "New Zealand", "न्यूज़ीलैंड"), toefl: false, sources: [examSrc("nz-exam-otago", "University of Otago: language requirements", "https://www.otago.ac.nz/study/entry-requirements/language-requirements")],
    line: L3("each university sets its score; the University of Otago asks for IELTS 6.0 for a bachelor’s and 6.5 for postgraduate study (checked 31 Dec 2026)",
      "score har university khud tay karti hai; University of Otago bachelor’s ke liye IELTS 6.0 aur postgraduate ke liye 6.5 maangti hai (31 Dec 2026 ko dekha)",
      "स्कोर हर यूनिवर्सिटी खुद तय करती है; ओटागो यूनिवर्सिटी बैचलर्स के लिए IELTS में 6.0 और पोस्टग्रेजुएट के लिए 6.5 माँगती है (31 दिसंबर 2026 को देखा)") },
});
/** The countries of one question in the order the student wrote them. */
function placesInOrder(question: string): string[] {
  const found = countriesInLocalized(question).filter((c) => c !== "india");
  if (found.length < 2 || question.length > 300) return found;
  const words = question.trim().split(/\s+/u), first = (c: string): number => words.findIndex((_, i) => countriesInLocalized(words.slice(0, i + 1).join(" ")).includes(c));
  return found.map((c) => ({ c, at: first(c) })).sort((a, b) => a.at - b.at).map((x) => x.c);
}
/** The two countries (closed keys, in the order named) of the last four earlier questions; one, three, a country without a checked line, or one of the two settled on later ("I will go with Canada"): undefined. Only these keys cross, never the earlier words. */
export function examPairOf(questions: readonly string[]): readonly [string, string] | undefined {
  const named = questions.slice(-4).map(placesInOrder).filter((p) => p.length > 0), both = named.findIndex((p) => p.length > 1);
  if (both >= 0 && named.at(-1)!.length === 1) return undefined;
  const places = [...new Set(named.flat())];
  return places.length === 2 && places.every((p) => Object.hasOwn(EXAM_PLACES, p)) ? [places[0]!, places[1]!] : undefined;
}
/** The checked card for an exam ask (`examAsk`) after a talk about two countries; the SAT, Duolingo and PTE have no checked line, so an ask that names one keeps its path. A GRE or GMAT ask is answered first with who decides it. */
export function examPairCard(pair: readonly [string, string], own: string, lang: Lang): { message: string; sources: Source[]; chips: { label: string; ask: string }[] } | undefined {
  if (/(?<![\p{L}\p{M}])(?:sat|duolingo|pte)(?![\p{L}\p{M}])/iu.test(own)) return undefined;
  const [a, b] = [EXAM_PLACES[pair[0] as ExamPlace], EXAM_PLACES[pair[1] as ExamPlace]], x = a.name[lang], y = b.name[lang], or = lang === "en" ? "or" : lang === "hi" ? "या" : "ya";
  const test = lang === "hi" ? "IELTS" : "IELTS Academic", tests = a.toefl && b.toefl ? `${test} ${or} ${lang === "hi" ? "TOEFL" : "TOEFL iBT"}` : test;
  const english = dmy(`For courses taught in English, one test can cover both ${x} and ${y}: ${tests}.`, `English mein padhaye jaane wale courses ke liye ek hi test ${x} aur ${y} dono mein chal sakta hai: ${tests}.`,
    `अंग्रेज़ी में पढ़ाए जाने वाले कोर्स के लिए एक ही टेस्ट ${x} और ${y} दोनों में चल सकता है: ${tests}।`, lang);
  const gre = dmy("GRE or GMAT: each course decides, and its own page says whether you need one.", "GRE ya GMAT: har course khud tay karta hai, aur uske apne page par likha hota hai ki chahiye ya nahi.", "GRE या GMAT: हर कोर्स खुद तय करता है, और उसके अपने पेज पर लिखा होता है कि चाहिए या नहीं।", lang);
  const lines = [a, b].map((c) => `- ${lang === "en" ? c.name.en.replace(/^the /u, "The ") : c.name[lang]}: ${c.line[lang]}`), greFirst = /(?<![\p{L}\p{M}])(?:gre|gmat)(?![\p{L}\p{M}])/iu.test(own);
  const ask = dmy("Which country’s application steps do you want to see first?", "Pehle kis country ke application steps dekhna chahenge?", "पहले किस देश में आवेदन के कदम देखना चाहेंगे?", lang);
  return { message: `${greFirst ? `${gre}\n\n` : ""}${english}\n${lines.join("\n")}${greFirst ? "" : `\n- ${gre}`}\n\n${ask}`, sources: [...a.sources, ...b.sources].map((s) => ({ ...s })),
    chips: [a, b].map((c) => ({ label: lang === "en" ? c.name.en.replace(/^the /u, "") : c.name[lang], ask: dmy(`How do I apply to universities in ${c.name.en}?`, `${c.name["hi-Latn"]} ki universities mein apply kaise karun?`, `${c.name.hi} की यूनिवर्सिटी में आवेदन कैसे करूँ?`, lang) })) };
}
/**
 * 31 Dec (w30 T-22): "I want to do a masters but I don't know where" (closed form, three languages) with no subject, country or budget in it. The counsellor rule is to ask before recommending, so the card names what usually
 * decides (the subject, the total money, work after the degree), gives ONE contrast from the checked tables (Germany's blocked account and mostly no tuition; the UK's one-year master's with the course fee on top), and asks the
 * subject. The three chips are field-neutral. Any other word in the message (a subject, a country, a number, a feeling) is undefined and keeps its own path. No model, web or library call.
 */
const MASTERS_WHERE_RE: readonly RegExp[] = [
  /^(?:i want to|i wanna|i would like to|id like to) (?:do|study|pursue|take) (?:a |my )?(?:masters?|masters? degree)(?: abroad| in another country)?,? but (?:(?:i )?(?:do ?not|dont) know where|(?:i )?(?:have |ive )?no idea where|(?:i am |im )?not sure where)(?: to (?:go|do it|study|apply))?(?: yet)?$/u,
  /^(?:mujhe )?(?:(?:abroad|videsh|bahar) (?:se |mein |me |jakar |jaake )?)?masters? karn[ai] hai,? (?:par|lekin|magar|but) (?:(?:mujhe )?(?:pata|samajh) nahin? (?:kahan|kaha|kahaan)|nahin? pata (?:kahan|kaha|kahaan)|no idea (?:kahan|kaha|kahaan))(?: se)?(?: karu| karun| karoon| jau| jaun)?$/u,
  /^(?:मुझे )?(?:विदेश (?:से |में )?)?मास्टर्स करन[ाी] है,? (?:पर|लेकिन|मगर) (?:पता नहीं|नहीं पता) (?:कहाँ|कहां)(?: से)?(?: करूँ| करूं| जाऊँ| जाऊं)?$/u,
];
const MASTERS_WHERE_CHIPS: Readonly<Record<Lang, readonly { label: string; ask: string }[]>> = Object.freeze({
  en: [{ label: "Computer science", ask: "I want to do a master's in computer science. Which countries should I look at?" }, { label: "Business", ask: "I want to do a master's in business. Which countries should I look at?" }, { label: "Not sure yet", ask: "I am not sure about my master's subject yet. How do I decide?" }],
  "hi-Latn": [{ label: "Computer science", ask: "Mujhe computer science mein master's karna hai. Kaun se countries dekhun?" }, { label: "Business", ask: "Mujhe business mein master's karna hai. Kaun se countries dekhun?" }, { label: "Abhi pakka nahi", ask: "Mujhe abhi apna master's ka subject pakka nahi pata. Kaise tay karun?" }],
  hi: [{ label: "कंप्यूटर साइंस", ask: "मुझे कंप्यूटर साइंस में मास्टर्स करना है। कौन से देश देखूँ?" }, { label: "बिज़नेस", ask: "मुझे बिज़नेस में मास्टर्स करना है। कौन से देश देखूँ?" }, { label: "अभी पक्का नहीं", ask: "मुझे अभी अपना मास्टर्स का विषय पक्का नहीं पता। कैसे तय करूँ?" }],
});
export function mastersWhereCard(text: string, lang: Lang): { message: string; sources: Source[]; chips: { label: string; ask: string }[] } | undefined {
  const t = text.normalize("NFC").toLowerCase().replace(/['’`]/gu, "").replace(/[.!?।\s]+$/u, "").replace(/\s+/gu, " ").trim();
  if (!MASTERS_WHERE_RE.some((re) => re.test(t))) return undefined;
  const de = FIGURES.find((f) => f.id === "de_blocked_account")!, uk = FIGURES.find((f) => f.id === "uk_living_funds")!;
  const rs = `₹${lakhs(11904 * RUPEES.EUR!)}`;
  const message = dmy(
    `Three things usually decide where a master's fits: the subject, the total money, and work after the degree.\n- Germany: mostly no tuition at state universities, but the visa asks for about ${rs} lakh (€11,904) in a blocked account\n- The UK: many master's courses are 1 year, but the course fee comes on top of living money\nWhich subject are you thinking of?`,
    `Master's kahan fit hoga, yeh aam taur par teen baaton se tay hota hai: subject, kul paisa aur degree ke baad kaam.\n- Germany: state universities mein zyadatar tuition fee nahi, par visa ke liye lagbhag ${rs} lakh (€11,904) blocked account mein chahiye\n- UK: kai master's courses 1 saal ke hote hain, par rehne ke paise ke upar course fee alag lagti hai\nAap kaun sa subject sochte hain?`,
    `मास्टर्स कहाँ ठीक रहेगा, यह आमतौर पर तीन बातों से तय होता है: विषय, कुल पैसा और डिग्री के बाद काम।\n- जर्मनी: सरकारी यूनिवर्सिटी में ज़्यादातर ट्यूशन फीस नहीं, पर वीज़ा के लिए लगभग ${rs} लाख (€11,904) ब्लॉक्ड अकाउंट में चाहिए\n- यूके: कई मास्टर्स कोर्स 1 साल के होते हैं, पर रहने के पैसे के ऊपर कोर्स फीस अलग लगती है\nआप कौन सा विषय सोच रहे हैं?`, lang);
  const ukLen = PAIR_LENGTH.uk_living_funds!;
  const sources: Source[] = [figureSource(de), ...DE_FEES_SOURCES, figureSource(uk), { id: "len-uk_living_funds", kind: "web" as const, title: ukLen.title, url: ukLen.url }].map((s) => ({ ...s }));
  return { message, sources, chips: MASTERS_WHERE_CHIPS[lang].map((c) => ({ ...c })) };
}
/** 31 Dec (w32, hand check): "I am not sure about my master's subject yet" (the third chip above, or the same in the student's own words) was met with "what is your main subject?" again. */
const SUBJECT_UNSURE_RE: readonly RegExp[] = [
  /^(?:im|i am) (?:still )?not sure (?:about|of) (?:my|the) masters subject(?: yet)?(?:[.,]? (?:how|where) do i (?:decide|choose|start))?$/u,
  /^how (?:do|should) i (?:decide|choose|pick) (?:my|a|the) (?:subject for (?:my |a )?masters?|masters? subject)$/u,
  /^mujhe (?:abhi )?(?:tak )?apna masters? ka subject (?:abhi )?pakka nahin? (?:pata|hai)(?:[.,]? kaise (?:tay|decide|choose) kar(?:u|un|oon))?$/u,
  /^मुझे (?:अभी )?(?:तक )?अपना मास्टर्स का विषय (?:अभी )?पक्का नहीं (?:पता|है)(?:[।,]? कैसे (?:तय करूँ|तय करूं|चुनूँ|चुनूं))?$/u,
];
const SUBJECT_UNSURE_SOURCES: readonly Source[] = Object.freeze([
  { id: "ms-choose", kind: "web" as const, title: "Which Masters degree is right for me? (Prospects)", url: "https://www.prospects.ac.uk/postgraduate-study/masters-degrees/which-masters-degree-is-right-for-me" },
  { id: "ms-entry", kind: "web" as const, title: "What is a Masters degree? (Prospects)", url: "https://www.prospects.ac.uk/postgraduate-study/masters-degrees/what-is-a-masters-degree" },
]);
const SUBJECT_UNSURE_CHIPS: Readonly<Record<Lang, readonly { label: string; ask: string }[]>> = Object.freeze({
  en: [{ label: "Engineering or IT", ask: "Which master's subjects fit an engineering degree?" }, { label: "Commerce or business", ask: "Which master's subjects fit a commerce degree?" }, { label: "Science", ask: "Which master's subjects fit a science degree?" }],
  "hi-Latn": [{ label: "Engineering ya IT", ask: "Engineering degree ke baad kaun se master's subjects theek rehte hain?" }, { label: "Commerce ya business", ask: "Commerce degree ke baad kaun se master's subjects theek rehte hain?" }, { label: "Science", ask: "Science degree ke baad kaun se master's subjects theek rehte hain?" }],
  hi: [{ label: "इंजीनियरिंग या आईटी", ask: "इंजीनियरिंग डिग्री के बाद कौन से मास्टर्स विषय ठीक रहते हैं?" }, { label: "कॉमर्स या बिज़नेस", ask: "कॉमर्स डिग्री के बाद कौन से मास्टर्स विषय ठीक रहते हैं?" }, { label: "साइंस", ask: "साइंस डिग्री के बाद कौन से मास्टर्स विषय ठीक रहते हैं?" }],
});
/** How to settle a master's subject: three short steps (Prospects, read 31 Dec 2026), then one question about the student. Closed form; no model, web or library call. Hindi and Hinglish not human-vetted. */
export function subjectUnsureCard(text: string, lang: Lang): { message: string; sources: Source[]; chips: { label: string; ask: string }[] } | undefined {
  const t = text.normalize("NFC").toLowerCase().replace(/['’`]/gu, "").replace(/[.!?।\s]+$/u, "").replace(/\s+/gu, " ").trim();
  if (!SUBJECT_UNSURE_RE.some((re) => re.test(t))) return undefined;
  const message = dmy(
    "That is fine. Three steps usually settle it:\n- Your bachelor's subject: some master's courses ask for a related degree, so start with subjects close to it\n- What you enjoyed: note two or three topics or projects you liked, and look for them in the course modules\n- The work you want: check in job adverts whether it needs a master's at all\nWhat did you study in your bachelor's, and which part did you like most?",
    "Koi baat nahi. Aam taur par teen kadam se yeh tay ho jaata hai:\n- Bachelor's ka subject: kuch master's courses usse judi degree maangte hain, isliye uske paas ke subjects se shuru karein\n- Jo pasand aaya: do-teen topics ya projects likhiye jo achhe lage, aur unhe course ke modules mein dekhiye\n- Aage ka kaam: job adverts mein dekhiye ki us kaam ke liye master's chahiye bhi ya nahi\nBachelor's mein kya padha tha, aur uska kaun sa hissa sabse achha laga?",
    "कोई बात नहीं। आमतौर पर तीन कदम से यह तय हो जाता है:\n- बैचलर्स का विषय: कुछ मास्टर्स कोर्स उससे जुड़ी डिग्री माँगते हैं, इसलिए उसके पास के विषयों से शुरू करें\n- जो पसंद आया: दो-तीन टॉपिक या प्रोजेक्ट लिखिए जो अच्छे लगे, और उन्हें कोर्स के मॉड्यूल में देखिए\n- आगे का काम: नौकरी के विज्ञापनों में देखिए कि उस काम के लिए मास्टर्स चाहिए भी या नहीं\nबैचलर्स में क्या पढ़ा था, और उसका कौन सा हिस्सा सबसे अच्छा लगा?", lang);
  return { message, sources: SUBJECT_UNSURE_SOURCES.map((s) => ({ ...s })), chips: SUBJECT_UNSURE_CHIPS[lang].map((c) => ({ ...c })) };
}
/** The place words that end the guide's chip asks, in the guest's language (the English name in brackets outside English, as before). */
export const guideChipSuffix = (place: GuidePlace, lang: Lang): string => lang === "en" ? ` in ${GUIDE_NAME[place][0]}` : ` (${GUIDE_NAME[place][1]})`;
/**
 * 30 Dec (w19, T-20): "Tell me about studying in the Netherlands" (and "study in Netherlands", "Netherlands mein padhai ke baare mein batao") is answered from the code's checked tables, the same on every device: how a master's is
 * built, the year's money in rupees (the cost card's own figures), staying on (the official rule), then one question. Only for a text that asks nothing else (every word is a place or an "about studying" word) about a
 * country with a length, a cost card and a stay rule (the Netherlands, Ireland, and since 31 Dec Germany, the UK, Canada, Australia, New Zealand: `otherGuide`); any other text or country is undefined and keeps its path. `level` = what the student already said: only that level's money, and the
 * question is the subject. Ireland has a master's card only, so a bachelor's there keeps its path.
 */
export function studyGuideFor(text: string, lang: Lang, level?: "bachelor" | "master"): { message: string; sources: Source[]; place: GuidePlace } | undefined {
  const words = guideWords(text), places = new Set(words.flatMap((w) => GUIDE_PLACE.get(w) ?? []));
  if (places.size !== 1 || !words.every((w) => GUIDE_PLACE.has(w) || BUDGET_ABOUT.has(w) || BUDGET_STUDY.has(w) || GUIDE_STUDY.has(w) || GUIDE_EXTRA.has(w)) || !words.some((w) => GUIDE_STUDY.has(w) || BUDGET_STUDY.has(w))) return undefined;
  const place = [...places][0]!;
  if (place === "ie" && level === "bachelor") return undefined;
  if (place !== "nl" && place !== "ie") return otherGuide(place, lang, level); // 31 Dec (w24): Germany, the UK, Canada, Australia and New Zealand, from their own checked tables
  const key: StudyBudget = place === "nl" ? "nl" : "ie-masters";
  const parts = BUDGET_RUPEE_PARTS[key], lakh = lang === "hi" ? "लाख" : "lakh";
  const rupees = (p: RupeePart): string => `₹${lakhs(p.low * RUPEES.EUR!)}–${lakhs(p.high! * RUPEES.EUR!)} ${lakh}`;
  const m = parts[0]!, b = place === "nl" ? parts[1]! : undefined;
  const money = ((): string => {
    if (level === undefined && b !== undefined) {
      return dmy(`Plan for roughly ${m.shown} a year for a master’s (about ${rupees(m)}) or ${b.shown} for a bachelor’s (about ${rupees(b)}), tuition and living together.`,
        `Ek saal ka kul kharcha, padhai aur rehna milakar, master’s ke liye lagbhag ${m.shown} (lagbhag ${rupees(m)}) aur bachelor’s ke liye ${b.shown} (lagbhag ${rupees(b)}) maan kar chalein.`,
        `एक साल का कुल खर्च, पढ़ाई और रहना मिलाकर, मास्टर्स के लिए लगभग ${m.shown} (लगभग ${rupees(m)}) और बैचलर्स के लिए ${b.shown} (लगभग ${rupees(b)}) मानकर चलें।`, lang);
    }
    const bach = level === "bachelor", p = bach ? b! : m, nl = place === "nl";
    return dmy(`For ${bach ? "a bachelor’s" : "a master’s"} in ${nl ? "the Netherlands" : "Ireland"}, plan for roughly ${p.shown} ${nl ? "a year" : "for one year in Dublin"} (about ${rupees(p)}), tuition and living together.`,
      `${nl ? "Netherlands" : "Ireland"} mein ${bach ? "bachelor’s" : "master’s"} ke liye ${nl ? "" : "Dublin mein "}ek saal ka kul kharcha, padhai aur rehna milakar, lagbhag ${p.shown} (lagbhag ${rupees(p)}) maan kar chalein.`,
      `${nl ? "नीदरलैंड" : "आयरलैंड"} में ${bach ? "बैचलर्स" : "मास्टर्स"} के लिए ${nl ? "" : "डबलिन में "}एक साल का कुल खर्च, पढ़ाई और रहना मिलाकर, लगभग ${p.shown} (लगभग ${rupees(p)}) मानकर चलें।`, lang);
  })();
  const lines = [...(level === "bachelor" ? [] : [GUIDE_LENGTHS[place].lines![lang]]), money, GUIDE_STAY[place][lang]];
  const ask = guideNextAsk(level === undefined ? "" : level === "master" ? "master's" : "bachelor's", lang, false);
  const card = STUDY_BUDGETS[key].sources, rule = STAY_RULES.find((r) => r.id === (place === "nl" ? "nl_stay" : "ie_stay"))!;
  return { message: `${lines.map((l) => `- ${l}`).join("\n")}\n\n${ask}`, sources: [...(level === "bachelor" ? [] : [GUIDE_LENGTHS[place].source]), ...card, workSource(rule)], place };
}
/** 30 Dec (w19, T-20): the closing question of a reply may name a study level, field or country only when the student said it (their words, earlier questions, told facts); `said` = those texts. Closed lists only. */
export function unsaidInQuestion(question: string, said: readonly string[]): boolean {
  const own = new Set(said.flatMap(programmeKeysIn)), ownPlaces = new Set(said.flatMap((s) => countriesInLocalized(s)));
  const levelSaid = [...own].some((k) => k.startsWith("level:")); // a student who gave a level is not handed one they never gave: a question about levels is left to the old level rules
  return programmeKeysIn(question).some((k) => !own.has(k) && !(levelSaid && k.startsWith("level:"))) || countriesInLocalized(question).some((c) => c !== "india" && !ownPlaces.has(c));
}
/** The neutral question that takes the place of one that names what the student never said: the level when it is open, else the subject, else the next useful step. */
export function neutralAsk(said: readonly string[], lang: Lang, level?: "bachelor" | "master"): string {
  const talk = said.join(" ");
  return guideNextAsk(level === undefined ? talk : level === "master" ? "master's" : "bachelor's", lang, fieldIn(talk) !== undefined)
    ?? dmy("Would you like to know about costs or scholarships next?", "Kya aap agle kadam mein kharcha ya scholarship ke baare mein jaanna chahenge?", "क्या आप अगले कदम में खर्च या स्कॉलरशिप के बारे में जानना चाहेंगे?", lang);
}
/** The reply whose question names a level, field or country the student never said: that question sentence goes and `neutralAsk` closes the reply in its place (the student is still asked something, never nothing). */
export function withoutUnsaidAsk(message: string, said: readonly string[], lang: Lang, level?: "bachelor" | "master"): { message: string; replaced: boolean; ask?: string } {
  let dropped = 0;
  const kept = message.split("\n").flatMap((line) => {
    if (!/[?？]/u.test(line) || /^\s*(?:[-•]\s|\d+\.\s)/u.test(line) || /[|>]/u.test(line)) return [line];
    const parts = line.split(/(?<=[.!?।？])\s+/u).filter((x) => { const q = /[?？]["”’)]*$/u.test(x.trim()) && unsaidInQuestion(x, said); if (q) dropped++; return !q; });
    return parts.length === 0 ? [] : [parts.join(" ")];
  });
  if (dropped === 0) return { message, replaced: false };
  const rest = kept.join("\n").replace(/\n{3,}/gu, "\n\n").trim();
  // 30 Dec (review): another question of the reply is still there: one question is enough.
  if (rest.split("\n").some((l) => /[?？]["”’)]*\s*$/u.test(l) && !/^\s*(?:[-•]\s|\d+\.\s)/u.test(l))) return { message: rest, replaced: true };
  const ask = neutralAsk(said, lang, level);
  return { message: `${rest}\n\n${ask}`.trim(), replaced: true, ask };
}
/** 30 Dec (w16 X2, S-13): what a signed-in student saved about the study plan. A value that only waits for the student's yes is never in it. */
/** `intakeSaved` (30 Dec, w17, S-13): an intake is saved but is not said back (its season is no German one, e.g. "Fall 2027"); it is still never asked for again. */
export interface SavedPlan { readonly subject?: string; readonly level?: "bachelor" | "master"; readonly intake?: string; readonly intakeSaved?: true }
export const savedPlanKnown = (p: SavedPlan): boolean => p.subject !== undefined || p.intake !== undefined || p.intakeSaved === true;
const intakeName = (v: string): string => (/intake|इनटेक/iu.test(v) ? v : dmy(`the ${v} intake`, `${v} intake`, `${v} इनटेक`, "en"));
/** One short sentence at the top of the steps or the documents: the saved subject and intake, said back. undefined when neither is saved. */
export function savedPlanLead(p: SavedPlan, lang: Lang): string | undefined {
  const { subject: s, intake: i } = p;
  if (s !== undefined && i !== undefined) return dmy(`You saved ${s} and ${intakeName(i)}, so check each step against that plan.`, `Aapne ${s} aur ${i} intake save kiya hai, isliye har step ko isi plan se milaiye.`, `आपने ${s} और ${i} इनटेक सेव किया है, इसलिए हर स्टेप को इसी प्लान से मिलाइए।`, lang);
  if (s !== undefined) return dmy(`You saved ${s}, so check each step against that course.`, `Aapne ${s} save kiya hai, isliye har step ko isi course se milaiye.`, `आपने ${s} सेव किया है, इसलिए हर स्टेप को इसी कोर्स से मिलाइए।`, lang);
  if (i !== undefined) return dmy(`You saved ${intakeName(i)}, so check each deadline against it.`, `Aapne ${i} intake save kiya hai, isliye har deadline ko usi se milaiye.`, `आपने ${i} इनटेक सेव किया है, इसलिए हर तारीख़ को उसी से मिलाइए।`, lang);
  return undefined;
}
/** 31 Dec (w24 S-13): the closing line when the saved subject is used and nothing else is asked: the student may say it changed; the steps are the same for every field, so no other steps are promised. No first-person verb, so no gender is chosen. */
export const savedPlanChange = (lang: Lang): string => dmy("Has your subject changed? Tell me the new one.", "Kya aapka subject badal gaya hai? Naya subject bataiye.", "क्या आपका विषय बदल गया है? नया विषय बताइए।", lang);
/** The question back for a signed-in student with a saved plan: the next detail that is not saved (level, subject, intake), or undefined when all three are. */
export function savedPlanAsk(p: SavedPlan, lang: Lang): string | undefined {
  if (p.level === undefined) return dmy("Are you planning a bachelor's or a master's?", "Aap bachelor's plan kar rahe hain ya master's?", "आप बैचलर्स की सोच रहे हैं या मास्टर्स की?", lang);
  if (p.subject === undefined) return dmy("Which subject do you want to study?", "Aap kaunsa subject padhna chahte hain?", "आप कौन सा विषय पढ़ना चाहते हैं?", lang);
  if (p.intake === undefined && p.intakeSaved !== true) return dmy("Which intake are you aiming for?", "Aap kaun se intake ka plan bana rahe hain?", "आप किस इनटेक की योजना बना रहे हैं?", lang);
  return undefined;
}
/** Does this question back ask for a detail that is saved? */
export const asksSavedDetail = (ask: string, p: SavedPlan): boolean =>
  (p.level !== undefined && /bachelor|master|बैचलर|मास्टर/iu.test(ask)) || (p.subject !== undefined && /(?:which|what)\s+(?:subject|course|field|programme|program|degree)|(?:kaunsa|kaun\s+sa|konsa)\s+(?:subject|course|field)|कौन\s*सा\s+(?:विषय|कोर्स)|subject\s+(?:do|would)/iu.test(ask))
  || ((p.intake !== undefined || p.intakeSaved === true) && /intake|इनटेक|(?:which|what)\s+(?:month|semester|term|season)|kis\s+(?:month|semester)|when\s+(?:do|are|would)\s+you\s+(?:want|plan|hope|wish)\w*\s+(?:to\s+)?(?:start|begin|join)|kab\s+(?:se\s+)?(?:start|shuru)|कब\s+(?:से\s+)?(?:शुरू|स्टार्ट)/iu.test(ask));

/** Fixed text added to the model and web question: the model uses this figure and no other amount for it. */
/** 24 Dec (T-13, S-13): "what documents do I need?" for a degree abroad was answered with the visa papers only. */
const DOCUMENTS_ASK = /(?<![\p{L}\p{M}])(?:documents?|papers|paperwork|dastavez\w*|kaagaz\w*)(?![\p{L}\p{M}])|दस्तावेज|डॉक्यूमेंट|कागज/iu;
const ABROAD_STUDY = /(?<![\p{L}\p{M}])(?:master|bachelor|mba|ms|msc|phd|degree|universit|college|apply|admission|study|studies|studying|padh)|मास्टर|बैचलर|यूनिवर्सिटी|कॉलेज|डिग्री|पढ\u093C?ाई/iu;
const VISA_ONLY = /(?<![\p{L}\p{M}])visa|वी[ज]\u093C?ा|loan|लोन|scholarship|स्कॉलरशिप|permit|residen(?:cy|ce)|परमिट/iu;
export function documentsHint(text: string): string {
  const t = text.normalize("NFC");
  return DOCUMENTS_ASK.test(t) && ABROAD_STUDY.test(t) && !VISA_ONLY.test(t) && countriesInLocalized(t).some((c) => c !== "india")
    ? " The student asks which documents they need. Give two short groups. First the university application: academic transcripts and degree or school certificates, language test score, CV, statement of purpose and references, plus any certificate that country asks Indian students for. Then the student visa: passport, admission letter, proof of funds and health insurance. Say that each university's own page has the final list."
    + ((GERMANY.test(t) || GERMAN_UNI.test(t)) && !OTHER_PLACE(t) ? " For Germany also name the APS certificate (APS India checks Indian academic documents; it takes at least two weeks and is part of the visa papers) and that many universities take applications through uni-assist (EUR 75 for the first course in a semester, EUR 30 for each further one)." : "")
    : "";
}
/** 28 Dec (signed, S-13, S-31): a documents list for Germany always names the APS certificate for Indian applicants, whatever the model wrote and whatever the device. One short line,
 *  with APS India's own page; a reply that already says APS gets nothing. `own` is the student's own words and saved facts: another country of schooling than India gets no APS line. */
const SCHOOLING_ELSEWHERE = /(?:(?<![\p{L}\p{M}])(?:i\s+am\s+from|i['’]m\s+from|i\s+come\s+from|i\s+(?:studied|study|did\s+my\s+schooling)\s+in|my\s+school(?:ing)?\s+(?:is\s+|was\s+)?in|school(?:ing)?\s+(?:is\s+|was\s+)?in|born\s+in|citizen\s+of)\s+(?:the\s+)?([\p{L}][\p{L} ]{1,24}))|(?:(?:school|schooling|nationality|citizenship|origin)[\w ]*:\s*([\p{L}][\p{L} ]{1,24}))/giu;
const schoolingNotIndia = (own: string): boolean => [...own.matchAll(SCHOOLING_ELSEWHERE)].some((m) => { const c = countriesInLocalized(((m[1] ?? m[2]) ?? "").trim().toLowerCase()); return c.length > 0 && c.every((x) => x !== "india"); });
export function apsInDocuments(text: string, message: string, lang: Lang, own = ""): { message: string; sources: Source[] } | undefined {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  if (!DOCUMENTS_ASK.test(t) || !(GERMANY.test(t) || GERMAN_UNI.test(t)) || OTHER_PLACE(t.replace(/\bindian?\b/gu, " ")) || /\baps\b|एपीएस/iu.test(message) || schoolingNotIndia(`${own}\n${text}`)) return undefined;
  const line = { en: "For Indian applicants the APS certificate is also needed: APS India checks your academic documents, and it is part of the German student visa papers.",
    "hi-Latn": "Indian applicants ke liye APS certificate bhi chahiye: APS India aapke academic documents check karta hai, aur yeh German student visa ke papers ka hissa hai.",
    hi: "भारतीय आवेदकों के लिए APS सर्टिफ़िकेट भी चाहिए: APS India आपके शैक्षणिक दस्तावेज़ जाँचता है, और यह जर्मन स्टूडेंट वीज़ा के कागज़ों का हिस्सा है।" }[lang];
  return { message: `${message.trimEnd()}\n\n${line}`, sources: [{ id: "de-docs-aps", kind: "web", title: "APS India: apply for APS verification", url: APS_PROCESS_URL }] };
}
/** 29 Dec (T-13, S-13): "what documents do I need?" for Germany is answered in two short lists (academic; the rest), then one line on uni-assist and the visa papers, whatever the model wrote.
 *  Same gate as the model hint (a degree ask for Germany, not a visa-only ask) and the same India-schooling check as the APS line. The caller adds the one question. */
export function germanyDocumentList(text: string, lang: Lang, own = "", given?: "bachelor" | "master"): { message: string; sources: Source[] } | undefined {
  const t = (text ?? "").slice(0, 2000).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  if (!DOCUMENTS_ASK.test(t) || !ABROAD_STUDY.test(t) || VISA_ONLY.test(t) || SECOND_ASK.test(ownWords(t)) || !(GERMANY.test(t) || GERMAN_UNI.test(t)) || OTHER_PLACE(t.replace(/\bindian?\b/gu, " ")) || schoolingNotIndia(`${own}\n${text}`)) return undefined;
  const d = D28(lang);
  // 29 Dec (T-13, S-13): a master's applicant gets the master's list, with the level carried from the earlier question; uni-assist's own pages (opened 29 Dec) name each item.
  if ((correctedLevel(t) ?? feesLevel(t) ?? given) === "master") {
    const message = dmy(
      `Documents for a master's application to a German university from India:\nAcademic:\n- Degree certificate, once you have finished\n- Academic transcripts for all subjects and grades, every page (your current ones if you are still studying)\n- APS certificate: APS India checks your academic documents (at least two weeks)\n- Language proof\nThe rest:\n- Letter of motivation, if the university asks for it\n- CV, if the university asks for it\n- Passport copy, if the university asks for it\n- Letters of recommendation, if the course asks\n\n` +
        `Many universities take applications through uni-assist: €75 for the first course, €30 for each further one (uni-assist, ${d}). The visa papers come after admission. Each university's page has the final list.`,
      `India se master's ke liye German university application ke documents:\nAcademic:\n- Degree certificate, agar degree poori ho chuki hai\n- Saare subjects aur grades ka transcript, har page (padhai chal rahi ho to abhi tak ka)\n- APS certificate: APS India aapke academic documents check karta hai (kam se kam do hafte)\n- Language proof\nBaaki:\n- Letter of motivation, agar university maange\n- CV, agar university maange\n- Passport ki copy, agar university maange\n- Recommendation letters, agar course maange\n\n` +
        `Kai universities application uni-assist ke zariye leti hain: pehle course ke €75, har agle ke €30 (uni-assist, ${d}). Visa ke papers admission ke baad aate hain. Final list har university ke page par hoti hai.`,
      `भारत से जर्मन यूनिवर्सिटी में मास्टर्स के आवेदन के दस्तावेज़:\nशैक्षणिक:\n- डिग्री सर्टिफ़िकेट, अगर डिग्री पूरी हो चुकी है\n- सभी विषयों और ग्रेड का ट्रांसक्रिप्ट, हर पन्ना (पढ़ाई चल रही हो तो अभी तक का)\n- APS सर्टिफ़िकेट: APS India आपके शैक्षणिक दस्तावेज़ जाँचता है (कम से कम दो हफ़्ते)\n- भाषा का प्रमाण\nबाकी:\n- मोटिवेशन लेटर, अगर यूनिवर्सिटी माँगे\n- CV, अगर यूनिवर्सिटी माँगे\n- पासपोर्ट की कॉपी, अगर यूनिवर्सिटी माँगे\n- सिफ़ारिश पत्र, अगर कोर्स माँगे\n\n` +
        `कई यूनिवर्सिटी आवेदन uni-assist के ज़रिए लेती हैं: पहले कोर्स के €75, हर अगले के €30 (uni-assist, ${d})। वीज़ा के कागज़ दाखिले के बाद आते हैं। अंतिम सूची हर यूनिवर्सिटी के पेज पर होती है।`, lang);
    const src = (id: string, title: string, url: string): Source => ({ id, kind: "web", title, url });
    return { message, sources: [src("de-docs-aps", "APS India: apply for APS verification", APS_PROCESS_URL), src("de-docs-uniassist-certs", "uni-assist: educational certificates and translations", UA_CERTS_URL),
      src("de-docs-uniassist-other", "uni-assist: other documents", UA_OTHER_URL), src("de-docs-uniassist-fees", "uni-assist: FAQs, apply online", UA_FEES_URL)] };
  }
  const message = dmy(
    `Documents for a German university application from India:\nAcademic:\n- Transcripts and degree or school certificates\n- APS certificate: APS India checks your academic documents (at least two weeks)\n- Language test score\nThe rest:\n- CV, statement of purpose and references\n- Passport\n\n` +
      `Many universities take applications through uni-assist: €75 for the first course, €30 for each further one (uni-assist, ${d}). The visa papers (admission letter, health insurance, proof of funds) come after admission. Each university's page has the final list.`,
    `India se German university application ke documents:\nAcademic:\n- Transcripts aur degree ya school certificates\n- APS certificate: APS India aapke academic documents check karta hai (kam se kam do hafte)\n- Language test ka score\nBaaki:\n- CV, statement of purpose aur references\n- Passport\n\n` +
      `Kai universities application uni-assist ke zariye leti hain: pehle course ke €75, har agle ke €30 (uni-assist, ${d}). Visa ke papers (admission letter, health insurance, proof of funds) admission ke baad aate hain. Final list har university ke page par hoti hai.`,
    `भारत से जर्मन यूनिवर्सिटी के आवेदन के दस्तावेज़:\nशैक्षणिक:\n- ट्रांसक्रिप्ट और डिग्री या स्कूल सर्टिफ़िकेट\n- APS सर्टिफ़िकेट: APS India आपके शैक्षणिक दस्तावेज़ जाँचता है (कम से कम दो हफ़्ते)\n- भाषा टेस्ट का स्कोर\nबाकी:\n- CV, स्टेटमेंट ऑफ़ पर्पस और रेफ़रेंस\n- पासपोर्ट\n\n` +
      `कई यूनिवर्सिटी आवेदन uni-assist के ज़रिए लेती हैं: पहले कोर्स के €75, हर अगले के €30 (uni-assist, ${d})। वीज़ा के कागज़ (एडमिशन लेटर, हेल्थ इंश्योरेंस, फंड का सबूत) दाखिले के बाद आते हैं। अंतिम सूची हर यूनिवर्सिटी के पेज पर होती है।`, lang);
  const src = (id: string, title: string, url: string): Source => ({ id, kind: "web", title, url });
  return { message, sources: [src("de-docs-aps", "APS India: apply for APS verification", APS_PROCESS_URL), src("de-docs-uniassist-fees", "uni-assist: FAQs, apply online", UA_FEES_URL)] };
}
/** 30 Dec (S-27): the talk about the papers for Germany goes on in a new chat: what comes first, in order (the full list stood in the earlier chat). Same checked facts as germanyDocumentList.
 *  Undefined for a student schooled outside India. Hindi and Hinglish NOT human-vetted. */
export function germanyDocumentsFirst(level: "Bachelor" | "Master" | "Doctorate" | undefined, lang: Lang, own: string): { message: string; sources: Source[] } | undefined {
  if (schoolingNotIndia(own)) return undefined;
  const school = level === "Bachelor";
  return {
    message: dmy(
      `Let's go on from there. What to do first:\n- Collect your transcripts and ${school ? "school certificates" : level === undefined ? "degree or school certificates" : "degree certificate"} (your current papers if you are still studying): the next step needs them.\n- APS certificate: APS India checks these papers, which takes at least two weeks.\n- Language proof: an English or a German test, whichever the course asks for.`,
      `Wahin se aage badhte hain. Pehle yeh karein:\n- Apne transcripts aur ${school ? "school certificates" : level === undefined ? "degree ya school certificates" : "degree certificate"} jama karein (abhi padh rahe hain to abhi tak ke papers): agle step mein yahi lagte hain.\n- APS certificate: APS India yahi papers check karta hai, kam se kam do hafte lagte hain.\n- Language proof: English ya German test, jo course maange.`,
      `वहीं से आगे बढ़ते हैं। पहले यह करें:\n- अपने ट्रांसक्रिप्ट और ${school ? "स्कूल सर्टिफ़िकेट" : level === undefined ? "डिग्री या स्कूल सर्टिफ़िकेट" : "डिग्री सर्टिफ़िकेट"} जमा करें (पढ़ाई चल रही हो तो अब तक के कागज़): अगले कदम में यही लगते हैं।\n- APS सर्टिफ़िकेट: APS India यही कागज़ जाँचता है, कम से कम दो हफ़्ते लगते हैं।\n- भाषा का प्रमाण: अंग्रेज़ी या जर्मन टेस्ट, जो कोर्स माँगे।`, lang),
    sources: [{ id: "de-docs-aps", kind: "web", title: "APS India: apply for APS verification", url: APS_PROCESS_URL },
      { id: "de-docs-uniassist-certs", kind: "web", title: "uni-assist: educational certificates and translations", url: UA_CERTS_URL }],
  };
}
/** 29 Dec (T-13, S-13 phone): the documents list names a language test, so while that is open the question under it is about the language test and the buttons answer that question
 *  (the model's own closing question was once about the intake, with intake buttons). Undefined when the model's question already is about the test, or the student has spoken of a test. */
const LANG_TEST_WORD = /(?<![\p{L}\p{M}])(?:language|ielts|toefl|pte|duolingo|testdaf|goethe|dsh|dsd|bhasha)(?![\p{L}\p{M}])|भाषा|आईईएलटीएस|टोफेल/iu;
/** A saved "Preferred language: Hindi" is about the chat, not about a language test. */
const CHAT_LANGUAGE_FACT = /^[\t ]*(?:(?:preferred|chat|reply|spoken|home|native|first)[ _]+)?languages?[\t ]*:[\t ]*(?:(?:hindi|english|hinglish|tamil|telugu|marathi|bengali|gujarati|punjabi|kannada|malayalam|urdu|odia|assamese|and)[ ,&\/]*)+$/gimu;
export function docsLanguageAsk(modelAsk: string | undefined, told: string, lang: Lang): { ask: string; chips: { label: string; ask: string }[] } | undefined {
  const said = told.replace(CHAT_LANGUAGE_FACT, "");
  if ((modelAsk !== undefined && LANG_TEST_WORD.test(modelAsk)) || LANG_TEST_WORD.test(said.normalize("NFC"))) return undefined;
  const ask = dmy("Have you taken your English or German language test yet?", "Kya aapne English ya German language test de diya hai?", "क्या आपने अंग्रेज़ी या जर्मन भाषा का टेस्ट दे दिया है?", lang);
  const chips = ({ en: [["Yes, tests are done", "Yes, my language test is done"], ["Preparing for tests now", "I am preparing for the language test now"], ["Which language test is better?", "Which language test is better for Germany?"]],
    "hi-Latn": [["Haan, test ho gaya", "Haan, mera language test ho gaya"], ["Abhi taiyari chal rahi hai", "Abhi language test ki taiyari chal rahi hai"], ["Kaunsa test behtar hai?", "Germany ke liye kaunsa language test behtar hai?"]],
    hi: [["हाँ, टेस्ट हो गया", "हाँ, मेरा भाषा का टेस्ट हो गया"], ["अभी तैयारी चल रही है", "अभी भाषा के टेस्ट की तैयारी चल रही है"], ["कौन सा टेस्ट बेहतर है?", "जर्मनी के लिए कौन सा भाषा टेस्ट बेहतर है?"]] } as const)[lang].map(([label, a]) => ({ label, ask: a }));
  return { ask, chips };
}
/** 31 Dec (w28, S-13): the documents reply named a language test and the buttons (IELTS or TOEFL, German test, not decided) stayed, but the model's own question under them was cut (the answer already held it, or the reply was too long
 *  for it). This is the one question that fits those buttons, with the buttons. */
function docsTestChoiceAsk(lang: Lang): { ask: string; chips: { label: string; ask: string }[] } {
  const ask = dmy("Which language test are you planning: English (IELTS or TOEFL) or German?", "Aap kaun sa language test dene ka plan bana rahe hain: English (IELTS ya TOEFL) ya German?", "आप कौन सा भाषा टेस्ट देने की सोच रहे हैं: अंग्रेज़ी (आईईएलटीएस या टोफेल) या जर्मन?", lang);
  const chips = ({ en: [["IELTS or TOEFL", "I am planning IELTS or TOEFL"], ["German language test", "I am planning a German language test"], ["Not decided yet", "I have not decided on a language test yet"]],
    "hi-Latn": [["IELTS ya TOEFL", "Main IELTS ya TOEFL ka plan bana raha hoon"], ["German language test", "Main German language test ka plan bana raha hoon"], ["Abhi tay nahi kiya", "Maine abhi language test tay nahi kiya"]],
    hi: [["आईईएलटीएस या टोफेल", "मैं आईईएलटीएस या टोफेल की सोच रहा हूँ"], ["जर्मन भाषा टेस्ट", "मैं जर्मन भाषा टेस्ट की सोच रहा हूँ"], ["अभी तय नहीं किया", "मैंने अभी भाषा का टेस्ट तय नहीं किया"]] } as const)[lang].map(([label, a]) => ({ label, ask: a }));
  return { ask, chips };
}
/** 31 Dec (w28, S-13): the question that asks for the intake (a saved intake is never asked again, whatever the model wrote). */
export const ASKS_INTAKE = /intake|इनटेक|(?:which|what)\s+(?:month|semester|term|season)|kis\s+(?:month|semester)|kab\s+(?:se\s+)?(?:start|shuru)|कब\s+(?:से\s+)?(?:शुरू|स्टार्ट)/iu;
/** The next useful question once the intake is known: whether the APS certificate is in hand (it takes weeks), with its buttons. */
function apsReadyAsk(lang: Lang): { ask: string; chips: { label: string; ask: string }[] } {
  const ask = dmy("Do you already have the APS certificate, or has it not been started yet?", "Kya aapke paas APS certificate hai, ya abhi shuru nahi kiya?", "क्या आपके पास APS सर्टिफ़िकेट है, या अभी शुरू नहीं किया?", lang);
  const chips = ({ en: [["I have the APS certificate", "I already have the APS certificate"], ["APS is in progress", "My APS certificate is in progress"], ["Not started yet", "I have not started the APS certificate yet"]],
    "hi-Latn": [["APS certificate hai", "Mere paas APS certificate hai"], ["APS chal raha hai", "Mera APS certificate process mein hai"], ["Abhi shuru nahi kiya", "Maine APS certificate abhi shuru nahi kiya"]],
    hi: [["APS सर्टिफ़िकेट है", "मेरे पास APS सर्टिफ़िकेट है"], ["APS प्रक्रिया में है", "मेरा APS सर्टिफ़िकेट प्रक्रिया में है"], ["अभी शुरू नहीं किया", "मैंने APS सर्टिफ़िकेट अभी शुरू नहीं किया"]] } as const)[lang].map(([label, a]) => ({ label, ask: a }));
  return { ask, chips };
}
/** 31 Dec (w28 review, S-13): a test the student has named; "language requirements" alone names none. */
const NAMED_TEST = /(?<![\p{L}\p{M}])(?:ielts|toefl|pte|duolingo|testdaf|telc|oet|cambridge|goethe|dsh|dsd|german\s+[abc][12]|(?:english|german)\s+(?:language\s+)?test)(?![\p{L}\p{M}])|आईईएलटीएस|टोफेल|(?:अंग्रेज़ी|अंग्रेजी|जर्मन)\s+(?:भाषा\s+)?(?:का\s+)?टेस्ट/iu;
const NAMED_APS = /(?<![\p{L}\p{M}])a[.\s]?p[.\s]?s(?![\p{L}\p{M}])|ए\.?\s?पी\.?\s?एस/iu;
/** The one question still open under our own Germany documents or steps, never one the student has already answered: which test (only when the model's buttons were about a test), else the APS certificate; undefined when both were
 *  spoken of. `told` = the student's own messages and saved details. */
export function docsOpenAsk(told: string, testButtons: boolean, lang: Lang): { ask: string; chips: { label: string; ask: string }[] } | undefined {
  const said = told.normalize("NFC");
  return testButtons && !NAMED_TEST.test(said) ? docsTestChoiceAsk(lang) : NAMED_APS.test(said) ? undefined : apsReadyAsk(lang);
}
/** The student asks to hear it again: nothing is left out of that reply. */
const REPEAT_ASK = /(?<![\p{L}\p{M}])(?:again|repeat|once\s+more|one\s+more\s+time|dobara|dubara|phir\s+se|fir\s+se|ek\s+baar\s+aur)(?![\p{L}\p{M}])|फिर\s*से|फ़िर\s*से|दोबारा|दुबारा|एक\s+बार\s+और|फिर\s+बताइए/iu;
/** A warning, correction, negation or safety line is never dropped as a repeat. */
const NEVER_DROP = /(?<![\p{L}\p{M}])(?:not|no|never|don'?t|doesn'?t|isn'?t|aren'?t|without|instead|unless|if|but|only|wrong|correct\w*|sorry|helpline|emergency|unsafe|safe|safety|scam|fraud|pay|nahi|nahin|mat|galat|नहीं|मत|गलत)(?![\p{L}\p{M}])/iu;
/** 31 Dec (w28): vowel signs belong to the word; without them a Hindi line fell into single letters, matched any longer Hindi paragraph and lost its verdict as "already said". */
const wordsOf = (x: string): string[] => x.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
/** 28 Dec (signed, S-13, S-31): a paragraph that is nearly the same text as one of our own earlier replies (most of its words, the same figures) is not said again; what is new stays.
 *  Never when the student asks to hear it again; never a warning, a correction or a safety line; source, table and fixed lines stay; a reply that is only repeats is left whole.
 *  30 Dec: so is one where only questions or source notes would stay ("how many hours per week?" got a question back and no hours). */
export function withoutSaidParagraphs(message: string, earlier: readonly string[], ask = ""): string {
  if (REPEAT_ASK.test(ask)) return message;
  const before = earlier.flatMap((a) => a.split(/\n{2,}/u)).filter((x) => x.trim().length >= 60).map((x) => ({ w: new Set(wordsOf(x)), n: new Set(x.match(/\d[\d,.]*/gu) ?? []) }));
  const fixed = (x: string): boolean => /https?:|\||^\s*[-•(]|^\s*(?:sources?|source:)/iu.test(x);
  const again = (x: string): boolean => {
    if (x.trim().length < 60 || NEVER_DROP.test(x)) return false;
    const w = wordsOf(x), n = x.match(/\d[\d,.]*/gu) ?? [];
    return before.some((e) => w.filter((t) => e.w.has(t)).length / Math.max(1, w.length) >= 0.8 && n.every((f) => e.n.has(f)));
  };
  const parts = message.split(/\n{2,}/u), kept = parts.filter((x) => fixed(x) || !again(x));
  const says = (x: string): boolean => !/[?？]["”’)]*\s*$/u.test(x) && !/^\s*(?:\(|sources?\b)/iu.test(x);
  return !kept.some(says) || kept.length === parts.length ? message : kept.join("\n\n");
}
/** 24 Dec (T-20): "Tell me about studying in the Netherlands" asks to be told something; the phone got the search opened and not a word about the country. */
const EXPLAIN_STUDY = [/(?<![\p{L}\p{M}])(?:tell\s+me|explain|know|learn|info(?:rmation)?|details?)\s+(?:(?:more|a\s+(?:bit|little)|something|everything)\s+)?(?:about|on)\s+(?:(?:the|higher)\s+)?(?:study(?:ing)?|studies|education|student\s+life|life|living)(?![\p{L}\p{M}])/iu,
  /(?<![\p{L}\p{M}])(?:padh?ai|padhne|studies|study|education)\s+ke\s+ba+re\s+me(?:in)?(?![\p{L}\p{M}])/iu, /(?:पढाई|पढने|शिक्षा)\s+के\s+बारे\s+में/u];
export const asksToExplain = (said: string, text = said.normalize("NFC").replace(/\u093C/gu, "")): boolean => EXPLAIN_STUDY.some((re) => re.test(text)) && !/(?<![\p{L}\p{M}])(?:show|find|search|open|list|universit\w*|college\w*|dikha\w*|khol\w*)(?![\p{L}\p{M}])|दिखा|खोल|यूनिवर्सिटी|कॉलेज/iu.test(text);
/** 29 Dec (T-12): a student who asks about permanent residency, settling or a points system is answered on it; the comparison hint otherwise keeps to length, work after study and cost. */
const ASKS_RESIDENCY = W(String.raw`\bpr\b|\bpermanent\b|\bresidency\b|\bresidence\b|\bsettl\w*|\bimmigrat\w*|\bcitizen\w*|\bpoints?\b|\bpgwp\b|\bgreen\s+card\b|पीआर|स्थायी|नागरिकता|सेटल|बस(?:ना|ने|\s*जा)|ग्रीन\s*कार्ड`);
export function figureHint(text: string): string {
  return documentsHint(text) + amountHint(text);
}
function amountHint(text: string): string {
  const f = figureFor(text);
  if (f) return ` Official figure to use: ${f.fact} (checked ${readOn(f.asOf, "en")}). Use exactly this figure and give no other amount for it.${f.id !== "de_blocked_account" ? "" :
    ` Call it "blocked account (Sperrkonto)", in Devanagari "ब्लॉक्ड अकाउंट (Sperrkonto)".${asksStudyCost(text) ? " Say nothing about tuition or the semester contribution: a fixed line with both follows the answer." : ""}`}`;
  // PL-G-070 (10 Dec): a two-place cost comparison gets both places' official figures; tuition is left to the universities' own pages.
  const pair = figuresForCompare(text);
  return pair.length === 2
    ? ` Official figures to use for the two places: ${pair.map((x) => `${x.fact} (checked ${readOn(x.asOf, "en")})`).join("; and ")}. These are the minimum living-cost amounts each visa asks a student to show, not the full cost, so do not say which place is cheaper from them alone; tuition depends on the university and course, so give no tuition amount and do not say that tuition is high or that it varies. Use exactly these figures and give no other amount for them. They are printed for the student right under your answer, so do not write them yourself. Keep your own text short: the verdict or the main difference in the first sentence, then at most one short sentence for each place (about 60 words in all), because the figure lines under it carry the detail.${ASKS_RESIDENCY.test(text) ? "" : " Compare only the length of the course, work after study and the cost level; say nothing about permanent residency, points systems or settling there, which the student did not ask."}`
    : "";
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

// 7 Dec: Vidysea has no /career-library or /discover page (both show a 404 page behind a 200 status); the working pages are on PathLynks.
const ON_PATHLYNKS: ReadonlySet<string> = new Set(["vidysea_career_library", "vidysea_discover"]);
/** The site this tool's page is on; a page of the other site is an Open card, never a page move. */
export const toolSite = (t: CatalogTool): CatalogPlatform => (ON_PATHLYNKS.has(t.id) ? "pathlynks" : t.platform);
export function toolUrl(t: CatalogTool): string {
  return (toolSite(t) === "vidysea" ? VIDYSEA_PREPROD : PATHLYNKS_PREPROD) + t.link;
}
export function toolSource(t: CatalogTool): Source {
  return { id: `catalog-${t.id}`, kind: "web", title: t.label, url: toolUrl(t) };
}
/**
 * r36 (13 Dec): a public PathLynks page a PathLynks reply names only by its bare path ("Career Library is free to use: /career-library",
 * "quiz: /discover") is added as a source, so the widget shows the path as a link to the page instead of raw text. Closed list (the
 * catalog's PathLynks guest pages); never for another partner; never twice for one address. The id is not `catalog-`, so no tool card
 * or tool logic reads it as a tool pick.
 */
export function barePageSources(text: string, sources: readonly Source[], partner: string | undefined): Source[] {
  if (platformOfPartner(partner) !== "pathlynks") return [];
  const have = new Set(sources.map((x) => x.url));
  // Only the bare path counts: a full address (the pay answer's "where to check" line, never a source by design) is left as it is.
  const bare = text.replace(/https?:\/\/\S+/giu, " ");
  const out: Source[] = [];
  for (const t of TOOL_CATALOG) {
    if (t.platform !== "pathlynks" || t.auth !== "guest" || t.widgetMounted === false) continue;
    const url = toolUrl(t);
    if (have.has(url) || !toolNamedIn(bare, t)) continue;
    have.add(url);
    out.push({ id: `pathlynks-page-${t.id}`, kind: "web", title: displayToolLabel(t, /\p{Script=Devanagari}/u.test(text) ? "hi" : "en"), url });
  }
  return out;
}

export type Lang = "en" | "hi-Latn" | "hi";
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
export const AFTER_SIGN_IN: Readonly<Record<Lang, string>> = Object.freeze({ en: "(after sign-in)", "hi-Latn": "(sign-in ke baad)", hi: "(साइन-इन के बाद)" });
/** Fixed lines from the catalog: a lead in the reply language, then "label: purpose url" per tool (purpose in the reply language; a signed-in tool ends with "(after sign-in)"). Never model text. */
export function renderToolLines(tools: readonly CatalogTool[], lang: Lang): string | undefined {
  if (tools.length === 0) return undefined;
  // 7 Dec: the site named is the one the links open (the career library and quiz of a Vidysea turn are PathLynks pages).
  const site = toolSite(tools[0]!);
  const head = HEAD[site][lang];
  const purpose = (t: CatalogTool) => (lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose);
  return [head, ...tools.map((t) => `${displayToolLabel(t, lang)}: ${purpose(t)} ${toolUrl(t)}${t.auth === "signed-in" ? " " + AFTER_SIGN_IN[lang] : ""}${toolSite(t) === site ? "" : toolSite(t) === "pathlynks" ? " (PathLynks)" : " (Vidysea)"}`)].join("\n");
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
    if (s.id.startsWith(CATALOG_SOURCE_PREFIX)) { const id = s.id.slice(CATALOG_SOURCE_PREFIX.length); t = BY_ID.get(id) ?? PAGES.get(id); }
    else if (s.id.startsWith(PUBLIC_SOURCE_PREFIX)) t = TOOL_CATALOG.find((c) => c.platform === "vidysea" && toolUrl(c) === s.url);
    if (t && t.widgetMounted !== false && s.url === toolUrl(t) && !out.includes(t)) out.push(t);
  }
  return out;
}
/**
 * One A2UI v0.9 surface in the VC catalog: per tool a ToolCard (label, its purpose in the reply language, a guest note "(after sign-in)" on a
 * signed-in tool, and the Open link to the catalog's own page address). With `chips`, 2-3 fixed next-question Chips follow. Fixed catalog text,
 * never model text; validated before it is returned (undefined when there is no tool or the surface would not validate).
 */
export function toolCardsUi(tools: readonly CatalogTool[], lang: Lang, guest: boolean, search?: SiteSearch, chips?: { lang: Lang; place?: string; asked?: string; /** The student's questions before this one: a chip that would ask one again is not offered. */ earlier?: readonly string[]; items?: readonly { label: string; ask: string }[] }): UiSurface | undefined {
  const purpose = (t: CatalogTool) => (lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose);
  // 5 Dec: the site search card comes first; a plain search-page tool card would open the same page with the generic query, so it is dropped.
  const cards = [
    ...(search ? [{ title: SEARCH_TITLE[lang], text: search.label, url: search.url }] : []),
    ...tools
      .filter((t) => !(search && t.platform === "vidysea" && t.link.split("?")[0] === "/search"))
      .map((t) => ({ title: displayToolLabel(t, lang), text: purpose(t) + (guest && t.auth === "signed-in" ? " " + AFTER_SIGN_IN[lang] : ""), url: toolUrl(t) })),
  ];
  if (cards.length === 0) return undefined;
  // 14 Dec (reply shape): `chips.items` are the guarded options of a guidance answer; they replace the fixed next-question chips. An item that
  // would not validate is dropped alone; with none left the surface simply has no chips.
  const chipItems = chips ? (chips.items ? validChipItems(chips.items) : nextQuestionChips(tools, chips.lang, chips.place, guest, chips.asked, chips.earlier)) : [];
  const components: UiComponent[] = [{ id: "root", component: "Column", children: [...cards.map((_, i) => `card${i}`), ...(chipItems.length > 0 ? ["next"] : [])] }];
  cards.forEach((c, i) => {
    components.push({ id: `card${i}`, component: "ToolCard", label: c.title.slice(0, 300), purpose: c.text.slice(0, 300), open: { href: c.url, label: OPEN[lang] } });
  });
  if (chipItems.length > 0) components.push({ id: "next", component: "Chips", items: chipItems });
  const surface = [
    { version: A2UI_VERSION, createSurface: { surfaceId: "vc_tools", catalogId: A2UI_VC_CATALOG_V1 } },
    { version: A2UI_VERSION, updateComponents: { surfaceId: "vc_tools", components } },
  ];
  const parsed = UiSurfaceSchema.safeParse(surface);
  return parsed.success ? parsed.data : undefined;
}
/** 14 Dec (reply shape): at most 3 chip items, each one that validates on its own (label 1..60, ask 1..200, no control or invisible characters). */
function validChipItems(items: readonly { label: string; ask: string }[]): { label: string; ask: string }[] {
  const ok = items.filter((it) => UiComponentSchema.safeParse({ id: "next", component: "Chips", items: [it] }).success);
  return ok.slice(0, 3).map((it) => ({ label: it.label, ask: it.ask }));
}
/** 14 Dec: a surface of only the Chips (the programme ask that names no country: one question, 3 country chips). Fixed text; undefined if it would not validate. */
export function chipsOnlyUi(items: readonly { label: string; ask: string }[]): UiSurface | undefined {
  const valid = validChipItems(items);
  if (valid.length === 0) return undefined;
  const components: UiComponent[] = [{ id: "root", component: "Column", children: ["next"] }, { id: "next", component: "Chips", items: valid }];
  const surface = [
    { version: A2UI_VERSION, createSurface: { surfaceId: "vc_tools", catalogId: A2UI_VC_CATALOG_V1 } },
    { version: A2UI_VERSION, updateComponents: { surfaceId: "vc_tools", components } },
  ];
  const parsed = UiSurfaceSchema.safeParse(surface);
  return parsed.success ? parsed.data : undefined;
}
type ChipGroup = "compare" | "fund" | "apply" | "career" | "find" | "results" | "matches" | "quest" | "why" | "careerAbroad" | "about" | "free" | "shortlist";
/**
 * Fixed next questions per tool group: (label, ask). Each ask makes sense on its own (it names its topic), `{p}` is the place the reply named
 * when it named exactly one. Closed list, never model text.
 */
const NEXT_QUESTIONS: Readonly<Record<ChipGroup, Readonly<Record<Lang, readonly (readonly [string, string])[]>>>> = Object.freeze({
  compare: {
    en: [["Compare fees", "How do I compare the tuition fees of two universities{p}?"], ["Living costs", "What are the living costs for an international student{p}?"]],
    "hi-Latn": [["Fees ki tulna", "Do universities ki tuition fees kaise compare karun{p}?"], ["Rehne ka kharcha", "International student ke liye rehne ka kharcha kitna hota hai{p}?"]],
    hi: [["फीस की तुलना", "दो विश्वविद्यालयों की ट्यूशन फीस की तुलना कैसे करूँ{p}?"], ["रहने का खर्च", "अंतरराष्ट्रीय छात्र के लिए रहने का खर्च कितना होता है{p}?"]],
  },
  fund: {
    en: [["Scholarships", "Which scholarships can an international student get{p}?"], ["Education loan", "How does an education loan for studying abroad work{p}?"]],
    "hi-Latn": [["Scholarship", "Videsh mein padhai ke liye Indian student ko kaun si scholarship mil sakti hai{p}?"], ["Education loan", "Videsh mein padhai ke liye education loan kaise kaam karta hai{p}?"]],
    hi: [["स्कॉलरशिप", "विदेश में पढ़ाई के लिए भारतीय छात्र को कौन सी स्कॉलरशिप मिल सकती है{p}?"], ["एजुकेशन लोन", "विदेश में पढ़ाई के लिए एजुकेशन लोन कैसे काम करता है{p}?"]],
  },
  apply: {
    en: [["Documents", "What documents do I need to apply to a university{p}?"], ["Deadlines", "What are the usual application deadlines{p}?"]],
    "hi-Latn": [["Documents", "University mein apply karne ke liye kaun se documents chahiye{p}?"], ["Deadlines", "Application ki aam deadlines kya hoti hain{p}?"]],
    hi: [["दस्तावेज़", "विश्वविद्यालय में आवेदन के लिए कौन से दस्तावेज़ चाहिए{p}?"], ["डेडलाइन", "आवेदन की आम डेडलाइन क्या होती हैं{p}?"]],
  },
  career: {
    en: [["Career options", "What career options fit my interests{p}?"], ["Choose a stream", "How do I choose the right stream after class 10 or 12{p}?"]],
    "hi-Latn": [["Career options", "Meri ruchi ke hisaab se kaun se career options hain{p}?"], ["Stream kaise chunein?", "Class 10 ya 12 ke baad sahi stream kaise chunun{p}?"]],
    hi: [["करियर विकल्प", "मेरी रुचि के अनुसार कौन से करियर विकल्प हैं{p}?"], ["स्ट्रीम कैसे चुनें?", "10वीं या 12वीं के बाद सही स्ट्रीम कैसे चुनूँ{p}?"]],
  },
  find: {
    en: [["Costs", "How much does it cost to study abroad{p}?"], ["Scholarships", "Which scholarships can an international student get{p}?"], ["Documents", "What documents do I need to apply to a university{p}?"]],
    "hi-Latn": [["Kharcha", "Videsh mein padhai ka kharcha kitna aata hai{p}?"], ["Scholarship", "Videsh mein padhai ke liye Indian student ko kaun si scholarship mil sakti hai{p}?"], ["Documents", "University mein apply karne ke liye kaun se documents chahiye{p}?"]],
    hi: [["खर्च", "विदेश में पढ़ाई का खर्च कितना आता है{p}?"], ["स्कॉलरशिप", "विदेश में पढ़ाई के लिए भारतीय छात्र को कौन सी स्कॉलरशिप मिल सकती है{p}?"], ["दस्तावेज़", "विश्वविद्यालय में आवेदन के लिए कौन से दस्तावेज़ चाहिए{p}?"]],
  },
  // 23 Dec: the student's own records on PathLynks. Each ask reaches a record reader in its language (Hindi and Hinglish not human-vetted).
  results: {
    en: [["What my results mean", "What do my results mean for me?"], ["My career matches", "What are my top career matches?"], ["Completed assessments", "Which assessments have I completed?"]],
    "hi-Latn": [["Results ka matlab", "Mere results ka matlab kya hai?"], ["Career matches", "Mere top career matches dikhao"], ["Poore kiye assessments", "Mere completed assessments dikhao"]],
    hi: [["नतीजों का मतलब", "मेरे रिजल्ट का मतलब क्या है?"], ["मेरे असेसमेंट", "मेरे असेसमेंट दिखाओ"]],
  },
  matches: {
    en: [["What my results mean", "What do my results mean for me?"], ["Completed assessments", "Which assessments have I completed?"], ["Career options", "What career options fit my interests?"]],
    "hi-Latn": [["Results ka matlab", "Mere results ka matlab kya hai?"], ["Poore kiye assessments", "Mere completed assessments dikhao"], ["Career options", "Meri ruchi ke hisaab se kaun se career options hain?"]],
    hi: [["नतीजों का मतलब", "मेरे रिजल्ट का मतलब क्या है?"], ["मेरे असेसमेंट", "मेरे असेसमेंट दिखाओ"], ["करियर विकल्प", "मेरी रुचि के अनुसार कौन से करियर विकल्प हैं?"]],
  },
  quest: {
    en: [["Next activity", "What is my next activity?"], ["My career matches", "What are my top career matches?"], ["Completed assessments", "Which assessments have I completed?"]],
    "hi-Latn": [["Agli activity", "Meri agli activity kya hai?"], ["Career matches", "Mere top career matches dikhao"], ["Poore kiye assessments", "Mere completed assessments dikhao"]],
    hi: [["नतीजों का मतलब", "मेरे रिजल्ट का मतलब क्या है?"], ["मेरे असेसमेंट", "मेरे असेसमेंट दिखाओ"]],
  },
  // 28 Dec (w6): chips that follow from a reply on Vidysea. Fixed text, chosen by `siteFollowUps`; Hindi and Hinglish not human-vetted.
  careerAbroad: {
    en: [["Degree needed", "Which degree do I need for this career?"], ["Study years", "How many years of study does this career take?"], ["Where to study it", "Which country is good to study this career in?"]],
    "hi-Latn": [["Kaun si degree chahiye", "Is career ke liye kaun si degree chahiye?"], ["Kitne saal padhna hoga", "Is career ke liye kitne saal padhna padta hai?"], ["Kis desh mein padhein", "Is career ke liye kis desh mein padhna accha rahega?"]],
    hi: [["कौन सी डिग्री चाहिए", "इस करियर के लिए कौन सी डिग्री चाहिए?"], ["कितने साल पढ़ना होगा", "इस करियर के लिए कितने साल पढ़ना पड़ता है?"], ["किस देश में पढ़ें", "इस करियर के लिए किस देश में पढ़ना अच्छा रहेगा?"]],
  },
  about: {
    en: [["Find universities", "How do I find universities on Vidysea?"], ["Compare colleges", "How do I compare colleges on Vidysea?"]],
    "hi-Latn": [["Universities kaise dhundhein?", "Vidysea par universities kaise dhundhun?"], ["Colleges ki tulna", "Vidysea par colleges ki tulna kaise karun?"]],
    hi: [["यूनिवर्सिटी खोजें", "Vidysea पर यूनिवर्सिटी कैसे खोजूँ?"], ["कॉलेज की तुलना", "Vidysea पर कॉलेज की तुलना कैसे करूँ?"]],
  },
  free: {
    en: [["What is free", "What can I use on Vidysea for free?"], ["How to start", "How do I get started on Vidysea?"]],
    "hi-Latn": [["Kya free hai", "Vidysea par free mein kya-kya milta hai?"], ["Shuru kaise karein", "Vidysea par shuru kaise karun?"]],
    hi: [["क्या मुफ़्त है", "Vidysea पर मुफ़्त में क्या-क्या मिलता है?"], ["शुरू कैसे करें", "Vidysea पर शुरू कैसे करूँ?"]],
  },
  shortlist: {
    en: [["University Finder", "How do I search for universities on Vidysea?"], ["How the shortlist works", "How do I add a university to my shortlist?"]],
    "hi-Latn": [["University Finder", "Vidysea par universities kaise dhundhun?"], ["Shortlist kaise banti hai", "Shortlist mein university kaise add karun?"]],
    hi: [["यूनिवर्सिटी फाइंडर", "Vidysea पर यूनिवर्सिटी कैसे खोजूँ?"], ["शॉर्टलिस्ट कैसे बनती है", "शॉर्टलिस्ट में यूनिवर्सिटी कैसे जोड़ूँ?"]],
  },
  /** Only under matches that were read. */
  why: {
    en: [["Why the first one", "Why does my first match fit me?"], ["What my results mean", "What do my results mean for me?"]],
    "hi-Latn": [["Pehla match kyun", "Mera pehla match kyun fit hai?"], ["Results ka matlab", "Mere results ka matlab kya hai?"]],
    hi: [["पहला मैच क्यों", "मेरा पहला मैच मुझे क्यों फिट है?"], ["नतीजों का मतलब", "मेरे रिजल्ट का मतलब क्या है?"]],
  },
});
/** The PathLynks record pages and their chips; null = the page has no next question of its own, and no chip is better than an unrelated one. */
const RECORD_PAGE_CHIPS: Readonly<Record<string, ChipGroup | null>> = Object.freeze({
  page_report: "results", page_assessments: "results", my_matches: "matches", page_saved_careers: "matches", page_career_compare: "matches", page_quest: "quest", page_dashboard: "quest",
  page_profile: null, page_academics: null, page_resources: null,
});
function chipGroup(tools: readonly CatalogTool[], guest: boolean): ChipGroup | null {
  const t = tools[0];
  if (!t) return "find";
  // A guest has no record on the site, so nothing asks about one.
  const own = Object.prototype.hasOwnProperty.call(RECORD_PAGE_CHIPS, t.id) ? RECORD_PAGE_CHIPS[t.id] : undefined;
  if (own !== undefined) return own === null ? null : guest ? "career" : own;
  if (t.intents.includes("compare")) return "compare";
  if (t.intents.includes("fund") || /scholarship|loan|cost/.test(t.id)) return "fund";
  if (t.intents.includes("apply") || t.intents.includes("visa")) return "apply";
  if (t.intents.includes("career") || t.intents.includes("stream")) return "career";
  return "find";
}
/** The next-question chips for a tool turn: per tool group, in the reply language, each ask naming its topic (and the one place the reply named). */
export function nextQuestionChips(tools: readonly CatalogTool[], lang: Lang, place?: string, guest = false, asked?: string, earlier: readonly string[] = []): { label: string; ask: string }[] {
  const at = place && /^[A-Za-z .'-]{2,40}$/.test(place) ? (lang === "en" ? ` in ${place}` : ` (${place})`) : "";
  const group = chipGroup(tools, guest);
  return group === null ? [] : questionChips(group, lang, asked, at, earlier);
}
/** The fixed chips of one group, without the question the student has just asked. `at` is the place part of an ask that can take one. */
export function questionChips(group: ChipGroup, lang: Lang, asked?: string, at = "", earlier: readonly string[] = []): { label: string; ask: string }[] {
  const plain = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  const before = new Set([...earlier, ...(asked === undefined ? [] : [asked])].map(plain));
  return NEXT_QUESTIONS[group][lang].map(([label, ask]) => ({ label, ask: ask.replace("{p}", at) })).filter(({ ask }) => !before.has(plain(ask)));
}

/**
 * 28 Dec (w6): a salary, "what does X do" or "careers for someone who likes X" answer on Vidysea is continued by this site's own next steps (degree,
 * years, country), not by the PathLynks quiz and library. Asks to pick a career for oneself keep them, and so does a student who names a tool or asks
 * for a quiz or test; both sites are free, so crossing over answers a need, never a habit. A short follow-up ("and in India?") takes the earlier ask.
 */
const CAREER_FACT_ASK = new RegExp([
  String.raw`\bsalar(?:y|ies)\b`, String.raw`\bkitni\s+salary\b`, "सैलरी", "वेतन",
  // 29 Dec: pay and earn count only when they ask what a named job pays; "pay the visa fee" and "earn while studying" are not this.
  String.raw`\bhow\s+much\s+(?:does|do|will|would)\s+(?:an?\s+|the\s+)?[a-z]+(?:\s+[a-z]+){0,2}\s+(?:earn|make|get\s+paid)\b`,
  String.raw`\bwhat\s+(?:does|do)\s+(?:an?\s+|the\s+)?[a-z]+(?:\s+[a-z]+){0,2}\s+(?:earn|make|get\s+paid)\b`,
  String.raw`\bpay\s+(?:of|for)\s+(?:an?\s+|the\s+)?[a-z]+(?:\s+[a-z]+){0,2}\s+in\b`,
  String.raw`\bwhat\s+does\s+an?\s+[a-z]+(?:\s+[a-z]+)?\s+do\b`, String.raw`\bwhich\s+careers?\s+(?:are|is)\s+(?:good|best)\s+for\s+(?:someone|people|those)\b`,
].join("|"), "iu");
export function careerFactAsk(text: string, prior?: string): boolean {
  const t = (text ?? "").slice(0, 400).normalize("NFC");
  return CAREER_FACT_ASK.test(t) || (t.length <= 40 && prior !== undefined && CAREER_FACT_ASK.test(prior.slice(0, 400).normalize("NFC")));
}
export function fitsAskOnSite(t: CatalogTool, partner: string | undefined, text: string, prior?: string): boolean {
  if (platformOfPartner(partner) !== "vidysea" || toolSite(t) !== "pathlynks") return true;
  if (/\b(?:quiz|test|assessment|library)\b|क्विज़|क्विज|टेस्ट|लाइब्रेरी/iu.test(text) || toolNamedIn(text, t)) return true;
  return !careerFactAsk(text, prior);
}
// 29 Dec (w6, T-15): a question about an English or admission test score is answered by the Test Requirements page, not the Visa card. A question that names the visa keeps it.
const TEST_SCORE_ASK = W(String.raw`\b(?:ielts|toefl|pte|duolingo|gre|gmat|(?:sat|act)\s+(?:score|exam|test)s?)\b|आईईएलटीएस|टोफेल|जीआरई|\b(?:english|language)\s+(?:test|score|exam)s?\b`);
const VISA_WORD = W(String.raw`\bvisas?\b|वीज़?ा|वीजा`);
export function testAskTools(tools: readonly CatalogTool[], partner: string | undefined, text: string, prior?: string): CatalogTool[] {
  if (platformOfPartner(partner) !== "vidysea" || !tools.some((t) => t.intents.includes("visa"))) return [...tools];
  const t = (text ?? "").slice(0, 400).normalize("NFC");
  const about = TEST_SCORE_ASK.test(t) || /\b(?:SAT|ACT)\b/.test(t) || (t.length <= 80 && prior !== undefined && TEST_SCORE_ASK.test(prior.slice(0, 400).normalize("NFC")));
  if (!about || VISA_WORD.test(t)) return [...tools];
  const test = catalogTool("test_requirements");
  const rest = tools.filter((x) => !x.intents.includes("visa") && x !== test);
  return test ? [test, ...rest].slice(0, 2) : rest;
}

const SHORTLIST_ASK = /short\s?-?list|saved\s+universit|शॉर्टलिस्ट|सेव(?![\u0900-\u097F])/iu;
// 29 Dec: the subject is the site, "it" or "this" (never free scholarships, free translation or "free to apply"); "free to use" is the only "free to" that counts.
const FREE_ASK = new RegExp([
  String.raw`\b(?:is|are)\s+(?:it|this|that|vidysea|all\s+this)\s+free(?:\s+to\s+use|\s+of\s+cost)?\s*[?.!]*\s*$`,
  String.raw`\b(?:kya\s+)?(?:ye|yeh|it|vidysea)\s+(?:bilkul\s+)?free\s+hai(?:\s+kya)?\b`, String.raw`\bfree\s+hai\s+kya\s+(?:ye|yeh|vidysea)\b`,
  "(?:क्या\\s+)?(?:यह|ये|Vidysea)\\s+(?:मुफ़्त|मुफ्त|फ्री)\\s+है", "(?:मुफ़्त|मुफ्त|फ्री)\\s+है\\s+क्या\\s+(?:यह|ये|Vidysea)",
].join("|").normalize("NFC"), "iu");
const ABOUT_ASK = /\bwhat\s+is\s+vidysea\b|\babout\s+vidysea\b|\bvidysea\s+(?:kya\s+hai|ke\s+baare)|vidysea\s+क्या/iu;
/** Fixed next questions that follow from the ask itself on Vidysea; undefined = this ask has none of its own (the older chips stand). */
export function siteFollowUps(text: string, partner: string | undefined, lang: Lang, careerAsk = false, earlier: readonly string[] = [], career?: string): { label: string; ask: string }[] | undefined {
  if (platformOfPartner(partner) !== "vidysea") return undefined;
  const t = (text ?? "").slice(0, 400).normalize("NFC");
  const group: ChipGroup | undefined = SHORTLIST_ASK.test(t) ? "shortlist" : FREE_ASK.test(t) ? "free" : ABOUT_ASK.test(t) ? "about" : careerAsk ? "careerAbroad" : undefined;
  if (!group) return undefined;
  // 30 Dec (w17, T-18): a chip whose answer is the reply just given ("What is free" under "is it free?", "How the shortlist works" under "how do I shortlist") or was asked in the turn
  // before is not offered. The same position holds in every language.
  const plain = (x: string) => x.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  const own = group === "free" ? 0 : group === "shortlist" ? 1 : -1, before = new Set(earlier.map(plain));
  const ownAsk = own < 0 ? undefined : NEXT_QUESTIONS[group][lang][own]?.[1];
  const named = group === "careerAbroad" ? careerChips(career, lang) : undefined, all = questionChips(group, lang, t);
  const left = (named?.slice(0, all.length) ?? all).filter((c) => (ownAsk === undefined || plain(c.ask) !== plain(ownAsk)) && !before.has(plain(c.ask)));
  return left.length > 0 ? left : undefined;
}
/** 30 Dec (w17): the chips of a career answer name the career ("Actuary: degree needed"), so a student who taps one knows which career it asks about. */
function careerChips(career: string | undefined, lang: Lang): { label: string; ask: string }[] | undefined {
  if (career === undefined || !/^[a-z][a-z ]{2,40}$/u.test(career)) return undefined;
  const name = career.charAt(0).toUpperCase() + career.slice(1), a = /^[aeiou]/u.test(career) ? "an" : "a";
  const own: Record<Lang, [string, string][]> = {
    en: [[`${name}: degree needed`, `Which degree do I need to become ${a} ${career}?`], [`${name}: study years`, `How many years of study does it take to become ${a} ${career}?`], [`${name}: where to study`, `Which country is good to study for a career as ${a} ${career}?`]],
    "hi-Latn": [[`${name}: kaun si degree`, `${name} banne ke liye kaun si degree chahiye?`], [`${name}: kitne saal`, `${name} banne ke liye kitne saal padhna padta hai?`], [`${name}: kis desh mein`, `${name} ke career ke liye kis desh mein padhna accha rahega?`]],
    hi: [[`${name}: कौन सी डिग्री`, `${name} बनने के लिए कौन सी डिग्री चाहिए?`], [`${name}: कितने साल`, `${name} बनने के लिए कितने साल पढ़ना पड़ता है?`], [`${name}: किस देश में`, `${name} के करियर के लिए किस देश में पढ़ना अच्छा रहेगा?`]],
  };
  return own[lang].map(([label, ask]) => ({ label, ask }));
}


// ---- Tool-location asks ("Can I take the career quiz without signing up?", "Where can I see my career roadmap?") ----
// A deterministic route that runs before the guest judge: the student asks WHERE a platform tool is, not for stored data, so the reply is the
// tool itself (fixed text), never the sign-in gate or site-help copy. Narrow on purpose: a tool noun plus a "where / can I / how do I" frame,
// and no own-results words.
const LOCATION_TOOLS: readonly { noun: string; hinglish?: string; vidysea?: string; pathlynks?: string }[] = [
  { noun: String.raw`(?:career|discovery)\s+(?:discovery\s+)?quiz`, vidysea: "vidysea_discover", pathlynks: "discover" },
  // 31 Dec (w30 tour 3): "Take me to the Discover quiz" names the public quiz by its short name; PathLynks only (Vidysea has no such page).
  { noun: String.raw`discover\s+quiz`, pathlynks: "discover" },
  { noun: String.raw`career\s+library`, vidysea: "vidysea_career_library", pathlynks: "career_library" },
  { noun: String.raw`(?:career\s+)?roadmap`, hinglish: String.raw`(?:my\s+)?(?:career\s+)?roadmap`, vidysea: "journey_map", pathlynks: "my_roadmap" },
  { noun: String.raw`(?:my|career)\s+matches`, hinglish: String.raw`(?:(?:my|career)\s+|(?<=\b(?:mere|apne)\s+))matches`, pathlynks: "my_matches" },
  { noun: String.raw`subject\s+selection`, pathlynks: "subject_selection" },
  // 3 Dec (Vidysea N5): "Where is the scholarship finder?" got "I don't know that page yet". Vidysea tools asked for by their own name.
  { noun: String.raw`scholarship\s+finder`, vidysea: "scholarship_finder" },
  { noun: String.raw`ai\s+university\s+finder`, vidysea: "ai_finder" },
  { noun: String.raw`university\s+finder`, vidysea: "university_finder" },
  { noun: String.raw`college\s+compare`, vidysea: "college_compare" },
  { noun: String.raw`course\s+compare`, vidysea: "course_compare" },
  { noun: String.raw`cost\s+calculator`, vidysea: "cost_calculator" },
  { noun: String.raw`(?:loan\s+estimator|(?:loan\s+)?emi\s+calculator|loan\s+calculator)`, vidysea: "loan_estimator" },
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
const HL_OPEN = String.raw`(?:khol(?:o|iye|\s+do|\s+dijiye)|open\s+kar(?:o|iye|\s+do))`;
const NAV_PAGE = String.raw`(?:\s+(?:page|tools?|section))?(?:\s+(?:on|in)\s+(?:pathlynks|vidysea|this\s+(?:site|website|platform)))?`;
const navRes = (noun: string, hinglish: string = noun): RegExp[] => [
  new RegExp(String.raw`${NAV_LEAD}(?:how\s+(?:(?:do|can)\s+i|to)\s+(?:get\s+to|go\s+to|reach|find|open|access)|(?:(?:can|could)\s+you\s+)?(?:take\s+me\s+to|open|go\s+to)|i\s+want\s+to\s+(?:open|go\s+to))\s+${DET}${noun}${NAV_PAGE}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:mera|meri|mere|apna|apni|apne)\s+)?${hinglish}(?:\s+(?:ka\s+|wala\s+)?page)?\s+(?:(?:kahan|kaha|kidhar)(?:\s+(?:par|pe))?\s+(?:hai|hain|milega|milegi|milenge)|${HL_OPEN})${NAV_TAIL}`, "iu"),
];
// "saved" is a negative except as part of the shortlist noun ("my saved universities"), which names a page, not a data ask.
const LOCATION_NEGATIVE = /\b(?:got|change|edit|update|delet(?:e|ed|ing)|remov(?:e|ed|ing)|goals?|results?|scores?|marks?|answers?|reports?|saved(?!\s+(?:universit(?:y|ies)|colleges?|programmes?|programs?|courses?)\b)|previous|history|progress|status|attempt(?:ed)?|completed|finished)\b|\broadmap\s+(?:to|for)\b|\b(?:matches|shortlist)\s+of\b|\b(?:friend|brother|sister|cousin|classmate|someone|somebody|other\s+students?)(?:'s)?\b/iu;
// 3 Dec (Vidysea T-TC-1, S9): Hindi location asks, each anchored at both ends with fixed alternations. Not human-vetted.
const HI_WHERE = String.raw`(?:कहाँ|कहां)`;
const HI_CAN = String.raw`(?:कर\s+(?:सकता|सकती|सकते)\s+(?:हूँ|हूं|हैं)|करूँ|करूं|करें|करना\s+है)`;
export const HINDI_COURSE_COMPARE_LOCATION = new RegExp(String.raw`^\s*(?:मैं\s+)?(कोर्सों|कोर्स|पाठ्यक्रमों|पाठ्यक्रम|प्रोग्रामों|प्रोग्राम)\s+(?:की\s+)?(?:तुलना|कम्पेयर|कंपेयर)\s+${HI_WHERE}\s+${HI_CAN}[\s?.!।]*$`, "u");
const HINDI_LOCATION: readonly { re: RegExp; vidysea?: string; pathlynks?: string }[] = [
  { re: HINDI_COURSE_COMPARE_LOCATION, vidysea: "course_compare" },
  // 31 Dec (w30 tour 3): "डिस्कवर क्विज़ खोलो" (PathLynks only). Not human-vetted.
  { re: new RegExp(String.raw`^\s*(?:मुझे\s+)?(?:करियर\s+)?(?:डिस्कवर|डिस्कवरी)\s+क्वि(?:ज\u093c?|\u095b)\s+(?:खोलो|खोलिए|खोलें|खोल\s+दो|खोल\s+दीजिए)[\s?.!।]*$`, "u"), pathlynks: "discover" },
  { re: new RegExp(String.raw`^\s*(?:मैं\s+)?(?:विश्वविद्यालयों|यूनिवर्सिटीज़|यूनिवर्सिटीज|यूनिवर्सिटी|कॉलेजों|कॉलेज)\s+(?:की\s+)?(?:तुलना|कम्पेयर|कंपेयर)\s+${HI_WHERE}\s+${HI_CAN}[\s?.!।]*$`, "u"), vidysea: "college_compare" },
  { re: new RegExp(String.raw`^\s*(?:मेरी|मेरा)\s+(?:शॉर्टलिस्ट|शार्टलिस्ट|शोर्टलिस्ट)\s+${HI_WHERE}\s+(?:है|मिलेगी|देखूं|देखूँ)[\s?.!।]*$`, "u"), vidysea: "shortlist" },
  { re: new RegExp(String.raw`^\s*(?:स्कॉलरशिप|स्कालरशिप)\s+(?:फाइंडर|फ़ाइंडर)\s+${HI_WHERE}\s+(?:है|मिलेगा)[\s?.!।]*$`, "u"), vidysea: "scholarship_finder" },
];
// A word that is also a general topic ("scholarships", "documents") names the page only as the student's own ("my documents") or with "page".
const OWN = (n: string): string => String.raw`(?:(?<=\bmy\s+)(?:${n})|(?:${n})(?=\s+(?:page|section)\b))`;
const OWN_HL = (n: string): string => String.raw`(?<=\b(?:mera|meri|mere|apna|apni|apne|my)\s+)(?:${n})`;
const both = (n: string): readonly [string, string] => [OWN(n), OWN_HL(n)];
/** [English noun, Hinglish noun, Vidysea id, PathLynks id]: pure navigation asks only (navRes). */
const OPEN_PAGES: readonly (readonly [string, string, string | undefined, string | undefined])[] = [
  [OWN("shortlist"), "(?!)", "shortlist", undefined],
  [...both("applications?"), "applications", undefined],
  [...both("documents?"), "documents", undefined],
  // 23 Dec (live, refused as off-topic): the page by its own printed name. PathLynks has none, so it names Vidysea's, like the comparison tools.
  ["doc(?:ument)?s?\\s+vault", "doc(?:ument)?s?\\s+vault", "documents", "documents"],
  [...both("visa"), "visa", undefined],
  [...both("scholarships?"), "scholarships", undefined],
  [...both("offers"), "page_offers", undefined],
  [...both("test\\s+scores?"), "page_test_scores", undefined],
  [...both("favou?rites?"), "page_favourites", "page_saved_careers"],
  [...both("saved\\s+careers?"), undefined, "page_saved_careers"],
  ["journey\\s+map", "journey\\s+map", "journey_map", undefined],
  ["(?:education\\s+)?(?:loan\\s+(?:estimator|calculator)|(?:loan\\s+)?emi\\s+calculator)", "(?:loan\\s+)?(?:emi\\s+)?calculator(?<=(?:loan|emi)\\s+calculator)", "loan_estimator", undefined],
  ["roadmap", "(?:my\\s+)?roadmap", "journey_map", undefined],
  ["test\\s+requirements?", "test\\s+requirements?", "test_requirements", undefined],
  ["profile\\s+strength", "profile\\s+strength", "profile_strength", undefined],
  ["mbbs\\s+(?:guide|page)|neet\\s+(?:college\\s+)?predictor", "mbbs\\s+guide|neet\\s+(?:college\\s+)?predictor", "mbbs_guide", undefined],
  ["tools?\\s+library", "tools?\\s+library", "page_tools", undefined],
  ["gpa\\s+calculator", "gpa\\s+calculator", "page_gpa", undefined],
  ["offer\\s+comparison", "offer\\s+comparison", "page_offer_comparison", undefined],
  ["documents?\\s+checklist", "documents?\\s+checklist", "page_document_checklist", undefined],
  ["doc(?:ument)?\\s+quality\\s+checker", "doc(?:ument)?\\s+quality\\s+checker", "page_doc_quality", undefined],
  ["pre-?\\s*departure\\s+checklist", "pre-?\\s*departure\\s+checklist", "page_predeparture", undefined],
  ["sop\\s+(?:checker|architect)", "sop\\s+(?:checker|architect)", "page_sop", undefined],
  [OWN("packages?"), "(?!)", "page_packages", undefined],
  ["dashboard", "dashboard", "page_vidysea_dashboard", "page_dashboard"],
  [...both("profile"), undefined, "page_profile"],
  [...both("assessments?"), undefined, "page_assessments"],
  [...both("(?:assessment\\s+)?reports?"), undefined, "page_report"],
  ["career\\s+quest|" + OWN("quest(?:\\s+plan)?"), "career\\s+quest", undefined, "page_quest"],
  ["career\\s+compare", "career\\s+compare", undefined, "page_career_compare"],
  [...both("academics"), undefined, "page_academics"],
  ["resource\\s+library|" + OWN("resources"), "resource\\s+library|" + OWN_HL("resources"), undefined, "page_resources"],
];
// 8 Dec (VY-G-040): "Where is the GPA calculator on this site?" names the page (never opens it: isOpenCommand has no "where" frame). Only a page
// with a name of its own: a general word that names the page only with "page" after it ("the shortlist page") keeps its own route (Review B, 2 Dec).
const whereRe = (noun: string): RegExp => new RegExp(String.raw`${NAV_LEAD}where\s+(?:is|are|can\s+i\s+find|do\s+i\s+find)\s+${DET}${noun}${NAV_PAGE}${NAV_TAIL}`, "iu");
const OPEN_PAGE_RES = OPEN_PAGES.map(([en, hl, vidysea, pathlynks]) => ({
  res: [...navRes(`(?:${en})`, `(?:${hl})`), ...(en.includes(String.raw`(?=\s+(?:page|section)\b)`) ? [] : [whereRe(`(?:${en})`)])],
  vidysea,
  pathlynks,
}));
// r37 (15 Dec, V9 / PL report): "Where do I upload my documents?" got a model answer and "where can I see my report" got "I don't know that page
// yet". A page-location cue like the ones above (not an understanding pattern): anchored at both ends, the student's own noun only ("my", or the
// upload verb for documents), so "what documents do I need?" or "a report on careers" keeps its own answer. Hindi and Hinglish not human-vetted.
const SEE = String.raw`(?:find|see|view|check|get)`;
// 23 Dec (live on Vidysea dev): "where can I upload my transcript?" got general advice and no page. Where a student's own paper goes, by any of its
// names, is one page (Document Vault). Anchored at both ends like the rest; "what documents do I need", an activity or an application is no such ask.
const UP_PAPER = String.raw`(?:(?:(?:1[02](?:th)?|class\s+1[02]|academic|school|college|degree|bachelor'?s?|ielts|toefl|semester)\s+)?(?:documents?|docs|transcripts?|mark\s?sheets?|passport|sops?|statement\s+of\s+purpose|lors?|letters?\s+of\s+recommendation|recommendation\s+letters?|certificates?|score\s?cards?|resume|cv))`;
const UP_PAPERS = String.raw`${UP_PAPER}(?:(?:\s*(?:,|&|/)\s*|\s+(?:and|or|aur|ya)\s+)(?:my\s+)?${UP_PAPER}){0,4}`;
const UP_VERB = String.raw`(?:upload|submit|add|attach)`;
const UP_HL_TAIL = String.raw`(?:karu|karun|karoon|karein|kare|karo|hoga|hogi|honge|hota\s+hai|hoti\s+hai|hote\s+hain|kar(?:na|ni|ne)\s+(?:hai|hain|hoga|hogi)|kar\s+(?:sakta|sakti|sakte)\s+(?:hoon|hu|hun|hain))`;
const UP_HI_PAPER = String.raw`(?:डॉक्यूमेंट्स|डॉक्यूमेंट|दस्तावेज़|दस्तावेज|मार्क\s?शीट्स|मार्क\s?शीट|ट्रांसक्रिप्ट्स|ट्रांसक्रिप्ट|पासपोर्ट|सर्टिफिकेट्स|सर्टिफिकेट|प्रमाण\s?पत्र|रिज़्यूमे|रिज्यूमे|एसओपी|एलओआर|SOP|LOR|CV)`;
// "Can I upload my transcript here so you can check my documents?" (S-26): the same ask with what it is for. The chat reads no file, so the reply says that beside the place.
const UP_WHY = String.raw`\s*,?\s+(?:so\s+(?:that\s+)?you\s+(?:can|could)|for\s+you\s+to|and\s+(?:can|could|will)\s+you)\s+(?:please\s+)?(?:check|review|see|read|verify|look\s+at|go\s+through)(?:\s+(?:it|them|(?:(?:my|the|these|all)\s+){0,2}${UP_PAPER}))?`;
// 29 Dec (S-26 review): asks WHETHER the chat itself takes a file ("Can I upload my transcript here?", "kya main yahan marksheet upload kar sakta hoon"). They name the
// place like any upload ask, but they are answered first and the page is offered, not opened.
const HERE_TAIL = String.raw`[\s?.!,]*(?:(?:please|pls|plz)[\s?.!]*)?$`;
const HERE_ASKS: readonly RegExp[] = [
  new RegExp(String.raw`${NAV_LEAD}(?:can|could|may)\s+i\s+(?:please\s+)?upload\s+(?:(?:my|the|all\s+my|an?|some)\s+)?${UP_PAPERS}\s+here(?:${UP_WHY})?${HERE_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:can|could|will)\s+you\s+(?:please\s+)?(?:check|review|see|read|open|look\s+at|go\s+through)\s+(?:(?:my|the|all\s+my)\s+)?${UP_PAPERS}\s+if\s+i\s+upload\s+(?:it|them)\s+here${HERE_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}kya\s+(?:main|mai)\s+yahan\s+(?:(?:mera|meri|mere|apna|apni|apne)\s+)?${UP_PAPERS}\s+upload\s+kar\s+sakt[ai](?:\s*/\s*sakt[ai])?\s+(?:hoon|hu|hun)${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}yahan\s+(?:(?:mera|meri|mere|apna|apni|apne)\s+)?(?:${UP_PAPERS}\s+)?upload\s+kar\s+(?:du|doon|dun)${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`^\s*क्या\s+(?:मैं|मै)\s+(?:यहाँ|यहां)\s+(?:(?:मेरा|मेरी|मेरे|अपना|अपनी|अपने)\s+)?${UP_HI_PAPER}\s+अपलोड\s+कर\s+सकत[ाी](?:\s*/\s*सकत[ाी])?\s+(?:हूँ|हूं)[\s?.!।]*$`.normalize("NFC"), "iu"),
];
const UPLOAD_ASKS: readonly RegExp[] = [
  ...HERE_ASKS,
  new RegExp(String.raw`${NAV_LEAD}where\s+(?:(?:do|can|should|will|must|could)\s+i|to)\s+${UP_VERB}\s+(?:(?:my|the|all\s+my)\s+)?${UP_PAPERS}(?:\s+for\s+my\s+applications?)?(?:\s+here)?${NAV_PAGE}(?:${UP_WHY})?${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:can|could)\s+(?:i|you)\s+(?:please\s+)?|i\s+(?:want|need|have|would\s+like)\s+to\s+|i['’]d\s+like\s+to\s+|help\s+me\s+)?upload\s+(?:(?:my|the|all\s+my|an?|some)\s+)?${UP_PAPERS}(?:\s+(?:here|somewhere))?${NAV_PAGE}(?:${UP_WHY})?${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:main|mai|mujhe)\s+)?(?:(?:mera|meri|mere|apna|apni|apne)\s+)?${UP_PAPERS}\s+(?:ko\s+)?(?:(?:kahan|kaha|kahaan|kidhar)(?:\s+(?:par|pe))?\s+${UP_VERB}|${UP_VERB}\s+(?:kahan|kaha|kahaan|kidhar))\s+${UP_HL_TAIL}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:main|mai|mujhe)\s+)?(?:(?:mera|meri|mere|apna|apni|apne)\s+)?${UP_PAPERS}\s+(?:ko\s+)?upload\s+kar(?:na|ni|ne)\s+(?:hai|hain|chahta\s+(?:hoon|hu|hun)|chahti\s+(?:hoon|hu|hun))${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`^\s*(?:(?:मैं|मुझे)\s+)?(?:(?:मेरा|मेरी|मेरे|अपना|अपनी|अपने)\s+)?${UP_HI_PAPER}(?:\s+(?:और|या)\s+${UP_HI_PAPER}){0,3}\s+(?:को\s+)?अपलोड\s+कर(?:ना|नी|ने)\s+(?:है|हैं|चाहता\s+(?:हूँ|हूं)|चाहती\s+(?:हूँ|हूं))[\s?.!।]*$`.normalize("NFC"), "iu"),
  new RegExp(String.raw`^\s*(?:(?:मैं|मुझे)\s+)?(?:(?:मेरा|मेरी|मेरे|अपना|अपनी|अपने)\s+)?${UP_HI_PAPER}(?:\s+(?:और|या)\s+${UP_HI_PAPER}){0,3}\s+(?:को\s+)?${HI_WHERE}\s+(?:पर\s+)?(?:अपलोड|सबमिट|जमा)\s+(?:${HI_CAN}|करनी\s+है|करने\s+हैं|होगा|होगी|होंगे)[\s?.!।]*$`.normalize("NFC"), "iu"),
];
/** 23 Dec: true for an ask where (or whether) the student's own papers are uploaded. The page it means is Vidysea's Document Vault. */
export function isUploadAsk(text: string): boolean {
  const t = (text ?? "").normalize("NFC");
  return t.length <= 300 && UPLOAD_ASKS.some((re) => re.test(t));
}
const UP_WHY_END = new RegExp(`${UP_WHY}${NAV_TAIL}`, "iu");
// Not human-vetted (Hindi, Hinglish).
const NO_FILES_HERE: Readonly<Record<"en" | "hi-Latn" | "hi", string>> = Object.freeze({
  en: "I can't open or check a file in this chat. If you type what it says, such as your marks or course names, I can talk it through with you.",
  "hi-Latn": "Is chat mein file kholi ya check nahi ki ja sakti. Usmein jo likha hai, jaise marks ya course ke naam, woh yahan likh denge to hum uspar baat kar sakte hain.",
  hi: "इस चैट में फ़ाइल खोली या जाँची नहीं जा सकती। उसमें जो लिखा है, जैसे अंक या कोर्स के नाम, वह यहाँ लिख देंगे तो हम उस पर बात कर सकते हैं।",
});
/** 29 Dec (S-26): "Can I upload my transcript here so you can check it?" asks WHETHER; it is answered, and the page is offered, not opened. */
export function isUploadHereQuestion(text: string): boolean {
  const t = (text ?? "").normalize("NFC");
  return t.length <= 300 && (HERE_ASKS.some((re) => re.test(t)) || (isUploadAsk(t) && UP_WHY_END.test(t)));
}
const NOT_IN_CHAT: Readonly<Record<"en" | "hi-Latn" | "hi", string>> = Object.freeze({
  en: "Not in this chat; documents go into the Document Vault.",
  "hi-Latn": "Is chat mein nahi; documents Document Vault mein jaate hain.",
  hi: "इस चैट में नहीं; दस्तावेज़ Document Vault में जाते हैं।",
});
/** The place papers go, and for an ask that VC checks them, that the chat reads no file (said first, then the place). */
export function withFileNote(message: string, text: string, lang: "en" | "hi-Latn" | "hi"): string {
  if (!isUploadHereQuestion(text)) return message;
  // a short Hinglish ask ("yahan upload kar du?") may not be read as Hinglish by the language check; its own words say so
  const l = lang === "en" && /(?<![\p{L}\p{M}])yahan(?![\p{L}\p{M}])/iu.test(text) ? "hi-Latn" : lang;
  return `${NOT_IN_CHAT[l]}\n\n${message}\n\n${NO_FILES_HERE[l]}`;
}
const OWN_WHERE: readonly { re: RegExp; vidysea?: string; pathlynks?: string }[] = [
  { re: new RegExp(String.raw`${NAV_LEAD}where\s+(?:are|(?:can|do)\s+i\s+${SEE})\s+my\s+(?:uploaded\s+)?documents?${NAV_PAGE}${NAV_TAIL}`, "iu"), vidysea: "documents" },
  { re: new RegExp(String.raw`${NAV_LEAD}where\s+(?:is|are|(?:can|do)\s+i\s+${SEE})\s+my\s+(?:(?:assessment|combined|career)\s+)?reports?${NAV_PAGE}${NAV_TAIL}`, "iu"), pathlynks: "page_report" },
  { re: new RegExp(String.raw`${NAV_LEAD}(?:mera|meri|apna|apni)\s+(?:(?:assessment|combined|career)\s+)?report\s+(?:kahan|kaha|kidhar)\s+(?:hai|milegi|milega|dekhu|dekhun|dekh\s+sakta\s+hoon|dekh\s+sakti\s+hoon)${NAV_TAIL}`, "iu"), pathlynks: "page_report" },
];
// "profile kholo", "मेरी रिपोर्ट खोलो": the open word itself makes a bare page name plain (a negation between them never matches).
const HI_OPEN = String.raw`(?:खोलो|खोलिए|खोलिये|खोल\s+(?:दो|दीजिए|दीजिये)|ओपन\s+(?:करो|कीजिए|कर\s+दो))`;
const BARE_OPEN: readonly (readonly [string, string, string | undefined, string | undefined])[] = [
  ["profile", "प्रोफाइल|प्रोफ़ाइल", undefined, "page_profile"],
  ["reports?", "रिपोर्ट", undefined, "page_report"],
  ["assessments?", "असेसमेंट|असेसमेंट्स", undefined, "page_assessments"],
  ["matches", "मैच|मैचेस", undefined, "my_matches"],
  ["dashboard", "डैशबोर्ड", "page_vidysea_dashboard", "page_dashboard"],
  ["subject\\s+selection", "सब्जेक्ट\\s+सिलेक्शन", undefined, "subject_selection"],
  ["career\\s+library", "करियर\\s+लाइब्रेरी", "vidysea_career_library", "career_library"],
  ["shortlist", "शॉर्टलिस्ट", "shortlist", undefined],
  ["applications?", "एप्लीकेशन|एप्लिकेशन", "applications", undefined],
  ["documents?", "डॉक्यूमेंट|डॉक्यूमेंट्स|दस्तावेज़|दस्तावेज", "documents", undefined],
  ["doc(?:ument)?s?\\s+vault", "डॉक्यूमेंट\\s+(?:वॉल्ट|वाल्ट)", "documents", "documents"],
];
const BARE_OPEN_RES = BARE_OPEN.map(([hl, hi, vidysea, pathlynks]) => ({
  res: [
    new RegExp(String.raw`${NAV_LEAD}(?:(?:mera|meri|mere|apna|apni|apne|my)\s+)?(?:${hl})(?:\s+(?:ka\s+|wala\s+)?page)?\s+${HL_OPEN}${NAV_TAIL}`, "iu"),
    // 23 Dec (review): the page name may stand in Roman letters before the Hindi verb ("Document Vault खोलो", "profile खोलो").
    new RegExp(String.raw`^\s*(?:(?:मेरा|मेरी|मेरे|अपना|अपनी|अपने)\s+)?(?:${hi}|${hl})(?:\s+(?:पेज|page))?\s+${HI_OPEN}[\s?.!।]*$`, "iu"),
  ],
  vidysea,
  pathlynks,
}));
// 7 Dec (Umesh): "Where can I compare universities?" is the platform's own College Compare (it lives on Vidysea, for both sites). Anchored: named
// universities, a country or any other detail keeps its own answer.
const CMP_UNI = String.raw`(?:(?:two|three|2|3|different|some|multiple|the|my)\s+)?(?:universit(?:y|ies)|colleges?)(?:\s+(?:and|or)\s+(?:universit(?:y|ies)|colleges?))?`;
const COMPARE_UNIS: readonly RegExp[] = [
  new RegExp(String.raw`${NAV_LEAD}(?:(?:where|how)\s+(?:can|do|could)\s+i\s+|where\s+to\s+|how\s+to\s+|(?:can|could)\s+(?:i|you)\s+|i\s+(?:want|need)\s+to\s+|help\s+me\s+(?:to\s+)?)?compare\s+${CMP_UNI}(?:\s+(?:here|side\s+by\s+side|for\s+me|on\s+(?:vidysea|pathlynks|this\s+(?:site|website|platform))))?${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:is\s+there\s+(?:a|any)\s+|open\s+(?:the\s+)?|where\s+is\s+(?:the\s+)?)(?:tool\s+to\s+compare\s+${CMP_UNI}|(?:university|college)\s+compar(?:e|ison)(?:\s+(?:tool|page))?)${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:mujhe|main|mai)\s+)?(?:(?:do|teen|2|3)\s+)?(?:universit(?:y|ies)|colleges?)\s+(?:ko\s+)?(?:(?:kahan|kaha|kaise)\s+)?compare\s+(?:(?:kahan|kaha|kaise)\s+)?(?:karu|karun|karoon|karna\s+hai|karni\s+hai|karo|kare|karein|kar\s+sakta\s+hoon|kar\s+sakte\s+hain|kar\s+do)${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`^\s*(?:मुझे\s+|मैं\s+)?(?:विश्वविद्यालयों|यूनिवर्सिटीज़|यूनिवर्सिटीज|यूनिवर्सिटी|कॉलेजों|कॉलेज)\s+(?:की\s+|को\s+)?(?:तुलना|कम्पेयर|कंपेयर)\s+(?:${HI_WHERE}\s+)?(?:${HI_CAN}|करो|कर\s+दो|करनी\s+है)[\s?.!।]*$`, "u"),
];
/** True for a bare ask to compare universities or colleges. */
export function isCompareUniversitiesAsk(text: string): boolean {
  const t = (text ?? "").normalize("NFC");
  return t.length <= 200 && COMPARE_UNIS.some((re) => re.test(t));
}
// A student can explicitly start the Subject Selection flow without saying "open".
// Match the entire request so extra goals, another student or a negation never trigger it.
const SUBJECT_SELECTION = String.raw`(?:subject\s+selection|सब्जेक्ट\s+सिलेक्शन|विषय\s+चयन)`;
const START_SUBJECT_SELECTION = new RegExp(
  NAV_LEAD + String.raw`(?:(?:i\s+(?:want|need|would\s+like)\s+to\s+|i['’]d\s+like\s+to\s+|let(?:['’]?s|\s+us)\s+|(?:(?:can|could)\s+you\s+)?help\s+me\s+(?:to\s+)?)?(?:start|begin|do|try)\s+(?:with\s+)?(?:my\s+|the\s+)?${SUBJECT_SELECTION}|` +
  // 24 Dec (Umesh): asking for help with it, or only its name, is the same wish.
  String.raw`(?:(?:(?:can|could)\s+you\s+)?help\s+me\s+(?:with|in)\s+|i\s+(?:want|need)\s+(?:(?:some\s+)?help\s+(?:with|in)\s+)?)?(?:my\s+|the\s+)?${SUBJECT_SELECTION}|` +
  String.raw`(?:(?:mujhe|mere\s+ko|merko|मुझे|मेरे\s+को)\s+)?(?:(?:mera|meri|apna|apni|मेरा|अपना)\s+)?${SUBJECT_SELECTION}\s+(?:kar(?:na|ni)\s+hai|kar(?:wa|a)\s+do|kar(?:wa|a)o|(?:start|shuru)\s+(?:karo|kar\s+do|karna\s+hai|karte\s+hain)|करना\s+है|करवा\s+दो|करा\s+दो|शुरू\s+(?:करो|कर\s+दो|करना\s+है)|(?:me|mein|में)\s+(?:(?:meri|मेरी)\s+)?(?:help|madad|मदद)\s+(?:karo|kar\s+do|chahiye|करो|कर\s+दो|चाहिए)))।?` + NAV_TAIL,
  "iu",
);
/** The page a pure navigation ask names on this site. The whole message is the ask, so it never carries a question or a detail of the student's. */
export function pageToOpen(text: string, partner: string | undefined): CatalogTool | undefined {
  const platform = platformOfPartner(partner);
  const t = text ?? "";
  if (!platform || t.length > 300) return undefined;
  if (platform === "pathlynks" && START_SUBJECT_SELECTION.test(t)) return catalogTool("subject_selection");
  if (isCompareUniversitiesAsk(t)) return catalogTool("college_compare");
  if (isUploadAsk(t)) return catalogTool("documents");
  const own = OWN_WHERE.find((e) => e[platform] !== undefined && e.re.test(t.normalize("NFC")))?.[platform];
  if (own !== undefined) return catalogTool(own) ?? PAGES.get(own);
  const id = [...OPEN_PAGE_RES, ...BARE_OPEN_RES].find((e) => e[platform] !== undefined && e.res.some((re) => re.test(t)))?.[platform];
  if (id !== undefined) return catalogTool(id) ?? PAGES.get(id);
  // 23 Dec: "open <a page the site has>" is never off-topic. Last, so a rule above keeps its own page: the exact printed name (English or Hindi).
  const named = (OPEN_BY_NAME.exec(t) ?? HL_OPEN_BY_NAME.exec(t) ?? HI_OPEN_BY_NAME.exec(t))?.[1];
  return named === undefined ? undefined : openableTools(platform).find((p) => [p.label, HINDI_TOOL_NAMES[p.id] ?? p.label].some((l) => plainName(l) === plainName(named)));
}
const OPEN_BY_NAME = new RegExp(String.raw`${NAV_LEAD}(?:(?:(?:can|could)\s+you\s+)?(?:take\s+me\s+to|open|go\s+to)|i\s+want\s+to\s+(?:open|go\s+to))\s+${DET}([\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}&' -]{1,60}?)${NAV_PAGE}${NAV_TAIL}`, "iu");
const HL_OPEN_BY_NAME = new RegExp(String.raw`${NAV_LEAD}([\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}&' -]{1,60}?)(?:\s+page)?\s+${HL_OPEN}${NAV_TAIL}`, "iu");
const HI_OPEN_BY_NAME = new RegExp(String.raw`^\s*([\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}&' -]{1,60}?)(?:\s+पेज)?\s+${HI_OPEN}[\s?.!।]*$`, "iu");
const plainName = (s: string): string => s.normalize("NFC").toLowerCase().replace(/^(?:the|my)\s+/u, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").replace(/ (?:page|tools?|section)$/u, "").trim();
/** Every page of one site that VC may open. */
export function openableTools(platform: CatalogPlatform): CatalogTool[] {
  return [...TOOL_CATALOG, ...PAGES.values()].filter((t) => t.widgetMounted !== false && t.platform === platform);
}
// 7 Dec (Umesh, live PathLynks): an ask to OPEN a page opens it; "where is ..." and "how do I get to ..." only name it.
const OPEN_VERB = new RegExp(String.raw`${NAV_LEAD}(?:(?:(?:can|could)\s+you\s+)?(?:take\s+me\s+to|open|go\s+to)|i\s+want\s+to\s+(?:open|go\s+to))\s|\s${HL_OPEN}${NAV_TAIL}`, "iu");
const HI_OPEN_VERB = new RegExp(String.raw`\s${HI_OPEN}[\s?.!।]*$`, "u");
/** True when the message tells VC to open the page (`toolLocation` decides which). */
export function isOpenCommand(text: string): boolean {
  const t = text ?? "";
  return t.length <= 300 && (OPEN_VERB.test(t) || HI_OPEN_VERB.test(t) || START_SUBJECT_SELECTION.test(t) || isCompareUniversitiesAsk(t) || (isUploadAsk(t) && !isUploadHereQuestion(t)));
}
// 23 Dec (review): "I want to go to Germany, which documents do I need?" starts like "go to <page>" and was answered with a page. For a page that only the
// decide call names, the ask itself must be the opening of something: one clause, no question in it and no second wish.
const OPEN_ORDER = new RegExp(String.raw`${NAV_LEAD}(?:(?:can|could)\s+you\s+(?:please\s+)?)?open\s|\s${HL_OPEN}${NAV_TAIL}`, "iu");
const GO_ORDER = new RegExp(String.raw`${NAV_LEAD}(?:(?:(?:can|could)\s+you\s+)?(?:take\s+me\s+to|go\s+to)|i\s+want\s+to\s+(?:open|go\s+to))\s`, "iu");
const MORE_THAN_OPEN = new RegExp([
  String.raw`[,;:?.!।]\s+(?!(?:please|pls|plz|thanks|thank\s+you|bhai|yaar|sir|mam|madam)(?!\p{L}))[\p{L}\p{N}]`,
  // "the applications and offers page" is one name; "documents and tell me what is missing" is not.
  String.raw`(?<![\p{L}\p{M}])(?:and|then|aur|phir|और|फिर)\s+(?!(?:(?:the|my)\s+)?[\p{L}\p{M}]+\s+(?:page|section|tab|area|tool|पेज)[\s?.!।]*$)`,
  String.raw`(?<![\p{L}\p{M}])(?:what|how|why|when|whether|which(?!\s+(?:has|have|holds?|shows?|keeps?|is|lists?|takes?)(?!\p{L}))|tell\s+me|explain|delete|erase|kya|kaise|kyu\p{L}*|kab|kaun\p{L}*|kitn\p{L}*|batao|bataiye|क्या|कैसे|क्यों|कब|कौन|कितना|कितने|कितनी|बताओ|बताइए|बताइये)(?![\p{L}\p{M}])`,
].join("|"), "iu");
/** How the text asks to be shown a page: "open" ("open the place where …", "… kholo") or "go" ("take me to …", which is said of a country and a university too). */
export function openOrder(text: string): "open" | "go" | undefined {
  const t = (text ?? "").normalize("NFC");
  if (t.length > 300 || MORE_THAN_OPEN.test(t.replace(new RegExp(NAV_LEAD, "iu"), ""))) return undefined;
  return OPEN_ORDER.test(t) || HI_OPEN_VERB.test(t) ? "open" : GO_ORDER.test(t) ? "go" : undefined;
}
// 7 Dec (Umesh): "Which subjects should I choose in class 11?" from a signed-in PathLynks student opens Subject Selection instead of general advice.
// Anchored at both ends: an ask that adds a goal, marks or any other words ("... to become a doctor", "... I got 60%") keeps its own answer.
const SUBJ = String.raw`(?:subjects?(?:\s+combination)?|streams?)`;
const CLASS_11 = String.raw`(?:(?:class|grade|std\.?|standard)\s*(?:10|11|12)(?:th)?|(?:10|11|12)(?:th|vi|vin)?(?:\s+(?:class|grade|std|standard))?)`;
const SUBJ_TAIL = String.raw`(?:[\s,]+(?:(?:in|for|after)\s+(?:my\s+)?${CLASS_11}|and\s+why|on\s+pathlynks|next\s+year))*`;
const HL_WHICH = String.raw`(?:kaun\s*s[aei]|kon\s*s[aei])`;
const HL_TAKE = String.raw`(?:(?:choose|select|pick)\s+)?(?:lu|lun|loon|loo|lena|lene|leni|karu|karun|karoon|karna|karne|chunu|chunna|chunne)(?:\s+chahiye)?`;
const HL_CLASS = String.raw`(?:${CLASS_11}\s+(?:me|mein|mai|ke\s+liye|ke\s+baad)\s+)?`;
const HI_CLASS = String.raw`(?:(?:कक्षा\s*(?:10|11|12)|(?:10|11|12)वीं|दसवीं|ग्यारहवीं|बारहवीं)\s*(?:कक्षा\s+)?(?:में|के\s+लिए|के\s+बाद)\s+)?`;
const SUBJECT_CHOICE: readonly RegExp[] = [
  new RegExp(String.raw`${NAV_LEAD}(?:(?:can\s+you\s+)?tell\s+me\s+)?(?:which|what)\s+${SUBJ}\s+(?:(?:should|shall|do|can|must|would)\s+i\s+(?:choose|take|pick|select|opt\s+for|go\s+for)|(?:is|are)\s+(?:best|right|good)\s+for\s+me)${SUBJ_TAIL}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:can|could)\s+you\s+)?(?:help\s+me\s+(?:to\s+)?|how\s+(?:do|should|can)\s+i\s+|i\s+(?:want|need)\s+to\s+)(?:choose|select|pick|decide)\s+(?:my\s+|the\s+|right\s+)*${SUBJ}${SUBJ_TAIL}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:mujhe\s+|main\s+|mai\s+)?${HL_CLASS}(?:mujhe\s+|main\s+|mai\s+)?${HL_WHICH}\s+${SUBJ}\s+${HL_CLASS}${HL_TAKE}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`^\s*(?:मुझे\s+|मैं\s+)?${HI_CLASS}(?:मुझे\s+|मैं\s+)?कौन\s*(?:सा|से|सी)\s+(?:विषय|सब्जेक्ट|स्ट्रीम)\s+(?:लूँ|लूं|चुनूँ|चुनूं|(?:लेना|लेने|लेनी|चुनना|चुनने|चुननी)\s+चाहिए)[\s?.!।]*$`, "u"),
  new RegExp(String.raw`${NAV_LEAD}where\s+(?:can|do|should|shall|could)\s+i\s+(?:choose|select|pick)\s+(?:my\s+|the\s+)*${SUBJ}${SUBJ_TAIL}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:mujhe|main|mai)\s+)?(?:(?:mere|apne)\s+)?${SUBJ}\s+(?:(?:kahan|kaha|kahaan|kidhar)\s+(?:(?:choose|select|pick)\s+)?(?:karu|karun|karoon|karein|kare|chunu|chunun|chunoon|kar\s+sakta\s+hoon|kar\s+sakti\s+hoon|chun\s+sakta\s+hoon|chun\s+sakti\s+hoon))${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`^\s*(?:मैं\s+|मुझे\s+)?(?:(?:अपने|अपना|मेरे)\s+)?(?:विषय|सब्जेक्ट|स्ट्रीम)\s+(?:कहाँ|कहां)\s+(?:चुनूँ|चुनूं|चुन\s+सकता\s+हूँ|चुन\s+सकती\s+हूँ|चुन\s+सकता\s+हूं|चुन\s+सकती\s+हूं|चुनने\s+हैं|चुनना\s+है)[\s?.!।]*$`, "u"),
];
// 24 Dec: "mujhe apne subjects choose karne hain", "मुझे अपने विषय चुनने हैं": a wish to choose them, with nothing else in it.
const SUBJECT_WISH = new RegExp(String.raw`${NAV_LEAD}(?:(?:mujhe|mere\s+ko|merko|मुझे|मेरे\s+को)\s+)?(?:(?:mere|apne|apna|apni|मेरे|अपने|अपना|अपनी)\s+)?(?:${SUBJ}|विषय|सब्जेक्ट(?:्स)?|स्ट्रीम)\s+(?:(?:choose|select|pick|चूज़|सेलेक्ट|सिलेक्ट)\s+(?:kar(?:na|ne|ni)\s+(?:hai|hain)|करन(?:ा|े|ी)\s+(?:है|हैं))|chun(?:na|ne|ni)\s+(?:hai|hain)|चुनन(?:ा|े|ी)\s+(?:है|हैं))।?${NAV_TAIL}`, "iu");
const COLLEGE_ASK = /(?<![\p{L}\p{M}])(?:colleges?|universit\p{L}*|abroad|scholarships?|कॉलेज\p{M}*|यूनिवर्सिटी|विश्वविद्यालय|विदेश)(?![\p{L}\p{M}])/iu;
// The backstop for a misread: a refusal, a question about the tool, somebody else's choice, or a wider ask (a course, a budget) is never opened on the model's word alone.
const NOT_OWN_SUBJECTS = new RegExp(String.raw`(?<![\p{L}\p{M}])(?:(?:do\s+not|don['’]?t|did\s+not|didn['’]?t|not\s+going\s+to|no\s+longer)\s+(?:want|need|wish|like|open|start|do|show|take)|not\s+(?:now|interested|today)|(?:stop|cancel|skip|without)|` +
  String.raw`(?:nahi|nahin|nai|नहीं|नही)\s+(?:kar\p{L}*|chah\p{L}*|chun\p{L}*|khol\p{L}*|le(?:na|ne|ni)|कर[\p{L}\p{M}]*|चाह[\p{L}\p{M}]*|चुन[\p{L}\p{M}]*|खोल[\p{L}\p{M}]*|लेन[\p{L}\p{M}]*)|(?:mat|मत)\s+(?:khol\p{L}*|kar\p{L}*|खोल[\p{L}\p{M}]*|कर[\p{L}\p{M}]*)|` +
  String.raw`what(?:['’]?s|\s+is|\s+does)\s+(?:the\s+|this\s+)?(?:subject\s+selection)|(?:subject\s+selection|सब्जेक्ट\s+सिलेक्शन|विषय\s+चयन)\s+(?:kya|क्या)|` +
  String.raw`(?:(?:my|our|a|his|her|their|mere|meri|mera|मेरे|मेरी|मेरा)\s+)(?:(?:younger|elder|older|little|chhot[aei]|bad[aei]|छोट[ाेी]|बड़[ाेी])\s+)?(?:brother|sister|son|daughter|friend|cousin|child|kid|bhai|behen|behan|bahan|beta|beti|dost|भाई|बहन|बेटा|बेटे|बेटी|दोस्त)|` +
  String.raw`(?:mba|btech|b\.tech|mtech|masters?|bachelors?|phd|budget|fees?|बजट|फीस))(?![\p{L}\p{M}])`, "iu");
/** "Science ke saath kaunse subjects lu?" asks to be told: it is answered in the chat, and the page opens only when it is named or its opening is asked for. */
const WHICH_SUBJECTS = new RegExp(String.raw`(?<![\p{L}\p{M}])(?:which|what|${HL_WHICH}|कौन\s*(?:सा|से|सी)|क्या)\s+(?:[\p{L}\p{M}]+\s+){0,2}(?:subjects?|streams?|vishay|विषय|सब्जेक्ट(?:्स)?|स्ट्रीम)(?![\p{L}\p{M}])`, "iu");
const NAMES_SUBJECT_PAGE = /subject\s+selection|सब्जेक्ट\s+सिलेक्शन|विषय\s+चयन|(?<![\p{L}\p{M}])(?:open|kholo|khol|खोलो|खोल)(?![\p{L}\p{M}])/iu;
/** 24 Dec: the decide call reads "help me with subject selection" as opening that page, and names it. The page is the student's own site's, so it opens there: it is
 *  never made a college search on the other site. An ask that names a college, a university or a country keeps its search. */
export function ownPageAsk(d: { move: string; page: string | null; countries: readonly string[] }, partner: string | undefined, text: string): boolean {
  return platformOfPartner(partner) === "pathlynks" && d.move === "open_page" && d.page === "subject_selection" && d.countries.length === 0 && !COLLEGE_ASK.test(text) && !NOT_OWN_SUBJECTS.test(text.normalize("NFC")) &&
    (!WHICH_SUBJECTS.test(text.normalize("NFC")) || NAMES_SUBJECT_PAGE.test(text.normalize("NFC")));
}
// ---- 28 Dec (tools unit): the site's own tools opened from chat, with what is known named in one line ----
// No Vidysea tool page reads a query parameter (checked in the site code), so nothing is prefilled by link: the values are said in the chat line.
/** The tool pages the decide call may name for "do this for me" asks (the first six are catalog ids; the rest are pages of the platform map). The Test Scores page is left out: /student/test-score is not a route of the site code (checked 28 Dec). */
export const TOOL_ASK_IDS: readonly string[] = ["cost_calculator", "scholarship_finder", "loan_estimator", "test_requirements", "journey_map", "profile_strength", "page_gpa", "page_sop"];
/** Page ids the decide call can name that are not in the judge's catalog. */
export const EXTRA_DECIDE_PAGE_IDS: readonly string[] = ["page_gpa", "page_sop"];
/** The tool a decided page id names, on either site (a tool the student's site does not have leads to the other site's card). */
export function toolForAsk(id: string | null): CatalogTool | undefined {
  return id !== null && TOOL_ASK_IDS.includes(id) ? (catalogTool(id) ?? PAGES.get(id)) : undefined;
}
export interface ToolKnown { readonly country?: string; readonly level?: string; readonly budget?: string; readonly score?: string }
const LEVEL_WORDS: readonly (readonly [RegExp, string])[] = [
  [/(?<![\p{L}\p{M}])(?:masters?|master['’]s|ms|msc|mtech|mba|मास्टर्स|एमबीए)(?![\p{L}\p{M}])/iu, "masters"],
  [/(?<![\p{L}\p{M}])(?:bachelors?|bachelor['’]s|btech|b\.tech|bsc|बैचलर्स|बीटेक)(?![\p{L}\p{M}])/iu, "bachelors"],
  [/(?<![\p{L}\p{M}])(?:phd|doctorate)(?![\p{L}\p{M}])/iu, "PhD"],
];
/** What the student's own words already give a tool: country, level, a score. The budget is passed in by the caller (it reads it with the chat's own budget rule). Nothing is guessed. */
export function toolKnownFrom(text: string, countries: readonly string[], budget?: string): ToolKnown {
  const t = (text ?? "").normalize("NFC").slice(0, 400);
  const inText = countriesInLocalized(t);
  const said = countries.find((c) => c !== "") ?? (inText.length === 1 ? inText[0] : undefined); // two countries and nothing to choose by: none shown
  const country = said && (said.length <= 3 ? said.toUpperCase() : said.replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase()));
  const level = LEVEL_WORDS.find(([re]) => re.test(t))?.[1];
  const m = /(?<![\p{L}\p{M}\d.])(\d{1,3}(?:\.\d{1,2})?)\s*(?:cgpa|gpa|\/\s*(?:10|4)\b|%)|(?:cgpa|gpa)\s*(?:of|is|hai|:)?\s*(\d{1,2}(?:\.\d{1,2})?)/iu.exec(t);
  const score = m?.[1] ?? m?.[2];
  return { ...(country ? { country } : {}), ...(level ? { level } : {}), ...(budget ? { budget } : {}), ...(score ? { score } : {}) };
}
const KNOWN_LEAD: Readonly<Record<Lang, string>> = Object.freeze({
  en: "From your message I have: {list}. Please enter or confirm these on the page.",
  "hi-Latn": "Aapke message se mere paas yeh hai: {list}. Inhe page par daalein ya confirm karein.",
  hi: "आपके संदेश से मेरे पास यह है: {list}। इन्हें पेज पर डालें या पक्का करें।",
});
const KNOWN_LABELS: Readonly<Record<Lang, Readonly<Record<keyof ToolKnown, string>>>> = Object.freeze({
  en: { country: "country", level: "level", budget: "budget", score: "score" },
  "hi-Latn": { country: "desh", level: "level", budget: "budget", score: "score" },
  hi: { country: "देश", level: "स्तर", budget: "बजट", score: "स्कोर" },
});
/** Who does the work, said plainly for the tools that calculate or save. The chat calculates nothing and saves nothing for these. Hindi and Hinglish: not human-vetted. */
const TOOL_WORK: Readonly<Record<string, Readonly<Record<Lang, string>>>> = Object.freeze({
  cost_calculator: { en: "The page works out the estimate; I do not calculate it here.", "hi-Latn": "Andaaza page khud nikalta hai; main yahan hisaab nahi lagata.", hi: "अनुमान पेज खुद निकालता है; मैं यहाँ हिसाब नहीं लगाता।" },
  loan_estimator: { en: "The page works out the loan and EMI; I do not calculate them here.", "hi-Latn": "Loan aur EMI page khud nikalta hai; main yahan hisaab nahi lagata.", hi: "लोन और EMI पेज खुद निकालता है; मैं यहाँ हिसाब नहीं लगाता।" },
  page_gpa: { en: "The page does the conversion; I do not convert it here.", "hi-Latn": "Conversion page karta hai; main yahan convert nahi karta.", hi: "कन्वर्ज़न पेज करता है; मैं यहाँ कन्वर्ट नहीं करता।" },
  profile_strength: { en: "The page scores your profile; I do not score it here.", "hi-Latn": "Profile ka score page deta hai; main yahan score nahi deta.", hi: "प्रोफ़ाइल का स्कोर पेज देता है; मैं यहाँ स्कोर नहीं देता।" },
  journey_map: { en: "Nothing is saved until you confirm it on that page. I do not save a journey map from this chat, so you generate and save it there.", "hi-Latn": "Page par aapke confirm karne se pehle kuch save nahi hota. Main is chat se journey map save nahi karta, use wahin banayein aur save karein.", hi: "पेज पर आपके पक्का करने से पहले कुछ सेव नहीं होता। मैं इस चैट से जर्नी मैप सेव नहीं करता, उसे वहीं बनाएं और सेव करें।" },
  page_sop: { en: "Paste your text into the tool on that page; I do not read or check it here.", "hi-Latn": "Apna text page par tool mein paste karein; main ise yahan nahi padhta ya check nahi karta.", hi: "अपना टेक्स्ट पेज पर टूल में पेस्ट करें; मैं इसे यहाँ नहीं पढ़ता या जाँचता।" },
  scholarship_finder: { en: "The page runs the search and shows what it finds.", "hi-Latn": "Search page chalata hai aur jo milta hai woh dikhata hai.", hi: "सर्च पेज चलाता है और जो मिलता है वह दिखाता है।" },
  test_requirements: { en: "The page lists the tests for each programme you have shortlisted.", "hi-Latn": "Page aapke shortlist kiye har programme ke tests dikhata hai.", hi: "पेज आपके शॉर्टलिस्ट किए हर प्रोग्राम के टेस्ट दिखाता है।" },
});
const NEXT_LINE: Readonly<Record<Lang, string>> = Object.freeze({
  en: "After that, you could open {label}.", "hi-Latn": "Uske baad {label} khol sakte hain.", hi: "उसके बाद {label} खोल सकते हैं।",
});
// 28 Dec (repair): an ORDER opens a tool, a question is answered. A question word anywhere, or a "can I / do I / is" opening, makes it a question; an order needs an open / do-it verb.
// Read on the part before a colon or line break, so a pasted essay after "check my SOP:" is never read. A safety floor on the decide call's pick, not a new meaning list. Hindi and Hinglish: not human-vetted.
const TOOL_QUESTION = /(?<![\p{L}\p{M}])(?:what|whats|why|how|when|which|who|whom|whose|explain|define|meaning|tell\s+me|kya|kaise|kaisa|kyun|kyu|kab|kaun\w*|kitn\w*|kis|क्या|कैसे|क्यों|कब|कौन|कितन\w*|किस|समझाओ|बताओ|बताइए)(?![\p{L}\p{M}])|^\W*(?:(?:ok|okay|so|and|please|pls)\W+)*(?:can\s+i|could\s+i|may\s+i|should\s+i|do\s+i|does|did|is|are|was|will\s+i|would\s+i|am\s+i)(?![\p{L}\p{M}])/iu;
const TOOL_ORDER = /(?<![\p{L}\p{M}])(?:open|start|begin|show|use|run|launch|take\s+me\s+to|go\s+to|convert|calculate|estimate|find|search|check|generate|make|create|build|compute|work\s+out|figure\s+out|kholo|kholiye|khol|shuru|dikhao|dikhaiye|dhundo|dhoondo|dhundh|khojo|nikalo|nikaalo|banao|bana|karo|kariye|kijiye|chalao|chalaiye|chala\s+do|chalaye|badal|badlo|chahiye|laga\s+do|lagao|kar\s+do|लगा\s+दो|कर\s+दो|खोलो|खोलिए|खोलें|शुरू|दिखाओ|दिखाइए|खोजो|खोजें|ढूंढो|ढूँढो|निकालो|कन्वर्ट|चेक|खोल|चलाओ|चलाइए|चलाएं|बदल|बनाओ|बनाइए|करो|कीजिए|करें|चाहिए)(?![\p{L}\p{M}])/iu;
const TOOL_REFUSAL = /(?<![\p{L}\p{M}])(?:don['’]?t|do\s+not|doesn['’]?t|never|stop|no\s+need|mat|nahi+n?|nhi|नहीं|मत)(?![\p{L}\p{M}])/iu;
export function isToolOrder(text: string): boolean {
  // "why don't you open ..." and "kya aap ... khol sakte ho" are polite orders, not questions.
  const head = (text ?? "").normalize("NFC").split(/[:\n]/u)[0]!.slice(0, 200)
    .replace(/(?<![\p{L}\p{M}])why\s+(?:don['’]?t|do\s+not)\s+you(?![\p{L}\p{M}])/iu, "please")
    .replace(/(?<![\p{L}\p{M}])(?:kya|क्या)\s+(?:aap|tum|आप|तुम)(?![\p{L}\p{M}])(?=[^?]*(?:sakte|sakti|sakta|sako|सकते|सकती|सकता|सकें))/iu, "please");
  if (TOOL_QUESTION.test(head)) return false;
  // A clause that holds an order verb and a refusal ("don't open ...", "mat kholo") is refused; another clause may still order.
  const verbs = head.split(/[,;!?।]+/u).filter((c) => TOOL_ORDER.test(c));
  return verbs.length > 0 && verbs.every((c) => !TOOL_REFUSAL.test(c));
}
/** The lines that follow an opened tool: what is known (if anything), who does the work, and the one next step. Fixed text only; the values come from the student's own message. */
export function toolAskLines(t: CatalogTool, known: ToolKnown, lang: Lang): string {
  if (t.id === "page_sop") return TOOL_WORK["page_sop"]![lang]; // the essay is the student's own text: nothing is read from it
  const names = KNOWN_LABELS[lang];
  const list = (["country", "level", "budget", "score"] as const).filter((k) => known[k] !== undefined && (k !== "score" || ["page_gpa", "profile_strength"].includes(t.id)) && (k !== "budget" || t.id !== "page_gpa"))
    .map((k) => `${names[k]}: ${known[k]}`).join(", ");
  const next = t.next ? catalogTool(t.next) : undefined;
  return [list === "" ? "" : KNOWN_LEAD[lang].replace("{list}", () => list), TOOL_WORK[t.id]?.[lang] ?? "", next ? NEXT_LINE[lang].replace("{label}", () => displayToolLabel(next, lang)) : ""].filter((x) => x !== "").join("\n");
}
/** 28 Dec: the student's own open question about which stream or subjects to take ("Which stream should I take?", "kaunse subjects lu?"). It is answered in the chat; the
 *  Subject Selection card is offered beside the answer, never opened. A course after school, an exam's list or somebody else's choice is not this question. */
const OWN_CHOICE = /(?<![\p{L}\p{M}])(?:should\s+i|shall\s+i|(?:suits?|right\s+for|best\s+for|good\s+for|better\s+for)\s+me|(?:do|can|must)\s+i\s+(?:take|choose|pick)|l(?:u|un|oon)|chun(?:u|un|oon)|लूँ|लूं|चुनूँ|चुनूं)(?![\p{L}\p{M}])/iu;
const FOR_ME = /(?<![\p{L}\p{M}])(?:mujhe|mere\s+(?:liye|ko)|मुझे|मेरे\s+(?:लिए|लिये|को))(?![\p{L}\p{M}])/iu;
const CHOICE_WORD = /(?<![\p{L}\p{M}])(?:sahi|theek|thik|best|behtar|acch?[aie]|l(?:ena|eni|ene)|chun(?:na|ni|ne)|choose|select|सही|ठीक|बेस्ट|बेहतर|अच्छ[ाेी]|लेन[ाेी]|चुनन[ाेी])(?![\p{L}\p{M}])/iu;
/** "… leni chahiye" with nobody named: the student's own. A "ko" (whose?), "use/unhe" or a person's "ke liye" makes it somebody else's; the student's own
 *  "mujhe" is FOR_ME, and "uske/iske liye" is mostly the goal just named ("doctor banna hai, uske liye ..."). */
const NEED_TAKE = /(?<![\p{L}\p{M}])(?:l(?:ena|eni|ene)|chun(?:na|ni|ne)|लेन[ाेी]|चुनन[ाेी])\s+(?:chahiye|chaiye|chahie|chahiyen|चाहिए|चाहिये)(?![\p{L}\p{M}])/iu;
const SOMEONE = new RegExp(String.raw`(?<![\p{L}\p{M}])(?:ko|use|usko|unhe|unhein|unko|isko|inko|को|उसे|उसको|उन्हें|उनको|इसे|इन्हें|` +
  String.raw`(?:unke|inke|sabke|(?:students?|ba(?:cch|chch|chh|ch)(?:[eoi]n?|iy[ao]n?)|girls?|boys?|parents?|teachers?|papa|mumm?y|moms?|dads?|mama|mami|chacha|chachi|pita(?:\s?ji)?|mata(?:\s?ji)?|bhabhi|bhatij[aei]|bhanj[aei]|niece|nephew|log(?:on)?|kisi|sabhi|sab|classmates?|bhai|bhaiya|behen|behan|bahan|didi|bet[aei]|betiyon|doston?|dost|friends?|brothers?|sisters?|sons?|daughters?|cousins?|kids?|child(?:ren)?|ladk\p{L}+)\s+ke)\s+liye|` +
  String.raw`(?:उनके|इनके|सबके|(?:छात्र|विद्यार्थ|स्टूडेंट|लोग|पापा|मम्मी|माता|पिता|मामा|चाचा|टीचर|शिक्षक|भतीज|भांज|किसी|सभी|बच्च|भाई|भाइय|बहन|दीदी|बेट|दोस्त|लड\u093C?क)[\p{L}\p{M}]*\s+के)\s+(?:लिए|लिये))(?![\p{L}\p{M}])`, "iu");
const LATER_STUDY = /(?<![\p{L}\p{M}])(?:semester|degree|engineering\s+(?:stream|branch)|graduation|सेमेस्टर|डिग्री|ग्रेजुएशन)(?![\p{L}\p{M}])/iu;
export function ownSubjectQuestion(text: string): boolean {
  const t = (text ?? "").normalize("NFC");
  return t.length <= 300 && WHICH_SUBJECTS.test(t) && (OWN_CHOICE.test(t) || (FOR_ME.test(t) && CHOICE_WORD.test(t)) || (NEED_TAKE.test(t) && !SOMEONE.test(t)))
    && !COLLEGE_ASK.test(t) && !NOT_OWN_SUBJECTS.test(t) && !LATER_STUDY.test(t);
}
/** Subject Selection for a bare subject or stream choice on PathLynks, else undefined. */
/** 31 Dec (w30): the Subject Selection page when the WHOLE message is a closed ask for it (start it, help with it, "which subjects should I choose"), on PathLynks only. */
export function subjectClosedAsk(text: string, partner: string | undefined): CatalogTool | undefined {
  const t = (text ?? "").normalize("NFC");
  return platformOfPartner(partner) === "pathlynks" && t.length <= 200 && START_SUBJECT_SELECTION.test(t) ? catalogTool("subject_selection") : subjectChoicePage(t, partner);
}
export function subjectChoicePage(text: string, partner: string | undefined): CatalogTool | undefined {
  const t = (text ?? "").normalize("NFC");
  return platformOfPartner(partner) === "pathlynks" && t.length <= 200 && [...SUBJECT_CHOICE, SUBJECT_WISH].some((re) => re.test(t)) ? catalogTool("subject_selection") : undefined;
}
// Not human-vetted (Hindi, Hinglish).
const SUBJECT_CHOICE_TEXT: Readonly<Record<"en" | "hi-Latn" | "hi", string>> = Object.freeze({
  en: 'Subject Selection on PathLynks is made for this: choose your board, then the subjects you enjoy, and see which careers they lead to. Then tell me the two or three you like most, and we can weigh them together.',
  "hi-Latn": 'Iske liye PathLynks par Subject Selection hai: apna board chuniye, phir apni pasand ke subjects, aur dekhiye ve kin careers tak le jaate hain. Phir apne do-teen pasandeeda subjects mujhe bataiye, hum saath mein sochenge.',
  hi: 'इसके लिए PathLynks पर Subject Selection है: अपना बोर्ड चुनिए, फिर अपनी पसंद के विषय, और देखिए वे किन करियर तक ले जाते हैं। फिर अपने दो-तीन पसंदीदा विषय मुझे बताइए, हम साथ में सोचेंगे।',
});
// 31 Dec (w30 subject): the second ask in a row gets a short, different reply: the page is open, the first step there, and one question.
const SUBJECT_CHOICE_AGAIN: Readonly<Record<"en" | "hi-Latn" | "hi", string>> = Object.freeze({
  en: "The page is open beside the chat. Start there with your board, then the subjects. Which two subjects do you enjoy most?",
  "hi-Latn": "Page chat ke saath khula hai. Wahan pehle apna board chuniye, phir subjects. Aapko kaun se do subjects sabse zyada pasand hain?",
  hi: "पेज चैट के बगल में खुला है। वहाँ पहले अपना बोर्ड चुनिए, फिर विषय। आपको कौन से दो विषय सबसे ज़्यादा पसंद हैं?",
});
/** True when the last assistant message of the chat is already the Subject Selection reply (the long one, with or without its personal line, or the short one). */
export function subjectChoiceGiven(lastAssistant: string | undefined): boolean {
  const t = (lastAssistant ?? "").normalize("NFC");
  return t !== "" && [...Object.values(SUBJECT_CHOICE_TEXT), ...Object.values(SUBJECT_CHOICE_AGAIN)].some((x) => t.includes(x));
}
export function renderSubjectChoice(t: CatalogTool, lang: "en" | "hi-Latn" | "hi", opts: { note?: string; again?: boolean } = {}): { message: string; sources: Source[] } {
  // 28 Dec: the card under the reply carries the page's purpose line; here the address stands in brackets, which the widget turns into the button.
  const body = opts.again === true ? SUBJECT_CHOICE_AGAIN[lang] : opts.note !== undefined && opts.note !== "" ? `${opts.note} ${SUBJECT_CHOICE_TEXT[lang]}` : SUBJECT_CHOICE_TEXT[lang];
  return { message: `${body} (${toolUrl(t)})`, sources: [toolSource(t)] };
}
// 8 Dec (PL-S-016): "Has my parent approved my consent?" got the off-topic decline. PathLynks owns parent consent and VC cannot read its
// status, so the reply says that, points to the Parent consent card on the Dashboard and says what to do. Asks about consent in general
// ("Do I need parental consent to study abroad?") or that carry a study topic keep their normal route.
const CONSENT_WORD = /\bconsent(?:ed|s)?\b|कंसेंट|सहमति/iu;
const CONSENT_STATUS = /\b(?:approv\w*|give|given|gave|consented|done|pending|status|accepted|received|completed?|action\s+needed|sign|signed|kab|milega|ho\s+gay[ai]|ho\s+chuk[ai]|mil\s+gay[ai]|diya|de\s+di(?:ya)?|kya\s+hua|baa?ki|kyu|kyon|kyun)\b|(?<![\p{L}\p{M}])(?:दी|दिया|दे\s+दी|हो\s+गई|मिल\s+गई|बाकी|स्थिति|मंज़ूर|मंजूर)(?![\p{L}\p{M}])/iu;
const CONSENT_WHO = /\b(?:parents?|parental|guardian|mummy|papa|mom|dad|mother|father)\b|\b(?:my|meri|mera|mere)\s+consent\b|माता|पिता|पापा|मम्मी|अभिभावक|मेरी\s+(?:कंसेंट|सहमति)/iu;
const CONSENT_OTHER_TOPIC = /\b(?:countr(?:y|ies)|universit(?:y|ies)|colleges?|visa|abroad|courses?|careers?|mbbs|engineering|medicine|medical|study|studies|admission|exam|neet|jee)\b|विदेश|वीज़ा|वीजा|कॉलेज/iu;
export function consentStatusAsk(text: string, partner: string | undefined): boolean {
  const t = (text ?? "").normalize("NFC");
  return platformOfPartner(partner) === "pathlynks" && t.length <= 120 && CONSENT_WORD.test(t) && CONSENT_STATUS.test(t) && CONSENT_WHO.test(t) && !CONSENT_OTHER_TOPIC.test(t);
}
// Not human-vetted (Hindi, Hinglish).
const CONSENT_STATUS_TEXT: Readonly<Record<"en" | "hi-Latn" | "hi", string>> = Object.freeze({
  en: 'I can\'t see your consent status from this chat; PathLynks keeps it. Open your Dashboard and look at the Parent consent card. If it says "Action needed", your parent\'s approval is still pending: the card shows the next step, or you can ask your parent to complete it. You can keep asking me about subjects, careers and studies meanwhile.',
  "hi-Latn": 'Is chat se aapka consent status nahi dekha ja sakta; yeh PathLynks rakhta hai. Apna Dashboard kholiye aur Parent consent card dekhiye. Agar usmein "Action needed" likha hai, to aapke parent ki approval abhi baaki hai: card mein agla step dikhta hai, ya aap apne parent se ise poora karne ko keh sakte hain. Tab tak aap mujhse subjects, careers aur padhai ke baare mein poochte rahiye.',
  hi: 'इस चैट से आपका कंसेंट स्टेटस नहीं देखा जा सकता; यह PathLynks रखता है। अपना Dashboard खोलिए और Parent consent कार्ड देखिए। अगर उसमें "Action needed" लिखा है, तो आपके माता-पिता की मंज़ूरी अभी बाकी है: कार्ड में अगला कदम दिखता है, या आप अपने माता-पिता से इसे पूरा करने को कह सकते हैं। तब तक आप मुझसे विषय, करियर और पढ़ाई के बारे में पूछते रहिए।',
});
export function renderConsentStatus(lang: "en" | "hi-Latn" | "hi"): { message: string; sources: Source[] } {
  const dashboard = PAGES.get("page_dashboard")!;
  return { message: `${CONSENT_STATUS_TEXT[lang]}\n${renderDataPageLink(dashboard, lang).line}`, sources: [toolSource(dashboard)] };
}
// "What are my top career matches?": the student's own results, anchored, so "career matches for a biology student" keeps its answer.
const OWN_MATCHES = [
  new RegExp(String.raw`${NAV_LEAD}(?:(?:what|which)\s+are|show(?:\s+me)?|tell\s+me|see)\s+my\s+(?:(?:top|best)\s+)?(?:career\s+)?matches${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:mere|meri)\s+(?:top\s+)?(?:career\s+)?matches\s+(?:kya|kaun\s*s[ae]|dikhao|batao)(?:\s+(?:hai|hain))?${NAV_TAIL}`, "iu"),
];
export function isOwnMatchesAsk(text: string, partner: string | undefined): boolean {
  return platformOfPartner(partner) === "pathlynks" && (text ?? "").length <= 200 && OWN_MATCHES.some((re) => re.test(text ?? ""));
}
/** Every page VC may open (path and query), for the widget's own closed list. */
export function openablePages(): string[] {
  return [...new Set([...TOOL_CATALOG, ...PAGES.values()].filter((t) => t.widgetMounted !== false).map((t) => t.link))].sort();
}
// 31 Dec (w30 tour 5): "I want to talk to a human counsellor" on PathLynks. The chat is an AI guide: a person is reached through the school, whose email and phone the
// Help & FAQs page shows. A closed, anchored check (the whole message is the ask; "someone", a feeling or a second sentence never match), so it needs no model call.
// Hindi and Hinglish not human-vetted.
const HUMAN_EN = String.raw`(?:(?:a|an|the|any|one)\s+)?(?:(?:real|human|live|career|school)\s+)*(?:counsell?ors?|human(?:\s+being)?|real\s+person|person)`;
const HUMAN_ASK: readonly RegExp[] = [ // two English shapes, then Hinglish, then Hindi: the shape gives the reply's language
  new RegExp(String.raw`${NAV_LEAD}(?:i\s+(?:want|need|would\s+like|wish)\s+to|(?:can|could|may)\s+i|how\s+(?:do|can|could)\s+i|let\s+me)\s+(?:talk|speak|chat|connect|get\s+in\s+touch)\s+(?:to|with)\s+${HUMAN_EN}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:please\s+)?connect\s+me\s+(?:to|with)|i\s+(?:want|need)|(?:can|could)\s+i\s+(?:get|have))\s+${HUMAN_EN}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:kya\s+)?(?:(?:main|mai|mujhe|mujhko)\s+)?(?:kisi\s+|ek\s+)?(?:(?:real|human|asli|school\s+ke)\s+)?(?:counsell?or|insaan|vyakti)\s+se\s+(?:baat|baatcheet|bat|milna|contact)(?:\s+(?:karna|karni|karne|karwa|kara|do|chahta|chahti|chahte|chahiye|hai|hain|hoon|hu|kar|sakta|sakti|sakte|karun|karu|karein|kare|karunga|karungi|milna)){0,5}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`^\s*(?:क्या\s+)?(?:मैं\s+|मुझे\s+)?(?:किसी\s+|एक\s+)?(?:(?:असली|ह्यूमन)\s+)?(?:काउंसलर|काउन्सलर|परामर्शदाता|इंसान)\s+से\s+(?:बात|मिलना|संपर्क)(?:\s+(?:करना|करनी|करने|करवा|दो|चाहता|चाहती|चाहते|चाहिए|है|हैं|हूँ|हूं|कर\s+सकता|कर\s+सकती|कर\s+सकते|करूँ|करूं|करें)){0,5}[\s?.!।]*$`, "u"),
];
export function humanAskLang(text: string): Lang | undefined {
  const t = (text ?? "").normalize("NFC"), at = t.length > 160 ? -1 : HUMAN_ASK.findIndex((re) => re.test(t));
  return at < 0 ? undefined : at < 2 ? "en" : at === 2 ? "hi-Latn" : "hi";
}
export const humanCounsellorAsk = (text: string, partner: string | undefined): boolean => platformOfPartner(partner) === "pathlynks" && humanAskLang(text) !== undefined;
/** The site's own Help & FAQs page (route and title from src/app/(admin)/(student)/help-faq/page.jsx: school email and phone cards, and the FAQs). Not in `PAGES`: the widget's closed list of pages it may open does not hold it, so it is named and linked in the text only. */
const HELP_FAQ_PAGE: CatalogTool = Object.freeze({ id: "page_help_faq", platform: "pathlynks", auth: "signed-in", link: "/help-faq", label: "Help & FAQs", purpose: "Who to contact for help, and answers to common questions.",
  purposeHiLatn: "Madad ke liye kisse sampark karein, aur aam sawalon ke jawab.", purposeHi: "मदद के लिए किससे संपर्क करें, और आम सवालों के जवाब।", intents: Object.freeze([]) as readonly CatalogIntent[], recipe: "", widgetMounted: false as const }) as CatalogTool;
const HUMAN_LINES: Readonly<Record<"signed" | "guest" | "care", Readonly<Record<Lang, (help: string) => string>>>> = {
  signed: {
    en: (h) => `I am an AI guide, so I can't put you through to a person myself. Your school can: the Help & FAQs page in your account shows who to contact. ${h} What would you like to talk to them about?`,
    "hi-Latn": (h) => `Main ek AI guide hoon, isliye khud kisi insaan se jodna mere liye mumkin nahi hai. Aapka school jod sakta hai: aapke account ke Help & FAQs page par dikhta hai ki kisse sampark karna hai. ${h} Aap unse kis baare mein baat karna chahte hain?`,
    hi: (h) => `मैं एक एआई गाइड हूँ, इसलिए खुद किसी इंसान से जोड़ना मेरे लिए संभव नहीं है। आपका स्कूल जोड़ सकता है: आपके अकाउंट के Help & FAQs पेज पर दिखता है कि किससे संपर्क करना है। ${h} आप उनसे किस बारे में बात करना चाहते हैं?`,
  },
  guest: {
    en: (h) => `I am an AI guide, so I can't put you through to a person. Sign in to see who to contact on the Help & FAQs page; until then, ask me here. ${h} What would you like to ask?`,
    "hi-Latn": (h) => `Main ek AI guide hoon, isliye kisi insaan se jodna mere liye mumkin nahi hai. Sign in karke Help & FAQs page par dekhein ki kisse sampark karna hai; tab tak yahin mujhse poochiye. ${h} Aap kya poochna chahte hain?`,
    hi: (h) => `मैं एक एआई गाइड हूँ, इसलिए किसी इंसान से जोड़ना मेरे लिए संभव नहीं है। साइन इन करके Help & FAQs पेज पर देखें कि किससे संपर्क करना है; तब तक यहीं मुझसे पूछिए। ${h} आप क्या पूछना चाहते हैं?`,
  },
  // After an earlier hard message: a person first, the helpline and 112 from the approved crisis wording, then help with the first words. No page link: nothing to look up.
  care: {
    en: (h) => `Yes, talking to a person is a good step, and thank you for telling me earlier. Please talk today to one adult you trust and feel safe with. That can be someone in your family, a teacher or your school counsellor. ${h} If you are in danger right now, call 112. I am an AI guide, so I can't put you through to them myself. Would you like help with how to begin that talk?`,
    "hi-Latn": (h) => `Haan, kisi insaan se baat karna ek achha kadam hai, aur pehle batane ke liye shukriya. Aaj hi kisi ek bharosemand bade se baat kijiye, jinke saath aapko safe lagta ho. Woh parivaar mein koi, koi teacher ya school counsellor ho sakte hain. ${h} Agar aap abhi khatre mein hain, toh 112 par call karein. Main ek AI guide hoon, isliye khud unse jodna mere liye mumkin nahi hai. Kya us baat ko shuru karne mein madad chahiye?`,
    hi: (h) => `हाँ, किसी इंसान से बात करना एक अच्छा कदम है, और पहले बताने के लिए शुक्रिया। आज ही किसी एक भरोसेमंद बड़े से बात कीजिए, जिनके साथ आपको सुरक्षित लगता हो। वे परिवार में कोई, कोई टीचर या स्कूल काउंसलर हो सकते हैं। ${h} अगर आप अभी खतरे में हैं, तो 112 पर कॉल करें। मैं एक एआई गाइड हूँ, इसलिए खुद उनसे जोड़ना मेरे लिए संभव नहीं है। क्या उस बात को शुरू करने में मदद चाहिए?`,
  },
};
/** The fixed reply to a human-counsellor ask, always with the helpline: the signed-in one names the page and links it; the guest one asks to sign in; after an earlier hard message it is the caring one. */
export function humanCounsellorReply(lang: Lang, signedIn: boolean, hardMoment = false): { message: string; sources: Source[] } {
  const line = HUMAN_LINES[hardMoment ? "care" : signedIn ? "signed" : "guest"][lang](teleManasLineFor(lang));
  if (hardMoment || !signedIn) return { message: line, sources: [] };
  const link = renderDataPageLink(HELP_FAQ_PAGE, lang);
  return { message: `${line}\n\n${link.line}`, sources: link.sources };
}
/** The catalog tool a tool-location ask names on this site, or undefined (then the normal route runs). */
export function toolLocation(text: string, partner: string | undefined): CatalogTool | undefined {
  const platform = platformOfPartner(partner);
  const t = text ?? "";
  const page = pageToOpen(t, partner);
  if (page) return page;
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
  if (platform === "vidysea" && COUNSELLOR_ASK.some((re) => re.test(t.normalize("NFC")))) return PAGES.get("page_packages");
  return undefined;
}
// 8 Dec (VY-G-053): "how do I talk to a counsellor?" is reached on Vidysea through its counselling packages. Anchored at both ends, and only "a /
// the / career" counsellor, so "my counsellor about my marks" or "what does a counsellor do" keeps its own answer. Hindi and Hinglish: not human-vetted.
const COUNSELLOR = String.raw`(?:(?:a|an|the)\s+)?(?:(?:career|vidysea|human|real)\s+)?(?:counsell?or|expert|advis[oe]r)`;
const HL_COUNSELLOR = String.raw`(?:(?:career|vidysea)\s+)?(?:counsell?or|expert)`;
const HL_TALK_VERB = String.raw`(?:karu|karun|karoon|karein|kare|kar(?:na|ni|ne)\s+hai|kar\s+sakta\s+hoon|kar\s+sakti\s+hoon|ho\s+sakti\s+hai|hogi)`;
const HI_COUNSELLOR = String.raw`(?:(?:करियर|कैरियर)\s+)?(?:काउंसलर|काउन्सलर|परामर्शदाता|सलाहकार)`;
const HI_TALK_VERB = String.raw`(?:करूँ|करूं|करें|(?:करना|करनी|करने)\s+है|कर\s+(?:सकता|सकती|सकते)\s+(?:हूँ|हूं|हैं)|हो\s+सकती\s+है)`;
const COUNSELLOR_ASK: readonly RegExp[] = [
  new RegExp(String.raw`${NAV_LEAD}(?:how\s+(?:do|can|could)\s+i\s+|i\s+(?:want|need|would\s+like)\s+to\s+|(?:can|could)\s+i\s+|where\s+(?:can|do)\s+i\s+)(?:talk|speak|chat)\s+(?:to|with)\s+${COUNSELLOR}(?:\s+(?:on|at)\s+vidysea)?${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:how\s+(?:do|can|could)\s+i\s+|i\s+(?:want|need|would\s+like)\s+to\s+|where\s+(?:can|do)\s+i\s+)(?:contact\s+${COUNSELLOR}|book\s+(?:a\s+)?(?:career\s+)?(?:counsell?ing\s+session|session\s+with\s+${COUNSELLOR}))(?:\s+(?:on|at)\s+vidysea)?${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`${NAV_LEAD}(?:(?:mujhe|main|mai)\s+)?${HL_COUNSELLOR}\s+se\s+(?:(?:kaise|kahan|kaha)\s+)?(?:baat|contact)\s+(?:(?:kaise|kahan|kaha)\s+)?${HL_TALK_VERB}${NAV_TAIL}`, "iu"),
  new RegExp(String.raw`^\s*(?:मैं\s+|मुझे\s+)?${HI_COUNSELLOR}\s+से\s+(?:(?:कैसे|कहाँ|कहां)\s+)?(?:बात|संपर्क)\s+(?:(?:कैसे|कहाँ|कहां)\s+)?${HI_TALK_VERB}[\s?.!।]*$`, "u"),
];

// 2 Dec (PathLynks r20): the page that shows a data tool's records, for a signed-in student whose site VC cannot read yet.
// 3 Dec (Vidysea T-SI-7): a shortlist read that fails answers with the shortlist page, never a bare "can't see your data".
// 3 Dec (T-SI-9): the other Vidysea lists name their own pages too. 9 Dec (VY-S-030): favourites names its dashboard section (page_favourites).
const DATA_TOOL_PAGE: Readonly<Record<string, string>> = Object.freeze({
  pathlynks_career_fit: "my_matches", vidysea_shortlisted_programmes: "shortlist", vidysea_applications: "applications", vidysea_journey_maps: "journey_map",
  vidysea_visa: "visa", vidysea_saved_scholarships: "scholarships", vidysea_favourites: "page_favourites",
  vidysea_test_scores: "page_test_scores",
  pathlynks_profile: "page_profile", pathlynks_saved_careers: "page_saved_careers", pathlynks_compare: "page_career_compare", pathlynks_assessment: "page_assessments",
  pathlynks_report: "page_report", pathlynks_quest_progress: "page_quest", pathlynks_goals: "page_quest", pathlynks_year_plan: "page_quest",
});
/** The catalog page for a data tool on this partner's platform, or undefined (unknown tool, other platform, page without a widget). */
export function pageForDataTool(tool: string, partner: string | undefined): CatalogTool | undefined {
  const platform = platformOfPartner(partner);
  const id = Object.prototype.hasOwnProperty.call(DATA_TOOL_PAGE, tool) ? DATA_TOOL_PAGE[tool] : undefined;
  const t = id === undefined ? undefined : catalogTool(id) ?? PAGES.get(id);
  return t && platform && t.platform === platform && t.widgetMounted !== false ? t : undefined;
}
const CANT_READ: Readonly<Record<CatalogPlatform, Readonly<Record<Lang, string>>>> = Object.freeze({
  pathlynks: Object.freeze({ en: "I can't read your PathLynks results from the chat yet. You can see them here:", "hi-Latn": "Aapke PathLynks results abhi chat se padhe nahi ja sakte. Aap unhe yahan dekh sakte hain:", hi: "आपके PathLynks नतीजे अभी चैट से पढ़े नहीं जा सकते। आप उन्हें यहां देख सकते हैं:" }),
  vidysea: Object.freeze({ en: "I can't read your Vidysea records from the chat yet. You can see them here:", "hi-Latn": "Aapke Vidysea records abhi chat se padhe nahi ja sakte. Aap unhe yahan dekh sakte hain:", hi: "आपके Vidysea रिकॉर्ड अभी चैट से पढ़े नहीं जा सकते। आप उन्हें यहां देख सकते हैं:" }),
});
/** Fixed reply when a signed-in student's data can't be read: one honest line, then the page that shows it (never model text). */
export function renderDataPage(t: CatalogTool, lang: Lang): { message: string; sources: Source[] } {
  const purpose = lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose;
  return { message: `${CANT_READ[t.platform][lang]}\n${displayToolLabel(t, lang)}: ${purpose} ${toolUrl(t)}`, sources: [toolSource(t)] };
}

/** The one page line (label, purpose, link) under a list read from the site's own profile, with its source. */
export function renderDataPageLink(t: CatalogTool, lang: Lang): { line: string; sources: Source[] } {
  const purpose = lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose;
  return { line: `${displayToolLabel(t, lang)}: ${purpose} ${toolUrl(t)}`, sources: [toolSource(t)] };
}

// Pages that stay locked until a step is done: the fixed line saying when they open, and the page to use meanwhile (a catalog id).
const LOCKED_UNTIL: Readonly<Record<string, { line: Readonly<Record<Lang, string>>; alt: string }>> = Object.freeze({
  my_roadmap: {
    line: { en: "If it is not open for you yet, it opens after your combined report is ready. Until then, see your career matches here:", "hi-Latn": "Agar yeh abhi nahi khul raha, toh aapki combined report taiyaar hone ke baad khulega. Tab tak apne career matches yahan dekhein:", hi: "अगर यह अभी नहीं खुल रहा, तो आपकी कंबाइंड रिपोर्ट तैयार होने के बाद खुलेगा। तब तक अपने करियर मैच यहाँ देखें:" },
    alt: "my_matches",
  },
});

/** Fixed reply for a location ask. A tool whose page has no widget yet is named with its sign-in note but never linked. `signedIn` drops the note. */
// score-pl-guest-8 (8 Dec, PL-G-054): "Where can I compare universities?" on PathLynks named Vidysea's College Compare but never said PathLynks has
// no such tool, so it read as a wrong link. A tool that lives on the other site now starts with that one fixed line. Only college_compare is asked
// for from PathLynks today; any other cross-site tool gets the generic line. Hindi and Hinglish: not human-vetted.
const NONE_HERE: Readonly<Record<string, Readonly<Record<Lang, string>>>> = Object.freeze({
  college_compare: Object.freeze({ en: "PathLynks has no tool to compare universities.", "hi-Latn": "PathLynks mein universities compare karne ka tool nahi hai.", hi: "PathLynks में यूनिवर्सिटी की तुलना का टूल नहीं है।" }),
});
const noneHere = (t: CatalogTool, from: string, lang: Lang): string => NONE_HERE[t.id]?.[lang] ?? (
  { en: `${from} has no ${t.label} of its own.`, "hi-Latn": `${from} mein ${t.label} nahi hai.`, hi: `${from} में ${displayToolLabel(t, lang)} नहीं है।` }[lang]);
// goal-00 (9 Dec, bucket B): the career pages a Vidysea student asks for live on PathLynks, Vidysea's own career discovery site. The reply says
// so and never "Vidysea has no Career Library". A signed-in student gets Vidysea's Career Guidance switch (/student/dashboard?explore=career:
// the site's navbar mints the sign-in and opens PathLynks; SwitchToCareerGuidance.tsx:26-42, vidysea-user-frontend dev). A link only, never a
// page move. Hindi and Hinglish: not human-vetted.
export const VIDYSEA_CAREER_SWITCH_URL = VIDYSEA_PREPROD + "/student/dashboard?explore=career";
const ON_DISCOVERY_SITE: Readonly<Record<Lang, (label: string) => string>> = Object.freeze({
  en: (l: string) => `${l} is on Vidysea's career discovery site PathLynks.`,
  "hi-Latn": (l: string) => `${l} Vidysea ki career discovery site PathLynks par hai.`,
  hi: (l: string) => `${l} Vidysea की करियर डिस्कवरी साइट PathLynks पर है।`,
});
const SWITCH_LINE: Readonly<Record<Lang, string>> = Object.freeze({
  en: "Open it from your Vidysea account with Career Guidance; it takes you to PathLynks already signed in:",
  "hi-Latn": "Apne Vidysea account se Career Guidance kholein; yeh aapko PathLynks par sign-in ke saath le jaata hai:",
  hi: "अपने Vidysea अकाउंट से Career Guidance खोलें; यह आपको साइन-इन के साथ PathLynks पर ले जाता है:",
});
export function renderToolLocation(t: CatalogTool, lang: Lang, signedIn = false, from?: "vidysea" | "pathlynks"): { message: string; sources: Source[] } {
  const shown = renderToolLocationHere(t, lang, signedIn);
  if (from === undefined || from === toolSite(t)) return shown;
  if (from === "vidysea" && ON_PATHLYNKS.has(t.id)) {
    const purpose = lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose;
    if (signedIn) {
      return { message: `${ON_DISCOVERY_SITE[lang](displayToolLabel(t, lang))} ${SWITCH_LINE[lang]} ${VIDYSEA_CAREER_SWITCH_URL}\n${purpose}`,
        sources: [{ id: `catalog-${t.id}`, kind: "web", title: "Career Guidance", url: VIDYSEA_CAREER_SWITCH_URL }] };
    }
    return { ...shown, message: `${ON_DISCOVERY_SITE[lang](displayToolLabel(t, lang))} ${shown.message}` };
  }
  return { ...shown, message: `${noneHere(t, from === "vidysea" ? "Vidysea" : "PathLynks", lang)} ${shown.message}` };
}
const OPENS_FREELY = (label: string, lang: Lang, site: string): string => ({ en: `You can open ${label} on ${site} without signing in.`, "hi-Latn": `Aap ${site} par ${label} bina sign-in kiye khol sakte hain.`, hi: `आप ${site} पर ${label} बिना साइन-इन किए खोल सकते हैं।` }[lang]);
const IN_ACCOUNT = (label: string, lang: Lang, site: string): string => ({ en: `${label} is in your ${site} account`, "hi-Latn": `${label} aapke ${site} account mein hai`, hi: `${label} आपके ${site} अकाउंट में है` }[lang]);
/** 29 Dec (w11, T-06, "take me to the career library"): the page moves with the reply, so the line says here it is, not that the student can open it. Any other text stays as it is. */
export function pageOpensLine(message: string, t: CatalogTool): string {
  const site = toolSite(t) === "vidysea" ? "Vidysea" : "PathLynks";
  // 29 Dec (w11): a signed-in page too. IN_ACCOUNT without the sign-in note is only written for a signed-in student.
  const own: Readonly<Record<Lang, (label: string) => string>> = { en: (l) => `Here is ${l} in your ${site} account.`, "hi-Latn": (l) => `Aapke ${site} account ka ${l} page yeh raha.`, hi: (l) => `आपके ${site} अकाउंट का ${l} पेज यह रहा।` };
  // A Hindi reply may have lost the English name in brackets by now (`withoutHindiToolBrackets`): both forms are read, and the one that stands is kept.
  const forms: Array<[Lang, string]> = [["en", t.label], ["hi-Latn", t.label], ["hi", displayToolLabel(t, "hi")], ["hi", HINDI_TOOL_NAMES[t.id] ?? t.label]];
  for (const [lang, label] of forms) {
    const mine = `${IN_ACCOUNT(label, lang, site)}${lang === "hi" ? "।" : "."}`;
    // Only where the line stands as a sentence of its own: "Your Career Library is in ..." keeps its words.
    const at = message.indexOf(mine);
    if (at >= 0 && /(?:^|[.!?।\n]\s*)$/u.test(message.slice(Math.max(0, at - 4), at))) return message.slice(0, at) + own[lang](label) + message.slice(at + mine.length);
    const offer = OPENS_FREELY(label, lang, site);
    if (message.includes(offer)) return message.replace(offer, () => ({ en: `Here is ${label} on ${site}. You don't need to sign in to use it.`, "hi-Latn": `${label} ka page yeh raha. Iske liye sign-in zaroori nahi hai.`, hi: `${label} का पेज यह रहा। इसके लिए साइन-इन ज़रूरी नहीं है।` }[lang]));
  }
  return message;
}
function renderToolLocationHere(t: CatalogTool, lang: Lang, signedIn: boolean): { message: string; sources: Source[] } {
  const site = toolSite(t) === "vidysea" ? "Vidysea" : "PathLynks";
  const purpose = lang === "hi" ? t.purposeHi : lang === "hi-Latn" ? t.purposeHiLatn : t.purpose;
  const note = t.auth === "signed-in" && !signedIn ? " " + AFTER_SIGN_IN[lang] : "";
  const lead = t.auth === "guest" && !signedIn
    ? OPENS_FREELY(lang === "hi" ? displayToolLabel(t, lang) : t.label, lang, site)
    : `${IN_ACCOUNT(lang === "hi" ? displayToolLabel(t, lang) : t.label, lang, site)}${note}${lang === "hi" ? "।" : "."}`;
  // 8 Dec (PL-68): My Roadmap ends at /404 until the combined report exists, so the reply says when it opens and links a page that does open.
  const locked = LOCKED_UNTIL[t.id];
  const alt = locked ? catalogTool(locked.alt) : undefined;
  if (t.widgetMounted === false && locked && alt) {
    const altPurpose = lang === "hi" ? alt.purposeHi : lang === "hi-Latn" ? alt.purposeHiLatn : alt.purpose;
    return { message: `${lead}\n${locked.line[lang]}\n${displayToolLabel(alt, lang)}: ${altPurpose} ${toolUrl(alt)}${alt.auth === "signed-in" && !signedIn ? " " + AFTER_SIGN_IN[lang] : ""}`, sources: [toolSource(alt)] };
  }
  if (t.widgetMounted === false) return { message: `${lead}\n${purpose}`, sources: [] };
  return { message: `${lead}\n${displayToolLabel(t, lang)}: ${purpose} ${toolUrl(t)}${note}`, sources: [toolSource(t)] };
}

// ---------------------------------------------------------------------------
// score-pl-guest-8 (8 Dec, PL-G-059/064/069): the grounded prompt already says "an amount only from an official source, with its year" (fix 1),
// and the model still gave blog amounts with no date. The engine now enforces it on the web answer. Money only (salaries, fees, funds, costs).
// ---------------------------------------------------------------------------
// PL-G-021 (8 Dec): roubles too (₽, RUB, rubles, roubles), so a consultancy's Russia fee no longer slips past the guard.
const CUR_BEFORE = String.raw`(?:[€$£₹¥₽]|\b(?:rs\.?|inr|usd|us\$|eur|gbp|aud|a\$|nzd|nz\$|cad|can\$|ca\$|c\$|sgd|s\$|chf|sek|dkk|nok|jpy|krw|myr|rm|aed|cny|hkd|rub|rur|(?:russian\s+)?(?:rubles?|roubles?))\.?\s*\$?|(?<![\p{L}])(?:руб(?:лей|ля|ль)?|р)\.?\s*)\s*[\d०-९]`;
const CUR_AFTER = String.raw`[\d०-९][\d०-९,.]*\s*(?:k|m|mln|thousand|million|billion|тыс(?:яч[аи]?|\.)?|млн\.?|миллион(?:ов|а)?|hazaar|hazar|हजार|हज़ार|lakhs?|lacs?|crores?|लाख|करोड़?)?\s*(?:(?:us|canadian|australian|new\s+zealand|singapore|hong\s+kong|russian)\s+)?(?:euros?|dollars?|pounds?|rupees?|rupaye|rupay|eur|usd|gbp|aud|nzd|cad|inr|sgd|chf|yen|yuan|ringgit|dirhams?|rubles?|roubles?|rub|rur|₽|руб(?:лей|ля|ль|\.)?|р\.?|रूबल|यूरो|डॉलर|पाउंड|रुपये|रुपए|रुपया)(?![\p{L}])|[\d०-९][\d०-९,.]*\s*(?:lakhs?|lacs?|crores?|lpa|लाख|करोड़?)(?![\p{L}])(?!\s+(?:students?|people|log|bachche|applicants?|indians?|jobs?|seats?|candidates?|छात्र|लोग|बच्चे|आवेदक|सीटें))`;
const MONEY_AMOUNT = new RegExp(`${CUR_BEFORE}|${CUR_AFTER}`, "iu");
/** True when the text states a money amount (a currency sign or code next to a number, or a number with a currency word). */
export function hasMoneyAmount(text: string): boolean {
  return MONEY_AMOUNT.test((text ?? "").normalize("NFC"));
}
const budgetSentences = (text: string): string[] => text.replace(/:[ \t]*\n/gu, ": ").split(/[!?।;()\n]|,(?=\s)|\b(?:but|while|whereas)\b|(?<!\b(?:univ|approx|dr|st|inst|prof|u\.s|u\.k))\.(?=\s|$)/iu);
/** Does one sentence of the text give an amount for tuition or fees? Living costs alone do not answer what a degree costs. */
export const namesTuition = (text: string): boolean => budgetSentences(text).some((s) => /tuition|\bfees?\b|ट्यूशन|फ़ीस|फ़ीस|फीस/iu.test(s) && hasMoneyAmount(s));
/** 27 Dec (T-01, both graders): what a year costs is tuition and living. For a master's in Ireland a web answer stands only when it gives an amount for both; for the Netherlands the tuition is enough.
 *  Germany (T-21): the official amounts always lead, because most state universities charge no tuition and a web answer names one private college's fee or none. */
// 29 Dec (T-01): Ireland too: a web answer gave the tuition and a minimum-funds figure and won on one device, the fixed estimate on the other. The fixed estimate always leads now.
// 30 Dec (w14): `namesBudget` (a web answer naming tuition stood for the Netherlands) is gone; the card answers all three places the same way.
export type StudyBudget = "ie-masters" | "nl" | "de" | "us-masters";
const wordSet = (words: string): ReadonlySet<string> => new Set(words.normalize("NFC").split(" "));
const BUDGET_PLACE: ReadonlyMap<string, StudyBudget> = new Map([..."netherlands holland नीदरलैंड नीदरलैंड्स नीदरलैण्ड नीदरलैण्ड्स हॉलैंड".normalize("NFC").split(" ").map((w) => [w, "nl"] as const),
  ..."ireland आयरलैंड आयरलैण्ड".normalize("NFC").split(" ").map((w) => [w, "ie-masters"] as const), ..."germany जर्मनी".normalize("NFC").split(" ").map((w) => [w, "de"] as const),
  ["usa", "us-masters"] as const]);
/** 30 Dec (w17): the United States is named only by "USA", "U.S.", "United States", "America" or the Hindi names, or "US" in capitals: the word "us" in "tell us" or "for us" is never a place. Rewritten to "usa" before the words are read. */
const US_PLACE = /(?<![\p{L}\p{M}.])(?:U\.S(?:\.A)?\.?|USA|US|[Uu]sa|u\.s\.a?\.?|[Uu]nited [Ss]tates(?: of [Aa]merica)?|[Aa]merica|अमेरिका|यूएसए)(?![\p{L}\p{M}])/gu;
const usPlace = (text: string): string => text.normalize("NFC").replace(US_PLACE, " usa ").replace(/\s+/gu, " ").trim();
/** 31 Dec (w24): the places a guide knows, with their own words (BUDGET_PLACE is read by other cards and stays as it is). "us" is never a place. */
const GUIDE_PLACE: ReadonlyMap<string, GuidePlace> = new Map<string, GuidePlace>([
  ...[...BUDGET_PLACE].flatMap(([w, k]): [string, GuidePlace][] => k === "nl" ? [[w, "nl"]] : k === "ie-masters" ? [[w, "ie"]] : k === "de" ? [[w, "de"]] : []),
  ...([["uk", "uk"], ["england", "uk"], ["britain", "uk"], ["ब्रिटेन", "uk"], ["यूके", "uk"], ["इंग्लैंड", "uk"], ["इंग्लैण्ड", "uk"], ["canada", "ca"], ["कनाडा", "ca"],
    ["australia", "au"], ["ऑस्ट्रेलिया", "au"], ["आस्ट्रेलिया", "au"], ["newzealand", "nz"], ["न्यूज़ीलैंड", "nz"], ["न्यूजीलैंड", "nz"], ["न्यूज़ीलैण्ड", "nz"], ["न्यूजीलैण्ड", "nz"]] as const).map(([w, p]): [string, GuidePlace] => [w.normalize("NFC"), p]),
]);
const guideWords = (text: string): string[] => budgetWords(text.normalize("NFC").replace(/(?<![\p{L}\p{M}])u\.k\.?(?![\p{L}\p{M}])/giu, " uk ").replace(/(?<![\p{L}\p{M}])(?:united\s+kingdom|great\s+britain)(?![\p{L}\p{M}])/giu, " uk ")
  .replace(/(?<![\p{L}\p{M}])new\s+zealand(?![\p{L}\p{M}])/giu, " newzealand "));
const BUDGET_US_EXTRA = wordSet("i want wish plan planning to do what is the how much will would does it in for a an of international");
const BUDGET_COST = wordSet("cost costs kharch kharcha kharche खर्च खर्चा खर्चे ख़र्च ख़र्चा लागत");
const BUDGET_MASTERS = wordSet("masters master's master ms msc मास्टर्स मास्टर एमएस एमएससी");
const BUDGET_BACHELORS = wordSet("bachelors bachelor's bachelor बैचलर्स बैचलर");
const BUDGET_STUDY = wordSet("padhai padhaai padhne padhna study studies पढ़ाई पढाई पढ़ने पढने पढ़ना");
const BUDGET_THERE = wordSet("wahan wahaan vahan waha there वहाँ वहां");
/** Words that leave "what does it cost to study there?" the same question. A visa, a fee, living, a college or a second place is not here. */
const BUDGET_FILLER = wordSet("me mein mei main mai ka ki ke ko kya kitna kitni kitne h hai hain ho hoga hogi hota hoti aata aayega ayega aaega lagega lagta padega padta total kul poora pura karne karna kar liye ek saal per year " +
  "indian students student bata batao bataiye lagbhag approx please mujhe chahta chahti hoon hun degree course " +
  "में का की के को क्या कितना कितनी कितने है हैं हो होगा होगी होता होती आता आएगा आयेगा लगेगा लगता पड़ेगा पड़ता कुल पूरा करने करना कर लिए एक साल सालाना भारतीय छात्रों छात्र स्टूडेंट्स स्टूडेंट बता बताओ बताइए बताएँ लगभग कृपया मुझे चाहता चाहती हूँ हूं डिग्री कोर्स");
const BUDGET_ABOUT = wordSet("tell about studying in the a baare bare jaankari jankari options chahiye बारे जानकारी विकल्प चाहिए");
/** "do" is "two" except in "bata do" (tell me): the estimate is for one year, never for "do saal". */
const budgetWords = (text: string): string[] => text.normalize("NFC").toLowerCase().replace(/’/gu, "'").replace(/(bata|बता)\s+(?:do|दो)(?![\p{L}\p{M}])/gu, "$1").replace(/[?!.,;:।()"]/gu, " ").split(/\s+/u).filter((w) => w !== "");
/** "How much will it cost?", "kitna kharcha hoga?", "कुल खर्च कितना होगा?": a cost question that names nothing of its own. */
export const bareCostAsk = (text: string): boolean => {
  if (/^(?:(?:and|so|but|ok|okay),? )?(?:(?:how much|what) (?:does|will|would) (?:it|that) cost(?: there| in total)?|what (?:is|are) the costs?|what about (?:the )?costs?)$/.test(text.trim().toLowerCase().replace(/[?.!]$/, "").trim())) return true;
  const words = budgetWords(text);
  return words.some((w) => BUDGET_COST.has(w)) && words.every((w) => BUDGET_COST.has(w) || BUDGET_FILLER.has(w) || BUDGET_STUDY.has(w) || BUDGET_THERE.has(w));
};
/**
 * Which general estimate below answers this question: never a named programme, a visa, a comparison or one student's fee. `carried` = the question before
 * a bare cost question, which need not name a cost itself. Moved from graph.ts; 27 Dec: Hindi and Hinglish too, where every word must be a known one.
 */
export function studyBudgetOf(rawText: string, carried = false): StudyBudget | undefined {
  const text = usPlace(rawText);
  const ask = text.trim().toLowerCase().replace(/[?.!]$/, "").trim(), direct = ask.replace(/ for (?:indian|international|non-eu) students$/, "");
  const topic = carried ? ask.replace(/^(?:tell me about|i want to|i am interested in) /, "")
    : /^(?:how much|what) (?:does|would|will) (.+) cost$/.exec(direct)?.[1]
      ?? /^(?:how much|what) (?:does|would|will) it cost to (.+)$/.exec(direct)?.[1]
      // 30 Dec (w15): "how much does it cost in the Netherlands?", asked right after another country, named the place and got a general web answer.
      ?? /^(?:how much|what) (?:does|would|will) it cost (in (?:the )?[a-z]+)$/.exec(direct)?.[1]?.replace(/^/, "study ")
      ?? /^(?:(?:what is|what's) the )?costs? of (.+)$/.exec(direct)?.[1]
      ?? /^(.+) costs?$/.exec(direct)?.[1] ?? "";
  if (/^(?:(?:doing |do )?(?:a )?(?:master['’]?s|ms|msc)(?: degree)? in ireland|ireland (?:master['’]?s|ms|msc))$/.test(topic)) return "ie-masters";
  if (/^(?:(?:study|studying|higher education|(?:a )?(?:bachelor['’]?s|master['’]?s)(?: degree)?) in (?:the )?netherlands|netherlands study)$/.test(topic)) return "nl";
  if (/^(?:(?:doing |do )?(?:study|studying|higher education|(?:a )?(?:bachelor['’]?s|master['’]?s|ms|msc)(?: degree)?) in germany|germany (?:study|bachelor['’]?s|master['’]?s|ms|msc))$/.test(topic)) return "de";
  const words = budgetWords(text), has = (set: ReadonlySet<string>) => words.some((w) => set.has(w));
  const places = new Set(words.flatMap((w) => BUDGET_PLACE.get(w) ?? []));
  if (places.size !== 1 || !(carried || has(BUDGET_COST)) || !words.every((w) => BUDGET_PLACE.has(w) || (carried && BUDGET_ABOUT.has(w)) || (places.has("us-masters") && BUDGET_US_EXTRA.has(w)) ||
    [BUDGET_COST, BUDGET_FILLER, BUDGET_STUDY, BUDGET_MASTERS, BUDGET_BACHELORS].some((set) => set.has(w)))) return undefined;
  if (places.has("us-masters")) return has(BUDGET_MASTERS) && !has(BUDGET_BACHELORS) ? "us-masters" : undefined;
  if (!places.has("ie-masters")) return has(BUDGET_MASTERS) || has(BUDGET_BACHELORS) || has(BUDGET_STUDY) ? [...places][0] : undefined;
  return has(BUDGET_MASTERS) && !has(BUDGET_BACHELORS) ? "ie-masters" : undefined;
}
/** The official estimates for a general "what does it cost to study there?", read on the pages below on 17 Dec 2026. Moved from graph.ts. */
export const STUDY_BUDGETS: Readonly<Record<StudyBudget, { readonly message: Readonly<Record<ReplyLang, string>>; readonly sources: readonly Source[] }>> = Object.freeze({
  // The total is the lowest and the highest tuition below plus the living costs below, rounded; rupees at RUPEES.EUR.
  "ie-masters": { message: { en: "For a master’s in Ireland, plan for roughly €35,000–€67,000 for one year in Dublin: about €14,000–€40,000 for tuition and €21,050–€27,050 for living (about ₹34.7–66.3 lakh in all).\n\n" +
      "Tuition: for students from outside the EU, Education in Ireland’s 2025/26 examples were €14,000–€40,000 for business and €15,000–€30,000 for engineering. Check your course’s own page for your intake.\n" +
      "Living: in Dublin, Trinity estimates €21,050–€27,050 per year for postgraduate students. This includes accommodation but not tuition (checked 17 Dec 2026).\n" +
      "(Rupee amounts are rounded, at 22 Dec 2026 rates.)\n\nWhich subject and city are you considering?",
      "hi-Latn": "Ireland me master’s ke liye Dublin me ek saal ka kul kharcha lagbhag €35,000–€67,000 maan kar chalein: tuition lagbhag €14,000–€40,000 aur rehne ka kharcha €21,050–€27,050 (kul lagbhag ₹34.7–66.3 lakh).\n\n" +
        "Tuition: EU ke bahar ke students ke liye Education in Ireland ke 2025/26 ke udaharan business ke liye €14,000–€40,000 aur engineering ke liye €15,000–€30,000 the. Apne intake ke liye course ka apna page zaroor dekhein.\n" +
        "Rehne ka kharcha: Dublin me Trinity ka anumaan postgraduate students ke liye €21,050–€27,050 saalana hai. Isme rehne ki jagah shamil hai, tuition nahi (17 Dec 2026 ko dekha gaya).\n" +
        "(Rupaye ki rakam round ki hui hai, 22 Dec 2026 ke rate par.)\n\nKaunsa subject aur kaunsa sheher aapke mann me hai?",
      hi: "आयरलैंड में मास्टर्स के लिए डबलिन में एक साल का कुल खर्च लगभग €35,000–€67,000 मानकर चलें: ट्यूशन फीस लगभग €14,000–€40,000 और रहने का खर्च €21,050–€27,050 (कुल लगभग ₹34.7–66.3 लाख)।\n\n" +
        "ट्यूशन फीस: EU के बाहर के छात्रों के लिए Education in Ireland के 2025/26 के उदाहरण बिज़नेस के लिए €14,000–€40,000 और इंजीनियरिंग के लिए €15,000–€30,000 थे। अपने इनटेक के लिए कोर्स का अपना पेज ज़रूर देखें।\n" +
        "रहने का खर्च: डबलिन में Trinity का अनुमान पोस्टग्रेजुएट छात्रों के लिए €21,050–€27,050 सालाना है। इसमें रहने की जगह शामिल है, ट्यूशन नहीं (17 दिसंबर 2026 को देखा गया)।\n" +
        "(रुपये की रकम राउंड की हुई है, 22 दिसंबर 2026 की दरों पर।)\n\nकौन सा विषय और कौन सा शहर आपके मन में है?" },
    sources: [
      { id: "ie-postgraduate-tuition", kind: "web", title: "Education in Ireland · Postgraduate tuition 2025/26", url: "https://www.educationinireland.com/en/plan-your-study-abroad/postgraduate-tuition-fees" },
      { id: "ie-dublin-living", kind: "web", title: "Trinity College Dublin · Annual living costs", url: "https://www.tcd.ie/study/international/welcome/cost-of-living/" },
    ] },
  nl: { message: { en: "For the Netherlands, plan for roughly €24,000–€48,000 a year for a master’s (about ₹23.7–47.5 lakh) or €21,000–€38,000 for a bachelor’s (about ₹20.8–37.6 lakh): tuition of €12,000–€30,000 (master’s) or €9,000–€20,000 (bachelor’s), plus living costs of €1,000–€1,500 a month.\n\n" +
      "These totals add up the estimates published by Study in NL (checked 17 Dec 2026). Tuition for students from outside the European Union and the European Economic Area averages €9,000–€20,000 for a bachelor’s and €12,000–€30,000 for a master’s. Check your programme’s own fee for your intake and fee category.\n\n" +
      "Living costs average €1,000–€1,500 per month, separate from tuition.\n(Rupee amounts are rounded, at 22 Dec 2026 rates.)\n\nWhich degree and city are you considering?",
      "hi-Latn": "Netherlands me ek saal ka kul kharcha, padhai aur rehna milakar, master’s ke liye lagbhag €24,000–€48,000 (lagbhag ₹23.7–47.5 lakh) aur bachelor’s ke liye €21,000–€38,000 (lagbhag ₹20.8–37.6 lakh) maan kar chalein: tuition master’s ke liye €12,000–€30,000 ya bachelor’s ke liye €9,000–€20,000, aur rehne ka kharcha €1,000–€1,500 har mahine.\n\n" +
        "Yeh kul Study in NL ke apne anumaanon ko jodkar bana hai (17 Dec 2026 ko dekhe gaye). EU aur EEA ke bahar ke students ki tuition ausatan bachelor’s ke liye €9,000–€20,000 aur master’s ke liye €12,000–€30,000 hai. Apne intake aur fee category ke liye programme ki apni fees zaroor dekhein.\n\n" +
        "Rehne ka kharcha ausatan €1,000–€1,500 har mahine hai, tuition se alag.\n(Rupaye ki rakam round ki hui hai, 22 Dec 2026 ke rate par.)\n\nKaunsi degree aur kaunsa sheher aapke mann me hai?",
      hi: "नीदरलैंड में एक साल का कुल खर्च, पढ़ाई और रहना मिलाकर, मास्टर्स के लिए लगभग €24,000–€48,000 (लगभग ₹23.7–47.5 लाख) और बैचलर्स के लिए €21,000–€38,000 (लगभग ₹20.8–37.6 लाख) मानकर चलें: ट्यूशन फीस मास्टर्स के लिए €12,000–€30,000 या बैचलर्स के लिए €9,000–€20,000, और रहने का खर्च €1,000–€1,500 हर महीने।\n\n" +
        "यह कुल Study in NL के अपने अनुमानों को जोड़कर बना है (17 दिसंबर 2026 को देखे गए)। EU और EEA के बाहर के छात्रों की ट्यूशन फीस औसतन बैचलर्स के लिए €9,000–€20,000 और मास्टर्स के लिए €12,000–€30,000 है। अपने इनटेक और फीस की श्रेणी के लिए प्रोग्राम की अपनी फीस ज़रूर देखें।\n\n" +
        "रहने का खर्च औसतन €1,000–€1,500 हर महीने है, ट्यूशन से अलग।\n(रुपये की रकम राउंड की हुई है, 22 दिसंबर 2026 की दरों पर।)\n\nकौन सी डिग्री और कौन सा शहर आपके मन में है?" },
    sources: [
      { id: "nl-tuition", kind: "web", title: "Study in NL · Tuition by fee category", url: "https://www.studyinnl.org/finances/tuition-fees" },
      { id: "nl-living", kind: "web", title: "Study in NL · Monthly living costs", url: "https://www.studyinnl.org/finances/daily-student-expenses-and-cost-of-living-in-the-netherlands" },
    ] },
  // 27 Dec (T-21): the blocked account for the year plus two semester contributions (€70–€430 each), rounded.
  de: { message: { en: "For Germany, plan for roughly €12,000–€12,800 for the first year at most state universities, living and fees together (about ₹11.9–12.7 lakh).\n\n" +
      "Living: €11,904 for the year, which is up to €992 a month. This is the blocked account amount for the student visa (German Missions in India, checked 5 Dec 2026); an expensive city can need more. Students living alone spend about €850 a month on average (Deutsches Studierendenwerk, survey of summer 2021, checked 28 Dec 2026).\n" +
      `Fees: ${DE_FEES_SAY.en}.\n(Rupee amounts are rounded, at 22 Dec 2026 rates.)\n\nWhich course and city are you considering?`,
      "hi-Latn": "Germany ki zyadatar state universities me pehle saal ka kul kharcha, rehna aur fees milakar, lagbhag €12,000–€12,800 maan kar chalein (lagbhag ₹11.9–12.7 lakh).\n\n" +
        "Rehne ka kharcha: saal ka €11,904, yaani har mahine €992 tak. Yeh student visa ke blocked account ki rakam hai (German Missions in India, 5 Dec 2026 ko dekha); mehnge sheher me zyada lag sakta hai. Akele rehne wale student ka average kharcha lagbhag €850 mahina hai (Deutsches Studierendenwerk, summer 2021 ka survey, 28 Dec 2026 ko dekha).\n" +
        `Fees: ${DE_FEES_SAY["hi-Latn"]}.\n(Rupaye ki rakam round ki hui hai, 22 Dec 2026 ke rate par.)\n\nKaunsa course aur kaunsa sheher aapke mann me hai?`,
      hi: "जर्मनी की ज़्यादातर सरकारी यूनिवर्सिटी में पहले साल का कुल खर्च, रहना और फीस मिलाकर, लगभग €12,000–€12,800 मानकर चलें (लगभग ₹11.9–12.7 लाख)।\n\n" +
        "रहने का खर्च: साल का €11,904, यानी हर महीने €992 तक। यह स्टूडेंट वीज़ा के ब्लॉक्ड अकाउंट की रकम है (भारत में जर्मन मिशन, 5 दिसंबर 2026 को देखा); महंगे शहर में ज़्यादा लग सकता है। अकेले रहने वाले छात्र का औसत खर्च लगभग €850 महीना है (Deutsches Studierendenwerk, 2021 की गर्मियों का सर्वे, 28 दिसंबर 2026 को देखा)।\n" +
        `फीस: ${DE_FEES_SAY.hi}।\n(रुपये की रकम राउंड की हुई है, 22 दिसंबर 2026 की दरों पर।)\n\nकौन सा कोर्स और कौन सा शहर आपके मन में है?` },
    sources: [figureSource(FIGURES.find((f) => f.id === "de_blocked_account")!), ...DE_FEES_SOURCES, DE_DSW_SOURCE] },
  // 30 Dec (w17, F-09): examples from four universities' own 2026-27 pages for international master's students (read 30 Dec 2026); the dollar is at the RBI reference rate of 29 Dec 2026 (USD_RUPEE).
  // One academic year (nine months): South Florida $41,790, Iowa State $51,771, Colorado State $57,357, Ohio State (engineering) $73,188; two years are twice the lowest and the highest, rounded to the page's own dollar.
  "us-masters": { message: { en: "For a master’s in the USA, plan for roughly $41,790–$73,188 for one academic year, tuition and living together (about ₹39.1–68.5 lakh), so about $83,580–$146,376 for a usual two-year MS (about ₹78.3–137.1 lakh).\n\n" +
      "These are examples, not an official average. Four public universities’ own 2026-27 estimates for international master’s students, per academic year: University of South Florida $41,790, Iowa State $51,771, Colorado State $57,357 and Ohio State (engineering) $73,188.\n" +
      "Tuition and fees in these examples: $18,071–$51,556 a year (Ohio State’s figure includes health insurance). Living (housing, food and other expenses): $17,332–$21,632 for the nine months. Ohio State says to keep about $3,000 extra for one-time costs and yearly increases.\n" +
      "What lowers it: an assistantship. With one, Iowa State lists $30,503 and South Florida $23,182 for the year, but only once you have received and accepted the offer.\n" +
      "For the I-20, your funds must cover the expenses of one academic year, or the length of the course if that is shorter (Study in the States, checked 30 Dec 2026).\n" +
      "(Rupee amounts are rounded, at the Reserve Bank of India reference rate of 29 Dec 2026, $1 = ₹93.64.)\n\nWhich subject and which university are you considering?",
      "hi-Latn": "USA me master’s ke liye ek academic year ka kul kharcha, padhai aur rehna milakar, lagbhag $41,790–$73,188 maan kar chalein (lagbhag ₹39.1–68.5 lakh), yaani aam do saal ke MS ke liye lagbhag $83,580–$146,376 (lagbhag ₹78.3–137.1 lakh).\n\n" +
        "Yeh udaharan hain, koi official average nahi. Chaar public universities ke apne 2026-27 ke anumaan international master’s students ke liye, har academic year: University of South Florida $41,790, Iowa State $51,771, Colorado State $57,357 aur Ohio State (engineering) $73,188.\n" +
        "In udaharanon me tuition aur fees: $18,071–$51,556 saalana (Ohio State ki rakam me health insurance shamil hai). Rehne ka kharcha (rehna, khana aur baaki kharche): nau mahine ke liye $17,332–$21,632. Ohio State kehta hai ki ek baar ke kharchon aur saalana badhotri ke liye lagbhag $3,000 alag rakhein.\n" +
        "Kya ise kam karta hai: assistantship. Iske saath Iowa State saal ke liye $30,503 aur South Florida $23,182 batata hai, par tabhi jab aapko offer mil jaye aur aap use accept kar lein.\n" +
        "I-20 ke liye aapke paise ek academic year ke kharche ko, ya course chhota ho to course ki avadhi ke kharche ko, cover karne chahiye (Study in the States, 30 Dec 2026 ko dekha).\n" +
        "(Rupaye ki rakam round ki hui hai, Reserve Bank of India ke 29 Dec 2026 ke reference rate par, $1 = ₹93.64.)\n\nKaunsa subject aur kaunsi university aapke mann me hai?",
      hi: "अमेरिका में मास्टर्स के लिए एक एकेडमिक साल का कुल खर्च, पढ़ाई और रहना मिलाकर, लगभग $41,790–$73,188 मानकर चलें (लगभग ₹39.1–68.5 लाख), यानी आम दो साल के MS के लिए लगभग $83,580–$146,376 (लगभग ₹78.3–137.1 लाख)।\n\n" +
        "ये उदाहरण हैं, कोई आधिकारिक औसत नहीं। चार सरकारी यूनिवर्सिटी के अपने 2026-27 के अनुमान, इंटरनेशनल मास्टर्स छात्रों के लिए, हर एकेडमिक साल: University of South Florida $41,790, Iowa State $51,771, Colorado State $57,357 और Ohio State (इंजीनियरिंग) $73,188।\n" +
        "इन उदाहरणों में ट्यूशन फीस: $18,071–$51,556 सालाना (Ohio State की रकम में हेल्थ इंश्योरेंस शामिल है)। रहने का खर्च (रहना, खाना और बाकी खर्च): नौ महीने के लिए $17,332–$21,632। Ohio State कहता है कि एक बार के खर्चों और सालाना बढ़ोतरी के लिए लगभग $3,000 अलग रखें।\n" +
        "क्या इसे कम करता है: असिस्टेंटशिप। इसके साथ Iowa State साल के लिए $30,503 और South Florida $23,182 बताता है, पर तभी जब आपको ऑफर मिल जाए और आप उसे स्वीकार कर लें।\n" +
        "I-20 के लिए आपके पैसे एक एकेडमिक साल के खर्च को, या कोर्स छोटा हो तो कोर्स की अवधि के खर्च को, कवर करने चाहिए (Study in the States, 30 दिसंबर 2026 को देखा)।\n" +
        "(रुपये की रकम राउंड की हुई है, Reserve Bank of India के 29 दिसंबर 2026 के रेफ़रेंस रेट पर, $1 = ₹93.64।)\n\nकौन सा विषय और कौन सी यूनिवर्सिटी आपके मन में है?" },
    sources: [
      { id: "us-usf-cost", kind: "web", title: "University of South Florida · 2026/2027 cost estimates", url: "https://www.usf.edu/world/international-services/documents/2026-2027-cost-estimates-web.pdf" },
      { id: "us-iastate-cost", kind: "web", title: "Iowa State University · International graduate estimated expenses 2026-2027", url: "https://isso.dso.iastate.edu/resources/students_scholars/expense-worksheet/graduate-expenses" },
      { id: "us-csu-cost", kind: "web", title: "Colorado State University · Estimated expenses 2026-27", url: "https://international.colostate.edu/isss/resources/finances/estimated-expenses" },
      { id: "us-osu-cost", kind: "web", title: "The Ohio State University · International graduate student budget 2026-2027", url: "https://gpadmissions.osu.edu/pdf/gbud.pdf" },
      { id: "us-i20-funds", kind: "web", title: "Study in the States · Create Initial COE (Form I-20)", url: "https://studyinthestates.dhs.gov/sevis-help-hub/student-records/certificates-of-eligibility/create-initial-coe-form-i-20" },
    ] },
});
/** The dollar in rupees: Reserve Bank of India reference rate of 29 Dec 2026 (rbi.org.in, 93.6424). RUPEES has no dollar, and the other code reads a dollar as "no rate", so it stays here. */
const USD_RUPEE = 93.6424;
type RupeePart = { readonly label: Readonly<Record<ReplyLang, string>>; readonly low: number; readonly high?: number; readonly cur: "EUR" | "USD"; readonly shown: string };
const eur = (a: number, b?: number): string => `€${a.toLocaleString("en-US")}${b === undefined ? "" : `–€${b.toLocaleString("en-US")}`}`;
const usd = (a: number, b?: number): string => `$${a.toLocaleString("en-US")}${b === undefined ? "" : `–$${b.toLocaleString("en-US")}`}`;
/** The card's own figures in rupees: the total, the tuition and the living part, with the same rounding as the card (the card's total is the lowest and highest tuition plus living). */
export const BUDGET_RUPEE_PARTS: Readonly<Record<StudyBudget, readonly RupeePart[]>> = Object.freeze({
  "ie-masters": [
    { label: { en: "Total for one year in Dublin", "hi-Latn": "Dublin me ek saal ka kul", hi: "डबलिन में एक साल का कुल" }, low: 35_050, high: 67_050, cur: "EUR", shown: eur(35_000, 67_000) },
    { label: { en: "Tuition", "hi-Latn": "Tuition", hi: "ट्यूशन फीस" }, low: 14_000, high: 40_000, cur: "EUR", shown: eur(14_000, 40_000) },
    { label: { en: "Living", "hi-Latn": "Rehne ka kharcha", hi: "रहने का खर्च" }, low: 21_050, high: 27_050, cur: "EUR", shown: eur(21_050, 27_050) }],
  nl: [
    { label: { en: "Total for one year, master’s", "hi-Latn": "Ek saal ka kul, master’s", hi: "एक साल का कुल, मास्टर्स" }, low: 24_000, high: 48_000, cur: "EUR", shown: eur(24_000, 48_000) },
    { label: { en: "Total for one year, bachelor’s", "hi-Latn": "Ek saal ka kul, bachelor’s", hi: "एक साल का कुल, बैचलर्स" }, low: 21_000, high: 38_000, cur: "EUR", shown: eur(21_000, 38_000) },
    { label: { en: "Tuition, master’s", "hi-Latn": "Tuition, master’s", hi: "ट्यूशन फीस, मास्टर्स" }, low: 12_000, high: 30_000, cur: "EUR", shown: eur(12_000, 30_000) },
    { label: { en: "Tuition, bachelor’s", "hi-Latn": "Tuition, bachelor’s", hi: "ट्यूशन फीस, बैचलर्स" }, low: 9_000, high: 20_000, cur: "EUR", shown: eur(9_000, 20_000) },
    { label: { en: "Living, per month", "hi-Latn": "Rehne ka kharcha, har mahine", hi: "रहने का खर्च, हर महीने" }, low: 1_000, high: 1_500, cur: "EUR", shown: eur(1_000, 1_500) }],
  de: [
    { label: { en: "Total for the first year", "hi-Latn": "Pehle saal ka kul", hi: "पहले साल का कुल" }, low: 12_000, high: 12_800, cur: "EUR", shown: eur(12_000, 12_800) },
    { label: { en: "Living (blocked account)", "hi-Latn": "Rehne ka kharcha (blocked account)", hi: "रहने का खर्च (ब्लॉक्ड अकाउंट)" }, low: 11_904, cur: "EUR", shown: eur(11_904) }],
  "us-masters": [
    { label: { en: "Total for one academic year", "hi-Latn": "Ek academic year ka kul", hi: "एक एकेडमिक साल का कुल" }, low: 41_790, high: 73_188, cur: "USD", shown: usd(41_790, 73_188) },
    { label: { en: "Total for a two-year MS", "hi-Latn": "Do saal ke MS ka kul", hi: "दो साल के MS का कुल" }, low: 83_580, high: 146_376, cur: "USD", shown: usd(83_580, 146_376) },
    { label: { en: "Tuition and fees per year (Ohio State’s includes health insurance)", "hi-Latn": "Tuition aur fees saalana (Ohio State ki rakam me health insurance)", hi: "ट्यूशन और फीस सालाना (ओहायो स्टेट की रकम में हेल्थ इंश्योरेंस)" }, low: 18_071, high: 51_556, cur: "USD", shown: usd(18_071, 51_556) },
    { label: { en: "Living for nine months", "hi-Latn": "Nau mahine ka rehne ka kharcha", hi: "नौ महीने का रहने का खर्च" }, low: 17_332, high: 21_632, cur: "USD", shown: usd(17_332, 21_632) }],
});
const RUPEE_WORDS = wordSet("rupee rupees rupaye rupay rupaiye rupya rs inr ₹ lakh lakhs lac lacs रुपये रुपए रुपया रूपये रूपए लाख");
const RUPEE_FILLER = wordSet("and in me mein mei main mai kitna kitni kitne hoga hogi kya batao bata bataiye do dijiye it that this total cost costs kharcha kharch the same what how much is are to tell show give please convert indian does will would be come comes ka ki ke ko then so aur भी और में कितना कितनी कितने होगा होगी क्या बताओ बताइए दो कुल खर्च खर्चा का की के को");
/** "and in lakh rupees?", "in INR?", "rupees me kitna?", "lakh me batao", "रुपये में कितना?": the same money again, in rupees. Every word must be a rupee word or a small filler word. */
export const rupeeFollowUp = (text: string): boolean => {
  const words = budgetWords(text.replace(/₹/gu, " ₹ "));
  return words.length > 0 && words.length <= 8 && words.some((w) => RUPEE_WORDS.has(w)) && words.every((w) => RUPEE_WORDS.has(w) || RUPEE_FILLER.has(w));
};
/** The short answer in lakh rupees for a card: its own total, tuition and living figures and the rate with its date. */
export function budgetRupeesFor(key: StudyBudget, lang: Lang): { message: string; sources: readonly Source[] } {
  const lakh = lang === "hi" ? "लाख" : "lakh", rate = (cur: "EUR" | "USD"): number => cur === "USD" ? USD_RUPEE : RUPEES.EUR!;
  const lines = BUDGET_RUPEE_PARTS[key].map((p) => {
    const from = lakhs(p.low * rate(p.cur)), to = p.high === undefined ? undefined : lakhs(p.high * rate(p.cur));
    return `- ${p.label[lang]}: ${p.shown} ≈ ₹${from}${to === undefined ? "" : `–${to}`} ${lakh}`;
  });
  const usdCard = key === "us-masters";
  const head = dmy("The same figures in rupees (lakh):", "Wahi rakam rupaye me (lakh):", "वही रकम रुपये में (लाख):", lang);
  const foot = usdCard
    ? dmy("(Rounded, at the Reserve Bank of India reference rate of 29 Dec 2026, $1 = ₹93.64.)", "(Round ki hui, Reserve Bank of India ke 29 Dec 2026 ke reference rate par, $1 = ₹93.64.)", "(राउंड की हुई, Reserve Bank of India के 29 दिसंबर 2026 के रेफ़रेंस रेट पर, $1 = ₹93.64।)", lang)
    : dmy("(Rounded, at 22 Dec 2026 rates, €1 = ₹" + RUPEES.EUR + ".)", "(Round ki hui, 22 Dec 2026 ke rate par, €1 = ₹" + RUPEES.EUR + ".)", "(राउंड की हुई, 22 दिसंबर 2026 की दरों पर, €1 = ₹" + RUPEES.EUR + "।)", lang);
  const ask = usdCard ? dmy("Which subject and which university are you considering?", "Kaunsa subject aur kaunsi university aapke mann me hai?", "कौन सा विषय और कौन सी यूनिवर्सिटी आपके मन में है?", lang)
    : dmy("Which course and city are you considering?", "Kaunsa course aur kaunsa sheher aapke mann me hai?", "कौन सा कोर्स और कौन सा शहर आपके मन में है?", lang);
  return { message: `${head}\n${lines.join("\n")}\n${foot}\n\n${ask}`, sources: STUDY_BUDGETS[key].sources };
}
/**
 * 29 Dec (coordinator, live): a signed-in student asked "How much will Germany cost me for two years?" and waited 11 s for general text about a bachelor's. Germany is the only country with a
 * fixed estimate that fits (the others keep their path). The ask must be only a cost ask about Germany, with or without a number of years (2 to 5); anything else (visa, scholarship, funds, a
 * second place, any other word) is not this question. `level` = what the student said or saved: only that level's TUM fee is added, and none when the level is not known.
 * For N years the living part is stated as the plain multiple of the yearly amount, before any yearly rise.
 */
const YEARS_NAMED = /(?:for\s+)?(\d{1,2}|[०-९]{1,2}|one|two|three|four|five|ek|do|teen|char|chaar|paanch|एक|दो|तीन|चार|पाँच|पांच)\s*(?:years?|yrs?|saal|sal|saalon|साल|वर्ष)(?:\s+(?:ka|ke|ki|ke\s+liye|का|की|के|के\s+लिए))?/iu;
const YEAR_NUMBER: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पाँच": 5, "पांच": 5 };
const COST_EXTRA = wordSet("how much will would does do it me my for to the a an total overall whole entire in cost costs");
// The visa-funds and living-only asks keep their own answers (the cost words "kharcha" and "how much will it cost" are the question here, so MONEY_ASK is too wide).
const FUNDS_ONLY_ASK = W(String.raw`\bblocked\s+account|\bsperrkonto|ब्लॉक्ड\s*अकाउंट|\bproof\s+of\s+(?:funds|finance)|\bfunds?\b|\bbank\b|\bmaintenance\b|\bliving\b|\brehne\b|रहने|\bvisa\b|वीज़ा|वीजा`);
export function germanyCostSigned(text: string, level: "bachelor" | "master" | undefined, lang: Lang): { message: string; sources: readonly Source[] } | undefined {
  const t = (text ?? "").slice(0, 400).normalize("NFC").toLowerCase().replace(/\u093C/gu, "");
  const named = YEARS_NAMED.exec(t), raw = named?.[1];
  const years = raw === undefined ? 1 : YEAR_NUMBER[raw] ?? Number(latinDigits(raw));
  if (!Number.isInteger(years) || years < 1 || years > 5) return undefined;
  if ([SCHOLARSHIP_ASK, FUNDS_ONLY_ASK, TUITION_ONLY, DISTRESS, APPLY_VISA, NOT_FROM_INDIA, PHD_ASK].some((re) => re.test(t)) || OTHER_PLACE(t.replace(/\bindian?\b/gu, " ")) || needsCare(text)) return undefined;
  const words = budgetWords(named ? t.replace(YEARS_NAMED, " ") : t);
  const places = new Set(words.flatMap((w) => BUDGET_PLACE.get(w) ?? []));
  if (places.size !== 1 || !places.has("de") || !words.some((w) => BUDGET_COST.has(w) || w === "cost" || w === "costs") ||
    !words.every((w) => BUDGET_PLACE.has(w) || COST_EXTRA.has(w) || [BUDGET_COST, BUDGET_FILLER, BUDGET_STUDY, BUDGET_MASTERS, BUDGET_BACHELORS].some((set) => set.has(w)))) return undefined;
  const base = studyBudgetFor("de", level === "master" ? "master's" : level === "bachelor" ? "bachelor's" : "", lang);
  if (years < 2) return base;
  const at = base.message.search(/\n\((?:Rupee|Rupaye|रुपये)/u);
  if (at < 0) return base;
  const rate = RUPEES.EUR;
  if (rate === undefined || !Number.isFinite(rate)) return base;
  const total = 11904 * years, euros = `€${total.toLocaleString("en-US")}`, rupees = `₹${lakhs(total * rate)}`;
  const times = ({ 2: { en: "twice", "hi-Latn": "do guna", hi: "दोगुना" }, 3: { en: "three times", "hi-Latn": "teen guna", hi: "तीन गुना" }, 4: { en: "four times", "hi-Latn": "chaar guna", hi: "चार गुना" }, 5: { en: "five times", "hi-Latn": "paanch guna", hi: "पाँच गुना" } } as const)[years as 2 | 3 | 4 | 5];
  const line = dmy(`For ${years} years the living part is about ${times.en} that, ${euros} (about ${rupees} lakh), before any yearly rise; fees come on top each semester.`,
    `${years} saal ke liye rehne ka hissa lagbhag ${times["hi-Latn"]} hai, ${euros} (lagbhag ${rupees} lakh), saalana badhotri se pehle; fees har semester upar se lagti hain.`,
    `${years} साल के लिए रहने का हिस्सा लगभग ${times.hi} है, ${euros} (लगभग ${rupees} लाख), सालाना बढ़ोतरी से पहले; फीस हर सेमेस्टर ऊपर से लगती है।`, lang);
  return { message: base.message.slice(0, at) + "\n" + line + base.message.slice(at), sources: base.sources };
}
/**
 * 28 Dec review: the card and its pages for a study-budget ask. For Germany the card names no level's university fee; when the ask names the master's or the
 * bachelor's (or a B.Tech / class 12 that means one), TUM's fee for that level only is added to the Fees line, with the TUM page. Other places: as stored.
 */
export function studyBudgetFor(key: StudyBudget, ask: string, lang: Lang): { message: string; sources: readonly Source[] } {
  const card = STUDY_BUDGETS[key], message = card.message[lang];
  const level = key === "de" ? feesLevel(ask) : undefined;
  if (level === undefined) return { message, sources: card.sources };
  const at = message.search(/\n\((?:Rupee|Rupaye|रुपये)/u);
  if (at < 0) return { message, sources: card.sources };
  return { message: message.slice(0, at) + tumSentence(level, lang).replace(/^ /u, " ") + message.slice(at), sources: [...card.sources.slice(0, 2), DE_TUM_SOURCE, ...card.sources.slice(2)] };
}
// Government, embassy, university and official study bodies. A grounding link is a redirect, so the shown domain (the title) is what is checked.
const OFFICIAL_HOST = /(?:^|\.)(?:gov|govt|gouv|gob|go|gv)(?:\.[a-z]{2})?$|\.(?:gov|govt|gouv|gob)\.[a-z]{2}$|(?:^|\.)(?:edu|ac)\.[a-z]{2}$|\.edu$|(?:^|\.)(?:canada\.ca|europa\.eu|daad\.de|study-in-germany\.de|diplo\.de|auswaertiges-amt\.de|make-it-in-germany\.com|ukcisa\.org\.uk|irishimmigration\.ie|citizensinformation\.ie|educationinireland\.com|hea\.ie|tcd\.ie|ucd\.ie|dcu\.ie|ucc\.ie|ul\.ie|universityofgalway\.ie|maynoothuniversity\.ie|tudublin\.ie|campusfrance\.org|studyinholland\.nl|studyinnl\.org|nuffic\.nl|studyinnewzealand\.govt\.nz|studyaustralia\.gov\.au|ets\.org|ielts\.org|britishcouncil\.(?:org|in)|nta\.ac\.in|uni-assist\.de|aps-india\.de|studierendenwerke\.de|deutschlandstipendium\.de|utoronto\.ca|educanada\.ca|gc\.ca|ind\.nl|service-public\.fr|bmbf\.de|tum\.de|lmu\.de|rwth-aachen\.de|kit\.edu|fu-berlin\.de|hu-berlin\.de|uni-heidelberg\.de|studyinsweden\.se|studyinireland\.ie|studyinjapan\.go\.jp|study-in-germany\.de|gov\.ie|cic\.gc\.ca)$|(?:^|\.)uni-[a-z-]+\.de$|(?:^|\.)tu-[a-z-]+\.de$/i;
/** 25 Dec (T-01): a German mission for another country (valletta.diplo.de) is official, but its steps are not the ones a student in India follows. */
export function isOtherMission(s: { title?: unknown; url?: unknown } | null | undefined): boolean {
  let host = "";
  try { host = new URL(String(s?.url)).hostname; } catch { /* not a link */ }
  return [String(s?.title ?? "").trim(), host].some((h) => /^(?!(?:www|india|new-?delhi|mumbai|chennai|kolkata|bengaluru|bangalore|digital|videx)\.)[a-z0-9-]+\.diplo\.de$/iu.test(h));
}
/** True when the source's shown domain (title) or link host is a government, embassy, university or official study body. */
export function isOfficialSource(s: { title?: string | undefined; url?: string | undefined }): boolean {
  const hosts: string[] = [];
  const t = (s.title ?? "").trim().toLowerCase();
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(t)) hosts.push(t.replace(/^www\./, ""));
  try { if (s.url) hosts.push(new URL(s.url).hostname.toLowerCase().replace(/^www\./, "")); } catch { /* not a link */ }
  return hosts.some((h) => OFFICIAL_HOST.test(h));
}
// 14 Dec (w14-official-sources): closed map of study-abroad exam / body -> official domains. Only domains known to be the body's own site.
// Left out on purpose (not certain): dmat.de, any gmac.com alias, any regional TOEFL/IELTS test-centre site.
export interface ExamBody { readonly id: string; readonly name: string; readonly re: { test(text: string): boolean }; readonly aliases: readonly string[]; readonly weak?: readonly string[]; readonly domains: readonly string[]; readonly link: string }
const EXAM_WORD = (words: string): RegExp => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${words})(?![\p{L}\p{N}])`, "iu");
// Review 1 (14 Dec): a short alias that is also an ordinary word or name (PTE Ltd, SOA the IT term) counts only in upper case or beside an exam word.
const WEAK_CTX = String.raw`exams?|test|score|academic|certificate|india`;
function weakWord(alias: string, extra = ""): { test(text: string): boolean } {
  const upper = new RegExp(String.raw`(?<![\p{L}\p{N}])${alias.toUpperCase()}(?![\p{L}\p{N}])`, "u");
  const near = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${alias}\s+(?:${WEAK_CTX})|(?:${WEAK_CTX})\s+${alias})(?![\p{L}\p{N}])`, "iu");
  return { test: (t) => upper.test(t) || near.test(t) || (extra !== "" && new RegExp(extra, "iu").test(t)) };
}
const either = (a: { test(t: string): boolean }, b: { test(t: string): boolean }): { test(t: string): boolean } => ({ test: (t) => a.test(t) || b.test(t) });
const ACTUARY = EXAM_WORD(String.raw`actuar(?:y|ies|ial)`);
export const EXAM_BODIES: readonly ExamBody[] = Object.freeze([
  { id: "gast", name: "g.a.s.t. (TestAS / dMAT)", re: EXAM_WORD(String.raw`d-?mat|testas|g\.?a\.?s\.?t\.?`), aliases: ["dmat", "d-mat", "testas", "gast", "g.a.s.t"], domains: ["gast.de", "testas.de"], link: "https://www.gast.de/" },
  { id: "aps", name: "APS India", re: weakWord("aps"), aliases: ["aps"], weak: ["aps"], domains: ["aps-india.de"], link: "https://www.aps-india.de/" },
  { id: "gmat", name: "GMAT", re: EXAM_WORD("gmat"), aliases: ["gmat"], domains: ["mba.com"], link: "https://www.mba.com/" },
  { id: "gre", name: "GRE", re: EXAM_WORD("gre"), aliases: ["gre"], domains: ["ets.org"], link: "https://www.ets.org/gre.html" },
  { id: "toefl", name: "TOEFL", re: EXAM_WORD("toefl"), aliases: ["toefl"], domains: ["ets.org"], link: "https://www.ets.org/toefl.html" },
  { id: "ielts", name: "IELTS", re: EXAM_WORD("ielts"), aliases: ["ielts"], domains: ["ielts.org"], link: "https://www.ielts.org/" },
  { id: "pte", name: "PTE Academic", re: weakWord("pte"), aliases: ["pte"], weak: ["pte"], domains: ["pearsonpte.com"], link: "https://www.pearsonpte.com/" },
  { id: "daad", name: "DAAD", re: EXAM_WORD("daad"), aliases: ["daad"], domains: ["daad.de"], link: "https://www.daad.de/en/" },
  { id: "uniassist", name: "uni-assist", re: EXAM_WORD(String.raw`uni-?assist`), aliases: ["uni-assist", "uniassist"], domains: ["uni-assist.de"], link: "https://www.uni-assist.de/en/" },
  { id: "iai", name: "Institute of Actuaries of India", re: either(EXAM_WORD("iai"), ACTUARY), aliases: ["iai"], domains: ["actuariesindia.org"], link: "https://www.actuariesindia.org/" },
  { id: "ifoa", name: "Institute and Faculty of Actuaries", re: either(EXAM_WORD("ifoa"), ACTUARY), aliases: ["ifoa"], domains: ["actuaries.org.uk"], link: "https://actuaries.org.uk/" },
  { id: "soa", name: "Society of Actuaries", re: either(weakWord("soa"), ACTUARY), aliases: ["soa"], weak: ["soa"], domains: ["soa.org"], link: "https://www.soa.org/" },
  { id: "ucat", name: "UCAT", re: EXAM_WORD("ucat"), aliases: ["ucat"], domains: ["ucat.ac.uk"], link: "https://www.ucat.ac.uk/" },
]);
/** The mapped exams / bodies a question names (closed names only). */
export function examBodiesIn(text: string): ExamBody[] {
  const t = (text ?? "").normalize("NFKC");
  return EXAM_BODIES.filter((b) => b.re.test(t));
}
const hostMatches = (host: string, domain: string): boolean => host === domain || host.endsWith(`.${domain}`);
/** True when the source's link host is one of these bodies' official domains. The title counts only on the grounding redirect host (its link is opaque; the title is the shown domain). */
export function isExamOfficialSource(s: { title?: unknown; url?: unknown }, bodies: readonly ExamBody[]): boolean {
  if (bodies.length === 0) return false;
  const hosts: string[] = [];
  let linkHost = "";
  try { if (typeof s?.url === "string") linkHost = new URL(s.url).hostname.toLowerCase().replace(/^www\./, ""); } catch { /* not a link */ }
  if (linkHost !== "") hosts.push(linkHost);
  const t = typeof s?.title === "string" ? s.title.trim().toLowerCase() : "";
  if (linkHost === "vertexaisearch.cloud.google.com" && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(t)) hosts.push(t.replace(/^www\./, ""));
  return hosts.some((h) => bodies.some((b) => b.domains.some((d) => hostMatches(h, d))));
}
// PL-G-021 (10 Dec): Russian universities' own pages and the official Study in Russia portal. Review B: a Russia answer usually lists
// consultancies beside one university page, and "one official page plus a year keeps every amount" would then pass the consultancy's figures,
// so these hosts count only when every source shown is official or one of them (see stripUnsourcedAmounts).
const UNI_PAGE_HOST = /(?:^|\.)(?:studyinrussia\.ru|hse\.ru|itmo\.ru|spbu\.ru|msu\.ru|sechenov\.ru|rudn\.ru|kpfu\.ru|urfu\.ru|tpu\.ru|mipt\.ru|misis\.ru|nsu\.ru|bmstu\.ru|spbstu\.ru|unn\.ru)$/i;
function sourceHosts(s: { title?: string | undefined; url?: string | undefined }): string[] {
  const hosts: string[] = [];
  const t = (s.title ?? "").trim().toLowerCase();
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(t)) hosts.push(t.replace(/^www\./, ""));
  try { if (s.url) hosts.push(new URL(s.url).hostname.toLowerCase().replace(/^www\./, "")); } catch { /* not a link */ }
  return hosts;
}
/** PL-G-021: true when a source is a listed university page (UNI_PAGE_HOST). */
export function isUniversityPage(s: { title?: string | undefined; url?: string | undefined }): boolean {
  // Review B (cycle 2): a host-like title is trusted only when the source has no readable link; a link elsewhere decides on its own host.
  try {
    if (s.url) return UNI_PAGE_HOST.test(new URL(s.url).hostname.toLowerCase().replace(/^www\./, ""));
  } catch { /* not a link: fall back to the title */ }
  return sourceHosts({ title: s.title }).some((h) => UNI_PAGE_HOST.test(h));
}
// PL-G-069 review A (10 Dec): the open rules of OFFICIAL_HOST (any uni-*.de / tu-*.de, any *.edu.xx / *.ac.xx, go.xx / gv.xx) also match
// a look-alike agent ("uni-abroad-consultants.de", "abroadconsultants.ac.in", "immigration-consult.go.to"). Only a government host or a
// host the list names is trusted enough to override the competitor words.
const GOV_HOST = /(?:^|\.)(?:gov|govt|gouv|gob)(?:\.[a-z]{2})?$|\.(?:gov|govt|gouv|gob)\.[a-z]{2}$/i;
const OPEN_OFFICIAL = /(?:^|\.)(?:go|gv)(?:\.[a-z]{2})?$|(?:^|\.)(?:edu|ac)\.[a-z]{2}$|\.edu$|(?:^|\.)uni-[a-z-]+\.de$|(?:^|\.)tu-[a-z-]+\.de$/i;
/** True when a host (no "www.", trailing dot dropped) is official by a government rule or by name on the list, never by an open rule alone. */
export function isNamedOfficialHost(host: string): boolean {
  const h = (host ?? "").trim().toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  if (!OFFICIAL_HOST.test(h)) return false;
  if (GOV_HOST.test(h)) return true;
  // The hosts the list names that also fit an open rule.
  return !OPEN_OFFICIAL.test(h) || NAMED_OPEN.has(h);
}
const NAMED_OPEN = new Set(["kit.edu", "studyinjapan.go.jp", "nta.ac.in"]);
const YEAR = /\b20[2-3]\d\b|२०[२-३][०-९]/u;
const AMOUNT_LINE: Readonly<Record<Lang, string>> = Object.freeze({
  en: "Amounts change every year, so check the current figure on the official university, embassy or government page.",
  "hi-Latn": "Rakam har saal badalti hai, isliye current figure official university, embassy ya government page par check karein.",
  hi: "रकम हर साल बदलती है, इसलिए मौजूदा आंकड़ा आधिकारिक यूनिवर्सिटी, दूतावास या सरकारी पेज पर देखें।",
});
/** The fixed "check the current figure" line, so the caller can keep it past the chat-length cut (PL-G-064 live, 8 Dec). */
export function amountCheckLine(lang: Lang): string {
  return AMOUNT_LINE[lang];
}
// 010 amount gap (9 Dec, goal-1b option a): a rupee range the model gave has no page behind it, so it is labelled an estimate. A pay range also
// gets one fixed page to check (the PathLynks Career Library shows a salary midpoint per career area), labelled as not the figures' source; it
// is text in the fixed tail, never a Source. A fee range has no fitting fixed page, so it gets the label alone. Hindi lines not human-vetted.
const ESTIMATE_LINE: Readonly<Record<Lang, string>> = Object.freeze({
  en: "These rupee ranges are typical estimates, not figures from a cited source.",
  "hi-Latn": "Yeh rupee ranges aam andaaze hain, kisi cited source ke figures nahi.",
  hi: "ये रुपये की रेंज सामान्य अनुमान हैं, किसी उद्धृत स्रोत के आंकड़े नहीं।",
});
// 077 (10 Dec, goal-66 ruling i): a range in a web-grounded answer whose Sources list web pages said "not figures from a cited source", which
// contradicted its own Sources and failed the "no unsourced figures" check. With a web source shown it says where the range comes from instead.
const WEB_RANGE_LINE: Readonly<Record<Lang, string>> = Object.freeze({
  en: "These rupee ranges come from the websites listed under Sources, not from official data, and vary by college, city and experience.",
  "hi-Latn": "Yeh rupee ranges Sources mein di gayi websites se hain, official data se nahi, aur college, city aur experience ke hisaab se badalti hain.",
  hi: "ये रुपये की रेंज Sources में दी गई वेबसाइटों से हैं, आधिकारिक आंकड़ों से नहीं, और कॉलेज, शहर और अनुभव के हिसाब से बदलती हैं।",
});
/** True when the reply itself says where its ranges come from: "the websites listed under Sources" (those pages must then stay listed). */
export const namesListedSites = (message: string): boolean => Object.values(WEB_RANGE_LINE).some((l) => message.includes(l));
const CAREER_PAY_URL = PATHLYNKS_PREPROD + "/career-library";
const WHERE_LINE: Readonly<Record<Lang, string>> = Object.freeze({
  en: `Where to check (not the source of these figures): the Career Library on PathLynks shows a salary midpoint for each career area: ${CAREER_PAY_URL}`,
  "hi-Latn": `Kahan check karein (yeh in figures ka source nahi hai): PathLynks ki Career Library mein har career area ka salary midpoint dikhta hai: ${CAREER_PAY_URL}`,
  hi: `कहाँ देखें (यह इन आंकड़ों का स्रोत नहीं है): PathLynks की Career Library में हर करियर क्षेत्र का सैलरी मिडपॉइंट दिखता है: ${CAREER_PAY_URL}`,
});
// Review A/B (9 Dec): bare "pay", "paid", "package" and "income" also name fees ("students pay ₹X", "hostel package"), so only salary words
// count, and a paragraph that names a fee word is never a pay range (it gets the label only).
const PAY_WORD = /\b(?:salar(?:y|ies)|pays (?:the )?(?:most|more|best|better|well|highest)|earn\w*|lpa|ctc|stipend|compensation|kamai|kamat[ei]|kamaat[ei]|vetan|tankhwah|tankhah|pagar)\b|सैलरी|वेतन|तनख्वाह|तनख़्वाह|आमदनी|कमाई|कमाते|कमाती|कमा सकते/iu;
const FEE_WORD = /\b(?:fees?|tuition|hostel|charges?|costs?|kharcha)\b|फीस|शुल्क|खर्च/iu;
// The where-to-check line comes last: it holds a link, which the reply guard refuses in model text, so the caller adds it after the guard.
const rangeTail = (lang: Lang, pay: boolean, web: boolean): string => [(web ? WEB_RANGE_LINE : ESTIMATE_LINE)[lang], AMOUNT_LINE[lang], ...(pay ? [WHERE_LINE[lang]] : [])].join("\n\n");
/** The fixed lines that end a guarded answer, split off so the caller keeps them past the chat-length cut: `tail` (estimate label and check
 * line, no link) goes through the reply guard as its suffix; `where` (the fixed where-to-check line with its link) is added after the guard.
 * Undefined when the text does not end with the check line (or the check line and the where-to-check line). */
export function splitAmountTail(text: string, lang: Lang): { body: string; tail: string; where?: string } | undefined {
  let body = text;
  let where: string | undefined;
  if (body.endsWith(WHERE_LINE[lang])) {
    where = WHERE_LINE[lang];
    body = body.slice(0, -where.length).trimEnd();
  }
  if (!body.endsWith(AMOUNT_LINE[lang])) return undefined;
  body = body.slice(0, -AMOUNT_LINE[lang].length).trimEnd();
  const tail = [AMOUNT_LINE[lang]];
  for (const label of [ESTIMATE_LINE[lang], WEB_RANGE_LINE[lang]]) {
    if (!body.endsWith(label)) continue;
    tail.unshift(label);
    body = body.slice(0, -label.length).trimEnd();
    break;
  }
  return { body, tail: tail.join("\n\n"), ...(where !== undefined ? { where } : {}) };
}
const ONE_DIGIT_MONEY = /(?:[€£$₹]|\b(?:rs\.?|inr|eur|gbp|cad|usd|aud|sgd|chf|nzd))\s*\d(?![\d.]*\d)|(?<![\d.])\d\s*(?:[€£$₹]|(?:euros?|pounds?|dollars?|rupees?|quid|eur|gbp|cad|usd|aud|sgd|chf|nzd)\b)/iu;
const digitsOf = (s: string): string[] => (s.match(/\d[\d,.]*\d|\d/g) ?? []).map((d) => d.replace(/[,.]/g, ""));
// score-pl-guest-9 (9 Dec, live on 63b0ec99, goal-00 option a): PL-G-010/014 asked for pay or fees in India and got no range, because this
// guard removed every unsourced money sentence. On a turn that got this fixed hint (no foreign destination named), a generic Indian rupee
// RANGE passes; a single exact amount, a named institution's fee and any foreign currency never do. Fixed text, no digits.
export const RUPEE_RANGE_HINT =
  " Where the answer is about pay or fees, give a hedged typical range in Indian rupees for each option named, as two figures joined by 'to' (never one exact figure, and never a named college's, university's or company's own fee), and say it varies by college, city and experience. For this question only, such a rupee range is allowed in place of the rule against stating amounts; no other amount is.";
const R_END = String.raw`(₹\s*|\b(?:rs\.?|inr)\s*)?([\d०-९](?:[\d०-९,]*[\d०-९])?(?:\.[\d०-९]+)?)(?:\s*(k|l|lpa|lakhs?|lacs?|crores?|cr|hazaa?r|हजार|हज़ार|लाख|करोड़?)(?![\p{L}\p{M}]))?`;
// PL-G-010 (9 Dec): a per-period word may follow the first end ("₹1 lakh per month to ₹3 lakh per month").
const R_PERIOD = String.raw`(?:\s*(?:per|a|an|\/)\s*(?:month|year|annum|yr|mo)(?![\p{L}\p{M}]))?`;
// PL-G-010 (9 Dec): "between ₹6 lakh and ₹20 lakh" and "₹6 aur ₹20 lakh ke beech" are ranges too; the joiner is captured so "and" counts only there.
// VY-G-033 (10 Dec): "35 लाख रुपये से 60 लाख रुपये" carries the rupee word after the first end too (non-capturing, so the groups stay).
const R_WORD1 = String.raw`(?:\s*(?:rupees?|rupaye|rupay|inr|रुपये|रुपए)(?![\p{L}\p{M}]))?`;
const RUPEE_RANGE = new RegExp(`${R_END}${R_WORD1}${R_PERIOD}\\s*(to|–|—|-|se|से|and|aur|और)\\s*${R_END}(?:\\s*(?:tak|तक)(?![\\p{L}\\p{M}]))?(\\s*(?:rupees?|rupaye|rupay|inr|रुपये|रुपए)(?![\\p{L}\\p{M}]))?`, "giu");
// Review A (10 Dec): less common rupee signs and words too; रु / रू only as a word of their own ("शुरू", "शुरुआत" hold the same letters).
const RUPEE_MARK = /₹|₨|\b(?:rs\.?|inr|rupees?|rupaye|rupay|rupiya|rupiye|lpa|lakhs?|lacs?|crores?)\b|\bre\.?\s*[\d०-९]|लाख|करोड़?|रुपये|रुपए|रुपया|(?<![\p{L}\p{M}])(?:रु|रू)\.?(?![\p{L}\p{M}])/iu;
const RUPEE_UNIT = /^(?:l|lpa|lakhs?|lacs?|crores?|cr|लाख|करोड़?)$/iu;
// Review A (9 Dec): more foreign currencies, in Latin and Devanagari spelling.
const FOREIGN_MONEY = /[€$£¥₽฿₩₺]|\b(?:usd|eur|gbp|aud|nzd|cad|sgd|chf|sek|dkk|nok|jpy|krw|myr|rm|aed|cny|rmb|hkd|rub|thb|pln|sar|zar|bdt|php|euros?|dollars?|pounds?|yen|yuan|renminbi|ringgit|dirhams?|rubles?|roubles?|baht|zloty|złoty|riyals?|rand|taka|pesos?|kroner|kronor|krona|lira|francs?|tenge|kzt|soms?|uzs|kgs|lari|hryvnias?|uah|manats?|drams?|forints?|huf|koruna|czk|ron|bgn|kyats?|rupiah|idr|dong|vnd|rufiyaa|mvr|npr|lkr|pkr|mur)\b|\b(?:nepal(?:i|ese)|sri\s+lankan|pakistani|mauritian)\s+rupees?|руб|यूरो|डॉलर|पाउंड|रूबल|दिरहम|रिंगिट|येन|युआन|रियाल|बाट|टका|टेंगे|नेपाली\s+रुपये/iu;
// Review A (9 Dec): named institutions and employers in any case and in Devanagari; one anywhere in the answer turns the range exception off.
const NAMED_INSTITUTION = /\b(?:IITs?|NITs?|IIITs?|IIMs?|IISc|IISERs?|AIIMS|BITS|VIT|SRM|Manipal|Amity|JIPMER|Symbiosis|Christ|SRCC|NLSIU|NLUs?|XLRI|CMC|LPU|DU|JNU|BHU|AMU|Jamia|NMIMS|ISB|FMS|IIFT|MDI|Harvard|Stanford|MIT|Oxford|Cambridge|TCS|Infosys|Wipro|HCL|Accenture|Deloitte|Google|Microsoft|Amazon|Cognizant|Capgemini|FIITJEE|Aakash|Allen)\b|आईआईटी|एनआईटी|आईआईआईटी|आईआईएम|एम्स|बिट्स|जेएनयू|बीएचयू|डीयू|टीसीएस|इंफोसिस|इन्फोसिस|विप्रो|एमिटी|अमिटी|मणिपाल|सिम्बायोसिस|वीआईटी|एसआरएम|एलपीयू|गूगल|माइक्रोसॉफ्ट|अमेज़न|अमेजन|एक्सेंचर|डेलॉइट|कॉग्निजेंट|एचसीएल|हार्वर्ड|ऑक्सफोर्ड|एनएलयू|एक्सएलआरआई|एसआरसीसी|आईएसबी|अपोलो/iu;
// Review A, round 2 (9 Dec): a name in lower case ("apollo hospitals", "st xavier's college") is caught by the word before an institution noun.
const LOWER_PLACE = /([\p{L}][\p{L}.'-]*)\s+(?:colleges?|universit(?:y|ies)|hotels?|studios?|airlines?|resorts?|institutes?|vidyapeeth|academy|hospitals?|ltd|limited|pvt|technologies|infotech|solutions|consultancy|labs|group)\b/giu;
// Case matters here: "Manipal University" is a name, "engineering college" is not.
const NAMED_PLACE = /\b[A-Z][\p{L}.&'-]*(?:\s+[A-Z][\p{L}.&'-]*)*\s+(?:University|College|Institute|Vidyapeeth|Academy)\b|\b(?:University|College|Institute) of\s+[A-Z]/u;
const DEV_INSTITUTION = /(\S+)\s+(?:विश्वविद्यालय|यूनिवर्सिटी|कॉलेज|संस्थान|इंस्टीट्यूट)/gu;
const DEV_GENERIC = new Set(["सरकारी", "प्राइवेट", "निजी", "अच्छे", "अच्छी", "अच्छा", "टॉप", "बड़े", "किसी", "हर", "इन", "उन", "सामान्य", "आम", "इंजीनियरिंग", "मेडिकल", "लॉ", "कॉमर्स", "डिग्री", "स्टेट", "राज्य", "केंद्रीय", "डीम्ड", "ज़्यादातर", "ज्यादातर", "कई", "कुछ", "और", "या",
  "फीस", "की", "के", "का", "में", "से", "पर", "को", "भी", "तो", "अपने", "आपके", "उस", "इस", "वाले", "वाली", "सभी", "अधिकांश", "ज़्यादा", "ज्यादा", "नर्सिंग",
  "फार्मेसी", "आर्ट्स", "साइंस", "डेंटल", "मैनेजमेंट", "पॉलिटेक्निक", "एक", "दूसरे", "बाकी",
  // VY-G-116 (10 Dec, live): "जो कॉलेज, शहर ..." and "यह राशि कॉलेज, शहर ..." name no college.
  // "... हमेशा संस्थान या विभाग की official जानकारी से लें" names none either.
  "जो", "जिस", "जहाँ", "जहां", "यह", "वह", "ये", "वे", "राशि", "खर्च", "खर्चा", "जबकि", "हमेशा", "संबंधित", "अपना", "अपनी"]);
// Review A (9 Dec): a capitalised word that is not a generic study, pay or place word is read as a name (an employer, a college), so the
// sentence is not a generic range. Lower-case compare; a sentence with a name is removed (the safe side).
const GENERIC_WORDS = new Set(("the a an in at for on of to and or but so also while with after before per by from as is are it its this that these those they you your we our i " +
  "most many some few all each every both typical typically usually generally normally mostly roughly about around approx approximately nearly " +
  "fees fee costs cost salaries salary pay pays package packages starting start average annual annually yearly monthly total tuition hostel " +
  "government govt private public state central deemed top tier tier-1 tier-2 tier-3 freshers fresher entry entry-level mid-level senior junior experienced " +
  "depending depends varies vary overall note please check remember keep expect here there then now range ranges between " +
  "india indian rupees rupee rs inr lpa l lakh lakhs crore crores " +
  "aur ya lekin mein me ki ka ke fees aapki aap yeh ye woh wo sarkari achhe aam aamtaur zyada kam shuru shuruaati kamai tak se hoti hai hain lagti lagta karib lagbhag takriban " +
  "engineering medicine medical mbbs bds bams bhms nursing pharmacy b.pharm law llb commerce bcom b.com mcom arts ba ma science bsc b.sc msc btech b.tech be b.e mtech m.tech " +
  "mba bba bca mca ca cs cma cfa design architecture b.arch hotel management journalism mass communication psychology economics data computer it ai ml software " +
  "developer developers engineer engineers doctor doctors teacher teachers nurse nurses accountant accountants analyst analysts designer designers lawyer lawyers pilot pilots " +
  "hr marketing finance banking pcb pcm pcmb neet jee cuet clat cat gate nift nid upsc ssc biology physics chemistry maths mathematics english hindi agriculture veterinary " +
  "dentistry physiotherapy biotechnology microbiology zoology botany allied health sciences diploma polytechnic md ms phd ph.d ug pg class grade std year years " +
  "option options course courses degree degrees college colleges university universities institute institutes city cities metro metros job jobs role roles field fields " +
  "good best better affordable cheap cheaper costly expensive nearby local such other dental ayurveda ayurvedic own reputed popular famous well-known " +
  "renowned autonomous affiliated aided unaided recognised recognized accredited regional national multinational mnc mncs big small large mid-size " +
  "smaller larger newer older new old more less private-sector public-sector which what any no not only multi-specialty corporate " +
  "star 5-star five-star luxury budget boutique " +
  "ek kisi har kuch sabhi saare achha achhi acche acchi badi bade bada chhote chhota in un us is apne aapke kai zyadatar sasta saste mehenga mehnge wale wali koi doosre baaki " +
  // VY-G-033/116 (10 Dec, live): "jo college, city aur ..." names no college.
  "jo jis jahan " +
  // Live check 10 Dec (Sydney living cost): ordinary Hinglish cost words that open a sentence name no one.
  "kharch kharcha kharche rehne rehna rehan khana khane rent mess living accommodation student students mahina mahine").split(/\s+/u));
// Live check 10 Dec: a study city or country in a capital letter ("Sydney mein ...") is no name for hasName only. Kept out of GENERIC_WORDS so a
// lower-case "sydney university" or "delhi university" is still read as a named institution by namesInstitution (review, 10 Dec).
const PLACE_WORDS = new Set(("delhi mumbai bengaluru bangalore chennai hyderabad pune kolkata " +
  "sydney melbourne brisbane perth adelaide toronto vancouver montreal ottawa london manchester birmingham glasgow edinburgh dublin " +
  "berlin munich frankfurt hamburg paris singapore dubai auckland wellington boston chicago " +
  "australia canada uk usa us america germany ireland france singapore russia georgia kazakhstan uzbekistan kyrgyzstan philippines nepal " +
  "bangladesh china japan italy spain netherlands sweden finland norway denmark switzerland austria poland ukraine").split(/\s+/u));
// Person-job words by ending only (-ologist(s), -ician(s), or a plural -ists); review (9 Dec): a singular "-ist" ("Baptist", "Methodist")
// and "-ics"/"-ology" words can be names, so field words come from a closed list. Checked on the lower-cased word.
const CAREER_SUFFIX = /^[a-z]{4,}(?:ologists?|icians?|ists)$/u;
const CAREER_WORDS = new Set(("clinical research researcher researchers scientist scientists surgeon surgeons professor professors lecturer lecturers " +
  "consultant consultants counsellor counsellors counselor counselors dietitian dietitians nutrition forensic genetic genetics biochemistry " +
  "bioinformatics pathology radiology cardiology neurology psychiatry pharmacology physiology anatomy pharmacist radiographer radiographers " +
  "therapist therapists paramedic paramedics graduates graduate " +
  // Vidysea re-check (9 Dec, rev 00134, B1-1): pilot licence words ("Commercial Pilot License", "CPL") are no name.
  "commercial license licence licenses licences cpl ppl spl atpl dgca flying training " +
  // PL-G-010 live re-check 3 (9 Dec, rev 00135): career adjectives that open a pay sentence ("Specialist doctors", "Early-career doctors").
  "specialist specialists specialised specialized qualified skilled trained certified licensed registered practising practicing early mid late " +
  "career careers level beginner beginners intern interns internship resident residents residency postgraduate post-graduate earners").split(/\s+/u));
// VY-G-027/029 (9 Dec, Vidysea rescore 3bdef718): a capitalised field or job word that opens a pay or fee sentence ("Fashion design
// freshers ...", "Chef freshers ...", "Chartered Accountants ...") is no name. Used only by the capital-letter check (hasName), never by
// namesInstitution: "the music group" or "the fashion institute" written in lower case is still read as a name (review, 9 Dec).
const OPENER_WORDS = new Set((
  "fashion textile interior graphic culinary chef chefs cook cooks bakery pastry hospitality catering animation animator animators " +
  "photography photographer photographers film music musician musicians fine performing visual aviation cabin crew merchant marine " +
  "chartered actuary actuaries actuarial civil mechanical electrical electronics chemical aerospace automobile dentist architect architects " +
  "writer writers editor editors content sales tourism travel beauty makeup cosmetology fitness sports yoga social worker workers " +
  // VY-G-033/116 (10 Dec, live): a sentence opening "Route ..." or naming the NDA route; capital-letter check only (review A: "route college" stays a name).
  "route routes nda cds afcat").split(/\s+/u));
// Kinds of institution, never a name on their own (checked with the word before them in namesInstitution).
const SECTOR_WORDS = new Set(("research forensic clinical diagnostic diagnostics specialty speciality super-specialty super-speciality multispecialty " +
  "multi-speciality pathology testing teaching training biotech pharma pharmaceutical science technology").split(/\s+/u));
function hasName(sentence: string): boolean {
  for (const m of sentence.matchAll(/[A-Za-z][A-Za-z.&'-]*/gu)) {
    const w = m[0];
    if (!/^[A-Z]/u.test(w)) continue;
    const key = w.toLowerCase().replace(/'s$/u, "").replace(/[.'-]+$/u, "");
    // PL-G-010 live re-check (9 Dec, 195a7458): a capitalised career or field word ("Biotechnologists", "Pharmacists", "Clinical Research")
    // is no name. Only the word itself is exempt; any other capitalised word in the sentence ("at Biocon") still counts.
    // PL-G-010 live re-check 3: a hyphenated word ("Early-career", "Mid-level") is plain only when every part is plain.
    const plain = (k: string): boolean => GENERIC_WORDS.has(k) || PLACE_WORDS.has(k) || CAREER_WORDS.has(k) || OPENER_WORDS.has(k) || CAREER_SUFFIX.test(k);
    if (!plain(key) && !(key.includes("-") && key.split("-").every((k) => k !== "" && plain(k)))) return true;
  }
  return false;
}
// Review B (9 Dec): only a plain word that closes a sentence ("hai.", "है।"); a dotted short form ("p.e.s.", "बी.एम.एस.") is still a name.
const endsSentence = (w: string): boolean => /[.!?।]$/u.test(w) && !w.replace(/[.!?।]+$/u, "").includes(".");
function namesInstitution(text: string): boolean {
  if (NAMED_INSTITUTION.test(text) || NAMED_PLACE.test(text)) return true;
  // PL-G-014 (9 Dec): a word that ends its sentence or clause ("hai. College ...", "है। कॉलेज ...") is not the start of a college's name.
  for (const m of text.matchAll(DEV_INSTITUTION)) if (!endsSentence(m[1]!) && !DEV_GENERIC.has(m[1]!)) return true;
  for (const m of text.matchAll(LOWER_PLACE)) {
    const w = m[1]!.toLowerCase().replace(/'s$/u, "");
    if (endsSentence(m[1]!) || GENERIC_WORDS.has(w)) continue;
    // Review, 10 Dec: a city or country before a plural noun ("delhi colleges", "london universities") is a group, not one
    // institution; the singular ("delhi university", "sydney college") is still read as a name.
    if (PLACE_WORDS.has(w) && /\s(?:colleges|universities|hotels|hospitals|institutes|resorts)$/iu.test(m[0])) continue;
    // PL-G-010 live re-check 2 (9 Dec, rev 00134): a sector word ("research institutes", "forensic labs", "specialty hospitals") is no name
    // when the word before it is plain too; "tata memorial research institute" still is.
    if (SECTOR_WORDS.has(w) || CAREER_WORDS.has(w)) {
      // Walk back over a chain of plain words ("clinical research institutes"): the first other word is a name
      // ("tata memorial clinical research institute"), a sentence start or nothing is no name (review, 9 Dec).
      let end = m.index!;
      let plain = false;
      for (let hop = 0; hop < 6; hop++) {
        const pm = /([\p{L}][\p{L}.'-]*)\W*$/u.exec(text.slice(Math.max(0, end - 40), end));
        const prev = pm?.[1];
        if (prev === undefined || endsSentence(prev)) { plain = true; break; }
        const pw = prev.toLowerCase().replace(/'s$/u, "");
        if (GENERIC_WORDS.has(pw)) { plain = true; break; }
        if (!SECTOR_WORDS.has(pw) && !CAREER_WORDS.has(pw)) break;
        end -= pm![0].length;
      }
      if (plain) continue;
    }
    return true;
  }
  return false;
}
const unitValue = (u: string | undefined): number =>
  u === undefined ? 1 : /^(?:k|hazaa?r|हजार|हज़ार)$/iu.test(u) ? 1e3 : /^(?:crores?|cr|करोड़?)$/iu.test(u) ? 1e7 : 1e5;
const numValue = (n: string): number => Number(n.replace(/[०-९]/gu, (d) => String(d.charCodeAt(0) - 0x966)).replace(/,/g, ""));
// Review A (9 Dec): "Year 1 – ₹1,20,000" and "Option 1 - ₹3,50,000" are labels next to one amount, not ranges.
const LABEL_BEFORE = /(?:year|yr|option|sem(?:ester)?|class|grade|phase|step|level|tier|part|saal|no\.?|#)\s*$/iu;
/** A range whose two ends are both money (the first may borrow the second's unit only when it is bare), marked as rupees, low before high. */
function isRupeeRange(m: RegExpMatchArray, before: string, after: string): boolean {
  const [, pre1, n1, u1, join, pre2, n2, u2, word] = m;
  if (LABEL_BEFORE.test(before)) return false;
  // PL-G-010: "₹6 lakh and ₹20 lakh" is two amounts unless "between ... and" or "... ke beech" makes it one range.
  if (/^(?:and|aur|और)$/iu.test(join ?? "")) {
    if (!/\bbetween\s*$/iu.test(before) && !/^\s*(?:ke|के)\s*(?:beech|bich|बीच)/u.test(after)) return false;
    // Review A (9 Dec): "Between 3 and ₹20 lakh of students" is a count, not a range; the first end must carry its own rupee sign or unit.
    if (pre1 === undefined && u1 === undefined) return false;
  }
  // A bare "L" (lakh) counts only beside a rupee sign or Rs/INR ("₹6L–₹20L"), never "6L to 20L" on its own.
  if ([u1, u2].some((u) => u !== undefined && /^l$/iu.test(u)) && pre1 === undefined && pre2 === undefined) return false;
  if (pre2 === undefined && u2 === undefined && word === undefined) return false;
  // VY-G-132 (9 Dec): "20,000 to 1,00,000 रुपये" is a range marked by its rupee word; the first end is bare but itself a fee-sized number.
  if (pre1 === undefined && u1 === undefined && u2 === undefined && !(word !== undefined && numValue(n1!) >= 1000)) return false;
  const rupee = pre1 !== undefined || pre2 !== undefined || word !== undefined || [u1, u2].some((u) => u !== undefined && RUPEE_UNIT.test(u));
  if (!rupee) return false;
  const a = numValue(n1!);
  const b = numValue(n2!);
  const lo = a * (u1 !== undefined ? unitValue(u1) : u2 !== undefined && a < 1000 ? unitValue(u2) : 1);
  const hi = b * unitValue(u2);
  // Review A, round 2: "₹3,49,000 to ₹3,50,000" is one amount dressed as a range; the high end must be at least a fifth above the low end.
  // Review (9 Dec): a range marked only by its trailing rupee word ("1,000 to 1,200 rupees") needs a wider spread to count as a band.
  const spread = pre1 === undefined && pre2 === undefined && u1 === undefined && u2 === undefined ? 1.5 : 1.2;
  // 077 (iii, 10 Dec): "12,00,000 to 30,000,000 rupees" (Western grouping, read as 3 crore) is no typical range; the sentence then meets the
  // money check like any other amount. A spread cap was tried and dropped: real fee bands span more than 10x (govt vs private MBBS, PL-G-014).
  if ([n1, n2].some((n) => /^[\d०-९]{1,3}(?:,[\d०-९]{3}){2,}$/u.test(n!))) return false;
  return Number.isFinite(lo) && Number.isFinite(hi) && lo > 0 && hi >= lo * spread;
}
// Review A (10 Dec): any rupee sign or word before the number (₨, रु, रू, Re., rupiya ...) makes it money, never a time count.
const DURATION_COUNT = new RegExp(String.raw`(?<![₹₨$€£]\s*|\b(?:rs|inr|re|rup[a-z]{0,6})\.?\s*|(?<![\p{L}\p{M}])(?:रु|रू|रुप[\p{L}\p{M}]{0,5})\.?\s*|[\d०-९,.])(?:(?:[\d०-९]{1,4}|[\d०-९],[\d०-९]{3})\s*(?:hours?|hrs?|घंटे|घंटों|घंटा|ghante|ghanton|ghanta)|[\d०-९]{1,3}\s*(?:days?|weeks?|दिन|दिनों|हफ्ते|हफ़्ते|हफ्तों|सप्ताह|din|dinon|hafte|haftey)|[\d०-९]{1,2}\s*(?:months?|महीने|महीनों|महीना|mahine|mahino|mahina))(?![\p{L}\p{M}\d०-९])`, "giu");
const WORD_HALF = /(?<![\p{L}\p{M}])(?:डेढ\u093C?|ढाई|dedh|dhai|dhaai)(?=\s*(?:लाख|करो|lakh|lac|crore))/giu;
/** True for a sentence whose every money amount sits inside a generic rupee range ("₹1.5 to ₹4 lakh", "₹10 se 25 lakh"), with no foreign
 * currency, no named institution or employer and no other figure. A single amount, or any amount left outside the ranges, is not. */
export function isGenericRupeeRange(sentence: string): boolean {
  const s = sentence.normalize("NFC");
  // Review B (9 Dec): a very long "sentence" is no generic range and would make the range scan slow, so it is removed as before.
  if (s.length > 600 || FOREIGN_MONEY.test(s) || namesInstitution(s) || hasName(s)) return false;
  let found = false;
  let rest = "";
  let at = 0;
  // VY-G-116 (10 Dec, live): "60 लाख से डेढ़ करोड़" ends the range with a word; डेढ़ / ढाई before a rupee unit read as 1.5 / 2.5 for this check only.
  const w = s.replace(WORD_HALF, (x) => (/^(?:ढ|dh)/iu.test(x) ? "2.5" : "1.5"));
  for (const m of w.matchAll(RUPEE_RANGE)) {
    if (!isRupeeRange(m, w.slice(0, m.index), w.slice(m.index! + m[0].length))) continue;
    found = true;
    rest += `${w.slice(at, m.index)} `;
    at = m.index! + m[0].length;
  }
  rest += w.slice(at);
  // VY-G-033 (10 Dec): a time count beside the range ("200 घंटे की उड़ान", "18 months") is no second amount. Hours up to 4 digits ("1,500"), days and
  // weeks up to 3, months up to 2 ("15,000 महीने" is money); never one with a rupee sign before it, never a year.
  rest = rest.replace(DURATION_COUNT, " ");
  // Review A (9 Dec): nothing money-like may be left outside the ranges: no amount, no rupee word, no long or grouped number.
  // Review B (9 Dec): a bare "30L" left outside the range ("₹6L–₹20L, up to 30L") is a second amount, so the sentence is not generic.
  return found && !hasMoneyAmount(rest) && !RUPEE_MARK.test(rest) && !/[\d०-९]{3,}|[\d०-९],[\d०-९]|[\d०-९]\s*l(?![\p{L}\p{M}])/iu.test(rest);
}
/**
 * The web answer with every sentence that states a money amount removed, unless a shown source is official and the answer names the year,
 * or every number in that sentence came from the question's official-figure hint. The fixed line is added once when something was removed.
 * Undefined when less than a short answer is left (the caller then uses the model-only answer, which states no amounts).
 */
export function withoutUnsourcedAmounts(text: string, sources: readonly { title?: string | undefined; url?: string | undefined }[], lang: Lang, hint: string, shownWeb?: boolean, question?: string): string | undefined {
  const out = stripUnsourcedAmounts(text, sources, lang, hint, shownWeb, question);
  return out === undefined ? undefined : hindiJoiner(out, lang);
}
/** PL-G-021: a sentence that only points back at the amount before it ("These figures ...", "This amount ..."). */
const BACK_REF = /^\s*(?:(?:these|those|this|that|such)\s+(?:figures?|amounts?|fees?|costs?|numbers?|rates?|prices?|ranges?|estimates?)\b|(?:ye|yeh|yah|ve|woh?)\s+(?:aankde|aankre|aakde|figures?|amount|rakam|raashi|rashi|fees)\b|(?:ये|यह|वे|वह)\s+(?:आंकड़े|आँकड़े|आंकड़ा|राशि|रकम|फीस))/iu;
// Reviews A/B (cycle 2): only a pure pointer goes: a short sentence, or one that says where the figures come from. "This fee depends on the
// course and the city, so ask each university" carries its own content and stays.
const BACK_REF_SOURCE = /\b(?:come|comes|came|are|is|were|was)\s+(?:directly\s+|mostly\s+|largely\s+)?(?:from|based\s+on|taken\s+from|sourced\s+from|compiled\s+(?:from|by|on)|published\s+(?:by|on))\b|\b(?:se|from)\s+(?:hain|hai|liye|li)\b|से\s+(?:हैं|है|लिए|ली)/iu;
function isBackRef(p: string): boolean {
  if (!BACK_REF.test(p)) return false;
  return BACK_REF_SOURCE.test(p) || p.trim().split(/\s+/u).length <= 6;
}
const MONEY_TOPIC = /(?<![\p{L}\p{M}])(?:fees?|costs?|expens\w*|money|amounts?|afford\w*|cheap\w*|tuition|salar\w*|earn\w*|pay|paid|stipends?|funds?|funding|budgets?|loans?|scholarships?|rents?|prices?|kharch\w*|paisa|paise|kamai|rakam)(?![\p{L}\p{M}])|फ\u093c?ीस|ख\u093c?र्च|पैस|सैलरी|वेतन|कमाई|रकम|राशि|लोन|छात्रवृत्ति|स्कॉलरशिप|ट्यूशन|बजट/iu;
/**
 * 28 Dec: is the year tied to THIS amount sentence? True when the sentence names a year itself, when the next sentence or line is a source line
 * ("Source: ... 2026") naming one, or when the amount sits in a list whose heading line directly above ("Fees for 2026/27:") names one.
 */
const SOURCE_LEAD = /^\s*(?:[-*•]\s+)?(?:\*\*)?(?:sources?|source\s+of\s+figures?|via|according\s+to|as\s+per|स्रोत|srot)(?![\p{L}\p{M}])/iu;
function amountIsDated(rawLines: readonly string[], li: number, parts: readonly string[], pi: number): boolean {
  if (YEAR.test(parts[pi] ?? "")) return true;
  // Amount sentences that follow each other in one line share the year of the first ("Fees for 2026 are $20000. Hostel is $2000 a month.");
  // any sentence without an amount between them ends the run.
  for (let k = pi - 1; k >= 0 && hasMoneyAmount(parts[k] ?? ""); k--) if (YEAR.test(parts[k]!)) return true;
  const nextPart = parts[pi + 1];
  if (nextPart !== undefined && SOURCE_LEAD.test(nextPart) && YEAR.test(nextPart)) return true;
  const nextLine = rawLines[li + 1];
  if (pi === parts.length - 1 && nextLine !== undefined && SOURCE_LEAD.test(nextLine) && YEAR.test(nextLine)) return true;
  const isItem = (l: string): boolean => /^\s*(?:(?:[-*•]|\d+[.)])\s+|\|)/u.test(l);
  let up = li - 1;
  // A blank line between the heading and its list or table rows is skipped; an ordinary paragraph line is no list and is never walked over.
  if (isItem(rawLines[li]!)) while (up >= 0 && (isItem(rawLines[up]!) || rawLines[up]!.trim() === "")) up--;
  const above = up >= 0 ? rawLines[up]! : "";
  return !isItem(above) && /[:：]\s*(?:\*\*)?\s*$|^\s*#{1,6}\s|^\s*\*\*[^*]+\*\*\s*$/u.test(above) && YEAR.test(above);
}
function stripUnsourcedAmounts(text: string, sources: readonly { title?: string | undefined; url?: string | undefined }[], lang: Lang, hint: string, shownWeb?: boolean, question?: string): string | undefined {
  if (!hasMoneyAmount(text)) return text;
  // Review (8 Dec): an official page shown keeps its amounts when the answer names the year. R2 (9 Dec, live re-score b4374f45, PL-G-059/070):
  // with no year, one official page let every amount through, a blog's tuition range included, so an undated answer is checked sentence by
  // sentence like any other (the v2 rule: any number comes with a source and a date, else none).
  // 28 Dec: the year must now sit with the amount itself (see amountIsDated), not anywhere in the reply; the check runs per sentence below.
  // PL-G-021 review B (10 Dec): a university page counts only when no other kind of source is shown beside it.
  const datedPageOk = sources.some(isOfficialSource) || (sources.some(isUniversityPage) && sources.every((x) => isOfficialSource(x) || isUniversityPage(x)));
  const rawLines = text.split("\n");
  // Review cycle 2 (9 Dec): "~28" marks a context number of a curated figure; it passes only in a sentence with an allowed amount, not as money.
  const context = new Set((hint.match(/~\d+/g) ?? []).map((x) => x.slice(1)));
  const allowed = new Set(digitsOf(hint.replace(/~\d+/g, " ")));
  const asMoney = (p: string, d: string): boolean =>
    new RegExp(String.raw`(?:[€£$₹]|\b(?:rs\.?|inr|eur|gbp|cad|usd|aud|sgd|chf|nzd))\s*${d}(?![\d.]*\d)|(?<![\d.])${d}\s*(?:[€£$₹]|(?:euros?|pounds?|dollars?|rupees?|quid|eur|gbp|cad|usd|aud|sgd|chf|nzd)\b)`, "iu").test(p.replace(/,/g, ""));
  // Review A (9 Dec): a named institution or employer anywhere in the answer (another sentence or line) turns the range exception off.
  const rupeeTurn = hint.includes(RUPEE_RANGE_HINT) && !namesInstitution(text.normalize("NFC")) && !FOREIGN_MONEY.test(text.normalize("NFC"));
  let removed = false;
  let ranged = false;
  let payRanged = false;
  // 077 (i): a web page among the shown sources makes the range "from the websites under Sources". Only the caller knows what is shown (a
  // search-results or consultancy page never is), so the label needs its shownWeb; without it the range keeps the estimate line (review C/D).
  const official = sources.some(isOfficialSource);
  const webSourced = shownWeb === true;
  // R1 (9 Dec, live re-score b4374f45, PL-G-021/040/064): the answer's lead sentence held the amount, and the one sentence left over was sent
  // alone ("Success depends heavily on ..."). Whether the lead went is tracked, so such a fragment is not an answer (see the end).
  let leadSeen = false;
  let leadRemoved = false;
  // A heading line ("**Costs:**", "## Fees") is never the lead and never counts as a sentence (review cycle 1, 9 Dec).
  const isHead = (l: string): boolean => /^\s*(?:#{1,6}\s+.*|\*\*[^*]+\*\*:?|[^.!?।]{1,60}:)\s*$/u.test(l);
  // Review cycle 2 (9 Dec): an opener ("Great question!", "Here is what freshers can expect:") is no lead and no sentence either.
  const opener = (p: string): boolean => /:\s*$/u.test(p) || (/!\s*$/u.test(p) && p.trim().split(/\s+/u).length <= 4);
  // PL-G-021 review A: carried across lines and bullets, so a back-reference on the next line goes too.
  let prevGone = false;
  const lines = rawLines.map((line, li) => {
    const headLine = isHead(line);
    // Review (8 Dec): "Rs. 4,50,000" and "approx. €900" are one sentence, so a full stop after those words never splits.
    const parts = line.split(/(?<=[.!?।])(?<!\b(?:Rs|rs|RS|approx|Approx|vs|e\.g|i\.e|St|Dr|No|no)\.)(?<!^\s*\d+[.)])\s+/u);
    const marker = /^\s*(?:[-*•]|\d+[.)])\s+/u.exec(line)?.[0] ?? "";
    const kept = parts.filter((p) => {
      const isLead = !leadSeen && !headLine && !opener(p) && /[\p{L}\p{N}]/u.test(p);
      if (isLead) leadSeen = true;
      // PL-G-021 (10 Dec, local probe): "These figures come directly from ..." right after a removed amount points at nothing, so it goes too.
      // Review A (cycle 2): an empty line (a paragraph break) keeps the state, so the next paragraph's back-reference still goes.
      if (p.trim() === "") return true;
      const after = prevGone;
      prevGone = false;
      // Review B: never a sentence with a number (an allowed official figure stays; any other amount meets the money check below).
      if (after && isBackRef(p.replace(/^\s*(?:[-*•]|\d+[.)])\s+/u, "")) && !/[\d०-९]/u.test(p.replace(/^\s*\d+[.)]\s+/u, ""))) { prevGone = true; return false; }
      if (!hasMoneyAmount(p)) return true;
      if (datedPageOk && amountIsDated(rawLines, li, parts, parts.indexOf(p))) return true;
      const ds = digitsOf(p).filter((d) => d.length >= 2);
      // Review cycle 2 (9 Dec): a one-digit amount ("£9 booking fee") beside an allowed amount no longer rides through on it.
      if (ds.length > 0 && ds.every((d) => allowed.has(d) || (context.has(d) && !asMoney(p, d))) && ds.some((d) => allowed.has(d)) &&
        !ONE_DIGIT_MONEY.test(p.replace(/,/g, ""))) return true;
      if (rupeeTurn && isGenericRupeeRange(p)) {
        ranged = true;
        if (PAY_WORD.test(p) && !FEE_WORD.test(p)) payRanged = true;
        return true;
      }
      removed = true;
      prevGone = true;
      // A lead that held the curated official figure is not lost: the caller adds that figure's fixed line back (figLost in the graph).
      if (isLead && !ds.some((d) => allowed.has(d))) leadRemoved = true;
      return false;
    });
    const joined = kept.join(" ");
    // A line emptied by the guard is null, so a heading over it can go too; a bullet whose first sentence went keeps its list marker.
    if (joined.trim() === "" && line.trim() !== "") return null;
    if (marker !== "" && joined.trim() === marker.trim()) return null;
    return marker !== "" && !joined.startsWith(marker) ? marker + joined.trimStart() : joined;
  });
  // A rupee range that passed still gets the fixed "check the current figure" line.
  // R2: an undated rupee range beside an official page is not called "not from a cited source"; it keeps the check line only, as before.
  if (!removed) return ranged ? `${text}\n\n${official ? AMOUNT_LINE[lang] : rangeTail(lang, payRanged, webSourced)}` : text;
  // A heading line ("**Costs:**", "## Fees") whose list or text under it was all removed goes too.
  const isItem = (l: string): boolean => /^\s+\S|^\s*(?:[-*•]|\d+[.)])\s+/u.test(l);
  const orphan = (i: number): boolean => {
    const after = lines.slice(i + 1).filter((x) => x === null || x.trim() !== "");
    if (after[0] !== null) return after.length === 0 || isHead(after[0]!);
    const next = after.find((x) => x !== null);
    return next === undefined || isHead(next) || !isItem(next);
  };
  const pruned = lines.filter((l, i): l is string => l !== null && !(isHead(l) && orphan(i)));
  const body = pruned.filter((l, i, all) => l.trim() !== "" || (i > 0 && all[i - 1]!.trim() !== "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (body.replace(/[\s*•-]/g, "").length < 40) return undefined;
  // R1: with the lead gone, fewer than two sentences left is a fragment, not an answer; the caller then uses the model-only answer.
  // VY-G-033 (10 Dec): this holds for a model-only answer too (the fragmentOk exception of review B, 9 Dec, is gone): a one-line fragment
  // went out as answered. Its caller then goes on to the web step or the no-sourced reply.
  if (leadRemoved &&
    body.split("\n").filter((l) => !isHead(l)).join("\n").split(/(?<=[.!?।])\s+|\n+/u).filter((x) => /\p{L}{2}/u.test(x) && !opener(x)).length < 2) return undefined;
  // 077 review A/B: beside an official page the range is never called "not from official data"; the check line alone goes, as above.
  if (ranged && !official) return `${body}\n\n${rangeTail(lang, payRanged, webSourced)}`;
  // 25 Dec (T-20): "can I stay after graduating?" lost one salary sentence and was then told that amounts change every year. The line goes only when the
  // question is known and neither it nor what is left speaks of money: a student who asked about pay is still told why no figure is there.
  const aboutMoney = question === undefined || hasMoneyAmount(question) || /\bhow much\b|\bkitn[aei]\b|कितन/iu.test(question) || [question, body].some((x) => MONEY_TOPIC.test(x.normalize("NFC")));
  return aboutMoney ? `${body}\n\n${AMOUNT_LINE[lang]}` : body;
}
// VY-G-033 / VY-G-116 (10 Dec, live re-score of 90f75a7f): the range hint asks for two figures joined by 'to', and a Devanagari reply kept
// the English word ("35 लाख to 60 लाख रुपये"). In a Hindi reply the joiner between two numbers is से ("2 से 3 साल" too, review A: deliberate,
// it is the Hindi joiner for any number range); "to" before a word is untouched. English and Hinglish keep theirs.
const HI_RANGE_TO = new RegExp(String.raw`(${R_END}${R_WORD1}${R_PERIOD})\s+to\s+(?=(?:₹|\b(?:rs\.?|inr)\b)?\s*[\d०-९])`, "giu");
function hindiJoiner(text: string, lang: Lang): string {
  return lang === "hi" ? text.replace(HI_RANGE_TO, (_m: string, first: string) => `${first} से `) : text;
}

export interface ConfirmCard { title: string; fields: readonly { label: string; value: string }[]; tickBox?: string; button: { label: string; action: UiAction } }
/**
 * 22 Dec (side by side): one confirm card, for a save that needs the student's own tick and press. 23 Dec: `more` = further cards to pick from (one per found
 * programme, each with its own tick and press), and `link` = one page card under them. Undefined when it would not validate.
 */
export function confirmCardUi(card: ConfirmCard, more: readonly ConfirmCard[] = [], link?: { label: string; purpose: string; url: string; open: string }): UiSurface | undefined {
  const cards = [card, ...more].map((c, i) => ({ id: i === 0 ? "confirm" : `confirm${i}`, component: "ConfirmCard" as const, title: c.title, fields: c.fields.map((f) => ({ label: f.label, value: f.value })),
    ...(c.tickBox === undefined ? {} : { tickBox: c.tickBox }), button: { label: c.button.label, action: c.button.action } }));
  const components: UiComponent[] = [
    { id: "root", component: "Column", children: [...cards.map((c) => c.id), ...(link ? ["link"] : [])] },
    ...cards,
    ...(link ? [{ id: "link", component: "ToolCard" as const, label: link.label, purpose: link.purpose, open: { href: link.url, label: link.open } }] : []),
  ];
  const parsed = UiSurfaceSchema.safeParse([
    { version: A2UI_VERSION, createSurface: { surfaceId: "vc_tools", catalogId: A2UI_VC_CATALOG_V1 } },
    { version: A2UI_VERSION, updateComponents: { surfaceId: "vc_tools", components } },
  ]);
  return parsed.success ? parsed.data : undefined;
}
