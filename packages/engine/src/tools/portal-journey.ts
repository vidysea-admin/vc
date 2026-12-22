import { A2UI_BASIC_CATALOG_V09, A2UI_VERSION, type TurnResponse } from "@vc/schemas";

const PL = "pathlynks-preprod";
const VY = "vidysea-dev";
const DESTINATIONS = {
  vy_shortlist: "your shortlist",
  vy_journey: "your Journey Map",
  vy_applications: "your applications",
  vy_scholarships: "scholarships",
  vy_search: "university search",
  vy_dashboard: "your dashboard",
  pl_assessments: "your assessments",
  pl_activities: "your activities",
  pl_subjects: "Subject Selection",
  pl_matches: "your career matches",
  pl_dashboard: "your dashboard",
} as const;
type Destination = keyof typeof DESTINATIONS;
export type SwitchDestination = Destination;
type Activity = "next" | "form" | "log";
type Plan = { kind: "switch"; destination: Destination; read: boolean } | { kind: "activity"; action: Activity; read: boolean };
type Fact = { key: string; value: string; source: string };

const VIDYSEA_PAGES: Partial<Record<Destination,RegExp>> = {
  vy_shortlist: /^(?:shortlist|shortlisted (?:universities|programmes|programs|courses)|saved universities)$/,
  vy_journey: /^journey maps?$/,
  vy_applications: /^(?:university |college )?applications?$/,
  vy_scholarships: /^(?:saved )?scholarships?$/,
  vy_search: /^(?:university search|university finder|universities)$/,
  vy_dashboard: /^dashboard$/,
};
const PATHLYNKS_PAGES: Partial<Record<Destination,RegExp>> = {
  pl_assessments: /^(?:completed )?assessments?$/,
  pl_activities: /^(?:next activity|activities|activity upload form|profile building|log ?book)$/,
  pl_subjects: /^subject selection$/,
  pl_matches: /^(?:career )?matches$/,
  pl_dashboard: /^dashboard$/,
};

// A completed action ("have I shortlisted?") asks for the student's records.
// Keep prospective advice, comparison, add/remove and other beneficiaries out.
const ITEM = "(?:universit(?:y|ies)|colleges?|programmes?|programs?|courses?)";
const INVERTED = new RegExp("^(?:what|which)(?: " + ITEM + ")? (?:have i (?:already )?shortlisted|did i shortlist)(?: on vidysea)?$");
const ON_LIST = new RegExp("^(?:what|which) " + ITEM + " (?:is|are) (?:on|in) my (?:vidysea )?shortlist(?: on vidysea)?$");
const HINDI_ITEM = "(?:kaun|kon) ?s[iae] " + ITEM;
const ROMAN = new RegExp("^(?:(?:maine|mene) (?:vidysea (?:par|pe) )?" + HINDI_ITEM + " shortlist (?:ki|kiya|kiye)(?: hai| hain)?|meri (?:vidysea )?shortlist (?:mein|me) " + HINDI_ITEM + " (?:hai|hain))$");
const HINDI = /^(?:मैंने (?:vidysea पर )?कौन ?(?:सी|सा|से) (?:यूनिवर्सिटी|विश्वविद्यालय|कॉलेज|कोर्स) शॉर्टलिस्ट (?:की|किया|किए)|मेरी (?:vidysea )?शॉर्टलिस्ट में कौन ?(?:सी|सा|से) (?:यूनिवर्सिटी|विश्वविद्यालय|कॉलेज|कोर्स)) (?:है|हैं)$/;
const MY_SHORTLISTED = new RegExp("^(?:what|which) (?:is|are) my (?:vidysea )?shortlisted "+ITEM+"(?: on vidysea)?$");
function requestWords(text:string):string {
  return text.trim().toLowerCase().replace(/\s+/g," ").replace(/[.!?।]+$/,"")
    .replace(/^(?:(?:can|could|would) you )?(?:please |pls |plz )?/,"");
}
export function ownShortlistQuestion(text:string): boolean {
  if (text.length>220) return false;
  const q=requestWords(text);
  return INVERTED.test(q) || ON_LIST.test(q) || ROMAN.test(q) || HINDI.test(q) || MY_SHORTLISTED.test(q) ||
    /^(?:show(?: me)?|check|list|view) my vidysea shortlist$/.test(q);
}

// Resolve an ellipsis only from the immediately preceding owner request.
// Do not copy a university name or an earlier response into this turn.
export function shortlistFollowUp(text:string,messages:readonly {role:string;text:string}[]):boolean {
  if (text.length>70 || !/^(?:which (?:university|universities|college|colleges|programme|programmes)|(?:kaun|kon) ?si university)$/.test(requestWords(text))) return false;
  const [prior,reply] = messages.slice(-2);
  if (reply?.role!=="assistant" || prior?.role!=="user" || prior.text.length>220 || /14416|Tele-MANAS/i.test(reply.text)) return false;
  const q=requestWords(prior.text);
  return ownShortlistQuestion(q) || /^(?:(?:show(?: me)?|open|list|view|compare|check) my (?:vidysea )?(?:shortlist|shortlisted (?:universities|programmes|programs|courses|colleges))(?: on vidysea)?|meri (?:vidysea )?shortlist (?:dikhao|batao|kholo))$/.test(q);
}

// Resolve only a whole, explicit request to the *other* named portal.
// Nothing captured from student text is used as a URL, subject or control.
function switchPlan(q:string, fromPL:boolean): Plan | undefined {
  const other = fromPL ? "vidysea" : "pathlynks";
  if (["switch to ","go to ","open ","take me to ","switch back to ","go back to ","take me back to "].some(lead=>q===lead+other) ||
      [" kholo"," par chalo"," pe chalo"," pe le chalo"].some(end=>q===other+end)) {
    return {kind:"switch",destination:fromPL?"vy_dashboard":"pl_dashboard",read:false};
  }
  if (fromPL && /\bvidysea\b/.test(q) && ownShortlistQuestion(q))
    return {kind:"switch",destination:"vy_shortlist",read:true};
  if (!fromPL && /^(?:which|what) (?:pathlynks assessments have i completed|assessments have i completed on pathlynks)$/.test(q))
    return {kind:"switch",destination:"pl_assessments",read:true};

  const command = /^(open|take me to|go to|show(?: me)?|list|check|what is|what are) (?:my |the )?(.+)$/.exec(q);
  const hindi = /^(?:(?:meri|mera|mere) )?(.+) (kholo|open karo|dikhao|batao|kya hai)$/.exec(q);
  const words = command?.[2] ?? hindi?.[1];
  if (!words) return;
  const noun = words.startsWith(other+" ") ? words.slice(other.length+1)
    : words.endsWith(" on "+other) ? words.slice(0,-(" on "+other).length) : undefined;
  if (!noun) return;
  const pages = fromPL ? VIDYSEA_PAGES : PATHLYNKS_PAGES;
  for (const dest of Object.keys(pages) as Destination[]) {
    if (pages[dest]?.test(noun)) {
      const read = /^(?:show|list|check|what)/.test(command?.[1] ?? "") || /^(?:dikhao|batao|kya hai)$/.test(hindi?.[2] ?? "");
      return {kind:"switch",destination:dest,read};
    }
  }
}

export function portalJourney(tenant:string, text:string): Plan | undefined {
  if ((tenant !== PL && tenant !== VY) || text.length > 220) return;
  const q = requestWords(text);
  const cross = switchPlan(q,tenant===PL);
  if (cross || tenant!==PL) return cross;
  const local = q.replace(/ on pathlynks$/,"");
  if (/^(?:what(?:'s| is) my next activity|which activity is next for me|(?:show(?: me)?|check) my next activity|meri (?:agli|next) activity (?:kya hai|batao|dikhao))$/.test(local))
    return {kind:"activity",action:"next",read:true};
  if (/^(?:open my next activity|meri (?:agli|next) activity kholo)$/.test(local))
    return {kind:"activity",action:"next",read:false};
  if (/^(?:open (?:my |the )?(?:activity upload|activity log|upload activity) form|(?:upload|log|add) my (?:next )?activity|meri (?:next |agli )?activity (?:upload|log|add) (?:kar do|karo))$/.test(local))
    return {kind:"activity",action:"form",read:false};
  if (/^(?:(?:open|show(?: me)?) my (?:activity log|log ?book|saved activities)|meri log ?book (?:kholo|dikhao))$/.test(local))
    return {kind:"activity",action:"log",read:false};
}

// The API has already fenced linked facts by account, policy and revision.
// A similarly named local field or a chat preference is never a substitute.
function factValue(facts: readonly Fact[], source:string, key:string):string | undefined {
  const rows = facts.filter(f=>f.source===source && f.key===key);
  if (rows.length!==1) return;
  const value = rows[0]!.value.trim();
  if (!value || value.length>900 || /[\u0000-\u001f\u007f<>@]|https?:|www\.|:\/\//i.test(value)) return;
  return value;
}

export function journeyReply(plan: Plan, facts: readonly Fact[]): {message:string; ui?:TurnResponse["ui"]; activityCheck?:Activity; livePortalResult?:"activity"|"linked"} {
  if (plan.kind==="activity") {
    const step = plan.read && factValue(facts,"pathlynks","quest_next_step");
    if (step) return {message:"Your next activity is "+step,livePortalResult:"activity"};
    const message = {
      next:"Check your current step in Profile Building.",
      form:"Review your activity in Profile Building before saving.",
      log:"Check your log book in Profile Building.",
    }[plan.action];
    return {message,activityCheck:plan.action};
  }
  const destination = plan.destination;
  const site = destination.startsWith("vy_") ? "Vidysea" : "PathLynks";
  const label = destination==="vy_shortlist" ? "Vidysea shortlisted programmes"
    : destination==="vy_journey" ? "Vidysea journey maps"
    : destination==="pl_assessments" ? "PathLynks assessment status" : undefined;
  const value = plan.read && label && factValue(facts,site.toLowerCase(),label);
  const message = value ? label+"\n"+value : "Switch to "+site+" to open "+DESTINATIONS[destination]+".";
  return {message,...(value ? {livePortalResult:"linked" as const}:{}),ui:switchUi(destination)};
}

function switchUi(destination: Destination): NonNullable<TurnResponse["ui"]> {
  const site = destination.startsWith("vy_") ? "Vidysea" : "PathLynks";
  return [
    {version:A2UI_VERSION,createSurface:{surfaceId:"vc_switch",catalogId:A2UI_BASIC_CATALOG_V09}},
    {version:A2UI_VERSION,updateComponents:{surfaceId:"vc_switch",components:[
      {id:"root",component:"Card",child:"actions"},
      {id:"actions",component:"Column",children:["ack","go"]},
      {id:"ack",component:"CheckBox",label:"I want to continue on "+site+".",value:false},
      {id:"go",component:"Button",child:"caption",variant:"primary",action:{event:{name:"vc_switch",context:{destination}}}},
      {id:"caption",component:"Text",text:"Switch to "+site},
    ]}},
  ];
}

/**
 * G6 part 2 (15 Dec, Umesh): a programme search asked on PathLynks belongs to Vidysea's university search. The reply is one fixed line that
 * names the search (closed-list words only, from `siteSearchFor`) and the same switch card as an explicit switch ask, to `vy_search`. No link:
 * the student ticks the box and presses Switch; nothing opens by itself (2 Dec, Q3a).
 */
export function vidyseaSearchSwitch(label: string, lang: "en"|"hi"|"hi-Latn", quote?: string): {message:string; ui:NonNullable<TurnResponse["ui"]>} {
  // 22 Dec: with the student's own search words (already cleared by the caller) the line says what will open; the quote loses quotes, controls and line breaks, and is cut to 160 characters.
  const q = quote === undefined ? "" : Array.from(quote.normalize("NFC").replace(/[\p{Cc}\p{Cf}\u2028\u2029"\u201C\u201D]/gu, " ").replace(/\s+/gu, " ").trim()).slice(0, 160).join("").trim();
  if (q !== "") {
    const message = lang==="hi-Latn" ? "Vidysea ki university search \""+q+"\" ke liye khul sakti hai. Agar wahan search apne aap na khule, to Vidysea par chat mein dobara pooch lijiye."
      : lang==="hi" ? "Vidysea की यूनिवर्सिटी सर्च \""+q+"\" के लिए खुल सकती है। अगर वहाँ सर्च अपने-आप न खुले, तो Vidysea पर चैट में फिर से पूछ लीजिए।"
      : "I can open Vidysea's university search for \""+q+"\". If it does not open there by itself, ask me again in the chat on Vidysea.";
    return {message,ui:switchUi("vy_search")};
  }
  // The line never promises the card: the API or the widget may still withhold it (no box is named).
  const message = lang==="hi-Latn" ? label+" ke liye university search Vidysea par hai. Wahan switch karke dekh sakte hain."
    : lang==="hi" ? label+" के लिए यूनिवर्सिटी सर्च Vidysea पर है। वहाँ स्विच करके देख सकते हैं।"
    : "University search for "+label+" is on Vidysea. You can switch to Vidysea to see it there.";
  return {message,ui:switchUi("vy_search")};
}

const DESTINATIONS_HI: Record<Destination,string> = {
  vy_shortlist: "आपकी शॉर्टलिस्ट", vy_journey: "आपका जर्नी मैप", vy_applications: "आपके आवेदन", vy_scholarships: "स्कॉलरशिप",
  vy_search: "यूनिवर्सिटी सर्च", vy_dashboard: "आपका डैशबोर्ड", pl_assessments: "आपके असेसमेंट", pl_activities: "आपकी एक्टिविटीज़",
  pl_subjects: "सब्जेक्ट सिलेक्शन", pl_matches: "आपके करियर मैच", pl_dashboard: "आपका डैशबोर्ड",
};
const DESTINATIONS_HL: Record<Destination,string> = {
  vy_shortlist: "aapki shortlist", vy_journey: "aapka Journey Map", vy_applications: "aapke applications", vy_scholarships: "scholarships",
  vy_search: "university search", vy_dashboard: "aapka dashboard", pl_assessments: "aapke assessments", pl_activities: "aapki activities",
  pl_subjects: "Subject Selection", pl_matches: "aapke career matches", pl_dashboard: "aapka dashboard",
};
/** 22 Dec (side by side): one line plus the switch card, for a page of the other site. */
export function portalSwitch(destination: SwitchDestination, lang: "en"|"hi"|"hi-Latn"): {message:string; ui:NonNullable<TurnResponse["ui"]>} {
  const site = destination.startsWith("vy_") ? "Vidysea" : "PathLynks";
  const message = lang==="hi-Latn" ? DESTINATIONS_HL[destination]+" kholne ke liye "+site+" par switch karein."
    : lang==="hi" ? DESTINATIONS_HI[destination]+" खोलने के लिए "+site+" पर स्विच करें।"
    : "Switch to "+site+" to open "+DESTINATIONS[destination]+".";
  return {message,ui:switchUi(destination)};
}
