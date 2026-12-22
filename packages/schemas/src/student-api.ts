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
    budget_range: "budget", study_budget: "budget", annual_budget: "budget",
    interests: "interest", career_interest: "interest", preferred_interest: "interest",
    // 14 Dec: one career goal, many spellings. A major ("intended_major") is a different fact and is not folded in.
    intended_career: "career_goal", desired_career: "career_goal", dream_career: "career_goal", target_career: "career_goal",
    career_aspiration: "career_goal", career_choice: "career_goal",
  };
  return aliases[key] ?? (["target_country", "budget", "interest", "career_goal"].includes(key) ? key : raw.trim());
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
export const ThreadMetadataSchema=z.object({threadId:z.string().min(1).max(128),createdAt:z.string().datetime(),lastActivityAt:z.string().datetime(),textStored:z.boolean(),quest:QuestContextSchema.optional()}).strict();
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
const PAGE_TURN_FIELDS = { page: PageStateSchema.optional(), outcome: z.literal(true).optional() };

/** The one rule for a site-search path the chat may open: a query, then at most one country list and one level, nothing else. */
export const SITE_SEARCH_PATH_RE =
  /^\/search\?q=[A-Za-z0-9%._-]{1,400}(?:&countries=[A-Za-z0-9%._-]{1,120})?(?:&degree_level=(?:Bachelor|Master|Doctorate|Diploma))?$/;
/** G6 part 2B: a one-time note for a linked student who just switched here from the other site's university-search card: the closed-list
 * label and a same-site search path. `armed` = the student pressed the switch, so the search they asked for may open by itself;
 * without it the widget only offers a button. */
export const ArrivalSearchSchema=z.object({label:z.string().min(1).max(160),path:z.string().regex(SITE_SEARCH_PATH_RE),armed:z.literal(true).optional()}).strict();
export const ArrivalArmedSchema=z.object({armed:z.boolean()}).strict();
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
export const ANONYMOUS_CONTEXT_MAX_TURNS = 2;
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
    /** Unit 3: at most the last two guest turns. Used only to resolve the current question's topic; never stored, logged or traced. */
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
]).superRefine((event, ctx) => {
  if (event.type === "confirm" && ((event.fact.candidateId === undefined) !== (event.fact.expectedVersion === undefined))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "candidate and version must be paired" });
  }
});
export type VoiceServerEvent = z.infer<typeof VoiceServerEventSchema>;

/** Client -> server control messages (audio is binary PCM16 frames). */
export const VoiceClientEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start"), threadId: z.string().min(1).max(128), lastEventId: eventId.optional() }).strict(),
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
