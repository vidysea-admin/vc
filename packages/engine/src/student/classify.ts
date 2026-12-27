/**
 * P1 U6 rule-based classifiers for the student turn graph. No LLM sees the text to classify (spec
 * A15b, contract B24.6); every function here is a pure regex/keyword decision.
 *
 *  - `classifyQuestion`: personal vs generic, FAIL-CLOSED. A question is `generic` only when it has a
 *    recognised public small-talk or question/topic shape AND carries no personal marker (first-person words in English,
 *    Hinglish or Devanagari; advice verbs; a phone number; a self-description). Everything else,
 *    including empty, very long or unrecognised text, is `personal` (anonymous mode answers it with
 *    `sign_in_required`).
 *  - `classifyIntent`: picks the student-graph tool/feature for a turn (spec A21(b)); the names are
 *    the tools in the capability manifest (skills/vc-capabilities/SKILL.md).
 *  - `isDraftingRequest`: "write my SOP/essay for me" (spec A21(a)); turned into coaching, never a draft.
 *
 * Tested for English and Hindi/Hinglish only (spec scope item 13).
 */

import { INTEREST_CATEGORY_IDS, QUEST_TASK_PATTERNS, VIDYSEA_RECIPES } from "../tools/navigate.js";
import { HINDI_COURSE_COMPARE_LOCATION, NEXT_STEP_RE } from "../tools/catalog.js";
import { HINGLISH_MARKERS, fieldChoiceHint, sameYearsHint } from "./lang.js";
import { ownShortlistQuestion } from "../tools/portal-journey.js";

export type QuestionClass = "personal" | "generic";

export interface QuestionClassification {
  class: QuestionClass;
  reasons: string[];
}

const MAX_GENERIC_LENGTH = 500;
const IELTS_LANGUAGE_QUESTION = /^(?:what\s+is\s+ielts\s+and\s+which\s+language\s+does\s+it\s+assess|(?:what|which)\s+language\s+does\s+ielts\s+assess)[?.!\s]*$/i;

// First-person / possessive markers. "main"/"mai" (Hinglish "I") is listed knowingly: English "main
// campus" then reads as personal, which is the safe direction.
const PERSONAL_EN = /\b(i|i'm|im|i've|i'd|i'll|me|my|mine|myself|we|we're|our|ours)\b/i;
// "us" is personal unless it is plainly the country: "the US", "in US", or "US universities/visa/colleges" ("to us" is people).
const US_WORD = /\bus\b/gi;
function hasPersonalUs(text: string): boolean {
  for (const m of text.matchAll(US_WORD)) {
    const before = text.slice(0, m.index);
    const after = text.slice((m.index ?? 0) + m[0].length);
    const country = /\b(?:the|in)\s+$/i.test(before) || /^\s+(?:universit|college|visa|student|study|education|f-?1\b|admission|embassy|consulate|immigration|degree|master|ms\b|bachelor|green card|dollar)/i.test(after);
    if (!country) return true;
  }
  return false;
}
const PERSONAL_HINGLISH = /(?<!\bjee\s{1,3})\b(main|mai|mera|meri|mere|mujhe|mujhko|muje|mujh|mujhse|mujhpe|mereko|mre|humko|hamko|hame|hume|hamein|humse|maine|hum|humein|hamara|hamari|hamare|humara|humari|humare|apna|apni|apne|mko|mjhe)\b/i;
const PERSONAL_DEVANAGARI = /(?<![ऀ-ॿ])(मैं|मै|मेरा|मेरी|मेरे|मुझे|मुझको|मुझसे|हमको|मैंने|हम|हमें|हमारा|हमारी|हमारे|अपना|अपनी|अपने)(?![ऀ-ॿ])/;
// Advice / evaluation verbs that only make sense about a person's own case.
// Live 28 Nov 2026: "eligibility", "better for Canada" and Hinglish "chahiye" (= "is needed") are general on their own; they stay
// personal only with a person ("better for me", "am I eligible"), which the first-person markers below already catch.
const ADVICE = /\b(recommend|suggest|advise|chances?|(?<!\bwho\s+(?:is|are)\s+)eligible|suits?|suitable for|(?:better|best) for (?:me|us|my|someone|people like)|someone like|in my case|review|evaluate|assess|help me|choose|decide|pick)\b/i;
const ADVICE_HINGLISH = /\b(batao|bataiye|suggest karo|sahi rahega|kahan jaun|kya karu|kya karun|lena chahiye|karna chahiye|jana chahiye)\b/i;
/**
 * Live 28 Nov 2026: the generic "I" of a general question ("what score do I need", "can I work", "how do I apply"). Only an auxiliary
 * verb directly before "I" counts; "I'm", "I have", "am I", "if I studied" and every other "I" stay personal markers. A question
 * that also carries a number ("can I get in with 60%?", "after 2 years off") stays personal: numbers are the student's own facts.
 */
// Review 8 (28 Nov): "Will I get a visa?", "Would I get a job after MS?" predict the asker's own outcome (A15b "my chances"): will/would/shall/must + I stay personal.
const GENERIC_I = /\b(?:do|can|could)\s+i\b(?!['’])|(?<=\bhow\s+)(?:will|would|shall)\s+i\b(?!['’])/gi;
/** Review 8: "Can I get in?", "could I get admission/selected" is a prediction about the asker, not a rule question ("Can I get a job in the US after an MS?" stays generic). */
/**
 * Review C (28 Nov 2026): an outcome prediction or own intent with the pronoun dropped is about the asker ("Visa milega kya?", "Kya PR mil
 * jayega?", "क्या वीज़ा मिलेगा?", "Will the visa be approved?", "Can get admission in Germany?", "MBA kare ya job kare?", "Germany se MS karna
 * hai"). A how / when / where / how-much question ("Scholarship kaise milegi?") stays a general how-to question.
 */
// Review E: "kab" (when) and "kitne din" (how long) ask about the asker's own timeline ("Visa kab milega?"), so they are not how-words here.
const HOW_HINGLISH = /\b(?:kaise|kaisa|kaisi|kahan|kaha|kidhar|kaunsa|kaunsi|konsa|konsi|kaun|kyun|kyon|kis)\b/i;
const OUTCOME_HINGLISH = /\b(?:milegi|milega|mil\s+(?:jayega|jayegi|jaega|jaegi|jaayega|jaayegi|payega|payegi)|ho\s+(?:jayega|jayegi|jaega|jaegi|jaayega|payega|payegi)|approved?\s+(?:hoga|hogi|ho\s+jayega|ho\s+jaega))\b|\b(?:admission|visa|pr|scholarship|selection|job|loan)\b[^?.!]{0,20}?\b(?:hoga|hogi)\b/i;
const HOW_DEVANAGARI = /(कैसे|कहाँ|कहां|कौन|क्यों)/;
const OUTCOME_DEVANAGARI = /((?:एडमिशन|वीज़ा|वीजा|पीआर|स्कॉलरशिप|नौकरी)[^?।]{0,20}?(?:होगा|होगी)|मिलेगा|मिलेगी|मिल\s+जाएगा|मिल\s+जाएगी|मिल\s+जायेगा|मिल\s+जायेगी|हो\s+जाएगा|हो\s+जाएगी|हो\s+जायेगा|हो\s+जायेगी)/;
const OUTCOME_EN = /\bwill\s+(?:the\s+|my\s+|an?\s+)?(?:student\s+)?(?:visa|application|applications|admission|pr|scholarship|loan|offer|getting\s+into\s+[\w.-]+)\b[^?.!]{0,40}?\b(?:approved|rejected|accepted|refused|denied|granted|happen|cleared)\b|\b(?:visa|application|admission|pr|scholarship|loan)\b[^?.!]{0,40}?\b(?:will|going\s+to)\s+(?:be|get)\s+(?:approved|rejected|accepted|refused|denied|granted)\b|^\s*(?:can|could|will|would|shall)\s+(?:get|be)\s+(?:in|into|admission|admitted|selected|accepted|a\s+seat|a\s+visa|visa|pr|a\s+scholarship|scholarship|a\s+job|job|jobs|placed|a\s+loan|loan)\b|^\s*(?:is\s+it\s+)?possible\s+(?:for\s+me\s+)?to\s+get\s+(?:in|into|admission|admitted|selected|a\s+seat|a\s+visa|visa|a\s+job|pr)\b/i;
const OWN_CHOICE_HINGLISH = /\b(?:kare|karu|karun|karoon|karoo|lu|lun|loon|jaun|jau|jaaun|chunu|chunun|padhu|padhun)\s+ya\b|\b(?:karna|krna|padhna|jana|jaana|lena)\s+(?:hai|h|he|hain)\b/i;
/**
 * Review H (28 Nov 2026, against live): subject-dropped fragments and choices are about the asker ("Visa approved or not?", "Admission possible
 * in TUM?", "MBA or MS better?", "MBA karein ya MS?", "एमबीए करें या नौकरी", "Can study in Germany after 12th?", "What if visa refused",
 * "Admission mil sakta hai kya", "क्या एमबीए करना चाहिए", "band four", "Which course after gap?"). A "which / what / difference / kaunsa"
 * comparison ("Which is better MBA or MS?") stays a general question.
 */
const OR_NOT = /\b(?:or\s+not|ya\s+nahi|ya\s+nahin|ya\s+nhi)\b|या\s+नहीं/i;
const OUTCOME_NOUN_POSSIBLE = /\b(?:admission|visa|pr|loan|scholarship|job|getting\s+into\s+[\w.-]+|selection)\b[^?.!]{0,30}?\bpossible\s*[?.!]*$|\bpossible\s+(?:in|at|for)\s+[\w .-]{2,30}[?.!]*$/i;
const COMPARE_ASK = /^\s*(?:please\s+)?(?:tell\s+me\s+|explain\s+)?(?:which|what|difference|differences|compare|comparison|kaunsa|kaunsi|konsa|konsi|kya\s+fark|is\s+there\s+a\s+difference)\b|\bdifferences?\s+between\b|^\s*(?:कौन|क्या\s+अंतर|अंतर|फर्क|तुलना)/i;
const CHOICE = /\s(?:or|ya)\s|\sया\s/i;
const SUBJECT_DROPPED = /^\s*get\s+(?:admission|into|in|a\s+visa|visa|pr|a\s+job|job|selected|a\s+seat)\b|\b(?:admission|visa|selection)\s+(?:happens?|will\s+happen)\b|^\s*(?:can|could|should|would|shall|will)\s+(?:apply|study|get|go|do|join|work|take|switch|move|stay|bring|pursue|afford|manage|change|transfer)\b|\b(?:would|shall|will)\s+get\s+(?:admission|a\s+job|job|jobs|visa|a\s+visa|pr|selected|in|into|placed|a\s+seat)\b|\b(?:get|gets|got)\s+(?:approved|accepted|rejected|refused|selected)\b|\b(?:get|will)\s*[?.!]*$/i;
const OWN_REFUSAL = /(?<!\b(?:a|an|the|any)\s(?:[\w-]+\s)?)\b(?:visa|application|admission)\s+(?:got\s+|was\s+|is\s+|has\s+been\s+|been\s+|gets\s+|were\s+)?(?:refused|rejected|denied)\b/i;
const OWN_NUMBER_WORD = /\b(?:band|score)\s+(?:one|two|three|four|five|six|seven|eight|nine)\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten)[\s-]+(?:years?|months?)\s+(?:break|gap)\b|\bafter\s+(?:a\s+)?(?:gap|break)\b/i;
const OWN_GROUP = /\b(?:low|lower|poor|weak|average|below\s+average)[\s-]+(?:scoring|scorers?|students?|candidates?|performers?|grades?)\b|\bwith\s+(?:my\s+|the\s+|a\s+)?(?:family|kids|children|spouse|wife|husband|child)\b|\bwhat\s+should\s+(?:do|be\s+done|study|choose|take|pick)\b/i;
const MIGHT_HINGLISH = /\b(?:mil|ja|kar|padh|le)\s+(?:sakta|sakti|sakte|skta|skte)\b|\bmilna\s+possible\b|\bworth\s+(?:hai|h|he)\b/i;
const SHOULD_DEVANAGARI = /(?:करना|करनी|लेना|जाना)\s+चाहिए|(?:करें|करूं|करूँ|जाऊं|जाऊँ|लूं|लूँ)/;
function ownOutcomeOrIntent(t: string): boolean {
  if (OUTCOME_HINGLISH.test(t) && !HOW_HINGLISH.test(t)) return true;
  if (OUTCOME_DEVANAGARI.test(t) && !HOW_DEVANAGARI.test(t)) return true;
  if (MIGHT_HINGLISH.test(t) && !HOW_HINGLISH.test(t)) return true;
  if (SHOULD_DEVANAGARI.test(t) && !HOW_DEVANAGARI.test(t)) return true;
  // A choice is the asker's own when it is in Hindi/Hinglish, short, or preference-shaped; "Is IELTS or TOEFL required for Germany?" stays general.
  if (CHOICE.test(` ${t} `) && !COMPARE_ASK.test(t) && (/\sya\s|\sया\s/i.test(` ${t} `) || t.split(/\s+/).filter(Boolean).length <= 6 || /\b(?:better|best|choose|prefer|good\s+for|right\s+for|worth)\b/i.test(t))) return true;
  return OUTCOME_EN.test(t) || OWN_CHOICE_HINGLISH.test(t) || OR_NOT.test(t) || OUTCOME_NOUN_POSSIBLE.test(t) || SUBJECT_DROPPED.test(t) || OWN_REFUSAL.test(t) ||
    OWN_NUMBER_WORD.test(t) || OWN_GROUP.test(t);
}
// Review I (28 Nov 2026): "Can I get a visa / a scholarship / a job / PR / a loan" predicts the asker's own outcome, and "where do I start" or
// "tell me what to do" asks for their own plan; a "how do I get ..." how-to stays general.
const SELF_PREDICTION = /(?<!\bhow\s)\b(?:can|could|will|would|shall|do)\s+i\s+(?:(?:ever|still|really|even)\s+)?(?:get|be)\s+(?:in|into|through|admission|admitted|selected|accepted|shortlisted|a\s+seat|an?\s+admit|(?:(?:a|an|the|full|good|any|student|study|work|tourist|dependent|spouse)\s+)*(?:visa|scholarship|job|pr|study\s+permit|work\s+permit|permit|loan|education\s+loan)s?)\b|\b(?:where|how)\s+(?:do|should|can)\s+i\s+(?:even\s+)?(?:start|begin)\b|\btell\s+me\s+what\s+(?:to|should\s+i|i\s+should)\s+do\b/i;
/**
 * Review 28 Nov 2026 (three blind reviews): a blacklist of "own fact" words can never be complete ("having cancer", "husband is in
 * Germany", "working at Infosys"). So the generic "I" is an ALLOW-LIST: after the aux + I is removed, the question is generic only when
 * every word is in this fixed study-abroad topic vocabulary (or is a calendar year). Any other word (a name, a place in India, an
 * illness, a relative, an employer, a number word, "low", "gap") keeps it personal. Fail-closed by construction.
 */
/** Topic words for a question WITHOUT the generic "I" (third person): wider than GENERIC_I_VOCAB, which stays strict because after "I" words like "working", "gap" or "rejected" are the asker's own facts. */
const TOPIC_VOCAB = new Set((
  "you convert converted converting conversion target targets enough sufficient pgwp gic cutoff cutoffs seat seats aiims iit iits nit nits replace replacing software reduce reducing raise raising reapply reapplying refusal refusals avoid fake genuine consultant consultants agent agents role letter letters amount amounts balance arriving arrival category categories desh sasta sasti mehenga bombay delhi madras kanpur kharagpur roorkee guwahati blue card green express entry ibt girls women female explore quiz erasmus mundus nirf naac rankings wage wages safe safety syllabus pattern patterns attempts attempt negative marking passing pass percentile percentiles registration register details detail focus edition advanced mains nid dat nift bitsat nata ipmat nda kvpy upsc uceed ias ips ifs ssc gate cat xat mat cmat snap nmat iift jipmer aiims iit iits nit nits iiit iiits iim iims books book coaching limit limits date dates schedule result results declared notification official officer officers product ux ui clinical actuary actuaries pilots civil cybersecurity cyber security analyst analysts physiotherapist physiotherapy secretary investment banker bankers banking architecture biotechnology biotech environmental merchant navy army airforce vfx animation designing designer designers fashion interior graphic vocational highest paying daily basis sports media journalism mass communication hospitality hotel aviation pharmacy pharmacist dentist dental veterinary forensic marine geology statistics mathematics maths math physics chemistry biology zoology botany microbiology genetics neuroscience astronomy robotics mechatronics aerospace aeronautical mechanical electrical electronics chemical software developer developers programmer coding web app game teacher teaching professor lecturer scientist scientists researcher manager managers consultant consultants marketing sales hr human resources accountant accounting chartered ca cs cma cfa acca frm audit auditor tax rmit vit ashoka christ stephens stephen st du jnu bhu amity manipal symbiosis srm lpu nmims xlri isb mit stanford harvard oxford cambridge yale princeton columbia caltech ucla berkeley imperial ucl lse kcl unsw anu monash tum tu munich rwth eth epfl nus ntu hku waterloo mcgill ubc cse ece eee it analytics liberal blind h1b h-1b lottery post fully funded partially one two three four first second third last counselling counseling counsellor counsellors counselor counselors session sessions services service certified writing write writer report reports measure measures accurate accuracy emi contact download create reset password sign signup up login log predictor calculator finder tool tools website site page portal dashboard app mobile feature features option options menu link section free paid charge charges charged price pricing help helps helping provide provides offer offers support supports assist available availability office offices branch branches online offline hi hello thanks kindly share guide guidance understand okay ok please explain describe tell list know learn more information info overview konsa konsi taiyari kaha bane banne banna padta padti badle badlein mil sa se le lena karna kare karein karte kya hota hoti chahiye jati jata jaati milti milta mile sasta sasti mehenga mehngi accha acchi achha achhi kaun kaunse konse liye keliye baad pehle saath bina wala wali wale तैयारी मुफ्त मुफ़्त डॉक्टर बनें बनने बने बनना काउंसलिंग सेशन बुक स्ट्रीम चुनें चुने सीए जेईई नीट मेन सिलेबस दस्तावेज़ दस्तावेज होगा होगी सा सी से ले लें करें करना वीज़ा वीजा स्टूडेंट विदेश लोन मिलेगा मिलेगी मिलता मिलती कौन बाद पहले लिए परीक्षा कोर्स करियर कॉलेज इंजीनियरिंग मेडिकल whether between among other others another such like versus vs compared comparison compare difference differences different similar same important importance necessary compulsory mandatory optional possible allowed allow allows rules rule policy policies process procedure procedures steps step way ways method methods tips tip advantages disadvantages pros cons benefits scope future demand growth trend trends latest current new age old new-age popular famous reputed recognised recognized valid validity accepted acceptance acceptable approved approval salary salaries pay package packages earn earning earnings income stipend money visit visits knowing french german spanish language languages board marks cutoff cutoffs chosen done other company interest interests profile talk call calls certified through milega milegi minimum maximum contribution contributions सार्वजनिक विश्वविद्यालयों कॉलेजों कोर्सों saved save shortlist shortlisted favourite favourites should back have has education educational route extension scored scoring statement purpose collateral tax benefit benefits question questions asked ask schengen guarantor sponsor sponsorship exchange semester-exchange eligible daad chevening fulbright erasmus commonwealth inlaks gates " +
  // English function words and question words
  "a an the to for in on at of and or is are was be been being it its it's there their they them this that these those any some all also " +
  "more most less than then same per by about into from without with after before while during abroad if vs versus between other others " +
  "how what what's which when where why who whom whose do does did can could would will shall must much many long often usually " +
  "not no yes only just still each every both either such so as like very well really too up out over under within across around " +
  "please tell explain list give show describe mean means meaning difference differences compare comparison compared versus " +
  "get gets getting got need needs needed required require requires requirement requirements apply applying application applications " +
  "study studying studies work works working job jobs part time part-time full full-time stay bring travel change switch transfer extend " +
  "renew pay paid open find choose check convert calculate prepare register book take use go going join enrol enroll enrolling admission " +
  "admissions know learn start starts started become becoming make made allowed allow allows possible option options type types kind kinds " +
  "process procedure procedures steps step way ways rule rules policy policies important necessary mandatory compulsory valid validity " +
  "available availability eligibility criteria accepted accept accepts accepting count counts consider considered taught teach teaching " +
  "happen happens included include includes including cover covers covering offer offers offered give given gets provide provides " +
  "release releases issue issued process processing take takes long duration period last lasts begin begins end ends due " +
  "new latest current upcoming next future recent popular famous common main major minor high higher low lower average typical total " +
  "easy easier easiest hard harder hardest difficult cheap cheaper cheapest expensive affordable best better good great top " +
  "fast faster quick quickly slow good bad worth safe safest demand demanded scope salary salaries pay package packages earn earning " +
  // study-abroad topics
  "visa visas student students international scholarship scholarships loan loans fee fees cost costs tuition ielts toefl pte gre gmat sat " +
  "act duolingo score scores band bands english test tests exam exams entrance document documents sop sops lor lors transcript transcripts " +
  "passport intake intakes september january february may fall spring summer autumn winter ms mba mbbs mim phd master master's masters " +
  "bachelor bachelor's bachelors degree degrees diploma certificate course courses program programme programs programmes university " +
  "universities college colleges uni school schools institute institutes pr permanent residency resident citizenship post-study psw permit " +
  "permits opt stem cpt co-op coop internship internships placement placements accommodation hostel housing rent bank banks account blocked " +
  "proof funds fund funding financial finances living expenses insurance health medical online distance public private government state " +
  "free graduation graduating graduate graduates accredited accreditation recognised recognized deadline deadlines semester semesters " +
  "week weeks hour hours day days month months year years engineering medicine nursing law business management computer science sciences " +
  "data ai psychology commerce arts art design finance economics accounting marketing biology physics chemistry maths mathematics " +
  "btech bcom bba bsc ba ma msc mtech mca bca meng mres llm llb md ms pg ug postgraduate undergraduate graduate-level diploma pgdm " +
  "research assistantship assistantships stipend stipends ta ra credits credit ects gpa cgpa percentage grade grades grading system " +
  "interview interviews slot slots appointment biometrics embassy consulate sevis i-20 cas loa coe gic sds offer offers letter letters " +
  "conditional unconditional acceptance deposit refund refusal rejection rejected refused appeal reapply success rate rates ratio " +
  "dependent dependents dependant dependants spouse family partner children kids " +
  "ucas common app early decision action waiver waived exemption moi wes evaluation apostille attestation equivalence aps uni-assist " +
  "foundation pathway year-long gap break " +
  "neet cutoff cut-off fmge nmc nexT mci jee clat cuet cat " +
  "ranking rankings rank qs times the reputation quality campus campuses city cities country countries region abroad overseas " +
  "foreign indian indians domestic language languages german french spanish japanese medium taught " +
  "career careers stream streams subject subjects pcm pcb science arts humanities 10th 11th 12th class grade " +
  "pilot doctor doctors engineer engineers lawyer lawyers architect architects designer designers teacher teachers scientist scientists " +
  "accountant accountants chartered analyst analysts developer developers manager managers nurse nurses psychologist psychologists " +
  "pharmacist software hardware hotel hospitality aviation animation fashion journalism media film animals sports defence army " +
  "skills skill aptitude psychometric assessment assessments personality interest interests strengths future trends trend industry " +
  "industries sector sectors field fields role roles profession professions creative technical " +
  "pathlynks vidysea quest roadmap library tool tools calculator finder predictor estimator checker platform website site page " +
  // countries and student cities
  "uk us usa america american united states kingdom britain british canada canadian australia australian germany ireland irish france " +
  "netherlands dutch new zealand singapore dubai uae japan italy spain sweden finland denmark norway switzerland austria poland russia " +
  "china korea malaysia europe european india georgia kazakhstan philippines uzbekistan kyrgyzstan hungary czech belgium portugal " +
  "scotland wales england mauritius cyprus malta latvia lithuania estonia " +
  "london toronto sydney melbourne berlin munich vancouver montreal dublin paris amsterdam boston new york california texas " +
  "manchester edinburgh glasgow birmingham brisbane perth adelaide auckland frankfurt hamburg " +
  // well-known universities (name tokens)
  "oxford cambridge harvard stanford mit yale princeton columbia imperial ucl lse kings tu tum rwth heidelberg monash unsw anu " +
  "mcgill ubc waterloo trinity ucd nus ntu iit iim iisc " +
  // Hinglish
  "alawa alava mein me ka ki ke ko se par pe hai hain hota hoti hote tha thi the hoga hogi kya kaise kitna kitni kitne kab kahan kaun kaunsa " +
  "kaunsi kyun kyon aur ya bhi liye bina baad pehle sabse accha acha achha sasta mehenga zaroori jaruri jaroori kaam naukri padhai " +
  "dena padhna padhne kharcha kharch lagta lagti lagte milta milti milte saal mahine din ghante sakte sakta skte karte kare karein karna " +
  "banaye banaen banta banti bante chahiye aata aati jata jati jaate ja kaisa kaisi scope wala wali wale easy tough mushkil " +
  "nahi nahin ho jaye jayega jaayega kahin kuch " +
  // Hindi (Devanagari)
  "क्या कैसे कितना कितनी कितने कब कहाँ कहां कौन कौनसा कौनसी क्यों में का की के को से पर है हैं होता होती होते था थी हो और या भी " +
  "लिए बिना बाद पहले सबसे अच्छा सस्ता महंगा ज़रूरी जरूरी काम नौकरी पढ़ाई पढ़ने खर्च फीस लगता लगती मिलता मिलती मिलते साल महीने " +
  "दिन घंटे सकते करते करें करना बनाएं बनाये चाहिए आता जाता वीज़ा वीजा स्टूडेंट छात्र कनाडा जर्मनी अमेरिका यूके ब्रिटेन ऑस्ट्रेलिया " +
  "आयरलैंड रूस विदेश यूनिवर्सिटी विश्वविद्यालय कॉलेज कोर्स डिग्री स्कॉलरशिप छात्रवृत्ति लोन एजुकेशन शिक्षा आवेदन आईईएलटीएस " +
  "परीक्षा योग्यता अच्छी अच्छा अच्छे सी सा यूके नीट एमबीबीएस एमएस एमबीए पीआर करियर डेटा साइंस इंजीनियरिंग दौरान दाखिला एडमिशन परीक्षा"
).split(/\s+/).filter(Boolean).map((w) => w.toLowerCase()));
const GENERIC_I_VOCAB = new Set((
  "a an the to for in on at of and or is are be it its there any some all also more than then same per by about into as " +
  "aps german canadian american british australian irish french dutch swiss swedish finnish italian spanish japanese korean cgpa gpa percentage research assistantship assistantships education " +
  "neet nift cutoff career careers assessment report finder predictor counselling counsellor counselor session contact talk call download create sign up pathlynks vidysea ucas tu munich through take use course courses book prepare exam exams test tests account login log register find see access website site tool tools calculator compare from science commerce arts humanities stream the " +
  "without with after before while during abroad if " +
  "how what which when where why who do does can could would will shall must much many long " +
  "get getting need needed required require requirements requirement apply applying application applications study studying studies " +
  "work job jobs part time part-time full full-time stay bring travel change switch transfer extend renew pay open find choose " +
  "check convert calculate prepare register book take use go join enrol enroll enrolling admission admissions know learn start " +
  "visa visas student students scholarship scholarships loan loans fee fees cost costs tuition ielts toefl pte gre gmat sat act duolingo " +
  "score scores english test tests exam exams document documents sop sops lor lors transcript transcripts passport intake intakes " +
  "september january february fall spring summer autumn ms mba mbbs mim phd master masters bachelor bachelors degree degrees diploma " +
  "course courses program programme programs programmes university universities college colleges uni pr permanent residency " +
  "post-study psw permit opt stem cpt internship internships accommodation hostel bank account blocked proof funds financial living " +
  "expenses insurance online distance public private government free cheap best good top graduation graduating accredited deadline " +
  "deadlines semester semesters week weeks hour hours month months year years engineering medicine nursing law business management " +
  "computer science data ai psychology commerce arts design finance economics btech bcom bba bsc ba ma msc mtech mca bca " +
  "uk us usa america american united states kingdom canada australia germany ireland france netherlands new zealand singapore dubai " +
  "uae japan italy spain sweden finland denmark norway switzerland austria poland russia china korea malaysia europe european india " +
  "georgia kazakhstan philippines uzbekistan kyrgyzstan hungary czech belgium portugal london toronto sydney melbourne berlin"
).split(/\s+/).filter(Boolean));
const NUMBER_WORDS = /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|point|oh|double)\b/i;
/** True when every word of the (aux + I removed) question is a study-abroad topic word or a calendar year. */
const HINGLISH_CONTEXT = /\b(?:hai|hain|hota|hoti|hote|kaise|kya|kitna|kitne|kitni|ka|ki|ke|ko|milta|milti)\b/i;
/** In a Hinglish sentence, "<topic word> me" is "in" ("Canada me PR kaise milta hai?"), not the English pronoun. */
const ENGLISH_BEFORE_ME = new Set("me for to with about like from by than of on at give tell show help let guide suit suits suitable good best better right ideal cheap cheaper possible available".split(" "));
function hinglishMe(text: string): string {
  if (!HINGLISH_CONTEXT.test(text)) return text;
  // Review 8: an English preposition or verb before "me" ("good for me kya", "tell me") keeps it the pronoun.
  // Review C: "me ke liye" / "me ko" is "for me" / "to me", and "worth it me" asks about the asker: the pronoun stays.
  return text.replace(/([\p{L}\p{M}'-]+)\s+me\b(?!\s+(?:ke\s+li(?:ye|e)|keliye|ko)\b)/giu, (m, w: string, off: number) =>
    TOPIC_VOCAB.has(w.toLowerCase()) && !ENGLISH_BEFORE_ME.has(w.toLowerCase()) && !/\bworth\s+$/i.test(text.slice(Math.max(0, off - 7), off)) ? `${w} mein` : m);
}
const MISSPELLINGS = new Set("wat wht whats wats aply plz pls abt univ univs clg govt pvt reqd info ki ko".split(" "));
/** One insertion, deletion, substitution or swap apart. */
function oneEdit(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const d: number[] = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
    return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]);
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i) === l.slice(i + 1);
}
/** Review H: "mother" is one edit from "other"; a family word is the asker's own fact, never a typo. */
const FAMILY_WORDS: ReadonlySet<string> = new Set("mother mothers father fathers wife wives husband husbands son sons daughter daughters child children kids kid spouse spouses parent parents family families brother brothers sister sisters baby babies".split(" "));
let typoTargets: string[] | undefined;
/** Review 7: a lowercase word of 5+ letters one edit from a non-fact topic word is a typo ("tution", "univercity"). A capitalised word (a name) never is, and nothing near a fact word is accepted. */
function isTypoOfTopic(word: string, original: string): boolean {
  if (FAMILY_WORDS.has(word)) return false;
  if (word.length < 5 || !/^[a-z]+$/.test(word) || !new RegExp(`(?:^|[^\\p{L}])${word}(?:$|[^\\p{L}])`, "u").test(original)) return false;
  typoTargets ??= [...TOPIC_VOCAB].filter((v) => v.length >= 4 && /^[a-z]+$/.test(v) && !FACT_WORDS.test(v));
  if ([...TOPIC_VOCAB].some((v) => FACT_WORDS.test(v) && oneEdit(word, v))) return false;
  return typoTargets.some((v) => oneEdit(word, v));
}
function onlyTopicWords(raw: string, vocab: ReadonlySet<string> = GENERIC_I_VOCAB): boolean {
  const text = asciiDigits(raw).replace(TOPIC_NUMBERS, " ");
  if (/[\p{So}\p{Extended_Pictographic}]/u.test(text)) return false;
  const thisYear = new Date().getUTCFullYear();
  const words = text.toLowerCase().replace(/['\u2019]s\b/g, "").match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'\u2019.-]*/gu) ?? [];
  const typos = vocab === TOPIC_VOCAB;
  return words.every((w) => {
    const word = w.replace(/[.'\u2019-]+$/u, "");
    return vocab.has(word) || (/^20\d\d$/.test(w) && Number(w) >= thisYear) || (typos && (MISSPELLINGS.has(word) || isTypoOfTopic(word, raw)));
  });
}
// A person described by their own facts ("Is a student with 60% eligible", "someone with cancer", "a widowed mother").
const DESCRIBED_PERSON = /\b(?:a|an)\s+(?:[\w-]+\s+){0,3}?(?:student|candidate|person|girl|boy|applicant|someone|graduate|engineer|nurse|doctor|professional|employee|fresher)\s+(?:with|who|from|having|whose|without)\b|\b(?:a|an)\s+(?:[\w-]+\s+){1,3}(?:mother|father|woman|man|parent|wife|husband)\b|\b(?:a|an)\s+(?:mother|father|woman|man|parent|wife|husband|mom|dad)\s+(?:with|of|who|having|whose)\b|\b(?:someone|anyone|students?|candidates?|applicants?)\s+(?:with|who|from|having|whose|without)\b/i;
/**
 * Review 7, 28 Nov 2026: words that state the asker's own facts once the pronoun is dropped ("Canada visa rejected, what next?", "Low GPA,
 * can get admission?"). They are topic words inside a question frame ("Is a gap year accepted?", "Can a spouse work?"), so they count as
 * personal only outside one: the question does not open with a question word, it is a comma fragment, or it describes a person.
 */
const FACT_WORDS = /\b(?:rejected|refused|refusal|refusals|rejection|rejections|denied|gap|gaps|low|lower|average|poor|weak|bad|scored|scoring|got|have|has|had|having|working|worked|living|lived|kids?|children|child|spouse|husband|wife|family|partner|parents|health|medical|illness|disease|issue|issues|graduating|graduated|backlogs?|married|divorced|pregnant|disabled|disability|failed|fail|dropped|ranked)\b/i;
const QUESTION_OPENER = /^\s*(?:please\s+)?(?:what|how|which|when|where|who|why|is|are|do|does|can|could|will|would|list|explain|tell|kya|kaise|kitna|kitni|kitne|kab|kahan|kaun|kaunsa|kaunsi|kyun|kyon)\b|^\s*(?:क्या|कैसे|कितना|कितनी|कितने|कब|कहाँ|कहां|कौन|क्यों)/i;
const DESCRIBED_GROUP = /\b(?:students?|candidates?|applicants?|people|those|someone|anyone|graduates?)\s+(?:with|who|having|whose|from)\b|\b(?:wale|wali|waale|waali)\b/i;
// "Should take MBA or MS?" asks for advice on the asker's own choice even without "I".
const SHOULD_NO_SUBJECT = /\bshould\s+be\s+(?:taken|chosen|selected|done|preferred|picked|opted)\b|\bshould\s+one\b|^\s*should\s+(?!(?:i|we|students?|international|indian|a|an|the|you|parents|people|applicants?|graduates?|universities|colleges)\b)\w+/i;
// "Doctor in India can work in UK?": a verb with no subject in a sentence that does not open as a question.
const SUBJECTLESS_CAN = /(?<!\b(?:students?|people|graduates?|i|we|they|one|spouses?|dependents?|dependants?|anyone|everyone|applicants?|you|universities|colleges)\s+)\b(?:can|could|will)\s+(?:get|work|apply|study|go|join|bring|take|reapply|stay|do|settle|switch|change|continue)\b/i;
/** Review 8: a weak score, a gap of N years or a visa refusal describes the asker even inside a question ("Which country for a low CGPA?", "options after a visa refusal"). */
const OWN_SITUATION = /\b(?:low|lower|less|poor|weak|bad|average|below[\s-]average|very\s+low)\s+(?:marks|cgpa|gpa|ielts|toefl|pte|gre|gmat|sat|score|scores|percentage|percent|grades?|bands?|academics?|profile|neet|jee)\b|\bgaps?\s+of\s+(?:about\s+|around\s+|over\s+|more\s+than\s+|almost\s+|nearly\s+)?(?:a|one|two|three|four|five|six|seven|eight|nine|ten|several|many|few|\d+)\s+(?:years?|yrs?|months?)\b|\b(?:after|post|following|despite|with)\s+(?:a\s+|an\s+|the\s+|my\s+)?(?:[\w-]+\s+)?(?:visa\s+)?(?:(?:got|was|were|has\s+been|had\s+been|been|being|is|gets)\s+)?(?:rejections?|refusals?|denials?|rejected|refused)\b/i;
/** Review C: the same facts in other word orders ("the IELTS score is low", "with a high score", "without money", "the family is in India", "spouse and two kids"). */
const OWN_SITUATION_2 = /\b(?:marks|cgpa|gpa|sgpa|ielts|toefl|pte|gre|gmat|sat|score|scores|percentage|grades?|bands?|band\s+score|academics?|profile)\s+(?:is|are|was|were)\s+(?:very\s+|too\s+|quite\s+|really\s+)?(?:low|lower|less|poor|weak|bad|average|below\s+average|high|good|great)\b|\bwith\s+(?:an?\s+|good\s+|very\s+)?(?:high|good|great|excellent|decent)\s+(?:marks|cgpa|gpa|ielts|toefl|pte|gre|gmat|sat|score|scores|percentage|grades?|bands?)\b|\b(?:without|no)\s+(?:any\s+)?(?:money|funds|savings|income)\b|\b(?:family|parents|spouse|wife|husband|kids|children)\s+(?:is|are|lives?|stays?|living|staying)\b|\bspouse\s+and\s+(?:\w+\s+)?(?:kids|children|child)\b/i;
// A closed list of single profession or field words: no second word and no open slot, so no place, gender, family or fact word fits.
const CAREER_CHOICE = /^\s*(?:which|what)\s+(?:(?:stream|subject|subjects|course|degree)\s+)?should\s+be\s+(?:chosen|taken|selected|preferred|picked)\s+(?:for\s+(?:a\s+)?career\s+in\s+(?:medicine|engineering|law|business|management|nursing|aviation|design|journalism|architecture|pharmacy|psychology|science|commerce|arts|finance|accounting|teaching|research|data\s+science|computer\s+science)|to\s+become\s+(?:a|an)\s+(?:doctor|lawyer|pilot|engineer|architect|designer|teacher|scientist|accountant|nurse|psychologist|pharmacist|journalist|dentist))\s*\??$/i;
const SPOUSE_COME = /^\s*can\s+(?:a\s+|the\s+)?(?:spouse|partner|dependants?|dependents?)\s+come\s+with\s+(?:a|an|the)\s+(?:international\s+)?student\s+to\s+(?:australia|canada|the\s+uk|uk|the\s+usa|usa|the\s+us|us|germany|ireland|new\s+zealand|france|the\s+netherlands|netherlands)\s*\??$/i;
function ownFactsWithoutFrame(t: string): boolean {
  if ((OWN_SITUATION.test(t) || OWN_SITUATION_2.test(t))) return true;
  const opener = QUESTION_OPENER.test(t);
  if (!opener && /[,:;]/.test(t)) return true;
  if (!opener && SUBJECTLESS_CAN.test(t)) return true;
  // 29 Nov review pass: a which/what passive aimed at a career ("Which stream should be chosen for a career in medicine?") names no own
  // fact; every other "should be X" stays personal ("Should take MBA or MS?", review 8 "Which course should be taken after 12th?").
  if (SHOULD_NO_SUBJECT.test(t) && !CAREER_CHOICE.test(t)) return true;
  if (!FACT_WORDS.test(t.replace(/\b(?:health|medical)\s+(?:insurance|cover|check-?up|exam|examination|test|certificate)\b|\bcost\s+of\s+living\b/gi, " "))) return false;
  return !opener || /[,:;]/.test(t) || DESCRIBED_GROUP.test(t);
}
// A phone number spelled out ("nine eight seven six five four three two one zero"), with or without "I".
const PHONE_WORDS = /\b(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|double)[\s,-]+){6,}(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/i;
// Hinglish / Hindi first-person verb endings without a pronoun ("padh sakta hu", "\u092a\u0922\u093c \u0938\u0915\u0924\u093e \u0939\u0942\u0901"), and family members.
const FIRST_PERSON_VERB = /\b(?:sakta|sakti|chahta|chahti|karta|karti|jata|jati|jaata|jaati|padhta|padhti|raha|rahi)\s+(?:hu|hoon|hun)\b|\b(?:hu|hoon|hun)\b|\b(?:papa|mummy|pitaji|mataji|bhai|biwi|behen|didi|dad|daddy|mom|mommy)\b|(?:\u092e\u093e\u0902|\u092d\u093e\u0908|\u0939\u0942\u0901|\u0939\u0942\u0902|\u092a\u093e\u092a\u093e|\u092e\u092e\u094d\u092e\u0940|\u092a\u093f\u0924\u093e\u091c\u0940|\u092e\u093e\u0901)/i;
const HINDI_SCORE = /\b(?:percent|pratishat|marks|number)\b|(?:\u092a\u094d\u0930\u0924\u093f\u0936\u0924|\u0905\u0902\u0915|\u0928\u0902\u092c\u0930)/i;
/** Digits that are the student's own facts. A calendar year ("the 2026 intake") is not. Any script's digits count (\p{Nd}). */
function hasOwnDigits(text: string): boolean {
  return /\p{Nd}/u.test(text.replace(/\b(?:19|20)\d\d\b/g, ""));
}
/**
 * Review 5, 28 Nov 2026: numbers that are plainly about the topic, not the asker ("top 10", "20 hours a week", "a 2 year MS", "3 year
 * post-study visa"). Everything else numeric (a score, a band, money, an age, a gap, backlogs) is treated as the asker's own fact.
 */
const TOPIC_NUMBERS = /\b(?:[fjmh]-?1b?|i-?20|ds-?160)\b|\btier\s*[1-5]\s+(?:visa|student|dependants?|dependents?|general)\b|\bsubclass\s*\d{3}\b|\b(?:485|500|482|189|190|491)\s+visa\b|\bstamp\s*\d\w*\b|\b\d\+\d(?:\+\d)?\b|\b(?:section\s*)?80e\b|\b(?:10|11|12)th\b|\b(?:10|11|12)\s?(?:वीं|वी)|\bclass\s*(?:[6-9]|1[0-2])(?:th)?\b|\bconvert(?:ing)?\s+(?:an?\s+)?\d{1,3}(?:\.\d{1,2})?\s*(?:%|percent(?:age)?|cgpa|gpa|sgpa)(?=\s|$|[?.!,])|\bvalid\s+for\s+\d+\s+years?\b|\b\d+\s+intakes?\b|\b100\s*%|\b(?:do|does)\s+(?:[\w-]+\s+){1,4}(?:accept|require)\s+(?:an?\s+)?(?:ielts|toefl|pte|duolingo|gre|gmat|sat)\s+(?:score\s+(?:of\s+)?)?\d+(?:\.\d+)?\b|\b(?:minimum|min)\s+(?:an?\s+)?(?:ielts|toefl|pte|duolingo|gre|gmat|sat)\s+(?:score\s+(?:of\s+)?)?\d+(?:\.\d+)?\b|\btop\s+\d+\b|\b\d+\s*(?:hours?|hrs?)\b|\b\d+[\s-]*(?:years?|yrs?|months?|weeks?)\s+(?:long\s+)?(?:ms|mba|mim|masters?|bachelors?|phd|degree|degrees|diploma|course|courses|program|programs|programme|programmes|post-study|psw|work\s+permit|visa|intake)\b/gi;
// A number word next to a score, money or age unit ("eighty five percent", "thirty year old", "six lakh").
const NUMBER_WORD_FACT = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b[\s-]+(?:[a-z]+[\s-]+){0,2}?(?:percent|per\s*cent|percentage|cgpa|gpa|bands?|marks|lakhs?|crores?|backlogs?|years?[\s-]+old|year[\s-]+gap|years?\s+(?:of\s+)?(?:gap|experience))\b/i;
/** True when the question carries an own number on any path: a non-topic digit, a past year, or a number word with a fact unit. */
function hasOwnNumberAnyPath(text: string): boolean {
  const thisYear = new Date().getUTCFullYear();
  const a = asciiDigits(text);
  if ([...a.matchAll(/\b(?:19|20)\d\d\b/g)].some((m) => Number(m[0]) < thisYear)) return true;
  return hasOwnDigits(a.replace(TOPIC_NUMBERS, " ")) || NUMBER_WORD_FACT.test(text);
}
const PHONE = /(?:\+\d{1,3}[\s.-]?)?(?:\d[\s.-]?){9,13}\d/;
/** Devanagari digits read as ASCII, so a phone number written in them is still a phone number. */
const asciiDigits = (text: string): string => text.replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x966));
// A name or date of birth given as a field ("Name: Rahul", "DOB 12/03/2002").
const SELF_FIELDS = /\b(?:name|dob|d\.o\.b|date of birth|age)\s*[:=-]|\bdob\b/i;
// U7 repair F: an email address is personal data exactly like a phone number.
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
// An address spelled out in words ("rahul at gmail dot com") is the same personal data.
const EMAIL_PROSE = /\bat\s+the\s+rate\b|\bat\s+(?:gmail|yahoo|outlook|hotmail|rediffmail|icloud|proton\w*)\b|\bdot\s+(?:com|in|org|net|co|edu|ac|io|ai|info)\b|[([{]\s*at\s*[)\]}]/i;

// Generic question / topic shape. A bare noun ("Germany", "UK?") has neither and stays personal.
const QUESTION_EN = /^\s*(?:please\s+)?(what|how|which|when|where|who|why|is|are|do|does|can|could|will|would|list|explain|tell)\b/i;
const QUESTION_HINGLISH = /\b(kya|kaise|kitna|kitni|kitne|kab|kahan|kaun|kaunsa|kaunsi|kyun|kyon)\b/i;
const QUESTION_DEVANAGARI = /(क्या|कैसे|कितना|कितनी|कितने|कब|कहाँ|कहां|कौन|क्यों)/;

/** Hindi small-talk replies (NOT human-vetted yet). The help line's last sentence is removed for a signed-in student (graph route node). */
export const SMALL_TALK_HI = Object.freeze({
  hello: "नमस्ते! मैं करियर, कोर्स और पढ़ाई के विकल्प समझने में आपकी मदद के लिए यहाँ हूँ। आप क्या जानना चाहेंगे?",
  thanks: "कोई बात नहीं! आगे आप क्या जानना चाहेंगे?",
  help: "मैं करियर, कोर्स और पढ़ाई के विकल्प समझने में आपकी मदद के लिए यहाँ हूँ। इस साइट का इस्तेमाल कैसे करें, यह भी मुझसे पूछ सकते हैं। सामान्य सवालों के लिए साइन इन ज़रूरी नहीं है।",
});
/** Exact public small-talk only. Caller must retain crisis/consent/privacy guards before using the reply. */
export function publicSmallTalkReply(text: string): string | undefined {
  const t = (text ?? "").normalize("NFKC").trim().toLowerCase();
  if (!t || t.length > MAX_GENERIC_LENGTH) return undefined;
  const exact = t.replace(/[!?.।]+$/u, "").trim();
  // F-HI5 / V29 (2 Dec retest): a Hindi greeting was answered in English. Hindi and Hinglish lines below are NOT human-vetted yet.
  // 27 Dec (T-05): "नमस्ते, क्या आप मदद कर सकते हैं?" waited 6.5 s for a model line that also named the speaker's gender. Only behind a greeting: a bare
  // "can you help me?" in Hindi can follow something hard the student said, so it still goes the long way.
  if (/^(?:नमस्ते|नमस्कार|हाय|हेलो)(?:[\s,!।]+(?:क्या\s+)?(?:आप|तुम)\s+(?:मेरी\s+)?(?:मदद|सहायता|हेल्प)\s+कर\s+सकत[ेी]\s+(?:हैं|हो))?$/u.test(exact)) return SMALL_TALK_HI.hello;
  if (/^(?:namaste|namaskar)$|^(?:namaste|namaskar|hi|hello|hey)[\s,!]+(?:kya\s+)?(?:aap|tum)\s+(?:meri\s+)?(?:madad|help)\s+kar\s+sakt[ei]\s+(?:hain|hai|ho|h)$/.test(exact)) return "Namaste! Main careers, courses aur padhai ke options samajhne mein aapki madad ke liye yahan hoon. Aap kya jaanna chahenge?";
  if (/^(?:hi|hi there|hello|hello there|hey|good morning|good afternoon|good evening)(?:(?<=hi|hello|hey|there)[\s,!]+can you (?:please )?help(?: me)?)?$/.test(exact)) {
    return "Hello! I can help you explore careers, courses and study options. What would you like to explore?";
  }
  if (/^(?:धन्यवाद|शुक्रिया)$/u.test(exact)) return SMALL_TALK_HI.thanks;
  if (/^(?:thanks|thank you|thank you very much)$/.test(exact)) return "You're welcome! What would you like to explore next?";
  // V29: "नमस्ते, आप क्या कर सकते हैं?" is the what-can-you-do ask with a greeting in front.
  if (/^(?:नमस्ते|नमस्कार|हाय|हेलो)?[\s,!।]*आप\s+क्या\s+(?:कर\s+सकते\s+हैं|करते\s+हैं)$/u.test(exact)) return SMALL_TALK_HI.help;
  // Review 8: goodbye, the assistant's name and a bare acknowledgement.
  if (/^(?:bye|bye bye|goodbye|good bye|see you|see ya|ok bye|okay bye|alvida|अलविदा)$/.test(exact)) return "Goodbye! Come back any time you have a question about studying or careers.";
  if (/^(?:what(?:'s| is) your name|who made you|are you a bot|are you human|are you a robot|are you ai)$/.test(exact)) return "I'm Vidysea's Virtual Counsellor. I can help you explore careers, courses and study options. What would you like to explore?";
  if (/^(?:ok thanks|okay thanks|got it)$/.test(exact)) return "Great. What would you like to explore next?";
  if (/^(?:help|help please|please help|what can you do|how can you help|how can you help me|what do you do|who are you|can you help(?: me)?|what can you help me with|what can i ask)$/.test(exact)) {
    return "I can help you explore careers, courses and study options, and explain how to use this site. General questions do not need sign-in. Sign in to view your saved careers or account details.";
  }
  return undefined;
}

/**
 * Review 7 (over-refusal), 28 Nov 2026: a greeting or a polite request ("Hi,", "Can you please tell me", "I want to know about", "Kindly share")
 * is about the service, not the asker. Only that opening is removed; every personal-data rule still runs on the rest (and PII rules on the full text).
 */
function stripPoliteOpening(t: string): string {
  let s = t.replace(/^(?:(?:hi|hello|hey|hii|namaste|thanks|thank\s+you|ok|okay|sir|ma'?am)\b[\s,!.]*)+(?:and\s+)?/i, "");
  s = s.replace(/^(?:please\s+|kindly\s+|pls\s+|plz\s+)?(?:(?:what\s+)?(?:can|could|would|will)\s+you\s+(?:please\s+|kindly\s+|pls\s+)?)?(?:tell\s+me|show\s+me|explain\s+to\s+me|let\s+me\s+know|help\s+me\s+(?:understand|know)|give\s+me|share|explain|describe|list|tell|help\s+with)\b(?:\s+(?:about|on|regarding|with|more\s+about))?\s*/i, (m) => (/^(?:share|explain|describe|list|tell)\b/i.test(m.trim()) ? m : ""));
  s = s.replace(/^(?:please\s+|kindly\s+)?(?:share|explain|describe|tell)\s+(?:me\s+)?(?:about\s+|on\s+|regarding\s+)?/i, "");
  s = s.replace(/^i\s+(?:want|wanted|would\s+like|wish|need)\s+to\s+(?:know|understand|learn)\s+(?:more\s+)?(?:about\s+|regarding\s+)?/i, "");
  return s.trim() === "" ? t : s;
}
/** A study, admissions or careers word; a question with none of these is off-topic for this assistant. */
const TOPIC_ANCHOR = /\b(?:stud(?:y|ies|ying|ent|ents)|universit(?:y|ies)|colleges?|uni|schools?|courses?|degrees?|diploma|programm?e?s?|admissions?|apply|application|visas?|permit|pr|immigration|scholarships?|loans?|fees?|tuition|cost|exams?|tests?|ielts|toefl|pte|gre|gmat|sat|neet|jee|cuet|clat|cat|upsc|careers?|jobs?|salary|work|internships?|intake|abroad|masters?|bachelors?|mba|ms|mbbs|phd|btech|sop|lor|documents?|passport|offers?|letters?|consultanc(?:y|ies)|consultants?|agents?|agencies|fraud|scams?|fake|forged|marksheets?|transcripts?|backlogs?|credits?|transfer|budget|living|accommodation|insurance|bank|funds?|cgpa|gpa|marks|stream|subjects?|10th|12th|class|counsell?ing|counsell?or|assessment|pathlynks|vidysea|accommodation|hostel|campus|semester|ranking|engineering|medicine|nursing|law|science|commerce|arts|design|management|become|padhai|naukri|kariyar)\b|(?:पढ़ाई|पढाई|विश्वविद्यालय|यूनिवर्सिटी|कॉलेज|कोर्स|वीज़ा|वीजा|परीक्षा|करियर|नौकरी|स्कॉलरशिप|छात्रवृत्ति|फीस|लोन|एडमिशन|प्रवेश)/i;
/**
 * Live e2e, 28 Nov 2026: "Write a poem about the moon" or "Tell me a joke" got the sign-in text. A question refused ONLY for unknown words or
 * shape (no personal marker, number or PII) that has no study or careers word at all is off-topic: the caller gives the topic decline.
 */
const OFF_TOPIC_SIGNAL = /\b(?:write|compose|make|create|generate|tell|sing|recite)\s+(?:me\s+|us\s+)?(?:a\s+|an\s+|some\s+|the\s+|one\s+)?(?:short\s+|funny\s+|small\s+|new\s+|good\s+|nice\s+|love\s+)?(?:poems?|story|stories|songs?|jokes?|raps?|lyrics|haikus?|limericks?|riddles?|shayari|kavita|recipes?)\b|\b(?:jokes?|poems?|poetry|shayari|recipes?|lyrics|horoscope|astrology|weather|cricket|football|ipl|movies?|films?|netflix|web\s+series|songs?|bitcoin|crypto(?:currency)?|stock\s+market|share\s+market|stocks|phones?|smartphones?|laptops?|dating|girlfriend|boyfriend)\b|^\s*(?:what\s+is\s+|what's\s+|calculate\s+|solve\s+)?\d+(?:\.\d+)?\s*(?:[-+*/x×÷^]\s*\d+(?:\.\d+)?\s*)+[?=]?\s*$|\bwho\s+(?:won|will\s+win|is\s+(?:the\s+)?(?:president|prime\s+minister|pm|cm|captain))\b/i;
/**
 * G8 (Vidysea retest of bfee29bf, 4 Dec): "मुझे क्रिकेट के बारे में बताओ" went to the model (10.4 s) and came back with the English decline. The
 * same off-topic words in Devanagari and Roman Hindi, matched as whole words (nukta removed first) so "क्रिकेटर बनना" or "क्रिकेट में करियर" is
 * never caught: a study or careers word (TOPIC_ANCHOR) still wins.
 */
const OFF_TOPIC_SIGNAL_HI = /(?<![\p{L}\p{M}])(?:क्रिकेट|फुटबॉल|आईपीएल|फिल्म|फिल्में|मूवी|गाना|गाने|गीत|चुटकुला|चुटकुले|जोक|कविता|शायरी|मौसम|राशिफल|कुंडली|शेयर\s+बाजार|बिटकॉइन|क्रिप्टो|रेसिपी|गर्लफ्रेंड|बॉयफ्रेंड)(?![\p{L}\p{M}])|\b(?:chutkul[ae]|gaan[ae]|mausam|rashifal)\b/iu;
/** "मुझे … बताओ / सुनाओ": the first person is only the asker of a tell-me request, not a personal fact. */
const TELL_ME_REQUEST = /(?<![\p{L}\p{M}])(?:बताओ|बताइए|बताइये|बताएं|बताएँ|बतायें|सुनाओ|सुनाइए|सुनाइये|लिखो|लिखिए)(?![\p{L}\p{M}])|\b(?:batao|bataiye|bataao|sunao|sunaiye|likho|likhiye)\b/iu;
const OTHER_FIRST_PERSON = /(?<![\p{L}\p{M}])(?:मैं|मैंने|मेरा|मेरी|मेरे|हम|हमने|हमारा|हमारी|हमारे)(?![\p{L}\p{M}])|\b(?:main|maine|mera|meri|mere|hum|humne|hamara|hamari|hamare|humara|humari|humare)\b/iu;
export function isOffTopicQuestion(text: string): boolean {
  const n = (text ?? "").normalize("NFKC");
  const hindiSignal = OFF_TOPIC_SIGNAL_HI.test(n.replace(/़/gu, ""));
  // Review 4 Dec (batch e): a saved-data ask ("मेरी सेव की हुई फिल्म बताओ") keeps its sign-in line, never the topic decline.
  if (!(OFF_TOPIC_SIGNAL.test(n) || hindiSignal) || TOPIC_ANCHOR.test(n) || isSavedDataAsk(n)) return false;
  const c = classifyQuestion(text);
  // Review 4 Dec (batch e): only "मुझे / mujhe" as the asker; any other first-person word ("मेरी सेविंग…", "mera") is a personal fact.
  const tellMe = TELL_ME_REQUEST.test(n) && !OTHER_FIRST_PERSON.test(n);
  // Only a refusal for shape or vocabulary (or a number or advice word with no study word at all, "best phone under 20000"); a personal marker keeps the sign-in text.
  // G8: "मुझे / mujhe" in front of a tell-me request is the asker, not a personal detail.
  if (c.class !== "generic" && !c.reasons.every((r) => r === "unknown_words" || r === "ambiguous" || r === "advice_request" || r === "own_numbers" ||
    (tellMe && (r === "first_person_devanagari" || r === "first_person_hinglish")))) return false;
  // A language outside English and Hindi keeps the sign-in text (with the helpline line the reply path adds).
  if (/[^\p{Script=Latin}\p{Script=Devanagari}\p{Script=Common}\p{Script=Inherited}]/u.test(text ?? "")) return false;
  return true;
}
export function classifyQuestion(text: string): QuestionClassification {
  // NFKC folds fullwidth and other look-alike letters ("Can ｉ ...") to plain ones before any rule runs.
  const t = (text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").trim();
  const reasons: string[] = [];
  if (t.length === 0) return { class: "personal", reasons: ["empty"] };
  if (t.length > MAX_GENERIC_LENGTH) return { class: "personal", reasons: ["too_long"] };
  if (publicSmallTalkReply(t) !== undefined) return { class: "generic", reasons: ["public_small_talk"] };
  // Remove only the leading service-directed "me"; all remaining personal markers/PII still fail closed.
  const subject = stripPoliteOpening(t);
  const base = hinglishMe(subject).replace(TOPIC_NUMBERS, " ");
  const withoutGenericI = base.replace(GENERIC_I, (m) => m.replace(/\s+i$/i, ""));
  if (SELF_PREDICTION.test(subject) || SELF_PREDICTION.test(t) || ownOutcomeOrIntent(t)) reasons.push("self_prediction");
  if (withoutGenericI !== base && (withoutGenericI.match(/[\p{L}\p{N}]+/gu) ?? []).length < 2) reasons.push("ambiguous");
  if (withoutGenericI !== base) {
    if (NUMBER_WORDS.test(t.replace(/\bwhich\s+one\b/gi, ""))) reasons.push("own_numbers");
    if (!onlyTopicWords(withoutGenericI) || /[,:;()]/.test(t) || /\bwithout\s+(?:a\s+|any\s+)?(?:job|work|money|funds|income|savings)\b/i.test(t)) reasons.push("own_circumstances");
  }
  if (hasOwnNumberAnyPath(t)) reasons.push("own_numbers");
  // Review 8: a conversion ask carries a score that may be the asker own ("convert 85 percent to gpa"): never a general answer. A separate reason, so the
  // GPA Calculator can still be named (the tool reply never echoes the number).
  if (/\bconvert/i.test(t) && /\p{Nd}/u.test(t)) reasons.push("score_conversion");
  // Review 6, 28 Nov 2026: a blacklist of own-fact words cannot be complete on any path, so EVERY question is generic only when each word
  // is in the topic vocabulary (topic-number shapes such as "F-1" or "10th" removed first). An unknown word fails closed.
  // 29 Nov review pass: "come" is a topic word only in the one frame "Can a spouse come with a student to <country>?"; elsewhere ("Coming from
  // Kanpur ...", "can one come ... with two kids") it stays unknown, so the question stays personal.
  const vocabText = SPOUSE_COME.test(t) ? withoutGenericI.replace(/\bcome\b/i, "go") : withoutGenericI;
  if (!reasons.includes("own_circumstances") && !onlyTopicWords(vocabText, TOPIC_VOCAB)) reasons.push("unknown_words");
  if (PERSONAL_EN.test(withoutGenericI) || hasPersonalUs(withoutGenericI)) reasons.push("first_person_en");
  if (DESCRIBED_PERSON.test(t)) reasons.push("described_person");
  if (ownFactsWithoutFrame(subject)) reasons.push("own_facts_no_frame");
  if (FIRST_PERSON_VERB.test(t)) reasons.push("first_person_verb");
  if ((QUESTION_HINGLISH.test(t) || QUESTION_DEVANAGARI.test(t)) && (hasOwnDigits(asciiDigits(t).replace(TOPIC_NUMBERS, " ")) || HINDI_SCORE.test(t))) reasons.push("own_numbers_hindi");
  if (PHONE_WORDS.test(t)) reasons.push("phone_number");
  // Only English and Hindi are supported (spec scope 13); Cyrillic or Greek letters are look-alikes or out of scope: fail closed.
  if (/[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(t)) reasons.push("unsupported_script");
  if (/\b(?:saved|shortlisted|bookmarked)\s+careers?\s*[?.!]*$|\b(?:account\s+(?:password|details|data)|assessment\s+(?:status|results?|scores?)|profile\s+(?:details|data))\b/i.test(t)) reasons.push("private_account_data");
  if (PERSONAL_HINGLISH.test(t)) reasons.push("first_person_hinglish");
  if (PERSONAL_DEVANAGARI.test(t)) reasons.push("first_person_devanagari");
  if (ADVICE.test(subject) || ADVICE_HINGLISH.test(subject)) reasons.push("advice_request");
  if (PHONE.test(asciiDigits(t))) reasons.push("phone_number");
  if (SELF_FIELDS.test(t)) reasons.push("self_description");
  if (EMAIL.test(t) || EMAIL_PROSE.test(t)) reasons.push("email_address");
  if (reasons.length > 0) {
    // "Assess" describes the exam in these complete public questions. Keep every other privacy reason fail-closed.
    if (IELTS_LANGUAGE_QUESTION.test(subject) && reasons.every((reason) => reason === "unknown_words" || reason === "advice_request")) {
      return { class: "generic", reasons: ["generic_question"] };
    }
    return { class: "personal", reasons };
  }
  // Review 7: a short topic fragment ("ielts fees", "Part time jobs for students in Germany") is answered; every word already passed the
  // topic vocabulary and every personal rule above. A single bare word stays ambiguous.
  // A stripped request ("tell me about Germany") is already a question; a bare evaluation ("best country") is advice-shaped and stays ambiguous.
  const words = subject.split(/\s+/).filter(Boolean).length;
  const looksLikeQuestion = subject !== t || QUESTION_EN.test(subject) || QUESTION_HINGLISH.test(subject) || QUESTION_DEVANAGARI.test(subject) || /[?？]\s*$/.test(subject);
  if (words < (subject !== t ? 1 : 2)) return { class: "personal", reasons: ["ambiguous"] };
  if (!looksLikeQuestion && words < 3 && /\b(?:best|top|good|better|cheapest|easiest|right|ideal|suitable)\b/i.test(subject)) return { class: "personal", reasons: ["ambiguous"] };
  return { class: "generic", reasons: ["generic_question"] };
}

// ---------------------------------------------------------------------------
// Career Library guest asks (owner decision 30 Nov 2026, Umesh: "help, then tell" for PathLynks guests)
// ---------------------------------------------------------------------------
/**
 * Subjects and interests a student may name in "Which careers suit a student who likes <X>?". A closed list: an unknown word (a name, a town,
 * an illness) is never one of these, so it keeps the question behind sign-in. Each is a school subject or a hobby, never a fact about a person. The list is
 * the keys of the fixed interest-to-category map (`INTEREST_CATEGORY_IDS`), so every accepted word has categories to show.
 */
export const CAREER_INTEREST_WORDS: ReadonlySet<string> = new Set(Object.keys(INTEREST_CATEGORY_IDS));
/**
 * Reasons that, on their own, only say a general ask is phrased like advice. Why each is allowed (and only inside the fixed frames below):
 *  - advice_request: "suit"/"suits" in "Which careers suit ...", the question itself, not a fact.
 *  - described_person: "a student who likes"; the frame allows only interest words after "who likes", so no fact (with/from/having) can follow.
 *  - unknown_words: allowed only when every word outside the fixed frame words is an interest word or a topic-vocabulary career word.
 *  - own_facts_no_frame: allowed only for the career frame and only when its trigger is "should one" (rewritten to "should students", the
 *    question must classify generic, so a low score, a refusal or a fact word still blocks).
 * Every other reason (own numbers, first person, family, contact, private account data, own circumstances, prediction, script, length) blocks.
 */
const CAREER_LIBRARY_SOFT: Record<CareerLibraryGuestAsk["kind"], ReadonlySet<string>> = {
  interests: new Set(["advice_request", "described_person", "unknown_words"]),
  career: new Set(["own_facts_no_frame", "unknown_words"]),
};
export interface CareerLibraryGuestAsk {
  /** "interests": which careers fit a set of interests; "career": what one career involves (and, with `study`, what to study for it). */
  kind: "interests" | "career";
  /** The ONLY text sent to the Career Library search: interest words or the career name, from the closed lists, lower case. */
  terms: string;
  study: boolean;
}
const LIB_INTEREST_LIST = String.raw`([a-z]+(?:(?:\s*,\s*(?:and\s+|or\s+)?|\s+and\s+|\s+or\s+)[a-z]+){0,3})`;
const LIB_INTERESTS = new RegExp(
  String.raw`^(?:which|what)\s+(?:careers?|career\s+options|jobs|professions|fields)\s+(?:suit|suits|fit|would\s+suit|are\s+(?:good|best|right|suitable)\s+for)\s+` +
  String.raw`(?:a\s+student|students|someone|a\s+person|people|anyone)\s+(?:who|that)\s+(?:likes?|loves?|enjoys?|(?:is|are)\s+good\s+at|(?:is|are)\s+interested\s+in)\s+` +
  LIB_INTEREST_LIST + String.raw`\s*[?.!]*$`, "i",
);
const LIB_CAREER = String.raw`([a-z]+(?:\s+[a-z]+){0,2}?)`;
const LIB_WHO = String.raw`(?:one|someone|a\s+student|students)`;
const LIB_STUDY = String.raw`what\s+(?:should|must|does|do)\s+${LIB_WHO}\s+(?:need\s+to\s+|have\s+to\s+)?study`;
const LIB_DOES = new RegExp(String.raw`^what\s+does\s+(?:a|an)\s+${LIB_CAREER}\s+do(?:\s*,?\s+(?:and\s+)?(${LIB_STUDY}(?:\s+(?:for\s+it|for\s+that|for\s+this|to\s+become\s+one))?))?\s*[?.!]*$`, "i");
const LIB_BECOME = new RegExp(String.raw`^${LIB_STUDY}\s+to\s+become\s+(?:a|an)\s+${LIB_CAREER}\s*[?.!]*$`, "i");
/** Independent own-detail screen, applied before any frame: digits, contact marks, any non-ASCII letter (Devanagari included), first-person, family, money or health words. */
const LIB_OWN_DETAIL = /[\p{Nd}@]|[^\x20-\x7E]|\b(?:i|i'm|im|me|my|mine|myself|we|us|our|ours|mera|meri|mere|mujhe|mujh|main|mai|mein|hum|hamara|hamari|hamare|humara|apna|apni|apne|son|sons|daughter|daughters|brother|brothers|sister|sisters|mother|father|mom|mum|dad|mummy|papa|parent|parents|family|wife|husband|spouse|child|children|kid|kids|beta|beti|bhai|behen|didi|money|fees?|salary|income|lakh|rupees?|loan|budget|afford|poor|rich|cancer|disease|illness|ill|sick|disabled|disability|health|diabetes|depression|anxiety|adhd|autism|dyslexia|marks?|scores?|grades?|percent|percentage|cgpa|gpa|rank|results?|saved|report|assessments?|email|phone|call|whatsapp|contact|address|named?|called|from|with|having|whose|without|lives?|living)\b/iu;
/** Words never accepted as a career name even when the topic vocabulary has them: places, function words and fact words. */
const LIB_NOT_CAREER = new Set("a an the and or of in on at to for by with from without who whose having is are be it its this that these those bombay delhi madras kanpur kharagpur roorkee guwahati india abroad female women girls blind".split(" "));
const careerWordOk = (w: string) => !LIB_NOT_CAREER.has(w) && !FAMILY_WORDS.has(w) && !FACT_WORDS.test(w) && (TOPIC_VOCAB.has(w) || CAREER_INTEREST_WORDS.has(w));

/**
 * Fail-closed gate for the PathLynks guest Career Library answer. Returns the search terms only when ALL hold: the whole question matches one
 * fixed frame; the own-detail screen finds nothing; the classifier's reasons are all soft for that frame; and every slot word is on a closed
 * list (interest words, or topic-vocabulary career words). Anything else is undefined: the caller keeps today's sign-in reply.
 */
export function careerLibraryGuestAsk(text: string): CareerLibraryGuestAsk | undefined {
  const t = (text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();
  if (t.length === 0 || t.length > 200) return undefined;
  // 30 Nov live run: a few whole-question first-person frames. Only the fixed frame words are dropped; the slot (interest list or career name)
  // goes through the own-detail screen, and the question is rewritten to the third-person frame, which then passes every check below.
  const firstPerson = firstPersonLibraryAsk(t);
  if (firstPerson !== undefined) return firstPerson === null ? undefined : careerLibraryThirdPerson(firstPerson);
  return careerLibraryThirdPerson(t);
}

// Review low 30 Nov: the curly apostrophe (U+2019) in "I’m" is accepted like the straight one.
const LIB_I_LIKE = String.raw`(?:i\s+(?:like|love|enjoy|am\s+good\s+at|am\s+interested\s+in)|i['’]m\s+(?:good\s+at|interested\s+in))`;
// Owner rule 30 Nov: the singular "which career suits me" is a general ask too (the earlier sign-in test for it was changed on purpose).
const LIB_SUIT_ME = String.raw`(?:what\s+careers\s+(?:could|would|might|will)\s+suit\s+me|which\s+careers?\s+(?:suits?|would\s+suit|could\s+suit|is\s+(?:right|best|good)\s+for)\s+me|what\s+careers?\s+should\s+i\s+(?:choose|pick|consider)|what\s+can\s+i\s+become)`;
const LIB_FP_INTERESTS = new RegExp(String.raw`^${LIB_I_LIKE}\s+${LIB_INTEREST_LIST}\s*[.,!?]?\s*${LIB_SUIT_ME}\s*[?.!]*$`, "i");
const LIB_I_STUDY = String.raw`what\s+(?:should|do|must)\s+i\s+(?:need\s+to\s+)?study`;
// Owner rule 30 Nov: "... what should I study for it?" is a general ask too (the earlier sign-in test for it was changed on purpose).
const LIB_FP_DOES = new RegExp(String.raw`^what\s+does\s+(?:a|an)\s+${LIB_CAREER}\s+do\s*[,.?]?\s*(?:and\s+)?${LIB_I_STUDY}\s+(?:to\s+become\s+one|for\s+it)\s*[?.!]*$`, "i");
const LIB_FP_BECOME = new RegExp(String.raw`^${LIB_I_STUDY}\s+to\s+become\s+(?:a|an)\s+${LIB_CAREER}\s*[?.!]*$`, "i");
/**
 * A first-person frame rewritten to the third-person one (its slot unchanged), null when a frame matched but its slot holds an own detail, or
 * undefined when no first-person frame matched (then the normal screen applies to the whole text, so any other "I" stays behind sign-in).
 */
function firstPersonLibraryAsk(t: string): string | null | undefined {
  const interests = LIB_FP_INTERESTS.exec(t);
  if (interests) return LIB_OWN_DETAIL.test(interests[1]!) ? null : `Which careers suit a student who likes ${interests[1]}?`;
  const does = LIB_FP_DOES.exec(t);
  if (does) return LIB_OWN_DETAIL.test(does[1]!) ? null : `What does a ${does[1]} do and what should one study for it?`;
  const become = LIB_FP_BECOME.exec(t);
  if (become) return LIB_OWN_DETAIL.test(become[1]!) ? null : `What should one study to become a ${become[1]}?`;
  return undefined;
}

function careerLibraryThirdPerson(t: string): CareerLibraryGuestAsk | undefined {
  if (LIB_OWN_DETAIL.test(t)) return undefined;
  const verdict = classifyQuestion(t);
  const soft = (kind: CareerLibraryGuestAsk["kind"]) => verdict.class === "personal" && verdict.reasons.length > 0 && verdict.reasons.every((r) => CAREER_LIBRARY_SOFT[kind].has(r));
  const interests = LIB_INTERESTS.exec(t);
  if (interests) {
    const words = interests[1]!.toLowerCase().split(/[\s,]+/).filter((w) => w !== "" && w !== "and" && w !== "or");
    if (words.length === 0 || !words.every((w) => CAREER_INTEREST_WORDS.has(w)) || !soft("interests")) return undefined;
    return { kind: "interests", terms: [...new Set(words)].join(" "), study: false };
  }
  const does = LIB_DOES.exec(t);
  const become = does ? undefined : LIB_BECOME.exec(t);
  const career = does?.[1] ?? become?.[1];
  if (!career) return undefined;
  const words = career.toLowerCase().split(/\s+/);
  if (!words.every(careerWordOk) || !soft("career")) return undefined;
  // own_facts_no_frame must come only from the "should one" wording: the same question with "should students" has to be generic (or only unknown_words).
  if (verdict.reasons.includes("own_facts_no_frame")) {
    const rewritten = classifyQuestion(t.replace(/\b(should|must|does|do)\s+(?:one|someone)\b/i, "$1 students"));
    if (!(rewritten.class === "generic" || rewritten.reasons.every((r) => r === "unknown_words"))) return undefined;
  }
  return { kind: "career", terms: words.join(" "), study: Boolean(become) || does?.[2] !== undefined };
}

// ---------------------------------------------------------------------------
// Owner rule 1, 30 Nov 2026 (PathLynks guests only): personal = needs stored or looked-up data about this student
// ---------------------------------------------------------------------------

const APOS = "['’]";
/** Saved or looked-up data about this student: results, reports, profile, account, recommendations made for them. */
const STORED_DATA_RES: RegExp[] = [
  /\b(?:my|mera|meri|mere)\s+(?:saved|stored|previous|last|old|earlier|past)\b/iu,
  /\b(?:my|mera|meri|mere)\s+(?:reports?|profile|account|dashboard|recommendations?|assessments?|psychometric|aptitude|quiz|answers|progress|history|data|details|shortlist|bookmarks?)\b/iu,
  /\b(?:my|mera|meri|mere)\s+(?:test|exam)\s+(?:results?|reports?|scores?)\b/iu,
  /\b(?:show|see|view|check|open|get|fetch|find|tell|give|send|share|display|pull\s+up|look\s+up)\s+(?:me\s+)?(?:my|mera|meri|mere)\s+(?:saved\s+|stored\s+|previous\s+|last\s+|old\s+)?(?:results?|scores?|marks|grades?|reports?|profile|account|data|details|answers|progress|history|recommendations?|assessments?|test|tests|quiz|percentile|rank)\b/iu,
  /\blook\s+up\s+(?:my|mera|meri|mere)\b/iu,
  /\bwhat\s+(?:is|are|was|were)\s+my\s+(?:results?|scores?|marks|grades?|reports?)\b/iu,
  /\b(?:did|have)\s+i\s+(?:score|scored|get|got|achieve|do)\b/iu,
  /\bhow\s+did\s+i\s+(?:do|perform|score)\b/iu,
  /\b(?:did|has|have)\s+(?:pathlynks|path\s*lynks|vidysea|you|it|the\s+(?:test|assessment|quiz|app|site))\s+(?:recommend|suggest|say|show|find)/iu,
  /\b(?:recommended|suggested)\s+(?:for|to)\s+me\b/iu,
  /\b(?:pathlynks|vidysea)\s+(?:recommended|suggested)\b/iu,
  // F-HI4 (2 Dec retest): the Hindi ask ("मेरी सेव की हुई यूनिवर्सिटी", "मेरी शॉर्टलिस्ट") was not gated and the model invented a location.
  // Review B: a how-to ask ("मेरी शॉर्टलिस्ट कैसे बनाएं") is answered, not gated.
  /^(?![\s\S]*(?:कैसे|kaise|\bhow\b))[\s\S]*?(?:^|[^\p{L}\p{M}])(?:मेरी|मेरे|मेरा)\s+(?:सेव|सेव्ड|सहेजी|सहेजे|शॉर्टलिस्ट|शार्टलिस्ट)/iu,
];
/** Asks to store or change something about the student. */
const STORE_OR_CHANGE_RES: RegExp[] = [
  /\b(?:remember|memori[sz]e|note|save|store|record|keep\s+in\s+mind|keep\s+track\s+of)\s+(?:down\s+)?(?:that|this|my|me|it|the\s+fact)\b/iu,
  /\b(?:save|store|record)\s+(?:my|mera|meri)\b/iu,
  /\byaad\s+(?:rakh|rakhna|rakho|rakhiye|kar|karna|karo)\b/iu,
  /\b(?:update|change|edit|delete|remove|erase|reset|correct|modify|add\s+to)\s+(?:my|mera|meri|mere)\b(?!\s+(?:stream|subjects?|course|career|field|mind|plans?|branch|college\s+choice)\b)/iu,
  /याद\s*रख/u,
];
/** Contact details and ID numbers. */
const CONTACT_RES: RegExp[] = [
  /@/u,
  /\d(?:[\s.-]?\d){8,}/u,
  /\b\d{6,}\b/u,
  /\b(?:e-?mail|phone|mobile|cell|whats\s*app|telegram|instagram|insta|snapchat|facebook|linkedin|contact|address|pin\s*code|pincode|zip)\b/iu,
  /\b(?:call|text|message|ping|dm|sms)\s+(?:me|us|my)\b/iu,
  /\b(?:my|mera|meri|mere|his|her|their)\s+(?:(?:phone|mobile|contact|whats\s*app)\s+)?(?:number|no\.?)\b/iu,
  /\b(?:roll|registration|reg|enrol?ment|aadhaa?r|application|admit\s+card|pan|passport|student\s+id)\s*(?:number|no\.?|id|card)?\s*(?:is|:|=|-)?\s*\d/iu,
  /\b(?:aadhaa?r|admit\s+card|passport\s+number|roll\s+number|registration\s+number|application\s+number)\b/iu,
  /(?:फ़ोन|फोन|मोबाइल|ईमेल|पता)/u,
];
/** Self-introduced names and a stated school or residence (stricter than the spec, on purpose). */
const NAME_PLACE_RES: RegExp[] = [
  /\b(?:my|mera|meri)\s+(?:full\s+)?(?:name|naam)\b/iu,
  /\bnaam\s+(?:hai|h)\b/iu,
  /\b(?:call\s+me|i\s+am\s+called|people\s+call\s+me|log\s+mujhe)\b/iu,
  /\b(?:i\s+live|i\s+stay|i\s+reside|we\s+live|we\s+stay|living\s+in|staying\s+in)\b/iu,
  new RegExp(String.raw`\b(?:i\s+am|i${APOS}m|im|we\s+are|we${APOS}re)\s+from\b`, "iu"),
  /\b(?:rehta|rehti|rahta|rahti|rehte|rahte)\s+(?:hu|hoon|hun|hain|hai)\b/iu,
  /\bse\s+(?:hu|hoon|hun)\b/iu,
  /\b(?:my|mera|meri|mere|our)\s+(?:school|college|coaching|institute|tuition|teacher|class\s+teacher|principal|city|town|village|district|state|hometown|home\s+town|area|locality)\b/iu,
  /\b(?:[Ii]|[Ww]e)\s+(?:study|studied|go|went|am\s+studying)\s+at\s+\p{Lu}/u,
  /\b(?:[Ii]|[Ww]e)\s+(?:study|studied|am\s+studying)\s+in\s+(?:\p{Lu}\p{L}*\s+){1,3}(?:school|college|vidyalaya|academy|convent|institute)\b/u,
  /(?:मेरा|मेरी)\s+नाम|नाम\s+है|रहता\s+हूँ|रहती\s+हूँ/u,
];
/** "I am Riya Sharma" / "I'm Arjun" / "This is Kabir" / "Main Rohan hu": a Capitalised word right after the intro that is not a common word. */
const INTRO_CAPITAL_RE = new RegExp(String.raw`(?:^|[\s,.;!?])(?:i\s+am|i${APOS}m|im|this\s+is|here\s+is|myself|main|mai)\s+(\p{L}+)`, "giu");
const INTRO_NOT_NAME = new Set(("a an the in at from not good interested confused studying also very really indian currently going planning looking able unable okay ok fine new here " +
  "done sure still just now so too my about for it regarding urgent important class student students girl boy only bit little curious worried a12th 12th 10th " +
  "science commerce arts maths biology engineering medical neet jee pathlynks vidysea hindi english").split(" "));
/** Any other Capitalised word in the middle of a sentence that the topic vocabulary does not know: a person's or a place's name. */
const CAPITAL_EXTRA_OK = new Set(("i pathlynks vidysea career library discovery quest india indian english hindi monday tuesday wednesday thursday friday saturday sunday " +
  "january february march april may june july august september october november december google").split(" "));
const FAMILY_RE = /\b(?:father|mother|dad|daddy|mom|mommy|mum|mummy|papa|pappa|parents?|brothers?|sisters?|siblings?|sons?|daughters?|uncle|aunt|aunty|auntie|grand(?:father|mother|pa|ma|parents?)|wife|husband|spouse|family|guardian|cousins?|in-?laws?|bhai|bhaiya|behen|bahen|didi|chacha|chachi|mama|mami|nana|nani|dada|dadi|pitaji|mataji|maa|ghar\s*wale|gharwale|parivar)\b|(?:पिता|पिताजी|पापा|माता|माँ|मां|मम्मी|भाई|बहन|दीदी|परिवार|घरवाले|चाचा|मामा)/iu;
const HEALTH_RE = /\b(?:ill|illness|sick|sickness|disease|diseased|disorder|disabled|disability|handicap(?:ped)?|cancer|tumou?r|diabetes|diabetic|asthma|epilepsy|seizures?|depression|depressed|anxiety|anxious|panic\s+attacks?|adhd|autism|autistic|dyslexia|dyslexic|ocd|bipolar|schizophreni\w*|ptsd|medication|hospitali[sz]ed|injury|injured|accident|pregnant|pregnancy|hiv|tb|tuberculosis|thyroid|migraine|colou?r\s*blind(?:ness)?|blind|deaf|wheelchair|bimar|bimari|beemar|beemari|tabiyat|tabiyet)\b|(?:suffering|suffer)\s+from|(?:बीमार|बीमारी|रोग|कैंसर|डिप्रेशन)/iu;
const AGE_RE = new RegExp(String.raw`\b(?:i\s+am|i${APOS}m|im|age(?:d)?|my\s+age\s+is|meri\s+umar)\s+\d{1,2}\b(?!\s*(?:%|percent|marks|th\b|st\b|nd\b|rd\b))|\b\d{1,2}\s*(?:years?|yrs?)\s*old\b|\b\d{1,2}\s+saal\b`, "iu");
const MONEY_RE = /\b(?:poor|poverty|garib|gareeb|can(?:not|'t|’t)\s+afford|(?:my|our|family)\s+income|(?:my|our)\s+(?:salary|savings|debt|loans?)|bankrupt|lost\s+(?:his|her|my|their)\s+job)\b/iu;

/**
 * Owner rule 1, 30 Nov 2026 (PathLynks guests only): true when answering needs stored or looked-up data about this student, or the text carries
 * contact details, an ID number, a self-introduced name, a school or residence, another person's name, family, health, age or money details, or
 * asks to remember or change something. First-person wording, stated marks, class and interests alone are NOT personal. Empty or over-long fails closed.
 */
export function isStoredDataAsk(text: string): boolean {
  const t = (text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();
  if (t.length === 0 || t.length > MAX_GENERIC_LENGTH) return true;
  for (const list of [STORED_DATA_RES, STORE_OR_CHANGE_RES, CONTACT_RES, NAME_PLACE_RES]) if (list.some((re) => re.test(t))) return true;
  if (FAMILY_RE.test(t) || HEALTH_RE.test(t) || AGE_RE.test(t) || MONEY_RE.test(t)) return true;
  if (/[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(t)) return true;
  for (const m of t.matchAll(INTRO_CAPITAL_RE)) if (/^\p{Lu}\p{Ll}+$/u.test(m[1]!) && !INTRO_NOT_NAME.has(m[1]!.toLowerCase())) return true;
  return hasMidSentenceName(t);
}

/**
 * Second owner decision, 30 Nov 2026 ("mask and answer"): the narrow stored-data check for a masked guest turn. True only when answering needs
 * this student's saved or looked-up data, or asks to remember or change something ("show my saved grades", "update my profile"). Contact,
 * names, family, health and money no longer count here: they are masked or kept, and the turn is answered.
 */
export function isSavedDataAsk(text: string): boolean {
  const t = (text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();
  return [STORED_DATA_RES, STORE_OR_CHANGE_RES].some((list) => list.some((re) => re.test(t)));
}

/**
 * r37 P0 (15 Dec): "fine, what is my next step?" after a guest chat asks VC to conclude from that chat, not for saved data. True only for a
 * next-step ask that names no saved data (isSavedDataAsk false). The caller also requires earlier turns in the chat.
 */
const NEXT_STEP_RES: RegExp[] = [
  /\bwhat(?:'s|’s|\s+is|\s+are|\s+would\s+be|\s+should\s+be)?\s+(?:my|the|our)\s+next\s+steps?\b/iu,
  /\bwhat\s+(?:should|do|can|must)\s+i\s+do\s+(?:next|now|then)\b/iu,
  /\b(?:my|mera|meri|mere)\s+(?:next|agla|agle)\s+(?:steps?|kadam)\b/iu,
  /\bnext\s+steps?\s+(?:for\s+me|kya)\b/iu,
  /\bab\s+(?:mujhe\s+)?kya\s+kar(?:na|u|un|oon)\b/iu,
  /(?:मेरा|अगला)\s+(?:अगला\s+)?(?:कदम|स्टेप)/u,
];
export function isNextStepAsk(text: string, bareOnly = false): boolean {
  const t = (text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();
  if (t.length === 0 || t.length > 200 || isSavedDataAsk(t)) return false;
  if (!bareOnly) return NEXT_STEP_RES.some((re) => re.test(t));
  // A qualified question ("what should I do next if ...") supplies its own topic.
  if (NEXT_STEP_RE.test(t)) return true;
  const bare = t.replace(/^(?:fine|ok(?:ay)?|so|then|alright)[\s,.!]+/iu, "").replace(/[?!.।]+$/u, "").trim();
  return NEXT_STEP_RES.some(re => {
    const match = re.exec(bare);
    if (match?.index !== 0) return false;
    const rest = bare.slice(match[0].length);
    if (/^(?:\s+(?:kya\s+hai|क्या\s+है))?$/iu.test(rest)) return true;
    // "Next step kya" and "ab mujhe kya karna" already include the question word.
    return /\b(?:kya|karna)$/iu.test(match[0]) && /^\s+(?:hai|है)$/iu.test(rest);
  });
}

/** Indian cities the topic vocabulary knows only as institute campuses ("IIT Kanpur"); elsewhere they are where the student lives. */
const CAMPUS_CITIES = new Set("bombay mumbai delhi madras chennai kanpur kharagpur roorkee guwahati hyderabad bangalore bengaluru pune kolkata calcutta lucknow patna jaipur indore bhopal ahmedabad nagpur trichy tiruchirappalli warangal surathkal allahabad prayagraj varanasi bhubaneswar dhanbad mandi ropar jodhpur gandhinagar".split(" "));
const CAMPUS_PREFIX = /\b(?:iit|iits|nit|nits|iiit|iiits|iim|iims|aiims|iiser|bits|du|university\s+of|college\s+of)\s*$/i;

function hasMidSentenceName(t: string): boolean {
  for (const m of t.matchAll(/\p{L}+/gu)) {
    if (CAMPUS_CITIES.has(m[0].toLowerCase()) && !CAMPUS_PREFIX.test(t.slice(0, m.index)) && /(?:\bfrom|\band|\bnear|,)\s*$/i.test(t.slice(0, m.index))) return true;
  }
  let sentenceStart = true;
  for (const m of t.matchAll(/[\p{L}\p{M}][\p{L}\p{M}.'’-]*|[.!?]+/gu)) {
    const w = m[0].replace(/[.'’-]+$/u, "");
    if (/^[.!?]+$/.test(m[0])) {
      sentenceStart = true;
      continue;
    }
    const first = sentenceStart;
    sentenceStart = /[.]$/.test(m[0]); // "Rahul." ends a sentence: the next word is a sentence start
    if (first || !/^\p{Lu}\p{Ll}+$/u.test(w)) continue; // sentence start, all lower case, all caps (JEE, NEET) or mixed (PathLynks, B.Tech)
    const lower = w.toLowerCase();
    if (TOPIC_VOCAB.has(lower) || CAPITAL_EXTRA_OK.has(lower) || CAMPUS_CITIES.has(lower) || PL_ALLOWED.has(lower)) continue;
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Owner rule 1, 30 Nov 2026, redesign after blind reviews G and H: a PathLynks guest's ask is GENERAL only through a fail-closed whitelist
// ---------------------------------------------------------------------------

/** First-person frame words: allowed (owner rule), they carry no fact by themselves. */
const PL_FRAME_WORDS = "i i'm i’m im me my mine myself we us our mujhe mujhko main mai mera meri mere maine hum humein hamein hamara hamari apna apni apne";
/** Hinglish function words that carry no personal fact; the language detector's HINGLISH_MARKERS join them (review J: one list, not a fork). */
const PL_HINGLISH_WORDS = "hai hain h tha thi kya kaunsa kaunsi kaunse konsa konsi kaun ke ki ka ko se liye baad alawa pasand sahi rahega rahegi rahenge banne banna banu " +
  "bane padhna padhu padhe padhni padega padegi karna karu karun karke kare kar chahiye aur ya nahi nahin par pe bhi kaise kaisa kaisi kitna kitni kitne hoga hogi " +
  "karta karti karte karega karegi karenge hu hoon hun sakta sakti sakte lena leni lu lun le acha accha achha achchha best konse kab kahan kyun kyon batao bataiye bata koi kuch abhi ab " +
  "liya liye li lia aage aaya aayi aaye mila mili mile raha rahi rahe chahta chahti chahte taiyari tayari seekhna seekhni seekhne sikhna sikhni shuru suru karne walon wale wali " +
  "karein kijiye bataye ek do mein me mai humko hamko iske uske kis kisi jo jab tab to toh agar lekin magar phir tak wala achi acche behtar sabse zyada jyada " +
  "kam thoda bahut galat mushkil aasaan asaan padhai naukri acchi achhi milti milta milte";
/** Plain English words a general question uses that the topic vocabulary may not list (no names, places, relatives or conditions). */
const PL_SAFE_WORDS = "but and or if so because like likes love enjoy enjoys interested interest interests good great better best suit suits suited suitable fit fits right options option choices " +
  "choice choose pick consider become becoming one someone what next after before then also please tell give show know help want wants wish should could would can " +
  "stream streams subject subjects field fields career careers path paths job jobs future scope good bad hard easy prepare preparation crack clear exam exams " +
  "take taking get getting into join study studying studies learn learning course courses degree degrees college colleges university universities " +
  "it its that this these those there here which who whom how why when where do does did done am is are was were be been being have has had " +
  "low high average marks mark score scores scored percent percentage got get cgpa gpa grade grades class std standard year years " +
  "pcm pcb pcmb science commerce arts humanities maths math physics chemistry biology english hindi economics accounts history geography " +
  "python java javascript coding programming computer computers ai robotics electronics data scientist science doctor engineer pilot psychologist lawyer " +
  "architect designer nurse teacher accountant journalist artist animator developer programmer analyst pharmacist dentist veterinarian chef writer musician " +
  "photographer economist banker manager entrepreneur biologist chemist physicist researcher professor scientist ca cs cma ias ips upsc neet jee cuet clat nda " +
  "mbbs bds btech b.tech be bsc b.sc bcom b.com ba bba bca mba mca ms msc ma llb barch b.arch bdes b.des design animation";
/** Review J: more common English words (function words, common verbs and adjectives), hobbies, sports and exams. */
const PL_COMMON_WORDS = "you your visa visas product products app tool tools feature features liked loves enjoyed idea ideas confused confusing confusion decide deciding decision weak strong drop dropping dropped gap repeat repeating " +
  "plan planning preparing clearing pass passing fail failed scoring took joining starting much more most very really quite too enough only just still now " +
  "later soon early late first second third last new old other another same different difficult simple possible impossible useful important worth safe sure " +
  "unsure doubt doubts question questions guide guidance advice suggest suggestion suggestions recommend between versus vs compare comparison difference worse " +
  "about regarding related things thing way ways go going make making need needs needed don't can't cannot won't isn't aren't doesn't didn't i'd i'll i've " +
  "okay ok yes no thanks thank hi hello hey please kindly any some many lot lots scope bad okay average topper backlog backlogs attempt attempts " +
  "mathematics statistics political psychology sociology software hardware artificial intelligence machine learning electrical mechanical civil chemical aerospace " +
  "engineering law architecture design nursing teaching journalism pharmacy veterinary vet vets cooking music photography banking management business " +
  "research medical medicine hotel hospitality fashion media mass communication marketing finance sports sport cricket football hockey badminton tennis " +
  "chess athletics swimming games gaming fitness coach coaching dance dancing singing acting drama film films writing reading drawing painting sketching " +
  "craft animals nature plants environment agriculture forestry defence army navy airforce air force police services sector ssc cat gate gre gmat ielts toefl sat " +
  "neet jee cuet clat nda upsc mbbs";
/** Review J: Devanagari whitelist (NFKC): frame and function words plus the Devanagari forms of common topic words. Unknown words still block. */
const PL_DEVANAGARI_WORDS = "मुझे मैं मेरे मेरा मेरी है हैं क्या के की का को से में बाद लिए कौन कौनसा कौनसी सा सी सही रहेगा रहेगी पसंद करूँ करूं करना करने आगे लिया " +
  "हूँ हूं पढ़ना पढ़नी पढ़ाई पड़ेगा पड़ेगी बनने बनना बनूं बनूँ विकल्प अलावा करता करती करते चाहिए और या कैसे कितना अच्छा बेहतर अब भी एक वालों वाले " +
  "डॉक्टर इंजीनियर इंजीनियरिंग करियर कोर्स डेटा साइंटिस्ट ड्राइंग गणित विज्ञान जीव बायोलॉजी केमिस्ट्री फिजिक्स कॉमर्स आर्ट्स कला संगीत खेल " +
  "पायलट वकील शिक्षक नर्स डिज़ाइन डिजाइन कंप्यूटर कोडिंग प्रोग्रामिंग नीट जेईई परीक्षा तैयारी कॉलेज स्ट्रीम विषय नौकरी काम क्षेत्र भविष्य " +
  // PL-54 (vidyax r27, 3 Dec): when the judge times out, "आर्किटेक्ट बनने के लिए कौन से विषय पढ़ने चाहिए?" must not fall to sign-in. Study verb forms and
  // common career nouns only; none is a given name (PL_NAME_WORDS still wins).
  "पढ़ने पढ़ें पढ़ूँ पढ़ूं पढ़नी चाहिए आर्किटेक्ट आर्किटेक्चर वैज्ञानिक प्रोफेसर डिज़ाइनर डिजाइनर अकाउंटेंट पत्रकार सीए " +
  "padhne padhni padhen padhein padhu padhun";
/**
 * Review J: words that are also common given names or surnames never enter the whitelist, even when they are ordinary words ("I hope",
 * "mark"). Planned exception (plAuxNameOk): "will" and "may" are allowed lower case, or capitalised as the first word of a sentence when the
 * next word is i/we/you/my/a/the/it/this ("Will I get a visa?").
 */
const PL_NAME_WORDS = new Set(("rose grace hope joy faith will mark bill sunny kiran pooja ruby jade april may june dawn rich king singh sharma august summer " +
  "amber crystal pearl daisy lily iris violet ivy holly heather olive hazel angel honey bella max sam ben jack john frank neil earl duke prince princess " +
  "queen sterling hunter carter miller taylor smith penny victor victoria ali raja rani lucky pinky bunty golu chotu guddu munna raju ram shyam krishna " +
  "lakshmi durga ganesh shiva arjun karan rahul rohit amit vijay ajay sanjay anil sunil kumar kumari devi gupta verma yadav patel shah khan reddy nair " +
  "iyer das jain mehta joshi").split(" "));
const PL_AUX_NAME_WORDS = new Set(["will", "may"]);
const PL_AUX_NEXT = new Set(["i", "we", "you", "my", "a", "the", "it", "this"]);
/** Review A (3 Dec): Hinglish markers kept for language detection only; a sleep word is a health disclosure, never a general-ask word. */
const PL_HEALTH_MARKERS = new Set(["neend", "nind"]);
const B1_NEW_MARKERS: ReadonlySet<string> = new Set(["na", "sunao", "aayega", "aayegi", "lagega", "lagegi", "lagenge", "aaj", "jeeta", "jeeti", "jeete", "kisne"]);
const PL_ALLOWED: ReadonlySet<string> = new Set(
  [PL_FRAME_WORDS, PL_HINGLISH_WORDS, PL_SAFE_WORDS, PL_COMMON_WORDS, PL_DEVANAGARI_WORDS, [...HINGLISH_MARKERS].join(" ")]
    .join(" ")
    .normalize("NFKC")
    .split(/\s+/)
    .filter((w) => w !== "" && !PL_NAME_WORDS.has(w) && !PL_HEALTH_MARKERS.has(w) && !B1_NEW_MARKERS.has(w)),
);
/**
 * Review (5 Dec): Hinglish markers added on 5 Dec for language detection (B1-5) stay off the PathLynks whitelist, so PathLynks is unchanged; the
 * Vidysea no-verdict fallback (`isImpersonalGeneralAsk`) allows the cost verbs of a general fee question ("kitni fees lagegi?") on its own.
 * Money nouns (paisa, paise, kharcha) are on neither list: "paise nahi hain, kya padhu?" states the asker's money situation.
 */
const VIDYSEA_GENERAL_EXTRA: ReadonlySet<string> = new Set(["lagega", "lagegi", "lagenge", "lagta", "lagti", "lagte", "deni", "dena"]);
/** Stated marks, class and score phrases (owner-approved): removed before the word check. Any other digit is not general. */
const PL_MARKS_CLASS: RegExp[] = [
  /\b\d{1,3}(?:\.\d{1,2})?\s*(?:%|percent(?:age)?\b|marks\b|percentile\b)/giu,
  /\b(?:class|grade|std|standard)\s+(?:[1-9]|1[0-2])(?:th)?\b/giu,
  /\b(?:[1-9]|1[0-2])(?:th|st|nd|rd)\b/giu,
  /(?<![\p{L}\p{N}])(?:[1-9]|1[0-2])\s*\u0935\u0940\u0902(?![\p{L}\p{M}])/gu,
  /\b\d(?:\.\d{1,2})?\s*(?:cgpa|gpa|sgpa)\b|\b(?:cgpa|gpa|sgpa)\s+(?:of\s+)?\d(?:\.\d{1,2})?\b/giu,
  /\b(?:scored?|got|have|has)\s+\d{1,3}(?:\.\d{1,2})?\b(?!\s*[/.-]\d)/giu,
  /\b\d{1,3}\s*(?:out\s+of|\/)\s*\d{2,3}\b/giu,
];
/**
 * Extra hard blocks so a topic word cannot carry an own detail: slang relatives and partners, conditions, identity groups, address parts,
 * handles and spelled-out contact details.
 */
const PL_HARD_BLOCK: RegExp[] = [
  /\b(?:i|main|mai|mein|hum|ham)\s+(?:\p{L}+\s+){1,2}(?:me|mein|mai|main|par|pe)\s+(?:hoon|hu|hun|hain|rehta|rehti|rehte|rahta|rahti)\b/iu,
  /\b(?:kids?|children|child|sons?|daughters?|husband|wife|baby|babies|health|healthy|unhealthy|illness|ill|disease|money|loans?|debt|debts|afford|affordable|income|broke|poor|category|caste|minor|quota|reservation|ews|obc)\b|\b(?:sc|st)\s*(?:category|quota|student|candidate)\b/iu,
  /\b(?:my|our|family|father|mother|parents?|papa|mummy)\W+(?:\w+\W+)?(?:income|salary|earning|earnings)\b/iu,
  /\b(?:bro|bros|sis|sissy|bf|gf|boyfriend|girlfriend|friend|friends|dost|yaar|bestie|ammi|abbu|amma|appa|ammu|abba|mummy|papa|bhaiya|bhabhi|chachu|mausi|bua|nanu|ex|crush|partner|fiance|fiancee|neighbour|neighbor|teacher\s+says|sir\s+says|ma'?am\s+says)\b/iu,
  /\b(?:therapist|psychiatrist|counsell?ing\s+sessions?|antidepressants?|meds|medicines?\s+for|pills|stammer|stutter|stuttering|hearing|vision|eyesight|deaf|mute|dumb|blind|diabetic|diabetes|sugar|bp|blood\s+pressure|heart|kidney|liver|lungs?|condition|disorder|syndrome|leg|legs|arm|arms|hand|hands|limb|amputee|wheelchair|crutches|spectacles|glasses|weight|obese|underweight|height|short|tall|periods|pcos|pcod|allergy|allergic|seizure|mental|suicidal|self\s+harm|lost\s+my)\b/iu,
  /\b(?:dalit|caste|obc|ews|general\s+category|brahmin|muslim|hindu|christian|sikh|jain|buddhist|religion|orphan|orphanage|adopted|single\s+parent|widow|widowed|divorced|transgender|trans|gay|lesbian|minority|tribal|adivasi|refugee|migrant)\b/iu,
  /\b(?:dob|born|birthday|birth|house|flat|apartment|gali|lane|street|road|sector|block|nagar|colony|vihar|enclave|mohalla|village|gaon|tehsil|district|pin|postal|landmark|near)\b/iu,
  /\b(?:ig|insta|instagram|snap|snapchat|discord|telegram|twitter|x\.com|facebook|fb|linkedin|youtube|handle|username|user\s*name|id|gmail|yahoo|outlook|hotmail|reach\s+me|contact\s+me|dm|ping)\b|#|\bat\s+(?:the\s+rate|gmail|yahoo)|\bdot\s+(?:com|in|org|net)\b/iu,
  /\b(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|double|triple)[\s,.-]+){3,}(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten)\b/iu,
  /\b(?:here|speaking|this\s+side)\b\s*[,.!]|^\s*\p{L}+\s+here\b/iu,
  /\b(?:i\s+am|i['’]m|im|this\s+is|naam|name|called|myself)\s+(?!(?:in|a|an|the|from|good|interested|confused|studying|not|also|very|really|currently|going|planning|looking|able|unable|ok|okay|fine|new|sure|still|just|now|so|too|in\s+class|weak|strong|average|bad|curious|worried|keen|passionate|into|doing|preparing|pursuing|thinking|trying|ready|unsure|stuck|done|finishing|completing|about|at|on|after|before|over|under|below|above|getting|having|scoring|class|grade|std|standard|\d)\b)\p{L}+/iu,
];
/**
 * Review I, 30 Nov: the PathLynks guest whitelist no longer borrows TOPIC_VOCAB (it holds institution, person-like, place, family, health and
 * money words). Generic study and career words only, listed here.
 */
const PL_STUDY_WORDS = "a an the to for in on at of and or is are was be it its there than then about into from with without after before while during " +
  "vs versus between other others more most less same per by any some all also each every both either such so as very well really too up out over " +
  "what what's whats which when where why who how do does did can could would will shall must much many long often usually not no yes only just " +
  "need needs needed require required requirement requirements eligible eligibility apply application admission admissions entrance test tests exam exams " +
  "syllabus pattern cutoff cut-off rank ranks seat seats fee fees cost duration years months semester semesters online offline distance regular part-time full-time " +
  "work works working salary salaries pay demand future scope growth opportunities opportunity jobs job role roles skills skill subjects subject stream streams " +
  "after12th undergraduate postgraduate graduation graduate diploma certificate certification bachelor bachelors master masters phd doctorate " +
  "abroad india indian government private top good better best popular easy easier hard harder difficult tough useful worth important possible " +
  "student students someone one people person page website site platform library quiz discovery quest career careers start begin";
const PL_VOCAB = new Set(PL_STUDY_WORDS.split(/\s+/));
/** A small explicit destination list: allowed ONLY in a future or evaluative destination frame (see plDestinationOk). */
const PL_DESTINATIONS = new Set("mumbai delhi bangalore bengaluru pune chennai hyderabad kolkata germany canada uk usa us australia ireland france japan singapore dubai".split(" "));
const PL_FOREIGN_DESTINATIONS = new Set("germany canada uk usa australia ireland france japan singapore dubai".split(" "));
const PL_FOREIGN_RESIDENCE_CUES = new Set(("live lives living lived reside resides residing stay stays staying settled based born native citizen there " +
  "rehta rehti rehte raha rahi rahe hoon hun hu tha thi se currently presently now abhi " +
  "my mera meri mere our hamara hamari apna apni i me we main mai hum mujhe " +
  "he she his her him they their brother sister bhai behen didi bhaiya cousin friend dost uncle aunt chacha mama dad father papa mom mother mummy name " +
  "wife husband son daughter parents parent family relative relatives grandfather grandmother dada dadi nana nani mausi bua bhabhi jiju sasural ghar home guardian sir " +
  "myself iam im humara humare hamare unka uska uski unki iska " +
  "मैं मेरा मेरी मेरे हम हमारा हमारी हमारे पापा मम्मी माँ पिता भाई बहन दीदी चाचा मामा दोस्त घर रहता रहती रहते हूँ हूं था थी").split(/\s+/));
/** Review A3: words that tie a country to where someone is, in any clause ("MBA in Dubai, here", "same city", "hometown"). */
const PL_FOREIGN_PLACE_CUES = new Set("here same hometown".split(" "));
const PL_STUDY_FRAME_NOUNS = new Set(("mba ms msc ma mtech btech be bs bsc bcom b.com ba bba bca llb mbbs bds phd masters bachelors degree degrees diploma " +
  "course courses programme programmes program programs college colleges university universities fees fee tuition scholarship scholarships " +
  "admission admissions study studies studying education engineering medicine law management " +
  // Review B2 (00045): a cost or pay noun frames the country too ("MBA cost in Germany", "MS salary in Canada").
  "cost costs salary").split(" "));
const PL_FOREIGN_COMPARATIVES = new Set("cheaper costlier better easier harder safer bigger".split(" "));
/** 00045 live: words joining two destinations in one ask ("Germany vs Canada", "UK ya Ireland"). */
const PL_FOREIGN_JOINERS = new Set("vs versus or and aur ya".split(" "));
/** 00045 live: Hinglish postpositions after a destination ("Canada mein MS", "Germany ka visa"). */
const PL_HI_POSTPOSITIONS = new Set("mein me mai ka ki ke".split(" "));
/** 00045 review B: the visa nouns that frame "<country> ka ... visa"; never "graduate", "pr" or "residency". */
const PL_HI_VISA_WORDS = new Set("visa visas permit permits pgwp psw post-study poststudy".split(" "));
/** 00045 review B: past or perfect forms: study already done in the country, which is where the person was or is. */
const PL_FOREIGN_PAST_CUES = new Set(("kiya kiye kari chuka chuki chuke gaya gayi gaye mila mili hua pura studied graduated completed finished did done passed " +
  "alumni alumnus " +
  // Review A: chat spellings and third-person present forms ("kr rha h", "MBA karti hai"), deictics and status nouns ("wahan", "resident").
  "rha rhi rhe karta karti padhta padhti padhte wahan wahaan vahan yahan yahaan yahin wahin resident residents nri expat expats holder holders citizen").split(" "));
/** vidyax r12 PL-26 (P0) and review B2: degree and exam tokens a web search misreads ("ms" as Ms/Miss, "ca" as California, "cat" the animal,
 * "sat" Saturday, "ma"/"ba" as names) are spelled out with fixed words. Not when the next query word already says it ("ms degree"). */
const PL_SPELL_OUT: ReadonlyMap<string, string> = new Map([
  ["ms", "ms degree"], ["ma", "ma degree"], ["ba", "ba degree"], ["bs", "bs degree"], ["ca", "ca chartered accountancy"], ["cat", "cat exam"], ["sat", "sat exam"],
]);
function plSpellOut(w: string, next?: string): string {
  const full = PL_SPELL_OUT.get(w);
  // Review A3/A4: only the next word counts ("ms degrees", "sat exam"); a degree word elsewhere belongs to another option ("MS degree vs MA").
  return full === undefined || (next !== undefined && plSpelledWord(w, next)) ? w : full;
}
/** Is `o` the degree or exam word plSpellOut adds after `key` (or its plural)? Never "accountancy", which can be its own option. */
function plSpelledWord(key: string, o: string): boolean {
  return (PL_SPELL_OUT.get(key)?.split(" ").slice(1) ?? []).some((x) => (x === "degree" || x === "exam") && (o === x || o === `${x}s`));
}
/** Review B3: an exam or degree word is never a comparison option of its own ("CA exam vs CAT exam" compares CA and CAT). */
const PL_SPELL_GENERIC = new Set("exam exams degree degrees after 10th 12th".split(" "));
/** Review A3: undo plSpellOut on a query that is read again (pathlynksComparisonQuestion), so "ca chartered accountancy" is one "ca", not three items. */
function plUnspell(tokens: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    out.push(t);
    // The exact added words fold back into the key; so does a student's own "degrees"/"exams" right after it.
    const rest = PL_SPELL_OUT.get(t)?.split(" ").slice(1) ?? [];
    if (rest.length > 0 && rest.every((w, k) => tokens[i + 1 + k] === w)) i += rest.length;
    else if (i + 1 < tokens.length && plSpelledWord(t, tokens[i + 1]!)) i++;
  }
  return out;
}
/** Review A2 (00045): question words; a clause with a Hindi copula ("hai") is closed only with one of these in it. */
const PL_CLAUSE_QUESTION = new Set("what which how why kya kitna kitni kitne kaise kaisa kaisi kaun kaunsa kaunsi konsa konsi kaunse konse".split(" "));
const PL_CLAUSE_COPULA = new Set("hai hain h".split(" "));
/** Review A2 (00045): the only words a clause holding a foreign country may contain (besides study nouns, destinations, joiners, visa nouns). */
const PL_CLAUSE_WORDS = new Set(("is are does do the a an of for in to than total much many cost costs fees fee ke baad after options option job jobs scope duration " +
  "student students study kharcha salary living " +
  "long salary better best cheapest cheaper easiest affordable pays pay more less lakh lakhs rupees rupee inr worth good among countries comparing seeker " +
  // Review A3: ordinary generic asks the first allow-list lost ("Is MBA in Germany worth it?", "Germany me MBA kitne saal ka hota hai?").
  "it available eligibility eligible requirements compare where when doing international time year years saal rahega rahegi hota hoti hote karne " +
  // Review B3: Hinglish future and purpose forms of a generic ask ("MBA ke liye kitna kharcha hoga?", "admission kaise milega?").
  "liye hoga hogi milega milegi post " +
  // PL-34 (00050): superlative and points asks ("Germany mein sabse sasti university kaunsi hai?", "Australia PR ke liye kitne points chahiye?").
  "sabse top milta milti chahiye points pr karein karen").split(" "));
/** Review A3: "student(s)" is a closed word only as a visa or audience noun ("student visa", "for MBA students"), never "Canada ka student". */
/** Review A4: "doing" only in an evaluative ask ("worth doing MBA", "about doing MBA"), never a status ("Doing MBA in Dubai"). */
function plDoingWordOk(clean: readonly string[], k: number): boolean {
  return clean[k - 1] === "worth" || clean[k - 1] === "about";
}
/** Review B4: words closed only next to the word that makes them generic ("kaisa rahega", not "Canada rahega" = will stay; "karne ka kharcha"). */
const PL_CONTEXT_WORDS: ReadonlyMap<string, (clean: readonly string[], k: number) => boolean> = new Map([
  ["doing", plDoingWordOk], ["post", (c, k) => c[k + 1] === "plmark"],
  ["rahega", (c, k) => /^(kaisa|kaisi|kaise)$/.test(c[k - 1] ?? "")], ["rahegi", (c, k) => /^(kaisa|kaisi|kaise)$/.test(c[k - 1] ?? "")],
  ["karne", (c, k) => /^(ka|ke|ki)$/.test(c[k + 1] ?? "")],
]);
function plStudentWordOk(clean: readonly string[], k: number): boolean {
  return PL_HI_VISA_WORDS.has(clean[k + 1] ?? "") || [clean[k - 1], clean[k - 2]].some((w) => w === "for" || w === "international");
}
/**
 * Review C (00047): "BBA in Germany after 12th" kept no country, as the class marker is not a closed word. Review F: a marker counts as closed
 * only when the tokeniser found it as the asked stage (plStageSpans: "after 12th", "12th ke baad"), never "after 85%", "after 11th",
 * "I am in 12th".
 */
const plStageTokens = new WeakMap<readonly string[], readonly boolean[]>();
function plStageMarkAt(clean: readonly string[], k: number): boolean {
  return plStageTokens.get(clean)?.[k] === true;
}
type PlClauseFacts = {
  closedAt: boolean[];
  askAt: boolean[];
  foreignVeto: boolean;
  nonclosedDestinations: ReadonlySet<string>;
};
const plClauseCache = new WeakMap<readonly string[], PlClauseFacts>();
/** Per token: is its clause (between punctuation) made of closed words only, and does that clause ask a question. Cached per token array. */
function plClosedClauses(clean: readonly string[]): PlClauseFacts {
  const hit = plClauseCache.get(clean);
  if (hit) return hit;
  const closedAt: boolean[] = new Array(clean.length).fill(false);
  const askAt: boolean[] = new Array(clean.length).fill(false);
  let start = 0;
  for (let k = 0; k <= clean.length; k++) {
    if (k < clean.length && !PL_PUNCT.test(clean[k]!)) continue;
    const words = clean.slice(start, k);
    const ask = words.some((w) => PL_CLAUSE_QUESTION.has(w)) || clean[k] === "?";
    const allClosed = words.every((w, n) => w === "plmark" ? plStageMarkAt(clean, start + n) : (((w !== "student" && w !== "students") || plStudentWordOk(clean, start + n)) && (PL_CONTEXT_WORDS.get(w)?.(clean, start + n) ?? true) && (PL_CLAUSE_QUESTION.has(w) || PL_CLAUSE_COPULA.has(w) || PL_CLAUSE_WORDS.has(w) || PL_STUDY_FRAME_NOUNS.has(w) ||
      PL_FOREIGN_DESTINATIONS.has(w) || PL_FOREIGN_JOINERS.has(w) || PL_HI_POSTPOSITIONS.has(w) || PL_HI_VISA_WORDS.has(w) || PL_FOREIGN_COMPARATIVES.has(w) || PL_ASK.has(w))));
    const ok = allClosed && (!words.some((w) => PL_CLAUSE_COPULA.has(w)) || words.some((w) => PL_CLAUSE_QUESTION.has(w)));
    for (let j = start; j < k; j++) { closedAt[j] = ok; askAt[j] = ask; }
    start = k + 1;
  }
  // Compute these once per question, even when a destination occurs in many comparisons.
  // Review 3: anywhere in the text, a residence word or a person (own, family, a masked name) means the country may be where someone is.
  // 00045 live: "Australia me MBA" uses Hinglish "me"/"mai" (in), not the pronoun; only that one position, before a study noun, is exempt.
  // 00045 review B: a past or perfect form ("MBA kiya", "kar chuka", "mil gaya", "graduated") means study done there, so it vetoes too.
  // Review A2: every "me"/"mai" that sits between a destination and a study noun is the postposition ("Germany aur Dubai me MBA").
  const postposition = (k: number): boolean => (clean[k] === "me" || clean[k] === "mai") && PL_FOREIGN_DESTINATIONS.has(clean[k - 1] ?? "") && PL_STUDY_FRAME_NOUNS.has(clean[k + 1] ?? "");
  // Review A3: "cost of living" is a cost, not a residence ("cost of living in Canada for MBA students").
  const costOfLiving = (k: number): boolean => clean[k] === "living" && clean[k - 1] === "of" && clean[k - 2] === "cost";
  const foreignVeto = clean.some((w, k) => !postposition(k) && !costOfLiving(k) && (PL_FOREIGN_RESIDENCE_CUES.has(w) || PL_FOREIGN_PAST_CUES.has(w) ||
    PL_FOREIGN_PLACE_CUES.has(w)));
  const nonclosedDestinations = new Set(clean.filter((w, k) => PL_FOREIGN_DESTINATIONS.has(w) && !closedAt[k]));
  const out = { closedAt, askAt, foreignVeto, nonclosedDestinations };
  plClauseCache.set(clean, out);
  return out;
}
/** 00045 review B: the joiner walk stops after this many countries each way. */
const PL_FOREIGN_CHAIN_MAX = 8;
const PL_DEST_AFTER = new Set(["university", "universities"]);
/** Review K (B): nouns that make "in X" a study-destination ask ("colleges in Pune", "study in Germany", "jobs in Canada"). */
const PL_DEST_FRAME_NOUNS = new Set("college colleges university universities course courses admission admissions job jobs scope options option study studying abroad career careers work institutes institute programme programmes program programs visa visas permit permits pgwp psw post-study residency immigration pr".split(" "));
/** Review K (B): a future, modal or evaluative word that turns a first-person "in X" into a plan ("I want to study in Canada"). */
const PL_FUTURE_WORDS = new Set("can could should would will want wants wanna plan planning plans hope hoping wish wishing may might shall aim dream chahta chahti chahte sakta sakti sakte".split(" "));
const PL_FIRST_PERSON_SUBJECTS = new Set(["i", "i'm", "im", "we", "we're", "main", "mai", "hum", "ham"]);
const PL_PUNCT = /^[,.;:!?()।]$/;

/**
 * Review K (B): a present-tense first-person locative ("I am studying in Mumbai", "we study in Pune", "I go to Delhi University", "I am at
 * Delhi University"): a first-person subject up to six words before X, in the same clause, with no future or modal word from two words
 * before the subject up to X.
 */
function plPresentLocative(clean: readonly string[], i: number): boolean {
  for (let j = i - 1; j >= Math.max(0, i - 7); j--) {
    if (PL_PUNCT.test(clean[j]!)) return false;
    if (!PL_FIRST_PERSON_SUBJECTS.has(clean[j]!)) continue;
    for (let k = Math.max(0, j - 2); k < i; k++) if (PL_FUTURE_WORDS.has(clean[k]!)) return false;
    return true;
  }
  return false;
}

/** See plDestinationOk: the narrow frames in which a foreign country is the study destination asked about. */
function plForeignStudyFrame(clean: readonly string[], i: number): boolean {
  // Review A2 (00045): a veto list cannot name every way to say where someone is ("I'm in Dubai", "working in Canada", "visa laga hai"), so
  // the country counts only when EVERY clause it appears in is made of closed words alone (plClosedClauses); any other word drops it.
  const closed = plClosedClauses(clean);
  if (closed.foreignVeto || closed.nonclosedDestinations.has(clean[i]!)) return false;
  if (plForeignBaseFrame(clean, i)) return true;
  // Review A3: a country with its own Hinglish postposition ("..., Dubai me MBA", "Canada ka student") must frame itself; it never borrows.
  if (PL_HI_POSTPOSITIONS.has(clean[i + 1] ?? "")) return false;
  // 00045 live: "MS in Germany vs Canada" lost Canada. A country joined ("vs", "or", "and", "aur", "ya", ",", optionally "the") to a framed
  // country in the same list shares its frame. Review B: an iterative walk of at most PL_FOREIGN_CHAIN_MAX steps each way, never recursion.
  for (const dir of [-1, 1] as const) {
    let j = i;
    for (let step = 0; step < PL_FOREIGN_CHAIN_MAX; step++) {
      let p = j + dir;
      if (dir === -1 && clean[p] === "the") p += dir;
      if (!(PL_FOREIGN_JOINERS.has(clean[p] ?? "") || clean[p] === ",")) break;
      p += dir;
      if (dir === 1 && clean[p] === "the") p += dir;
      if (!PL_FOREIGN_DESTINATIONS.has(clean[p] ?? "")) break;
      j = p;
      if (plForeignBaseFrame(clean, j)) return true;
    }
  }
  const before = clean[i - 1] ?? "", b2 = clean[i - 2] ?? "";
  // "cheaper than (the) UK": only after a comparative ask word.
  const thanAt = before === "than" ? i - 1 : before === "the" && b2 === "than" ? i - 2 : -1;
  // Review A2: the cost and currency terms are no comparative ("MBA cost than Dubai").
  if (thanAt > 0) return (PL_ASK.get(clean[thanAt - 1]!) ?? []).some((t) => t !== "cost" && t !== "inr") || PL_FOREIGN_COMPARATIVES.has(clean[thanAt - 1]!);
  // The resolver's own frames, exactly as it writes them: "(among the countries A, B, ...)" and "(comparing A and B ...)".
  let k = i - 1;
  while (k >= 0 && (PL_FOREIGN_DESTINATIONS.has(clean[k]!) || clean[k] === "," || clean[k] === "and")) k--;
  return (clean[k] === "comparing" && clean[k - 1] === "(") || (clean[k] === "countries" && clean[k - 1] === "the" && clean[k - 2] === "among" && clean[k - 3] === "(");
}

/** The frames of one country position, without the joiner walk (plForeignStudyFrame applies the vetoes first). */
function plForeignBaseFrame(clean: readonly string[], i: number): boolean {
  const before = clean[i - 1] ?? "", b2 = clean[i - 2] ?? "";
  // Review 4: only a study or cost noun frames it ("MBA in Germany", "fees in Canada"); an occupation ("engineer in Germany") is where someone works.
  if ((before === "in" || before === "to") && PL_STUDY_FRAME_NOUNS.has(b2)) return true;
  // Review A3: "cost of living in Canada" is a cost frame.
  if (before === "in" && b2 === "living" && clean[i - 3] === "of" && clean[i - 4] === "cost") return true;
  // 00045 live: "MBA in the UK", "study in the USA".
  if (before === "the" && (b2 === "in" || b2 === "to") && PL_STUDY_FRAME_NOUNS.has(clean[i - 3] ?? "")) return true;
  // 00045 live: Hinglish "Canada mein MS", "Australia me MBA", "Germany ka job visa": a study noun right after the postposition, or a visa or
  // permit noun within three words of it (review B: not "graduate" or "pr", which name where a person is from or settled).
  // Reviews A, B, A2 (00045): only when the country's own clause asks a question ("Canada mein MS ke baad kya options hain?").
  if (PL_HI_POSTPOSITIONS.has(clean[i + 1] ?? "") && plClosedClauses(clean).askAt[i]) {
    if (PL_STUDY_FRAME_NOUNS.has(clean[i + 2] ?? "")) return true;
    if (clean.slice(i + 2, i + 5).some((w) => PL_HI_VISA_WORDS.has(w))) return true;
    // PL-34 (00050): "Germany mein sabse sasti university": a study noun up to two words later, when only ask words stand between.
    for (let k = i + 3; k <= i + 4; k++) {
      if (!clean.slice(i + 2, k).every((w) => PL_ASK.has(w) || w === "sabse" || w === "top")) break;
      if (PL_STUDY_FRAME_NOUNS.has(clean[k] ?? "")) return true;
    }
  }
  // PL-27 / PL-30 (00050): "Australia PR kaise milta hai?", "Canada ka PR ke liye kitne points chahiye?": "pr" right after the country (or its
  // postposition) frames it only when that clause asks a question and is closed (plForeignStudyFrame already vetoed residence and past cues).
  const prAt = PL_HI_POSTPOSITIONS.has(clean[i + 1] ?? "") ? i + 2 : i + 1;
  if (clean[prAt] === "pr" && plClosedClauses(clean).askAt[i]) return true;
  return false;
}

/**
 * Review K (B): a destination passes only in a future or evaluative frame: "is X good", "can I get into X", "colleges/universities in X",
 * "want/plan/hope/wish/should/can ... study in X", "admission in X", "X me admission", "X University" outside a present locative.
 */
function plDestinationOk(clean: readonly string[], i: number, foreignFrames = false): boolean {
  if (plPresentLocative(clean, i)) return false;
  // 1 Dec live (PathLynks guest): "MBA in Germany cost" and the resolver's "(among the countries USA, Germany, ...)" lost the country, so the
  // answer was about India. Review (two blind): a country with no frame can be where the guest is ("Dubai mein hoon", "Born in Japan",
  // "Currently in Canada"), so a foreign country passes only in three more frames: a study topic right before "in/to" ("MBA in Germany",
  // "fees in Canada"; never a person word such as "student"), "than (the) X", and the resolver's own list or pair frame.
  // Review 3: only the topic-only KB/web query uses these frames; the guest gate keeps the strict rule, so it is never looser than before.
  if (foreignFrames && PL_FOREIGN_DESTINATIONS.has(clean[i]!) && plForeignStudyFrame(clean, i)) return true;
  const before = clean[i - 1] ?? "", after = clean[i + 1] ?? "";
  if (after === "me" || after === "mein" || after === "mai") return /^admissions?$/.test(clean[i + 2] ?? "");
  if (before === "is" || before === "into") return true;
  if (PL_DEST_AFTER.has(after)) return true;
  if (before !== "in" && before !== "to") return false;
  for (let k = i - 2; k >= Math.max(0, i - 6); k--) {
    if (PL_PUNCT.test(clean[k]!)) break;
    if (PL_DEST_FRAME_NOUNS.has(clean[k]!) || PL_FUTURE_WORDS.has(clean[k]!)) return true;
  }
  return false;
}

/** Review K (A): the only words a subject slot may hold: first-person and second-person pronouns and generic person nouns. */
const PL_SLOT_PRONOUNS = new Set("i me my we us our you your myself it this that they mujhe mujhko main mai mera meri mere hum humein hamein hamara hamari apna apni apne aap aapke मैं मुझे मेरा मेरी मेरे हम हमें आप".normalize("NFKC").split(" "));
const PL_SLOT_GENERIC = new Set("someone somebody anyone anybody everyone everybody one student students person people candidate candidates beginner beginners fresher freshers girl girls boy boys learner learners graduate graduates aspirant aspirants teen teenagers koi log कोई लोग".normalize("NFKC").split(" "));
const PL_SLOT_DETERMINERS = new Set("a an the any every all such those these each some most many".split(" "));
const PL_SLOT_QUESTION = new Set("what which who whom whose how where when why there here".split(" "));
const PL_SLOT_HINGLISH_VERBS = new Set("banne banna karne karna padhne padhna seekhne walon wale wali karega karegi karenge karta karti karte kare rahega rahegi iss is us un kis padhai taiyari tayari naukri बनने करने पढ़ने वालों वाले".normalize("NFKC").split(" "));
const PL_SLOT_AUX = new Set("can could should will would does did do is are may must shall".split(" "));
const PL_SLOT_VERBS = new Set("become choose study do get take be go join pursue opt pick learn apply prepare crack clear start make earn work need have score".split(" "));
const PL_SLOT_SUIT = new Set(["suit", "suits", "suited", "fit", "fits"]);
const PL_SLOT_LIKES = new Set(["likes", "wants", "loves", "enjoys", "needs", "has", "is", "prefers"]);
const PL_HINGLISH_ONLY: ReadonlySet<string> = new Set(`${PL_HINGLISH_WORDS} ${[...HINGLISH_MARKERS].join(" ")}`.split(/\s+/));

/**
 * Review I and J topic words (careers, subjects, streams, exams, programmes, interests, study nouns). They are the only words a PathLynks
 * guest's KB search and web query are rebuilt from (review K, C), and words a subject slot may hold before a Hinglish postposition.
 */
const PL_TOPIC_TEXT =
  "pcm pcb pcmb science sciences commerce arts humanities maths math mathematics physics chemistry biology english hindi economics accounts accountancy " +
  "history geography political psychology sociology statistics python java javascript coding programming computer computers ai robotics electronics data " +
  // VY-G-097 (10 Dec): "marine archaeology ka bachelor course" hid the subject as a name; these subjects name no one.
  "archaeology archeology anthropology geology oceanography zoology botany philosophy linguistics astronomy " +
  "scientist doctor doctors engineer engineers pilot pilots psychologist lawyer lawyers architect designer designers nurse nurses teacher teachers accountant " +
  "journalist artist animator developer programmer analyst pharmacist dentist veterinarian vet vets chef writer musician photographer economist banker " +
  "manager entrepreneur biologist chemist physicist researcher professor scientists ca cs cma ias ips upsc ssc neet jee cuet clat nda cat gate gre gmat ielts " +
  "toefl sat mbbs bds btech b.tech bsc b.sc bcom b.com ba bba bca mba mca ms msc ma llb barch b.arch bdes b.des design animation software hardware " +
  "artificial intelligence machine learning electrical mechanical civil chemical aerospace engineering law architecture nursing teaching journalism pharmacy " +
  "veterinary cooking music photography banking management business research medical medicine hotel hospitality fashion media mass communication " +
  "marketing finance sports sport cricket football hockey badminton tennis chess athletics swimming games gaming fitness coaching dance dancing singing " +
  "acting drama film films writing reading drawing painting sketching craft animals nature plants environment agriculture forestry defence army navy airforce " +
  "police career careers course courses degree degrees college colleges university universities stream streams subject subjects field fields job jobs scope " +
  "salary skills exam exams admission admissions entrance eligibility syllabus cutoff fees fee visa abroad scholarship scholarships diploma bachelor " +
  "bachelors master masters phd graduation undergraduate postgraduate option options " +
  // PL-34 (00050): "BS in Canada cost" and "Career in modelling" were searched as "career options".
  "bs modelling modeling " +
  // FU-6 on PathLynks (vidyax r7, 1 Dec): post-study visa nouns, so "post-study work permit in Canada" is not sent as "canada duration".
  "post-study poststudy pgwp psw permit permits residency immigration graduate pr " +
  // Scorecard 1 Dec late (FR-PL1): biology careers a list answer names, so "which of these has the shortest course?" compares them.
  "biotechnology biotech microbiology genetics biochemistry zoology botany forensic nutrition dietetics physiotherapy bpharm b.pharm " +
  // PL-G-037 (10 Dec): a maths-careers answer names "actuarial science"; without the word it shrank to "science" and dropped out of the list.
  "actuarial actuary actuaries " +
  "डॉक्टर इंजीनियर इंजीनियरिंग करियर कोर्स डेटा साइंटिस्ट ड्राइंग गणित विज्ञान जीव बायोलॉजी केमिस्ट्री फिजिक्स कॉमर्स आर्ट्स कला संगीत खेल पायलट वकील शिक्षक " +
  "नर्स डिज़ाइन डिजाइन कंप्यूटर कोडिंग प्रोग्रामिंग नीट जेईई परीक्षा कॉलेज स्ट्रीम विषय नौकरी क्षेत्र";
const PL_TOPIC: ReadonlySet<string> = new Set([...PL_TOPIC_TEXT.normalize("NFKC").split(/\s+/), ...CAREER_INTEREST_WORDS].filter((w) => w !== "" && !PL_NAME_WORDS.has(w)));

const isAcronym = (raw: string) => /^[A-Z][A-Z.]+$/.test(raw);
const slotPersonOk = (w: string) => PL_SLOT_PRONOUNS.has(w) || PL_SLOT_GENERIC.has(w) || PL_SLOT_DETERMINERS.has(w);
const slotLooseOk = (w: string) => w === "plmark" || PL_PUNCT.test(w) || slotPersonOk(w) || PL_TOPIC.has(w) || PL_SLOT_QUESTION.has(w);

/**
 * Review K (A): subject frames. In "can/should/will/does X become/choose/study/...", "suits/fit X", "for X?" / "for X who", "X ko / X ke
 * liye / X ka / X ki" and "X likes/wants/is", the slot X may only be a pronoun or a generic person noun (or, where the frame is about a
 * thing, a topic word or a question word). Anything else in the slot blocks, whatever list the word is on ("Can Abhi become a doctor?").
 * Returns the offending slot words (empty = no violation). One function, one test table.
 */
export function pathlynksSubjectSlotViolations(text: string): string[] {
  const { raw, clean } = plTokens(text);
  const bad: string[] = [];
  const next = (i: number) => clean[i + 1] ?? "";
  clean.forEach((w, i) => {
    // 1. can/should/will/does X become/choose/study/... (X within three words of the auxiliary)
    if (PL_SLOT_AUX.has(w)) {
      for (let k = i + 2; k <= Math.min(clean.length - 1, i + 4); k++) {
        if (PL_PUNCT.test(clean[k]!)) break;
        if (!PL_SLOT_VERBS.has(clean[k]!)) continue;
        const x = clean[i + 1]!, xr = raw[i + 1]!;
        const ok = slotPersonOk(x) || isAcronym(xr) || x === "plmark" || PL_SLOT_VERBS.has(x) || x === "not" ||
          (PL_TOPIC.has(x) && ((/s$/.test(x) && xr === x) || w === "is" || w === "are"));
        if (!ok) bad.push(x);
        break;
      }
    }
    // 2. suits/fit X
    if (PL_SLOT_SUIT.has(w)) {
      const x = next(i);
      if (x !== "" && !(slotLooseOk(x) || PL_SLOT_HINGLISH_VERBS.has(x) || /^(?:for|in|into|with|to|best|well|better)$/.test(x))) bad.push(x);
    }
    // 3. "for X?" (end of clause) and "for X who/jo/ko/ke/ka/ki"
    if (w === "for" || w === "liye") {
      const x = next(i), after = clean[i + 2] ?? "";
      if (x !== "" && !PL_PUNCT.test(x) && (after === "" || PL_PUNCT.test(after) || /^(?:who|jo|ko|ke|ka|ki)$/.test(after))) {
        if (!(slotLooseOk(x) || PL_VOCAB.has(x) || /^(?:now|later|today|future)$/.test(x))) bad.push(x);
      }
    }
    // 4. X ko / X ke liye / X ka / X ki (and the Devanagari को, के लिए, का, की)
    if (i > 0 && (/^(?:ko|ka|ki|को|का|की)$/.test(w) || ((w === "ke" || w === "के") && /^(?:liye|लिए)$/.test(next(i))))) {
      const x = clean[i - 1]!;
      if (!(slotLooseOk(x) || PL_SLOT_HINGLISH_VERBS.has(x))) bad.push(x);
    }
    // 5. X likes/wants/is ... (X may be an English word that is not Hinglish-only: "Abhi is", "Mili wants" block)
    if (i > 0 && PL_SLOT_LIKES.has(w)) {
      const x = clean[i - 1]!;
      if (PL_PUNCT.test(x)) return;
      const english = (PL_ALLOWED.has(x) || PL_VOCAB.has(x)) && !PL_HINGLISH_ONLY.has(x);
      if (!(slotLooseOk(x) || english)) bad.push(x);
    }
  });
  return bad;
}

/** The PathLynks guest tokeniser: stated marks become "plmark" (their text kept in `marks`), punctuation stays a token. */
function plTokens(text: string): { raw: string[]; clean: string[]; marks: string[]; stageAt: boolean[] } {
  // Review H (00047): a typed "plmark..." word is neutralised first, so only markers made below decode (the student cannot spoof one).
  let t = plPrepared(text).replace(/plmark/gi, "plmarq");
  const found: string[] = [];
  // Review F (00047): each marker carries its index (in letters, so no later digit rule can read it) and, for the asked stage, an "x" flag;
  // both are stripped below, so the tokens stay "plmark" and the marks come out in text order.
  const code = (n: number, stage: boolean) => ` plmark${String(n).replace(/\d/g, (d) => "abcdefghij"[Number(d)]!)}${stage ? "x" : ""} `;
  const keep = (m: string) => {
    found.push(m.trim());
    return code(found.length - 1, false);
  };
  // Review F (00047): the stage the student asks about ("after 12th") is marked first, so only that marker counts as a closed clause word.
  for (const s of plStageSpans(t).reverse()) {
    found.push(t.slice(s.start, s.end).trim());
    t = `${t.slice(0, s.start)}${code(found.length - 1, true)}${t.slice(s.end)}`;
  }
  // Stated marks, class and scores become a marker token, so they never sit invisibly before a destination ("12th. Delhi.").
  for (const re of PL_MARKS_CLASS) t = t.replace(re, keep);
  t = t.replace(TOPIC_NUMBERS, keep);
  // Review A (FU-6): "post study", "post–study" (any dash) is the one closed term "post-study".
  t = t.replace(/\bpost[\s‐-―-]+study\b/giu, "post-study");
  const marks: string[] = [];
  const stageAt: boolean[] = [];
  const raw = (t.replace(/'s\b/gi, "").match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'.+#-]*|[,.;:!?()।]/gu) ?? []).map((w) => {
    const word = PL_PUNCT.test(w) ? w : w.replace(/[.'+-]+$/u, "");
    const mark = /^plmark([a-j]+)(x?)$/.exec(word);
    stageAt.push(mark !== null && mark[2] === "x");
    if (mark === null) return word;
    marks.push(found[Number(mark[1]!.replace(/[a-j]/g, (c) => String(c.charCodeAt(0) - 97)))] ?? "");
    return "plmark";
  });
  const clean = raw.map((w) => w.toLowerCase());
  plStageTokens.set(clean, stageAt);
  return { raw, clean, marks, stageAt };
}

/** Unknown words of a PathLynks guest ask (empty = every word is on the whitelist). Exported for tests. */
export function pathlynksUnknownWords(text: string, extra?: ReadonlySet<string>): string[] {
  const { raw, clean } = plTokens(text);
  const unknown: string[] = [];
  clean.forEach((word, i) => {
    if (PL_PUNCT.test(word) || word === "plmark") return;
    if (PL_NAME_WORDS.has(word)) {
      const sentenceStart = i === 0 || /^[.!?।]$/.test(clean[i - 1]!);
      const auxOk = PL_AUX_NAME_WORDS.has(word) && (raw[i] === word || (sentenceStart && PL_AUX_NEXT.has(clean[i + 1] ?? "")));
      if (!auxOk) unknown.push(word);
      return;
    }
    if (PL_DESTINATIONS.has(word)) {
      if (!plDestinationOk(clean, i)) unknown.push(word);
      return;
    }
    if (/\p{N}/u.test(word)) return void unknown.push(word);
    if (PL_ALLOWED.has(word) || PL_VOCAB.has(word) || CAREER_INTEREST_WORDS.has(word) || extra?.has(word)) return;
    // PL-22: exclusion words carry no personal detail; without them "besides engineering ..." was refused before reaching the web.
    if (PL_EXCLUDE_AFTER.has(word) || PL_EXCLUDE_BEFORE.has(word) || PL_EXCLUDE_PAIR_WORDS.has(word)) return;
    unknown.push(word);
  });
  return unknown;
}

/** Review K (D): at most two stated percentages or marks in a general ask ("98% 76% 54% 32% 10%" is a mark sheet, not a question). */
const PL_SCORE_RES: readonly RegExp[] = [PL_MARKS_CLASS[0]!, PL_MARKS_CLASS[4]!, PL_MARKS_CLASS[5]!, PL_MARKS_CLASS[6]!];
function plScoreCount(text: string): number {
  let t = asciiDigits(text);
  let n = 0;
  for (const re of PL_SCORE_RES) {
    t = t.replace(re, () => {
      n++;
      return " ";
    });
  }
  return n;
}

const PL_DURATION_WORDS = new Set(["saal", "sal", "year", "years", "duration"]);
/** Review: "years"/"saal" count as a duration ask only beside one of these cues ("kitne saal", "how long", "shortest"), not in "17 years old". */
const PL_DURATION_CUES = new Set(["kitne", "kitna", "kitni", "how", "long", "lagte", "lagta", "lagti", "takes", "take", "shortest", "quickest", "fastest", "duration"]);
/** Review: a Title-case ask word at sentence start is a name only when a verb follows ("Best wants law", "Achha ko doctor banna hai"). */
const PL_NAME_NEXT = new Set(["wants", "want", "become", "becomes", "is", "was", "has", "can", "will", "should", "likes", "loves", "needs", "ko", "ne", "ka", "ki", "ke", "se", "and", "aur"]);
/** PL-03 ask words: raw token → fixed canonical terms (the values are the only text emitted). */
const PL_ASK: ReadonlyMap<string, readonly string[]> = new Map(
  ([
    ["salary", "pay pays paid paying payout salary salaries earn earns earning earnings income kamai kamaai kamaayi"],
    ["shortest duration", "shortest quickest fastest"],
    ["duration", "duration"],
    ["easiest", "easiest easy easier aasan asaan"],
    ["difficulty", "hardest toughest difficult difficulty mushkil"],
    ["best", "best achha accha acha"],
    ["better", "better"],
    ["cheapest", "cheapest cheap cheaper affordable sasta saste sasti"],
    ["demand", "demand"],
    ["highest", "highest zyada jyada"],
    // 00045 live: "MBA in Germany cost in lakh rupees" lost the cost and the currency; both map to fixed terms (never subjects).
    ["cost", "cost costs kharcha kharch expense expenses"],
    ["inr", "rupee rupees inr lakh lakhs"],
  ] as const).flatMap(([term, words]) => words.split(" ").map((w) => [w, term.split(" ")] as const)),
);

/**
 * vidyax r13 PL-28: the study stage named as "after (class) 12th/10th", "post 12th" or "12th ke baad", as a fixed term.
 * Reviews C/D (00047): a bare number followed by a unit is not a class ("after 10 years of experience", "after 12 months", "after 10.5 lakh",
 * "after 12:30").
 */
// Review F (00047): a bare "after 10"/"after 12" is a stage only before an end, a punctuation mark or a study word (never "after 10-15 years",
// "after 12 lpa", "after 10 attempts"); "after 12th of March" / "after 10th July" are dates.
const PL_STAGE_MONTH = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b`;
const PL_STAGE_FOLLOW = String.raw`(?=\s*(?:$|[,;!?)।]|\.(?!\d)|(?:commerce|science|arts|humanities|ke|k|ki|which|what|kya|kaun\w*|kon\w*|how|can|should|options?|courses?|careers?|streams?|best|me|mein|i|students?|pcm|pcb|pcmb|mbbs|bba|bcom|ba|bsc|btech|engineering|medical|jobs?|study|admission|for|in|or|and)\b))`;
/** Group 1 is the class marker itself; group 2 or 3 the number. */
const PL_STAGE_RES: readonly RegExp[] = [
  new RegExp(String.raw`\b(?:after|post)[\s-]+(?:the\s+)?((?:class|grade|std|standard)\s+(12|10)(?:th)?|(12|10)th)\b(?!\s+(?:of\s+)?${PL_STAGE_MONTH})(?!\s*[-+/]\s*\d)`, "giu"),
  new RegExp(String.raw`\b(?:after|post)[\s-]+(?:the\s+)?((12|10))\b(?!\s*[-+/.:]\s*\d)${PL_STAGE_FOLLOW}`, "giu"),
  new RegExp(String.raw`(?<![\p{L}\p{N}])((?:(?:class|grade|std|standard)\s+)?(12|10)(?:th)?)\s+(?:ke|k|ki)\s+baad\b`, "giu"),
  /(?<![\p{L}\p{N}])((12|10)\s*(?:वीं|th)?)\s*के\s*बाद/gu,
];
/** The stage markers of a prepared text, as non-overlapping spans in text order. */
function plStageSpans(t: string): { start: number; end: number; num: string }[] {
  const spans: { start: number; end: number; num: string }[] = [];
  for (const re of PL_STAGE_RES) {
    for (const m of t.matchAll(re)) {
      const start = (m.index ?? 0) + m[0].indexOf(m[1]!);
      const end = start + m[1]!.length;
      if (!spans.some((s) => start < s.end && s.start < end)) spans.push({ start, end, num: m[2] ?? m[3] ?? "" });
    }
  }
  return spans.sort((a, b) => a.start - b.start);
}
/** The text as plTokens sees it (NFKC, no format characters, ASCII digits, straight apostrophe). */
function plPrepared(text: string): string {
  return asciiDigits((text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "")).replace(/’/g, "'");
}
function plStage(text: string): string | undefined {
  const first = plStageSpans(plPrepared(text))[0];
  return first ? `after ${first.num}th` : undefined;
}
/**
 * PL-34 (00050, vidyax VC-70 / VC-61): "जर्मनी में सबसे सस्ती यूनिवर्सिटी कौन सी है?" was searched as "career options" and "Which German
 * universities are cheapest?" lost Germany, so the answer named no German university. Before the topic-only query is built, a FIXED table maps
 * Devanagari closed words (countries, postpositions, study nouns, ask words, question words) to the Roman closed words the query rules
 * already know, and a demonym directly before a university or college noun to its country. Only table values are written; every other word
 * is left as it was, so the same allow-list and destination frames decide what survives. The guest gate never sees this text.
 */
const PL_DEVANAGARI_CLOSED: readonly (readonly [string, string])[] = [
  ["कौन सी", "kaunsi"], ["कौन से", "kaunse"], ["कौन सा", "kaunsa"], ["किसके लिए", "kiske liye"],
  ["जर्मनी", "germany"], ["कनाडा", "canada"], ["ऑस्ट्रेलिया", "australia"], ["आस्ट्रेलिया", "australia"], ["अमेरिका", "usa"], ["अमरीका", "usa"],
  ["ब्रिटेन", "uk"], ["इंग्लैंड", "uk"], ["यूके", "uk"], ["आयरलैंड", "ireland"], ["फ्रांस", "france"], ["जापान", "japan"], ["सिंगापुर", "singapore"],
  ["दुबई", "dubai"],
  ["यूनिवर्सिटीज़", "universities"], ["यूनिवर्सिटीज", "universities"], ["यूनिवर्सिटी", "university"], ["विश्वविद्यालयों", "universities"],
  ["विश्वविद्यालय", "university"], ["कॉलेजों", "colleges"], ["कॉलेज", "college"], ["एमबीए", "mba"], ["एमएस", "ms"], ["बीटेक", "btech"],
  ["फीस", "fees"], ["फ़ीस", "fees"], ["खर्चा", "kharcha"], ["खर्च", "kharch"], ["वीज़ा", "visa"], ["वीजा", "visa"], ["पढ़ाई", "study"],
  ["सबसे", "sabse"], ["सस्ती", "sasti"], ["सस्ता", "sasta"], ["सस्ते", "saste"], ["अच्छे", "achha"], ["अच्छा", "achha"], ["अच्छी", "achha"],
  ["बेस्ट", "best"], ["कौन", "kaun"], ["क्या", "kya"], ["कितना", "kitna"], ["कितनी", "kitni"], ["कितने", "kitne"], ["कैसे", "kaise"],
  ["करें", "karein"], ["है", "hai"], ["हैं", "hain"], ["में", "mein"], ["का", "ka"], ["की", "ki"], ["लिए", "liye"],
];
const PL_DEVANAGARI_CLOSED_RES: readonly (readonly [RegExp, string])[] = PL_DEVANAGARI_CLOSED.map(([d, r]) =>
  [new RegExp(`(?<![\\p{L}\\p{M}])${d.normalize("NFKC")}(?![\\p{L}\\p{M}])`, "gu"), r] as const);
/** "के" is mapped only when it does not start "के बाद", so the Devanagari stage ("12वीं के बाद") stays the stage the tokeniser reads. */
const PL_DEVANAGARI_KE = /(?<![\p{L}\p{M}])के(?![\p{L}\p{M}])(?!\s*बाद)/gu;
const PL_DEMONYM_RE = /\b(german|canadian|australian|american|british|irish|french|japanese|singaporean)(\s+)(universit(?:y|ies)|colleges?)\b/giu;
const PL_DEMONYM_COUNTRY: ReadonlyMap<string, string> = new Map([
  ["german", "germany"], ["canadian", "canada"], ["australian", "australia"], ["american", "usa"], ["british", "uk"], ["irish", "ireland"],
  ["french", "france"], ["japanese", "japan"], ["singaporean", "singapore"],
]);
/** Exported for tests: the text pathlynksTopicQuery tokenises (Devanagari closed words in Roman, demonym + university noun as country). */
export function plClosedRoman(text: string): string {
  // The Devanagari stage "12वीं के बाद" becomes the Roman stage "12th ke baad", which plStageSpans reads as the same asked stage.
  let t = (text ?? "").normalize("NFKC");
  // Each of these replacements needs a Devanagari character in the normalized input.
  if (/[\u0900-\u097f]/u.test(t)) {
    t = t.replace(/(?<![\p{L}\p{N}])(12|10)\s*(?:वीं|वी)?\s*के\s*बाद(?![\p{L}\p{M}])/gu, " $1th ke baad ");
    for (const [re, r] of PL_DEVANAGARI_CLOSED_RES) t = t.replace(re, ` ${r} `);
    t = t.replace(PL_DEVANAGARI_KE, " ke ");
  }
  // Review B (00050): a demonym that describes a person ("I am a British college student", "my friend is a Japanese college student") is
  // nationality, an own detail: it is mapped only when no article/possessive/copula comes right before it and no "student" follows the noun.
  t = t.replace(PL_DEMONYM_RE, (m: string, d: string, sp: string, noun: string, off: number, whole: string) => {
    const before = whole.slice(Math.max(0, off - 24), off);
    const after = whole.slice(off + m.length, off + m.length + 14);
    if (/(?:^|[^\p{L}])(?:a|an|my|am|is|are|was|i'm|im|his|her|our|their|your)\s*$/iu.test(before) || /^\s*(?:students?|alumni|alumnus|graduates?)/iu.test(after)) return m;
    return `${PL_DEMONYM_COUNTRY.get(d.toLowerCase())!}${sp}${noun}`;
  });
  return t.replace(/ {2,}/g, " ").trim();
}

/**
 * Review K (C), defence in depth: a PathLynks guest's KB search and web query are rebuilt ONLY from topic tokens (careers, subjects, streams,
 * exams, programmes, interests, destinations in an allowed frame) plus, when `marks` is set, at most two stated marks or a class. No function
 * word, common word or Hinglish filler survives, so a name the gate missed cannot reach the KB or the web. Empty → "career options".
 */
export function pathlynksTopicQuery(text: string, opts: { marks?: boolean } = {}): string {
  // PL-34 (00050): Devanagari closed words and "German universities" are read as their Roman closed words first (plClosedRoman).
  const { raw, clean, marks, stageAt } = plTokens(plClosedRoman(text));
  const out: string[] = [];
  const excluded: string[] = [];
  let markIndex = 0, marksKept = 0;
  clean.forEach((w, i) => {
    if (w === "plmark") {
      const m = marks[markIndex++];
      // Reviews C/D/F (00047): the stage's own marker becomes the fixed stage term below, never a repeated class.
      if (stageAt[i]) return;
      if (opts.marks && m && marksKept < 2) {
        out.push(m.toLowerCase());
        marksKept++;
      }
      return;
    }
    if (PL_DESTINATIONS.has(w) ? plDestinationOk(clean, i, true) : PL_TOPIC.has(w)) (plExcludedAt(clean, i) ? excluded : out).push(w);
  });
  // PL-03 ask words (vidyax R5, 1 Dec): what the student compares ("pays better", "sabse kam saal") is the point of a follow-up. Each ask word
  // maps to a FIXED canonical term; only that term is emitted, never the raw word, so nothing a student typed rides on it.
  // A Title-case ask word may be a name ("Can Best become a pilot?", "Best wants law"), so it is skipped, at sentence start too, unless the
  // whole text is written in Title Case or capitals (then the casing says nothing about names).
  // Review: ask terms are added only next to a topic word, so "best of luck" or "mera kam ho gaya" keeps the "career options" default.
  if (out.some((w) => PL_TOPIC.has(w) || PL_DESTINATIONS.has(w))) {
    const asks: string[] = [];
    const words = raw.filter((r) => /^\p{L}/u.test(r));
    const casedText = words.length > 1 && words.filter((r) => /^\p{Lu}/u.test(r)).length >= words.length * 0.6;
    const durationCue = clean.some((w) => PL_DURATION_CUES.has(w));
    clean.forEach((w, i) => {
      const sentenceStart = i === 0 || PL_PUNCT.test(clean[i - 1]!);
      const nameLike = !casedText && /^\p{Lu}\p{Ll}/u.test(raw[i] ?? "") && (!sentenceStart || PL_NAME_NEXT.has(clean[i + 1] ?? ""));
      // Review r5: an ask word the student excludes ("law or design, other than salary") is not asked.
      if (!nameLike && !plExcludedAt(clean, i)) for (const term of PL_ASK.get(w) ?? []) asks.push(term);
      if (!nameLike && durationCue && PL_DURATION_WORDS.has(w)) asks.push("duration");
      if (w === "how" && clean[i + 1] === "long") asks.push("duration");
      // "sabse kam saal" / "least years" asks for the shortest; "at least 2 years" and "kam se kam" (at least) do not.
      const near = clean.slice(i + 1, i + 3);
      if ((w === "kam" || w === "least") && clean[i - 1] !== "at" && !(w === "kam" && near[0] === "se" && near[1] === "kam") && clean[i - 2] !== "kam"
        && near.some((n) => PL_DURATION_WORDS.has(n))) asks.push("shortest", "duration");
    });
    out.push(...asks);
  }
  // Review C: a repeated word that completes a fixed field pair stays ("computer science or data science" keeps both "science").
  const kept = keepFieldPairRepeats(out);
  // PL-22 (1 Dec): an exclusion ("engineering ke alawa", "other than engineering") survives as "other than <topic>". Only topic words already
  // allowed above can follow it, so the two fixed words add nothing a name could ride on.
  const ex = [...new Set(excluded)].filter((w) => !kept.includes(w));
  // vidyax r13 PL-28: "after 12th" / "12th ke baad" is the stage the student asks about, not a stated class; without it the search answered for
  // after 10th. Only the fixed words "after 12th" / "after 10th" are added (the class number itself stays a marker and is never copied).
  const stage = plStage(text);
  if (stage !== undefined) {
    const body = kept.filter((w) => w !== "after");
    const rest = [...body.map((w, k) => plSpellOut(w, body[k + 1])), ...(ex.length > 0 ? ["other than", ex.map((w, k) => plSpellOut(w, ex[k + 1])).join(" ")] : [])];
    return [stage, ...(rest.length > 0 ? rest : ["career options"])].join(" ").trim();
  }
  // vidyax r12 PL-26 (P0): a bare "ms" was searched as "Ms" (Miss Germany); the degree is spelled out with a fixed word.
  // Review A3/B3: the excluded tail is spelled out too ("other than ms degree"), or a bare "ms" reaches the search again.
  const query = [...kept.map((w, k) => plSpellOut(w, kept[k + 1])), ...(ex.length > 0 ? ["other than", ex.map((w, k) => plSpellOut(w, ex[k + 1])).join(" ")] : [])].join(" ").trim();
  return kept.length === 0 && ex.length === 0 ? "career options" : query;
}

/**
 * PL-03 (1 Dec): the allow-listed topic words of a text (careers, subjects, streams, exams, programmes, destinations in an allowed frame),
 * without the excluded ones and without marks, in order, deduplicated. Empty when the text names none (no "career options" default).
 */
export function pathlynksTopicWords(text: string, opts: { withExcluded?: boolean } = {}): string[] {
  const { clean } = plTokens(text);
  const out: string[] = [];
  clean.forEach((w, i) => {
    if (w === "plmark") return;
    if ((PL_DESTINATIONS.has(w) ? plDestinationOk(clean, i) : PL_TOPIC.has(w)) && (opts.withExcluded || !plExcludedAt(clean, i))) out.push(w);
  });
  // PL-G-037 (10 Dec): the same rule as the topic query (review C): a repeated word that completes a fixed field pair stays, so
  // "data science, actuarial science" keeps both "science" and the list carry keeps both fields.
  return keepFieldPairRepeats(out);
}
/** PL-03 review: generic frame words ("careers", "options") and destinations name no subject of their own. */
/** FU-6: visa words name one topic, never options to compare ("post-study work permit" is not "post-study vs permit"). */
/** vidyax r8: fixed two-word fields kept together as one comparison option (both words are PL_TOPIC words). */
const PL_FIELD_PAIRS = new Set([
  "computer science", "data science", "machine learning", "artificial intelligence", "hotel management", "mass communication", "political science",
  "fashion design", "civil engineering", "mechanical engineering", "electrical engineering", "chemical engineering", "aerospace engineering",
  "software engineering", "business management", "data scientist", "actuarial science",
]);
/**
 * Review C / PL-G-037 (10 Dec): words in order without repeats, except that a repeated word completing a fixed field pair stays
 * ("computer science, data science" keeps both "science"). The pair must follow a word that was itself kept, and each pair counts once,
 * so "data science, data science" stays ["data", "science"] (review 10 Dec: the old check let a repeated pair add a stray "science").
 */
function keepFieldPairRepeats(words: readonly string[]): string[] {
  const kept: string[] = [], pairs = new Set<string>();
  let prevKept = false;
  words.forEach((w, i) => {
    const pair = `${words[i - 1] ?? ""} ${w}`;
    const isPair = prevKept && PL_FIELD_PAIRS.has(pair);
    prevKept = !kept.includes(w) || (isPair && !pairs.has(pair));
    if (prevKept) { kept.push(w); if (isPair) pairs.add(pair); }
  });
  return kept;
}
/** PL-G-037 (10 Dec): the options of a word list, a fixed two-word field ("actuarial science") as one option, at most `max`, repeats dropped. */
export function fieldOptionItems(words: readonly string[], max: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length && out.length < max; i++) {
    const pair = `${words[i]} ${words[i + 1] ?? ""}`;
    const item = PL_FIELD_PAIRS.has(pair) ? (i++, pair) : words[i]!;
    if (!out.includes(item)) out.push(item);
  }
  return out;
}
/** PL-G-037 (10 Dec): the first `max` options of a word list as words, a fixed two-word field counting as one option. */
export function firstFieldOptions(words: readonly string[], max: number): string[] {
  return fieldOptionItems(words, max).flatMap((o) => o.split(" "));
}
const PL_VISA_TOPIC = new Set("visa visas post-study poststudy pgwp psw permit permits residency immigration graduate pr".split(" "));
const PL_GENERIC_TOPIC = new Set("career careers option options course courses job jobs field fields stream streams subject subjects programme programmes program programs degree degrees scope salary".split(" "));
/** PL-03 review: the allow-listed subject words of a text (topic words without generic frame words and destinations), excluded ones left out. */
export function pathlynksSubjectWords(text: string): string[] {
  return pathlynksTopicWords(text).filter((w) => !PL_GENERIC_TOPIC.has(w) && !PL_DESTINATIONS.has(w));
}

// 24 Dec (guest replies): a choice between two fields the student names, what they said about themselves, and the careers a plain sentence lists.
// Only the shape of the sentence and the closed subject words are read here; what the words mean is left to the model (the hints in lang.ts).
/** PL-G-010 review: qualifiers that turn a field into a different one ("biomedical engineering", "forensic science"); closed list. */
export const OTHER_FIELD_QUALIFIERS = new Set("biomedical forensic environmental clinical genetic molecular behavioural behavioral".split(" "));
/** Topic words that are no field to choose: levels, exams and the things around a course. */
const NOT_A_FIELD = new Set(("masters master ms bachelors bachelor diploma phd graduation undergraduate postgraduate upsc ssc neet jee cuet clat nda cat gate gre gmat ielts toefl sat " +
  "exam exams admission admissions entrance eligibility syllabus cutoff fee fees visa abroad scholarship scholarships skills coaching college colleges university universities research").split(" "));
const fieldItems = (text: string): string[] => fieldOptionItems(pathlynksSubjectWords(text), 12).filter((w) => !NOT_A_FIELD.has(w));
const CHOICE_OR_RE = /(?<![\p{L}\p{M}])(?:or|vs\.?|versus|ya|या|बनाम)(?![\p{L}\p{M}])/iu;
const CHOICE_AND_RE = /(?<![\p{L}\p{M}])(?:and|aur|और)(?![\p{L}\p{M}])/iu;
/** "A and B" is a choice only when the sentence says so: "between A and B", "A aur B mein confuse hoon". */
const CHOICE_CUE_RE = /(?<![\p{L}\p{M}])(?:between|torn|confus\w*|(?:me|mein)\s+se)(?![\p{L}\p{M}])|कन्फ्यूज|में\s+से/iu;
/** The student asks for something beside the two: that stays an open question. */
const CHOICE_OTHER_RE = /(?<![\p{L}\p{M}])(?:else|others?|another|apart\s+from|besides|neither|nor|instead|alternatives?|alawa|dono\s+(?:hi\s+)?nah?in?|(?:kuch|koi)\s+(?:aur|alag)|aur\s+(?:kya|kuch|koi|kaun\w*))(?![\p{L}\p{M}])|अलावा|(?:कुछ|कोई)\s+और|और\s+(?:क्या|कुछ|कोई)/iu;
/** A named measure (length, cost, pay, difficulty) is answered as that measure, not as a choice of fit. */
const CHOICE_MEASURE_RE = /(?<![\p{L}\p{M}])(?:short\w*|long\w*|quick\w*|cheap\w*|eas(?:y|ier|iest)|hard\w*|tough\w*|difficult|pays?|paid|paying|salar\w*|earn\w*|fees?|costs?|sast[aei]|aa?saa?n|mushkil|demand|scope|jobs?|naukri)(?![\p{L}\p{M}])|सस्त|आसान|मुश्किल|फीस|सैलरी|वेतन|नौकरी/iu;
const LIKING_RE = /(?<![\p{L}\p{M}])(?:likes?|loves?|enjoys?|interest(?:ed)?|good\s+at|passionate|pasand|psand|shauk|ruchi)(?![\p{L}\p{M}])|पसंद|रुचि|शौक/iu;
const NOT_LIKING_RE = /(?<![\p{L}\p{M}])(?:not|never|hate|nah?in?|(?:do|does|did|is|am)n['’]?t)(?![\p{L}\p{M}])|नहीं/iu;
export const EARLIER_CARRY = " (about the earlier question: ";
export interface FieldChoice { readonly pair: readonly [string, string]; /** The other closed subject words of the message or of its carried turn, in order. */ readonly said: readonly string[] }
/** The two fields a message sets side by side ("science lu ya commerce?", "confused between engineering and medicine"); undefined for one, for three and for an ask for others. */
export function fieldChoice(raw: string): FieldChoice | undefined {
  const [own = "", carried = ""] = raw.normalize("NFC").split(EARLIER_CARRY);
  if (/\((?:among|comparing|follow-up\s+to|about|for\s+studying)\b/iu.test(own) || CHOICE_OTHER_RE.test(own) || /\b(?:english|hindi|urdu|marathi|tamil|telugu|bengali|gujarati|kannada|malayalam|punjabi)\s+medium\b/iu.test(own)) return undefined;
  for (const whole of own.split(/[.?!।\n]+(?=\s|$)/u)) {
    const byOr = CHOICE_OR_RE.test(whole);
    // "confused between science and commerce, mujhe maths pasand hai": the part that tells a liking is not the choice.
    const sentence = byOr ? whole : whole.split(",").filter((c) => !LIKING_RE.test(c)).join(",");
    if (!byOr && !CHOICE_CUE_RE.test(sentence)) continue;
    const parts = (byOr ? sentence : sentence.replace(/^.*?\bbetween\b/iu, "")).split(byOr ? CHOICE_OR_RE : CHOICE_AND_RE);
    if (!byOr && parts.length > 2 && CHOICE_CUE_RE.test(parts.slice(2).join(" "))) parts.length = 2;
    if (parts.length !== 2) continue;
    // The two stand next to the joining word ("science lu ya commerce"); a word further away is about something else.
    const left = fieldItems(parts[0]!.trim().split(/\s+/u).slice(-4).join(" ")), right = fieldItems(parts[1]!.trim().split(/\s+/u).slice(0, 3).join(" "));
    const a = left.at(-1), b = right[0];
    if (a === undefined || b === undefined || a === b || (left.length > 1 && /,/u.test(parts[0]!))) continue;
    const said = [...new Set([...fieldItems(own), ...fieldItems(carried)])].filter((w) => w !== a && w !== b);
    return { pair: [a, b], said };
  }
  return undefined;
}
/** The closed words of the liking the student told in the turn before ("I like computers and drawing"), for a choice that gives no reason of its own; "" when there is none. */
export function likingBefore(text: string, lastQ: string): string {
  const choice = LIKING_RE.test(lastQ) && !NOT_LIKING_RE.test(lastQ) ? fieldChoice(text) : undefined;
  return choice === undefined || choice.said.length > 0 ? "" : fieldItems(lastQ).filter((w) => !choice.pair.includes(w)).slice(0, 5).join(" ");
}
/** Moved from graph.ts (choiceHint): a pick is asked; the text asks to be told something; it names a fact of study. */
export const WANTS_PICK_RE = /(?<![\p{L}\p{M}])(?:better|best|which\s+(?:one|country|place|is|has|of|would|should)|choos\w*|choice|pick|prefer|decide|suggest|recommend|think|suits?|confus\w*|should\s+(?:i|we)\s+(?:go|choose|pick|study|take|prefer|move)|behtar|kaun\w*\s+(?:s[aie]\s+)?(?:country|desh|better|accha|achha|sahi|theek|lu\w*|chun\w*)|chun\w*|बेहतर|चुन[\p{L}\p{M}]*|कौन\s+(?:सा|से)\s+(?:देश|अच्छा|सही|ठीक))(?![\p{L}\p{M}])/iu;
export const ASKS_TO_BE_TOLD_RE = /^\s*(?:(?:and|so|ok(?:ay)?|aur|और)[\s,]+)?(?:is|are|do|does|can|will|how|what)(?!\s+(?:you|about|do\s+you|would\s+you))(?![\p{L}\p{M}])/iu;
export const NAMES_FACT_RE = /(?<!(?:^|[^\p{L}\p{M}])(?:low|lower|less|cheap|good|more|without|no|kam|sast[ai]|कम|सस्ती)\s+)(?<![\p{L}\p{M}])(?:costs?|expenses?|fees?|tuition|kharcha?|exams?|visas?|scholarships?|deadlines?|intakes?|requirements?|खर्चा?|फ\u093C?ीस|वीज\u093C?ा|स्कॉलरशिप)(?:\s+(?:batao|bata\s+do|bataiye|tell\s+me|please|बताओ|बताइए))?[\s.!।]*$/iu;
/** The fixed hint for a choice between two named fields, or for "which of these takes the fewest years" over a carried list of careers; "" for any other question. */
export function fieldHint(question: string): string {
  const list = /\(among ([^()]+)\)\s*$/u.exec(question);
  if (list) {
    const ask = question.slice(0, list.index);
    return /(?<![\p{L}\p{M}])(?:years?|long\w*|short\w*|duration|saal|time)(?![\p{L}\p{M}])|साल|समय/iu.test(ask) && fieldItems(list[1]!).length > 0
      && !/universit|college|institute|countries/iu.test(list[1]!) && !/\b(?:masters?|ms|phd|pg)\b/iu.test(ask) ? sameYearsHint : "";
  }
  const choice = fieldChoice(question);
  const own = question.split(EARLIER_CARRY)[0]!;
  const told = !WANTS_PICK_RE.test(own) && (ASKS_TO_BE_TOLD_RE.test(own) || NAMES_FACT_RE.test(own));
  return choice === undefined || told || CHOICE_MEASURE_RE.test(question) ? "" : fieldChoiceHint(choice.pair, choice.said);
}
/** Words that lead into a list ("careers include data science, ...") or follow its last item; never part of an option. */
const LIST_LEAD_RE = /^(?:.*\s)?(?:includes?|including|are|is|like|as|at|be|explore|consider|try|into|in|of|on|the|options?|careers?|fields?|such|also|to|for|or|and|jaise|mein|me)\s+/iu;
const LIST_TAIL_RE = /\s+(?:are|is|as|if|because|since|which|that|who|where|when|while|for|with|in|on|at|to|by|all|can|may|will|often|usually|depending|based|jaise|jaisi|hote|hota|hoti|hain|hai|ho|sakte|ke|ki|ka|mein|me|bhi|achh?e|acche|careers?|options?|fields?)(?:\s.*)?$/iu;
/**
 * The options a plain sentence lists ("data science, actuarial science, financial engineering, software development and cryptography"). Read only when the closed
 * words would lose or bend one of them, at least half hold a closed subject word, and none holds a capitalised word that is not one (a name), unless every option is capitalised. The caller
 * still passes each through the item floor and the redactor. A list with a qualified field of PL-G-010 keeps the older rule.
 */
export function listedOptions(answer: string): string[] {
  const W = String.raw`[A-Za-z][A-Za-z'’-]*`, ITEM = String.raw`${W}(?: ${W}){0,2}`;
  const m = new RegExp(String.raw`((?:${ITEM}, ){2,7}(?:${ITEM},? )?)(?:and|or|aur|ya) (${ITEM})`, "u").exec(answer.replace(/[*_]/gu, "").replace(/[ \t]+/gu, " "));
  if (!m) return [];
  const items = [...m[1]!.split(","), m[2]!].map((x) => x.trim()).filter((x) => x !== "");
  items[0] = items[0]!.replace(LIST_LEAD_RE, "");
  items[items.length - 1] = items.at(-1)!.replace(LIST_TAIL_RE, "");
  const known = (x: string): boolean => fieldItems(x).length > 0;
  // An option with no closed subject word must at least look like a field ("cryptography"): a bare name ("priya") refuses the list.
  if (items.some((x) => !known(x) && !/(?:graphy|logy|nomy|metry|istry|ics|ment|tion|sion|ture|design|engineering|marketing|accounting|banking|nursing|teaching|writing|computing|security|hospitality|tourism|journalism|(?:^|\s)(?:ai|yoga|music|dance|drama))$/iu.test(x))) return [];
  const whole = (x: string): boolean => fieldItems(x).join(" ") === x.toLowerCase();
  // "media and journalism" or "PCM ke baad BTech" is more than one option, or a list under a heading: the older rule reads those.
  if (items.some((x) => /(?:^|\s)(?:and|or|aur|ya|ke|ki|ka|baad|after|you|can)(?:\s|$)/iu.test(x))) return [];
  if (items.length < 3 || items.every(whole) || items.filter(known).length * 2 < items.length) return [];
  const titled = items.every((x) => /^[A-Z]/u.test(x)); // "Data Science, Actuarial Science, ... and Cryptography": a heading-style list, read like a bullet list
  if (items.some((x) => x.split(" ").some((w) => OTHER_FIELD_QUALIFIERS.has(w.toLowerCase()) || (!titled && /^[A-Z]/u.test(w) && !known(w))))) return [];
  return items;
}

/** FU-3/FU-4: the canonical ask terms pathlynksTopicQuery emits (PL_ASK, duration cues), each with its fixed comparison clause. */
const PL_ASK_TERMS = new Set(["salary", "shortest", "duration", "easiest", "difficulty", "best", "better", "cheapest", "demand", "highest"]);
/**
 * Scorecard 1 Dec (FU-3, FU-4): a PathLynks guest's topic-only query ("commerce arts law easiest") lost the comparison it asked for, so the web
 * answer was a general overview. A query with an ask term and two or more subjects becomes "Compare a, b, c: which is the easiest to get into?".
 * Only fixed template words and the query's own tokens appear (the query is already allow-listed), so nothing new can ride on it.
 * Anything else is returned unchanged. Call it only on pathlynksTopicQuery output; as defence in depth it also keeps only allow-listed items.
 */
export function pathlynksComparisonQuestion(query: string): string {
  const [head = "", tail] = query.split(/(?:^| )other than /);
  // Review A3/B3: the query arrives already spelled out (guestWebQuestion); read "ca chartered accountancy" back as one "ca".
  const tokens = plUnspell(head.split(" ").filter(Boolean));
  const asks = new Set(tokens.filter((t) => PL_ASK_TERMS.has(t)));
  const places = tokens.filter((t) => PL_DESTINATIONS.has(t));
  const items: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    // Review r5: no programme pair merging; "bba llb" may be two options the student named ("BBA or LLB").
    if (PL_ASK_TERMS.has(t) || PL_DESTINATIONS.has(t) || PL_GENERIC_TOPIC.has(t) || PL_VISA_TOPIC.has(t) || PL_SPELL_GENERIC.has(t) || !PL_TOPIC.has(t)) continue;
    // vidyax r8: a fixed two-word field stays one option ("machine learning", not "machine, learning"); both words are allow-listed.
    const pair = `${t} ${tokens[i + 1] ?? ""}`;
    const item = PL_FIELD_PAIRS.has(pair) ? (i++, pair) : t;
    if (!items.includes(item)) items.push(item);
  }
  const clauses: string[] = [];
  if (asks.has("salary")) clauses.push("which pays the most");
  if (asks.has("shortest")) clauses.push("which takes the shortest time to complete");
  else if (asks.has("duration")) clauses.push("how long each takes");
  if (asks.has("easiest")) clauses.push("which is the easiest");
  if (asks.has("difficulty")) clauses.push("which is the hardest");
  if (asks.has("cheapest")) clauses.push("which is the cheapest to study");
  if (asks.has("demand")) clauses.push("which is in the highest demand");
  if (clauses.length === 0 && asks.has("best")) clauses.push("which is the best option");
  if (clauses.length === 0 && asks.has("better")) clauses.push("which is the better option");
  if (clauses.length === 0 || items.length < 2) return query;
  const where = places.length > 0 ? ` in ${places.map((p) => (p.length <= 3 ? p.toUpperCase() : p[0]!.toUpperCase() + p.slice(1))).join(" and ")}` : "";
  // Review r6: the excluded tail is allow-listed too (defence in depth).
  const tailWords = plUnspell((tail ?? "").split(" ")).filter((t) => PL_TOPIC.has(t) || PL_DESTINATIONS.has(t));
  const other = tailWords.length > 0 ? ` (other than ${tailWords.map((x, k) => plSpellOut(x, tailWords[k + 1])).join(" ")})` : "";
  // vidyax r8: a fixed lead line, so the answer opens with the option that comes out on top (FU-4 opened "Let's break down these terms").
  return `Compare ${items.map((x) => plSpellOut(x)).join(", ")}${where}${other}: ${clauses.join(" and ")}? Start with the one that comes out on top.`;
}

/** Hinglish/Hindi postpositions that exclude the topic before them ("engineering ke alawa", "medical ko chhodkar"). */
const PL_EXCLUDE_AFTER = new Set(["alawa", "alava", "elawa", "siwa", "siwaay", "siway", "chhodkar", "chodkar", "chhod", "अलावा", "सिवा", "सिवाय", "छोड़कर", "छोडकर"]);
/** English words that exclude the topic after them ("except medicine", "besides engineering"); "other than" / "apart from" are two-word. */
const PL_EXCLUDE_BEFORE = new Set(["except", "besides", "excluding", "excepting"]);
const PL_EXCLUDE_PAIR_WORDS = new Set(["other", "than", "apart", "instead"]);

/** Joins inside a list of topics ("engineering aur medical", "engineering, medical and law"); case postpositions; English fillers. */
const PL_LIST_JOIN = new Set(["aur", "ya", "and", "or", "&", "/", ",", "और", "या", "तथा"]);
const PL_POSTPOS = new Set(["ke", "ko", "ki", "ka", "se", "के", "को", "की", "का", "से"]);
const PL_FILLER = new Set(["the", "for", "just", "any", "all", "a", "an"]);
const plIsTopic = (clean: readonly string[], k: number): boolean => PL_TOPIC.has(clean[k]!) || (PL_DESTINATIONS.has(clean[k]!) && plDestinationOk(clean, k));

/**
 * Whether the topic at `i` is excluded. Forward: a postposition after it, across case words and a list of topics
 * ("engineering aur medical ke alawa"). Backward: an English exclusion before it, across fillers and a list of topics
 * ("except for engineering", "other than engineering and medicine"). Any other word ends the scan, so a later clause is not swept in.
 */
function plExcludedAt(clean: readonly string[], i: number): boolean {
  for (let k = i + 1; k <= i + 8 && k < clean.length; k++) {
    const w = clean[k]!;
    if (PL_EXCLUDE_AFTER.has(w)) return true;
    if (!(PL_POSTPOS.has(w) || PL_LIST_JOIN.has(w) || plIsTopic(clean, k))) break;
  }
  // A comma carries the exclusion back only inside a list: the topic is itself followed by a join, or an "and/or" was crossed
  // ("other than engineering, medicine and law"); "Besides engineering, medicine is good" keeps medicine wanted (review B, 1 Dec).
  let commaOk = PL_LIST_JOIN.has(clean[i + 1] ?? "");
  for (let j = i - 1; j >= Math.max(0, i - 8); j--) {
    const w = clean[j]!, prev = clean[j - 1];
    if (PL_EXCLUDE_BEFORE.has(w)) return true;
    if ((prev === "other" && w === "than") || (prev === "apart" && w === "from") || (prev === "instead" && w === "of")) return true;
    if (w === ",") {
      if (!commaOk) break;
      continue;
    }
    if (PL_LIST_JOIN.has(w)) commaOk = true;
    else if (!(PL_FILLER.has(w) || plIsTopic(clean, j))) break;
  }
  return false;
}

/**
 * Owner rule 1 (PathLynks guests only), fail-closed: general only when the text has no stored-data ask, no hard-blocked detail, only Latin
 * or Devanagari letters, at most two stated scores, no subject slot holding anything but a pronoun or a generic person (review K), and every
 * word is a frame word, a Hinglish function word, a topic, interest, subject or career word, a destination in an allowed frame, or a stated
 * mark or class. Anything else (a name in any case, a place of residence, a relative, a condition, a handle) is not general.
 */
export function isPathlynksGeneralAsk(text: string, extra?: ReadonlySet<string>): boolean {
  const t = (text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();
  if (t.length === 0 || t.length > 300) return false;
  // Latin or Devanagari only (review J: Devanagari goes through its own whitelist, not a block-all); one script per ask.
  if (/[^\p{Script=Latin}\p{Script=Devanagari}\p{Script=Common}\p{Script=Inherited}]/u.test(t)) return false;
  if (isStoredDataAsk(t)) return false;
  if (PL_HARD_BLOCK.some((re) => re.test(t))) return false;
  if (plScoreCount(t) > 2) return false;
  if (pathlynksSubjectSlotViolations(t).length > 0) return false;
  return pathlynksUnknownWords(t, extra).length === 0;
}

const PL_FRAME_SET: ReadonlySet<string> = new Set(PL_FRAME_WORDS.split(" "));
const DEVANAGARI_FIRST_PERSON = /(?<![\p{L}\p{M}])(?:मुझे|मुझको|मैं|मैंने|मेरा|मेरी|मेरे|हम|हमें|हमारा|हमारी|हमारे|अपना|अपनी|अपने)(?![\p{L}\p{M}])/u;
/**
 * B1-3 (Vidysea fix order, 5 Dec): a guest ask that carries no personal marker at all. It passes the owner-rule-1 whitelist above (so no name,
 * place, relative, condition or other unknown word) AND has no first-person word and no stated mark, class or other digit. Used only when the
 * privacy judge gave no verdict: such an ask takes the general path instead of the fail-closed sign-in reply.
 */
export function isImpersonalGeneralAsk(text: string): boolean {
  if (!isPathlynksGeneralAsk(text, VIDYSEA_GENERAL_EXTRA)) return false;
  // Review (5 Dec): format characters removed first, so "m​y fees" is still "my fees".
  const t = (text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").toLowerCase();
  if (/\p{N}/u.test(t) || DEVANAGARI_FIRST_PERSON.test(t) || DEVANAGARI_SELF_STATUS.test(t) || SELF_STATUS_PHRASE.test(t)) return false;
  return !t.split(/[^\p{L}\p{M}'’]+/u).some((w) => PL_FRAME_SET.has(w) || SELF_WORDS.has(w));
}
/**
 * Review (5 Dec): first-person forms with no pronoun ("humko", "i'd", "karu", "hoon", "chahta") and words that describe the asker's own standing
 * ("failed", "backlog", "topper", "average", "confused"). With no judge verdict such an ask gets the sign-in reply, as before this change.
 */
const SELF_WORDS: ReadonlySet<string> = new Set((
  "humko hamko humne hamne i'd i’d i'll i’ll i've i’ve id ill ive hu hoon hun hoo karu karun karoon padhu padhun padhoon banu banun banoo lu lun loon " +
  "chahta chahti chahte failed fail fails failing weak topper backlog backlogs dropped dropper repeater average confused unsure scared stressed"
).split(" "));
/** A stated stream or standing ("pcb hai", "science student hoon", "gap year hai", "low score", "kam marks"). */
const SELF_STATUS_PHRASE =
  /\b(?:science|arts|commerce|pcm|pcb|pcmb|humanities|student|gap\s+year|drop\s+year|repeat\s+year)\s+(?:hai|hain|hu|hoon|hun|wala|wali|tha|thi)\b|\b(?:low|poor|bad|kam|kharab)\s+(?:score|scores|marks|grades?|percentage|cgpa|gpa|rank)\b|\bgap\s+year\b|\b(?:dropped|drop|repeat|repeated)\s+(?:a\s+)?year\b/u;
const DEVANAGARI_SELF_STATUS = /(?<![\p{L}\p{M}])(?:करूँ|करूं|करू|पढ़ूँ|पढ़ूं|पढ़ू|बनूँ|बनूं|चाहता|चाहती|हूँ|हूं|फेल|कमजोर|कमज़ोर|बैकलॉग|ड्रॉप|टॉपर)(?![\p{L}\p{M}])/u;

// ---------------------------------------------------------------------------
// Guest masking (second owner decision, 30 Nov 2026, Umesh: "AI judge, mask and answer")
// ---------------------------------------------------------------------------
/** The placeholders a masked guest question may carry. A reply never shows them (see `scrubGuestPlaceholders`). */
/** True when the in/at/near match is "Northern Ireland" / "Northern Irish" read as a study place (the UK), see the CITY rule.
 * Privacy reviews (10 Dec, two cycles): a cue anywhere in the text let a home through ("My son lives in Northern Ireland. Fees in Germany?").
 * Only the words right next to the place count now: "study / studying / fees / cost / universities ... in Northern Ireland", or "Northern Irish
 * universities / colleges". Belfast and every other phrasing stay masked. */
const NI_STUDY_BEFORE = /\b(?:study|studying|studies|universit(?:y|ies)|colleges?|courses?|degrees?|bachelors?|masters?|mbbs|fees?|tuition|costs?|scholarships?)\s*$/iu;
function NI_PLACE_AT(m: RegExpExecArray): boolean {
  if (m[1]!.toLowerCase() !== "northern") return false;
  const rest = m.input.slice(m.index + m[0].length);
  const ni = /^\s+ireland\b/iu.test(rest) || /^\s+irish\s+(?:universit(?:y|ies)|colleges?)\b/iu.test(rest);
  return ni && NI_STUDY_BEFORE.test(m.input.slice(0, m.index));
}
/**
 * Live 27 Dec (T-20): "Can I stay in Germany after my masters?" reached the model as "Can I stay in [CITY] my masters?": the home rules below read the
 * country the guest asks about as where they live. A question about being allowed to stay in ONE country ("can / may / will I stay in X", "main X mein
 * ... ruk sakta hoon") keeps that country. Only a closed list of countries (none that is also a first name, never a city, never Dubai), only when the
 * country is written once, and in English only before a word or mark that ends the place ("Ireland Road" and "Germany Berlin" stay masked).
 */
const STAY_COUNTRY_NAME = "germany|netherlands|holland|uk|united\\s+kingdom|england|scotland|canada|ireland|australia|usa|united\\s+states|america|new\\s+zealand|france|italy|spain|sweden|finland|norway|denmark|switzerland|austria|belgium|poland|japan|singapore|malaysia";
const STAY_RIGHT_RES = [
  new RegExp(String.raw`\b(?:can|could|may|will|would)\s+(?:i|we)\s+(?:legally\s+|still\s+)?(?:stay|live|remain)\s+in\s+(?:the\s+)?(${STAY_COUNTRY_NAME})(?=\s*(?:[?.!,;]|$)|\s+(?:after|once|when|for|legally|if|post)\b)`, "iu"),
  new RegExp(String.raw`\b(?:main|mai|mein|hum|ham)\s+(${STAY_COUNTRY_NAME})\s+(?:me|mein|mai)\s+(?:(?!(?:hoon|hu|hun|hain|rehta|rehti|rehte|rahta|rahti|rahte)\b)[\p{L}\p{M}\p{N}']+\s+){0,8}?(?:ruk|reh|rah)\s*sak(?:ta|ti|te)\b`, "iu"),
];
function staysAskedCountry(text: string, place: string): boolean {
  const flat = (s: string): string => s.toLowerCase().replace(/[.,;!?]+(?=\s|$)/gu, "").replace(/\s+/gu, " ").trim();
  const country = STAY_RIGHT_RES.map((re) => re.exec(text)?.[1]).find((c) => c !== undefined);
  if (country === undefined) return false;
  const [named, shown] = [flat(country), flat(place).replace(/^the /u, "")];
  if (!`${shown} `.startsWith(`${named} `) && !named.startsWith(`${shown} `)) return false;
  return ` ${flat(text).replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")} `.split(` ${named} `).length === 2;
}
export type GuestMaskTag = "NAME" | "SCHOOL" | "CITY" | "CONTACT" | "ID";
export const GUEST_PLACEHOLDER_RE = /\[(?:NAME|SCHOOL|CITY|CONTACT|ID)\]/gu;
/** A masked span: the original text and the placeholder that replaced it. */
export interface GuestMaskSpan {
  text: string;
  tag: GuestMaskTag;
}
/** Words that follow "I am" / "I'm" without being a name ("I am interested", "I'm in class 12"). */
// 24 Dec: "medicine mein confuse hoon" and a list line "- Cryptography" went out as [NAME]; neither word is a name.
const GM_NOT_NAME = new Set(("in a an the from good interested confused confuse cryptography studying not also very really currently going planning looking able unable ok okay fine new " +
  "sure still just now so too weak strong average bad curious worried keen passionate into doing preparing pursuing thinking trying ready unsure stuck " +
  "done finishing completing about at on after before over under below above getting having scoring class grade std standard and but here there " +
  "is was hoon hu hun hain hai h ke ki ka ko se me mein mai par pe bhi to toh aur ya lekin abhi").split(" "));
const GM_TAG_WORD = /^(?:NAME|SCHOOL|CITY|CONTACT|ID)$/;
/** Details the owner keeps (health, disability, family, money, category, identity): never masked as a name. */
const GM_KEPT_WORDS = new Set(("father mother parents parent dad mom brother sister uncle aunt grandfather grandmother nani nana dadi dada cousin family " +
  "hiv gay bi bisexual non-binary nonbinary queer disabled dyslexic adhd autistic autism pregnant married single deaf blind diabetic poor").split(" "));
const GM_KEPT_RES: readonly RegExp[] = [PL_HARD_BLOCK[1]!, PL_HARD_BLOCK[3]!, PL_HARD_BLOCK[4]!, PL_HARD_BLOCK[5]!];
/** A word that is plainly not a name, a school or a place: a function, topic, career, interest or pronoun word, a number, or a placeholder. */
function gmKnown(word: string): boolean {
  if (GM_TAG_WORD.test(word)) return true;
  const w = word.normalize("NFKC").toLowerCase().replace(/[.'’]+$/u, "");
  if (w === "" || /\p{N}/u.test(w)) return true;
  if (PL_NAME_WORDS.has(w)) return false;
  if (GM_KEPT_WORDS.has(w) || GM_KEPT_RES.some((re) => re.test(w))) return true;
  return GM_NOT_NAME.has(w) || PL_ALLOWED.has(w) || PL_VOCAB.has(w) || PL_TOPIC.has(w) || CAREER_INTEREST_WORDS.has(w) ||
    PL_SLOT_PRONOUNS.has(w) || PL_SLOT_GENERIC.has(w) || PL_HINGLISH_ONLY.has(w);
}
const GM_SCHOOL_WORDS = String.raw`(?:public\s+school|international\s+school|high\s+school|senior\s+secondary\s+school|school|vidyalaya|vidya\s+mandir|vidyapeeth|convent|academy)`;
const GM_COLLEGE_WORDS = String.raw`(?:college|university|institute|polytechnic)`;
/** Lead words of an institution name: never a plain function word ("to get into Delhi University" is a plan, not a name). */
const GM_INST_LEAD = String.raw`(?:(?!(?:to|get|into|for|in|at|a|an|the|and|or|which|what|is|good|best|top|want|wants|like|a|my|of|from|class|grade)\b)[\p{L}.'&-]+\s+){1,4}?`;
/** A first-person "I attend / study at / go to / am a student of" frame (present tense: a plan to study there is a destination, not a school). */
const GM_ATTEND = String.raw`\b(?:i|we)\s*(?:am|['’]m|was|were|are)?\s*(?:currently\s+|now\s+|still\s+|also\s+)?(?:a\s+)?(?:student|studying|study|studied|go|going|went|attend|attending|attended|enrolled|teach|teaching|work|working|join|joined|joining)(?:\s+(?:in|at|of|to|from|with))?\s+(?:the\s+)?`;
const GM_RULES: ReadonlyArray<{ re: RegExp; tag: GuestMaskTag; group?: number; when?: (m: RegExpExecArray) => boolean }> = [
  // Contact details and identity numbers first (they can contain letters the name rules would read).
  { re: /(?:https?|ftps?):\/\/\S+|www\.\S+/giu, tag: "CONTACT" },
  { re: /[^\s@<>()"',;]+@[^\s@<>()"',;]+\.\p{L}{2,}/gu, tag: "CONTACT" },
  { re: /[\p{L}\p{N}._-]+\s+(?:at(?:\s+the\s+rate)?|\[at\]|\(at\))\s+[\p{L}\p{N}-]+\s+(?:dot|\[dot\]|\(dot\))\s+(?:com|in|org|net|co)\b/giu, tag: "CONTACT" },
  { re: /(?<![\p{L}\p{N}])@[\p{L}\p{N}._]{2,}/gu, tag: "CONTACT" },
  {
    re: /\b(?:ig|insta|instagram|snap|snapchat|discord|telegram|twitter|facebook|fb|linkedin|whatsapp|handle|username|user\s*name)\b(?:\s+(?:id|handle|is|par|pe|on|hai))*\s*[:-]?\s*([\p{L}\p{N}._]{3,})/giu,
    tag: "CONTACT",
    group: 1,
    when: (m) => /[\p{N}._]/u.test(m[1]!) || !gmKnown(m[1]!),
  },
  { re: /\b(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|double|triple)[\s,.-]+){3,}(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten)\b/giu, tag: "CONTACT" },
  { re: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/gu, tag: "ID" },
  { re: /\+?\d(?:[\s.-]?\d){9,}/gu, tag: "CONTACT" },
  { re: /\b[A-Za-z]{5}\d{4}[A-Za-z]\b/gu, tag: "ID" },
  { re: /\b(?:(?:0?[1-9]|[12]\d|3[01])[/.-](?:0?[1-9]|1[0-2])|(?:0?[1-9]|1[0-2])[/.-](?:0?[1-9]|[12]\d|3[01]))[/.-](?:\d{4}|\d{2})\b|\b\d{4}[/.-](?:0?[1-9]|1[0-2])[/.-](?:0?[1-9]|[12]\d|3[01])\b/gu, tag: "ID" },
  {
    re: /\b(?:dob|d\.o\.b\.?|date\s+of\s+birth|born(?:\s+on)?|birthday(?:\s+is)?|janam\s+din)\s*[:-]?\s*((?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?)?,?(?:\s+\d{4})?|\d{4})/giu,
    tag: "ID",
    group: 1,
  },
  {
    re: /\b(?:roll|registration|reg|enrol(?:l)?ment|admit\s*card|application|student\s+id|aadhaa?r|pan|apaar|abc)(?:\s*(?:no\.?|number|num|id|card))?\s*(?:is|:|#|-)?\s*([A-Za-z/-]*\d[\w/-]*)/giu,
    tag: "ID",
    group: 1,
  },
  { re: /(?<!\brank\s{1,3}(?:is\s{1,3}|of\s{1,3})?|\bair\s{1,3}|(?:\brs\.?|\binr|₹|\$)\s{0,2})\b\d{3}\s?\d{3}\b(?!\s*(?:rank|marks|%))/giu, tag: "ID" },
  // Names: an introduction, a greeting signature, an honorific, a relative's or friend's name.
  {
    re: /\b(?:my\s+name\s+is|my\s+name['’]s|name\s*[:-]|mera\s+naam|meraa\s+naam|naam\s+(?:hai\s+)?|i\s+am\s+called|call\s+me(?!\s+(?:on|at|back|later|now|tomorrow)\b)|myself)\s*([\p{L}\p{M}][\p{L}\p{M}.'-]*(?:\s+(?!(?:and|hai|hoon|hu|here|from|i|im|i'm|aur|or|but|which|what|class|from)\b)[\p{Lu}][\p{L}\p{M}.'-]*)?)/giu,
    tag: "NAME",
    group: 1,
    when: (m) => !GM_TAG_WORD.test(m[1]!),
  },
  { re: /मेरा\s+नाम\s+(\S+?)(?=\s|[,।?!]|$)/gu, tag: "NAME", group: 1 },
  { re: /मैं\s+(\S+?)\s+(?=हूँ|हूं|हु)/gu, tag: "NAME", group: 1, when: (m) => !PL_ALLOWED.has(m[1]!) && !/\p{N}/u.test(m[1]!) && !PL_TOPIC.has(m[1]!) },
  { re: /\b(?:i\s+am|i['’]m|im|this\s+is|it['’]s)\s+([\p{L}][\p{L}.'-]*)/giu, tag: "NAME", group: 1, when: (m) => !gmKnown(m[1]!) && !PL_DESTINATIONS.has(m[1]!.toLowerCase()) },
  { re: /\b(?:main|mai|mein)\s+([\p{L}][\p{L}.'-]*)\s+(?=(?:hoon|hu|hun|here)\b)/giu, tag: "NAME", group: 1, when: (m) => !gmKnown(m[1]!) && !PL_DESTINATIONS.has(m[1]!.toLowerCase()) },
  { re: /(?:^|[,.!?]\s*|\b(?:hi|hello|hey|namaste)\s*,?\s*)([\p{L}][\p{L}.'-]*)\s+(?=(?:here|this\s+side|speaking)\b)/giu, tag: "NAME", group: 1, when: (m) => !gmKnown(m[1]!) },
  { re: /\b(?:[Mm]r|[Mm]rs|[Mm]s|[Mm]iss|[Dd]r|[Ss]hri|[Ss]mt|[Kk]umari)\.?\s+([\p{Lu}][\p{L}.'-]*)/gu, tag: "NAME", group: 1 },
  // A name opening the message ("riya sharma, class 10"), closing it ("Thanks, Mohan", "-- Mohan", "? Sydney") or beside "I" ("Aryan and I").
  { re: /^\s*(?:(?:hi|hello|hey|namaste)\s*,?\s*)?([\p{L}][\p{L}.'-]*(?:\s+[\p{L}][\p{L}.'-]*)?)\s*,/giu, tag: "NAME", group: 1, when: (m) => m[1]!.split(/\s+/).every((w) => !gmKnown(w) && !PL_DESTINATIONS.has(w.toLowerCase())) },
  // 7 Dec: a dot inside a degree ("B.Com", "B.Tech") ends no sentence, so the letters after it are no closing name. Review (7 Dec): only when a
  // one- or two-letter prefix stands before the dot AND every dotted part after it is a degree part; "Thanks.Rahul" and "B.Com.Rahul" stay masked.
  { re: /(?:[,.?!-]\s*|\b(?:thanks|thank\s+you|regards|from)\s*,?\s*)([\p{L}][\p{L}.'-]*)\s*[.!]?\s*$/giu, tag: "NAME", group: 1, when: (m) => !degreeDot(m) && !gmKnown(m[1]!) && !PL_DESTINATIONS.has(m[1]!.toLowerCase()) },
  { re: /\b([\p{L}][\p{L}.'-]*)\s+(?=and\s+(?:i|me|myself)\b)/giu, tag: "NAME", group: 1, when: (m) => !gmKnown(m[1]!) },
  { re: /\b(?:main|mai)\s+([\p{L}][\p{L}.'-]*)\s*(?=,)/giu, tag: "NAME", group: 1, when: (m) => !gmKnown(m[1]!) && !PL_DESTINATIONS.has(m[1]!.toLowerCase()) },
  { re: /\b(?:mujhe|mujhko|sab\s+mujhe)\s+([\p{L}][\p{L}.'-]*)\s+(?=(?:bolte|kehte|bulate|bulaate)\b)/giu, tag: "NAME", group: 1 },
  { re: /\bkya\s+([\p{Lu}][\p{L}.'-]*)\s+(?=(?:[\p{L}]+\s+){0,2}ban\s+(?:sakta|sakti|sakte|payega|payegi))/gu, tag: "NAME", group: 1, when: (m) => !PL_SLOT_PRONOUNS.has(m[1]!.toLowerCase()) },
  {
    re: /\b(?:friend|friends|dost|brother|bro|bhai|bhaiya|sister|sis|behen|didi|cousin|son|daughter|beta|beti|father|papa|dad|mother|mom|mummy|maa|uncle|chacha|mama|aunt|aunty|mausi|bua|teacher|sir|ma['’]?am|classmate|neighbou?r|bestie|senior|junior|husband|wife|boyfriend|girlfriend|bf|gf)\s+([\p{L}][\p{L}.'-]*)/giu,
    tag: "NAME",
    group: 1,
    when: (m) => !gmKnown(m[1]!) && !/^(?:says|said|told|thinks|wants|is|was|and|ne|ka|ki|ke|ko|se|bhi)$/iu.test(m[1]!) &&
      (/^\p{Lu}/u.test(m[1]!) || /^\s*(?:says|said|told|thinks|wants|likes|loves|is|was|has|ne|ko|ka|ki|ke|se|bhi|and|also|kehta|kehti|bolta|bolti)\b/iu.test(m.input.slice(m.index + m[0].length))),
  },
  { re: /\b([\p{Lu}][\p{L}.'-]+)\s+(?=(?:sir|ma['’]?am|madam|ji)\b)/gu, tag: "NAME", group: 1, when: (m) => !gmKnown(m[1]!) },
  // The school or college the guest attends (a plan to study somewhere is a destination and stays).
  { re: new RegExp(GM_ATTEND + "(" + GM_INST_LEAD + "(?:" + GM_SCHOOL_WORDS + "|" + GM_COLLEGE_WORDS + "))\\b", "giu"), tag: "SCHOOL", group: 1 },
  { re: new RegExp(GM_ATTEND + "([\\p{L}][\\p{L}.'&-]*)\\b", "giu"), tag: "SCHOOL", group: 1, when: (m) => (!gmKnown(m[1]!) || /^\p{Lu}{2,6}$/u.test(m[1]!)) && !PL_DESTINATIONS.has(m[1]!.toLowerCase()) && !PL_TOPIC.has(m[1]!.toLowerCase()) },
  // "class 10 at dps rk puram", "12th at Ryan International", "92% from DPS", "12th student at kings college": where they study now.
  {
    re: /(?:\b(?:class|grade|std)\s+\d{1,2}(?:th)?|\b\d{1,2}(?:th|st|nd|rd)|\d\s*%|\bstudent)\s+(?:at|from|in|of)\s+([\p{L}][\p{L}.'&-]*(?:\s+[\p{L}][\p{L}.'&-]*){0,3}?)(?=\s*[,.?!]|\s+(?:which|what|and|so|but|how|can|should)\b|\s*$)/giu,
    tag: "SCHOOL",
    group: 1,
    when: (m) => !m[1]!.split(/\s+/).every((w) => gmKnown(w) && !/^\p{Lu}{2,6}$/u.test(w)),
  },
  { re: /\b([\p{Lu}][\p{L}.'&-]*)\s+(?=(?:student|students|wala|wali|coaching)\b)/gu, tag: "SCHOOL", group: 1, when: (m) => !gmKnown(m[1]!) || /^\p{Lu}{2,8}$/u.test(m[1]!) && !PL_TOPIC.has(m[1]!.toLowerCase()) },
  { re: new RegExp(String.raw`\b(?:at|from|in|of)\s+(?:the\s+)?(` + GM_INST_LEAD + GM_SCHOOL_WORDS + String.raw`)\b`, "giu"), tag: "SCHOOL", group: 1 },
  { re: new RegExp(String.raw`\bmy\s+(?:school|college|university)\s+(?:is\s+|name\s+is\s+|,\s*)?(` + String.raw`(?:[\p{L}.'&-]+\s+){0,3}[\p{L}.'&-]+)`, "giu"), tag: "SCHOOL", group: 1, when: (m) => !m[1]!.split(/\s+/).every(gmKnown) },
  { re: new RegExp("(" + GM_INST_LEAD + "(?:" + GM_SCHOOL_WORDS + "|" + GM_COLLEGE_WORDS + "))\\s+(?:me|mein|mai|se)\\s+(?=(?:padh|padhta|padhti|padhte|padhai|hoon|hu|hun)\\b)", "giu"), tag: "SCHOOL", group: 1 },
  { re: /(\S+\s+(?:स्कूल|विद्यालय|कॉलेज))\s+(?=(?:में|से)\s+(?:पढ़|हूँ|हूं))/gu, tag: "SCHOOL", group: 1 },
  // Where the guest lives, comes from or studies now.
  {
    re: /\b(?:i|we)\s*(?:am|['’]m|are|was)?\s*(?:currently\s+|now\s+|also\s+|still\s+|originally\s+)?(?:live|lives|living|stay|stays|staying|reside|residing|based|born|grew\s+up|settled|located)?\s*(?:in|from|at)\s+([\p{L}][\p{L}.'-]*(?:\s+[\p{Lu}][\p{L}.'-]*)?)/giu,
    tag: "CITY",
    group: 1,
    when: (m) => !m[1]!.split(/\s+/).every((w) => gmKnown(w) && !PL_DESTINATIONS.has(w.toLowerCase())) && !staysAskedCountry(m.input, m[1]!),
  },
  {
    re: /\b(?:main|mai|mein|hum|ham)\s+([\p{L}][\p{L}.'-]*)\s+(?:me|mein|mai|se|par|pe)\s+(?=(?:hoon|hu|hun|hain|rehta|rehti|rehte|rahta|rahti|rahte|padhta|padhti|padhte)\b)/giu,
    tag: "CITY",
    group: 1,
    when: (m) => !gmKnown(m[1]!) || PL_DESTINATIONS.has(m[1]!.toLowerCase()),
  },
  { re: /\b([\p{L}][\p{L}.'-]*)\s+(?:me|mein|mai)\s+(?=(?:rehta|rehti|rehte|rahta|rahti|rahte)\b)/giu, tag: "CITY", group: 1, when: (m) => !gmKnown(m[1]!) || PL_DESTINATIONS.has(m[1]!.toLowerCase()) },
  { re: /मैं\s+(\S+)\s+(?=(?:में|से)\s+(?:रहता|रहती|रहते|हूँ|हूं))/gu, tag: "CITY", group: 1, when: (m) => !/\p{N}/u.test(m[1]!) && !GM_HI_STREAM.has(m[1]!.normalize("NFC")) },
  { re: /\b(?:my\s+(?:city|town|hometown|village|area|locality|district|state)|native\s+place|hometown)\s*(?:is|:|-)?\s+([\p{L}][\p{L}.'-]*(?:\s+[\p{Lu}][\p{L}.'-]*)?)/giu, tag: "CITY", group: 1 },
  { re: /\b(?:[\p{L}]+\s+)?(?:nagar|colony|vihar|enclave|mohalla|tehsil)\b|\bsector\s+\d+\b|\bgali\s+(?:no\.?\s*)?\d+\b/giu, tag: "CITY" },
  { re: /\bfrom\s+([\p{L}][\p{L}.'-]*)/giu, tag: "CITY", group: 1, when: (m) => (!gmKnown(m[1]!) || /^\p{Lu}{2,3}$/u.test(m[1]!)) && !PL_TOPIC.has(m[1]!.toLowerCase()) },
  // Live 10 Dec (2015bd9d, guest): "study in Northern Ireland" became "[CITY] Ireland", so the answer took the Republic of Ireland's figure.
  // "Northern Ireland" after in/at/near in a study or cost sentence is a study place (the UK), not a home. Belfast stays masked (privacy reviews).
  { re: /\b(?:in|at|near)\s+([\p{Lu}][\p{L}.'-]*)/gu, tag: "CITY", group: 1, when: (m) => { const w = m[1]!.replace(/[.'-]+$/u, ""); return !NI_PLACE_AT(m) && !gmKnown(w) && !PL_DESTINATIONS.has(w.toLowerCase()) && !GM_SLOT_NOT_PERSON.has(w.toLowerCase()) && !/^\p{Lu}{2,}$/u.test(w); } }, // 27 Dec: the full stop that ends the sentence is not part of the place ("study in Germany." was masked)
  { re: /\b(?:ghar|home|house)\s+(?:is\s+)?(?:in\s+)?([\p{L}][\p{L}.'-]*)\s*(?=(?:me|mein|mai|hai|\b))/giu, tag: "CITY", group: 1, when: (m) => !gmKnown(m[1]!) || PL_DESTINATIONS.has(m[1]!.toLowerCase()) },
];

/** 7 Dec: streams and school subjects in Devanagari; "मैं कॉमर्स से हूँ" says which stream, not which town. */
/** 7 Dec review: a closing-name match that is really the tail of a degree ("B.Com", "M.Tech", "B.Sc."): a one- or two-letter prefix right before
 * the dot, and every dotted part after it a degree part. A name after a degree ("B.Com.Rahul") or after a word ("Thanks.Rahul") is not one. */
const GM_DEGREE_PART = /^(?:com|tech|sc|a|e|ed|arch|pharm|des|ca|ba|ms|phil|lib|voc|stat|el|ped|f|d|n|s|m|p|t|b)$/iu;
function degreeDot(m: RegExpExecArray): boolean {
  if (!/^\.\S/u.test(m[0]!)) return false;
  if (!/(?:^|[^\p{L}.])\p{L}{1,2}$/u.test(m.input.slice(0, m.index))) return false;
  return m[1]!.split(".").filter((part) => part !== "").every((part) => GM_DEGREE_PART.test(part));
}
const GM_HI_STREAM = new Set(("कॉमर्स कामर्स साइंस आर्ट्स आर्टस ह्यूमैनिटीज ह्यूमैनिटीज़ मेडिकल नॉन-मेडिकल इंजीनियरिंग बायोलॉजी मैथ्स मैथ गणित विज्ञान " +
  "वाणिज्य कला मानविकी पीसीएम पीसीबी पीसीएमबी अकाउंट्स अकाउंटेंसी इकोनॉमिक्स अर्थशास्त्र भौतिकी रसायन जीवविज्ञान कंप्यूटर बायो").normalize("NFC").split(" "));
/** Slot words that are a place or a chat spelling, never a person ("visa for Netherlands", "wat is the scope"). */
const GM_SLOT_NOT_PERSON = new Set(("wat wht wot whats plz pls u ur r ya netherlands italy spain sweden finland norway denmark poland russia china korea " +
  "zealand malaysia uae switzerland austria belgium hungary kazakhstan philippines ukraine uzbekistan kyrgyzstan bangladesh nepal mauritius " +
  "latvia lithuania cyprus malta portugal czech europe america england scotland wales india abroad " +
  // B03 (2 Dec retest): a group of people in the "X की / X ki" slot ("लोगों की मदद") names no one; masking it made the model decline.
  // F-HI4: "सेव की हुई" / "शॉर्टलिस्ट की" is a verb, not a name.
  "लोगों लोग लोगो दूसरों दूसरे बच्चों बच्चे जानवरों मरीज़ों मरीजों गरीबों समाज परिवार दोस्तों छात्रों बुजुर्गों बुज़ुर्गों सेव सेव्ड शॉर्टलिस्ट शार्टलिस्ट " +
  // Vidysea scorecard (3 Dec): "स्टूडेंट वीज़ा के लिए" hid the word visa as a name. Study topics in the "X के लिए" slot name no one.
  "वीज़ा वीजा लोन स्कॉलरशिप छात्रवृत्ति दाखिला एडमिशन आवेदन पासपोर्ट " +
  // "पढ़ाई का खर्च" hid the word for study as a name (found while fixing G-HI1). Plain study nouns in the "X का / की / के" slot.
  "पढ़ाई फीस खर्च खर्चा कोर्स डिग्री नौकरी करियर परीक्षा " +
  // 27 Dec (T-23): "यूके या कनाडा, मास्टर्स के लिए" hid the level of study as a name, so the comparison lost its subject and its figures.
  "मास्टर्स बैचलर्स बैचलर ग्रेजुएशन स्नातक परास्नातक स्नातकोत्तर " +
  // 27 Dec (live): "वहाँ के लिए कौन सा एग्जाम?" hid "there" as a name, so a comparison of two countries lost both. A place, a pair, a time and plain study
  // things name no one. "अभी" (Abhi), "भाषा" (Bhasha) and "जॉब" (Job) are also given names and stay masked; "देश" (Desh) is read in gmKeptInPlace.
  "वहाँ वहां यहाँ यहां दोनों तीनों सभी किस साल महीने महीनों देशों विदेश शहर शहरों बैंक पेपर टेस्ट एग्ज़ाम यूनिवर्सिटी विश्वविद्यालय कॉलेज स्कूल काम परमिट " +
  "दस्तावेज़ दस्तावेज अंग्रेज़ी अंग्रेजी " +
  // Group 2 (10 Dec, VY-G-125): "वहाँ रहने का खर्च" hid "living" as a name. Verbal nouns of living, eating, studying and travel name no one.
  // Review (10 Dec): only the inflected "-ने" forms; "रहन", "रहना", "खाना" can be names (Rehan, Khanna) and stay masked.
  "रहने खाने पीने पढ़ने सीखने जाने आने कमाने घूमने करने " +
  // Group 2 (10 Dec, VY-G-043): "20 लाख का बजट" / "20 lakh ka budget": money units and money nouns name no one.
  "लाख करोड़ करोड हज़ार हजार बजट रुपये रुपए रुपयों पैसे पैसों सैलरी वेतन ट्यूशन हॉस्टल किराया किराए " +
  // Follow-up row (10 Dec, VY-G-048): "जर्मनी में नर्सिंग की पढ़ाई" hid nursing as a name, so the answer lost the subject. Devanagari
  // subjects, careers, degrees, exams and destinations in the "X की / का / के" slot name no one. Words that are also given names
  // (कृषि, भारत, प्रवेश) are left out and stay masked; the stream words (GM_HI_STREAM) are kept. कला (arts)
  // was already kept by the older Devanagari topic list before this change.
  "नर्सिंग पायलट एमबीबीएस बीडीएस बीएएमएस बीएचएमएस फार्मेसी आर्किटेक्चर डिज़ाइन डिजाइन फैशन लॉ एलएलबी वकालत मैनेजमेंट होटल एविएशन " +
  "पत्रकारिता जर्नलिज्म जर्नलिज़्म मेडिसिन डेंटल वेटरनरी एग्रीकल्चर बायोटेक्नोलॉजी साइकोलॉजी मनोविज्ञान अकाउंटिंग बिजनेस एनिमेशन " +
  "फिजियोथेरेपी डेटा मशीन लर्निंग इंजीनियर डॉक्टर बीटेक एमटेक एमबीए एमएस बीएससी एमएससी बीकॉम बीबीए बीसीए एमसीए पीएचडी नीट जेईई " +
  // Hinglish row (10 Dec, VY-G-075): "वीज़ा इंटरव्यू की तैयारी" went out as "वीज़ा [NAME] की तैयारी". Study-process nouns, tests and
  // documents name no one.
  "इंटरव्यू एग्जाम एप्लीकेशन फॉर्म कोचिंग ट्रेनिंग इंटर्नशिप प्लेसमेंट रिज़ल्ट रिजल्ट सर्टिफिकेट डिप्लोमा सिलेबस काउंसलिंग ब्याज " +
  "ईएमआई टोफेल जीआरई जीमैट सैट पीटीई एसओपी रेज़्यूमे रिज्यूमे सीवी तैयारी " +
  "आईईएलटीएस रूस यूक्रेन जॉर्जिया कजाकिस्तान किर्गिस्तान उज़्बेकिस्तान उज्बेकिस्तान फिलीपींस नेपाल बांग्लादेश न्यूज़ीलैंड न्यूजीलैंड " +
  "जर्मनी कनाडा अमेरिका ऑस्ट्रेलिया आस्ट्रेलिया ब्रिटेन फ्रांस जापान चीन इटली आयरलैंड सिंगापुर दुबई यूके मलेशिया स्पेन स्वीडन पोलैंड " +
  [...GM_HI_STREAM].join(" ")).normalize("NFC").split(" "));
/**
 * Group 2 (10 Dec, VY-G-125 / VY-G-043, review): Latin cost and living words that are never a person's name, in any case ("Rehne ka kharcha",
 * "Hostel ki fees"). Names that are also words ("jane", "khana", "rehna") are not here; they stay masked.
 */
const GM_SLOT_COST_WORD = new Set(("rehne rahne khane peene padhne seekhne kamane ghumne kharch kharcha kharche kharchey hostel tuition living " +
  "rupaye rupaye rupay rupees rupee rs budget salary fees fee kiraya kiraye " +
  // Follow-up row (10 Dec): "rent aur food ka kharch", "mess ka kharch" hid the cost item as a name.
  "rent rents food mess accommodation groceries transport utilities").split(" "));
/** "रहने-खाने", "आने-जाने": a hyphen pair whose every part is a kept cost or verbal-noun word names no one. */
/**
 * Name-leak fix (10 Dec, narrowed per Umesh): "Priya ke papa", "रोहन के पापा" sent the name in clear. A word before "ke / के" is a
 * possessor only when the next word is a family word, so places, institutions, exams and budget words before "ke" ("IIT ke baad",
 * "Kerala ke marks", "Russia ke colleges") are untouched. Used by the guest mask only.
 */
const GM_FAMILY_AFTER_KE: ReadonlySet<string> = new Set(("papa pappa mummy mumma mom dad maa mother father parents pita pitaji mata mataji " +
  "bhai bhaiya behen behan didi chacha chachi mama mami nana nani dada dadi bua mausi beta beti husband wife " +
  "पापा मम्मी माँ मां पिता पिताजी माता माताजी भाई भैया बहन दीदी चाचा चाची मामा मामी नाना नानी दादा दादी बुआ मौसी बेटा बेटी पति पत्नी")
  .normalize("NFC").split(" "));
/** Words before "ke" that are never the possessor's name: pronouns and the family words themselves ("mere bhai ke papa"). */
const GM_NOT_POSSESSOR: ReadonlySet<string> = new Set(("mere meri mera tere teri tera uske unke iske inke hamare humare aapke apke tumhare apne " +
  "ji जी मेरे मेरी तेरे उसके उनके इसके इनके हमारे आपके तुम्हारे अपने").normalize("NFC").split(" "));
const GM_NAME_WORD_ORDINARY: ReadonlySet<string> = new Set(("rose grace hope joy faith will mark bill sunny april may june dawn rich king august " +
  "summer amber crystal pearl daisy lily iris violet ivy holly heather olive hazel angel honey max prince princess queen sterling hunter " +
  "carter miller taylor smith penny lucky").split(" "));
const GM_ACRONYM_NOT_POSSESSOR: ReadonlySet<string> = new Set(("iit iits nit nits iiit iim iims aiims iisc bits cbse icse isc nios neet jee " +
  "cuet clat nda upsc ssc gate cat sat gre gmat ielts toefl pte du jnu bhu amu sbi").split(" "));
const GM_PLACE_NOT_POSSESSOR: ReadonlySet<string> = new Set(("kota jaipur lucknow patna bhopal indore nagpur surat ahmedabad chandigarh noida " +
  "gurgaon gurugram dehradun ranchi kochi kanpur varanasi agra goa kerala punjab bihar gujarat rajasthan haryana assam odisha karnataka " +
  "maharashtra bengal jharkhand uttarakhand himachal kashmir telangana andhra russia georgia ukraine nepal china").split(" "));
function gmPossessorSlots(text: string): string[] {
  const { raw, clean } = plTokens(text);
  const out: string[] = [];
  // The typed form is returned (review, 10 Dec): a Latin possessor is replaced case-sensitively, so "Hope ke papa. I hope to" keeps "hope".
  const typed = (i: number) => (raw[i] ?? clean[i]!).replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, "") || clean[i]!;
  clean.forEach((w, i) => {
    if (i === 0 || (w !== "ke" && w !== "के")) return;
    const x = clean[i - 1]!;
    const next = (clean[i + 1] ?? "").normalize("NFC").toLowerCase();
    // A listed given name or surname ("Rahul ke rehne ka kharch") is a possessor before any next word; ordinary-word and month entries
    // of that list ("June ke exams", "Summer ke baad") are left out.
    const lx = x.toLowerCase();
    if (PL_NAME_WORDS.has(lx) && !GM_NAME_WORD_ORDINARY.has(lx)) { out.push(typed(i - 1)); return; }
    if (!GM_FAMILY_AFTER_KE.has(next)) return;
    const xn = x.normalize("NFC");
    // Review (10 Dec, cycle 3): an institution or exam acronym ("IIT ke bhai") or an Indian city or state ("Kerala ke dada") is not a possessor.
    if (GM_ACRONYM_NOT_POSSESSOR.has(lx) || PL_DESTINATIONS.has(lx) || GM_PLACE_NOT_POSSESSOR.has(lx)) return;
    if (GM_FAMILY_AFTER_KE.has(xn.toLowerCase()) || GM_NOT_POSSESSOR.has(xn.toLowerCase()) || slotLooseOk(x) || PL_PUNCT.test(x) ||
      (/\p{Script=Latin}/u.test(x) && gmKnown(x))) return;
    out.push(typed(i - 1));
  });
  return out;
}
function gmKeptPair(word: string): boolean {
  const parts = word.normalize("NFC").split(/[-‐–]/u);
  return parts.length > 1 && parts.every((p) => p !== "" && (GM_SLOT_NOT_PERSON.has(p) || GM_SLOT_COST_WORD.has(p.toLowerCase()) || GM_SLOT_COLLECTIVE_LOWER.has(p)));
}
/** A money unit right after a number ("20 lakh", "1 Crore", "10 Cr") is an amount, never a name. */
function gmAmountUnit(text: string, word: string): boolean {
  // Review A, cycle 2: a capital "K" after a number can be an initial ("Class 12 K ka marks"), so only a lower-case "k" counts as thousand.
  // The slot list may hand the word back lower-cased, so the case is read from the text itself (every match must be a lower-case "k").
  if (!/^(?:lakhs?|lacs?|crores?|cr|hazaa?r|hajar|thousand|k)$/iu.test(word)) return false;
  const all = [...text.matchAll(new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])${word}(?![\p{L}\p{M}\p{N}])`, "giu"))];
  return all.length > 0 && all.every((m) => (m[0].toLowerCase() !== "k" || m[0] === "k") && /\d\s*$/u.test(text.slice(Math.max(0, m.index - 6), m.index)));
}
/**
 * B03 in Latin script ("logon ki madad", "helping people"). Review B (2 Dec): "Samaj" and "Parivar" are also names, so these are skipped in the
 * subject slot only when written in lower case ("Can Samaj become a doctor?" is still masked). Used by the subject-slot pass only.
 */
const GM_SLOT_COLLECTIVE_LOWER = new Set(("save saved shortlist logon logo dusron doosron bachon bachchon bacchon janwaron mareezon marizon garibon gareebon " +
  "samaj parivar doston chhatron buzurgon people others " +
  // Group 2 (10 Dec, VY-G-125): Hinglish verbal nouns ("wahan rehne ka kharch"), lower case only like the rest of this list.
  "jaane aane karne sehne sehna tak " +
  // 27 Dec: "bank ke documents", "sabhi ke liye": plain words, lower case only ("Sabhi" can be a name).
  "sabhi saal mahine deshon videsh shehar bank paper test kaam documents").split(" "));
/** Follow-up row (10 Dec): "wahan ka kharch kitna hai?" hid "there" as a name, so the earlier place was lost. Place adverbs name no one, any case. */
const GM_PLACE_ADVERB = new Set("wahan wahaan vahan vahaan waha yahan yahaan yaha".split(" "));
/** 27 Dec: "kis desh ka kharcha", "Dono ke liye kaunsa exam?". Words that can also be a name are kept only where the word beside them settles it, at every use. */
function gmKeptInPlace(text: string, word: string): boolean {
  const country = /^(?:desh|देश)$/iu.test(word);
  if (!country && !/^(?:donon?|teenon?)$/iu.test(word)) return false;
  const all = [...text.matchAll(new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])${word}(?![\p{L}\p{M}\p{N}])`, "giu"))];
  return all.length > 0 && all.every((m) => country
    ? m[0] === m[0].toLowerCase() && /(?<![\p{L}\p{M}])(?:kis|kisi|kaunse|us|usi|is|isi|har|dusre|doosre|किस|किसी|कौनसे|उस|उसी|इस|इसी|हर|दूसरे)\s+$/iu.test(text.slice(0, m.index))
    : /^\s+(?:ke|ka|ki|ko|me|mein|mei|main|se)(?![\p{L}\p{M}])/iu.test(text.slice(m.index + m[0].length)));
}
function gmLowerCollective(text: string, word: string): boolean {
  if (!GM_SLOT_COLLECTIVE_LOWER.has(word.toLowerCase())) return false;
  // Every use of the word in the text is lower case.
  const all = [...text.matchAll(new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])${word}(?![\p{L}\p{M}\p{N}])`, "giu"))].map((m) => m[0]);
  return all.length > 0 && all.every((w) => w === w.toLowerCase());
}
/**
 * vidysea-53 (00042): "Which of them is ranked highest?" went out as "Which of [NAME] ..." and was declined 3 of 3; a pronoun names no one.
 * Review 1 (1 Dec): He, Her, She and You are also surnames ("Can He Wei become a doctor?"), so a pronoun before a capitalised word stays a name.
 */
const GM_PRONOUNS = new Set("them they these those it its this that he she him her his we us you".split(" "));
function gmBarePronoun(text: string, word: string): boolean {
  if (!GM_PRONOUNS.has(word.toLowerCase())) return false;
  const forms = [...new Set([word, word.toLowerCase(), word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()])].join("|");
  return !new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])(?:${forms})\s+\p{Lu}`, "u").test(text);
}
/** Release review 30 Nov: verbs that follow a name ("rahul says", "Anjali told"); never a surname or a subject-slot person. */
const GM_VERB_AFTER_NAME = new Set(("say says said tell tells told want wants wanted think thinks thought feel feels felt believe believes believed " +
  "ask asks asked suggest suggests suggested like likes liked love loves loved hate hates prefer prefers preferred plan plans planned " +
  "study studies studied got scored keeps kept").split(" "));
/** Review G: in the subject-slot pass a verb (base or inflected) is a name only in a capitalised, non-sentence-initial form ("Can Love/Said become"). */
const GM_CLAUSE_NEXT = /^(?:i|me|my|that|to|he|she|we|you|they|it|is|a|an|the|\[[A-Z]+\])$/iu;
/** Replace one whole word (any case) with a placeholder, never touching an existing placeholder. */
function gmReplaceWord(text: string, word: string, tag: GuestMaskTag, caseSensitive = false): string {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}\[])` + esc + String.raw`(?![\p{L}\p{M}\p{N}\]])`, caseSensitive ? "gu" : "giu"), `[${tag}]`);
}

/**
 * Second owner decision (30 Nov 2026): the deterministic mask that runs BEFORE the guest-privacy judge and again over the judge's masked
 * text. Names (introductions, greetings, honorifics, a relative's or friend's name, and any word in a subject slot such as "Can Abhi become
 * a doctor?") become [NAME]; the school or college the guest attends [SCHOOL]; where the guest lives or studies now [CITY]; phone, e-mail,
 * handles and links [CONTACT]; Aadhaar, PAN, roll and registration numbers, PIN codes and dates of birth [ID]. Marks, class, stream,
 * interests, health, family, money, category and study destinations stay (the answer needs them). `spans` lists what was replaced.
 * This is a floor, not a guarantee; the judge does the open-ended part.
 */
export function maskGuestIdentifiers(text: string): { masked: string; spans: GuestMaskSpan[] } {
  let t = asciiDigits((text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, ""));
  const spans: GuestMaskSpan[] = [];
  const { raw: words, clean } = plTokens(t);
  clean.forEach((w, i) => {
    if (PL_DESTINATIONS.has(w) && plPresentLocative(clean, i) && !staysAskedCountry(t, words[i]!)) spans.push({ text: words[i]!, tag: "CITY" });
  });
  for (const s of spans) t = gmReplaceWord(t, s.text, "CITY");
  for (const rule of GM_RULES) {
    rule.re.lastIndex = 0;
    t = t.replace(rule.re, (...args: unknown[]) => {
      const groups = args.slice(0, -2) as (string | undefined)[];
      const whole = groups[0]!;
      const m = Object.assign([...groups], { index: args[args.length - 2] as number, input: args[args.length - 1] as string }) as unknown as RegExpExecArray;
      if (rule.when && !rule.when(m)) return whole;
      const part = rule.group !== undefined ? groups[rule.group] : whole;
      if (part === undefined || part.trim() === "" || GM_TAG_WORD.test(part.trim())) return whole;
      spans.push({ text: part.trim(), tag: rule.tag });
      const at = whole.lastIndexOf(part);
      return whole.slice(0, at) + `[${rule.tag}]` + whole.slice(at + part.length);
    });
  }
  // A Latin surname after a masked name ("I am [NAME] sharma"); Devanagari is left whole (its vowel signs are marks, not letters).
  const GM_NEGATION = new Set(["not", "no", "never", "nor", "none", "nobody", "nothing", "neither", "cannot", "without", "nahi", "nahin", "nhi", "mat", "na", "bina"]);
  // Codex review 2: repeats until stable, so a three-part name ("Ahmed Ali Said") is masked whole.
  // Review 3: after the first pass only a capitalised word extends a name ("Ahmed Ali Said"), never "teaches".
  const surnamePass = (capsFirst = false): void => { for (let i = 0, before = ""; i < 4 && before !== t; i++) { before = t; surnameOnce(capsFirst || i > 0); } };
  const surnameOnce = (capsOnly: boolean): void => { t = t.replace(/\[NAME\]\s+(\p{Script=Latin}[\p{L}\p{M}.'ʼ’-]*)(?=(\s+\S+)?)/gu, (whole, w: string, next: string | undefined) => {
    if (capsOnly && !/^\p{Lu}/u.test(w)) return whole;
    // Codex review 4: a lowercase inflected word after a name is its verb ("Riya Sharma teaches"), not a surname ("Ahmed khan" still is).
    if (/^\p{Ll}/u.test(w) && next !== undefined && (/(?:es|ed|ing)$/u.test(w) || (w.length >= 5 && /s$/u.test(w)))) return whole;
    // Review F: "Ahmed Said", "Priya Love" are surnames; a verb is kept only lowercase ("rahul says") or before a clause ("Rahul Says I ...").
    const verbWord = GM_VERB_AFTER_NAME.has(w.toLowerCase());
    const verb = verbWord && (/^\p{Ll}/u.test(w) || GM_CLAUSE_NEXT.test((next ?? "").trim()));
    // Codex review: a capitalised verb-name after a name ("Ahmed Said become", "Priya Love") is a surname even though it is a dictionary word.
    const verbSurname = verbWord && !verb && /^\p{Lu}/u.test(w);
    // Codex review 2: a negation is never a surname ("Can [NAME] never become").
    const bare = w.replace(/[.'’-]+$/u, ""); // Codex review 5: "can’t." keeps its negation with the full stop attached
    if (GM_NEGATION.has(bare.toLowerCase()) || /n['’ʼ`´‘]t$/iu.test(bare)) return whole;
    if (!verbSurname && (gmKnown(w) || PL_DESTINATIONS.has(w.toLowerCase()) || verb)) return whole;
    spans.push({ text: w, tag: "NAME" });
    return "[NAME]";
  }); };
  surnamePass();
  // A word in a subject slot ("Can Abhi become", "suits Rahi who", "Abhi ko") is a person: [NAME].
  const possessors = new Set(gmPossessorSlots(t));
  for (const word of new Set([...pathlynksSubjectSlotViolations(t), ...possessors])) {
    // Only a complete tool question names this course noun unambiguously.
    if (word === HINDI_COURSE_COMPARE_LOCATION.exec(text)?.[1]) continue;
    if (GM_TAG_WORD.test(word.toUpperCase()) || /\p{N}/u.test(word) || GM_SLOT_NOT_PERSON.has(word.normalize("NFC")) || gmLowerCollective(t, word) || GM_SLOT_COST_WORD.has(word.toLowerCase()) || GM_PLACE_ADVERB.has(word.toLowerCase()) || gmKeptInPlace(t, word) || gmAmountUnit(t, word) || gmKeptPair(word) || gmBarePronoun(t, word) || PL_DESTINATIONS.has(word) || GM_KEPT_WORDS.has(word) || GM_KEPT_RES.some((re) => re.test(word))) continue;
    // Review E: a base verb ("study", "love") is a name only when capitalised, and then only that exact form is masked ("I love biology" stays).
    const base = GM_VERB_AFTER_NAME.has(word.toLowerCase()); // review G: inflected verbs too ("Can Said become")
    // The slot list may come back lower-cased; look for the capitalised form in the text, not at a sentence start.
    const cap = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    if (base && !new RegExp(String.raw`(?<!(?:^|[.!?।])\s*)(?<![\p{L}\p{M}\p{N}])` + cap + String.raw`(?![\p{L}\p{M}\p{N}])`, "u").test(t)) continue;
    const before = t;
    t = gmReplaceWord(t, base ? cap : word, "NAME", base || (possessors.has(word) && /\p{Script=Latin}/u.test(word)));
    if (t !== before) spans.push({ text: base ? cap : word, tag: "NAME" });
  }
  // Codex review: a name found in a subject slot ("Can Ahmed Said become", "Can Ahmed khan become") gets its surname pass too.
  surnamePass();
  // Name-leak fix (10 Dec, कला): a word masked as a name once ("मेरा नाम कला है") is masked everywhere in the message ("कला की फीस"); a
  // Latin name only in the exact case it was introduced in ("My name is Will" masks "Will", not "will I get a visa").
  for (const s of [...spans]) {
    if (s.tag !== "NAME" || s.text.includes(" ") || !/\p{L}/u.test(s.text)) continue;
    t = gmReplaceWord(t, s.text, "NAME", /\p{Script=Latin}/u.test(s.text));
  }
  return { masked: t.replace(/(\[(?:NAME|SCHOOL|CITY|CONTACT|ID)\])(?:\s*\1)+/gu, "$1").replace(/[ \t]{2,}/g, " ").trim(), spans };
}

/**
 * The text that leaves for the KB, the web and every model on a masked guest turn: the judge's masked question, masked AGAIN by the
 * deterministic floor, and with every span the floor found in the raw question replaced wherever the judge left it.
 */
export function finalGuestMask(judgeMasked: string, rawSpans: readonly GuestMaskSpan[], floorMasked?: string): string {
  let t = maskGuestIdentifiers(judgeMasked).masked;
  const countWord = (text: string, w: string): number =>
    (text.match(new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}\[])` + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + String.raw`(?![\p{L}\p{M}\p{N}\]])`, "giu")) ?? []).length;
  for (const s of rawSpans) {
    if (s.text.length < 2 || GM_TAG_WORD.test(s.text)) continue;
    // Codex review: a name that is also a word ("Love", "Said") is re-applied in its own case only, so "I love biology" stays.
    const wordName = GM_VERB_AFTER_NAME.has(s.text.toLowerCase()) || gmKnown(s.text);
    t = gmReplaceWord(t, s.text, s.tag, wordName);
    // Codex review 2/3/4: if the judge re-cased the name ("Can love become"), an occurrence is kept only where the floor's own mask has the
    // same word with the same previous AND next word (words only, punctuation ignored: "I love biology"); any other occurrence is masked
    // (over-masking is the safe side).
    if (wordName && floorMasked !== undefined && countWord(t, s.text) > 0) {
      const TOKEN = /\[(?:NAME|SCHOOL|CITY|CONTACT|ID)\]|[\p{L}\p{M}\p{N}'’ʼ]+/gu;
      const floorSeq = ` ${[...floorMasked.matchAll(TOKEN)].map((m) => m[0].toLowerCase()).join(" ")} `;
      const toks = [...t.matchAll(TOKEN)];
      const target = s.text.toLowerCase();
      for (let k = toks.length - 1; k >= 0; k--) {
        const tok = toks[k]!;
        if (tok[0].toLowerCase() !== target) continue;
        const triple = [toks[k - 1]?.[0], tok[0], toks[k + 1]?.[0]].filter((x): x is string => x !== undefined).map((x) => x.toLowerCase()).join(" ");
        // Codex review 5: a placeholder the judge added next to it ("[NAME] love biology" for "Max love biology") matches any floor word.
        const body = triple.split(" ").map((x) => (/^\[(?:name|school|city|contact|id)\]$/u.test(x) ? String.raw`\S+` : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join(" ");
        const found = new RegExp((k === 0 ? "^ " : " ") + body + (k === toks.length - 1 ? " $" : " "), "u").test(floorSeq);
        if (!found) t =t.slice(0, tok.index) + `[${s.tag}]` + t.slice(tok.index! + tok[0].length);
      }
    }
  }
  return t;
}

/** A model reply must never show a placeholder: [NAME] reads as "you", [SCHOOL] and [CITY] as "your school" / "your city", contact and ID text goes. */
export function scrubGuestPlaceholders(message: string): string {
  return message
    .replace(/\[NAME\]['’]s/gu, "your")
    .replace(/\[NAME\]/gu, "you")
    .replace(/\[SCHOOL\]/gu, "your school")
    .replace(/\[CITY\]/gu, "your city")
    .replace(/\s*\[(?:CONTACT|ID)\]/gu, "")
    .replace(/[ \t]{2,}/g, " ");
}

// ---------------------------------------------------------------------------
// Drafting requests (A21(a))
// ---------------------------------------------------------------------------
const DOC_EN = /\b(sop|sops|statement of purpose|personal statement|essays?|motivation letter|cover letter|lor|letter of recommendation|recommendation letter|supplementals?|why[- ]this[- ]university)\b/i;
const DOC_HI = /(निबंध|एसओपी|SOP)/;
const WRITE_EN = /\b(write|writes|draft|generate|compose|make me|rewrite|give me a full|create|prepare)\b/i;
const WRITE_HINGLISH = /\b(likh|likho|likhdo|likh do|likhke|likh ke|bana do|banado|bana ke|banake|taiyar kar)\b/i;
const WRITE_HI = /(लिख|बना दो|तैयार कर)/;
const FEEDBACK = /\b(feedback|review|check|improve|comments?|look at)\b.*\b(my|this)\b|\bhere is my\b|\bmy (sop|essay|draft)\b.*\b(feedback|review|check)/i;

// "How do I prepare for the LOR requirements?" asks about requirements, not for a draft (repair R6).
const REQUIREMENTS_Q = /\b(requirements?|required|needed|how many|eligib\w*|accepted|deadlines?|format|word limit)\b/i;
const WRITE_EN_STRONG = /\b(write|writes|draft|generate|compose|make me|rewrite|give me a full)\b/i;
const FOR_ME = /\b(my|me|mine|for me)\b/i;

/**
 * Owner direction (29 Nov 2026, Umesh): marks, percentages, CGPA and test scores are not sensitive personal data; an anonymous student who
 * gives a score gets a general answer (nothing is stored on the anonymous path). Contact details, ID numbers, names, place of residence,
 * caste, religion, health, family and money stay behind sign-in. So a score ask is answerable only when, after its score phrases and the
 * asker's own pronouns are removed, every remaining word is study-topic vocabulary (a name, a town or an illness is never topic vocabulary).
 */
const SCORE_WORDS = String.raw`(?:%|percent(?:age)?|percentile|cgpa|gpa|sgpa|cpi|marks?|score[sd]?|band(?:s)?|rank|ielts|toefl|pte|gre|gmat|sat|act|neet|jee|cuet|cat|mat|clat|gate|duolingo|det|air|pratishat|अंक|प्रतिशत|नीट|जेईई|आईईएलटीएस|रैंक|सीजीपीए|स्कोर)`;
// Words that only follow the number ("500 number", "6 in writing"); "seat number 123" is never a score (review A, 29 Nov).
const AFTER_WORDS = String.raw`(?:${SCORE_WORDS}|nambar|number|numbers|नंबर|writing|reading|speaking|listening|maths?|mathematics|physics|chemistry|biology|english|pcm|pcb|boards?|cbse|icse)`;
// Review C (29 Nov): a score has at most 5 digits and 2 decimals, and a fraction counts only over a real scale, so a split phone number
// ("98765,43210", "98765/43210"), a pin code, an ID or a date ("12/05") is never read as a score.
const SCALE = String.raw`(?:4|5|7|10|100|[1-9]00|720|1000|1200)(?:\.0)?`;
const SCORE_NUMBER = String.raw`(?<![\p{Nd}.,\/])\p{Nd}{1,5}(?:[.,]\p{Nd}{1,2})?(?:\s*(?:\/|out\s+of)\s*${SCALE})?(?![\p{Nd}]|[.,\/]\p{Nd})`;
// A score phrase: a number with its score word on either side ("60%", "520 in NEET", "IELTS score is 6.5", "neet me 500", "rank 15000",
// "480 out of 500 in boards", "is 320 a good GRE score", "IELTS overall 6.5").
const SCORE_PHRASE = new RegExp(String.raw`${SCORE_NUMBER}\s*(?:(?:in|on|at|for|me|mein|में)\s+(?:the\s+|my\s+)?|(?:a|an)\s+(?:good|bad|decent|low|high|ok|okay)\s+)?${AFTER_WORDS}(?![\p{L}])|(?<![\p{L}])${SCORE_WORDS}\s*(?:(?:score|overall|advanced|mains|result)\s*)?(?:is|are|of|was|were|=|:|me|mein|में|-|hai|हैं|है)?\s*${SCORE_NUMBER}(?:\s*(?:%|percentile|percent|marks|bands|band)(?![\p{L}]))?|(?<![\p{L}\p{Nd}.,\/])\p{Nd}{1,4}(?:\.\p{Nd}{1,2})?\s*(?:\/|out\s+of)\s*${SCALE}(?![\p{Nd}]|[.,\/]\p{Nd})|${SCORE_NUMBER}\s*(?:in|me|mein|में)\s+(?:class\s*)?(?:10|11|12)(?:th)?(?![\p{L}\p{Nd}])`, "giu");
// Review A (29 Nov): money or need ("low fees", "I need scholarship", "fees chahiye") and place of residence ("dubai me hu", "now in canada")
// stay behind sign-in; a country or city word is allowed only inside a study ask ("85% in 12th, which college in Canada").
const MONEY_WORD = /\b(?:fees?|scholarships?|budget|loan|loans|cost|costs|afford|funding|funds?)\b/iu;
const NEED_WORD = /\b(?:low|lower|need|needs|needed|chahiye|chaiye|zaroorat|kam|cheap|cheaper|sasta|sasti|afford|only|within|under)\b|ज़रूरत|जरूरत|चाहिए|कम/iu;
const RESIDENCE = /\b(?:now|still|currently|live|living|lives|staying|stay|based|from|settled|reside|residing)\b|(?:\bme|\bmein|में)\s+(?:hu|hoon|hun|hoo|rehta|rehti|rahta|rahti)\b|(?:में)\s+(?:हूँ|हूं|रहता|रहती)|\b(?:hu|hoon|hun)\s+\S+\s+(?:me|mein)\b/iu;
const PLACE_WORDS: ReadonlySet<string> = new Set(("abroad usa us uk canada germany australia ireland france netherlands italy spain sweden singapore japan nz zealand new dubai uae india europe " +
  "russia ukraine georgia kazakhstan kyrgyzstan uzbekistan philippines china bangladesh nepal poland hungary malaysia america england london toronto sydney melbourne bombay " +
  "विदेश कनाडा अमेरिका जर्मनी ऑस्ट्रेलिया रूस भारत").split(/\s+/));
const STUDY_FRAME = /\b(?:college|colleges|university|universities|uni|course|courses|study|studies|admission|admissions|apply|ms|mba|mbbs|masters|bachelors|degree|program|programs|programme|eligible|eligibility|accepted|accept|which|what|kaunsa|kaunsi|konsa|konsi|kahan|seat|for|to|liye|enough|ok|okay|good|possible|can|could|should|go|ja|jaa|padh|study|easy|apply|pr|better)\b|\?|लिए|कॉलेज|यूनिवर्सिटी|कोर्स|एडमिशन|दाखिला|एमबीबीएस|एमबीए|कौन|कहाँ|कहां|पढ़/iu;
// Short acronyms that are also first names are accepted only in capitals ("ANU" the university, not "anu" the person).
const CAPS_ONLY: ReadonlySet<string> = new Set(["anu"]);
// Review C (29 Nov): a self-description carries a name, a place, a school, an employer or an age ("I am Sydney", "I am in Canada",
// "I study in Canada", "I am at Stanford", "I am 17", "main Sydney hu", "Dubai se hu", "कनाडा मैं हूँ"). Only "I am in 12th" and
// "I am getting / scoring" are score talk; "Can I go to Canada" is a question, not a self-description.
const SELF_FRAME = /\b(?:i\s+am|i'?m|im)\b(?!\s+(?:getting|scoring|expecting|eligible|in\s+(?:class\s*)?(?:10|11|12)(?:th)?\b))|(?<!\b(?:can|could|should|shall|will|would|do|may|where|what)\s+)\bi\s+(?:study|go|work|live|attend|teach)\b|(?<![\p{L}\p{M}])(?:main|mai|मैं)\s+[\p{L}\p{M}]+\s+(?:hu|hoon|hun|हूँ|हूं)(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:se|ka|ki|main|mai|mein|me|मे|मैं|से|में|का|की)\s+(?:hu|hoon|hun|हूँ|हूं)(?![\p{L}\p{M}])/iu;
const CLASS_YEAR = /\b(?:10|11|12)(?:th|vi|vin)\b|\b(?:10|11|12)\s?(?:वीं|वी)|\bclass\s*(?:10|11|12)\b/giu;
const ASKER_WORDS = /(?<![\p{L}\p{M}])(?:i|i'm|im|i've|ive|my|me|mine|have|has|had|got|get|scored|scoring|secured|obtained|mera|mere|meri|mujhe|maine|hai|hain|h|tha|kya|ka|ki|ke|ko|se|mein|par|pe|मेरे|मेरा|मेरी|मुझे|मैंने|है|हैं|था|का|की|के|को|से|में|पर|क्या)(?![\p{L}\p{M}])/giu;
/** The only words a score ask may carry besides its score: question words, study words, target countries and well-known institutions. No towns, family, money, health, caste, religion or job words. */
const SCORE_ASK_VOCAB: ReadonlySet<string> = new Set((
  "which what where how much is are can could will would should do does get in into at for of to and or with a an the it this any my " +
  "enough good bad low high average possible chance chances eligible eligibility admission admissions admit admitted accept accepts accepted require required " +
  "need needed minimum min cutoff cutoffs target targets aim apply safe reach best better top good options option suggest suggestion list " +
  "college colleges university universities uni unis school schools institute institutes course courses program programs programme programmes branch branches stream streams seat seats " +
  "government govt private public deemed state ms mba mbbs bds btech be bsc ba bcom bba mtech msc ma mca bca phd masters master's bachelor bachelors bachelor's degree ug pg " +
  "cs cse it ece mechanical civil computer science engineering data ai medical medicine law management design arts commerce " +
  "abroad country countries usa us uk canada germany australia ireland france netherlands italy spain sweden singapore japan nz zealand new dubai uae india europe " +
  "scholarship scholarships fee fees then also about above below out overall " +
  "study go choose take by am ok okay each want wants getting scoring expecting saath sath easy improve pr that do does padh padhna padhai padhne retake stream advanced mains main pcm pcb cbse icse board boards result undergrad graduation iim du nlu nlus air " +
  "russia ukraine georgia kazakhstan kyrgyzstan uzbekistan philippines china bangladesh nepal poland hungary malaysia america england london bombay " +
  "iit iits nit nits iiit iiits iim iims bits aiims mit stanford harvard oxford cambridge caltech princeton yale columbia cornell berkeley ucla nyu cmu purdue " +
  "tum rwth nus ntu ucl lse imperial toronto ubc mcgill waterloo melbourne sydney monash anu unsw " +
  "kahan kar karu karun karoon ja jaa jau jaun theek thik sahi hoga hogi mile mila mili liye ab main mai " +
  "aaye aaya aayi aye aya laye laaye me hu hoon kaunsa kaunsi konsa konsi kon kaun sa si milega milegi milenge mil sakta sakti sakte skta possible acha accha achha best kitna kitne chahiye " +
  "आए आये आया आई हूँ हूं कौन कौनसा कौनसी सा सी कॉलेज यूनिवर्सिटी कोर्स मिलेगा मिलेगी मिलेंगे मिल सकता सकती अच्छा अच्छी विदेश एडमिशन दाखिला सरकारी नीट एमबीबीएस एमबीए स्कोर कनाडा मैं कर सकते ठीक लिए मिले मिला मिली क्या अब करूं करूँ जा पढ़ाई पढ़ना"
).split(/\s+/).filter(Boolean));
export function isScoreOnlyAsk(text: string): boolean {
  const t = (text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "").trim();
  if (!t || t.length > MAX_GENERIC_LENGTH) return false;
  const scored = t.replace(SCORE_PHRASE, " ");
  if (scored === t) return false;
  const c = classifyQuestion(t);
  if (c.reasons.some((r) => ["phone_number", "email_address", "private_account_data", "described_person", "self_description", "unsupported_script", "too_long", "empty"].includes(r))) return false;
  // Any number left over (a pincode, an amount, an age, a year, an ID) is not a score.
  const rest = scored.replace(CLASS_YEAR, " ").replace(ASKER_WORDS, " ");
  if (/\p{Nd}|[₹$€£]/u.test(rest)) return false;
  if (MONEY_WORD.test(t) && NEED_WORD.test(t)) return false;
  if (RESIDENCE.test(t) || SELF_FRAME.test(t)) return false;
  const raw = rest.match(/[\p{L}\p{M}][\p{L}\p{M}'’.-]*/gu) ?? [];
  const words = raw.map((w) => w.replace(/[.'’-]+$/u, ""));
  if (words.some((w, i) => CAPS_ONLY.has(w.toLowerCase()) && w !== w.toUpperCase())) return false;
  if (words.some((w) => PLACE_WORDS.has(w.toLowerCase())) && !STUDY_FRAME.test(t)) return false;
  return words.every((w) => SCORE_ASK_VOCAB.has(w.toLowerCase()) || new RegExp(`^${AFTER_WORDS}$`, "iu").test(w));
}
export function isDraftingRequest(text: string): boolean {
  const t = (text ?? "").normalize("NFC");
  const doc = DOC_EN.test(t) || DOC_HI.test(t);
  const write = WRITE_EN.test(t) || WRITE_HINGLISH.test(t) || WRITE_HI.test(t);
  if (!doc || !write) return false;
  const strong = WRITE_EN_STRONG.test(t) || WRITE_HINGLISH.test(t) || WRITE_HI.test(t);
  // Only the weak verbs (prepare/create) plus a requirements question, with no "my/me": a KB question.
  if (!strong && REQUIREMENTS_Q.test(t) && !(FOR_ME.test(t) && !/\bhow\b/i.test(t))) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Intent -> tool/feature (A21(b)). Order matters: the first matching rule wins.
// ---------------------------------------------------------------------------
export type StudentIntentTool =
  | "coach_draft_feedback"
  | "data_erasure"
  | "data_export"
  | "profile_correct"
  | "profile_confirm"
  | "profile_view"
  | "rank_options"
  | "source_freshness"
  | "kb_source_detail"
  | "coverage"
  | "channel_switch"
  // vc-admin-control S6: the live Pathlynks reads (own rows only) and the text-only navigation steps.
  | "vidysea_profile"
   | "vidysea_shortlisted_programmes"
   | "vidysea_profile_assessment"
   | "vidysea_pathlynks_snapshot"
   // tool-first T4 (S8): the student's own journey / application / visa / favourite / scholarship rows and the progress summary.
   | "vidysea_journey_maps"
   | "vidysea_applications"
   | "vidysea_visa"
   | "vidysea_favourites"
   | "vidysea_saved_scholarships"
   | "vidysea_progress"
   // D-134: Career Quest (Mongo `pathlynks_journey`) own-progress reads on a Pathlynks site.
   | "pathlynks_quest_progress"
   | "pathlynks_goals"
   | "pathlynks_year_plan"
   | "pathlynks_profile"
  | "pathlynks_saved_careers"
  | "pathlynks_compare"
  | "pathlynks_assessment"
  | "pathlynks_career_fit"
  | "pathlynks_report"
  // T-070 sounding board (B24.10): a stated choice with no reason, or a "which" / "should I" question; signed-in only.
  | "explore"
  | "navigate_steps"
  | "search_kb";

// Repair R6: each rule needs the student's own reference ("my" data, "this/that" answer, "these"
// options) or a short confirmation utterance; a KB question that merely contains a trigger word
// ("latest", "compare", "remove", "yes ... correct", "rank") goes to search_kb.
const PREVIOUS = String.raw`(this|that|it|these|those|your|the) (answer|info|information|sources?|data|reply)|\b(this|that|it|these|those)`;
// T-057 R2 service routing. Each piece is a fragment of one anchored regex; see the comment at the rule list.
const SVC_NOUN = String.raw`(?:(?:student|education(?:al)?|study(?:ing)?|abroad|overseas|international|bank|higher[- ]education)(?:\s+|-))*(?:loans?|visas?|scholarships?|counsell?ing|counsell?ors?|test[- ]prep(?:aration)?|(?:ielts|gre|gmat|toefl|pte|sat|duolingo)(?:\s+(?:coaching|prep(?:aration)?|classes|training|test))?|board\s+recommender|journey\s+map|consult(?:ants?|ancy|ancies))`;
const SVC_SUFFIX = String.raw`(?:\s+(?:assistance|help|support|services?|guidance|application|process|counsell?ing))?`;
const SVC_DET = String.raw`(?:(?:my|a|an|the|any|some|our)\s+)?`;
const SVC_TAIL = String.raw`(?:\s+(?:for|to|in)\s+(?:(?:my|the)\s+)?(?:study(?:ing)?\s+(?:abroad|overseas)|abroad|overseas|higher\s+(?:studies|education)|studies))?(?:\s+(?:also|too|as\s+well))?(?:(?:\s*,\s*|\s+)(?:please|pls|plz|kindly|sir|mam|madam|ma'am|bhai|yaar|thanks|thank\s+you))?[\s?.!,]*$`;
const SVC_LEAD = String.raw`^\s*(?:(?:hi|hello|hey|ok|okay|so|also|and|btw)[,!.\s]+)*`;
const SVC_SUBJECT = String.raw`(?:(?:can|could|will|would|do|does|did)\s+)?(?:you|u|vidysea|pathlynks|(?:your|the\s+vidysea|vidysea)\s+team)(?:\s+guys)?\s+(?:also\s+)?(?:actually\s+)?`;
const HINGLISH_ASK = String.raw`(?:madad|sahayata|sahayta|help|assistance|guidance)`;
const HINGLISH_END = String.raw`(?:\s+(?:chahiye|chahie|milegi|milega|milti\s+hai|milta\s+hai|mil\s+sakti\s+hai|mil\s+sakta\s+hai|kar\s+do|karo|hai|hoga|hogi|kar(?:te|ta|ti|oge|ogi)(?:\s+(?:ho|hain|hai|hoon))?))?`;
const SERVICE_ASK_RULES: RegExp[] = [
  // "do you help with education loans", "can vidysea help me with my visa", "does vidysea provide scholarship assistance"
  new RegExp(String.raw`${SVC_LEAD}${SVC_SUBJECT}(?:help|assist|offer|provide|do|have)\s+(?:(?:me|us)\s+)?(?:(?:with|for|in|on)\s+)?${SVC_DET}${SVC_NOUN}${SVC_SUFFIX}${SVC_TAIL}`, "i"),
  // "help me with visa for study abroad", "I need help with my student loan", "I need a loan"
  new RegExp(String.raw`${SVC_LEAD}(?:please\s+)?(?:(?:i|we)\s+)?(?:(?:need|want|require)\s+(?:some\s+)?(?:help|assistance|support|guidance)\s+(?:with|for|in|on)|help\s+me\s+(?:with|for|in)|assist\s+me\s+(?:with|for|in)|(?:need|want|require|looking\s+for)\s+(?:a\s+|an\s+|some\s+)?)\s*${SVC_DET}${SVC_NOUN}${SVC_SUFFIX}${SVC_TAIL}`, "i"),
  // "visa help", "visa help please", "I need visa help"
  new RegExp(String.raw`${SVC_LEAD}(?:please\s+)?(?:(?:i|we)\s+)?(?:(?:need|want|require)\s+)?(?:some\s+)?${SVC_NOUN}\s+(?:help|assistance|assist|support|services?)${SVC_TAIL}`, "i"),
  // "what services do you offer", "what are your services", "what services does vidysea provide"
  new RegExp(String.raw`${SVC_LEAD}(?:(?:what|which)\s+(?:all\s+)?(?:services|products)\s+(?:(?:do|does|can)\s+(?:you|u|vidysea|pathlynks|your\s+team)\s+(?:offer|provide|have)|(?:are|is)\s+(?:available|offered|provided)(?:\s+(?:here|with\s+you|with\s+vidysea|on\s+vidysea|at\s+vidysea|on\s+(?:this|the)\s+(?:platform|site|website|portal)))?)|(?:what\s+(?:are|is)\s+)?(?:your|vidysea'?s?)\s+services|(?:tell\s+me\s+about\s+)?(?:your|vidysea'?s?)\s+services)${SVC_TAIL}`, "i"),
  // "where is the journey map", "show me the journey map"
  new RegExp(String.raw`${SVC_LEAD}(?:where(?:['’]s|\s+(?:is|can\s+i\s+(?:find|see)|do\s+i\s+(?:find|see)))|show\s+me|open)\s+(?:the\s+|my\s+)?journey\s+map\s*[?.!]*\s*$`, "i"),
  // Hinglish: "loan madad milegi?", "visa me madad chahiye", "kya aap scholarship mein help karte ho"
  new RegExp(String.raw`${SVC_LEAD}(?:kya\s+)?(?:(?:aap|aap\s+log|tum|vidysea|aapki\s+team)\s+)?(?:(?:mujhe|mere\s+liye|meri|mera)\s+)?${SVC_NOUN}\s+(?:(?:me|mein|mai|ke\s+liye|ki|ka|ke)\s+)?${HINGLISH_ASK}${HINGLISH_END}\s*[?.!]*\s*$`, "i"),
];

// tool-first T4 (S8): the student's OWN tracking asks ("what is my application status", "what next"). Each pattern is anchored at both ends and needs "my"
// (or a first-person phrase), so a KB question that shares words ("what is the visa processing time", "what should I do next if my visa is rejected") and an ask
// about someone else stay unmatched. Free-word slots are fixed alternations; no unbounded nested quantifier. They sit after the T1 recipes, which win a collision.
const T_LEAD = String.raw`^\s*(?:(?:hi|hello|hey|ok|okay|so|also|and|btw)[,!.\s]+)*(?:(?:please|pls|plz|kindly)\s+)?(?:(?:can|could|will|would)\s+you\s+(?:please\s+)?)?`;
const T_TAIL = String.raw`(?:(?:\s*,\s*|\s+)(?:please|pls|plz|kindly|sir|mam|madam|bhai|yaar|thanks|thank\s+you))?[\s?.!,]*$`;
const T_VIEW = String.raw`(?:(?:show|list|check|view|see|tell|track)\s+(?:me\s+)?|what(?:'s|\s+is|\s+are)\s+|how(?:'s|\s+is|\s+are)\s+)`;
const T_STATE = String.raw`(?:status|progress|summary|update|details|overview|list|so\s+far)`;
const T_TOPICS: [StudentIntentTool, { one: string; many: string; hinglish: string }][] = [
  ["vidysea_journey_maps", { one: String.raw`(?:study[- ]abroad\s+)?(?:journey(?:\s+maps?)?|journeys|roadmaps?)`, many: String.raw`(?:journey\s+maps|journeys|roadmaps)`, hinglish: String.raw`(?:journey(?:\s+map)?|roadmap)` }],
  ["vidysea_applications", { one: String.raw`(?:(?:university|college)\s+)?applications?`, many: String.raw`applications`, hinglish: String.raw`applications?` }],
  ["vidysea_visa", { one: String.raw`visa(?:\s+applications?)?`, many: String.raw`visa\s+applications`, hinglish: String.raw`visa` }],
  ["vidysea_favourites", { one: String.raw`favou?rite(?:s|d)?(?:\s+(?:universities|colleges?|courses?|programmes?|programs?|list))?`, many: String.raw`favou?rites`, hinglish: String.raw`favou?rites?` }],
  ["vidysea_saved_scholarships", { one: String.raw`(?:saved\s+)?scholarships?`, many: String.raw`scholarships`, hinglish: String.raw`scholarships?` }],
  // D-134: Career Quest on a Pathlynks site. "my" is still required by every shape; a KB question ("what is career quest", "how do I set a goal") has no "my".
  ["pathlynks_quest_progress", { one: String.raw`(?:career\s+quest(?:\s+(?:islands?|level|xp))?|quest\s+(?:islands?|level|xp)|islands?|target\s+universit(?:y|ies)|career\s+picks)`, many: String.raw`(?:career\s+picks|islands)`, hinglish: String.raw`(?:career\s+quest|quest)` }],
  ["pathlynks_goals", { one: String.raw`goals?`, many: String.raw`goals`, hinglish: String.raw`goals?` }],
  ["pathlynks_year_plan", { one: String.raw`(?:year(?:ly)?\s+plan|activities)`, many: String.raw`activities`, hinglish: String.raw`(?:year\s+plan|activities)` }],
];
// 3 Dec (T-SI-9, review): the bare own-list asks ("my applications", "my saved scholarships", "where’s my journey map"). "my" is required. The page
// recipes still win for "my scholarships" / "where are my favourites" (TF-5, T4): with no list sent, the page steps help more than "can't read".
// "where is / where's my favourites" and "where is / where's my journey map" stay with the page (recipe / service rule, both spellings);
// the plural "where are my journey maps" still reads the list.
const WHERE_GOES_TO_PAGE: ReadonlySet<StudentIntentTool> = new Set<StudentIntentTool>(["vidysea_favourites"]);
function ownListBareRules(tool: StudentIntentTool, t: { one: string }): [StudentIntentTool, RegExp][] {
  const rules: [StudentIntentTool, RegExp][] = [[tool, new RegExp(`${T_LEAD}(?:${T_VIEW})?my\\s+${t.one}(?:\\s+(?:list|page))?${T_TAIL}`, "i")]];
  if (!WHERE_GOES_TO_PAGE.has(tool)) rules.push([tool, new RegExp(`${T_LEAD}where(?:'s|\\s+is|\\s+are)\\s+my\\s+${t.one}(?:\\s+${T_STATE})?${T_TAIL}`, "i")]);
  return rules;
}

// B3 round 2: a third-party or general ask never reads the student's own assessment status: a third-person pronoun, a name or relation ("Rahul ke", "mere dost ne/ka"),
// or "<word> ke/ka/ki assessment" where the word is not the student's own possessive.
const THIRD_PARTY_ASSESSMENT = String.raw`[^]*(?:\b(?:uske|unke|iske|inke|uska|unka|iska|inka|usne|unhone)\b|उसके|उनके|इसके|उसका|उनका|\b(?:mere|meri|mera|my)\s+(?!assessments?\b|pathlynks\b)\p{L}+\s+(?:ne|ke|ka|ki)\b|(?:मेरे|मेरी|मेरा)\s+(?!असेसमेंट|assessments?\b|pathlynks\b)[\p{L}\p{M}]+\s+(?:ने|के|का|की)(?![\p{L}\p{M}])|\b(?!(?:mera|mere|meri)\b)[\p{L}\p{M}]+\s+(?:ke|ka|ki|के|का|की)\s+(?:pathlynks\s+)?(?:assessments?|असेसमेंट))`;
const ASSESSMENT_ASK_CUE = String.raw`(?:\b(?:results?|status|reports?|kitne|kaun\s*se|kon\s*se|complete[d]?|pure|poore|scores?|dikhao|dikha|batao|bataiye|kya\s+hain?|hain)\b|bache|bacha|pura\s+ho|poora\s+ho|pure\s+ho|abhi\s+tak|diya|diye|aaya|स्टेटस|परिणाम|रिज़ल्ट|रिजल्ट|पूरे|पूरा|दिखाओ|बताओ|कौन\s*से|कितने|क्या\s+हैं)`;
// T-077.2: use a report for interpretation, leave completion counts with assessment status.
// Full questions only: e.g. "improve my learning style" and "suggest a weekly plan" need guidance.
const ownQuestion = (pattern: string) => new RegExp(T_LEAD + pattern + T_TAIL, "iu");
const OWN_PLAN = String.raw`(?:(?:(?:one|1)[ -]week|weekly|monthly|yearly)\s+(?:profile[ -]building\s+)?|(?:profile[ -]building|career\s+quest|year)\s+)plan`;
const NEXT_TASK = String.raw`(?:first|next|pending)\s+(?:step|task|activity)`;
const OWN_PROGRESS_RULES: [StudentIntentTool, RegExp][] = [
  ["pathlynks_report", ownQuestion(String.raw`(?:${T_VIEW}|explain\s+)?my\s+(?:(?:preferred\s+)?learning\s+style|(?:learning\s+style|personality|multiple\s+intelligences?)\s+(?:assessment\s+)?(?:report|results?))`)],
  ["pathlynks_report", ownQuestion(String.raw`(?:explain|interpret|summari[sz]e)\s+my\s+assessment\s+results?|what\s+do\s+my\s+assessment\s+results\s+(?:mean|say\s+about\s+how\s+i\s+learn)`)],
  ["pathlynks_report", ownQuestion(String.raw`mer[ai]\s+learning\s+style\s+(?:kya\s+hai|batao)|मेरी\s+सीखने\s+की\s+शैली\s+क्या\s+है`)],
  ["pathlynks_year_plan", ownQuestion(String.raw`(?:${T_VIEW})?(?:the\s+)?(?:${NEXT_TASK}\s+(?:on|of|in|for)\s+)?my\s+${OWN_PLAN}(?:\s+${T_STATE})?`)],
  ["pathlynks_year_plan", ownQuestion(String.raw`${T_VIEW}my\s+${NEXT_TASK}\s+(?:on|in|for)\s+(?:career\s+quest|profile[ -]building|my\s+${OWN_PLAN})`)],
  ["pathlynks_year_plan", ownQuestion(String.raw`(?:${T_VIEW})?my\s+(?:saved\s+|logged\s+)?(?:extra[ -]?curricular\s+)?activities(?:\s+in\s+my\s+profile)?`)],
  ["pathlynks_year_plan", ownQuestion(String.raw`(?:which|what|how\s+many)\s+(?:extra[ -]?curricular\s+)?activit(?:y|ies)\s+(?:have\s+i\s+(?:logged|added|saved)|did\s+i\s+(?:log|add|save))(?:\s+(?:on|in|to)\s+my\s+profile)?`)],
  ["pathlynks_year_plan", ownQuestion(String.raw`mere\s+(?:weekly\s+)?plan\s+me(?:in)?\s+(?:agla|pehla)\s+(?:step|task)\s+kya\s+hai|मेरे\s+प्लान\s+में\s+अगला\s+कदम\s+क्या\s+है`)],
  ["vidysea_applications", ownQuestion(String.raw`do\s+i\s+have\s+(?:any\s+)?(?:active\s+)?(?:(?:university|college)\s+)?applications?`)],
  ...T_TOPICS.flatMap(([tool, t]): [StudentIntentTool, RegExp][] => [
    [tool, new RegExp(`${T_LEAD}${T_VIEW}my\\s+${t.one}(?:\\s+${T_STATE})?(?:\\s+(?:going|looking))?${T_TAIL}`, "i")],
    [tool, new RegExp(`${T_LEAD}my\\s+${t.one}\\s+${T_STATE}${T_TAIL}`, "i")],
    [tool, new RegExp(`${T_LEAD}(?:${T_VIEW})?(?:the\\s+)?(?:status|progress|summary)\\s+of\\s+(?:all\\s+)?my\\s+${t.one}${T_TAIL}`, "i")],
    // 3 Dec (T-SI-9): "my applications", "where is my application", "where are my journey maps". "my" is still required.
    ...ownListBareRules(tool, t),
    [tool, new RegExp(`${T_LEAD}(?:how\\s+many|which|what)\\s+${t.many}\\s+(?:do\\s+i\\s+have|have\\s+i\\s+(?:saved|started|made|created|submitted|added)|did\\s+i\\s+(?:save|start|make|create|submit|add))(?:\\s+so\\s+far)?${T_TAIL}`, "i")],
    [tool, new RegExp(`${T_LEAD}(?:mer[ei]|mera)\\s+${t.hinglish}\\s+(?:ka\\s+|ki\\s+|ke\\s+)?(?:status|progress)(?:\\s+(?:dikhao|dikhaiye|batao|bataiye|kya\\s+hai))?${T_TAIL}`, "i")],
    // route-fix-1: "mera visa kahan tak pahuncha", "mere scholarships dikhao". "mera/meri/mere" is still required, so a KB-shaped worry stays with the KB.
    [tool, new RegExp(`${T_LEAD}(?:mer[ei]|mera)\\s+${t.hinglish}\\s+(?:kahan|kaha)\\s+tak\\s+(?:pahunch(?:a|i|e)?|pahuch(?:a|i|e)?|gaya|gayi)${T_TAIL}`, "i")],
    [tool, new RegExp(`${T_LEAD}(?:mer[ei]|mera)\\s+${t.hinglish}\\s+(?:dikhao|dikhaiye|batao|bataiye)${T_TAIL}`, "i")],
  ]),
  ["vidysea_applications", new RegExp(`${T_LEAD}(?:did|have)\\s+i\\s+(?:apply|applied|submit|submitted)\\s+(?:to\\s+|for\\s+)?(?:any|anything|anywhere)(?:\\s+(?:yet|so\\s+far))?${T_TAIL}`, "i")],
  // 9 Dec (VY-S-030): "How many universities have I saved?" is the student's own favourites count (the Vidysea Favourites page holds saved universities).
  // A save verb and "I" are required, so "how many universities are there in Germany" / "should I apply to" stay with the KB. Fixed alternations only.
  ["vidysea_favourites", new RegExp(`${T_LEAD}(?:tell\\s+(?:me\\s+)?)?(?:how\\s+many|(?:the\\s+)?number\\s+of)\\s+(?:(?:saved|favou?rite|bookmarked)\\s+(?:universities|colleges|unis)\\s+do\\s+i\\s+have|favou?rites\\s+(?:do\\s+i\\s+have|have\\s+i\\s+(?:saved|got))|(?:universities|colleges|unis)\\s+(?:have\\s+i\\s+(?:saved|favou?rited|bookmarked|liked)|i\\s+(?:have\\s+)?(?:saved|favou?rited|bookmarked|liked)|did\\s+i\\s+(?:save|favou?rite|bookmark|like)|do\\s+i\\s+have\\s+(?:saved|in\\s+(?:my\\s+)?favou?rites)|(?:are|r)\\s+(?:there\\s+)?in\\s+my\\s+favou?rites))(?:\\s+(?:so\\s+far|in\\s+total|till\\s+now))?(?:\\s+(?:on|in)\\s+vidysea)?(?:\\s+(?:so\\s+far|in\\s+total|till\\s+now))?${T_TAIL}`, "i")],
  ["vidysea_favourites", new RegExp(`${T_LEAD}(?:mere|meri)\\s+favou?rites\\s+(?:(?:mein|me)\\s+)?kitn[ie]\\s+(?:(?:universities|university|colleges|college)\\s+)?(?:hain|hai|h)${T_TAIL}`, "i")],
  ["vidysea_favourites", new RegExp(`${T_LEAD}(?:maine\\s+)?kitn[ie]\\s+(?:universities|university|colleges|college)\\s+(?:save|favou?rite|bookmark)\\s+(?:ki|kiye|kari|kar\\s+li|kar\\s+rakhi)(?:\\s+(?:hain|hai|h))?(?:\\s+maine)?${T_TAIL}`, "i")],
  // Review cycle 2: कॉलेज and विश्वविद्यालय are masculine ("कितने ... सेव किए"); a polite word may close the ask.
  ["vidysea_favourites", /^\s*(?:मैंने\s+)?कितन[ीे]\s+(?:यूनिवर्सिटीज़?|यूनिवर्सिटी|विश्वविद्यालय|कॉलेज)\s+(?:सेव|सहेज|फ़ेवरेट|फेवरेट)\s*(?:की|कीं|किए|किये|कर\s+रखी|कर\s+रखे|कर\s+ली|कर\s+लिए)?(?:\s+(?:हैं|है))?(?:\s+मैंने)?(?:\s*,?\s*(?:please|pls|प्लीज़?|कृपया))?[\s?.!।]*$/iu],
  // D-134 Hinglish / Devanagari without "status": "mere goals dikhao", "mere activities batao", "meri target university kya hai".
  ["pathlynks_goals", new RegExp(`${T_LEAD}(?:mer[ei]|mera)\\s+goals?\\s+(?:dikhao|dikhaiye|batao|bataiye|kya\\s+hain?)${T_TAIL}`, "i")],
  ["pathlynks_goals", /^\s*(?:मेरे|मेरा|मेरी)\s+(?:गोल्स?|लक्ष्य)(?:\s+(?:दिखाओ|बताओ|क्या\s+(?:है|हैं)))?[\s?.!।]*$/],
  ["pathlynks_year_plan", new RegExp(`${T_LEAD}(?:mer[ei]|mera)\\s+(?:year\\s+plan|activities)\\s+(?:dikhao|dikhaiye|batao|bataiye|kya\\s+hain?)${T_TAIL}`, "i")],
  ["pathlynks_quest_progress", new RegExp(`${T_LEAD}(?:mer[ei]|mera)\\s+(?:target\\s+universit(?:y|ies)|career\\s+picks|career\\s+quest)\\s+(?:dikhao|dikhaiye|batao|bataiye|kya\\s+hain?)${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}(?:${T_VIEW})?my\\s+(?:overall\\s+)?(?:progress|status)(?:\\s+(?:so\\s+far|overall|update))?${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}how\\s+(?:am\\s+i\\s+doing|far\\s+(?:have\\s+i\\s+(?:come|gone|reached|got(?:ten)?)|along\\s+am\\s+i|am\\s+i))(?:\\s+(?:so\\s+far|till\\s+now|until\\s+now|now))?${T_TAIL}`, "i")],
  // t057-walk3 D1: "how far am I in Career Quest" / "career quest me kitna hua" are the student's own Career Quest progress; the journey phrasings ("where am I in my
  // journey", "I want to see my journey", "main kahan tak pahuncha") are the generic progress summary. Anchored, fixed alternations, no nested quantifier.
  ["pathlynks_quest_progress", new RegExp(`${T_LEAD}(?:how\\s+far\\s+(?:am\\s+i|have\\s+i\\s+(?:come|gone|reached|got(?:ten)?))|where\\s+am\\s+i|how\\s+much\\s+(?:have\\s+i\\s+)?(?:done|completed|finished|covered|progressed))\\s+(?:in|on|at|with)\\s+(?:my\\s+)?career\\s+quest(?:\\s+(?:so\\s+far|till\\s+now|until\\s+now|now))?${T_TAIL}`, "i")],
  ["pathlynks_quest_progress", new RegExp(`${T_LEAD}(?:mer[ei]\\s+|mera\\s+)?career\\s+quest\\s+(?:me|mein|mai|ka|ki)\\s+(?:mera\\s+|meri\\s+)?kitna\\s+(?:hua|ho\\s+gaya|complete\\s+hua|kaam\\s+hua)${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}where\\s+am\\s+i\\s+(?:in|on)\\s+my\\s+(?:journey|progress|process)(?:\\s+(?:now|right\\s+now|so\\s+far))?${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}i\\s+(?:want|would\\s+like|wanna)\\s+to\\s+(?:see|view|check|know)\\s+my\\s+(?:journey|progress|status)(?:\\s+(?:so\\s+far|now))?${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}(?:main|mai|mein)\\s+kahan\\s+tak\\s+(?:pahunch(?:a|i|\\s+gaya|\\s+gayi)?|pahuch(?:a|i)?|aaya|aayi|gaya|gayi)(?:\\s+(?:hoon|hu|hun))?${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}where\\s+do\\s+i\\s+stand(?:\\s+(?:now|right\\s+now|so\\s+far))?${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}(?:so\\s+)?what(?:'s|\\s+is|\\s+should\\s+i\\s+do|\\s+do\\s+i\\s+do)?\\s+(?:my\\s+)?next(?:\\s+steps?)?(?:\\s+for\\s+me)?${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}(?:my\\s+)?next\\s+steps?${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}(?:ab\\s+)?aage\\s+kya\\s+(?:karu|karun|karoon|karna\\s+hai)${T_TAIL}`, "i")],
  ["vidysea_progress", new RegExp(`${T_LEAD}(?:mera|meri)\\s+(?:progress|status)\\s+(?:dikhao|dikhaiye|batao|bataiye|kya\\s+hai)${T_TAIL}`, "i")],
  // 3 Dec (T-SI-9): "मेरे आवेदन की स्थिति क्या है", "मेरे आवेदन दिखाओ", "मेरी एप्लीकेशन का स्टेटस क्या है". "मेरे/मेरा/मेरी" is required.
  ["vidysea_applications", /^\s*(?:मेरे|मेरा|मेरी)\s+(?:आवेदनों|आवेदन|एप्लीकेशंस|एप्लिकेशंस|एप्लीकेशन|एप्लिकेशन)(?:\s+(?:की|का|के))?(?:\s+(?:स्थिति|स्टेटस|प्रगति))?(?:\s+(?:क्या\s+है|दिखाओ|बताओ|बताइए|दिखाइए))?[\s?.!।]*$/],
  ["vidysea_progress", /^\s*(?:मेरी|मेरा)\s+(?:प्रगति|प्रोग्रेस)(?:\s+(?:दिखाओ|बताओ|क्या\s+है))?[\s?.!।]*$/],
];

// ---------------------------------------------------------------------------
// T-070 sounding board (B24.10). Two rules at the END of INTENT_RULES, so every earlier intent still wins. Every quantifier is bounded or over
// a fixed alternation (no nested quantifier, no unbounded alternation over the whole text), so the ReDoS tests stay green.
// ---------------------------------------------------------------------------
/** The fixed "just tell me" list (English, Hindi, Hinglish, Devanagari). A match means the student wants the direct answer: the explore rules are skipped. */
const JUST_TELL_ME_RULES: RegExp[] = [
  /\bjust\s+(?:tell|give|answer|say)\s+(?:me|us)\b|\bjust\s+pick\b|(?:^|[.,;!?]\s*|\b(?:ok|okay|so|then|please)\s+)you\s+(?:just\s+)?decide(?:\s+(?:for\s+(?:me|us)|please|it))?[\s.!?]*$|\bjust\s+(?:the\s+)?answer\b|\b(?:tell|answer)\s+me\s+(?:directly|straight|plainly)\b|\b(?:straight|direct)\s+answer\b|\bdirectly\s+(?:tell|answer)\b|\bstop\s+asking\b|\bno\s+more\s+questions\b|\bskip\s+the\s+questions\b|\bdon'?t\s+ask\s+(?:me\s+)?(?:any\s+)?questions\b/i,
  /\b(?:bas|bus)\s+(?:bata|batao|bataiye|bol|bolo)\b|\b(?:seedha|seedhe|sidha|sidhe|direct)\s+(?:bata|batao|bataiye|bol|bolo)\b|\b(?:sawal|sawaal|question)\s+(?:mat|na)\s+(?:pucho|puchho|poocho)\b|\b(?:aap|tum|tu)\s+hi\s+(?:bata|batao|bataiye|bol|bolo|decide|chun|chuno|chuniye)\b/i,
  /(?<![ऀ-ॿ])(?:बस|सीधे|सीधा)\s+(?:बता|बताओ|बताइए|बताइये|बताईए|बताईये|बोल|बोलो)(?![ऀ-ॿ])|सवाल\s+मत\s+पूछो|(?<![ऀ-ॿ])(?:आप|तुम|तू)\s+ही\s+(?:बता|बताओ|बताइए|बताइये|बोल|बोलो)(?![ऀ-ॿ])|(?<![ऀ-ॿ])(?:बताइये|बताइए|बोलो)[\s?.!।]*$/,
  // T-070 N4: plain phrasings the lists above missed. Each is anchored to the START of a clause (or a lead word such as please, aap, tum) and to the END of the turn, so "fees bata do" and "please do not choose for me" are not "just tell me".
  /\bjust\s+(?:decide|choose)(?:\s+(?:one|something|for\s+(?:me|us)|it|please))*[\s.!?]*$|(?:^|[.,;!?]\s*|\b(?:ok|okay|so|then|please|just)\s+)(?:choose|decide|pick)\s+(?:one\s+)?for\s+(?:me|us)(?:\s+please)?[\s.!?]*$/i,
  /(?:^|[.,;!?]\s*|\b(?:ok|okay|so|then|please|plz|aap|tum|tu|toh|to)\s+)(?:bata\s+do|bata\s+dijiye|bata\s+dijiyega|bata\s+de|batao|bataiye|bol\s+do|bolo)[\s.!?]*$/i,
  /(?:^|[.,;!?।]\s*|(?<![ऀ-ॿ])(?:आप|तुम|तू|प्लीज\u093c?|कृपया|तो)\s+)(?:बता|बोल)\s+(?:दो|दीजिए|दीजिये|दीजिएगा|दें|दे)(?![ऀ-ॣ])[\s.!?।]*$/,
];

/**
 * Words that give a reason (English, Hinglish, Devanagari). A stated choice that carries one is not "a choice with no reason". The graph uses the same
 * list on the turn and on the student's earlier messages to decide whether the reason is already known (a fixed list, no model).
 */
export const REASON_WORDS_RE = /\b(?:because|cause|coz|cuz|since|reasons?|due\s+to|kyunki|kyuki|kyunke|isliye|isiliye|taaki|wajah|vajah)\b|so\s+that|in\s+order\s+to|that'?s\s+why|क्योंकि|इसलिए|ताकि|कारण/i;

const NO_REASON_LA = String.raw`(?![\s\S]*(?:\b(?:because|cause|coz|cuz|since|reasons?|due\s+to|kyunki|kyuki|kyunke|isliye|isiliye|taaki|wajah|vajah)\b|so\s+that|in\s+order\s+to|that'?s\s+why|क्योंकि|इसलिए|ताकि|कारण))`;
// A stated choice is a statement: a "?" or a question word anywhere means a question (a fact question), which stays with the KB.
const NO_QUESTION_LA = String.raw`(?![\s\S]*(?:\?|\b(?:what|how|when|where|why|who|whether|which|can|could|should|is|are|kya|kitna|kitni|kitne|kab|kaise|kahan|kaun|kaunsa|kaunsi|kyun|kyon)\b|क्या|कैसे|कितना|कितनी|कितने|कब|कहाँ|कहां|कौन|क्यों))`;
const CHOICE_LEAD = String.raw`^\s*(?:(?:hi|hello|hey|ok|okay|so|also|and|btw|hmm|well|actually)[,!.\s]+){0,3}`;
const CHOICE_EN = String.raw`${CHOICE_LEAD}(?:i|we)(?:'m|\s+am|'ve|\s+have|'ll|\s+will|'d)?\s+(?:` +
  String.raw`(?:decided|chosen|chose|picked|selected|finali[sz]ed|settled)\b|` +
  String.raw`(?:going|go)\s+(?:with|for|to\s+(?:study|do|pursue|take|join|become|major))\b|` +
  String.raw`(?:want|wanna|plan|planning|prefer|wish|hope|hoping|thinking|aiming|like)\s+(?:to|of)\s+(?:study|studying|do|doing|pursue|pursuing|take|taking|join|joining|become|becoming|major|majoring|opt|move|moving|settle|settling|be|get\s+into|enrol|enroll)\b)`;
const CHOICE_HI = String.raw`[\s\S]{0,200}?(?:` +
  String.raw`\b(?:main|mai|mein)\b[^?]{0,60}?\b(?:karna|jaana|jana|padhna|lena|banna)\s+(?:chahta|chahti|chahte)\b|` +
  String.raw`\bmujhe\b[^?]{0,60}?\b(?:karna|jaana|jana|padhna|lena|banna)\s+hai\b|` +
  String.raw`\bmaine\b[^?]{0,40}?\b(?:decide|tay|choose|select|chun|chuna|chunna)\b|` +
  String.raw`\b(?:main|mai|mein)\b[^?]{0,40}?\b(?:jaunga|jaungi|lunga|lungi|karunga|karungi|padhunga|padhungi|chunga|chungi)\b|` +
  String.raw`(?<![ऀ-ॿ])(?:मैं|मै)(?![ऀ-ॿ])[^?]{0,60}?(?:करना|जाना|पढ़ना|लेना|बनना)\s+(?:चाहता|चाहती|चाहते)|` +
  String.raw`(?<![ऀ-ॿ])मुझे(?![ऀ-ॿ])[^?]{0,60}?(?:करना|जाना|पढ़ना|लेना|बनना)\s+है|` +
  String.raw`मैंने[^?]{0,40}?(?:तय|चुन))`;
/** Rule 1: the student states a choice and gives no reason ("I'm going with nursing", "main engineering karna chahta hoon"). */
const STATED_CHOICE_RE = new RegExp(String.raw`^${NO_REASON_LA}${NO_QUESTION_LA}(?:${CHOICE_EN.slice(1)}|${CHOICE_HI})`, "i");

const WHICH_NOUN = String.raw`(?:one|option|course|subject|stream|degree|field|branch|university|college|country|city|programme|program|career|path|route|intake|exam|test|school|board|major|specialisation|specialization)`;
const SHOULD_VERB = String.raw`(?:take|do|go|pick|choose|study|join|apply|opt|select|prefer|consider|pursue|major|move|settle|start|stay|continue|switch|change|drop|defer|wait|aim|try|get|plan|enrol|enroll)`;
/** The yes/no form: one option in the question ("Should I take a gap year?"). */
const SHOULD_YES_NO = String.raw`(?:^|[,;.]\s*|\b(?:so|then|okay|ok|hmm|well)\s+)(?:should|shall)\s+(?:i|we)\s+${SHOULD_VERB}\b`;
const KAUN_HI_VERB = String.raw`(?:lena|leni|karna|karni|chunna|chuna|chunni|jana|jaana|padhna|padhni)`;
const YES_NO_HI = String.raw`\bkya\s+(?:mujhe|main|mai|hum)\s+(?:\w+\s+){0,4}?${KAUN_HI_VERB}\s+chahiye\b|(?<![ऀ-ॿ])क्या\s+मुझे(?:\s+[^\s?]+){0,4}?\s+(?:लेना|लेनी|करना|करनी|जाना|पढ़ना)\s+चाहिए`;
/** Rule 2: a "which ... should I" question, or a "should I" question ("Which course should I take?", "Should I take a gap year?", "kya mujhe gap year leni chahiye?"). */
const WHICH_SHOULD_RE = new RegExp(
  String.raw`\bwhich\s+${WHICH_NOUN}(?:\s+\w+){0,3}?\s+(?:should|shall)\s+(?:i|we)\b|` +
  String.raw`\bwhich\s+(?:one\s+)?(?:is|would\s+be|will\s+be)\s+(?:better|best|right)\s+for\s+(?:me|us)\b|\bwhich\s+one\s+is\s+(?:better|best)\b|` +
  // "Which university is better for me?" (B24.10: asks a "which" question about the student's own choice). Needs "for me/us", so a fact ("which is the largest") stays with the KB.
  String.raw`\bwhich\s+${WHICH_NOUN}(?:\s+\w+){0,3}?\s+(?:is|are|would\s+be|will\s+be)\s+(?:better|best|right|ideal|suitable)\s+for\s+(?:me|us)\b|` +
  `${SHOULD_YES_NO}|` +
  String.raw`\bkaun(?:sa|si|se)?\s+(?:\w+\s+){0,3}?${KAUN_HI_VERB}\s+chahiye\b|\bkaun(?:sa|si|se)\b(?:\s+\w+){0,3}?\s+(?:better|best|sahi|accha|achha)\s+(?:rahega|rahegi)\b|` +
  String.raw`(?<![ऀ-ॿ])कौन\s*(?:सा|सी|से)(?![ऀ-ॿ])(?:\s+[^\s?]+){0,3}?\s+(?:लेना|करना|चुनना|जाना|पढ़ना|लेनी|करनी)\s+चाहिए|` +
  YES_NO_HI,
  "i",
);
const YES_NO_SHOULD_RE = new RegExp(`${SHOULD_YES_NO}|${YES_NO_HI}`, "i");
// T-070 R1: the Devanagari "या" (or) needs script boundaries, else it matches inside क्या, किया, लिया and a yes/no turn reads as two options.
const TWO_OPTIONS_RE = /\b(?:or|vs\.?|versus|ya|ya\s+phir)\b|(?<![ऀ-ॿ])या(?![ऀ-ॿ])/i;

const INTENT_RULES: [StudentIntentTool, RegExp][] = [
  ["data_erasure", /\b(delete|erase|remove|forget|wipe)\b.*\bmy\b.*\b(data|information|account|history|details|profile|everything)\b|\b(delete|erase|remove|wipe)\b\s+my\b|\b(mera|meri|mere)\b.*\b(data|account|jankari)\b.*\b(delete|hata|mita)|(मेरा|मेरी|मेरे).*(डेटा|जानकारी).*(हटा|डिलीट|मिटा)/i],
  ["data_export", /\b(export|download|copy of)\b.*\bmy\b.*\b(data|information|history)\b|\bexport my\b/i],
  ["profile_correct", /\b(that'?s|this is|it'?s)\s+(wrong|incorrect|not right)\b|\bcorrect (it|that|my)\b|\bnot \d+\b.*\b(budget|score|percentage|marks)\b|\b(budget|score|percentage|marks) is\b.*\bnot\b/i],
  // vc-admin-control S6. navigate_steps first: "where do I see my saved careers" asks for a PAGE, not for the rows. Each rule needs a
  // site-shaped cue (a page word, "my saved/compare/assessment ...") so a KB question ("how can I find universities in Germany") stays search_kb.
  ["navigate_steps", QUEST_TASK_PATTERNS.selection],
  ["navigate_steps", QUEST_TASK_PATTERNS.compare],
  // tool-first T1 (S3): the Vidysea tool recipes ("best universities in Canada", "make my full journey", "how do I shortlist ..."). Each pattern is anchored at
  // both ends and shared with navigateSteps, so a message with any extra qualifier stays unmatched and reaches search_kb. Same tool name: no new tool.
  ...VIDYSEA_RECIPES.map((r): [StudentIntentTool, RegExp] => ["navigate_steps", r.pattern]),
  // T-057 R2: the platform's own services (loan, visa, test prep, scholarship, counselling, board recommender, consultant, journey map) are served by
  // navigate_steps from the stored catalogue. Two-stage tight match: SERVICE_ASK_RULES need an explicit ask aimed at Vidysea (or an imperative "help me with"),
  // a service noun, and then the END of the message (apart from punctuation, "please" and a generic "for study abroad"). Any other qualifier (for <country>,
  // requirements, fee, how long, between X and Y) leaves the message unmatched so it goes to the KB. No bare noun, subjectless or board/test-prep-only rule.
  ...SERVICE_ASK_RULES.map((re): [StudentIntentTool, RegExp] => ["navigate_steps", re]),
  ["navigate_steps", /\btake me to\b|\bnavigate (me )?to\b|\b(which|what) (page|screen|section|menu)\b|\b(where|how)\b.{0,30}\b(i|we)\b.{0,20}\b(find|see|get to|go to|open|view|access|reach)\b.{0,60}\b(page|section|menu|tab|screen|button|dashboard|settings|link|site|website|app|portal|pathlynks)\b|\bwhere (do|can|would) i (see|find|view|check|access) my (saved|compare|compared|assessment|profile|results?|shortlist|reports?)\b|\bwhere is the (\w+ ){0,2}(page|section|tab|menu|screen|button)\b/i],
  ["vidysea_profile_assessment", /\b(?:vidysea\b.{0,25}\b(?:profile )?assessment|(?:my|saved)\s+(?:ai )?profile\s+(?:assessment|classification))\b/i],
  // 3 Dec (T-SI-4): "show my shortlist" asks for the rows, not for a ranking. Compare / rank asks about the shortlist stay with rank_options below.
  ["vidysea_shortlisted_programmes", /\b(?:saved|shortlisted|bookmarked)\s+(?:programmes?|programs?|courses?|universities)\b|\b(?:(?:show|see|view|list|check|display)\s+(?:me\s+)?my\s+shortlist|what(?:['’]s|\s+is)\s+(?:(?:in|on)\s+)?my\s+shortlist|meri\s+shortlist\s+(?:dikhao|dikha\s+do|dikhaiye|batao|bata\s+do))\b(?![^?.!\n]*\b(?:compare|comparison|rank|ranked|ranking|vs|versus|best|cheapest|cheaper|better|fees?|costs?|sasti|sasta|tulna)\b)|(?:^|\s)मेरी\s+(?:शॉर्ट|शार्ट|शोर्ट)\s?लिस्ट\s+(?:दिखाओ|दिखा\s+दो|दिखाइए|दिखाइये|बताओ|बता\s+दो|में\s+क्या\s+है)(?=[\s?.!।]|$)(?![^?.!।\n]*(?:तुलना|कंपेयर|कम्पेयर|compare|comparison|रैंक|rank|सस्त|फीस|फ़ीस|fees?|कॉस्ट|cost|खर्च|vs|versus|best|बेस्ट|सबसे|बेहतर|better))/i],
  ...OWN_PROGRESS_RULES,
  ["vidysea_profile", /\bvidysea\b.{0,20}\b(profile|details|account|info)\b/i],
  ["pathlynks_saved_careers", /\b(saved|shortlisted|bookmarked|favou?rited?)\s+(careers?|pathways?)\b|\bcareers?\b.{0,30}\b(i|we|he|she|they|student\s+[\w-]+)\b.{0,15}\b(sav(e|ed)|shortlist(ed)?|bookmark(ed)?|favou?rite[d]?)\b|\b(i|we)\b.{0,15}\b(saved|shortlisted|bookmarked)\b.{0,20}\bcareers?\b/i],
  ["pathlynks_compare", /\b(my|the)\s+compar(e|ison)\s+(list|basket|tray)\b|\bcompar(e|ison) list\b|\bcareers?\b.{0,30}\b(i|we)\b.{0,15}\b(am|was|were)?\s*compar(ing|ed)\b/i],
  // T-057 (D-124 C4/C2): the student's own fit results and Combined Report. Each rule needs "me/my/I" (or Hinglish mere/mujhe) so a general
  // KB question ("which careers suit commerce students?") stays search_kb. On a Vidysea site the tool node answers from the synced snapshot.
  ["pathlynks_career_fit", /\b(which|what)\s+(careers?|fields?|streams?|jobs?|professions?|career (paths?|options?))\b.{0,40}\b(suits?|fits?|match(es)?|right for|good for|best for|suitable for)\b\s+(me|my (personality|traits|profile|results|strengths|interests))\b|\b(careers?|fields?|jobs?)\s+(that\s+)?(suits?|fits?|match(es)?)\s+me\b|\bmy\s+(career\s+)?(fit\s*scores?|career fit|career matches|top careers|top career areas|traits|personality traits|recommended careers|career recommendations)\b|\b(mere|mujhe)\b.{0,30}\b(careers?|field)\b.{0,30}\b(sahi|suit|fit|accha|best)\b|\b(careers?|field)\b.{0,30}\b(mere liye|mujhe)\b.{0,20}\b(sahi|suit|fit|accha|best)\b/i],
  ["pathlynks_report", /\bmy\s+(pathlynks|combined|assessment|career)\s+(combined\s+)?report\b(?!\s*(status|available|card))|\bmy\s+(strengths|areas? to (grow|improve)|weak(nesses|\s+areas))\b.{0,30}\b(report|pathlynks|assessment)\b|\b(report|pathlynks|assessment)\b.{0,30}\bmy\s+(strengths|areas? to (grow|improve)|weak(nesses|\s+areas))\b|\b(summari[sz]e|summary of|explain)\b.{0,20}\bmy\b.{0,20}\b(pathlynks|combined|assessment)\b.{0,15}\breport\b/i],
  // B3 (19 Dec): Hindi / Hinglish own-assessment asks. Allow-list: the possessive sits directly before "assessment" and the ask is about results / status /
  // completion, or "maine ... kitne / kaun se assessment ... kiye". Third-party asks and general assessment questions never match (see THIRD_PARTY_ASSESSMENT).
  ["pathlynks_assessment", new RegExp(String.raw`^(?![^]{2001})(?!${THIRD_PARTY_ASSESSMENT})(?![^.?!]*\b(?:fees?|pattern|syllabus|kab|date|dates|kaise|kese|kya\s+hota|suna|bare\s+me)\b)(?:[^]*\b(?:mera|mere|meri)\s+(?:pass\s+)?(?:kitne\s+)?(?:pathlynks\s+)?assessments?\b[^]*${ASSESSMENT_ASK_CUE}|[^]*(?:मेरा|मेरे|मेरी)\s+(?:pathlynks\s+)?(?:assessments?|असेसमेंट)[^]*${ASSESSMENT_ASK_CUE}|[^]*(?:\b(?:maine|mene)\b|मैंने|मैने)\s+(?:abhi\s+tak\s+)?(?:(?:kitne|kaun\s*se|kon\s*se|कितने|कौन\s*से)\s+)(?:pathlynks\s+)?(?:assessments?|असेसमेंट)(?:\s+\p{L}+){0,2}\s+(?:complete|completed|pure|poore|diye|kiye|पूरे|दिए|किए))`, "iu")],
  ["pathlynks_assessment", new RegExp(String.raw`^(?![^]{2001})(?!${THIRD_PARTY_ASSESSMENT})[^]*?(?:\bassessments?\b.{0,40}\b(status|done|complete[d]?|finish(ed)?|pending|results?|score|progress|taken|submitted)\b|\b(did|have)\s+i\b.{0,25}\b(complete[d]?|finish(ed)?|take|taken|do|done|submit(ted)?)\b.{0,25}\b(assessment|test|quiz)\b)`, "iu")],
  ["pathlynks_profile", /\bpathlynks\b.{0,20}\b(profile|details|account|info)\b|\bmy\b.{0,10}\bpathlynks\b/i],
  ["profile_view", /\bwhat\s+(?:all\s+)?(?:do|did|have)\s+you\s+(?:actually\s+|really\s+)?(?:know|remember|remembered|saved?|stored?|noted?)\s+(?:so\s+far\s+)?(?:about|of)\s+me\b|\bdo\s+you\s+remember\s+(?:anything|something)\s+about\s+me\b|\b(?:show|tell|list)\b.{0,25}\b(?:everything|all|what)\s+(?:that\s+)?you\s+(?:remember|know|have\s+saved|saved)\s+about\s+me\b|\bwhat(?:'s|\s+is)\s+in\s+my\s+memory\b|\bmere\s+(?:baare|bare)\s+(?:mein|me)\s+kya(?:\s+kya)?\s+(?:yaad|pata|jaante|jante)\b|\bkya\s+(?:tumhe|tumhein|aapko|aap\s+ko|tum\s+ko)\s+mere\s+(?:baare|bare)\s+(?:mein|me)\s+(?:kuch\s+)?(?:yaad|pata)\b|\bwhat do you know about me\b|\b(show|see|view)\b.*\bmy (profile|details|facts)\b|\bmy profile\b\s*\??$|मेरे बारे में क्या/i],
  // A later "compare" can start its own match. Search each same-line span just once.
  ["rank_options", new RegExp(String.raw`\bcompare\b(?:(?!\bcompare\b).)*\b(these|those|them|both|the two|my (options|choices|shortlist|universities)|the options|options)\b|\b(vs\.?|versus)\b|\bwhich of (these|those|them)\b|\brank (these|them|those|my)\b|\bbest (one|option) for me\b|\bmy shortlist\b|\bshortlist (these|them|those)\b` +
    // 3 Dec (Umesh, live): the Roman Hindi and Hindi "my shortlist" asks ("meri shortlist compare karo", "मेरी शॉर्टलिस्ट की तुलना करो") are compare
    // asks too; "show my shortlist" forms are caught by vidysea_shortlisted_programmes above.
    String.raw`|\bmeri\s+short\s?list\b.{0,40}\b(?:compare|tulna|rank|vs|best)\b|\b(?:compare|tulna|rank)\b.{0,40}\bmeri\s+short\s?list\b` +
    String.raw`|मेरी\s+(?:शॉर्ट|शार्ट|शोर्ट)\s?लिस्ट.{0,40}(?:तुलना|कंपेयर|compare|सबसे\s+अच्छा)|(?:तुलना|कंपेयर|compare).{0,40}मेरी\s+(?:शॉर्ट|शार्ट|शोर्ट)\s?लिस्ट`, "i")],
  ["source_freshness", new RegExp(String.raw`\b(is|are|was|were)\s+(${PREVIOUS})\b.*\b(stale|outdated|out of date|up to date|old|recent|latest|current)\b|\bhow (old|recent|current) (is|are) (${PREVIOUS})\b|\b(${PREVIOUS})\b.*\b(stale|outdated|out of date)\b`, "i")],
  ["kb_source_detail", /\bwhere did (that|this) come from\b|\b(show|see)\b.*\bsources?\b|\bwhat is your source\b|\bsource\b\?/i],
  ["coverage", /\bwhich countries\b.*\bcover\b|\bwhat (do|can) you cover\b|\bcoverage\b|\bnot covered\b/i],
  ["channel_switch", /\b(switch|change|move)\b.*\b(voice|text|call|typing|chat)\b|\btype instead\b|\btalk instead\b|\binstead of (talking|typing)\b|\bvoice (mode|chat)\b/i],
  // T-070 (B24.10): LAST, so every existing intent wins. A "just tell me" text skips both (see classifyIntent).
  ["explore", STATED_CHOICE_RE],
  ["explore", WHICH_SHOULD_RE],
];

// Only service and progress rules sharing this exact optional prefix can skip it.
// Keep their original expressions and flags for the rest of the question.
const LEADING_GREETING = new RegExp(SVC_LEAD, "i");
const GREETING_RULES = new Set(
  [...SERVICE_ASK_RULES, ...OWN_PROGRESS_RULES.map(([, re]) => re)].filter(re => re.source.startsWith(SVC_LEAD)),
);

// profile_confirm only for a short confirmation utterance (<= 6 words, no question mark).
const CONFIRM = /\b(yes|haan|ha|yep|yeah)\b.*\b(right|correct|sahi|confirm)\b|\bconfirm (it|that|this)\b|^\s*(yes|haan|ha)\s*[,.!]?\s*(that'?s|it'?s|thats)?\s*(right|correct|sahi)\b/i;
function isConfirmation(t: string): boolean {
  if (t.includes("?")) return false;
  if (t.split(/\s+/).filter(Boolean).length > 6) return false;
  return CONFIRM.test(t);
}

/** True when the text carries one of the fixed "just tell me" forms (T-070, B24.10 clause 5). */
function wantsDirectAnswer(t: string): boolean {
  return JUST_TELL_ME_RULES.some((re) => re.test(t));
}

const PROFILE_COMPOUND_RE = /\?\s*\S|\balso\b|\bremember that\b|\band\s+(?:the|what|how|tell|show)\b/i;

// In a complete request for my programmes and their universities, "their"
// modifies the programmes. Never infer ownership from a substring or a follow-up.
export const OWN_PROGRAMME_UNIVERSITIES = /^(?:please\s+)?(?:(?:which|what)\s+(?:programmes|programs|courses)\s+are\s+(?:on|in)\s+my\s+shortlist[?.!,]\s*(?:please\s+)?(?:show(?:\s+me)?|list)\s+their\s+(?:names\s+and\s+)?universities|(?:show(?:\s+me)?|list)\s+(?:the\s+names\s+of\s+)?my\s+shortlisted\s+(?:programmes|programs|courses)\s+and\s+their\s+universities)[.!?]?$/i;

export function classifyIntent(text: string): StudentIntentTool {
  // 3 Dec (review): a phone keyboard types the curly apostrophe ("what’s my visa"); it is read as the straight one, so both route the same way.
  const t = (text ?? "").normalize("NFC").replace(/[\u2018\u2019]/g, "'");
  if (isDraftingRequest(t) || FEEDBACK.test(t) && (DOC_EN.test(t) || /\bdraft\b/i.test(t))) return "coach_draft_feedback";
  if (ownShortlistQuestion(t) || OWN_PROGRAMME_UNIVERSITIES.test(t.trim())) return "vidysea_shortlisted_programmes";
  // T-070: "just tell me" (and its Hindi / Hinglish forms) turns the two explore rules off; every other rule is unchanged, so the turn gets today's answer.
  const direct = wantsDirectAnswer(t);
  const withoutGreeting = t.replace(LEADING_GREETING, "");
  for (const [tool, re] of INTENT_RULES) {
    if (tool === "explore" && direct) continue;
    if (tool === "profile_view" && isConfirmation(t)) return "profile_confirm";
    // P0-a: a second clause with its own ask ("... and also the fees of MIT", "... also remember that I like drones") goes the normal way.
    if (tool === "profile_view" && PROFILE_COMPOUND_RE.test(t)) continue;
    // A saved career goal is a personal preference. Keep any separate request
    // for bookmarked careers in the same question visible to this rule.
    if (tool === "pathlynks_saved_careers" && /\bcareer\s+goals?\b/i.test(t)) {
      if (re.test(t.replace(/\bcareer\s+goals?\b/gi, "goal"))) return tool;
      continue;
    }
    if (re.test(withoutGreeting !== t && GREETING_RULES.has(re) ? withoutGreeting : t)) return tool;
  }
  return "search_kb";
}

export type ExploreRuleName = "stated_choice" | "which_should";

/**
 * T-070: which explore rule matched this text, for the `explore` branch (the graph passes it on). `namesOption` is true when the turn names ONE option:
 * a stated choice always does; a "should I <verb> ...?" question does when it carries no "A or B"; a "which ... should I" question names none.
 * Undefined when neither rule matches or the text asks for the direct answer. The graph calls this only after `classifyIntent` returned `explore`.
 */
export function exploreRule(text: string): { rule: ExploreRuleName; namesOption: boolean } | undefined {
  const t = (text ?? "").normalize("NFC");
  if (wantsDirectAnswer(t)) return undefined;
  if (STATED_CHOICE_RE.test(t)) return { rule: "stated_choice", namesOption: true };
  if (WHICH_SHOULD_RE.test(t)) return { rule: "which_should", namesOption: YES_NO_SHOULD_RE.test(t) && !TWO_OPTIONS_RE.test(t) };
  return undefined;
}

/** 26 Dec (speed): a plain English question ("What documents do I need for Germany?"), the kind of text that most likely ends in the library search. */
const LIBRARY_QUESTION_RE = /^\s*(?:(?:hi|hello|hey|ok|okay|so|and|also|please)[,\s]+)*(?:what|which|how|when|why|who|is|are|do|does|did|can|could|should|will|would)\b|\?\s*$/i;
/** A request to the assistant, a thing to note or change, the student's own record, or an ask for other ideas: these seldom reach the library, so they are never sent early. */
const NOT_LIBRARY_RE = new RegExp([
  String.raw`\b(?:can|could|will|would|do|did|are|have)\s+(?:you|u|we)\b`,
  String.raw`\b(?:note|store|save|keep|record|log|remember|forget|delete|remove|erase|clear|add|update|change|edit|write|tell|send|share|upload|fill|set|mark|shortlist|reset|wipe)\b`,
  String.raw`\b(?:my|mine|our|ours|me|myself)\b`,
  String.raw`\b(?:i|we)\s*(?:am|was|have|had|got|get|scored?|live|lost|failed|passed|earn|belong|suffer|feel|['\u2018\u2019]?(?:m|ve|re))\b|\b(?:did|have|had|was|am)\s+i\b`,
  String.raw`\b(?:he|she|his|her|hers|him)\b`,
  String.raw`\b(?:other|others|else|alternatives?|similar|instead)\b`,
].join("|"), "i");
export const isLibraryQuestion = (text: string): boolean => text.length <= 400 && /^[\x20-\x7e\u2010-\u201f\u20b9\u20ac\u00a3\s]*$/u.test(text) && LIBRARY_QUESTION_RE.test(text) &&
  !NOT_LIBRARY_RE.test(text) && !isStoredDataAsk(text) && !text.toLowerCase().split(/[^a-z]+/).some((w) => HINGLISH_MARKERS.has(w));

/**
 * 8 Dec (PL-S-001/005/006/011, VY-S-025): a first-person choice or plan question ("Which country do I want to study in?", "plan my next 3
 * months", "मेरी प्रोफ़ाइल के हिसाब से"). With saved facts such a question goes to the model, which sees them; the web call never does.
 */
const PROFILE_ASK = /\bfor\s+me\b|\b(?:should|shall|do)\s+i\s+(?:choose|pick|take|do|study|go|select|want|prefer|opt)\b|\bwhich\b.{0,40}\b(?:should|shall)\s+i\b|\bwhich\b.{0,40}\bdo\s+i\s+(?:want|prefer|like)\b|\bwhere\s+should\s+i\b|\bhelp\s+me\s+(?:choose|decide|pick|plan)\b|\bmy\s+(?:profile|plan|next\s+(?:steps?|\d+|few|months?)|goals?|options|future|interests?|choices?|saved|target\s+country|career\s+goal)\b|\b(?:did|have)\s+i\s+(?:choose|chose|chosen|pick|picked|select|selected|save|saved)\b|\bplan\s+my\b|\bsuits?\s+me\b|\b(?:give|make|build)\s+me\s+a\s+(?:road\s*map|plan)\b|\bconfused\b.{0,30}\bwhat\s+to\s+do\b|\bmere\s+liye\b|\b(?:meri|mera)\s+profile\b|\b(?:meri|mere|mera)\b.{0,30}\b(?:ke\s+hisa+b\s+se|ke\s+liye)\b|\bmujhe\s+(?:kya\s+kar|kaun\s*(?:sa|si|se)|kon\s*(?:sa|si|se)|kons[aie]|kauns[aie])|\bmain\s+kya\s+kar(?:u|oo|un)\b|मेरे\s+लिए|(?:मेरी|मेरा)\s+प्रोफ़?ाइल|(?:मेरी|मेरे|मेरा)\S*.{0,30}के\s+(?:हिसाब\s+से|लिए)|मुझे\s+(?:क्या\s+कर|कौन\s*(?:सा|सी|से))|मैं\s+क्या\s+कर/iu;
/** A fact-lookup topic (visa, fees, a test, documents, a cutoff, chances, a count) keeps the sourced web answer, even when asked "for me". */
export const PROFILE_ASK_FACT_VETO = /\b(?:visas?|fees?|costs?|tuition|ielts|pte|toefl|gre|gmat|sat|cut-?offs?|documents?|eligib\w*|requirements?|deadlines?|salar(?:y|ies)|loans?|scholarships?|admissions?|chances?|capital|rank(?:s|ing|ings)?|sop|essay|kitn[ai])\b|\bhow\s+many\b|\d\s*%|वीज़ा|वीजा|फीस|शुल्क|दस्तावेज़?|कितन[ाी]|छात्रवृत्ति|प्रवेश/iu;
export function isProfileAsk(text: string): boolean {
  if (text.length > 300) return false;
  const t = text.normalize("NFC");
  return PROFILE_ASK.test(t) && !PROFILE_ASK_FACT_VETO.test(t);
}
/**
 * PL-67 (13 Dec, r33s/r34): "Which country do I want to study in?" and "Which country is saved in my profile?" got a generic answer or the bare
 * "here is what I know" line though Canada was saved. A direct question about the student's own saved country names it, in a fixed line built
 * from the closed country list (never the saved text itself).
 */
export const COUNTRY_OWN_ASK_RES: readonly RegExp[] = [
  /^\s*(?:(?:so|ok|okay|hey)[,\s]+)?which\s+countr(?:y|ies)\s+(?:do\s+i\s+want\s+to\s+(?:study|go)(?:\s+(?:in|to|at))?|did\s+i\s+(?:choose|pick|select|save)(?:\s+to\s+study\s+in)?|have\s+i\s+(?:chosen|picked|saved|selected)|(?:is|was)\s+saved\s+in\s+my\s+(?:profile|memory))[\s?.!]*$/iu,
  /^\s*(?:what|which)\s+(?:is\s+)?(?:my\s+)?(?:saved|chosen)\s+(?:target\s+)?countr(?:y|ies)[\s?.!]*$/iu,
];
/** A saved value that is only country names and separators ("Canada", "UK, USA", "Germany and France"); anything else (a sentence, a negation, a bracket) is not shown. */
export const COUNTRY_VALUE_BAD_RE = /\b(?:i|my|me|mine|not|no|never|dont|don't|nahi|nahin|want|wants|live|lives|living|from|brother|sister|friend|friends|parents?|mom|dad|avoid|except|without|but|only)\b|नहीं|मत|\d|[()[\]{}:;@#"]/iu;
/** Raw fact keys that clearly mean a study target. A bare "country" may be home or residence, so it never counts (the chat writer stores its own as target-country). */
export const TARGET_COUNTRY_KEYS = new Set(["target_country", "destination", "destination_country", "study_country", "study_destination", "preferred_destination", "study_abroad_destination"]);
