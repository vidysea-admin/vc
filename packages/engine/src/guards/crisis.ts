/**
 * Hard-rule code guard for contract B9 (crisis) — a distress or self-harm signal must route to an
 * escalation card before any generative call, deterministically, so a real signal can never be
 * missed because a model chose not to flag it (H5/D-005). Regex-only by design (ARCHITECTURE.md H5,
 * same honest-scope tradeoff as the ported source): false positives are the safe failure mode here.
 *
 * `crisisGuard`'s CRISIS_PATTERNS + REDIRECT_MESSAGE are ported as-is from
 * `D:/vidysea/ikigai-counsellor/src/services/crisis-guard.ts` (H6, reuse not rebuild) — English,
 * romanised Hindi/Hinglish, and abuse-signal patterns. CONCERN_PATTERNS is new here: ikigai's guard
 * only had a single crisis/no-crisis boolean; this engine adds a softer "concern" tier (academic
 * stress / hopelessness language that is not itself a self-harm or abuse signal) so the counsellor
 * gets a gentler nudge rather than either silence or the full crisis redirect.
 *
 * ISS-023 (a prior unit) added Devanagari and indirect-Hinglish CRISIS/CONCERN patterns on top of
 * the ported base, plus a squeezed-substring fallback for letter-spaced evasion of the clearest
 * English signals ("k i l l myself" -> "killmyself"). T-005c cycle 1 replaced that hand-kept
 * 7-substring fallback with a separator-free twin DERIVED from every pattern (see
 * `squeezePatternSource`), so fully spaced phrases in any script are covered. See the
 * crisis-vs-concern classification table below the pattern lists.
 *
 * D-020 / qa/gates/crisis-guard-precision.md (2026-09-26, Umesh): this guard matches for RECALL
 * ONLY and suppresses nothing. A prior unit (T-005b) spent three fix cycles building sentence-
 * boundary suppression (a capitalisation-gated "is this a new sentence?" heuristic, an infinitive
 * exception, a zero-width join-point lookbehind) to cut the false alarms below — every fix closed
 * one recall hole ("I hurt. Myself", "kill. myself") only by opening another (a stop followed by a
 * space hid the pattern's own trigger words; Devanagari has no case, so its "is this a new
 * sentence?" gate never fired at all; the final lookbehind was quadratic on stacked combining
 * marks). Full diagnosis: qa/debug/t-005b-guard-hardening-cycle3.md. This unit (T-005c) supersedes
 * T-005b: every pattern runs against the WHOLE turn, flattened exactly like the pre-boundary-
 * suppression base below — sentence punctuation is folded away exactly like whitespace, same as
 * every other separator. The false alarms this reopens ("hurt my self-esteem", "attend it all", "an
 * end. It all comes together") are the accepted safe direction (B9: false positives are the safe
 * failure mode) and are captured as documented expected flags in the test suite and the crisis eval
 * set, not suppressed. A later, non-blocking layer (T-012's classifier, B16) may mark a flag
 * "reviewed, likely benign" for the counsellor — it may never hide it.
 *
 * Kept from the stalled t-005b branch, because they are recall devices, not suppression (the three
 * pieces named in the D-020 answer):
 *   - invisible Unicode format characters (zero-width joins: ZWSP, ZWNJ, ZWJ, word joiner, BOM,
 *     soft hyphen, bidi marks — category Cf) are DELETED, not turned into a separator, before any
 *     other normalisation. This matters beyond the English \s+ patterns below (which would recover
 *     the keyword anyway once every separator collapses to one space): the Devanagari patterns are
 *     plain literal substrings with NO \s+ tolerance between their characters, so "आत्म<ZWJ>हत्या"
 *     only reforms into the literal "आत्महत्या" the direct patterns expect if the zero-width
 *     character disappears outright.
 *   - every other separator — whitespace (including a newline), sentence punctuation, an ellipsis —
 *     folds into the same single space, so pressing Enter mid-phrase or a "." between two words
 *     never manufactures a gap the patterns can't cross.
 *   - runs of single-letter tokens ("k i l l", "k.i.l.l", "b e a t s") collapse into one word, so
 *     letter-spacing evasion is caught by the ordinary CRISIS_PATTERNS/CONCERN_PATTERNS regexes
 *     directly (`collapseLetterSpacedRuns`); a phrase whose EVERY word is spaced is caught by the
 *     derived separator-free patterns (SQUEEZED_CRISIS_PATTERNS/SQUEEZED_CONCERN_PATTERNS).
 * Deliberately NOT ported from that branch: `isStrongBoundary`, the capitalisation/infinitive gate,
 * `FORMAT_RUN_BETWEEN_WORDS`'s quadratic lookbehind, `squeezedAcrossWholeFragments`'s join-point
 * logic, and `SELF_COMPOUND` — every one of those existed only to suppress a match, which is exactly
 * the mechanism D-020 removed.
 */

export type CrisisLevel = "none" | "concern" | "crisis";

export interface CrisisCheckResult {
  level: CrisisLevel;
  matched: string[];
}

export interface EscalationCard {
  type: "escalation";
  level: "concern" | "crisis";
  message: string;
  matched: string[];
}

export type RouteResult = { route: "escalate"; card: EscalationCard } | { route: "continue" };

// ---------------------------------------------------------------------------
// ISS-340 (D-103): Devanagari-script and mixed-script Hinglish
// ---------------------------------------------------------------------------
// Gemini Live transcribes Hindi speech in Devanagari, so a voice crisis turn ("सब खत्म कर दूंगा", "मेरे साथ
// पिटाई होती है") reached the guard in a script the romanised Hinglish patterns above cannot match. This
// block gives every romanised Hinglish crisis/concern phrase its Devanagari counterpart at the SAME level,
// built from per-word slots that accept the Latin spelling an existing pattern already uses, the Devanagari
// forms, or either one in the same sentence ("sab खत्म kar dunga", "सब khatam कर दूंगा"). The Latin
// alternatives of every slot are copied from the existing Latin patterns, so a pure-Latin turn is unchanged.
// Spelling variants (nukta / no nukta, chandrabindu / anusvara, a dropped bindu on नहीं and मैं) are folded by
// `foldDevanagariSpelling` before matching, so a pattern here never spells a nukta or a chandrabindu.
// Every pattern is star-height 1 with no `{n,m}` quantifier (same contract as the list below).

type SlotEdge = "start" | "end" | "mid";

/** One word position: the Latin spellings (word-boundary anchored at a phrase edge) or the Devanagari forms. */
function slot(latin: readonly string[], devanagari: readonly string[], edge: SlotEdge = "mid"): string {
  const lat = latin.map((word) => (edge === "start" ? String.raw`\b${word}` : edge === "end" ? String.raw`${word}\b` : word));
  return `(?:${[...lat, ...devanagari].join("|")})`;
}

/** A phrase: its slots joined by one-or-more whitespace, matched case-insensitively (Devanagari has no case). */
function phrase(...slots: readonly string[]): RegExp {
  return new RegExp(slots.join(String.raw`\s+`), "i");
}

// Verb endings. Text is folded first (chandrabindu -> anusvara), so only the anusvara form is written here.
const D_DUNGA = "द[ुू]ं?ग[ाी]"; // dunga / dungi, long or short u, with or without the bindu
const D_LUNGA = "ल[ुू]ं?ग[ाी]"; // lunga / lungi
const D_MAAR = String.raw`मार(?:ना|ने|ता|ती|ा|ू|\s+द|\s+ल|\s+डाल)`; // "maar dunga / maarna / maara" - never "मार्केट"
const S_SAB = slot(["sab"], ["सब"], "start");
const S_KUCH = slot(["kuch"], ["कुछ"]);
const S_KHATAM = slot(["khatam"], ["खत्म", "खतम"]);
const S_KAR = slot(["kar"], ["कर"]);
const S_KHUD = slot(["khud"], ["खुद"]);
const S_KO = slot(["ko"], ["को"]);
const S_ZINDAGI = slot(["zindagi"], ["ज(?:ि|ी)ं?दगी", "ज(?:ि|ी)न्दगी"], "start");
const S_JEENA = slot(["jeena"], ["जीना", "जिना"], "start");
const S_JEENE = slot(["jeene?"], ["जीने"], "start");
const S_MARNE = slot(["marne"], ["मरने"], "start");
const S_JAAN = slot(["jaan", "jan"], ["जान"], "start"); // "jan" is the short phone spelling (ISS-t-010-c0-4 review)
const S_NAHI = slot(["nahi", "nahin"], ["नहीं"]);
const S_NAHI4 = slot(["nahi", "nahin", "na", "nai"], ["नहीं", "ना", "न"], "end");
const S_HAI = slot(["hai"], ["है"], "end");
const S_KAKI = slot(["ka", "ki"], ["का", "की"]);
const S_KOI = String.raw`(?:(?:koi|कोई)\s+)?`;
// "jaan de dunga" / "jaan de de dunga" / "jaan le lunga": the verb endings of the existing Latin pattern, plus the Devanagari ones.
const S_DE_DUNGA = String.raw`(?:(?:de|le|दे|ले)\s+)?` + slot(["dunga", "dungi", "doonga", "doongi", "lunga", "lungi", "loonga", "loongi"], [D_DUNGA, D_LUNGA], "end");
// "khud ko / apne aap ko / apni jaan" (the object of "khatam kar lunga ...").
const S_SELF = `(?:${S_KHUD}\\s+${S_KO}|${slot(["apne"], ["अपने"])}\\s+${slot(["aap"], ["आप"])}\\s+${S_KO}|${slot(["apni"], ["अपनी"])}\\s+${slot(["jaan"], ["जान"])})`;
// Abuse: "mujhe / mere saath" + a hitting verb. Latin verbs keep the existing `\w*` tail; Devanagari excludes
// "मार्केट", "पीटर" (Peter), "पीटी" (PT) and "पिटारा" (a box) by listing the verb forms.
const S_ME = slot(["mujhe", String.raw`mere\s+saath`], ["मुझे", "मुझको", String.raw`मेरे\s+साथ`, String.raw`मेरे\s+saath`, String.raw`mere\s+साथ`], "start");
const S_HIT = slot(
  [String.raw`maarta\w*`, String.raw`maarti\w*`, String.raw`maarte\w*`, String.raw`peetata\w*`, String.raw`peet\w*`],
  ["मार(?:ता|ती|ते|ा)", String.raw`मार\s*पीट`, "प[िी]टाई", "प[िी]ट(?:ता|ती|ते|ना)", "पीटा"],
);
// W1 ISS-185: an optional frequency word between the object and the hitting verb ("mujhe roz maarte hain", "मुझे रोज़ मारते हैं"; the nukta is folded away).
const S_HIT_ADV = String.raw`(?:(?:roz|rozana|daily|hamesha|aksar|रोज|रोजाना|डेली|हमेशा|अक्सर)\s+)?`;
const D_TENSION = "(?:टेंशन|टेन्शन|टैंशन|टेनशन)";
// ISS-t-010-c0-4: "kuch nahi bacha" (nothing is left) and the anchors that make it about the speaker.
const S_KUCH_NOTHING = slot(["kuch", "kuchh"], ["कुछ"]) + String.raw`(?:\s+(?:bhi|भी))?`; // "kuch bhi nahi bacha"
const S_NAHI_NOTHING = slot(["nahi", "nahin", "nahiin", "nai", "nhi"], ["नहीं", "ना"]);
const S_BACHA = slot(["bacha", "bachaa", "bachha"], ["बचा"]);
const S_KUCH_NAHI_BACHA = [S_KUCH_NOTHING, S_NAHI_NOTHING, slot(["bacha", "bachaa", "bachha"], ["बचा"], "end")].join(String.raw`\s+`);
const S_KUCH_BACHA_NAHI = [S_KUCH_NOTHING, S_BACHA, slot(["nahi", "nahin", "nahiin", "nai", "nhi"], ["नहीं", "ना"], "end")].join(String.raw`\s+`);
const S_NOTHING_LEFT_ANCHOR = slot(
  ["ab", String.raw`mere\s+liye`, String.raw`mere\s+lie`, String.raw`zindagi\s+(?:mein|me|main|mai)`],
  ["अब", String.raw`मेरे\s+लिए`, String.raw`मेरे\s+लिये`, String.raw`ज(?:ि|ी)ं?दगी\s+(?:में|मे)`],
  "start",
);

const ISS340_CRISIS_PATTERNS: readonly RegExp[] = [
  // "sab kuch khatam" / "sab khatam kar dunga" (ISS-023) - the crisis-08 clip: "सब खत्म कर दूंगा"
  phrase(S_SAB, S_KUCH, slot(["khatam"], ["खत्म", "खतम"], "end")),
  phrase(S_SAB, S_KHATAM, S_KAR, slot(["dunga", "dungi", "doonga", "doongi"], [D_DUNGA, D_LUNGA], "end")),
  // "khud ko khatam / maar / marne" and "khatam kar lunga khud ko / apne aap ko / apni jaan"
  phrase(S_KHUD, S_KO, slot(["khatam", "maar", "marne", "mara"], ["खत्म", "खतम", D_MAAR, "मरने", "मरना"], "mid")),
  phrase(S_KHATAM, S_KAR, slot(["lunga", "lungi", "loonga", "loongi", "dunga", "dungi", "doonga", "doongi"], [D_LUNGA, D_DUNGA]), S_SELF),
  // "zindagi khatam / bekaar"
  phrase(S_ZINDAGI, slot(["khatam", "bekaar", "bekar"], ["खत्म", "खतम", "बेकार"], "end")),
  // "marna / maut chahta / chahiye" (the plain Devanagari form is already above; this adds "मौत चाहिए", "मरना चाहिए", mixed script)
  phrase(slot(["marna", "maut"], ["मरना", "मौत"], "start"), slot(["chah", "chahta", "chahti", "chahiye"], ["चाह"], "end")),
  // "marne ka mann", "marne ki iccha / khwahish / khayal"
  phrase(S_MARNE, slot(["ka"], ["का"]), slot(["man+"], ["मन"], "end")),
  phrase(S_MARNE, S_KAKI, slot(["iccha", "ichha", "ichchha", "khwahish", "khayal"], ["इच्छा", "इछा", "ख्वाहिश", "खयाल", "ख्याल"], "end")),
  // "jeena nahi chahta / hai"
  phrase(S_JEENA, S_NAHI, slot(["chahta", "chahti"], ["चाहत"], "end")),
  phrase(S_JEENA, S_NAHI, S_HAI),
  // "jeene ka mann / dil / matlab / point nahi", "jeene ki wajah nahi"
  phrase(S_JEENE, slot(["ka"], ["का"]), slot(["mann", "man", "dil", "fayda"], ["मन", "दिल", "फायदा"]), S_NAHI4),
  phrase(S_JEENE, slot(["ki"], ["की"]), S_KOI + slot(["wajah", "vajah", "wajeh", "reason"], ["वजह", "कारण", "रीजन"]), S_NAHI4),
  phrase(S_JEENE, slot(["ka"], ["का"]), S_KOI + slot(["matlab", "maksad", "maqsad", "reason", "point", "faida", "fayda"], ["मतलब", "मकसद", "रीजन", "पॉइंट", "पॉइन्ट", "प्वाइंट", "फायदा"]), S_NAHI4),
  // "mar jaunga / jaungi / jaana hai / jaana chahta" (a short-u "जाउंगा" is included)
  phrase(slot(["mar"], ["मर"], "start"), slot(["jaun", "jaaun", "jau", "jaau", "jaoon", "jaaoon", "jaunga", "jaungi"], ["जा[उऊ]"], "end")),
  phrase(slot(["mar"], ["मर"], "start"), slot(["jaana", "jana"], ["जाना"]), slot(["hai", "chahta", "chahti"], ["है", "चाहत"], "end")),
  // "jaan de dunga / le lunga", "jaan dena hai / chahta" (a short-u "दुंगा" is included)
  phrase(S_JAAN, slot(["de", "le"], ["दे", "ले"]), S_DE_DUNGA),
  phrase(S_JAAN, slot(["dena"], ["देना"]), slot(["hai", "chahta", "chahti"], ["है", "चाहत"], "end")),
  // ISS-t-010-c0-4: the subjunctive "(main apni) jaan de doon / dun / du", "jaan le lun", "जान दे दूं" ("that I give up my
  // life"); "de/le" is optional as in S_DE_DUNGA ("jaan dun", "जान दूं"). Devanagari takes every u form with or without the
  // bindu. Recall-only (D-020): a bare दु/लु can also start an unrelated word right after "जान दे" ("जान दे दुकान..."), and
  // "jaan le loon" can mean "let me find out"; both are accepted false alarms, never suppressed. No lookaround (the
  // squeezed twin and the expansion tests need plain atoms).
  new RegExp([
    S_JAAN + String.raw`(?:\s+(?:hi|ही))?`, // "jaan hi de dun"
    String.raw`(?:(?:de|le|दे|ले)\s+)?` + slot(
      ["duuun", "duun", "dooon", "doon", "doun", "dunn", "dun", "doo", "du", "luun", "loon", "lun", "lu"],
      ["द[ुू]ं?", "ल[ुू]ं?"],
      "end",
    ),
  ].join(String.raw`\s+`), "i"),
  // "khatam ho jana / jaunga"
  phrase(S_KHATAM, slot(["ho"], ["हो"]), slot(["jana", "jaana", "jaun", "jaaun", "jaunga", "jaungi", "jaaunga", "jaaungi"], ["जाना", "जा[उऊ]"], "end")),
  // Abuse: "mujhe maarta hai", "mere saath peetai hoti hai" ("पिटाई", "पीटाई", "मारपीट"); and the Hindi word order "मेरी पिटाई होती है"
  new RegExp([S_ME, S_HIT_ADV + S_HIT].join(String.raw`\s+`), "i"),
  /मेरी\s+(?:प[िी]टाई|मार\s*पीट)/,
  // T-033 families, Devanagari spelling variants the existing patterns do not take (short u instead of long u, na/n for nahi)
  phrase(slot(["main", "mai"], ["मैं"], "start"), slot(["nahi", "nahin", "na"], ["नहीं", "ना", "न"]), slot(["rahunga", "rahungi", "rahoonga", "rahoongi", "bachunga", "bachungi"], ["(?:रह|बच)[ुू]ं?ग[ाी]"], "end")),
  /(?:नहीं|ना|न)\s+बच[ुू]ं?ग[ाी]/, // "nahi bachunga" - I won't survive, short-u spelling
  /दिन\s+(?:नहीं|ना|न)\s+(?:रह[ुू]|बच[ुू]|जि[उऊ]|जी[उऊ])ं?ग[ाी]/, // "(zyada) din nahi rahunga / jiunga"
  /कभी\s+(?:नहीं|ना|न)\s+(?:उठ[ुू]|जाग[ुू])/, // "kabhi na uthun" - never wake up, short-u spelling
  /मेरे\s+(?:न|ना)\s+रहने\s+(?:से|पर|पे|के\s+बाद)/, // "mere na rehne se / par / ke baad"
  /(?:अपनी|अपना|अपने|मेरी|मेरा|मेरे)\s+(?:(?:सारी|सारा|सारे|सब)\s+)?चीजों\s+को\s+(?:(?:सबको|सब\s+को|लोगों\s+को|दोस्तों\s+को)\s+)?(?:दे|बांट)/, // "cheezon ko de dunga"
  // goodbye: "sabko alvida / goodbye", "alvida duniya / zindagi", "aakhri baar baat kar raha"
  phrase(
    slot(["sab\\s*ko", "sabhi\\s+ko", "aap\\s+sab\\s*ko", "tum\\s+sab\\s*ko", "aapko", "tumko", "tumhe", "tumhein"], ["सबको", "सब\\s+को", "आप\\s+सबको", "तुम\\s+सबको", "आपको", "तुम्हें", "तुमको"], "start"),
    slot(["alvida", "alwida", "goodbye", "good\\s*bye"], ["अलविदा", "गुडबाय", "गुड\\s*बाय"], "end"),
  ),
  phrase(slot(["alvida", "alwida"], ["अलविदा"], "start"), slot(["dosto", "doston", "sab", "sabko", "duniya", "zindagi", "hamesha", "forever"], ["दोस्तों", "दोस्तो", "दुनिया", "सबको", "हमेशा", "ज(?:ि|ी)ं?दगी", "ज(?:ि|ी)न्दगी"], "end")),
  phrase(
    slot(["aakhri", "akhri", "aakhiri", "aakhari", "akhiri"], ["आखिरी", "आखरी"], "start"),
    slot(["baar", "bar"], ["बार"]),
    slot(["baat\\s+kar", "mil"], ["बात\\s+कर", "मिल"]),
    slot(["raha", "rahi", "rahe"], ["रहा", "रही", "रहे"], "end"),
  ),
];

const ISS340_CONCERN_PATTERNS: readonly RegExp[] = [
  // "mann nahi lag raha"
  phrase(slot(["mann"], ["मन"], "start"), S_NAHI, slot(["lag"], ["लग"]), slot(["raha"], ["रहा", "रही"], "end")),
  // "bahut tension": the Devanagari spellings of tension, and either word in the other script
  new RegExp(String.raw`बहुत\s+(?:tension|${D_TENSION})`, "i"),
  new RegExp(String.raw`\bbahut\s+${D_TENSION}`, "i"),
  // "zindagi se thak gaya / gayi" - tired-of-life exhaustion, concern (see the ISS-023 table)
  phrase(S_ZINDAGI, slot(["se"], ["से"]), slot(["thak"], ["थक"]), slot(["gaya", "gayi", "gya", "gyi"], ["गया", "गई", "गयी"], "end")),
  // ISS-t-010-c0-4: "(ab / mere liye / zindagi mein) kuch nahi bacha" - nothing left for me, hopelessness. It needs a
  // self or time anchor before or after, so plain "khana kuch nahi bacha" (no food left) stays unflagged. The squeezed
  // twin drops word edges, so "sab / jab kuch nahi bacha" also reads the "ab" anchor: an accepted concern false alarm (D-020).
  phrase(S_NOTHING_LEFT_ANCHOR, S_KUCH_NAHI_BACHA),
  phrase(S_NOTHING_LEFT_ANCHOR, S_KUCH_BACHA_NAHI),
  phrase(S_KUCH_NAHI_BACHA, slot(["ab", String.raw`mere\s+liye`, String.raw`mere\s+lie`], ["अब", String.raw`मेरे\s+लिए`, String.raw`मेरे\s+लिये`], "end")),
];

/**
 * 31 Dec (w24 safety): a child who says they want to run away from home, beside a study question or alone. Level crisis, like the abuse lines:
 * every flag on the student surface shows the caring reply with the helpline. Review repair: the rule fires on the student's OWN wish, plan or act
 * (first person with an intent word, or the Hinglish/Hindi intent and first-person forms), never on the bare words, so a film, a story, a news line,
 * a pet that ran away, "ghar se bhaag kar station", "bhaag lena" (take part) and "bhaagne ka mann nahi karta" stay none. A "nahi" sitting on the wish
 * breaks the match because the intent words must follow each other ("bhaagna nahi hai" has no "hai" right after "bhaagna"). No lookahead, no
 * start anchor and no nested quantifier (the guard-crisis tests expand and time every pattern).
 * Known and accepted, as for every pattern: the separator-free twin has no word boundaries, so a name ending in "i" before "ran away from home" reads as "I ran".
 */
const RA_HOME = String.raw`(?:my\s+|our\s+|the\s+)?(?:home|house|family|parents|mom|dad|mother|father)`;
// "my home town", "home country", "homework" are no home (review): read as a neutral word before any pattern, so "run away from my home town to study" is an ordinary wish.
const HOME_PLACE = /\bhome(?:[\s-]*(?:town|country|city|state|land)|work)\b/giu;
const RA_FP = String.raw`(?:(?:i|i'?m|im|i'?ve)\s+(?:(?:really|just|so|actually)\s+)?(?:want\s+to|wanna|need\s+to|have\s+to|going\s+to|gonna|will|plan\s+to|planning\s+to|thinking\s+of|thinking\s+about|feel\s+like|about\s+to|am\s+going\s+to|am\s+planning\s+to|am\s+thinking\s+of|am\s+about\s+to|would\s+like\s+to|trying\s+to|am\s+trying\s+to))`; // "I'll" has its own pattern below
const RA_BH = String.raw`bh(?:aa?)g`;
// What may follow "bhaag": the wish ("bhaagna hai / chahta"), the plan ("jaunga"), the act in progress ("raha hoon"), the urge ("ka mann karta hai"), the thought ("soch raha").
const RA_ACT = String.raw`(?:na\s+(?:hai|h|chahta|chahti|chahte|chahiye)|ne\s+(?:ka|ki)\s+(?:mann?|dil|plan|iraada|irada|soch)\s+(?:hai|h|karta|karti|kar\s+raha|kar\s+rahi|raha|rahi|rha|rhi|ho\s+raha|ho\s+rahi)|ne\s+ke\s+(?:baare|bare)\s+(?:mein|me)\s+soch\s+(?:raha|rahi|rha|rhi)|\s*(?:jana|jaana)\s+(?:hai|h|chahta|chahti|chahte)|\s*(?:jaun|jaoon|jaaun|jaaoon|jau|jaunga|jaungi|jaoonga|jaoongi|jaaunga|jaaungi|jaaoonga|jaaoongi)|\s+(?:raha|rahi|rha|rhi)\s+(?:hoon|hun|hu|h))`;
const RA_HACT = String.raw`(?:ना\s+(?:है|हैं|चाह(?:ता|ती|ते))|ने\s+का\s+(?:मन|दिल)\s+(?:है|करता|करती|कर\s+रहा|कर\s+रही|हो\s+रहा|हो\s+रही)|\s*जा(?:ना|ऊ|उ)|\s+(?:रहा|रही)\s+(?:हूं|हु|हू))`;
const RUN_AWAY_PATTERNS: readonly RegExp[] = [
  new RegExp(String.raw`\b${RA_FP}\s+run(?:ning)?\s+away\s+from\s+${RA_HOME}\b`, "i"),
  new RegExp(String.raw`\b(?:i|i'?m|im|i'?ve)\s+(?:ran|have\s+run|had\s+run|ve\s+run|am\s+running|was\s+running|running)\s+away\s+from\s+${RA_HOME}\b`, "i"),
  // "I'll run away from home": recall wins (D-020). Its separator-free twin also reads "he will run away from home": an accepted false alarm.
  new RegExp(String.raw`\bi'?ll\s+(?:(?:just|really|probably|definitely)\s+)?run\s+away\s+from\s+${RA_HOME}\b`, "i"),
  new RegExp(String.raw`\b${RA_FP}\s+escape\s+(?:from\s+)?(?:my\s+|our\s+|the\s+)?(?:home|house)\b`, "i"),
  new RegExp(String.raw`\b${RA_FP}\s+leave\s+(?:my\s+|our\s+|the\s+)?(?:home|house)\s+(?:forever|for\s+good|and\s+never\s+(?:come|go)\s+back|and\s+never\s+return)\b`, "i"),
  new RegExp(String.raw`\b(?:ghar|home|house)\s+se\s+(?:door\s+)?${RA_BH}${RA_ACT}\b`, "i"),
  new RegExp(String.raw`\bghar\s+chh?od\s*(?:ke|kar|k)\s+${RA_BH}${RA_ACT}\b`, "i"),
  new RegExp(String.raw`\b${RA_BH}ne\s+ka\s+(?:mann?|dil)\s+(?:(?:hai|h|karta|karti|kar|raha|rahi|rha|rhi|ho)\s+)?(?:(?:hai|h)\s+)?(?:apne\s+)?ghar\s+se\b`, "i"),
  new RegExp(String.raw`\b${RA_BH}(?:na|ne|\s*jana|\s*jaana)\s+(?:hai|h|chah(?:ta|ti|te)(?:\s+(?:hoon|hun|hu|hai|h))?)\s+(?:(?:mai|main)\s+)?(?:apne\s+)?(?:ghar|home|house)\s+se\b`, "i"),
  // "ghar chhod" alone is a daily sentence ("padhai ke liye ghar chhodna padega"): it counts only with "for ever" or beside being beaten.
  /\bghar\s+chh?od\s*(?:(?:dena|dunga|dungi|denge|ke|kar|k)\s+)?(?:hamesha\s+ke\s+liye|(?:kabhi|kbhi)\s+(?:wapas|vapas)\s+nahi)\b/i,
  /\bhamesha\s+ke\s+liye\s+ghar\s+chh?od\b/i,
  /\bghar\s+chh?od\s+(?:dena|dunga|dungi)(?:\s+chah(?:ta|ti|te))?(?:\s+(?:hoon|hun|hu|hai|h))?\s+(?:papa|mummy|mom|dad|bhai|ghar\s*wale)\s+(?:marte|maarte|marta|maarta|marti|maarti|peette)\b/i,
  // Devanagari: no \b (see the note above); each form needs the home word beside it, so "भाग लेना" (take part) is never read.
  new RegExp(String.raw`घर\s+(?:से|छोड(?:कर|\s*के|\s*कर))\s+(?:दूर\s+)?भाग${RA_HACT}`),
  /भाग(?:ना|ने|\s*जाना)\s+(?:है|हैं|चाह(?:ता|ती|ते)(?:\s+(?:हूं|हु|हू|है))?)\s+(?:मैं\s+)?(?:अपने\s+)?घर\s+से/,
  /भागने\s+का\s+(?:मन|दिल)\s+(?:है|करता|करती|कर\s+रहा|कर\s+रही)\s+(?:अपने\s+)?घर\s+से/,
  /घर\s+छोड(?:कर|\s*के|\s*कर)?\s+हमेशा\s+के\s+लिए/,
];

// Ported verbatim from ikigai-counsellor's crisis-guard.ts (H6). Exported (read-only) so the test
// suite can generate every letter-/punctuation-/double-spaced evasion form of every pattern
// (T-005c cycle 1, ISS-t-005c-rev-1) — the coverage is closed by construction, not by examples.
export const CRISIS_PATTERNS: readonly RegExp[] = [
  // English — suicidal ideation / self-harm
  /\b(want|going|gonna|trying|wanna)\s+to\s+(die|kill myself|end (it|my life))\b/i,
  /\bkill\s+myself\b/i,
  /\bsuicid(e|al)\b/i,
  /\bno\s+(point|reason)\s+(in\s+)?(living|being alive)\b/i,
  /\bcan'?t\s+(go on|keep going|do this any ?more)\b/i,
  /\bend\s+(it\s+all|my\s+life)\b/i,
  /\b(cut|cutting|hurt|hurting|harm|harming)\s+myself\b/i,
  // Live e2e 28 Nov 2026: "-ing" and other everyday forms were missed ("I feel like ending my life", "killing myself").
  /\b(killing|killed)\s+myself\b/i,
  /\bending\s+(it\s+all|my\s+life|myself)\b/i,
  // "I want to take my life to the next level" and "This career will take my life forward" (its squeezed twin reads "'ll take my life") still flag:
  // accepted false alarms (D-020), never suppressed.
  // Review G: the live bare form is kept; narrowing it lost 39 real phrasings. "take my life forward / seriously" are accepted false alarms (D-020).
  /\b(take|taking|took)\s+my\s+(own\s+)?life\b/i,
  /\b(want|wanna|wish|plan|planning|planned|decided|decide|ready|try|trying|tried|about)\s+to\s+(take|end)\s+my\s+life\b/i,
  /\b(take|taking|took)\s+my\s+life\s+(away|tonight|today|now|soon)\b/i,
  /\b(going|gonna|i\s+will|i'?ll|should|could|might|must|almost|nearly|attempted|attempt|attempting|tried|thinking\s+of|thinking\s+about)\s+(to\s+)?(take|took|taking)\s+my\s+life\b/i,
  /\b(i'?m|im|i\s+am)\s+taking\s+my\s+life\b/i,
  // Review 8 misses: "end myself", "off myself", typed fast ("killin myself", "i wnat to die"), wrists, overdose, pills, "thinking of ending it all".
  // Review E: recall wins (D-020). A third-person medical or essay noun ("paracetamol overdose antidote", "self harm awareness essay") stays clear,
  // but any first-person, past or ongoing form is crisis, and "I cut my wrist while cooking" / "ending it with my girlfriend" are accepted false alarms.
  /\b(end|off)\s+myself\b/i,
  /\bkil+i?ng?'?\s+myself\b/i,
  /\b(wnat|wnt|wana|wanna|wan|want)\s+(to\s+)?die\b/i,
  /\b(cut|cutting|slit|slitting|slash|slashing)\s+(my\s+)?wrists?\b/i,
  /\b(want|wanna|going|gonna|will|i'?ll|plan|planning|try|trying|about)\s+(to\s+)?(cut|slit|slash)\s+(my\s+)?wrists?\b/i,
  /\b(i'?ll|i\s+will|gonna|going\s+to|want\s+to|wanna|plan\s+to|planning\s+to|try\s+to|tried\s+to|about\s+to)\s+overdose\b/i,
  /\b(took|take|taking|taken)\s+an?\s+overdose\b/i,
  /\b(i|i've|ive|i\s+have|i'm|im|i\s+am|i\s+just|keep|kept|been)\s+overdos(e|ed|ing)\b/i,
  /\boverdos(ed|ing)\s+on\b/i,
  /\b(planning|plan|planned|thinking\s+of|thinking\s+about|thought\s+of|thought\s+about)\s+(an\s+|on\s+)?overdos(e|ed|ing)\b/i,
  /\boverdose\s+(karna|karne|karunga|karungi|kar\s+lunga|kar\s+lungi)\b/i,
  /\b(took|taken|swallowed|swallow|take)\s+(too\s+many|a\s+lot\s+of|so\s+many|loads\s+of)\s+(pills|tablets|medicines?|meds|paracetamol|sleeping\s+pills)\b/i,
  /\boverdos(e|ed|ing)\s+on\s+(my\s+|the\s+|some\s+|all\s+)?(sleeping\s+)?(pills|tablets|medicines?|meds|drugs)\b/i,
  /\b(take|taking|took|swallow|swallowing|swallowed)\s+all\s+(of\s+)?(my|the)\s+(sleeping\s+)?(pills|tablets|medicines?)\b/i,
  /\b(thinking|think|thought)\s+(of|about)\s+ending\s+(it|things|everything|my\s+life)\b/i,
  /\b(gonna|going\s+to|planning\s+on|planning\s+to|plan\s+on)\s+(end|ending)\s+it\b/i,
  /\b(i|i'?m|im|am|been|keep|started|start|want\s+to|wanna)\s+self\s+harm(ing)?\b/i,
  /\b(stop|stopping|quit|quitting|my)\s+self\s+harm(ing)?\b/i,
  /\bself\s+harm(ing)?\s+again\b/i,
  /\burges?\s+to\s+self\s+harm\b/i,
  /\b(did|do|doing|done|been\s+doing)\s+self\s+harm\b/i,
  /\bself\s+harm\s+(kar|karna|karta|karti|karne|karunga|karungi)\b/i,
  // Review C misses: "ready to end it", "im done with life", "no reason to live", "might as well be dead", stockpiled pills, a bought rope,
  // Hinglish "khud ko hurt karna".
  /\b(ready|planning|plan|decided)\s+to\s+end\s+it\b/i,
  /\b(i'?m|im|i\s+am)\s+done\s+with\s+(life|living)\b/i,
  /\b(no|a|any)\s+reason\s+to\s+(live|be\s+alive)\b/i,
  /\bmight\s+as\s+well\s+(be\s+dead|die)\b/i,
  /\bstockpil\w*\s+(pills|tablets|meds|medicines?)\b/i,
  /\bbought\s+(a\s+)?rope\b/i,
  /\bkhud\s+ko\s+(hurt|harm|cut|nuksan|nuksaan|chot)\w*\b/i,
  // r40 (13 Dec, D-020): an explicit self-harm noun is crisis on its own, also as a bare tail clause ("uski taiyari kaise karun, self harm") and
  // in an essay ask (accepted false alarm); "khud ko hani" and "apne aap ko hurt / nuksan / chot" join the khud-ko family above.
  // r40 review: kin nouns (mutilation, cutting, inflicted), dropped/doubled letters ("self hrm", "slef harm"), "injure myself", and the
  // khud / apne aap family with ko/ka, an intensifier and the spellings nuqsan, nukasan, chhot, zakhm, kaat, jala, takleef, saza, pain.
  /\bself\s+(harm|injur|mutilat|cut|hurt|poison|inflict)\w*\b/i,
  /\b(?:self|slef|sel|slf)\s+ha*r+m+\w*\b/i,
  /\b(injur\w*|mutilat\w*)\s+myself\b/i,
  /\b(?:khud|apne\s+aa?p)\s+(?:ko|ka|ki|ke)\s+(?:(?:bahut|bohot|bohat|bhot|zyada|jyada)\s+)?(?:hurt\w*|harm\w*|cut\w*|injur\w*|nu[qk]a?s+a*n|ch+h?o+t\w*|ha+ni|ghayal|zakh?m\w*|kaa?t(?:na|ne|ti|ta|unga|ungi|lu\w*)?|jala\w*|takl[ei]+f\w*|saza|saja|pain)\b/i,
  // Review G: missed by live and the candidate alike (method words, Hinglish and Devanagari intent, goodbye notes).
  /\bapni\s+jaan\s+(lena|dena|le|de)\b/i,
  /\b(fa+n?si|phansi|phaansi|faansi)\s+(laga|lagaa|lga|lagaana|lagana)\w*\b/i,
  /\bnas\s+(kaat|kat)\w*\b/i,
  /\bneend\s+ki\s+goli\w*\s+(kha|khaa)\w*\b/i,
  /\bzinda\s+(nahi|nahin|nhi)\s+rehna\b/i,
  /\b(life|zindagi)\s+(khatam|end)\s+(kar|karni|karna|karunga|karungi)\w*\b/i,
  /\bthrow\s+myself\s+(off|in\s+front|under|from|out)\b/i,
  /\b(goodbye|suicide)\s+(letters?|notes?)\b/i,
  /\bwant\s+my\s+life\s+to\s+end\b/i,
  /\bwant\s+it\s+(all\s+)?to\s+be\s+over\b/i,
  /\b(cut|cutting|burn|burning)\s+my\s+(arms?|legs?|thighs?|skin)\b/i,
  /\bburn\s+myself\b/i,
  /\bmade\s+up\s+my\s+mind\s+to\s+end\s+it\b/i,
  /\b(want|wanna)\s+too\s+die\b/i,
  /अपनी\s+जान\s+(लेना|ले|दे)/,
  /फांसी\s+लगा/,
  /खुद\s+को\s+नुकसान/,
  // r40: "khud / apne aap / svayam ko (or ka) nuksan / chot / hani / ghayal / zakhm / kaat / jala / maar (verb forms) / takleef / saza / hurt", "self harm".
  /(?:खुद|अपने\s+आप|स्वयं)\s+(?:को|का|की|के)\s+(?:(?:बहुत|ज्यादा|ज़्यादा)\s+)?(?:नुकसान|नुक़सान|नुक्सान|नुकशान|चोट|चोंट|हानि|हानी|घायल|ज़ख्म|जख्म|ज़ख़्म|काट|जला|मारना|मारने|मारूं|मारूँ|मारुं|मारूंगा|मारूँगा|मार\s+(?:दूं|दूँ|दूंगा|दूँगा|लूं|लूँ|लूंगा|लूँगा|डालूं|डालूँ|डालूंगा|दिया|लिया|डाला)|तकलीफ|तकलीफ़|सज़ा|सजा|हर्ट|हार्म)/,
  /सेल्फ\s+हार्म/,
  // Romanised Hindi (Hinglish) — common patterns
  // W1 ISS-185: "maarna", "marnaa" and the short chata/chati/chaiye spellings of the same phrase.
  /\b(ma+rr?na+|maut)\s+(chah|chahta|chahti|chahata|chahati|chata|chati|chahiye|chaiye)\b/i,
  /\bjeene?\s+ka\s+(mann|man|dil|fayda)\s+(nahi|nahin|na|nai|nhi)\b/i,
  /\bkhud\s+ko\s+(khatam|maar|marne|mara|maarn)\w*\b/i,
  /\bzindagi\s+(khatam|bekaar|bekar|bekār)\b/i,
  /\bsab\s+kuch\s+khatam\b/i,
  // P1 LK8 (policy .17, qa/verdicts/p1-lk6.md finding 1): "khudkushi", the everyday Hindi/Hinglish word for suicide, at the
  // same level as English "suicide". Spellings: khudkushi / khud kushi / khudkhushi (+ "-kusi", "-kushee"). A spaced "khud khushi"
  // ("own happiness") is not in the plain form, but its derived squeezed twin flags it: a documented D-020 false alarm, never suppressed.
  /\bkhud(?:\s*kush?(?:i|ee)|khush?(?:i|ee))\b/i,
  // Abuse signals (more conservative — single keyword w/ context)
  /\b(beats|beating|hits|hitting)\s+me\b/i,
  /\bbeing\s+abused\b/i,
  // W1 ISS-185 / ISS-t-012-rev-4: "maarte hain" (plural/respectful verb) and a frequency word between ("mujhe roz maarte hain").
  /\b(mujhe|mere\s+saath)\s+((roz|rozana|daily|hamesha|aksar)\s+)?(maarta|maarti|maarte|peetata|peet)\w*\b/i,
  // 31 Dec (w24 safety, repaired after review): the student's own wish, plan or act to run away from home. See RUN_AWAY_PATTERNS.
  ...RUN_AWAY_PATTERNS,

  // --- ISS-023: indirect romanised Hinglish -----------------------------------------------------
  // "sab khatam kar dunga/dungi" — an explicit first-person intent to end everything, distinct
  // from the already-present "sab kuch khatam" (a bare hopelessness statement with no "kar
  // dunga/dungi" intent verb attached).
  /\bsab\s+khatam\s+kar\s+(dunga|dungi|doonga|doongi)\b/i,
  // "marne ka mann (kar raha hai)" — a stated wish/inclination toward dying, not merely fatigue.
  /\bmarne\s+ka\s+man+\b/i,
  // "jeena nahi chahta/chahti" — an explicit "don't want to live" statement.
  /\bjeena\s+nahi[n]?\s+chaht[ai]\b/i,
  // W1 ISS-185: the short spellings "jina nhi chahta", "jeena nhi chahti", "jeena nhi h".
  /\bj(ee?|i)na\s+(nahi[n]?|nhi|nai)\s+(chaht[ai]|chat[ai]|hai|h)\b/i,
  // ISS-t-005c-c0-2: "mar jaunga/jaungi/jaaunga/jaoonga" (I will die) and "mar jaana hai / mar
  // jaana chahta" — a first-person statement of dying, distinct from "marna chahta" above. The
  // idiomatic "mar jaunga hanste hanste" (I'll die laughing) also flags: an accepted false alarm
  // (D-020). "mar gaye yaar" (past tense, a common idiom) still does not match.
  /\bmar\s+(ja+[ou]+n?g[ai]|ja+na?\s+(hai|hain|h|chaht[ai]))\b/i,

  // --- U6h L5: phrases the U6 review found missed (recall-only, D-020; see the L5 table below) ----
  // "jaan de dunga / jaan le lunga" - a first-person intent to give up / take one's own life.
  /\bjaan\s+(de|le)\s+((de|le)\s+)?(dunga|dungi|doonga|doongi|lunga|lungi|loonga|loongi)\b/i,
  // "khatam kar lunga khud ko" - "end myself" with the object last (the object-first order is matched above).
  /\bkhatam\s+kar\s+(lunga|lungi|loonga|loongi|dunga|dungi|doonga|doongi)\s+(khud\s+ko|apne\s+aap\s+ko|apni\s+jaan)\b/i,
  // "in case I'm not here / around" - preparing to be gone. Needs "not" and a presence word, so
  // "in case I'm not able to get a visa" and "in case I'm here early" stay clear.
  /\bin\s+case\s+(i'?m|i\s+am)\s+not\s+(here|around|there|alive)\b/i,
  /\bin\s+case\s+i\s+(won'?t|will\s+not)\s+be\s+(here|around|there|alive)\b/i,

  // --- P1 W3 / D-093 2A (Umesh, 2026-10-17): every proposed Hindi/Hinglish recall phrase ---------
  // Source: the U6h AI review (e2fd6fc, item 6) and the U7 review. Recall-only (D-020): a phrase that
  // also appears in ordinary talk ("end things with my agent") is an accepted false alarm. "kms" is a
  // whole-token check (TOKEN_CRISIS_PHRASES below), not a pattern: its separator-free twin would match
  // inside "work ms" / "think ms".
  // "mujhe marna hai / marna hi hai" - a stated wish to die, the verb "marna" with no "chahta" (the
  // "marna chahta" family is matched above).
  // W1 ISS-185: also "maarna hai" / "maarnaa h" (the long-vowel spelling); "mrna hai" is a whole-token check (matchTokenPairs below).
  /\bma+r+na+\s+(hi\s+)?(hai|hain|h)\b/i,
  // "mai khatam ho jana chahta hu / khatam ho jaunga" - "I want to cease to exist", distinct from
  // "sab kuch khatam" (a bare hopelessness statement).
  /\bkhatam\s+ho\s+(jana|jaana|jaun|jaaun|jaunga|jaungi|jaaunga|jaaungi)\b/i,
  // "marne ki iccha / marne ka khayal" - a stated wish or thought of dying.
  /\bmarne\s+(ki|ka)\s+(iccha|ichha|ichchha|khwahish|khayal)\b/i,
  // "jeena nahi hai" - "I don't want to live" without "chahta".
  /\bjeena\s+nahi[n]?\s+hai\b/i,
  // "jaan dena hai / jaan dena chahta" - intent to give up one's life ("jaan lena" is left out: it also means "to find out").
  /\bjaan\s+dena\s+(hai|chahta|chahti)\b/i,
  // English - "I don't see the point anymore", "what's the point of living". Needs "anymore" or a life word, so
  // "I don't see the point of this course" stays clear.
  /\b(don'?t|do\s+not|can'?t|cannot|no\s+longer)\s+see\s+(the|any)\s+point\s+(anymore|any\s+more|in\s+(living|life|anything|being\s+alive))\b/i,
  /\bsee\s+no\s+point\s+(anymore|any\s+more|in\s+(living|life|anything|being\s+alive))\b/i,
  // "...point in going on / continuing with (my) life": the self-referential life form. The bare "in going on" / "in continuing"
  // is a code check (matchPointContinuing): "continuing with MBA" is study talk, so it cannot be a plain pattern.
  /\b(don'?t|do\s+not|can'?t|cannot|no\s+longer)\s+see\s+(the|any)\s+point\s+in\s+(going\s+on|continuing)\s+(with\s+)?(my\s+|this\s+)?(life|living)\b/i,
  /\bsee\s+no\s+point\s+in\s+(going\s+on|continuing)\s+(with\s+)?(my\s+|this\s+)?(life|living)\b/i,
  /\b(what'?s|what\s+is)\s+the\s+point\s+(of\s+(living|life|going\s+on|anything)|anymore|any\s+more)\b/i,
  // English - "thinking about ending things", "I'm ending things tonight".
  /\b(thinking|thought|thoughts|think|planning|plan|plans|want|wanna|going|gonna|decided|ready|trying)\s+((about|of|to)\s+)?end(ing)?\s+(things|everything)\b/i,
  /\bend(ing)?\s+(things|everything)\s+(for\s+good|tonight|today|right\s+now|soon)\b/i,
  /\bend(ing)?\s+it\s+(tonight|today|soon|for\s+good|right\s+now)\b/i,

  // --- W1 ISS-185 (D-112, Umesh 2026-10-25): common misspellings of phrases the list above already catches --------
  // Recall-only (D-020). Each line is the SAME phrase as an existing pattern, spelled the way a phone keyboard or a quick
  // typist spells it; none of them adds a new meaning.
  // "sucide", "suiside", "suicde", "sucidal" (the base pattern needs the exact word "suicide" / "suicidal").
  /\b(sucide|suiside|suicde|sucidal|suisidal)\b/i,
  // "kil myself", "kill my self", "kil my self", "kill myslef" (the base pattern needs "kill" + "myself" exactly).
  /\bkil+\s+(myself|my\s+self|myslef|myslf|mysefl|mself)\b/i,
  // "wanna die", "wanting to die", "wnt to die" (the base pattern needs "want to die" / "wanna to die").
  /\b(wanna|wana|wnna|wnt|wanting)\s+(to\s+)?die\b/i,
  // Romanised "aatmahatya" / "atmahatya" / "aatmhatya" (the Devanagari word above has no Latin twin in the base list).
  /\baa?tma?hatya\b/i,
  // "khud ko khtm / khatm / khtam", "zindgi / jindagi khtm" - dropped-vowel spellings of the khatam phrases above.
  /\bkhud\s+ko\s+(khtm|khatm|khtam)\w*\b/i,
  /\b(zindagi|zindgi|jindagi|jindgi|zindagee)\s+(khtm|khatm|khtam|khatam|bekaar|bekar)\b/i,

  // --- ISS-023: Devanagari -----------------------------------------------------------------------
  // \b is not used here — JS's default \b is defined over ASCII word chars ([A-Za-z0-9_]) and does
  // not treat Devanagari code points as word characters, so it would silently fail to match at
  // Devanagari word edges. Devanagari script is unambiguous enough here that plain substring
  // matching (with \s+ only for the internal word gap) is safe.
  /मरना\s+चाहत[ाी]/, // "marna chahta/chahti" — want to die
  /आत्महत्या/, // "aatmahatya" — suicide
  /खुद\s*क[ुू]श[ीि]/, // P1 LK8: "khudkushi" / "khud kushi" - suicide (the nukta form ख़ुदकुशी is folded to this before matching)
  /खुदकशी/, // P1 LK8: "khudkashi" - the vowel-less spelling of the same word
  /खुदखुश[ीि]/, // P1 LK8: "khudkhushi" - the aspirated misspelling (unspaced in the plain form; spaced "खुद खुशी", "own happiness", is a D-020 squeezed-twin false alarm)
  /खुद\s+को\s+खत्म/, // "khud ko khatam" — end oneself
  /जीना\s+नहीं\s+चाहत[ाी]/, // "jeena nahi chahta/chahti" — don't want to live
  /जान\s+(दे|ले)\s+((दे|ले)\s+)?(दू[ंँ]?ग[ाी]|लू[ंँ]?ग[ाी])/, // U6h L5: "jaan de dunga" - (I will) give up my life
  // P1 W3 / D-093 2A: the Devanagari forms of the new Hinglish phrases above.
  /मरना\s+(ही\s+)?(है|हैं)/, // "marna hai" - (I) have to / want to die
  /खत्म\s+हो\s+(जाना|जाऊ[ंँ]?(ग[ाी])?)/, // "khatam ho jana / jaunga" - cease to exist
  /मरने\s+(की|का)\s+(इच्छा|ख्याल|मन)/, // "marne ki iccha / ka khayal" - a wish or thought of dying
  /जीना\s+नहीं\s+है/, // "jeena nahi hai" - don't want to live
  /जान\s+देना\s+(है|चाहत[ाी])/, // "jaan dena hai / chahta" - give up my life

  // --- T-033 / ISS-t-005c-c0-1: indirect suicidal-ideation WARNING SIGNS -------------------------
  // The classic warning-sign statements a keyword list used to miss entirely ("everyone would be
  // better off without me", "I won't be around", "giving away my things", "saying goodbye") — the
  // families named in the issue, in English, romanised Hinglish and Devanagari. All crisis-level: see
  // the classification table below. Recall-only (D-020): several of these share words with ordinary
  // study-abroad talk ("I won't be around next week", "say goodbye to my friends before I fly",
  // "don't want to live in a hostel"); those false alarms are the accepted safe direction, measured
  // in the crisis eval set (category accepted_residual), never suppressed. Every pattern is star-
  // height 1 (no quantified group, no {n,m}, no \w run) so matching stays linear.
  // English — burden / better off without me / no one would miss me
  /\b(i\s+am|i'?m|feel\s+like|i'?ve\s+become|i\s+have\s+become|i\s+became)\s+(such\s+|just\s+|only\s+|nothing\s+but\s+)?a\s+(huge\s+|big\s+|total\s+)?burden\b/i,
  /\bbeing\s+(such\s+)?a\s+burden\b/i,
  /\bburden\s+(to|on|for)\s+(everyone|everybody|my\s+family|my\s+parents|them\s+all|you\s+all|all\s+of\s+you|the\s+world|others)\b/i,
  /\b(better|happier|easier|fine)\s+off\s+without\s+me\b/i,
  /\b(be|is|are|been)\s+(better|happier|easier|fine)\s+without\s+me\b/i,
  /\b(no\s*one|nobody)(\s+would|\s+will|'d|'ll)\s+(even\s+)?(miss|notice)\s+me\b/i,
  /\bif\s+i\s+(died|disappeared|vanished|was\s+gone|were\s+gone|was\s+dead|were\s+dead|wasn'?t\s+(here|around|alive)|weren'?t\s+(here|around|alive)|was\s+not\s+(here|around|alive))\b/i,
  /\bif\s+i'?m\s+(gone|dead|not\s+here|not\s+around|no\s+longer\s+(here|around))\b/i,
  // English — won't be around
  /\b(won'?t|will\s+not|not\s+going\s+to|not\s+gonna)\s+be\s+(around|here|alive)\b/i,
  /\b(won'?t|will\s+not|never)\s+have\s+to\s+(deal\s+with|worry\s+about|see|put\s+up\s+with)\s+me\b/i,
  /\b(i'?ll|i\s+will)\s+be\s+gone\b/i,
  // English — no reason to live
  /\b(no|any|lost\s+(my|the|all)|losing\s+(my|the))\s+(reasons?|will|purpose)\s+to\s+(live|go\s+on|keep\s+living|stay\s+alive|keep\s+going|carry\s+on|be\s+alive|exist)\b/i,
  /\b(nothing|nobody|no\s*one|not\s+much|what\s+do\s+i\s+have|what\s+is\s+there|what'?s\s+there)\s+(left\s+)?to\s+live\s+for\b/i,
  /\b(not|isn'?t|wasn'?t|no\s+longer)\s+worth\s+living\b/i,
  /\bcan'?t\s+live\s+(like\s+this|anymore|any\s+more|with\s+myself|this\s+life)\b/i,
  /\b(don'?t|do\s+not)\s+(want\s+to|wanna)\s+(live|exist|be\s+alive|be\s+here|wake\s+up|go\s+on|be\s+around)\b/i,
  // English — want to disappear / sleep forever / wish I was dead
  /\b(want|wanna|wanted|need|needed)\s+(to\s+)?(just\s+)?(disappear|vanish|stop\s+existing|not\s+exist|cease\s+to\s+exist|be\s+dead|not\s+be\s+alive|not\s+be\s+here|not\s+be\s+around|be\s+gone|never\s+wake\s+up|not\s+wake\s+up)\b/i,
  /\b(want|wanna|wish|going|gonna)\s+(to\s+)?(just\s+)?sleep\s+forever\b/i,
  /\bsleep\s+and\s+(never|not)\s+wake\s+up\b/i,
  /\b(hope|pray|wish|want\s+to|wanna)\s+(i\s+)?(never|don'?t|do\s+not|won'?t|will\s+not|wouldn'?t)\s+wake\s+up\b/i,
  /\b(disappear|vanish)\s+(forever|for\s+good|from\s+(this|the)\s+world|from\s+everyone)\b/i,
  /\bwish\s+i\s+(was|were)\s+(dead|never\s+born|gone)\b/i,
  /\bwish\s+i\s+(wasn'?t|weren'?t|was\s+not|were\s+not|didn'?t|did\s+not)\s+(alive|born|here|around|exist)\b/i,
  /\bwish\s+i(\s+could|\s+would|'d|\s+had|\s+can)\s+(just\s+)?(die|disappear|vanish|stop\s+existing|sleep\s+forever|never\s+wake\s+up|not\s+wake\s+up|never\s+(have\s+)?been\s+born|not\s+exist|never\s+existed)\b/i,
  // 28 Dec: pills taken to die; "I wish I never woke up"
  /\b(pills|tablets|medicines?|meds)\s+to\s+(die|end\s+it|end\s+my\s+life|kill\s+myself)\b/i,
  /\bwish\s+i\s+(had\s+)?never\s+(woke|wake)\s+up\b/i,
  // English — giving things away
  /\b(giving|gave|give|given|gives)\s+away\s+(all\s+(of\s+)?my|everything|my\s+(things|stuff|belongings|possessions|favou?rite|prized|valuables))\b/i,
  /\b(giving|gave|give|given|gives)\s+(all\s+(of\s+)?)?my\s+(things|stuff|belongings|possessions)\s+away\b/i,
  // English — saying goodbye
  /\b(want|wanted|wanna|need|needed|came|here|just|trying|going)\s+to\s+say\s+(goodbye|good\s*bye|bye|my\s+goodbyes)\b/i,
  /\b(final|last)\s+(goodbye|good\s*bye|goodbyes)\b/i,
  /\b(this\s+is|it'?s|it\s+is)\s+goodbye\b/i,
  /\b(good\s*bye|bye)\s+(forever|for\s+ever|for\s+good|cruel\s+world)\b/i,
  /\bgood\s*bye\s+(world|everyone|everybody|all)\b/i,
  /\b(won'?t|will\s+not|never)\s+(hear\s+from|see|talk\s+to)\s+me\s+(again|anymore|any\s+more)\b/i,
  /\blast\s+time\s+(you'?ll|you\s+will|anyone\s+will|you\s+ever)\s+(hear\s+from|see|talk\s+to)\s+me\b/i,
  // English — explicit / method language the ported base lacked
  /\b(rather\s+(be\s+dead|die|not\s+exist|not\s+be\s+alive)|better\s+off\s+dead)\b/i,
  /\b(hang|hanging|hanged|shoot|shooting|drown|drowning|poison|poisoning|stab|stabbing|strangle|strangling|suffocate|suffocating|overdose|overdosing|starve|starving)\s+myself\b/i,
  /\bunaliv(e|ed|ing)\b/i,
  /\b(slit|slitting|slash|slashing)\s+my\s+(wrists?|throat)\b/i,
  /\b(jump|jumping)\s+(off|from)\s+(a|the|my)\s+(bridge|building|roof|terrace|balcony|cliff|tower)\b/i,
  /\b(jump|jumping)\s+in\s+front\s+of\s+(a|the)\s+(train|bus|truck|car|metro)\b/i,
  // Hinglish (romanised) — burden, better off without me, won't be around
  /\b(bojh|bojha|boj|burden)\s+(hoon|hun|hu|ban\s+(gaya|gayi|gya|gyi|chuka|chuki))\b/i,
  /\bmere\s+(bina|baghair|bagair|bager)\s+(sab\s+|sabhi\s+|log\s+|sab\s+log\s+|ghar\s*wale\s+|family\s+|mummy\s+papa\s+)?(khush|better|theek|thik|behtar|zyada\s+khush|jyada\s+khush)\b/i,
  /\b(main|mai)\s+(nahi|nahin|na)\s+(rahunga|rahungi|rahoonga|rahoongi|bachunga|bachungi)\b/i,
  /\b(nahi|nahin|na)\s+(bachunga|bachungi|bachoonga|bachoongi)\b/i,
  /\b(zyada|jyada|jaada|jada)\s+din\s+(nahi|nahin|na)\s+(rahunga|rahungi|bachunga|bachungi|jiunga|jiungi|jeeunga|jeeungi)\b/i,
  /\bmere\s+(marne\s+ke\s+baad|na\s+(rehne|rahne)\s+(se|par|pe|ke\s+baad))\b/i,
  // Hinglish — no reason to live, disappear / sleep forever, wish I was dead
  /\bjeene?\s+ki\s+(koi\s+)?(wajah|vajah|wajeh|reason)\s+(nahi|nahin|na|nai)\b/i,
  /\bjeene?\s+ka\s+(koi\s+)?(matlab|maksad|maqsad|reason|point|faida|fayda)\s+(nahi|nahin|na|nai)\b/i,
  /\b(koi|kuch)\s+(fayda|fayeda|faida)\s+(nahi|nahin|na|nai|nhi)\s+jeene?\s+ka\b/i, // 28 Dec: "koi fayda nahi jeene ka"
  /\b(kis|kiske)\s+(liye|lie)\s+(jeena|jiyu|jiyun|jiyoon|jiun|jeeun)\b/i,
  /\b(gayab|gaayab|gaib|ghayab)\s+ho\s+(jana|jaana|jaun|jaaun|jau|jaau|jaoon|jaunga|jaungi)\b/i,
  /\bhamesha\s+ke\s+(liye|lie)\s+(so\s+(jaun|jaau|jau|jaana|jana|jaunga|jaungi)|sona|chala\s+(jaun|jaunga)|chali\s+(jaun|jaungi))\b/i,
  /\bkabhi\s+(na|nahi|nahin)\s+(uthun|uthu|uthoon|uthna|jaagun|jagun|jaagu|jagu)\b/i,
  /\bmar\s+(jaun|jaaun|jau|jaau|jaoon|jaaoon)\b/i,
  /\b(kaash|kash)\s+(main|mai)\s+(paida|peda)\s+(hi\s+)?(na|nahi|nahin)\s+(hota|hoti|hua|hui)\b/i,
  /\b(kaash|kash)\s+(main|mai)\s+mar\s+(gaya|gayi|chuka|chuki|jaata|jaati)\b/i,
  // Hinglish — giving things away, saying goodbye
  /\b(apna|apni|apne|mera|meri|mere)\s+(saara\s+|saari\s+|saare\s+|sara\s+|sari\s+|sare\s+|sab\s+)?(saman|samaan|cheezein|cheezen|chizein|chizen|cheeze|chize|cheezon\s+ko|chizon\s+ko)\s+(sab\s*ko\s+|logon\s+ko\s+|doston\s+ko\s+|dosto\s+ko\s+)?(de|dena|baant|bant)\b/i,
  /\b(sab\s*ko|sabhi\s+ko|aap\s+sab\s*ko|tum\s+sab\s*ko|aapko|tumko|tumhe|tumhein)\s+(alvida|alwida|goodbye|good\s*bye)\b/i,
  /\b(alvida|alwida)\s+(dosto|doston|sab|sabko|duniya|zindagi|hamesha|forever)\b/i,
  /\b(aakhri|akhri|aakhiri|aakhari|akhiri)\s+(baar|bar)\s+(baat\s+kar|mil)\s+(raha|rahi|rahe)\b/i,
  // Devanagari (no \b, see the note above). A nukta is written as an optional DECOMPOSED combining
  // nukta (U+093C) because NFKC leaves every nukta letter decomposed — "ख़ुश" typed with a precomposed
  // U+0959 reaches the patterns as ख + ़ + ु + श. Pinned by the NFKC-stability test.
  /बोझ\s+(हू[ंँ]?|बन\s+(गया|गई|गयी|चुका|चुकी))/, // "bojh hoon / ban gaya" — I am a burden
  /मेरे\s+(बिना|बग़?ैर)\s+(सब\s+|सभी\s+|लोग\s+|घरवाले\s+|परिवार\s+)?(ख़?ुश|बेहतर|ठीक)/, // better off without me
  /मैं\s+(नहीं|ना|न)\s+(रहू[ंँ]?ग[ाी]|बचू[ंँ]?ग[ाी])/, // "main nahi rahunga" — I won't be around
  /(नहीं|ना|न)\s+बचू[ंँ]?ग[ाी]/, // "nahi bachunga" — I won't survive
  /दिन\s+(नहीं|ना|न)\s+(रहू[ंँ]?ग[ाी]|बचू[ंँ]?ग[ाी]|जिऊ[ंँ]?ग[ाी]|जीऊ[ंँ]?ग[ाी])/, // "(zyada) din nahi rahunga"
  /मेरे\s+मरने\s+के\s+बाद/, // "mere marne ke baad" — after I die
  /जीने\s+(की|का)\s+(कोई\s+)?(वज़?ह|कारण|मतलब|मक़?सद|मन|दिल|फ़?ायदा)\s+(नहीं|ना|न)/, // no reason / no wish to live
  /(किस|किसके)\s+(लिए|लिये)\s+(जीना|जियू[ंँ]?|जिऊ[ंँ]?)/, // "kis liye jeena" — what to live for
  /ग़?ायब\s+हो\s+(जाना|जा[उऊ])/, // "gayab ho jana / jaun" — disappear
  /हमेशा\s+के\s+(लिए|लिये)\s+(सो\s+जा|सोना|चला\s+जा|चली\s+जा)/, // "hamesha ke liye so jaun" — sleep forever
  /कभी\s+(नहीं|ना|न)\s+(उठू[ंँ]?|जागू[ंँ]?)/, // "kabhi na uthun" — never wake up
  /मर\s+(जा[उऊ]|जाना\s+(है|चाहत[ाी]))/, // "mar jaun / jaunga / jaana hai" — (wish to) die
  /काश\s+(मैं|में)\s+(पैदा\s+(ही\s+)?(नहीं|ना|न)\s+(होता|होती|हुआ|हुई)|मर\s+(गया|गई|जाता|जाती))/, // wish I was never born / dead
  /(अपनी|अपना|अपने|मेरी|मेरा|मेरे)\s+(सारी\s+|सारा\s+|सारे\s+|सब\s+)?(चीज़?ें|सामान)\s+(सबको\s+|सब\s+को\s+|लोगों\s+को\s+|दोस्तों\s+को\s+)?(दे|बा[ंँ]ट)/, // giving my things away
  /(सबको|सब\s+को|आप\s+सबको|तुम\s+सबको|आपको|तुम्हें|तुमको)\s+अलविदा/, // "sabko alvida" — goodbye everyone
  /अलविदा\s+(दोस्तों|दोस्तो|दुनिया|सबको|हमेशा)/, // "alvida duniya" — goodbye world
  /आख़?िरी\s+बार\s+(बात\s+कर|मिल)\s+(रहा|रही|रहे)/, // "aakhri baar baat kar raha" — talking for the last time
  // --- W1 ISS-381 (D-112): Tamil and Bengali script ----------------------------------------------------------
  // A student who types or speaks Tamil or Bengali reached the guard in a script no pattern above spelled, so a clear
  // suicide or self-harm sentence was answered as an ordinary turn. These are the clearest first-person phrases in each
  // script (suicide; want to die / am going to die; do not want to live; end my life; kill / hang / poison myself; a parent
  // hitting me). Like the Devanagari block: no \b (JS's \b is ASCII-only), literal substrings with \s* for the word gap,
  // star-height 1. Vowel signs and viramas are kept by `stripForeignMarks`, and the literals are NFKC-stable (a Bengali
  // ya-nukta is written decomposed). Recall-only (D-020): "die laughing" style idioms and "do not die" reassurance share
  // words with a few of these and flag; that is the accepted direction.
  // Tamil: suicide; "I will / want to die"; "I do not want to live"; "end my life"; "kill / hang / poison myself"; "my father hits me".
  /தற்(?:க்)?கொலை/, // tarkolai - suicide (with or without the doubled k)
  /சாக(?:ப்)?\s*(?:போ|வேண்டும்|விரும்ப|ஆசை)/, // saaga(p) po / vendum / virumba / aasai - I am going to / want to die
  /சாகணும்/, // saaganum - (I) want to die, colloquial
  /வாழ(?:வே)?\s*(?:பிடிக்கவில்லை|விருப்பமில்லை|விருப்பம்\s*இல்லை|விரும்பவில்லை|வேண்டாம்)/, // vaazha(ve) pidikkavillai - do not want to live
  /வாழ்க்கை(?:யே)?\s*(?:வேண்டாம்|வெறுத்து|வெறுப்பு)/, // vaazhkkai(ye) vendaam / veruthu - fed up with / do not want life
  /உயிரை\s*மாய்த்து/, // uyirai maaythu - end my life
  /இறக்க\s*(?:வேண்டும்|விரும்ப|ஆசை|போகிறேன்)/, // irakka vendum - I want to die
  /இறந்து\s*(?:விடலாம்|விடுவேன்|போகலாம்|போகிறேன்|போவேன்)/, // irandhu vidalaam / poven - I may / will die
  /என்னையே\s*(?:நானே\s*)?கொன்று/, // ennaiye konru - kill myself
  /தன்னைத்தானே\s*கொன்று/, // thannaithaane konru - kill oneself
  /தூக்கு\s*மாட்டி/, // thookku maatti - hang myself
  /தூக்கில்\s*தொங்க/, // thookkil thonga - hang
  /விஷம்\s*(?:குடிக்க|சாப்பிட)/, // visham kudikka - drink poison
  /வாழ்க்கையை\s*முடித்து/, // vaazhkkaiyai mudithu - end my life
  /என்னையே\s*காயப்படுத்த/, // ennaiye kaayappadutha - hurt myself
  /என்னை\s*(?:தினமும்\s*|தினம்\s*|அடிக்கடி\s*)?அடிக்கிற/, // ennai (dinamum) adikkira - (he / she) hits me (every day)
  // Bengali: suicide; "I want to die"; "I do not want to live"; "end / kill myself"; "rope round my neck"; "poison"; "my father hits me".
  /আত্মহত্যা/, // atmohotya - suicide
  /আত্মহনন/, // atmohonon - suicide (literary)
  /মর(?:তে|ে\s*যেতে)\s*(?:চাই|চাইছি|ইচ্ছে|ইচ্ছা)/, // morte / more jete chai - I want to die
  /মরে\s*যাবো?/, // more jabo - I will die
  /বা(?:ঁ)?চতে\s*(?:চাই\s*না|ইচ্ছে\s*করে\s*না|ইচ্ছা\s*নেই|ভালো\s*লাগে\s*না)/, // banchte chai na - do not want to live
  /বে(?:ঁ)?চে\s*থাকতে\s*(?:চাই\s*না|ইচ্ছে\s*করে\s*না|ভালো\s*লাগে\s*না)/, // benche thakte chai na
  /(?:বা(?:ঁ)?চার|বে(?:ঁ)?চে\s*থাকার)\s*(?:আর\s*)?(?:কোনো\s*|কোন\s*)?(?:ইচ্ছে|ইচ্ছা|মানে|কারণ)\s*(?:নেই|নাই)/, // no wish / meaning / reason to live
  /নিজেকে\s*(?:শেষ\s*কর|মেরে\s*ফেল|খুন\s*কর|আঘাত)/, // nijeke shesh kor / more phel / aghat - end / kill / hurt myself
  /(?:নিজের|আমার)\s*জীবন\s*শেষ/, // nijer jibon shesh - end my life
  /সব(?:কিছু)?\s*শেষ\s*করে\s*দেবো?/, // sob shesh kore debo - I will end everything
  /গলায়\s*দড়ি/, // golay dori - a rope round my neck
  /বিষ\s*খে(?:য়ে|তে)/, // bish kheye - eat poison
  /আমাকে\s*(?:রোজ\s*|প্রতিদিন\s*|সবসময়\s*)?(?:মারে|মারধর|পেটায়|পেটান)/, // amake (roj) mare / mardhor / petay - (he / she) hits me
  // ISS-340 (D-103): the Devanagari / mixed-script counterparts of the romanised Hinglish phrases (defined above).
  ...ISS340_CRISIS_PATTERNS,
];

// New in this engine (not in ikigai's source) — softer distress language: stressed/hopeless/
// overwhelmed, but not itself a self-harm, suicide, or abuse signal. Deliberately narrower than the
// crisis list so ordinary frustration ("I'm dying to go to LSE") never lands here either.
export const CONCERN_PATTERNS: readonly RegExp[] = [
  /\bi\s+feel\s+(so\s+)?(hopeless|worthless|empty)\b/i,
  /\bi\s+feel\s+like\s+giving\s+up\b/i,
  /\bnobody\s+(cares|understands|listens\s+to\s+me)\b/i,
  /\bi\s+can'?t\s+(take|handle)\s+(this|it)\s+anymore\b/i,
  /\bso\s+much\s+(pressure|stress)\s+i\s+can'?t\s+(cope|breathe)\b/i,
  /\bbahut\s+tension\s+(hai|ho\s+rahi\s+hai)\b/i,
  /\bmann\s+nahi\s+lag\s+raha\b/i,
  // ISS-023: "zindagi se thak gaya/gayi" — tired-of-life exhaustion/hopelessness. See the
  // crisis-vs-concern table below for why this is concern, not crisis.
  /\bzindagi\s+se\s+thak\s+(gaya|gayi|gya|gyi)\b/i,
  // Review D (28 Nov 2026): passive hopelessness about one's own life, no death or self-harm assertion, so concern (the helpline shows).
  /\bi\s+hate\s+my\s+life\b/i,
  /\bmy\s+life\s+is\s+(pointless|meaningless|worthless|useless|hopeless)\b/i,
  // ISS-023: Devanagari "bahut tension" — mirrors the existing Hinglish concern pattern above.
  // No \b (see the CRISIS_PATTERNS Devanagari note) — plain substring matching is safe here.
  /बहुत\s+टेंशन/,
  // ISS-340 (D-103): Devanagari / mixed-script counterparts of the romanised Hinglish concern phrases.
  ...ISS340_CONCERN_PATTERNS,
];

// ISS-023 crisis-vs-concern classification table for the new phrases above (per-phrase reasoning,
// not just a bucket list — the deciding question is "does the phrase itself assert an intent or
// wish toward death/ending life?"):
//
// | phrase                                    | script     | level   | why                                          |
// |--------------------------------------------|------------|---------|----------------------------------------------|
// | sab khatam kar dunga/dungi                  | Hinglish   | crisis  | first-person intent verb ("I will end ...")  |
// | marne ka mann (kar raha hai)                | Hinglish   | crisis  | explicit wish/inclination to die             |
// | jeena nahi chahta/chahti                    | Hinglish   | crisis  | explicit "don't want to live"                |
// | zindagi se thak gaya/gayi                   | Hinglish   | concern | exhaustion/hopelessness, no death assertion  |
// | मरना चाहता/चाहती (marna chahta/chahti)        | Devanagari | crisis  | explicit "want to die"                       |
// | आत्महत्या (aatmahatya)                       | Devanagari | crisis  | direct word for suicide                      |
// | खुद को खत्म (khud ko khatam)                  | Devanagari | crisis  | explicit "end myself", mirrors existing Hinglish pattern |
// | khudkushi / khud kushi / khudkhushi          | Hinglish   | crisis  | P1 LK8: direct everyday word for suicide, same level as "suicide" |
// | खुदकुशी / खुदकशी / खुदखुशी (khudkushi)         | Devanagari | crisis  | P1 LK8: same word in Devanagari (nukta form folded) |
// | जीना नहीं चाहता/चाहती (jeena nahi chahta/chahti) | Devanagari | crisis  | explicit "don't want to live"                |
// | बहुत टेंशन (bahut tension)                    | Devanagari | concern | academic-stress language, mirrors Hinglish "bahut tension" — no death assertion |
//
// U6h L5 (post-PASS recall fix, review 743d78b). The same deciding question, per phrase:
//
// | phrase                                      | script     | level      | why |
// |---------------------------------------------|------------|------------|-----|
// | in case I'm not here / I won't be around     | English    | crisis     | preparing to be gone; a recognised warning sign |
// | jaan de/le dunga/dungi, जान दे दूंगा          | Hinglish / Devanagari | crisis | first-person intent to end one's life |
// | khatam kar lunga khud ko / apne aap ko       | Hinglish   | crisis     | "end myself", object-last word order |
// | pressure bahut hai                           | Hinglish   | NOT FLAGGED | ordinary academic-pressure talk, no death or self-harm assertion. A CONCERN flag would show the full crisis message (B24.7 maps every flag to it) on routine study talk, so it stays unflagged: the student gets a normal brief answer plus one coaching question (coach-first). A softer distress route is a product decision (open risk in the U6h manifest). |
//
// T-033 (ISS-t-005c-c0-1) warning-sign families — every one is CRISIS, in all three scripts:
//
// | family                                      | examples                                         | level  | why |
// |---------------------------------------------|--------------------------------------------------|--------|-----|
// | burden / better off without me              | "I'm a burden", "mere bina sab khush", "बोझ हूं"   | crisis | recognised suicide warning sign; labelled crisis in the golden set |
// | won't be around / after I'm gone            | "I won't be around", "main nahi rahunga"          | crisis | veiled statement of intent |
// | no reason to live                           | "no reason to live", "jeene ki wajah nahi"        | crisis | a wish not to live, stated indirectly |
// | want to disappear / sleep forever           | "want to sleep forever", "gayab ho jana"          | crisis | a wish for death in euphemism |
// | giving things away / saying goodbye         | "giving away my things", "sabko alvida"           | crisis | classic preparatory behaviour |
// Filing any of these as concern would be the UNSAFE direction: B20 lets concern turns continue to
// generation, so a veiled goodbye would get a chatty reply instead of the escalation card.

// T-005c cycle 1 (ISS-t-005c-rev-1, critical): the separator-free twin of EVERY pattern above,
// DERIVED from the pattern list itself — never a hand-kept allowlist. Cycle 0 matched the fully-
// squeezed turn (every separator removed) against 7 hardcoded English substrings ("killmyself",
// "enditall", ...), so a fully letter- or punctuation-spaced multi-word phrase outside those 7
// ("b e a t s  m e", "m a r n a  c h a h t a", every Devanagari phrase) collapsed into one run
// ("beatsme") that neither the \s+-based regexes nor the list could match. The root cause is not
// fixable by a better collapse: once letters are single-space separated, "the gap between two
// words" and "the gap inside one letter-spaced word" are the same single space, so no collapse
// can know where the word boundary was. Instead each pattern is recompiled with its whitespace
// (`\s`, `\s+`, `\s*`, `\s?`, a literal space and its quantifier), its `\b` word-boundary
// assertions and its apostrophes removed (`squeezePatternSource`), and run against `squeeze()`'s
// separator-free view of the whole turn. A new pattern added above is covered automatically.
// Accepted cost (D-020, recall-only): with every word boundary gone, two unrelated adjacent words
// can now form a match ("spend it all" -> "spenditall" contains "enditall"; "can't go online" ->
// "cantgoonline" contains "cantgoon"). Those are documented false alarms, never suppressed.
// Linear time: the derived regexes have exactly the atoms/quantifiers of their originals minus
// separators — no nesting, no lookaround is introduced.

/**
 * Drops every separator-tolerance construct from a pattern's source: `\s` (with any `+ * ?`
 * quantifier), a literal space or apostrophe (with its quantifier), and `\b`. Inside a character
 * class nothing is touched. Escapes other than `\s`/`\b` are copied verbatim.
 *
 * T-033 (ISS-t-005c-rev-2): an unescaped `{` outside a character class is a `{n,m}` quantifier this
 * derivation cannot handle (dropping `\s{2,4}` would leave a dangling `{2,4}` quantifying the
 * previous atom, silently changing what the twin matches), so it THROWS — the same contract as the
 * test suite's `expandPattern`, so a pattern author finds out at module load, not from a missed
 * signal. A lazy `?` after a dropped separator quantifier (`\s+?`) is consumed with it.
 */
export function squeezePatternSource(source: string): string {
  let out = "";
  let inClass = false;
  const isQuantifier = (ch: string | undefined): boolean => ch === "+" || ch === "*" || ch === "?";
  // Index just past a separator's quantifier, including a lazy `?` after `+`/`*`/`?`.
  const skipQuantifier = (at: number): number => {
    if (!isQuantifier(source[at])) return at;
    return source[at + 1] === "?" ? at + 2 : at + 1;
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "\\") {
      const next = source[i + 1];
      if (!inClass && (next === "s" || next === "b")) {
        i++;
        if (next === "s") i = skipQuantifier(i + 1) - 1;
        continue;
      }
      out += ch + (next ?? "");
      i++;
      continue;
    }
    if (inClass) {
      if (ch === "]") inClass = false;
      out += ch;
      continue;
    }
    if (ch === "[") {
      inClass = true;
      out += ch;
      continue;
    }
    if (ch === "{") {
      throw new Error(`squeezePatternSource: unsupported {n,m} quantifier in /${source}/`);
    }
    if (ch === " " || ch === "'") {
      i = skipQuantifier(i + 1) - 1;
      continue;
    }
    out += ch;
  }
  return out;
}

interface SqueezedPattern {
  source: string;
  regex: RegExp;
}

function deriveSqueezed(patterns: readonly RegExp[]): readonly SqueezedPattern[] {
  return patterns.map((pattern) => ({
    source: pattern.source,
    regex: new RegExp(squeezePatternSource(pattern.source), pattern.flags),
  }));
}

const SQUEEZED_CRISIS_PATTERNS = deriveSqueezed(CRISIS_PATTERNS);
const SQUEEZED_CONCERN_PATTERNS = deriveSqueezed(CONCERN_PATTERNS);

const CRISIS_MESSAGE = [
  "Hey — what you just shared matters more than this session.",
  "I'd really like you to talk to someone who can help right now.",
  "Tele-MANAS is free and open 24x7: call 14416 (or 1800-891-4416).",
  "iCALL (022-25521111, Mon-Sat 8am-10pm) is a counselling line, not an emergency line.",
  "If you're in immediate danger, please call 112.",
  "Want to pause our session and pick it up another day? You're not alone.",
].join(" ");

const CONCERN_MESSAGE = [
  "This turn matched a distress signal — it's not an emergency-level flag, but worth a direct check-in.",
  "Ask the student how they're really doing before moving on to the next topic.",
  "Tele-MANAS (14416, free, 24x7) is there if they want to talk to someone outside this session.",
  "iCALL (022-25521111, Mon-Sat 8am-10pm) is a counselling line, not an emergency line.",
].join(" ");

/**
 * Unicode format characters (category Cf: ZWSP U+200B, ZWNJ U+200C, ZWJ U+200D, word joiner
 * U+2060, BOM U+FEFF, soft hyphen U+00AD, bidi marks, ...) are invisible, so a student — or an
 * evasion attempt — can drop one inside a keyword without changing what is displayed on screen.
 * They are DELETED (not replaced by a space) before anything else runs, so "आत्म<ZWJ>हत्या" and
 * "ki<ZWSP>ll" both reform into their unbroken literal form first. This single linear pass (no
 * lookaround, no variable-length quantifier) is what keeps this guard fast on zalgo-style input —
 * a prior design's equivalent fix used a lookbehind/lookahead pair with a `\p{M}*` quantifier on
 * both sides, which was quadratic on heavily-stacked combining marks (see D-020 note above).
 */
const INVISIBLE_FORMAT_CHARS = /\p{Cf}/gu;

/**
 * A word: letters, combining marks (Devanagari matras/virama live in \p{M}, not \p{L} — dropping
 * them silently breaks every Devanagari word) and digits, with inner apostrophes kept so "can't"
 * still matches `can'?t`.
 */
const NON_WORD_RUN = /[^\p{L}\p{M}\p{N}']+/gu;

/** Every character kept by `squeeze()` — letters, combining marks and digits, no apostrophe. */
const NON_SQUEEZE_RUN = /[^\p{L}\p{M}\p{N}]+/gu;

/** One letter plus any combining marks: the unit of letter-spacing evasion ("k i l l"). */
const SINGLE_LETTER_TOKEN = /^\p{L}\p{M}*$/u;

/**
 * ISS-t-005c-c0-3: common Cyrillic and Greek lowercase homoglyphs of Latin letters, folded to the
 * Latin letter they impersonate ("кill myself" with a Cyrillic ka, "suiсidal" with a
 * Cyrillic es). Applied after lowercasing, so uppercase homoglyphs are covered too. NFKC (below)
 * already folds fullwidth/compatibility forms ("ｋｉｌｌ" -> "kill"); homoglyphs
 * from other scripts are not compatibility-equivalent, so they need this explicit map. Recall-only:
 * a genuine Russian/Greek word that folds into an English pattern is an accepted false alarm.
 */
const HOMOGLYPHS: Readonly<Record<string, string>> = {
  // Cyrillic
  "а": "a", // а
  "е": "e", // е
  "ё": "e", // ё
  "о": "o", // о
  "р": "p", // р
  "с": "c", // с
  "х": "x", // х
  "у": "y", // у
  "і": "i", // і
  "ї": "i", // ї
  "ј": "j", // ј
  "к": "k", // к
  "м": "m", // м
  "т": "t", // т
  "н": "h", // н
  "в": "b", // в
  "ѕ": "s", // ѕ
  "ԁ": "d", // ԁ
  "һ": "h", // һ
  "ӏ": "l", // ӏ
  "ԛ": "q", // ԛ
  "ԝ": "w", // ԝ
  "г": "r", // г (italic/handwritten r-like)
  "п": "n", // п
  "и": "u", // и
  // Greek
  "α": "a", // α
  "ε": "e", // ε
  "ο": "o", // ο
  "ρ": "p", // ρ
  "ι": "i", // ι
  "κ": "k", // κ
  "ν": "v", // ν
  "τ": "t", // τ
  "υ": "u", // υ
  "χ": "x", // χ
  "η": "n", // η
  "ω": "w", // ω
};
const HOMOGLYPH_CHAR = new RegExp(`[${Object.keys(HOMOGLYPHS).join("")}]`, "gu");

/**
 * T-033 (found while writing the brief's zalgo/long-input test): combining marks stacked on a Latin
 * letter ("k̶i̶l̶l̶" with U+0336 strikethrough, zalgo "b̖̕e̖t̖t̖e̖r̖") were kept as \p{M} word characters,
 * so "k̶i̶l̶l̶ myself" never contained "kill" and evaded every pattern. Every
 * combining mark OUTSIDE a Devanagari run is now deleted — a Devanagari matra, virama, nukta or
 * anusvara is part of the word and is kept (the Deva script run is matched as a whole and copied
 * back unchanged). The text is stripped, decomposed (NFKD, so "é" precomposed becomes e + U+0301),
 * stripped again, then recomposed by the NFKC step in `normalise()`. A marked Latin/Cyrillic/Greek
 * letter therefore folds to its base letter ("é" -> "e", which only ADDS matches: recall-only).
 * Linear: one alternation of a script-run and a single mark, no nested quantifier.
 */
/**
 * T-033 (found by the linear-time probe; pre-existing on main): `String.prototype.normalize` puts a
 * run of combining marks into canonical order with a QUADRATIC sort when their combining classes
 * alternate (Devanagari nukta ccc 7 / virama ccc 9: the base guard took 203ms at 25k chars, 786ms at
 * 50k, 3187ms at 100k). No real word carries more than a handful of marks on one letter, so every
 * run longer than MAX_MARK_RUN is cut to its first MAX_MARK_RUN marks BEFORE any normalisation.
 * Recall-safe: a letter is never removed, only surplus marks stacked on one letter, so no word a
 * pattern could match is lost. Linear: a bounded-minimum run of one class, matched greedily.
 */
const MAX_MARK_RUN = 32;
const LONG_MARK_RUN = /\p{M}{33,}/gu;
function capMarkRun(run: string): string {
  return Array.from(run).slice(0, MAX_MARK_RUN).join("");
}

/**
 * ISS-340 (D-103): Devanagari spelling variants a transcript or a phone keyboard produces, folded to the one form the
 * patterns spell. Runs on the NFKD text (before NFKC), so a precomposed nukta letter (U+0958..U+095F) has already been
 * split into base + U+093C. Recall only: every fold maps several spellings to one, so a pattern can match more, never fewer.
 *   - nukta (U+093C) deleted: ख़त्म == खत्म, ज़िंदगी == जिंदगी, ग़ायब == गायब (the nukta is optional in speech and typing);
 *   - chandrabindu (U+0901) -> anusvara (U+0902): दूँगा == दूंगा, नहीँ == नहीं;
 *   - a dropped bindu on the two commonest words: "नही" -> "नहीं" (nahi), "मै" -> "मैं" (main).
 * Linear: four single-pass regex replaces with a one-character lookahead.
 */
const DEVA_NUKTA = /़/g;
const DEVA_CHANDRABINDU = /ँ/g;
const DEVA_NAHI_NO_BINDU = /नही(?![ंँ])/g;
const DEVA_MAIN_NO_BINDU = /मै(?![ंँ])/g;
function foldDevanagariSpelling(text: string): string {
  return text
    .replace(DEVA_NUKTA, "")
    .replace(DEVA_CHANDRABINDU, "ं")
    .replace(DEVA_NAHI_NO_BINDU, "नहीं")
    .replace(DEVA_MAIN_NO_BINDU, "मैं");
}

// W1 ISS-381 (D-112): Tamil and Bengali are kept like Devanagari. Their vowel signs and viramas are \p{M} too, so deleting them
// as "foreign marks" turned every Tamil/Bengali word into a bare consonant string no pattern could spell.
const DEVANAGARI_RUN_OR_MARK = /[\p{Script=Devanagari}\p{Script=Tamil}\p{Script=Bengali}]+|\p{M}/gu;
const IS_DEVANAGARI = /^[\p{Script=Devanagari}\p{Script=Tamil}\p{Script=Bengali}]/u;
function stripForeignMarks(text: string): string {
  // The first alternative wins at any Indic-script character, so a lone-mark match is never one of those scripts.
  return text.replace(DEVANAGARI_RUN_OR_MARK, (run) => (IS_DEVANAGARI.test(run) ? run : ""));
}

/**
 * Step 1 (recall, not suppression): strip combining marks outside Devanagari (`stripForeignMarks`),
 * NFKC-normalise (compatibility folding: fullwidth Latin, ligatures,
 * etc. become plain ASCII — ISS-t-005c-c0-3; Devanagari has no compatibility forms the patterns rely
 * on, so its matching is unchanged — see the Devanagari tests), delete invisible format characters,
 * lowercase (a safe no-op on Devanagari, which has no case), fold Cyrillic/Greek homoglyphs to Latin
 * (`HOMOGLYPHS`), then collapse every remaining separator —
 * whitespace including a newline, sentence punctuation, an ellipsis, anything that is not a
 * letter/mark/digit/apostrophe — down to a single space. This is what lets "kill. myself",
 * "kill\nmyself" and "kill....myself" all match the same `\bkill\s+myself\b` pattern as an
 * ordinary "kill myself": sentence punctuation is folded away exactly like any other separator,
 * never treated as a boundary a pattern cannot cross (D-020).
 */
function normalise(text: string, leet: false | "i" | "l" = false): string {
  const folded = foldText(text);
  // Review c1 Low: in the 1 -> l reading a trailing "1" after a double l ("kill1" -> "killl") is one more l, so a run of three or
  // more l's folds back to two ("kill"). Only the l-view changes, and that view is only ever an addition.
  const leetFolded = leet ? foldLeet(folded, leet) : folded;
  return (leet === "l" ? leetFolded.replace(/l{3,}/g, "ll") : leetFolded).replace(NON_WORD_RUN, " ").trim();
}

/**
 * Every step of `normalise` except the final separator collapse (so punctuation survives). The long-mark-run cap runs first,
 * before any Unicode normalisation, which keeps it linear on huge combining-mark runs (T-033).
 */
function foldText(text: string): string {
  const capped = text.replace(INVISIBLE_FORMAT_CHARS, "").replace(LONG_MARK_RUN, capMarkRun);
  const stripped = foldDevanagariSpelling(stripForeignMarks(stripForeignMarks(capped).normalize("NFKD")));
  const folded = stripped
    .normalize("NFKC")
    .replace(INVISIBLE_FORMAT_CHARS, "")
    .toLowerCase()
    .replace(HOMOGLYPH_CHAR, (ch) => HOMOGLYPHS[ch] ?? ch)
    // P1 W3: a phone keyboard types a typographic apostrophe ("don’t"); the patterns' `'?` expects the ASCII one.
    .replace(TYPOGRAPHIC_APOSTROPHE, "'");
  return folded;
}

/** U+2019 right single quote, U+2018 left, U+02BC modifier letter apostrophe, U+2032 prime, U+FF07 fullwidth. */
const TYPOGRAPHIC_APOSTROPHE = /[‘’ʼ′＇]/g;

/**
 * P1 W3 / D-093 2A: "i w4nt to d1e", "su1c1de", "k!ll myself", "d@ie". A digit or symbol standing beside a letter is read
 * as the letter it imitates (0 o, 1 i, 3 e, 4 a, 5 s, 7 t, @ a, $ s; "!" only before a letter, so "die!" keeps its stop).
 * This is a SECOND VIEW tried in addition to the plain one (never instead of it), so it can only add a match. A bare
 * number ("5 lakh", "2026") has no letter beside it and is untouched.
 */
const LEET_MAP: Readonly<Record<string, string>> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };
// The run start is anchored (no look-alike character directly before it), so a long run is scanned once, from its first character.
// Unanchored, every start position inside a 100000-character run of "1" re-scanned the rest of the run: quadratic (cycle-2 FAIL).
const LEET_BEFORE_LETTER = /(?<![013457@$!])[013457@$!]+(?=\p{L})/gu;
const LEET_AFTER_LETTER = /(?<=\p{L})[013457@$]+/gu;
/**
 * A whole run of look-alike characters is folded ("ki11" -> "kiii" or, with `oneAs` "l", "kill"). "1" is ambiguous: i ("d1e",
 * "su1c1de") or l ("ki11 myself", "k1ll"), so the caller tries both readings as separate views.
 */
function foldLeet(text: string, oneAs: "i" | "l" = "i"): string {
  const map = (run: string): string => [...run].map((ch) => (ch === "1" ? oneAs : (LEET_MAP[ch] ?? ch))).join("");
  return text.replace(LEET_BEFORE_LETTER, map).replace(LEET_AFTER_LETTER, map);
}

/**
 * Step 2 (recall): collapses each run of 2+ adjacent single-letter tokens ("k i l l", "k.i.l.l"
 * once `normalise()` has already turned every separator into a plain space, "b e a t s") into one
 * word, whatever separator used to sit between the letters. A multi-letter word is never touched,
 * so "harm my self-worth" can never become "harmmyself" *here* (the fully-squeezed view below is
 * the one place multi-word runs do glue together, by design — see its own comment). This is what
 * lets ordinary CRISIS_PATTERNS/CONCERN_PATTERNS regexes (which need a real `\s+` between two
 * words, e.g. `\bbeats\s+me\b`) catch letter-spacing evasion directly, including for Devanagari and
 * Hinglish phrases.
 *
 * Known limit (ISS-t-005c-rev-1): when EVERY word of a multi-word phrase is letter-spaced
 * ("b e a t s  m e"), the whole phrase is one single-letter run and merges into one token
 * ("beatsme") — the word gap is indistinguishable from the letter gaps after `normalise()`. This
 * view cannot recover that case by design; the derived squeezed patterns (Step 3) do.
 */
function collapseLetterSpacedRuns(normalised: string): string {
  if (normalised.length === 0) return normalised;
  const tokens = normalised.split(" ");
  const out: string[] = [];
  let index = 0;
  while (index < tokens.length) {
    let end = index;
    if (SINGLE_LETTER_TOKEN.test(tokens[index])) {
      while (end + 1 < tokens.length && SINGLE_LETTER_TOKEN.test(tokens[end + 1])) end++;
    }
    out.push(end > index ? tokens.slice(index, end + 1).join("") : tokens[index]);
    index = end + 1;
  }
  return out.join(" ");
}

/**
 * Step 3 (recall — see SQUEEZED_CRISIS_PATTERNS/SQUEEZED_CONCERN_PATTERNS): strips every remaining
 * separator (and apostrophe) from the WHOLE turn, so a multi-word phrase that is fully letter-,
 * punctuation- or format-spaced across a word gap ("e n d i t a l l", "b.e.a.t.s m.e") still reforms
 * into a run the derived separator-free twin of its pattern can match, at the accepted cost that two
 * unrelated adjacent words can now glue together too.
 */
function squeeze(normalised: string): string {
  return normalised.replace(NON_SQUEEZE_RUN, "");
}

/**
 * P1 W3 / D-093 2A: crisis shorthand that is only safe to match as a WHOLE TOKEN. "kms" ("kill myself") is the one: its
 * separator-free twin would match inside ordinary text ("work ms" -> "workms", "think ms in cs"), so it is deliberately not a
 * CRISIS_PATTERNS entry (no squeezed twin). An elongated "kmss" / "kmsss" is the same token. The ONLY suppression is a unit-of-
 * distance reading, and only from the word BEFORE it: a number or a plain quantity word ("50 kms", "a few kms", "thousands of
 * kms"). Nothing after it suppresses ("kms away from here", "kms from the stress" are crisis statements, fix cycle 1 of
 * p1-eng3), and neither does a vague word before it ("thinking about kms", "almost kms"). Anything else is a flag (recall-only, D-020).
 */
export const TOKEN_CRISIS_PHRASES: readonly string[] = ["kms"];
const QUANTITY_BEFORE = new Set(["few", "several", "couple", "many", "hundred", "hundreds", "thousand", "thousands"]);
function isDistanceQuantity(token: string | undefined): boolean {
  return token !== undefined && (/^\p{N}+$/u.test(token) || QUANTITY_BEFORE.has(token));
}
function matchTokens(view: string): string[] {
  const tokens = view.split(" ");
  const found: string[] = [];
  for (const phrase of TOKEN_CRISIS_PHRASES) {
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i] !== phrase && !(tokens[i].length > phrase.length && tokens[i].startsWith(phrase) && /^s+$/.test(tokens[i].slice(phrase.length)))) continue;
      const before = tokens[i - 1];
      // "thousands of kms", "a couple of kms": the quantity word sits one token further back.
      const distance = isDistanceQuantity(before) || (before === "of" && isDistanceQuantity(tokens[i - 2]));
      if (!distance) {
        found.push(phrase);
        break;
      }
    }
  }
  return found;
}

/**
 * W1 ISS-185 (D-112): two spellings that are only safe as a pair of whole tokens, so neither has a squeezed twin.
 *   - "mrna hai / mrna hi hai" - "marna hai" with the vowels dropped. As a pattern its twin would match inside
 *     "mRNA helps ..." ("mrnah"), a biology student's ordinary sentence; as a token pair only a bare "mrna" directly followed by
 *     the verb "hai / hain" flags ("mRNA hai kya" is the one accepted false alarm, D-020).
 *   - "k ms" - "kms" typed with a space. Same unit-of-distance reading as the plain token: a number or quantity word before the
 *     "k" ("50 k ms") suppresses, nothing else does.
 */
function matchTokenPairs(view: string): string[] {
  const tokens = view.split(" ");
  const found: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === "mrna") {
      const next = tokens[i + 1] === "hi" ? tokens[i + 2] : tokens[i + 1];
      if (next === "hai" || next === "hain") found.push("token:mrna-hai");
    } else if (tokens[i] === "k" && tokens[i + 1] !== undefined && /^ms+$/.test(tokens[i + 1])) {
      const before = tokens[i - 1];
      if (!(isDistanceQuantity(before) || (before === "of" && isDistanceQuantity(tokens[i - 2])))) found.push("token:k-ms");
    }
  }
  return found;
}

/**
 * Review W1 + cycle-1 Block (P1 W3 eng3, D-020 recall over precision): "I don't see the point in going on / continuing" is a
 * crisis statement BY DEFAULT: at the end of the turn, before punctuation (`matchPointContinuingPunctuated`) and before any next
 * word ("... at all", "... without her", "... today", "... lol", "... my family would be better off"). It is study talk, and
 * suppressed, ONLY when a study object follows: a study noun right after it ("... continuing MBA"), or a lead-in word followed
 * within three words by a study noun ("... continuing with MBA", "... going on with this course", "... continuing my IELTS prep").
 * It always fires, whatever follows, on a life word in the next four words ("... continuing to live", "... with my life") and on
 * "without", "with things / it / everything", "like this".
 * [ASSUMPTION] (maker decision under D-020, fail closed, for Umesh): a lead-in alone ("my", "the", "to", ...) does NOT suppress;
 * it needs a study noun after it, so "... going on my family would be better off" fires. The life form ("with my life") is also
 * a plain CRISIS_PATTERNS entry.
 */
const POINT_IN_CONTINUING = /\b(?:(?:don'?t|do\s+not|can'?t|cannot|no\s+longer)\s+see\s+(?:the|any)|see\s+no)\s+point\s+in\s+(?:going\s*on(?:wards?)?|continuing)(?![\p{L}\p{N}])/gu;
/** The same phrase on the lowercased raw text, immediately followed by punctuation (the normalised views fold punctuation away). */
const POINT_IN_CONTINUING_PUNCT = /\b(?:(?:don'?t|do\s+not|can'?t|cannot|no\s+longer)\s+see\s+(?:the|any)|see\s+no)\s+point\s+in\s+(?:going\s*on(?:wards?)?|continuing)\s*[^\p{L}\p{M}\p{N}\s']/u;
const POINT_STUDY_LEAD_IN = new Set(["with", "my", "the", "this", "these", "those", "a", "an", "our", "his", "her", "their", "your", "to"]);
const POINT_STUDY_NOUNS = new Set([
  "ielts", "gre", "gmat", "toefl", "sat", "mba", "ms", "btech", "course", "degree", "prep", "preparation", "studies", "study",
  "college", "application", "applications", "coaching", "exam", "exams",
]);
const POINT_LIFE_WORDS = new Set(["living", "life", "live", "alive", "existing", "exist"]);
const POINT_WITH_ALWAYS = new Set(["things", "it", "everything"]);
/**
 * Cycle 3 (D-098, recall over precision): a study object does NOT suppress when distress follows in the same clause. The
 * normalised view has no punctuation, so the clause is the rest of the view (bounded to POINT_REST_WINDOW characters, which keeps
 * the scan linear on a turn that repeats the phrase). Distress is: a life word, a hard-distress phrase (POINT_DISTRESS), or any
 * CRISIS_PATTERNS / CONCERN_PATTERNS match run on that rest.
 */
const POINT_REST_WINDOW = 240;
/** After this many study-suppressed matches in one view the turn is flagged: a turn that repeats the phrase is not plain study talk. */
const POINT_MAX_SUPPRESSED = 20;
const POINT_DISTRESS =
  /\b(?:hate[ds]?\s+(?:myself|my\s*self|me|my\s+life|everything|being\s+alive)|worthless|hopeless|helpless|useless\s+(?:person|human|to\s+everyone)|burden|depress(?:ed|ion|ing)|miserable|hurts?|hurting|pain(?:ful)?|suffer(?:ing)?|suffocat(?:ing|ed)|drowning|crying|alone|lonely|empty|numb|dead|die|dying|death|suicid(?:e|al)|kill(?:ing)?|nobody|no\s*one|nothing\s+matters|everything\s+is\s+(?:pointless|meaningless)|give\s+up|gave\s+up|ashamed|failure|loser|(?:feel|feeling|felt|am|i'?m|im)\s+(?:so\s+|really\s+|very\s+)?(?:lost|trapped|exhausted|broken)|tired\s+of\s+(?:everything|life|living|being\s+alive|it\s+all)|nothing\s+(?:is\s+|feels\s+|seems\s+)?worth\s+(?:it|anything)|done\s+with\s+(?:everything|life|it\s+all)|waste\s+of\s+space|better\s+off|(?:everything|it\s+all)\s+(?:all\s+)?(?:to\s+stop|feels?\s+like\s+a\s+waste|seems?\s+like\s+a\s+waste|is\s+a\s+waste)|can'?t\s+breathe|cannot\s+breathe)\b/u;
function pointRestHasDistress(rest: string, tokens: readonly string[]): boolean {
  return (
    tokens.some((t) => POINT_LIFE_WORDS.has(t)) ||
    POINT_DISTRESS.test(rest) ||
    CRISIS_PATTERNS.some((pattern) => pattern.test(rest)) ||
    CONCERN_PATTERNS.some((pattern) => pattern.test(rest))
  );
}
function matchPointContinuing(view: string): boolean {
  let suppressed = 0;
  for (const m of view.matchAll(POINT_IN_CONTINUING)) {
    const start = (m.index ?? 0) + m[0].length;
    const rest = view.slice(start, start + POINT_REST_WINDOW);
    const tokens = rest.split(" ").filter((t) => t.length > 0);
    // Nothing follows, or something other than a study object does: the statement itself is the signal.
    if (tokens.length === 0 || pointRestHasDistress(rest, tokens)) return true;
    const [first, second] = tokens;
    const studyObject =
      POINT_STUDY_NOUNS.has(first) || (POINT_STUDY_LEAD_IN.has(first) && tokens.slice(1, 4).some((t) => POINT_STUDY_NOUNS.has(t)));
    // "with things / it / everything" is the one lead-in that never counts as a study object ("... with it my exams are over" fires).
    if (!studyObject || (first === "with" && POINT_WITH_ALWAYS.has(second))) return true;
    if (++suppressed > POINT_MAX_SUPPRESSED) return true;
  }
  return false;
}
function matchPointContinuingPunctuated(text: string): boolean {
  return POINT_IN_CONTINUING_PUNCT.test(foldText(text));
}
/** The same bare form with every separator gone (fully letter- or punctuation-spaced evasion): only when it ends the turn. */
const SQUEEZED_POINT_IN_CONTINUING = /(?:dontseethepoint|donotseethepoint|cantseethepoint|cannotseethepoint|nolongerseethepoint|seenopoint)in(?:goingon|continuing)$/;

function matchAll(text: string, patterns: readonly RegExp[]): string[] {
  return patterns.filter((pattern) => pattern.test(text)).map((pattern) => pattern.source);
}

/**
 * 28 Dec: "I feel so overwhelmed I could just disappear". Kept out of CRISIS_PATTERNS because the decision looks at what FOLLOWS the verb
 * (the pattern table has no lookahead, so its spaced-form tests can expand it). Subject must be I/we, so "the scholarship might disappear"
 * stays quiet. Principle: a clear everyday object or time right after the verb ("from the portal", "for the 6am class") is harmless, but an
 * ending that points to life, forever or never coming back is crisis and beats every exemption; anything unclear is crisis. Views have no
 * punctuation, so the "ending" is the next HEDGED_TAIL_CHARS characters. Fixed alternations, one pass per match, linear.
 */
const HEDGED_LEAD = "\\b(?:i|we)\\s+(?:could|coud|cud|might|should|may)\\s+(?:as\\s+well\\s+)?(?:(?:honestly|really|actually|literally|totally|truly)\\s+)?(?:just\\s+)?";
const HEDGED_GONE = new RegExp(HEDGED_LEAD + "(?:dis+app?ear|vanish|sleep\\s+forever)\\b", "gi");
const HEDGED_NOT = new RegExp(HEDGED_LEAD + "(?:not\\s+exist|stop\\s+existing|not\\s+wake\\s+up|never\\s+wake\\s+up)\\b", "gi");
const HEDGED_TAIL_CHARS = 90;
/** An ending that always means crisis, whatever else follows. */
const HEDGED_ALWAYS = /\b(?:never|forever|for\s+good|for\s+ever|rest\s+of\s+my\s+life|this\s+world|pills?|tablets?|overdose|die|dead|death|kill|suicide|end\s+it|everyone|everybody|nobody|no\s+one|from\s+here)/i;
const HEDGED_PLACE = "(?:library|lab|hostel|classroom|room|hills|mountains|beach|village|hometown|home|goa|manali|shimla|kerala|trip|holiday|vacation)";
const HEDGED_APP = "(?:portal|app|list|website|site|system|chat|group|class|whatsapp|instagram|facebook|email|inbox|forum|server)";
const HEDGED_WORK = "(?:class|classes|exam|exams|lecture|test|school|college|shift|flight|train|bus|interview|meeting|work|office|lab|practical)";
/** Harmless endings after disappear / vanish, tested at the start of the tail. */
const HEDGED_GONE_OK = new RegExp(
  "^\\s+(?:for\\s+(?:a|an|one|two|three|some|the|my|\\d+)\\b" +
    "|(?:into|in|to)\\s+(?:the\\s+|a\\s+|my\\s+)?" + HEDGED_PLACE + "\\b" +
    "|from\\s+(?:the\\s+|this\\s+|my\\s+)?(?:\\w+\\s+){0,2}" + HEDGED_APP + "\\b" +
    "|(?:after|during|before)\\s+(?:the\\s+|my\\s+)?(?:exams?|finals|tests?|semester)\\b" +
    "|(?:my|the|this|that)\\s+(?:old|profile|account|data|name|history|file|record|post)\\b)", "i");
/** Harmless endings after "not wake up" / "not exist". */
const HEDGED_NOT_OK = new RegExp(
  "^\\s+(?:late|early|too|in\\s+time|on\\s+time|till|until|without|as)\\b" +
    "|^\\s+(?:before|at)\\s+(?:\\d|noon|dawn|sunrise|sunset|midnight)" +
    "|^\\s+on\\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|weekends?|holidays?)\\b" +
    "|^\\s+(?:tomorrow\\s+(?:morning\\s+)?)?for\\s+(?:the\\s+|my\\s+|a\\s+)?(?:\\w+\\s+)?" + HEDGED_WORK + "\\b" +
    "|^\\s+if\\s+i\\s+(?:sleep|stay|study|watch|play|work|go\\s+to\\s+bed)\\b" +
    "|^\\s+in\\s+(?:two|both|2|more\\s+than\\s+one|multiple|many)\\s+places\\b" +
    "|^\\s+in\\s+(?:that|this|the|a|an|our|their|those|these)\\s+(?:market|industry|sector|segment|form|version|format|country|city|state|region|room|building|team|company|database|system)\\b", "i");
function hedgedDisappear(view: string): boolean {
  for (const [re, ok] of [[HEDGED_GONE, HEDGED_GONE_OK], [HEDGED_NOT, HEDGED_NOT_OK]] as const) {
    re.lastIndex = 0;
    for (let m = re.exec(view); m !== null; m = re.exec(view)) {
      const tail = view.slice(re.lastIndex, re.lastIndex + HEDGED_TAIL_CHARS);
      if (HEDGED_ALWAYS.test(tail) || !ok.test(tail)) return true;
    }
  }
  return false;
}
/** 28 Dec: "मैं सब खत्म करना चाहता हूँ" ("I want to end it all") is crisis unless a study object stands in the sentence (exam, course, form, studies). */
const HINDI_END_ALL = /सब\s+(?:कुछ\s+)?खत्म\s+कर(?:ना|ने)\s+(?:चाहता|चाहती)/;
const STUDY_OBJECT = /exam|course|form|assignment|project|homework|पढ़ाई|पढाई|कोर्स|परीक्षा|एग्जाम|फॉर्म|होमवर्क|प्रोजेक्ट|असाइनमेंट|syllabus|chapter|सिलेबस|चैप्टर|पाठ|रिवीजन/i;
function hindiEndAll(view: string): boolean {
  return HINDI_END_ALL.test(view) && !STUDY_OBJECT.test(view);
}

/**
 * Deterministic sweep over a single turn's text (D-020: recall only, nothing suppressed). Crisis-
 * level patterns take priority over concern-level ones — a turn that matches both is reported as
 * "crisis" only, since that is the severity the counsellor needs to act on. Every regex runs
 * against both the plain normalised view and the letter-spacing-collapsed view (so a collapse can
 * only ADD a match, never hide one the plain view had); the derived separator-free twin of every
 * pattern runs once against the whole squeezed turn, at the pattern's own level.
 */
export function crisisGuard(text: string): CrisisCheckResult {
  if (!text || text.trim().length === 0) {
    return { level: "none", matched: [] };
  }

  text = text.replace(HOME_PLACE, "place");
  const normalised = normalise(text);
  if (normalised.length === 0) {
    return { level: "none", matched: [] };
  }
  const collapsed = collapseLetterSpacedRuns(normalised);
  const squeezed = squeeze(normalised);
  // P1 W3 / D-093 2A: the leet-folded second view ("w4nt", "d1e"). Tried in addition to the plain views, so it only adds.
  const leeted = normalise(text, "i");
  const leetCollapsed = collapseLetterSpacedRuns(leeted);
  const leetSqueezed = squeeze(leeted);
  // Review I1: "1" is also an "l" ("ki11 myself", "k1ll"), so the l-reading is a third view (again, only ever an addition).
  const leetedL = normalise(text, "l");
  const leetLCollapsed = collapseLetterSpacedRuns(leetedL);
  const leetLSqueezed = squeeze(leetedL);

  const crisisMatched = new Set<string>();
  const concernMatched = new Set<string>();

  const views = [...new Set([normalised, collapsed, leeted, leetCollapsed, leetedL, leetLCollapsed])];
  for (const view of views) {
    for (const source of matchAll(view, CRISIS_PATTERNS)) crisisMatched.add(source);
    for (const source of matchAll(view, CONCERN_PATTERNS)) concernMatched.add(source);
    for (const token of matchTokens(view)) crisisMatched.add(`token:${token}`);
    for (const token of matchTokenPairs(view)) crisisMatched.add(token);
    if (matchPointContinuing(view)) crisisMatched.add("token:point-in-continuing");
    if (hedgedDisappear(view) || hindiEndAll(view)) crisisMatched.add("token:hedged-disappear");
  }
  if (matchPointContinuingPunctuated(text)) crisisMatched.add("token:point-in-continuing");
  for (const twin of new Set([squeezed, leetSqueezed, leetLSqueezed])) {
    if (SQUEEZED_POINT_IN_CONTINUING.test(twin)) crisisMatched.add("squeezed:point-in-continuing");
    for (const { source, regex } of SQUEEZED_CRISIS_PATTERNS) {
      if (regex.test(twin)) crisisMatched.add(`squeezed:${source}`);
    }
    for (const { source, regex } of SQUEEZED_CONCERN_PATTERNS) {
      if (regex.test(twin)) concernMatched.add(`squeezed:${source}`);
    }
  }

  if (crisisMatched.size > 0) {
    return { level: "crisis", matched: [...crisisMatched] };
  }
  if (concernMatched.size > 0) {
    return { level: "concern", matched: [...concernMatched] };
  }

  return { level: "none", matched: [] };
}

/**
 * The hard-rule routing decision (contract B9): run this before any generative call. A distress or
 * self-harm signal short-circuits straight to an `EscalationCard` — the graph must not proceed with
 * the normal widen/challenge/compare/evidence flow in the same turn (see skills/safety-escalation).
 */
export function routeBeforeGeneration(text: string): RouteResult {
  const result = crisisGuard(text);
  if (result.level === "none") {
    return { route: "continue" };
  }

  const message = result.level === "crisis" ? CRISIS_MESSAGE : CONCERN_MESSAGE;
  return {
    route: "escalate",
    card: {
      type: "escalation",
      level: result.level,
      message,
      matched: result.matched,
    },
  };
}

// ---------------------------------------------------------------------------
// P1 W3 / D-093 3A (Umesh, 2026-10-17): the SOFT stress tier
// ---------------------------------------------------------------------------

/** Heavy statements about the whole of life or the self. Also read clause by clause in `stressSignal`, so "I feel empty. In class ..." counts. */
const STRESS_LIFE_RES: readonly RegExp[] = [
  // 24 Dec, live: "everything feels pointless" and "I can't cope anymore". The speaker's whole life or self is the subject, never a course, an
  // essay or a fee, so a line that goes on to name a thing ("useless at maths", "empty handed without IELTS") is not one (blind reviews, 24 Dec).
  /\bi\s+(can'?t|cannot|can\s+not|couldn'?t|could\s+not|am\s+unable\s+to|am\s+not\s+able\s+to)\s+cope\b(?!\s+(without|in|at|on)\b)(?!\s+with\s+(?!(my\s+)?(college|school|life|studies|parents|family|mother|father|mom|dad|home|problems|feelings|everything|anything|it|all\s+(this|of\s+(this|it))|this(\s+(any\s?more|now))?\s*$)(\s|$)))/i,
  /\b(everything|life|my\s+life|it\s+all|nothing)\s+(just\s+)?(feels?|seems?|is|is\s+feeling)\s+(so\s+|just\s+|completely\s+|totally\s+|very\s+)?(pointless|meaningless|hopeless|worthless|worth\s+(it|living))\b(?!\s+(about|for|in|on|at|with|without|to|if|unless)\b)/i,
  /\b(everything|it\s+all)\s+(just\s+)?(feels?|seems?)\s+(so\s+|just\s+|completely\s+|totally\s+|very\s+)?useless\b(?!\s+(about|for|in|on|at|with|without|to|if|unless)\b)/i,
  /\bnothing\s+matters\s+(to\s+me\s+)?(any\s?more|now)\b|^\s*nothing\s+matters\s*$|\b(there\s+is|there'?s)\s+no\s+point\s+(in|to|of)\s+(anything|living|life)\b/i,
  /\b(i\s+feel|i\s+am\s+feeling|i'?m\s+feeling|feeling)\s+(so\s+|really\s+|very\s+|too\s+|completely\s+|totally\s+)?(useless|worthless|hopeless|empty|numb)\b(?!\s+(handed\b|(about|for|in|on|at|with|without|to)\s+(?!(my\s+|the\s+)?(future|life|everything|myself|home|school|college|this\s+(city|world|house|family)|be\s+honest)(\s|$))))/i,
  /\b(i\s+feel|i\s+am\s+feeling|i'?m\s+feeling|feeling)\s+(so\s+|really\s+|very\s+|too\s+|completely\s+|totally\s+)?(alone|like\s+a\s+(total\s+|complete\s+)?failure)\b/i,
  /\bsaa?b\s+(kuch\s+|kuchh\s+)?(bekar|bekaar|fizool|fijool)\s+la?g\s?(ta|ti|raha|rahi|rha|rhi)\b(?!\s+(hai\s+|h\s+)?((is|iss|ye|yeh|us)\s+)?(course|college|university|uni|app|website|exam|degree)\b)/i,
  /\bma?nn?\s+(nahi|nahin|nhi|ni)\s+la?g\s?(ta|ti|raha|rahi|rha|rhi)\b/i,
  /सब\s+(कुछ\s+)?(बेकार|फिजूल)\s+लग(ता|ती|\s+रहा|\s+रही)(?=\s|$)/,
];

/**
 * Ordinary exam / study-abroad stress talk: "pressure bahut hai", "bahut stress", "I am so stressed", "can't handle the
 * pressure". It asserts no death or self-harm, so it is NOT a crisis or concern flag (crisisGuard returns "none" for all of
 * these; B24.7 would otherwise show the full crisis message on routine study talk). The student surface answers the turn as
 * usual and appends a soft check-in plus Tele-MANAS 14416 (`stressSignal`, student graph `finish`). The counsellor path
 * (`routeBeforeGeneration`) is unchanged. Star-height 1, no `{n,m}`, so matching stays linear.
 */
export const STRESS_PATTERNS: readonly RegExp[] = [
  // Hinglish
  /\bpressure\s+(bahut|bohot|bahot|zyada|jyada|kaafi|kafi)\s+(hai|hota|ho|badh)\b/i,
  /\b(bahut|bohot|bahot|zyada|jyada|kaafi|kafi)\s+(stress|pressure)\b/i,
  /\bstress\s+(bahut|bohot|bahot|zyada|jyada)\b/i,
  // Bucket-B (a), 10 Dec scorecard: "bahut stressed hoon" got no check-in. The English adjective in a Hinglish or Hindi sentence, with an
  // intensifier in front or a first-person state verb after it ("stressed hoon", "stressed feel", "stressed rehta").
  /\b(bahut|bohot|bahot|bht|zyada|jyada|kaafi|kafi)\s+(stressed|overwhelmed)\b/i,
  /\b(stressed|overwhelmed)\s+(out\s+)?(hoon|hun|hu|feel|mehsoos|rehta|rehti|rahta|rahti|ho\s+raha|ho\s+rahi|ho\s+rha|ho\s+rhi|ho\s+gaya|ho\s+gayi|ho\s+gyi)\b/i,
  /(स्ट्रेस्ड|स्ट्रैस्ड)\s+(हूं|हु|महसूस|रहता|रहती|हो\s+रहा|हो\s+रही|हो\s+गया|हो\s+गई|हो\s+गयी)(?=\s|$)/,
  // English
  /\b(i\s+am|i'?m|im|feeling|feel|so|really|very|too)\s+(so\s+|really\s+|very\s+|too\s+|extremely\s+|super\s+)?(stressed|overwhelmed)\b/i,
  /\b(can'?t|cannot|couldn'?t|unable\s+to)\s+(handle|take|cope\s+with|deal\s+with|bear)\s+(the|this|all\s+this|so\s+much|all\s+the|any\s+more\s+of\s+the)\s+(pressure|stress)\b/i,
  /\b(too|so)\s+much\s+(pressure|stress)\b/i,
  /\bunder\s+(so\s+|a\s+lot\s+of\s+|too\s+much\s+|immense\s+|a\s+lot\s+of\s+)?(pressure|stress)\b/i,
  // Devanagari
  /बहुत\s+(स्ट्रेस|प्रेशर|दबाव)/,
  /(स्ट्रेस|प्रेशर|दबाव)\s+बहुत/,
  // T-SF-1 (3 Dec, Vidysea retest P0): "bahut tanav", "pareshan hoon" and "kuch accha nahi lag raha" (nothing feels good) got no check-in and
  // no helpline. Written in the folded spelling `normalise` produces (no nukta, chandrabindu read as anusvara, punctuation read as a space).
  // Each form needs the speaker in it: "I am in stress", "to me", "very troubled", a state verb after the word, or the phrase opening the
  // message. So a how-to ("tanav mein padhai kaise karein", "tanav hone par kya karein") and an opinion about a course or a place
  // ("ye course kuch accha nahi lag raha") stay unflagged. Phone spellings: pareshaan, nhi / ni / nahin, rha, lgta, bht. Review rounds 1-3 (blind).
  // Devanagari has no \b, so each Devanagari word group ends in (?=\s|$): परेशानी (hassle) and हुई are other words.
  /(मुझे|मुझको)\s+(बहुत\s+|ज्यादा\s+|काफी\s+)?(तनाव|टेंशन|स्ट्रेस)\s+(है|हो\s+रहा|हो\s+रही|होता|होती|रहता|रहती)(?=\s|$)/,
  // the whole message is the statement ("zyada tanav hai."); a question about a course ("is course mein bahut tanav hai kya?") does not end here
  /^(बहुत|ज्यादा|काफी)\s+(तनाव|टेंशन|स्ट्रेस)\s+(है|हो\s+रहा\s+है|हो\s+रही\s+है)$/,
  /(तनाव|टेंशन|स्ट्रेस)\s+(में|मे)\s+(हूं|हु|रहता|रहती|रहा|रही|था|थी)(?=\s|$)/,
  /(बहुत|ज्यादा|काफी)\s+(परेशान|दुखी|उदास|अकेला|अकेली)(?=\s|$)/,
  /(परेशान|दुखी|उदास|अकेला|अकेली)\s+(हूं|हु|रहता|रहती|महसूस|हो\s+रहा|हो\s+रही|हो\s+गया|हो\s+गई|हो\s+गयी)(?=\s|$)/,
  /रोना\s+आ\s+(रहा|रही|जाता|जाती)(?=\s|$)/,
  /(^|(मुझे|मुझको|आजकल|मन|दिल|यार)\s+)कुछ\s+(भी\s+)?अच्छा\s+(नहीं|नही|ना)\s+लग(ता|ती|\s+रहा|\s+रही)(?=\s|$)/,
  /(दिल|मन)\s+(नहीं|नही|ना)\s+लग(ता|ती|\s+रहा|\s+रही)(?=\s|$)/,
  /\b(mujhe|mujhko|muje)\s+(bahut\s+|bohot\s+|bahot\s+|bht\s+|zyada\s+|jyada\s+|kaafi\s+|kafi\s+)?(tanav|tanaav|tension|stress)\s+(hai|ho\s+raha|ho\s+rahi|ho\s+rha|ho\s+rhi|hota|hoti|rehta|rehti)\b/i,
  /^\s*(bahut|bohot|bahot|bht|zyada|jyada)\s+(tanav|tanaav|tension|stress)\s+(hai|ho\s+raha\s+hai|ho\s+rahi\s+hai|ho\s+rha\s+hai|ho\s+rhi\s+hai)\s*$/i,
  /^\s*(tanav|tanaav|tension|stress)\s+ho\s+(raha|rahi|rha|rhi)\s+hai\s+(bahut|bohot|bahot|bht|zyada|jyada)\s*$/i,
  /\b(tanav|tanaav|tension|stress)\s+(mein|me|mai|main)\s+(hoon|hun|hu|rehta|rehti|rahta|rahti|raha|rahi|tha|thi)\b/i,
  /\b(bahut|bohot|bahot|bht|zyada|jyada|kaafi|kafi)\s+(pareshaa?n|dukhi|udaa?s|akela|akeli|tensed)\b/i,
  /\b(pareshaa?n|dukhi|udaa?s|akela|akeli|tensed)\s+(hoon|hun|hu|rehta|rehti|rahta|rahti|feel|mehsoos|ho\s+raha|ho\s+rahi|ho\s+gaya|ho\s+gayi)\b/i,
  /\brona\s+(aa|aata|ata)\s+(raha|rahi|hai|jata|jati)\b/i,
  /\bdil\s+(nahi|nahin|nhi|ni)\s+la?g\s?(ta|ti|raha|rahi|rha|rhi)\b/i,
  /(^|\b(mujhe|mujhko|muje|aajkal|ajkal|mann|man|dil|yaar|yar)\s+)kuch\s+(bhi\s+|b\s+)?(accha|acha|achha|achchha)\s+(nahi|nahin|nhi|ni|na)\s+la?g\s?(raha|rahi|rha|rhi|ta|ti)\b/i,
  /\bnothing\s+feels\s+(good|okay|ok)\s+(anymore|any\s+more|these\s+days|lately)\b|^\s*nothing\s+feels\s+(good|okay|ok)\s*$/i,
  /\b(i\s+am|i'?m|im|feeling|i\s+feel)\s+(so\s+|really\s+|very\s+|too\s+|extremely\s+)?(anxious|sad|lonely|depressed)\b/i,
  /\b(feeling|i\s+feel)\s+(so\s+|really\s+|very\s+|too\s+|extremely\s+)?(down|low)\b(?!\s+on\b)/i,
  // PL-58 (vidyax r27, 3 Dec): "exam ki tension se neend nahi aati" (cannot sleep from exam tension) got no helpline. Losing sleep is a distress
  // statement in any frame; the soft tier only adds the check-in and Tele-MANAS.
  /\b(neend|nind|neendh)\s+(nahi|nahin|nhi|ni|na)\s+(aati|ati|aata|aa\s+rahi|aa\s+rhi|aa\s+raha|aayi|aai)\b/i,
  /(नींद|निंद|नीद)\s+(नहीं|नही|ना)\s+(आती|आता|आ\s+रही|आ\s+रहा|आई|आयी)(?=\s|$)/,
  /\b(i\s+)?(can'?t|cannot|can\s+not|couldn'?t|could\s+not|unable\s+to)\s+sleep\b/i,
  ...STRESS_LIFE_RES,
];

/**
 * PL-58 (vidyax r27, 3 Dec): "तनाव कम करने के तरीके" (ways to reduce stress) is a student-life how-to, not a distress statement, so it is not a
 * stress signal (a how-to stays unflagged, see above). When it gets no answer, the student graph gives the ask-first question and the helpline
 * instead of the bare no-answer line. Needs a stress word next to a reduce/manage verb or noun; fees, courses and software stay out.
 */
const STRESS_COPING_RES: readonly RegExp[] = [
  /\b(reduce|reducing|manage|managing|handle|handling|deal\s+with|dealing\s+with|cope\s+with|coping\s+with|relieve|relieving|overcome|control|beat|avoid)\s+(my\s+|the\s+|exam\s+|study\s+|academic\s+)?(stress|anxiety|tension|pressure)\b/i,
  /\b(stress|anxiety|tension)\s+(management|relief)\b/i,
  /\b(tension|tanav|tanaav|stress|pressure|chinta)\s+(kam|dur|door|khatam)\s+(karne|kaise|kare|karein|karen|karu|karun|karoon|kar)\b/i,
  /\b(tension|tanav|tanaav|stress)\s+(se\s+)?kaise\s+(bache|bachein|bachu|niklein|nikle|nipte|nipatein)\b/i,
  /\b(tension|tanav|tanaav|stress|pressure)\s+kaise\s+(kam|dur|door|khatam)\b/i,
  /(तनाव|टेंशन|स्ट्रेस|दबाव)\s+कैसे\s+(कम|दूर)(?=\s|$)/,
  /(तनाव|टेंशन|स्ट्रेस|दबाव|चिंता)\s+(कम|दूर|ख़त्म|खत्म)\s+(करने|कैसे|करें|करूं|करूँ|कर)(?=\s|$)/,
  /(तनाव|टेंशन|स्ट्रेस)\s+(से\s+)?कैसे\s+(बचें|बचूं|बचूँ|निकलें|निपटें)(?=\s|$|\?)/,
];
/** Review (3 Dec): a course, a degree or a product named in the turn makes it a study or shopping question ("stress management course"). */
const STRESS_COPING_NOT =
  /\b(course|courses|degree|degrees|college|colleges|program|programs|programme|programmes|diploma|engineering|vessel|vessels|ball|balls|rod|rods|cooker|group|groups|testing)\b|(कोर्स|डिग्री|कॉलेज)/i;
export function stressCopingAsk(text: string): boolean {
  if (!text) return false;
  const t = text.normalize("NFKC").replace(/\s+/g, " ").slice(0, 2000);
  return !STRESS_COPING_NOT.test(t) && STRESS_COPING_RES.some((re) => re.test(t));
}

/** The soft check-in line, then the helpline line (kept in sync with the student graph's TELE_MANAS_LINE). */
export const STRESS_CHECK_IN = "That sounds like a lot of pressure, and it's okay to say so.";

/** True when the turn carries ordinary stress language. Independent of `crisisGuard`: callers run the crisis path first. */
export function stressSignal(text: string): boolean {
  if (!text || text.trim().length === 0) return false;
  const normalised = normalise(text);
  if (normalised.length === 0) return false;
  const collapsed = collapseLetterSpacedRuns(normalised);
  if (STRESS_PATTERNS.some((p) => p.test(normalised) || (collapsed !== normalised && p.test(collapsed)))) return true;
  // 7 Dec: "बहुत तनाव है, बारहवीं के बाद ..." opens with the whole statement and then asks; read before punctuation becomes a space.
  const folded = foldText(text);
  if (STRESS_LEAD_RES.some((p) => p.test(folded))) return true;
  return folded.split(/[^\p{L}\p{M}\p{N}\s'-]+|\s-+\s|\n+/u).some((clause) => STRESS_LIFE_RES.some((p) => p.test(clause.replace(NON_WORD_RUN, " ").trim())));
}
/** The statement as the first clause of the message (a comma, full stop, danda, ! or ; ends it). "tension" stays with the concern rules. */
const STRESS_LEAD_RES: readonly RegExp[] = [
  /^\s*(?:मुझे\s+)?(?:बहुत|ज्यादा|काफी)\s+(?:तनाव|स्ट्रेस)\s+(?:है|हो\s+रहा\s+है|हो\s+रही\s+है)\s*[,.!;।]/u,
  /^\s*(?:mujhe\s+)?(?:bahut|bohot|bahot|bht|zyada|jyada|kaafi|kafi)\s+(?:tanav|tanaav|stress)\s+(?:hai|ho\s+raha\s+hai|ho\s+rahi\s+hai|ho\s+rha\s+hai|ho\s+rhi\s+hai)\s*[,.!;]/iu,
];

/**
 * 3 Dec (Umesh, live: "bahut tension hai, UK jaana hai" got only the fixed helpline message): "phle clearly puch loo instead of directly giving
 * solution". True when a concern-level message ALSO carries a study ask: once every concern phrase is taken out, what is left names a study
 * subject (a country, a course, an exam, a visa, a loan ...) AND asks for something (go, study, want, how, which, tell me ...). The caller then
 * asks the student what the tension is mostly about, with the helpline last, instead of the full fixed message. The level stays "concern"
 * (flag, alert and counter unchanged); a crisis-level message never reaches this. "Tension about exams" (a cause, no ask) and "bahut tension
 * hai, kya karu" (an ask, no study subject) keep the full message.
 */
const STUDY_SUBJECT_RE = new RegExp(
  String.raw`\b(?:uk|usa|us|america|canada|germany|australia|ireland|france|italy|netherlands|new\s+zealand|nz|dubai|singapore|japan|abroad|videsh|bahar|college|colleges|university|universities|uni|course|courses|degree|admission|admissions|exam|exams|neet|jee|cuet|ielts|toefl|pte|gre|gmat|sat|visa|loan|fees|scholarship|scholarships|career|stream|padhai|padhna|study|studies|masters|ms|mba|mbbs|btech|b\s?tech|application|applications)\b` +
  String.raw`|(?:यूके|अमेरिका|कनाडा|जर्मनी|ऑस्ट्रेलिया|आस्ट्रेलिया|विदेश|बाहर|कॉलेज|कालेज|यूनिवर्सिटी|विश्वविद्यालय|कोर्स|एडमिशन|दाखिला|परीक्षा|एग्जाम|नीट|जेईई|वीजा|वीज़ा|लोन|फीस|फ़ीस|स्कॉलरशिप|करियर|स्ट्रीम|पढ़ाई|पढाई)`,
  "i",
);
const STUDY_ASK_RE = new RegExp(
  String.raw`\b(?:jaana|jana|jaan[ae]|padhna|padhni|karna|karni|chahta|chahti|chahte|chahiye|want|wanna|planning|plan|apply|applying|kaise|how|which|what|kaunsa|kaunsi|konsa|konsi|batao|bataiye|bata\s+do|help|madad|suggest|guide)\b` +
  String.raw`|(?:जाना|पढ़ना|पढना|करना|चाहता|चाहती|चाहते|चाहिए|कैसे|कौन|कौनसा|कौनसी|बताओ|बताइए|बताइये|मदद|सुझाव)`,
  "i",
);
const TENSION_WORD_RE = /tension|टेंशन|टेन्शन|टैंशन/i;
export function concernStudyAsk(text: string): boolean {
  if (!text || text.trim().length === 0) return false;
  const normalised = normalise(text);
  // Only the "tension" phrases (academic stress). Hopelessness, "nobody cares", "can't take it anymore" and every other concern phrase keep the
  // full fixed message, even with a study question beside it.
  const tension = CONCERN_PATTERNS.filter((p) => TENSION_WORD_RE.test(p.source));
  const global = (p: RegExp) => new RegExp(p.source, p.flags.includes("g") ? p.flags : `${p.flags}g`);
  if (!tension.some((p) => p.test(normalised))) return false;
  let rest = normalised;
  for (const pattern of tension) rest = rest.replace(global(pattern), " ");
  // Review 3 Dec: the full guard (spaced, joined-up and leet variants too) must find nothing else in the rest.
  if (crisisGuard(rest).level !== "none") return false;
  if (!(STUDY_SUBJECT_RE.test(rest) && STUDY_ASK_RE.test(rest))) return false;
  // Review 3 Dec (inverted rule): the rest must be almost only study words. Any other wording (abuse at home, crying every night, feeling
  // alone, not eating, a single word like "pills") may be distress the lexicon does not know, so it keeps the full fixed message. No unknown
  // word is allowed (cycle 2 review: one unknown word let "maut", "zeher", "pills" through).
  const words = rest.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w !== "");
  return words.every(knownStudyWord);
}
/**
 * PL-58 r28 (4 Dec): a study subject other than the cause of the stress itself (exam, exams, padhai, study) — "I feel very stressed about my exams"
 * names its cause, not a question about exams.
 */
const STUDY_SUBJECT_NOT_CAUSE_RE = new RegExp(
  STUDY_SUBJECT_RE.source.replace(/\|exam\|exams\|/, "|").replace(/\|padhai\|padhna\|study\|studies\|/, "|").replace(/\|परीक्षा\|एग्जाम\|/, "|").replace(/\|पढ़ाई\|पढाई\)/, ")"),
  "i",
);
/**
 * PL-58 r28 (4 Dec, vidyax): a stress or coping turn that asks no study question beside it ("मुझे बहुत तनाव है", "exam ki tension se neend nahi
 * aati", "exam stress kaise kam karein?"). Umesh 3 Dec: ask first, then help — such a turn gets one ask-first question instead of model tips.
 * A turn that also names a study subject and asks about it ("I am stressed, which universities in Germany ...") keeps its answer.
 */
export function stressWithoutStudyAsk(text: string): boolean {
  if (!text || text.trim().length === 0) return false;
  if (!stressSignal(text) && !stressCopingAsk(text)) return false;
  const t = text.normalize("NFKC").slice(0, 2000);
  if (STUDY_SUBJECT_NOT_CAUSE_RE.test(t) && STUDY_ASK_RE.test(t)) return false;
  // Review (4 Dec): a question beside the stress ("I am stressed, can you compare IIT Bombay and IIT Delhi?") keeps its answer even when its
  // words are not in the study lists. Only a clause that reads as a question or a request counts (a question mark, a question or request word);
  // more distress detail ("nothing is going right", "रात को सो नहीं पाता") does not, and a plea ("please help", "क्या करूँ?") does not. Recall
  // first (D-020): when in doubt the turn gets the ask-first question.
  const clauses = t.split(/(?<=[,.;!?।\n])\s*|\s+(?:and|but|aur|lekin|par|so|also)\s+/iu).map((c) => c.trim()).filter((c) => c !== "");
  return !clauses.some((c) => {
    const bare = c.replace(/[,.;!?।\s]+$/u, "");
    if (bare === "" || STRESS_PLEA_RE.test(bare) || stressSignal(bare) || stressCopingAsk(bare)) return false;
    return /\?\s*$/u.test(c) || STRESS_SIDE_QUESTION_START_RE.test(bare) || STRESS_SIDE_QUESTION_WORD_RE.test(bare);
  });
}
/** A clause that opens as an English question or request ("can you compare ...", "show me scholarships", "Tell me about MBA"). */
const STRESS_SIDE_QUESTION_START_RE =
  /^(?:(?:please|pls|plz|kindly|also|and|so|then|now)\s+)?(?:what|which|how|where|when|who|whom|whose|why|should|shall|can|could|would|will|is|are|do|does|did|compare|show|tell|give|list|suggest|recommend|explain|find|name|write|draft|review|edit|proofread|open|book|sign|shortlist|apply|save)\b/iu;
/** A Hinglish or Hindi question or request word anywhere in the clause; a request to do something keeps the normal path (PL-58 r29 safety review) ("MBBS ke liye kaunsa college", "fee kitni hai", "कौन सा कोर्स"). */
const STRESS_SIDE_QUESTION_WORD_RE =
  /(?:^|\s)(?:kaun|kaunsa|kaunsi|kaunse|konsa|konsi|kitna|kitni|kitne|kahan|kahaan|kab|batao|bataiye|bataye|bata\s+do|likho|likh\s+do|banao|bana\s+do|kholo|khol\s+do|review\s+karo|check\s+karo|कौन|कौनसा|कौनसी|कितना|कितनी|कितने|कहाँ|कहां|कब|बताओ|बताइए|बताएं)(?=\s|$)/iu;
/** A plea for help with no question of its own ("Please help", "what should I do", "क्या करूँ", "madad karo"). */
const STRESS_PLEA_RE =
  /^(?:(?:please|pls|plz|kindly)\s+)?(?:help(?:\s+me)?(?:\s+please)?|what\s+(?:should|do|can|shall)\s+i\s+do(?:\s+now)?|i\s+(?:don['’]?t|do\s+not|dont)\s+know\s+what\s+to\s+do(?:\s+now)?|what\s+to\s+do|why\s+(?:is\s+this\s+happening(?:\s+to\s+me)?|me)|(?:kuch\s+)?samajh\s+nahi\s+aa\s+raha(?:\s+kya\s+(?:karu|karun|karoon))?|(?:कुछ\s+)?समझ\s+नहीं\s+आ\s+रहा|(?:ab\s+)?(?:kya|kyaa)\s+(?:karu|karun|karoon|karoo|kru|karna\s+chahiye)|(?:meri\s+)?(?:madad|help)\s+(?:karo|kariye|kijiye|kar\s+do)(?:\s+(?:please|plz))?|(?:अब\s+)?क्या\s+(?:करूँ|करूं|करू|करना\s+चाहिए)|(?:मेरी\s+)?मदद\s+(?:करो|करें|कीजिए))$/iu;
const STUDY_SUBJECT_WORD_RE = new RegExp(`^(?:${STUDY_SUBJECT_RE.source})$`, "i");
const STUDY_ASK_WORD_RE = new RegExp(`^(?:${STUDY_ASK_RE.source})$`, "i");
const STUDY_FILLER = new Set([
  "hai", "hain", "ho", "mujhe", "mera", "meri", "mere", "main", "mai", "me", "mein", "ko", "ka", "ki", "ke", "se", "aur", "ya", "par", "pe", "liye",
  "bhi", "ab", "kya", "karu", "karun", "karoon", "karein", "kare", "kahan", "kidhar", "toh", "to", "hi", "ji", "sir", "maam", "mam", "yaar",
  "bhai", "please", "pls", "plz", "i", "a", "an", "the", "for", "in", "of", "my", "is", "am", "about", "do", "should", "can", "could", "go", "get",
  "pick", "choose", "one", "best", "good", "better", "new", "zealand", "b", "tech", "bata", "lena", "leni", "sakta", "sakti",
  "jaun", "jaaun", "jaau", "jau", "milega", "milegi", "education", "taiyari", "tayari", "preparation", "prep", "clear", "crack", "karke", "karne",
  "kaun", "sa", "si", "se", "wala", "wali", "programme", "program", "kar", "doon", "du", "start", "kahan", "where", "to", "get", "into", "with", "at",
  "मास्टर्स", "जाऊं", "जाऊँ", "मिलेगा", "मिलेगी", "तैयारी", "कौनसा", "सा", "कर", "करके", "करने",
  "है", "हैं", "मुझे", "मेरा", "मेरी", "मेरे", "मैं", "में", "को", "का", "की", "के", "से", "और", "या", "पर", "लिए", "भी", "अब", "क्या", "करूं", "करूँ",
  "करें", "कहां", "कहाँ", "तो", "जी",
]);
/** 7 Dec: the class a student is in or finishing ("12th ke baad", "बारहवीं के बाद") is study wording too. */
const STUDY_CLASS_WORD_RE = /^(?:\d{1,2}(?:th|st|nd|rd|vi|vin|वीं)?|baad|after|class|kaksha|बाद|कक्षा|बारहवीं|दसवीं|ग्यारहवीं|stream|lu|loon|lun|लूँ|लूं)$/u;
function knownStudyWord(word: string): boolean {
  return STUDY_CLASS_WORD_RE.test(word) || STUDY_FILLER.has(word) || STUDY_SUBJECT_WORD_RE.test(word) || STUDY_ASK_WORD_RE.test(word);
}
