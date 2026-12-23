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

export function portalMatchRequest(tenant:string, text:string): {kind:"categories"; limit:number} | {kind:"people"} | undefined {
  if (tenant !== "pathlynks-preprod" || text.length > 300) return;
  const q = text.trim().toLowerCase().replace(/’/g,"'").replace(/\s+/g," ").replace(/[?.!]+$/,"");
  const category = CATEGORY_ASK.exec(q);
  if (category) {
    const token = category[1]?.trim() ?? "10";
    return {kind:"categories",limit:Number(token) || COUNTS.indexOf(token)+1};
  }
  if (PEOPLE_ASK.test(q) && /\b(?:my|mere|meri|top|best|closest)\b/.test(q)) return {kind:"people"};
}

export function portalPlan(tenant: string, text: string): Plan | undefined {
  if (tenant !== "pathlynks-preprod" && tenant !== "vidysea-dev") return;
  const q = text.normalize("NFC").trim().replace(/’/g, "'");
  const intent = classifyIntent(q);
  if (intent === "data_erasure") return;
  if (portalMatchRequest(tenant,q)) return {kind:"read", tool:"pathlynks_career_fit"};
  if (tenant === "pathlynks-preprod" && /\b(?:career (?:categories|category|areas)|people like me)\b/i.test(q)) {
    const other = /\b(?:another student|someone else|their|his|her|(?:stu|usr|uid)[_-]?\d+)\b|(?<![\p{L}\p{M}])(?!(?:what|who|where|how|pathlynks)'s\b)[\p{L}-]+'s\b/iu;
    const beneficiary = /\b(?:categories|category|areas|matches|results|people like me) (?:of|for) (?!me\b)[\p{L}\d]/iu;
    if (other.test(q) || (/\b(?:my|mere|meri)\b/i.test(q) && beneficiary.test(q))) return {kind:"refuse"};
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
    const target = q.replace(/\b(?:use|apply)\s+my\s+learning[ -]style\s+for\b/gi,"study");
    const beneficiary = /\b(?:assessments?(?:\s+(?:results?|reports?|scores?|status))?|combined reports?|test results?|learning[ -]style)\s+(?:for|of)\s+(?!me(?:[?.!,]|$)|myself(?:[?.!,]|$))[\p{L}\p{N}]/iu;
    if (beneficiary.test(target) || /\b(?:his|her|their|another student's|someone else's|my friend's)\s+(?:completed\s+)?(?:assessments?|learning[ -]style|combined reports?|test results?)\b/iu.test(q) ||
        /(?<![\p{L}\p{M}])(?!(?:what|how|where|who|when|why|it|that|here|there|pathlynks)'s\b)[\p{L}\p{M}-]+'s\s+(?:completed\s+)?(?:assessments?|learning[ -]style|combined reports?|test results?)\b/iu.test(q)) return {kind:"refuse"};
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
  const all = (key: string) => [...new Set(facts.filter(f => f.source === "student-confirmed" && (f.key === key || (key==="target_country" && f.key==="target-country")))
    .map(f => f.value.trim()).filter(v => /^[\p{L}\p{M}][\p{L}\p{M} &+()'-]{0,79}$/u.test(v)))];
  const get = (key: string) => { const values = all(key); return values.length === 1 ? values[0] : undefined; };
  // 23 Dec: several hobbies are not a contradiction, unlike two goals or two countries.
  if (key==="hobby" && all(key).length>1) return "Your confirmed hobbies are "+all(key).slice(0,-1).join(", ")+" and "+all(key).at(-1)+".";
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
