/**
 * 28 Dec, feature 21: a signed-in student asks for a human counsellor. The shapes of every body, the closed lists (parts, states, moves, languages) and the
 * honest texts (English, Hinglish, Hindi) live here, so the api, the counsellor page and the widget read one source.
 *
 * New file, on purpose: student-api.ts is the chat contract and is already 900 lines; this is a separate feature with its own words. No text here promises
 * a time to answer or an outcome: it says a person will read the request, and what is shared.
 */
import { z } from "zod";

export const HANDOVER_LANGS = ["en", "hi-Latn", "hi"] as const;
export type HandoverLang = (typeof HANDOVER_LANGS)[number];

/** Each part of the draft has a key; the student can remove a part or edit it within its limit. Never assessment scores, phone, email or parent details. */
export const HANDOVER_PART_LIMITS = { question: 400, goal: 200, countries: 120, course: 120, point_1: 160, point_2: 160, point_3: 160 } as const;
export const HANDOVER_PART_KEYS = Object.keys(HANDOVER_PART_LIMITS) as readonly HandoverPartKey[];
export type HandoverPartKey = keyof typeof HANDOVER_PART_LIMITS;
export const HANDOVER_REPLY_MAX = 1500;
export const HANDOVER_KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;

export const HANDOVER_STATUSES = ["sent", "seen", "replied", "closed", "withdrawn"] as const;
export type HandoverStatus = (typeof HANDOVER_STATUSES)[number];
export const HANDOVER_ROLES = ["student", "counsellor"] as const;
export type HandoverRole = (typeof HANDOVER_ROLES)[number];

/** The only legal moves: who may make them and from which states. The store enforces this table; nothing else moves a request. */
export const HANDOVER_MOVES = {
  seen: { by: "counsellor", from: ["sent"] },
  replied: { by: "counsellor", from: ["sent", "seen"] },
  closed: { by: "counsellor", from: ["sent", "seen", "replied"] },
  withdrawn: { by: "student", from: ["sent", "seen"] },
} as const satisfies Record<string, { by: HandoverRole; from: readonly HandoverStatus[] }>;
/** Still waiting for a counsellor's answer (the one-open-request rule and the queue's "unanswered first"). */
export const HANDOVER_OPEN: readonly HandoverStatus[] = ["sent", "seen"];

const partValue = (key: HandoverPartKey) => z.string().trim().min(1).max(HANDOVER_PART_LIMITS[key]);
const partOf = (key: HandoverPartKey) => z.object({ key: z.literal(key), value: partValue(key) }).strict();
/** One part as sent back to the api: a known key and a trimmed text within that key's limit. */
export const HandoverPartSchema = z.discriminatedUnion(
  "key",
  HANDOVER_PART_KEYS.map(partOf) as unknown as [ReturnType<typeof partOf>, ReturnType<typeof partOf>, ...ReturnType<typeof partOf>[]],
);
export type HandoverPart = z.infer<typeof HandoverPartSchema>;

const partsOf = z
  .array(HandoverPartSchema)
  .min(1)
  .max(HANDOVER_PART_KEYS.length)
  .refine((parts) => new Set(parts.map((p) => p.key)).size === parts.length, "a part key may appear once");

/** POST .../handover/requests. The student and the site come from the verified token, never from this body. */
export const HANDOVER_OWNER_RE = /^[0-9a-f]{16}$/;
/** 28 Dec: `owner` is the short opaque tag of the signed-in student that the preview and list answers carry (apps/api handoverOwnerTag). A request made for another tag is refused (409 owner_changed). */
export const HandoverCreateBodySchema = z
  .object({ requestKey: z.string().regex(HANDOVER_KEY_RE), owner: z.string().regex(HANDOVER_OWNER_RE), lang: z.enum(HANDOVER_LANGS).optional(), parts: partsOf })
  .strict();
export type HandoverCreateBody = z.infer<typeof HandoverCreateBodySchema>;
export const HandoverHelpedBodySchema = z.object({ helped: z.boolean() }).strict();
export const HandoverReplyBodySchema = z.object({ text: z.string().trim().min(1).max(HANDOVER_REPLY_MAX) }).strict();
export const HandoverQuerySchema = z.object({ lang: z.enum(HANDOVER_LANGS).optional() }).strict();

/** The words a screen shows. Honest on purpose: a person will read it, nothing is promised about when, and what is shared is named. */
export interface HandoverTexts {
  title: string;
  whatIsShared: string;
  notShared: string;
  editHint: string;
  removeLabel: string;
  confirmLabel: string;
  cancelLabel: string;
  partLabels: Record<HandoverPartKey, string>;
  status: Record<HandoverStatus, string>;
  replyHeading: string;
  helpedAsk: string;
  helpedYes: string;
  helpedNo: string;
  helpedThanks: string;
  withdrawLabel: string;
  notAvailable: string;
  tooManyOpen: string;
  /** 28 Dec: the counsellor list tag for a request that has crisis words in it. */
  urgentLabel: string;
}

export const HANDOVER_TEXTS: Record<HandoverLang, HandoverTexts> = {
  en: {
    title: "Ask a counsellor to read this",
    whatIsShared: "A counsellor from this site will read only what is listed below. You can change or remove any part before you send.",
    notShared: "We do not add your phone number, email, parent details or assessment scores. Please remove any of these that you typed yourself.",
    editHint: "Edit a line or remove it. Nothing is sent until you confirm.",
    removeLabel: "Remove",
    confirmLabel: "Send to a counsellor",
    cancelLabel: "Not now",
    partLabels: { question: "Your question", goal: "Your goal", countries: "Countries", course: "Course or field", point_1: "Point 1", point_2: "Point 2", point_3: "Point 3" },
    status: {
      sent: "Sent. A person will read it. We cannot say when they will reply.",
      seen: "A counsellor has opened your request. We cannot say when they will reply.",
      replied: "A counsellor has replied.",
      closed: "This request is closed.",
      withdrawn: "You took this request back.",
    },
    replyHeading: "The counsellor's reply",
    helpedAsk: "Did this help?",
    helpedYes: "Yes, it helped",
    helpedNo: "No, not really",
    helpedThanks: "Thank you for telling us.",
    withdrawLabel: "Take my request back",
    notAvailable: "Asking a counsellor from here is not available on this site. The links to counsellors stay as they are.",
    tooManyOpen: "You already have a request waiting. Here it is.",
    urgentLabel: "Urgent",
  },
  "hi-Latn": {
    title: "Counsellor se ise padhne ko kahein",
    whatIsShared: "Is site ke counsellor sirf wahi padhenge jo neeche likha hai. Bhejne se pehle aap koi bhi line badal ya hata sakte hain.",
    notShared: "Hum aapka phone number, email, parents ki details ya assessment ke score nahi jodte. Agar aapne khud kuch likha ho, to use hata dein.",
    editHint: "Koi line badlein ya hata dein. Aap confirm karein tab tak kuch nahi bhejta.",
    removeLabel: "Hatayein",
    confirmLabel: "Counsellor ko bhejein",
    cancelLabel: "Abhi nahi",
    partLabels: { question: "Aapka sawal", goal: "Aapka goal", countries: "Desh", course: "Course ya field", point_1: "Baat 1", point_2: "Baat 2", point_3: "Baat 3" },
    status: {
      sent: "Bhej diya. Ek insaan ise padhega. Kab jawab dega, yeh hum nahi bata sakte.",
      seen: "Counsellor ne aapki request khol li hai. Kab jawab dega, yeh hum nahi bata sakte.",
      replied: "Counsellor ne jawab diya hai.",
      closed: "Yeh request band ho gayi hai.",
      withdrawn: "Aapne yeh request wapas le li.",
    },
    replyHeading: "Counsellor ka jawab",
    helpedAsk: "Kya isse madad mili?",
    helpedYes: "Haan, madad mili",
    helpedNo: "Nahi, zyada nahi",
    helpedThanks: "Batane ke liye shukriya.",
    withdrawLabel: "Meri request wapas lein",
    notAvailable: "Yahan se counsellor ko request bhejna is site par abhi available nahi hai. Counsellor ke links pehle jaise hi rahenge.",
    tooManyOpen: "Aapki ek request pehle se intezaar mein hai. Yeh rahi.",
    urgentLabel: "Zaroori",
  },
  hi: {
    title: "काउंसलर से इसे पढ़ने को कहें",
    whatIsShared: "इस साइट के काउंसलर सिर्फ वही पढ़ेंगे जो नीचे लिखा है। भेजने से पहले आप कोई भी लाइन बदल या हटा सकते हैं।",
    notShared: "हम आपका फोन नंबर, ईमेल, माता-पिता की जानकारी या असेसमेंट के स्कोर नहीं जोड़ते। अगर आपने खुद कुछ लिखा हो, तो उसे हटा दें।",
    editHint: "कोई लाइन बदलें या हटा दें। आप पक्का करें, उससे पहले कुछ नहीं भेजा जाता।",
    removeLabel: "हटाएँ",
    confirmLabel: "काउंसलर को भेजें",
    cancelLabel: "अभी नहीं",
    partLabels: { question: "आपका सवाल", goal: "आपका लक्ष्य", countries: "देश", course: "कोर्स या क्षेत्र", point_1: "बात 1", point_2: "बात 2", point_3: "बात 3" },
    status: {
      sent: "भेज दिया। एक व्यक्ति इसे पढ़ेगा। वे कब जवाब देंगे, यह हम नहीं बता सकते।",
      seen: "काउंसलर ने आपकी रिक्वेस्ट खोल ली है। वे कब जवाब देंगे, यह हम नहीं बता सकते।",
      replied: "काउंसलर ने जवाब दिया है।",
      closed: "यह रिक्वेस्ट बंद हो गई है।",
      withdrawn: "आपने यह रिक्वेस्ट वापस ले ली।",
    },
    replyHeading: "काउंसलर का जवाब",
    helpedAsk: "क्या इससे मदद मिली?",
    helpedYes: "हाँ, मदद मिली",
    helpedNo: "नहीं, ज़्यादा नहीं",
    helpedThanks: "बताने के लिए शुक्रिया।",
    withdrawLabel: "मेरी रिक्वेस्ट वापस लें",
    notAvailable: "यहाँ से काउंसलर को रिक्वेस्ट भेजना इस साइट पर अभी उपलब्ध नहीं है। काउंसलर के लिंक पहले जैसे ही रहेंगे।",
    tooManyOpen: "आपकी एक रिक्वेस्ट पहले से इंतज़ार में है। यह रही।",
    urgentLabel: "ज़रूरी",
  },
};

export function handoverTexts(lang: string | undefined): HandoverTexts {
  return HANDOVER_TEXTS[(HANDOVER_LANGS as readonly string[]).includes(lang ?? "") ? (lang as HandoverLang) : "en"];
}
