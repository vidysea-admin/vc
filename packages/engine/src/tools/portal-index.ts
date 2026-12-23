import { isOpenCommand, pageForDataTool, pageToOpen, type CatalogTool } from "./catalog.js";
import { classifyIntent, type StudentIntentTool } from "../student/classify.js";

// The key is the verified tenant, never a platform name supplied by the student.
// Page objects come from the reviewed catalogue. No URL or selector from chat is executable.
export const PORTAL_INDEX_VERSION = "T-055.1";
export const PORTAL_READERS = {
  "pathlynks-preprod": [
    "pathlynks_assessment", "pathlynks_report", "pathlynks_saved_careers",
    "pathlynks_compare", "pathlynks_career_fit", "pathlynks_year_plan", "pathlynks_goals",
    "pathlynks_quest_progress", "pathlynks_profile",
  ],
  "vidysea-dev": [
    "vidysea_shortlisted_programmes", "vidysea_applications", "vidysea_visa",
    "vidysea_saved_scholarships", "vidysea_favourites", "vidysea_journey_maps",
  ],
} as const satisfies Record<string, readonly StudentIntentTool[]>;

type Reader = (typeof PORTAL_READERS)[keyof typeof PORTAL_READERS][number];
export type PreferenceKey = "career_goal" | "intended_major" | "hobby" | "intended_degree" | "target_country";
type Plan =
  | { kind: "open"; page: CatalogTool }
  | { kind: "read"; tool: Reader }
  | { kind: "preferences"; keys: readonly PreferenceKey[] }
  | { kind: "refuse" };

// Closed owner requests. "them" refers only to the categories in the
// preceding clause and "they" only to the portal's People Like Me matches.
// No free-form beneficiary, identifier or follow-on instruction is allowed.
const COUNTS = ["one","two","three","four","five","six","seven","eight","nine","ten"];
const COUNT = `(?:10|[1-9]|${COUNTS.join("|")})`;
const LEAD = "(?:please )?(?:(?:can|could|would) you (?:please )?)?(?:(?:(?:show|tell|give|list|name|check)(?: me)?|(?:what|which|who) (?:are|is)|what's) )?";
const CATEGORY_ASK = new RegExp(
  `^${LEAD}(?:my|mere|meri) (?:(?:top|best|ranked) )?(${COUNT} )?career (?:categories|category|areas)` +
  "(?: (?:on pathlynks|based on my (?:pathlynks )?(?:assessments?|assessment results|results)|kya (?:hai|hain)|dikhao|batao))?" +
  "(?:[?,.]? (?:please )?(?:list them |rank them )?(?:in order )?(?:(?:with|and) (?:my |their )?fit scores?|by fit score))?$");
const PEOPLE_ASK = new RegExp(
  `^${LEAD}(?:(?:my|mere|meri|the) )?(?:(?:top|best|closest) )?(?:3 |three )?` +
  "(?:(?:matches|people) (?:in|from|on) )?people like me(?: (?:matches|results|profiles))?(?: on pathlynks)?" +
  "(?:,? (?:and why(?: do they match me)?|kaun hain|dikhao|batao))?(?:[?.] use the traits from my results)?$");

// 23 Dec: words that take 's and never name a person whose records could be meant. One list for every "whose record is it" test (graph.ts too).
export const NOT_A_PERSON = "(?:what|where|who|how|when|why|it|that|here|there|let|pathlynks|vidysea|today|tomorrow|yesterday|year|month|week|master|bachelor)['’]s\\b";
const OWN_RECORD = "(?:results|scores|matches|careers|assessments|reports|records|marks|subjects|options|universities|colleges|programmes|programs|courses|scholarships|applications|(?:career\\s+)?(?:categories|areas|clusters)|shortlist|favourites|favorites)";
const OWN_BETWEEN = "(?:pathlynks|vidysea|assessment|assessments|career|psychometric|test|saved|latest|recent|own|top|best|matched|matching|shortlisted|favourite|favorite|university|programme|program|course|subject|first|\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)";
const OWN_RECORDS_NAMED = new RegExp(`\\b(?:my|mere|meri)\\s+(?:${OWN_BETWEEN}\\s+){0,4}${OWN_RECORD}\\b|\\b${OWN_RECORD}\\s+(?:did|have)\\s+i\\b`, "i");
const OTHER_POSSESSIVE = new RegExp(`(?<![\\p{L}\\p{M}])(?!${NOT_A_PERSON}|(?:he|she)['’]s\\b)[\\p{L}\\p{M}]+['’]s?(?=\\s|[,.?!]|$)`, "iu");
const PERSON_NOUN = /\b(?:friends?|classmates?|cousins?|brothers?|sisters?|siblings?|sons?|daughters?|roommates?|teammates?|parents?|mother|father|mom|mum|dad|uncle|aunt|girlfriend|boyfriend|someone|somebody|anyone|anybody|people|everyone|others)\b/i;
const OWN_THEY = /\b((?:what|why|how|whether|if)\s+(?:do\s+|does\s+)?|(?:are|do)\s+)they(\s+(?:mean|means|say|says|show|tell|indicate|suggest|fit|suit|match|good|right|suitable|a\s+good)\b)/gi;
const OWN_THEIR = /\btheir(\s+(?:(?:career|tuition|annual|yearly|total|fit|full|exact|main|entry|application|world|qs|programme|program|course)\s+){0,2}(?:scores?|names?|fees?|costs?|universit(?:y|ies)|colleges?|courses?|programmes?|programs?|countries|country|cities|city|deadlines?|dates?|details?|descriptions?|meanings?|rank(?:s|ing|ings)?|percentages?|percent|fits?|status(?:es)?|links?|duration|requirements?|websites?|careers|subjects|traits|strengths)\b)/gi;
const OWN_THEM = /\b((?:name|list|show|explain|describe|rank|order|sort|compare|open|use|improve)\s+|(?:tell\s+me\s+)?(?:more\s+)?about\s+)them\b/gi;
const OWN_ONE_NAMED = new RegExp(`\\b(?:my|mera|mere|meri)\\s+(?:${OWN_BETWEEN}\\s+){0,4}(?:report|result|score|assessment|match|profile|learning[ -]style)\\b`, "i");
/** Does the text name a record of the student's own ("my top 3 results", "which careers did I save", "my report")? */
export const namesOwnRecord = (text: string): boolean => OWN_RECORDS_NAMED.test(text) || OWN_ONE_NAMED.test(text);
/**
 * "my matches and their fit scores", "my results, what do they mean": the words that point at the student's own records are taken out, so an owner test
 * never reads them as another person. The text stays as it is when no own record is named, or when any person or other owner is.
 */
export function withoutOwnReferences(text: string): string {
  const plain = text.replace(/\b(?:i|you|we|they)['’](?:m|re|ve|ll|d)\b/gi, " ").replace(/\b(?:don|doesn|didn|isn|aren|can|won)['’]t\b/gi, " ");
  if (!OWN_RECORDS_NAMED.test(text) || OTHER_POSSESSIVE.test(plain) || PERSON_NOUN.test(text.replace(/\bpeople like me\b/gi, " "))) return text;
  return text.replace(OWN_THEY, "$1 $2").replace(OWN_THEIR, "the$1").replace(OWN_THEM, "$1those");
}
/** A greeting before the ask and a thank-you or "please" after it say nothing about what is asked. The message is never emptied. */
function withoutCourtesy(text: string): string {
  if (text.length > 1_000) return text;
  const thanks = "(?:many\\s+)?(?:thanks|thank\\s+you|thankyou|thx|shukriya|dhanyavaa?d|धन्यवाद|शुक्रिया)(?:\\s+(?:so\\s+much|very\\s+much|a\\s+lot|in\\s+advance))?";
  return text.replace(new RegExp(`^\\s*(?:(?:hi|hello|hey|namaste|नमस्ते|ok|okay|${thanks})(?:\\s+(?:there|again))?[\\s,.!]+)+(?=\\S)`, "iu"), "")
    .replace(new RegExp(`(?<=\\S)(?:[\\s,.!?।]+(?:${thanks}|please|pls|plz))+[\\s.!।]*$`, "iu"), "");
}

type MatchRequest = ({kind:"categories"; limit:number} | {kind:"people"}) & {polite?:true};
export function portalMatchRequest(tenant:string, text:string): MatchRequest | undefined {
  if (tenant !== "pathlynks-preprod" || text.length > 300) return;
  const read = (said:string): MatchRequest | undefined => {
    const q = said.trim().toLowerCase().replace(/’/g,"'").replace(/\s+/g," ").replace(/[?.!]+$/,"");
    const category = CATEGORY_ASK.exec(q);
    if (category) {
      const token = category[1]?.trim() ?? "10";
      return {kind:"categories",limit:Number(token) || COUNTS.indexOf(token)+1};
    }
    if (PEOPLE_ASK.test(q) && /\b(?:my|mere|meri|top|best|closest)\b/.test(q)) return {kind:"people"};
    return undefined;
  };
  const asTyped = read(text);
  if (asTyped) return asTyped;
  // "polite": the widget's own copy of this grammar does not know the greeting or the thank-you, so no live table goes with the answer.
  const bare = withoutCourtesy(text), asked = bare === text ? undefined : read(bare);
  return asked && {...asked,polite:true};
}

// 23 Dec: an ask to have an own record explained: why a career match is there, or what the results, the report or the learning style mean. These are
// fast paths only; any other wording is read by the decide call (about = explain). Nothing here says whose record it is: the owner tests run as well.
export type ExplainRequest = { kind:"why_match"; pick?:number; name?:string; unsure?:true } | { kind:"meaning"; of:"results" | "report" | "learning_style" };
const ORDINALS: readonly (readonly string[])[] = [
  ["first","1st","top","best","strongest","number one","pehla","pehle","pahla","पहला","पहले"], ["second","2nd","dusra","doosra","dusre","दूसरा","दूसरे"], ["third","3rd","teesra","tisra","तीसरा","तीसरे"],
  ["fourth","4th","chautha","चौथा"], ["fifth","5th","paanchva","panchva","पाँचवाँ","पांचवां"], ["sixth","6th"], ["seventh","7th"], ["eighth","8th"], ["ninth","9th"], ["tenth","10th"],
];
/** The place in the list a text names ("my second match" = 2), or undefined. */
export function ordinalIn(text: string): number | undefined {
  const words = ` ${text.normalize("NFC").toLowerCase().replace(/[?.!,।]+/gu," ").replace(/\s+/gu," ")} `;
  const at = ORDINALS.findIndex(names=>names.some(n=>words.includes(` ${n.normalize("NFC")} `)));
  return at < 0 ? undefined : at+1;
}
const WHY_LEAD = "^(?:please )?(?:(?:(?:can|could) you )?(?:please )?(?:tell me|explain)(?: to me)? )?(?:why|how) ";
const KYUN = "(?:kyun|kyu|kyon|kyoon)";
const MY_LIST = "(?:career )?(?:list|matches|match list|results|recommendations|top (?:matches|careers|list|\\d{1,2}))";
const WHY_OWN_MATCH = [new RegExp(`${WHY_LEAD}(?:does|do|did|is|are|was|were) my (.{0,60}?)\\bmatch(?:es)?\\b(?=.{0,60}\\b(?:fits?|suits?|good|right|rank(?:s|ed)?|top|me)\\b)`),
  new RegExp(`^(?:mera|mere|meri) (.{0,60}?)\\bmatch(?:es)?\\b.{0,40}\\b${KYUN}\\b`), /^(?:मेरा|मेरे|मेरी) (.{0,60}?)मैच(?:ेस|ों)? .{0,40}क्यों/u];
const WHY_ON_LIST = [new RegExp(`${WHY_LEAD}(?:is|are|was|were) (.{2,60}?) (?:on|in|among) my ${MY_LIST}$`), new RegExp(`^(.{2,60}?) (?:meri|mere) ${MY_LIST} (?:mein|me|main) ${KYUN}(?: (?:hai|hain))?$`),
  /^(.{2,60}?) (?:मेरी|मेरे) (?:करियर )?(?:लिस्ट|सूची|मैच|मैचेस) में क्यों(?: (?:है|हैं))?$/u];
const WHY_FITS_ME = [new RegExp(`${WHY_LEAD}(?:does|do|is|are|would) (.{2,60}?) (?:(?:fit|suit|match) me|(?:right|good|a good (?:fit|match|choice)) for me)$`),
  new RegExp(`^(.{2,60}?) (?:mere liye|mujhe|mujhse) ${KYUN} (?:fit|sahi|suit|match|accha|achha)\\b.{0,20}$`), /^(.{2,60}?) (?:मेरे लिए|मुझे|मुझसे) क्यों (?:फिट|सही|मैच|अच्छा).{0,20}$/u];
const EXPLAIN_MATCHES = /^(?:please )?(?:(?:can|could) you (?:please )?)?(?:explain|interpret) my (?:top )?(?:career )?matches(?: (?:to|for) me)?$/;
const OWN_FOUND = "(?:(?:pathlynks|assessment|test|psychometric|career|combined|latest|own|fit) ){0,3}(?:results?|scores?|reports?|assessments?|learning[ -]?style)";
const MEANING_ASK = [
  new RegExp(`^(?:please )?(?:(?:can|could) you (?:please )?)?(?:(?:tell me|explain|help me understand) )?what (?:(?:do|does|did) )?my (${OWN_FOUND}) (?:really |actually )?(?:mean|means|say about me|says about me|tell about me|tells about me)(?: for me| to me)?(?: (?:in|and) .{1,60})?$`),
  new RegExp(`^(?:please )?(?:(?:can|could|will) you (?:please )?)?(?:explain|interpret|decode|help me understand|walk me through) (?:to me )?my (${OWN_FOUND})(?: (?:to|for) me)?(?: in (?:simple|easy|plain|short) .{1,30})?$`),
  new RegExp(`^(?:what is|what's|tell me) the meaning of my (${OWN_FOUND})$`),
  /^(?:(?:what is|what's|tell me|show(?: me)?) )?my (learning[ -]?style)(?: is)?,? and (?:tell me )?(?:what|how) (?:should|can|could|do|must) i (?:do (?:with|about) it|use it)(?: .{1,40})?$/,
  /^what (?:should|can|could|do) i do with my (learning[ -]?style)$/,
  new RegExp(`^(?:mujhe )?(?:mera|mere|meri) (${OWN_FOUND}) (?:ka|ki|ke) (?:kya )?(?:matlab|mtlb|meaning)(?: .{1,30})?$`),
  new RegExp(`^(?:mujhe )?(?:mera|mere|meri) (${OWN_FOUND}) (?:ko )?(?:samjha\\w*|explain kar\\w*)(?: .{1,30})?$`),
  /^(?:mera|meri) (learning[ -]?style) kya (?:hai|h)\b.{0,40}\bkya kar\w*(?: .{1,20})?$/,
  /^(?:मुझे )?(?:मेरा|मेरे|मेरी) ((?:असेसमेंट के |टेस्ट के )?(?:रिज\u093C?ल्ट्?स?|नतीजे|नतीजों|परिणाम|परिणामों|स्कोर|रिपोर्ट|सीखने की शैली|असेसमेंट)) (?:(?:का|की|के) (?:क्या )?(?:मतलब|अर्थ)|(?:को )?समझा).{0,30}$/u,
  /^मेरी (सीखने की शैली|लर्निंग स्टाइल) क्या है.{0,40}क्या कर.{0,20}$/u,
];
const POINTING = /^(?:it|this|that|these|those|they|them|you|yeh?|ye|woh?|यह|ये|वह|वो|nothing|something)(?: .*)?$/u;
export function explainRequest(tenant: string, text: string): ExplainRequest | undefined {
  if (tenant !== "pathlynks-preprod" || text.length > 200) return;
  const q = withoutCourtesy(text.normalize("NFC")).trim().toLowerCase().replace(/’/g,"'").replace(/\s+/g," ").replace(/[?.!।\s]+$/u,"");
  if (EXPLAIN_MATCHES.test(q)) return {kind:"why_match"};
  for (const re of WHY_OWN_MATCH) {
    const said = re.exec(q)?.[1];
    if (said === undefined) continue;
    const pick = ordinalIn(said), name = said.replace(/\b(?:career|pathlynks|own)\b|करियर/gu,"").trim();
    return pick !== undefined ? {kind:"why_match",pick} : name ? {kind:"why_match",name} : {kind:"why_match"};
  }
  for (const re of WHY_ON_LIST) {
    const name = re.exec(q)?.[1];
    if (name && !POINTING.test(name)) return {kind:"why_match",name};
  }
  for (const re of MEANING_ASK) {
    const of = re.exec(q)?.[1];
    if (of) return {kind:"meaning",of:/learning|सीखने|लर्निंग/u.test(of) ? "learning_style" : /report|रिपोर्ट/u.test(of) ? "report" : "results"};
  }
  // "why does Healthcare fit me": only a readable match of that name, or the decide call, makes this the student's own list.
  for (const re of WHY_FITS_ME) {
    const name = re.exec(q)?.[1];
    if (name && !POINTING.test(name) && !/^(?:my|mera|mere|meri|मेरा|मेरे|मेरी) /u.test(name)) return {kind:"why_match",name,unsure:true};
  }
}

/** `own`: the decide call read a doubtful text as the student's own ask, so the word rules refuse nothing here. The reader's hard owner tests still run. */
export function portalPlan(tenant: string, text: string, own = false): Plan | undefined {
  if (tenant !== "pathlynks-preprod" && tenant !== "vidysea-dev") return;
  const q = withoutCourtesy(text.normalize("NFC").trim().replace(/’/g, "'")).trim();
  const intent = classifyIntent(q);
  if (intent === "data_erasure") return;
  if (portalMatchRequest(tenant,q)) return {kind:"read", tool:"pathlynks_career_fit"};
  const mine = withoutOwnReferences(q);
  if (!own && tenant === "pathlynks-preprod" && (/\b(?:career (?:categories|category|areas)|people like me)\b/i.test(q) || /\bwhy\b.*\b(?:(?:first|second|third|top|best|career)\s+match(?:es)?|on\s+\S+\s+(?:career\s+)?list)\b/i.test(q))) {
    const other = new RegExp(`\\b(?:another student|someone else|their|his|her|(?:stu|usr|uid)[_-]?\\d+)\\b|(?<![\\p{L}\\p{M}])(?!${NOT_A_PERSON})[\\p{L}-]+'s\\b`, "iu");
    const beneficiary = /\b(?:categories|category|areas|matches|results|people like me) (?:of|for) (?!me\b)[\p{L}\d]/iu;
    if (other.test(mine) || (/\b(?:my|mere|meri)\b/i.test(q) && beneficiary.test(q))) return {kind:"refuse"};
  }
  const readers = PORTAL_READERS[tenant];
  if (isOpenCommand(q)) {
    const page = pageToOpen(q, tenant);
    if (page && page.auth === "signed-in" && page.widgetMounted !== false &&
        readers.some(tool => pageForDataTool(tool, tenant)?.id === page.id)) return {kind:"open", page};
  }
  if (/^(?:what(?:'s| is)|show(?: me)?|tell me)\s+my\s+(?:saved\s+)?career goal(?:,?\s+and\s+(?:which subject did i say i want to study|my (?:saved )?subject))?[?.!]*$/i.test(q) ||
      /^(?:what|which) career goal did i save[?.!]*$/i.test(q)) {
    return {kind:"preferences", keys: /\bsubject\b/i.test(q) ? ["career_goal","intended_major"] : ["career_goal"]};
  }
  // A closed direct recall. Never infer a beneficiary or treat a new choice as a read.
  const preference = /^(?:(?:what(?:'s| is)|show(?: me)?|tell me) my|mera|meri) (?:saved |confirmed |current )?(career goal|(?:favou?rite )?hobby|(?:intended )?(?:major|degree)|subject|(?:target|preferred) country)(?: kya hai| batao)?[?.!]*$/i.exec(q);
  if (preference) {
    const field = preference[1]!.toLowerCase();
    const key = field === "career goal" ? "career_goal" : field.endsWith("hobby") ? "hobby"
      : field.endsWith("degree") ? "intended_degree" : field.endsWith("country") ? "target_country" : "intended_major";
    return {kind:"preferences", keys:[key]};
  }
  if (tenant === "pathlynks-preprod" && /\b(?:assessments?|learning[ -]style|combined reports?|test results?|reports?|results?|scores?)\b/i.test(q)) {
    // Do not treat a named beneficiary as the signed-in owner. A study subject
    // following "use my learning style for ..." is not a requested account.
    const target = mine.replace(/\b(?:use|apply)\s+my\s+learning[ -]style\s+for\b/gi,"study");
    const beneficiary = /\b(?:assessments?(?:\s+(?:results?|reports?|scores?|status))?|combined reports?|test results?|learning[ -]style)\s+(?:for|of)\s+(?!me(?:[?.!,]|$)|myself(?:[?.!,]|$))[\p{L}\p{N}]/iu;
    if (!own && (beneficiary.test(target) || /\b(?:his|her|their|another student's|someone else's|my friend's)\s+(?:completed\s+)?(?:assessments?|learning[ -]style|combined reports?|test results?)\b/iu.test(mine) ||
        new RegExp(`(?<![\\p{L}\\p{M}])(?!${NOT_A_PERSON})[\\p{L}\\p{M}-]+'s\\s+(?:completed\\s+)?(?:assessments?|learning[ -]style|combined reports?|test results?)\\b`, "iu").test(q))) return {kind:"refuse"};
    if (/^(?:(?:please\s+)?(?:show|list|name)(?: me)?\s+)?my completed assessments?[?.!]*$/i.test(q) ||
        /^(?:mere|meri) (?:completed )?assessments? (?:dikhao|batao)[?.!]*$/i.test(q)) return {kind:"read",tool:"pathlynks_assessment"};
    if (/^(?:please\s+)?check\s+my\s+learning\s+style\s+report(?:\s+and\s+(?:tell\s+me\s+)?how\s+(?:i\s+should|should\s+i|can\s+i)\s+use\s+it\s+to\s+study\s+biology)?[?.!]*$/i.test(q) ||
        /^how (?:can|should|do) i (?:use|apply) my learning style(?: (?:to study|for) [a-z -]{1,50})?[?.!]*$/i.test(q))
      return {kind:"read",tool:"pathlynks_report"};
  }
  const reader = readers.find(name => name === intent);
  return reader ? {kind:"read",tool:reader} : undefined;
}

// The caller passes only policy-filtered active memory from the authenticated turn.
// Missing or contradictory preferences must never be filled by a model.
export function readConfirmedGoal(facts: readonly {key:string;value:string;source:string}[], subject: boolean, key:PreferenceKey="career_goal"): string {
  const get = (key: string) => {
    const values = new Set(facts.filter(f => f.source === "student-confirmed" && (f.key === key || (key==="target_country" && f.key==="target-country")))
      .map(f => f.value.trim()).filter(v => /^[\p{L}\p{M}][\p{L}\p{M} &+()'-]{0,79}$/u.test(v)));
    return values.size === 1 ? [...values][0] : undefined;
  };
  if (key!=="career_goal") {
    const labels={intended_major:"subject",intended_degree:"degree",target_country:"target country",hobby:"hobby"};
    const value=get(key);
    return value ? "Your confirmed "+labels[key]+" is "+value+"." : "I couldn't verify that saved preference.";
  }
  const goal = get("career_goal");
  const field = subject ? get("intended_major") : undefined;
  const first = goal ? "Your confirmed career goal is " + goal + "." : "I don’t have a confirmed career goal for you yet.";
  return first + (!subject ? "" : field ? " Your chosen subject is " + field + "." : " I don’t have a confirmed subject for you yet.");
}
