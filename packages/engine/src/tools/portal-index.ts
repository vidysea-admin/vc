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
type Plan =
  | { kind: "open"; page: CatalogTool }
  | { kind: "read"; tool: Reader }
  | { kind: "preferences"; subject: boolean }
  | { kind: "refuse" };

export function portalPlan(tenant: string, text: string): Plan | undefined {
  if (tenant !== "pathlynks-preprod" && tenant !== "vidysea-dev") return;
  const q = text.normalize("NFC").trim().replace(/’/g, "'");
  const intent = classifyIntent(q);
  if (intent === "data_erasure") return;
  const readers = PORTAL_READERS[tenant];
  if (isOpenCommand(q)) {
    const page = pageToOpen(q, tenant);
    if (page && page.auth === "signed-in" && page.widgetMounted !== false &&
        readers.some(tool => pageForDataTool(tool, tenant)?.id === page.id)) return {kind:"open", page};
  }
  if (/^(?:what(?:'s| is)|show(?: me)?|tell me)\s+my\s+(?:saved\s+)?career goal(?:,?\s+and\s+(?:which subject did i say i want to study|my (?:saved )?subject))?[?.!]*$/i.test(q) ||
      /^(?:what|which) career goal did i save[?.!]*$/i.test(q)) {
    return {kind:"preferences", subject: /\bsubject\b/i.test(q)};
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
export function readConfirmedGoal(facts: readonly {key:string;value:string;source:string}[], subject: boolean): string {
  const get = (key: string) => {
    const values = new Set(facts.filter(f => f.source === "student-confirmed" && f.key === key)
      .map(f => f.value.trim()).filter(v => /^[\p{L}\p{M}][\p{L}\p{M} &+()'-]{0,79}$/u.test(v)));
    return values.size === 1 ? [...values][0] : undefined;
  };
  const goal = get("career_goal");
  const field = subject ? get("intended_major") : undefined;
  const first = goal ? "Your confirmed career goal is " + goal + "." : "I don’t have a confirmed career goal for you yet.";
  return first + (!subject ? "" : field ? " Your chosen subject is " + field + "." : " I don’t have a confirmed subject for you yet.");
}
