/**
 * T-025 (B21): the static OpenAPI 3.1 document for the VC API, served at GET /v1/openapi.json.
 *
 * Static on purpose (a reviewer reads the contract here, not in handler code). It cannot drift from
 * the route table silently: apps/api/tests/server.test.ts compares every (method, path, x-roles)
 * here with API_ROUTES in server.ts, in both directions.
 *
 * Every route except this document itself needs `Authorization: Bearer <JWT>` (see auth.ts). The
 * tenant comes from the token's `tenant` claim, never from the path, the query or the body.
 */

import {
  ANONYMOUS_STATES,
  CLAIM_KINDS,
  CLAIM_STATUSES,
  DEFAULT_LIMITS,
  DRAFTS_MAX,
  DRAFT_DOCUMENTS,
  DRAFT_KEYS,
  DRAFT_ORIGINS,
  DRAFT_REFUSALS,
  DRAFT_VERSIONS_MAX,
  FACT_DECISION_ACTIONS,
  HANDOVER_LANGS,
  HANDOVER_PART_LIMITS,
  HANDOVER_REPLY_MAX,
  HANDOVER_STATUSES,
  MAX_TURN_TEXT_LENGTH,
  PROFILE_FACT_SOURCES,
  ARRIVAL_CODE_RE,
  SITE_SEARCH_PATH_RE,
  SOURCE_KINDS,
  SYNTHETIC_STUDENT_ID_PREFIX,
  TURN_CHANNELS,
  TURN_STATES,
  VOICE_FLAG_REASONS,
} from "@vc/schemas";

const ID = { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$" } as const;
const REQUEST_ID = { type: "string", pattern: "^[0-9a-f]{24}$" } as const;

const studentId = { name: "studentId", in: "path", required: true, schema: ID } as const;
const sessionId = { name: "sessionId", in: "path", required: true, schema: ID } as const;
const requestId = { name: "requestId", in: "path", required: true, schema: REQUEST_ID } as const;
const handoverId = { name: "handoverId", in: "path", required: true, schema: { type: "string", minLength: 1, maxLength: 128 } } as const;

const errors = {
  "400": { $ref: "#/components/responses/BadRequest" },
  "401": { $ref: "#/components/responses/Unauthorized" },
  "403": { $ref: "#/components/responses/Forbidden" },
  "404": { $ref: "#/components/responses/NotFound" },
  "409": { $ref: "#/components/responses/Conflict" },
} as const;

const json = (schema: object) => ({ content: { "application/json": { schema } } });
const ok = (description: string, schema: object = { type: "object" }) => ({ description, ...json(schema) });

/**
 * B2-1 step 1 (6 Dec; signed-in turns too from 26 Dec): a turn's 200 may also be a server-sent stream, only when the request sends `Accept: text/event-stream` and a lead line
 * was ready before the answer. Events: `lead` ({text, tools:[{label,url}]}, written by code, never stored), then `turn` (exactly the JSON body of the plain
 * 200) or `error` ({status, body}). With no lead the answer is the plain JSON.
 */
const okTurn = (description: string, schema: object) => ({
  description,
  content: {
    "application/json": { schema },
    "text/event-stream": { schema: { type: "string", description: "Events `lead` (provisional line and platform tool links), then `turn` (the same JSON as the application/json body) or `error` ({status, body}). Sent only when the request asks for text/event-stream and a lead line was ready; otherwise the answer is application/json." } },
  },
});

export const OPENAPI_DOCUMENT = {
  openapi: "3.1.0",
  info: {
    title: "Virtual Counsellor API",
    version: "0.1.0",
    description:
      "Counsellor-facing API over the VC engine (contract B21, D-021). Every request carries a JWT " +
      "issued by the client backend; its `tenant` claim scopes every read and write.",
  },
  servers: [{ url: "/" }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "string" }, issues: { type: "array", items: { type: "object" } } },
      },
      ScribeOutcome: {
        type: "object",
        required: ["kind"],
        properties: {
          kind: { enum: ["awaiting_approval", "done", "already_resolved", "fenced", "in_progress"] },
          result: { oneOf: [
            { type: "object", required: ["status", "reason"], properties: { status: { const: "refused" }, reason: { type: "string" } } },
            { type: "object", required: ["status", "escalation"], properties: {
              status: { const: "escalated" }, escalation: { oneOf: [
                { type: "object", additionalProperties: false,
                  required: ["type", "level", "reason", "studentId", "sessionId", "turnIds", "flaggedAt", "channel", "status"],
                  properties: { type: { const: "guard_only" }, level: { const: "crisis" }, reason: { const: "guard_crisis" },
                    studentId: { type: "string", minLength: 1 }, sessionId: { type: "string", minLength: 1 },
                    turnIds: { type: "array", minItems: 1, uniqueItems: true, items: { type: "string", minLength: 1 } },
                    flaggedAt: { type: "string", format: "date-time" }, channel: { const: "record_only" }, status: { const: "queued" } },
                },
                { type: "object", required: ["type", "level", "message", "matched", "turnId"],
                  properties: { type: { const: "escalation" }, level: { enum: ["concern", "crisis"] },
                    message: { type: "string" }, matched: { type: "array", items: { type: "string" } }, turnId: { type: "string" } } },
              ] },
            } },
            { type: "object", required: ["status"], properties: { status: { enum: ["rejected", "written", "conflict", "partial_conflict", "extraction_failed", "summary_failed"] } } },
          ] },
        },
      },
    },
    responses: {
      BadRequest: { description: "Invalid path id, query or body", ...json({ $ref: "#/components/schemas/Error" }) },
      Unauthorized: {
        description: "Missing or invalid bearer token (one identical response for every cause)",
        ...json({ $ref: "#/components/schemas/Error" }),
      },
      Forbidden: { description: "The token's role may not call this route, or consent is missing", ...json({ $ref: "#/components/schemas/Error" }) },
      NotFound: { description: "Nothing with this id in the caller's tenant", ...json({ $ref: "#/components/schemas/Error" }) },
      Conflict: { description: "The request conflicts with the current state", ...json({ $ref: "#/components/schemas/Error" }) },
    },
  },
  paths: {
    "/v1/openapi.json": {
      get: {
        operationId: "getOpenApi",
        summary: "This document",
        security: [],
        "x-roles": [],
        responses: { "200": ok("The OpenAPI document") },
      },
    },
    "/v1/students/{studentId}/sessions/{sessionId}/scribe": {
      post: {
        operationId: "startScribe",
        summary: "Run the post-session scribe; consented sessions pause for approval, absent consent refuses or returns minimal guard-only crisis records (record_only, not delivered)",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId, sessionId],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["sessionEndedAt", "turns"],
            additionalProperties: false,
            properties: { sessionEndedAt: { type: "string", format: "date-time" }, turns: { type: "array", minItems: 1 } },
          }),
        },
        responses: { "200": ok("The scribe outcome", { $ref: "#/components/schemas/ScribeOutcome" }), ...errors },
      },
    },
    "/v1/students/{studentId}/sessions/{sessionId}/scribe/resume": {
      post: {
        operationId: "resumeScribe",
        summary: "Recover an interrupted scribe run (no new decision)",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId, sessionId],
        responses: { "200": ok("The scribe outcome", { $ref: "#/components/schemas/ScribeOutcome" }), ...errors },
      },
    },
    "/v1/students/{studentId}/sessions/{sessionId}/approval": {
      get: {
        operationId: "getApproval",
        summary: "The pending approval diff, or the recorded decision",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId, sessionId],
        responses: { "200": ok("The scribe inspection"), ...errors },
      },
      post: {
        operationId: "decideApproval",
        summary: "Record the counsellor's decision on the proposed facts",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId, sessionId],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["action"],
            properties: { action: { enum: ["approve", "edit", "reject", "per_fact"] } },
          }),
        },
        responses: { "200": ok("The scribe outcome", { $ref: "#/components/schemas/ScribeOutcome" }), ...errors },
      },
    },
    "/v1/students/{studentId}/sessions/{sessionId}/transcript": {
      get: {
        operationId: "getTranscript",
        summary: "The stored session transcript",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId, sessionId],
        responses: { "200": ok("The transcript turns"), ...errors },
      },
    },
    "/v1/students/{studentId}/profile": {
      get: {
        operationId: "getProfile",
        summary: "The student's active facts for one consented purpose",
        "x-roles": ["counsellor", "admin"],
        parameters: [
          studentId,
          { name: "purpose", in: "query", required: true, schema: { type: "string", pattern: "^[a-z][a-z_]{0,63}$" } },
        ],
        responses: { "200": ok("The active facts, sorted by key"), ...errors },
      },
    },
    "/v1/students/{studentId}/pre-brief": {
      get: {
        operationId: "getPreBrief",
        summary: "T-010: the pre-brief card (known facts, open questions, do-not-ask) from the approved profile",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId],
        responses: {
          "200": ok("The pre-brief card", {
            type: "object",
            required: ["knownFacts", "openQuestions", "doNotAsk"],
            properties: { knownFacts: { type: "array" }, openQuestions: { type: "array" }, doNotAsk: { type: "array" } },
          }),
          ...errors,
        },
      },
    },
    "/v1/students/{studentId}/sessions/{sessionId}/cards": {
      post: {
        operationId: "liveCards",
        summary: "T-010: at most 3 verified live cards for the recent window (read-only; uncited and script-like cards are dropped)",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId, sessionId],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["turns"],
            additionalProperties: false,
            properties: { turns: { type: "array", minItems: 1, maxItems: 200 }, quiet: { type: "boolean" } },
          }),
        },
        responses: {
          "200": ok("The live-cards result (the engine result, unchanged)", {
            type: "object",
            required: ["status", "cards"],
            properties: {
              status: { enum: ["ok", "ai_unavailable", "planner_failed", "escalated"] },
              cards: { type: "array", maxItems: 3 },
              held: { type: "integer", minimum: 0 },
              suppressedByQuiet: { type: "integer", minimum: 0 },
              droppedCount: { type: "integer", minimum: 0 },
              dropped: { type: "array" },
              knowledge: { enum: ["ok", "unavailable", "not_configured", "no_query"] },
              quiet: { type: "boolean" },
              preBrief: { type: "object" },
              escalation: { type: "object" },
            },
          }),
          "503": {
            description: "Live cards are not configured on this server (cards_unavailable), or the 45 s card deadline passed (cards_deadline)",
            ...json({ $ref: "#/components/schemas/Error" }),
          },
          ...errors,
        },
      },
    },
    "/v1/students/{studentId}/sessions/{sessionId}/cards/feedback": {
      post: {
        operationId: "cardFeedback",
        summary:
          "T-050: a thumbs up/down on a live card, or `remove` to take it back. One record per (student, session, card, counsellor from the token): a repeat changes nothing, a new value replaces. Stores ids, the card kind, the value, an optional reason from a fixed list and the time; no student words, no card text",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId, sessionId],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["cardId", "cardKind", "action"],
            additionalProperties: false,
            properties: {
              cardId: { type: "string", pattern: "^card_[0-9a-f]{24}$" },
              cardKind: { enum: ["widen", "challenge", "clarify", "compare", "evidence", "check-in"] },
              action: { enum: ["up", "down", "remove"] },
              reason: { enum: ["not_relevant", "already_known", "unclear", "wrong_timing"] },
            },
          }),
        },
        responses: {
          "200": ok("The thumb was saved or removed", { type: "object", required: ["status"], properties: { status: { enum: ["saved", "removed"] } } }),
          ...errors,
        },
      },
      get: {
        operationId: "listCardFeedback",
        summary: "T-050: the calling counsellor's own thumbs in this session (what a reloaded panel shows). Same consent and erasure-fence checks as the write",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId, sessionId],
        responses: {
          "200": ok("The saved thumbs", {
            type: "object",
            required: ["feedback"],
            properties: {
              feedback: {
                type: "array",
                items: {
                  type: "object",
                  required: ["cardId", "cardKind", "value", "updatedAt"],
                  properties: {
                    cardId: { type: "string" },
                    cardKind: { type: "string" },
                    value: { enum: ["up", "down"] },
                    reason: { enum: ["not_relevant", "already_known", "unclear", "wrong_timing"] },
                    updatedAt: { type: "string", format: "date-time" },
                  },
                },
              },
            },
          }),
          ...errors,
        },
      },
    },
    "/v1/students/{studentId}/erasure-requests": {
      post: {
        operationId: "requestErasure",
        summary: "Open an erasure request (then: confirm, reconfirm with the token, approver approves)",
        "x-roles": ["counsellor", "admin"],
        parameters: [studentId],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["reason"],
            additionalProperties: false,
            properties: { reason: { enum: ["student_request", "guardian_request", "account_closure", "legal_order"] } },
          }),
        },
        responses: { "201": ok("The new request id", { type: "object", properties: { requestId: REQUEST_ID } }), ...errors },
      },
    },
    "/v1/erasure-requests/{requestId}/confirm": {
      post: {
        operationId: "confirmErasure",
        summary:
          "First confirmation (T-029 step 1): fences the student, deletes nothing, returns a single-use token for the second confirmation",
        "x-roles": ["counsellor", "admin"],
        parameters: [requestId],
        responses: {
          "200": ok("Confirmed once", {
            type: "object",
            properties: {
              requestId: REQUEST_ID,
              status: { const: "confirmed" },
              confirmToken: { type: "string" },
              confirmTokenExpiresAt: { type: "string", format: "date-time" },
            },
          }),
          ...errors,
        },
      },
    },
    "/v1/erasure-requests/{requestId}/reconfirm": {
      post: {
        operationId: "reconfirmErasure",
        summary:
          "Second confirmation (T-029 step 2) by the same counsellor with the token: queues the approval request in the email outbox (202, nothing deleted), or under autoDelete runs the erasure (200)",
        "x-roles": ["counsellor", "admin"],
        parameters: [requestId],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["confirmToken"],
            additionalProperties: false,
            properties: { confirmToken: { type: "string", minLength: 1, maxLength: 256 } },
          }),
        },
        responses: {
          "200": ok("autoDelete: the erasure outcome (counts-only receipt)"),
          "202": ok("Waiting for the approver", {
            type: "object",
            properties: { requestId: REQUEST_ID, status: { const: "awaiting_approval" }, approvalExpiresAt: { type: "string", format: "date-time" } },
          }),
          "410": ok("The confirm token expired; the request is closed and nothing was deleted", { $ref: "#/components/schemas/Error" }),
          "503": ok("The erasure workflow is not configured (VC_AUDIT_HMAC_KEY / VC_ERASURE_APPROVER_EMAIL)", { $ref: "#/components/schemas/Error" }),
          ...errors,
        },
      },
    },
    "/v1/erasure-requests/{requestId}/approve": {
      post: {
        operationId: "approveErasure",
        summary: "The approver approves a double-confirmed request (never the requester or confirmer); the erasure runs and returns its receipt",
        "x-roles": ["approver"],
        parameters: [requestId],
        responses: {
          "200": ok("The erasure outcome"),
          "410": ok("The approval request expired; nothing was deleted", { $ref: "#/components/schemas/Error" }),
          ...errors,
        },
      },
    },
    "/v1/erasure-requests/{requestId}/reject": {
      post: {
        operationId: "rejectErasure",
        summary: "The approver rejects a double-confirmed request; nothing is deleted and the write fence is released",
        "x-roles": ["approver"],
        parameters: [requestId],
        responses: { "200": ok("Rejected", { type: "object", properties: { requestId: REQUEST_ID, status: { const: "rejected" } } }), ...errors },
      },
    },
    "/v1/erasure-requests/{requestId}/execute": {
      post: {
        operationId: "executeErasure",
        summary: "Retry an approved erasure whose purge failed; returns the counts-only receipt (refuses anything not double-confirmed and approved)",
        "x-roles": ["admin"],
        parameters: [requestId],
        responses: { "200": ok("The erasure outcome"), ...errors },
      },
    },
    // 28 Dec, feature 21: the counsellor side of "ask a human counsellor" (the student side is HANDOVER_STUDENT_API below). Off per site: 404 not_available.
    "/v1/handover/requests": {
      get: { operationId: "listHandoverRequests", summary: "This site's requests for a counsellor, unanswered first then newest first, paged. Each row carries waitingMinutes while it waits", "x-roles": ["counsellor", "admin"],
        parameters: [{ name: "status", in: "query", required: false, schema: { enum: [...HANDOVER_STATUSES] } }, { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 50 } }, { name: "cursor", in: "query", required: false, schema: { type: "string" } }],
        responses: { "200": ok("{requests:[{requestId, studentId, status, createdAt, updatedAt, waitingMinutes?, excerpt, hasReply}], nextCursor?}"), ...errors } },
    },
    "/v1/handover/requests/{handoverId}": {
      get: { operationId: "getHandoverRequest", summary: "One request: the parts the student chose to share, the reply, every move with time and role, and whether it helped", "x-roles": ["counsellor", "admin"], parameters: [handoverId], responses: { "200": ok("{request}"), ...errors } },
    },
    "/v1/handover/requests/{handoverId}/seen": {
      post: { operationId: "seenHandoverRequest", summary: "Mark a sent request seen (a request already seen or answered is returned unchanged)", "x-roles": ["counsellor", "admin"], parameters: [handoverId], responses: { "200": ok("{request}"), ...errors } },
    },
    "/v1/handover/requests/{handoverId}/reply": {
      post: { operationId: "replyHandoverRequest", summary: "Reply once, in plain text (1 to 1500 characters), from sent or seen", "x-roles": ["counsellor", "admin"], parameters: [handoverId],
        requestBody: { required: true, ...json({ type: "object", additionalProperties: false, required: ["text"], properties: { text: { type: "string", minLength: 1, maxLength: HANDOVER_REPLY_MAX } } }) }, responses: { "200": ok("{request}"), ...errors } },
    },
    "/v1/handover/requests/{handoverId}/close": {
      post: { operationId: "closeHandoverRequest", summary: "Close a request (from sent, seen or replied)", "x-roles": ["counsellor", "admin"], parameters: [handoverId], responses: { "200": ok("{request}"), ...errors } },
    },
    "/v1/students/{studentId}/export": {
      get: {
        operationId: "exportStudent",
        summary: "Everything VC holds on the student (data-principal access)",
        "x-roles": ["admin"],
        parameters: [studentId],
        responses: { "200": ok("The student export, including projected escalations and crisisReviews in deterministic record order; excludes Mongo IDs, staff recipient/acknowledger identities, provider/debug and write-ownership fields"), ...errors },
      },
    },
  },
} as const;

/**
 * P1 U5a: the DRAFT student-facing contract (spec v8 scope items 1-4, 10-12). Deliberately NOT part of
 * OPENAPI_DOCUMENT: no route below is implemented or enabled, and the served document must keep matching
 * API_ROUTES exactly. It moves into the served document only when the routes exist AND the A20 go-live gate
 * (go-live-gate.ts) passes. Enum values come from @vc/schemas so they cannot drift; tests/student-openapi.test.ts
 * keeps property names, required lists and strictness in step with the Zod schemas.
 *
 * Identity is the JWT (student claim per the B21 student-JWT amendment, U0): no body carries a tenant or
 * student id. `POST /v1/public/chat/turns` is the anonymous exception to B21 (text only, search-only, no
 * persistence beyond a text-free counter). The voice WebSocket is described under `x-websocket`; audio frames
 * are binary PCM16 and are not JSON events.
 */
const factId = { name: "factId", in: "path", required: true, schema: ID } as const;
const threadId = { name: "threadId", in: "path", required: true, schema: ID } as const;
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const str = (extra: object = {}) => ({ type: "string", ...extra });
/** The one-time note of a switch between the two sites, on the thread list (linked accounts) and on the arm route (the one-time code). */
const ARRIVAL_NOTE = {type:"object",additionalProperties:false,required:["label","path"],description:"A one-time university search carried over from the other site: offered as a button, or opened by itself when armed (the student pressed the switch for exactly this search)",properties:{label:str({minLength:1,maxLength:160}),path:str({pattern:SITE_SEARCH_PATH_RE.source}),armed:{const:true,description:"Only ever true: the student pressed the switch, so this search may open by itself. Absent: offer a button only."},talk:{const:true,description:"Only ever true: the topic of the talk on the other site, not a search the student asked to open. Offer it, never open it by itself."}}};
const idStr = { type: "string", minLength: 1, maxLength: 128 } as const;
const dateTime = { type: "string", format: "date-time" } as const;

const draftId = { name: "draftId", in: "path", required: true, schema: ID } as const;
const studentErrors = { ...errors, "429": { $ref: "#/components/responses/TooManyRequests" } } as const;
/** What the widget read from the open site page (side-by-side, test tenants only). Mirrors PageStateSchema in @vc/schemas. */
const pageTxt = (max: number, description?: string) => str({ maxLength: max, ...(description ? { description } : {}) });
/** Row 23: the student's own application draft (a sheet of facts and own words; never a form sent to a university). */
const draftDocLine = (from: boolean) => ({ type: "object", additionalProperties: false, required: ["key", "value", ...(from ? ["from"] : [])], properties: {
  key: { enum: [...DRAFT_KEYS] }, value: str({ minLength: 1, maxLength: 2000, description: "Plain text; at most 2000 characters for my_points, 600 for projects, activities, work_experience, why_course and why_university, 300 for the others" }),
  ...(from ? { from: { enum: [...DRAFT_ORIGINS], description: "saved: a detail the student confirmed; chat: the student's words in a chat; typed: written on the sheet" } } : {}) } });
const draftDocLines = (from: boolean) => ({ type: "array", maxItems: DRAFT_KEYS.length, description: "At most one line per key", items: draftDocLine(from) });
const draftDocDocuments = { type: "array", maxItems: DRAFT_DOCUMENTS.length, items: { type: "object", additionalProperties: false, required: ["name", "status"], properties: { name: { enum: [...DRAFT_DOCUMENTS] }, status: { enum: ["ready", "missing"] } } } };
const draftDocOwner = { type: "string", pattern: "^[a-f0-9]{32}$" };
const draftDocNumber = { type: "integer", minimum: 1, maximum: 1_000_000 };
const PAGE_STATE_DOC = {
  type: "object",
  additionalProperties: false,
  required: ["v", "state", "at"],
  description: "Untrusted display data: the visible text of the site page that is open now (never form values, ids or links), read by the widget and sent with a message so the chat can speak only about what the page shows. A malformed one is dropped and never fails the turn. It is masked before any model sees it. The page itself is never stored, cached or logged; a reply that names what it shows is kept like any other message. It never grants access to anything. At most 4000 characters as JSON.",
  properties: {
    v: { const: 1 },
    at: { enum: ["search", "compare", "shortlist", "other"] },
    state: { enum: ["loading", "ready", "empty", "error", "unreadable"] },
    q: pageTxt(200, "The page's own ?q="),
    filters: { type: "array", maxItems: 12, items: { type: "object", additionalProperties: false, required: ["k", "v"], properties: { k: str({ pattern: "^[a-z_]{1,40}$" }), v: pageTxt(120) } } },
    shown: { type: "integer", minimum: 0, maximum: 200, description: "Cards visible now, never the total" },
    more: { type: "boolean", description: "The page offers more, or cards were still arriving" },
    rows: { type: "array", maxItems: 8, items: { type: "object", additionalProperties: false, required: ["name"], properties: { name: pageTxt(120), city: pageTxt(80), rank: pageTxt(40), fee: pageTxt(60) } } },
    compare: { type: "array", maxItems: 8, items: { type: "object", additionalProperties: false, required: ["name"], properties: { name: pageTxt(120), uni: pageTxt(120) } } },
  },
} as const;
const OUTCOME_DOC = { const: true, description: "Only ever true. Marks the one automatic turn the widget sends after a page the chat opened has settled: its text is the fixed OUTCOME_TURN_TEXT of the schemas package, it is stored like any message, and nothing is learned from it as a student statement." } as const;
const draftOp = (roles: readonly string[], op: object) => ({ "x-roles": roles, "x-enabled": false, ...op });
/** Row 23: the five routes of the student's application draft, the same in both documents (only the operation ids, the headers and the shared errors differ). */
const applicationDraftPaths = <C extends object>(name: string, op: (o: object) => object, headers: readonly object[], common: C) => {
  const one = { type: "object", additionalProperties: false, required: ["draft"], properties: { draft: ref("ApplicationDraft") } };
  const refused = (description: string) => ({ description, ...json({ oneOf: [ref("DraftRefusal"), ref("Error")] }) });
  const tooLarge = { "413": { description: "Body larger than 64 KiB", ...json(ref("Error")) } };
  return {
    "/v1/students/{studentId}/chat/drafts": {
      get: op({ operationId: `list${name}Drafts`, summary: "The student's own application drafts, newest first, and what a new one starts with", parameters: [studentId, ...headers], responses: { "200": ok("The drafts", ref("DraftList")), ...common } }),
      post: op({ operationId: `save${name}Draft`, summary: "Save the sheet as a new version. Nothing is overwritten: a save that did not start from the newest version gets that version back", parameters: [studentId, ...headers],
        requestBody: { required: true, ...json(ref("DraftSaveRequest")) }, responses: { "200": ok("The draft as a second read found it", one), ...common, ...tooLarge, "400": refused("`invalid_request`, `not_kept_here` with the lines, or `helpline` with the lines and the fixed help message to show"), "409": refused("`changed_elsewhere`, `same_target`, `draft_limit`, `memory_off`, `another_student` or `student_fenced`") } }),
    },
    "/v1/students/{studentId}/chat/drafts/{draftId}": {
      get: op({ operationId: `get${name}Draft`, summary: "One application draft, and the same draft read against the UTS Master of Information Technology form (C04295, Spring 2027). Read only: nothing is submitted", parameters: [studentId, draftId, ...headers], responses: { "200": ok("The draft and `utsForm`: `mapped` false carries a `reason`; true carries the form sections (each field with value, origin and what only the student can answer) and counts", { ...one, properties: { ...one.properties, utsForm: { type: "object", additionalProperties: true } } }), ...common } }),
    },
    "/v1/students/{studentId}/chat/drafts/{draftId}/restore": {
      post: op({ operationId: `restore${name}Draft`, summary: "Bring an earlier version back, as a new version", parameters: [studentId, draftId, ...headers],
        requestBody: { required: true, ...json(ref("DraftRestoreRequest")) }, responses: { "200": ok("The draft as a second read found it", one), ...common, ...tooLarge, "409": refused("`changed_elsewhere`, `memory_off` or `student_fenced`") } }),
    },
    "/v1/students/{studentId}/chat/drafts/{draftId}/delete": {
      post: op({ operationId: `delete${name}Draft`, summary: "Delete one draft with all its versions (also while saved memory is switched off)", parameters: [studentId, draftId, ...headers],
        requestBody: { required: false, ...json({ type: "object", description: "Send {}. It is ignored.", additionalProperties: true }) },
        responses: { "200": ok("It is gone", { type: "object", additionalProperties: false, required: ["deleted"], properties: { deleted: { type: "boolean" } } }), ...common } }),
    },
  };
};

const eventId = { type: "string", minLength: 1, maxLength: 128 } as const;
const role = { enum: ["user", "assistant"] } as const;
const eventDoc = (required: string[], properties: Record<string, object>) => ({
  type: "object",
  additionalProperties: false,
  required: ["type", ...required],
  properties: { type: { type: "string" }, ...properties },
});

export const STUDENT_API_DRAFT = {
  openapi: "3.1.0",
  "x-status": "draft-not-enabled",
  "x-gate": "A20 go-live gate (apps/api/src/go-live-gate.ts): signed B13 amendment, G-PUBLISH, G-PROD, Nights mode; voice also A10",
  "x-syntheticStudentIdPrefix": SYNTHETIC_STUDENT_ID_PREFIX,
  info: {
    title: "Virtual Counsellor student API (draft, not enabled)",
    version: "0.0.1-draft",
    description:
      "Student-facing text chat, live voice, anonymous mode, profile and fact confirmation (P1, D-089). " +
      "Internal contract only until the A20 gate passes. Authenticated routes need a Pathlynks-issued student JWT.",
  },
  servers: [{ url: "/" }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    responses: {
      ...OPENAPI_DOCUMENT.components.responses,
      TooManyRequests: {
        description: "Rate or voice-minute limit reached (limits are per tenant, defaults in LimitsConfig)",
        headers: { "Retry-After": { description: "Seconds until the next request is accepted", schema: { type: "integer", minimum: 1 } } },
        ...json({ $ref: "#/components/schemas/Error" }),
      },
    },
    schemas: {
      Error: OPENAPI_DOCUMENT.components.schemas.Error,
      Claim: {
        type: "object",
        additionalProperties: false,
        required: ["text", "kind", "sourceIds", "status"],
        description: "verified: source text supports it. attributed: source present, text not proven. unverified: shown flagged. verified and attributed need at least one sourceId.",
        properties: {
          text: str({ minLength: 1, maxLength: 2000 }),
          kind: { enum: [...CLAIM_KINDS] },
          sourceIds: { type: "array", maxItems: 20, items: str({ minLength: 1, maxLength: 256 }) },
          status: { enum: [...CLAIM_STATUSES] },
        },
      },
      Source: {
        type: "object",
        additionalProperties: false,
        required: ["id", "kind"],
        properties: {
          id: str({ minLength: 1, maxLength: 256 }),
          kind: { enum: [...SOURCE_KINDS] },
          title: str({ maxLength: 500 }),
          url: str({ maxLength: 2048, pattern: "^https://" }),
          stale: { type: "boolean" },
          dateUnknown: { type: "boolean" },
        },
      },
      ProfileFact: {
        type: "object",
        additionalProperties: false,
        required: ["key", "value", "source"],
        properties: {
          key: str({ minLength: 1, maxLength: 128 }),
          value: str({ minLength: 1, maxLength: 1000 }),
          source: { enum: [...PROFILE_FACT_SOURCES] },
        },
      },
      PendingProfileChange: {type:"object",additionalProperties:false,required:["candidateId","version","value","proposedAt"],properties:{candidateId:idStr,version:idStr,value:str({minLength:1,maxLength:1000}),proposedAt:dateTime,quote:str({maxLength:1000}),sourceLang:str({maxLength:35}),threadId:idStr,turnId:idStr}},
      MemoryConfirmation: {type:"object",additionalProperties:false,required:["factId","promptId","candidateId","expectedVersion","value"],properties:{factId:idStr,promptId:idStr,candidateId:idStr,expectedVersion:idStr,value:str({minLength:1,maxLength:1000})}},
      MemoryPrompt: {type:"object",additionalProperties:false,required:["factId","key","threadId","promptId","candidateId","expectedVersion","value"],properties:{factId:idStr,key:str({minLength:1,maxLength:128}),threadId:idStr,promptId:idStr,candidateId:idStr,expectedVersion:idStr,value:str({minLength:1,maxLength:1000}),currentValue:str({minLength:1,maxLength:1000})}},
      ProposedFact: {
        type: "object",
        additionalProperties: false,
        required: ["factId", "key", "value", "status"],
        properties: {
          factId: idStr,
          key: str({ minLength: 1, maxLength: 128 }),
          value: str({ minLength: 1, maxLength: 1000 }),
          status: { enum: ["proposed", "confirmed"] },
          pendingChange: ref("PendingProfileChange"),
        },
      },
      MemoryItem:{type:"object",additionalProperties:false,required:["key","value","status","source","readOnly"],properties:{factId:idStr,key:str({minLength:1,maxLength:128}),value:str({minLength:1,maxLength:1000}),status:{enum:["confirmed","proposed"]},source:{enum:["chat","pathlynks","vidysea"]},pendingChange:ref("PendingProfileChange"),readOnly:{type:"boolean"},threadId:idStr,turnId:idStr,quote:str({maxLength:1000}),sourceLang:str({maxLength:35})}},
      MemoryGraph:{type:"object",additionalProperties:false,required:["items","nodes","edges"],properties:{items:{type:"array",maxItems:20,items:ref("MemoryItem")},nodes:{type:"array",maxItems:21,items:{type:"object",additionalProperties:false,required:["id","type"],properties:{id:str(),type:{enum:["student","fact"]},key:str(),value:str(),status:{enum:["confirmed","proposed"]}}}},edges:{type:"array",maxItems:20,items:{type:"object",additionalProperties:false,required:["from","to","type"],properties:{from:str(),to:str(),type:{const:"has_fact"}}}},nextCursor:str({maxLength:1024})}},
      QuestContext:{type:"object",additionalProperties:false,required:["role","island"],properties:{role:{enum:["greeter","ikigai","cadence","coach","decide"]},island:{enum:["hub","dashboard","help","know-yourself","career-selection","profile-building","university-selection"]}}},
      ThreadCreateRequest:{type:"object",additionalProperties:false,properties:{quest:ref("QuestContext")}},
      ThreadMetadata:{type:"object",additionalProperties:false,required:["threadId","createdAt","lastActivityAt","textStored"],properties:{threadId:idStr,createdAt:dateTime,lastActivityAt:dateTime,textStored:{type:"boolean"},quest:ref("QuestContext"),title:str({maxLength:80})}},
      ThreadList:{type:"object",additionalProperties:false,required:["threads"],properties:{threads:{type:"array",maxItems:50,items:ref("ThreadMetadata")},nextCursor:str({maxLength:1024}),arrival:ARRIVAL_NOTE}},
      ArrivalArmed:{type:"object",additionalProperties:false,required:["armed"],description:"On PathLynks: whether an unexpired hand-over note of this student was there to arm. On Vidysea armed is always false, and arrival is the note the sent code stood for, once; absent for a wrong, used or expired code.",properties:{armed:{type:"boolean"},arrival:ARRIVAL_NOTE}},
      ApplicationDraft: { type: "object", additionalProperties: false, required: ["draftId", "revision", "updatedAt", "lines", "documents", "versions"], description: "The student's own preparation sheet. Never sent to a university; it has no place for a name, a contact, an id number or a health detail.", properties: {
        draftId: idStr, revision: { ...draftDocNumber, description: "Counts the saves; also the number of the version shown" }, updatedAt: dateTime, lines: draftDocLines(true), documents: draftDocDocuments,
        versions: { type: "array", minItems: 1, maxItems: DRAFT_VERSIONS_MAX, items: { type: "object", additionalProperties: false, required: ["version", "savedAt"], properties: { version: draftDocNumber, savedAt: dateTime } } } } },
      DraftList: { type: "object", additionalProperties: false, required: ["enabled", "drafts", "start"], description: "`start` is what a new sheet begins with (confirmed details only). `enabled` false: saved memory is switched off, nothing new is kept.", properties: {
        enabled: { type: "boolean" }, drafts: { type: "array", maxItems: DRAFTS_MAX, items: ref("ApplicationDraft") },
        start: { type: "object", additionalProperties: false, required: ["lines", "documents"], properties: { lines: draftDocLines(true), documents: draftDocDocuments } },
        owner: { ...draftDocOwner, description: "A mark of whose drafts these are. It says nothing about the student; send it back with a save, so that a sheet filled by one student is never saved for the next one on the same page." } } },
      DraftSaveRequest: { type: "object", additionalProperties: false, required: ["revision", "lines", "documents"], description: "The whole sheet as it should be. A new draft has no draftId and revision 0; a change names the draft and the revision it started from.", properties: {
        draftId: idStr, revision: { type: "integer", minimum: 0, maximum: 1_000_000 }, lines: draftDocLines(false), documents: draftDocDocuments, owner: { ...draftDocOwner, description: "The `owner` of the list this sheet was opened from. Another student's mark is refused with `another_student`." } } },
      DraftRestoreRequest: { type: "object", additionalProperties: false, required: ["revision", "version"], properties: { revision: draftDocNumber, version: draftDocNumber } },
      DraftRefusal: { type: "object", additionalProperties: false, required: ["error"], description: "changed_elsewhere (409) carries the newer draft; same_target (409) carries the draft that is kept already for the course and university of a new one; draft_limit, memory_off and another_student (409); not_kept_here (400) names the lines that hold a contact, identity, family or health detail; helpline (400) names the lines with words of distress and carries the fixed help message, which is shown to the student as it is. Nothing was saved.", properties: {
        error: { enum: [...DRAFT_REFUSALS] }, draft: ref("ApplicationDraft"), keys: { type: "array", maxItems: DRAFT_KEYS.length, items: { enum: [...DRAFT_KEYS] } }, message: { type: "string", minLength: 1, maxLength: 8000 } } },
      PageState:PAGE_STATE_DOC,
      ProfileResponse: {
        type: "object",
        additionalProperties: false,
        required: ["facts", "proposed"],
        properties: { facts: { type: "array", items: ref("ProfileFact") }, proposed: { type: "array", items: ref("ProposedFact") }, memory:ref("MemoryGraph") },
      },
      FactDecisionRequest: {
        type: "object",
        additionalProperties: false,
        required: ["action"],
        properties: { action: { enum: [...FACT_DECISION_ACTIONS] }, value: str({ minLength: 1, maxLength: 1000, description: "Required for correct and candidate confirm/reject; binds displayed value" }),candidateId:idStr,expectedVersion:idStr,threadId:idStr },
        description: "Replacement confirm/reject requires current candidateId, expectedVersion and displayed value. Stale choices return 409 memory_changed. Reject retains the active value; erase removes both active and pending values.",
      },
      TurnRequest: {
        type: "object",
        additionalProperties: false,
        required: ["text"],
        properties: {
          text: str({ minLength: 1, maxLength: MAX_TURN_TEXT_LENGTH }),
          clientTurnId: str({ minLength: 1, maxLength: 128, description: "Idempotency key: a retry returns the same turn" }),
          guestChatId: str({ maxLength: 128, description: "The guest chat id (16-64 characters of A-Z a-z 0-9 _ -) the widget kept for this browser tab, sent once on the first signed-in turn: the student's earlier unclaimed guest turns of the same tenant are copied into this thread. Any other value is ignored" }),
          memoryConfirmation: ref("MemoryConfirmation"),
          page: ref("PageState"),
          outcome: OUTCOME_DOC,
          quest: { type: "object", additionalProperties: false, required: ["role", "island"], description: "Presentation context only; no identity, facts or permissions", properties: {
            role: { type: "string", enum: ["greeter", "ikigai", "cadence", "coach", "decide"] },
            island: { type: "string", enum: ["hub", "dashboard", "help", "know-yourself", "career-selection", "profile-building", "university-selection"] },
          } },
        },
      },
      TurnResponse: {
        type: "object",
        additionalProperties: false,
        required: ["state", "claims", "sources", "profileFactsUsed"],
        properties: {
          turnId: idStr,
          state: { enum: [...TURN_STATES] },
          message: str({ maxLength: 8000 }),
          claims: { type: "array", items: ref("Claim") },
          sources: { type: "array", items: ref("Source") },
          profileFactsUsed: { type: "array", items: ref("ProfileFact") },
          rankingProfile: str({ minLength: 1, maxLength: 64 }),
          memoryConfirmation: ref("MemoryPrompt"),
          liveRecord: {
            type: "string", enum: ["shortlist", "activity", "linked", "assessment", "preference", "vidysea_list"],
            description: "Fresh account result. Revalidate the current thread before display and exclude the result from local history.",
          },
          liveTable: {
            type: "object", additionalProperties: false, required: ["kind", "rows"],
            description: "Verified rows for the current signed-in student only. Categories contain the category and fit detail in rank order. Shortlists contain the programme and university. Discard on account change or close. Absent on replay.",
            properties: {
              kind: { type: "string", enum: ["categories", "shortlist"] },
              rows: {
                type: "array", minItems: 1, maxItems: 10,
                items: { type: "array", minItems: 2, maxItems: 2, items: str({ minLength: 1, maxLength: 160 }) },
              },
            },
          },
          shortlistCheck: {
            type: "string", enum: ["visible"],
            description: "Only the signed Vidysea development portal can verify its visible shortlist. No stored or write action.",
          },
          activityCheck: {
            type: "string", enum: ["next", "form", "log"],
            description: "Live signed PathLynks owner check for the current activity, its form or the log book. Never submits a form, marks an activity done or runs on replay.",
          },
          matchCheck: {
            type: "string", enum: ["categories", "people"],
            description: "Selects the matching view in Know Yourself for a fresh PathLynks pre-production owner reply. Never saved or replayed.",
          },
          assessmentCheck: {
            type: "object", additionalProperties: false, required: ["names", "learning", "biology"],
            description: "Fresh signed-in PathLynks pre-production reply only. Indicates missing assessment names or learning evidence. Biology requires learning. Never stored or replayed.",
            properties: { names: { type: "boolean" }, learning: { type: "boolean" }, biology: { type: "boolean" } },
            anyOf: [
              { properties: { learning: { const: true } } },
              { properties: { names: { const: true }, biology: { const: false } } },
            ],
          },
          answerBasis: { enum: ["model_knowledge", "web"], description: "model_knowledge: the reply came from the model's own knowledge and no relevant source was found. web: no knowledge-base source, the reply is a web-grounded answer with its web sources listed" },
          guestChatCarried: { const: true, description: "Only ever true. Set on a signed-in reply to a turn that carried guestChatId once the guest chat was copied into the account and its raw text removed, or when that is deliberately not possible for this student. Absent otherwise (the widget keeps sending the id)." },
          guestChatNone: { const: true, description: "Only ever true. Set on a signed-in reply to a turn that carried guestChatId when the server holds no guest rows for that id under the student's tenant, so there is nothing to carry. Never set on a crisis turn, a timeout or an error (the widget keeps the id then)." },
          ui: {
            type: "array", minItems: 2, maxItems: 2, items: { type: "object" },
            description: "Server-built A2UI v0.9 createSurface and updateComponents. Catalog (closed): Card, Column, Row, Text, Button, CheckBox, plus the VC catalog ToolCard {label, purpose, open: {href}}, Chips {items: [{label, ask}], 2-3}, StepList {steps}, ConfirmCard {title, fields, tickBox?, button: {label, action}}. A VC button action is only open {href: https}, ask {text} or act {id: shortlist.add, inputs} (the widget runs act in the student's own browser, never the server). Signed vc_switch uses a fixed Card, Column, unchecked CheckBox, primary Button and Text in that order. The button event carries one destination identifier from vy_shortlist, vy_journey, vy_applications, vy_scholarships, vy_search, vy_dashboard, pl_assessments, pl_activities, pl_subjects, pl_matches or pl_dashboard. It requires student confirmation and carries no redirect address or credentials. Built by the server from tool results, never by the model. Absent on crisis, sign-in, helpline and error replies.",
          },
          hostAction: { type: "object", additionalProperties: false, required: ["type", "url", "label"], properties: { type: { type: "string", enum: ["open"] }, url: { type: "string", format: "uri", maxLength: 600, pattern: "^https://" }, label: { type: "string", minLength: 1, maxLength: 200 } }, description: "Optional page action (5 Dec 2026): open the partner site's own search page beside the chat. The address is built by the server from closed lists (study level, field, countries); on the two test tenants it may also hold the student's own search words, only after a personal-detail check (a name, number, e-mail or link keeps them out and the closed-list label is used instead). The widget runs it only on a live reply, only for its own page's site and the /search path. Never stored; absent on crisis, sign-in, helpline and error replies." },
          switchCode: str({ pattern: ARRIVAL_CODE_RE.source, description: "Only when this reply leaves something for the other site (a switch card, or an ordinary signed-in PathLynks reply in a talk about studying abroad): the random one-time code of that note. The page keeps the newest one and uses it only when the student presses the switch, on the card or the site's own button. Never stored, absent on replay." }),
          applicationDraft: { type: "object", additionalProperties: false, properties: { draftId: { type: "string", minLength: 1, maxLength: 128 }, form: { type: "string", enum: ["uts"], description: "Only with the UTS form: the reply was about the draft read against that form, so the button that opens the form view is shown too" } }, description: "This reply is about the student's own application draft: show a button that opens the sheet, on that draft when draftId is there. Signed-in replies only; never replayed." },
          signInSuggested: { const: true, description: "Only ever true, never set on a signed-in reply: a guest answer that also invites the visitor to sign in for personal guidance" },
        },
      },
      ThreadCreated: { type: "object", additionalProperties: false, required: ["threadId"], properties: { threadId: idStr } },
      ThreadTurn: {
        type: "object",
        additionalProperties: false,
        required: ["turnId", "role", "channel", "text", "at"],
        properties: {
          turnId: idStr,
          role,
          channel: { enum: [...TURN_CHANNELS] },
          text: str({ maxLength: 8000 }),
          at: dateTime,
          claims: { type: "array", items: ref("Claim") },
          sources: { type: "array", items: ref("Source") },
          answerBasis: { enum: ["model_knowledge", "web"], description: "model_knowledge: the reply came from the model's own knowledge and no relevant source was found. web: no knowledge-base source, the reply is a web-grounded answer with its web sources listed" },
          source: { const: "guest", description: "Only ever \"guest\": the turn was copied in from the student's signed-out chat before sign-in" },
        },
      },
      Thread: {
        type: "object",
        additionalProperties: false,
        required: ["threadId", "turns"],
        description: "One history of text and voice turns in order",
        properties: {
          threadId: idStr,
          turns: { type: "array", items: ref("ThreadTurn") },
          readOnlySite: {
            type: "string",
            enum: ["Vidysea", "PathLynks"],
            description: "Linked chat history is read-only here. Continue the conversation on the named site.",
          },
          quest:ref("QuestContext"),
          textStored: { type: "boolean", description: "false when a turn was answered without storing its text (under-18 student with no guardian-consent signal; D-093 4A); such turns have empty text" },
        },
      },
      AnonymousTurnRequest: {
        type: "object",
        additionalProperties: false,
        required: ["text"],
        properties: {
          text: str({ minLength: 1, maxLength: MAX_TURN_TEXT_LENGTH }),
          invite: { type: "boolean", default: true, description: "false: the reply carries no sign-in invitation (a sign_in_required reply asks for the question in a general way instead)" },
          page: ref("PageState"),
          outcome: OUTCOME_DOC,
          chatId: str({ maxLength: 128, description: "Optional guest chat id (16-64 characters of A-Z a-z 0-9 _ -). Read only for a partner listed in VC_GUEST_LOG_TENANTS, where the turn is then kept with its real text (D-177); any other value, or an unlisted partner, keeps nothing and the turn is still answered" }),
          context: {
            type: "array",
            maxItems: 3,
            description: "The last guest turns (widget memory only), used only to resolve a follow-up's topic for a PathLynks or Vidysea guest; each q is gated like a question, each a is masked; never stored or logged. Ignored for other keys.",
            items: { type: "object", additionalProperties: false, required: ["q", "a"], properties: { q: str({ minLength: 1, maxLength: 500 }), a: str({ maxLength: 1000 }) } },
          },
        },
      },
      AnonymousError: {
        type: "object",
        additionalProperties: false,
        required: ["error", "helpline"],
        description: "Every non-200 answer from the anonymous route carries the static Tele-MANAS line, so a refusal never leaves a student in distress without it.",
        properties: { error: { type: "string" }, helpline: { type: "string" } },
      },
      AnonymousTurnResponse: {
        type: "object",
        additionalProperties: false,
        required: ["state", "claims", "sources"],
        properties: {
          state: { enum: [...ANONYMOUS_STATES] },
          message: str({ maxLength: 8000 }),
          claims: { type: "array", items: ref("Claim") },
          sources: { type: "array", items: ref("Source") },
          answerBasis: { enum: ["model_knowledge", "web"], description: "model_knowledge: the reply came from the model's own knowledge and no relevant source was found. web: no knowledge-base source, the reply is a web-grounded answer with its web sources listed" },
          ui: { type: "array", minItems: 2, maxItems: 2, items: { type: "object" }, description: "Optional A2UI v0.9 surface: a createSurface message then an updateComponents message. Catalog (closed): Card, Column, Row, Text, Button, plus the VC catalog ToolCard {label, purpose, open: {href}}, Chips {items: [{label, ask}], 2-3}, StepList {steps}, ConfirmCard {title, fields, tickBox?, button: {label, action}}. A VC button action is only open {href: https}, ask {text} or act {id: shortlist.add, inputs} (the widget runs act in the student's own browser, never the server). Built by the server from tool results, never by the model. Absent on crisis, sign-in, helpline and error replies." },
          hostAction: { type: "object", additionalProperties: false, required: ["type", "url", "label"], properties: { type: { type: "string", enum: ["open"] }, url: { type: "string", format: "uri", maxLength: 600, pattern: "^https://" }, label: { type: "string", minLength: 1, maxLength: 200 } }, description: "Optional page action (5 Dec 2026): open the partner site's own search page beside the chat. The address is built by the server from closed lists (study level, field, countries); on the two test tenants it may also hold the student's own search words, only after a personal-detail check (a name, number, e-mail or link keeps them out and the closed-list label is used instead). The widget runs it only on a live reply, only for its own page's site and the /search path. Never stored; absent on crisis, sign-in, helpline and error replies." },
          signInSuggested: {
            const: true,
            description: "Only ever true. Set on a PathLynks guest answer (state ok) built from the public Career Library that also invites the visitor to sign in for guidance personal to them; the widget then shows its Sign in button (data-vc-signin-url). Absent on every other reply.",
          },
        },
      },
      AudioFormat: {
        type: "object",
        additionalProperties: false,
        required: ["format", "inputSampleRateHz", "outputSampleRateHz"],
        properties: { format: { const: "pcm16" }, inputSampleRateHz: { const: 16000 }, outputSampleRateHz: { const: 24000 } },
      },
      LimitsConfig: {
        type: "object",
        additionalProperties: false,
        description: "Per-tenant configurable; the defaults are the D-088 numbers",
        default: DEFAULT_LIMITS,
        required: ["requestsPerMinute", "anonymousRequestsPerMinute", "voiceMinutesPerMonth", "voiceSessionMaxMinutes", "crisisMaxAudioMsAfterTrigger", "audio"],
        properties: {
          requestsPerMinute: { type: "integer", minimum: 1 },
          anonymousRequestsPerMinute: { type: "integer", minimum: 1 },
          voiceMinutesPerMonth: { type: "integer", minimum: 1 },
          voiceSessionMaxMinutes: { type: "integer", minimum: 1 },
          crisisMaxAudioMsAfterTrigger: { type: "integer", minimum: 1 },
          audio: ref("AudioFormat"),
        },
      },
      VoiceSessionResponse: {
        type: "object",
        additionalProperties: false,
        required: ["token", "wsUrl", "expiresAt", "sessionMaxMinutes", "audio"],
        properties: {
          token: str({ minLength: 1, maxLength: 4096 }),
          wsUrl: str({ pattern: "^wss?://\\S+$" }),
          expiresAt: dateTime,
          sessionMaxMinutes: { type: "integer", minimum: 1 },
          audio: ref("AudioFormat"),
        },
      },
      VoiceFlagReason: { enum: [...VOICE_FLAG_REASONS] },
    },
  },
  "x-websocket": {
    description:
      "Connect to wsUrl with the voice-session token. Client sends JSON control messages and binary PCM16 frames; server sends JSON events " +
      "and binary PCM16 frames. Every server event has an eventId; reconnect with start.lastEventId to resume. Spoken output is audited after the fact (A9b), not enforced pre-send.",
    audio: { format: "pcm16", inputSampleRateHz: 16000, outputSampleRateHz: 24000, framing: "binary" },
    clientEvents: {
      start: eventDoc(["threadId"], { threadId: idStr, lastEventId: eventId, lang: { enum: ["en", "hi", "hi-Latn"] } }),
      interrupt: eventDoc([], {}),
      end: eventDoc([], {}),
      confirm: eventDoc(["key", "accepted"], { key: str({ minLength: 1, maxLength: 128 }), accepted: { type: "boolean" },value:str({minLength:1,maxLength:1000}),candidateId:idStr,expectedVersion:idStr,threadId:idStr,promptId:idStr }),
    },
    serverEvents: {
      "transcript.partial": eventDoc(["eventId", "role", "text"], { eventId, role, text: str({ maxLength: 8000 }) }),
      "transcript.final": eventDoc(["eventId", "role", "text"], { eventId, role, text: str({ maxLength: 8000 }), turnId: idStr }),
      "answer.sources": eventDoc(["eventId", "sources", "claims"], {
        eventId,
        sources: { type: "array", items: ref("Source") },
        claims: { type: "array", items: ref("Claim") },
      }),
      state: eventDoc(["eventId", "state"], { eventId, state: { enum: [...TURN_STATES] } }),
      flag: eventDoc(["eventId", "reason"], { eventId, reason: ref("VoiceFlagReason"), detail: str({ maxLength: 500 }) }),
      confirm: eventDoc(["eventId", "fact"], {
        eventId,threadId:idStr,promptId:idStr,question:str({minLength:1,maxLength:2400}),
        fact: {
          type: "object",
          additionalProperties: false,
          required: ["key", "value"],
          properties: { key: str({ minLength: 1, maxLength: 128 }), value: str({ minLength: 1, maxLength: 1000 }),candidateId:idStr,expectedVersion:idStr,currentValue:str({minLength:1,maxLength:1000}) },
        },
      }),
      error: eventDoc(["eventId", "code", "message"], { eventId, code: str({ minLength: 1, maxLength: 64 }), message: str({ maxLength: 500 }) }),
      interrupted: eventDoc(["eventId"], { eventId }),
    },
  },
  paths: {
    "/v1/students/{studentId}/chat/threads": {
      get: draftOp(["student"], {operationId:"listChatThreads",summary:"List owned sessions in immutable createdAt/threadId order",parameters:[studentId,{name:"limit",in:"query",schema:{type:"integer",minimum:1,maximum:50}},{name:"cursor",in:"query",schema:str({maxLength:1024})}],responses:{"200":ok("Owned sessions",ref("ThreadList")),...studentErrors}}),
      post: draftOp(["student"], {
        requestBody:{required:false,content:{"application/json":{schema:ref("ThreadCreateRequest")}}},
        operationId: "createChatThread",
        summary: "Start a thread for the authenticated student (the JWT student must equal studentId)",
        parameters: [studentId],
        responses: { "201": ok("The new thread", ref("ThreadCreated")), ...studentErrors },
      }),
    },
    "/v1/students/{studentId}/chat/threads/{threadId}": {
      get: draftOp(["student"], {
        operationId: "getChatThread",
        summary: "One history of text and voice turns, in order",
        parameters: [studentId, threadId],
        responses: { "200": ok("The thread", ref("Thread")), ...studentErrors },
      }),
    },
    "/v1/students/{studentId}/chat/threads/{threadId}/turns": {
      post: draftOp(["student"], {
        operationId: "postChatTurn",
        summary: "Send a text turn; idempotent on clientTurnId. Sourced answers come from the knowledge base; with no servable source the message is general expert guidance (with VC_GROUNDING=gemini, an answer grounded in Google Search whose links come back as sources of kind web, never inside the message). Such a general answer that carries at least one linked source is state ok with no claims and answerBasis web or model_knowledge; with no linked source, a refusal, a topic decline or a failure of the model chain (the fixed refusal text) the state is no_sourced_answer (no claims)",
        parameters: [studentId, threadId],
        requestBody: { required: true, ...json(ref("TurnRequest")) },
        responses: { "200": okTurn("The answer", ref("TurnResponse")), ...studentErrors, "413": { description: "Body larger than 64 KiB (never scanned; carries the static Tele-MANAS line)", ...json(ref("AnonymousError")) } },
      }),
    },
    "/v1/students/{studentId}/chat/threads/{threadId}/voice/sessions": {
      post: draftOp(["student"], {
        operationId: "createVoiceSession",
        summary: "Open a live voice session; returns a short-lived token and the WebSocket URL (see x-websocket). Disabled until A10 passes",
        parameters: [studentId, threadId],
        responses: { "201": ok("The voice session", ref("VoiceSessionResponse")), ...studentErrors },
      }),
    },
    "/v1/students/{studentId}/chat/profile": {
      get: draftOp(["student"], {
        operationId: "getChatProfile",
        summary: "Facts in use (Pathlynks-supplied or student-confirmed) and chat-extracted facts proposed for confirmation",
        parameters: [studentId],
        responses: { "200": ok("The profile", ref("ProfileResponse")), ...studentErrors },
      }),
    },
    "/v1/students/{studentId}/chat/profile/facts/{factId}/decision": {
      post: draftOp(["student"], {
        operationId: "decideProfileFact",
        summary: "Confirm, correct, reject or erase an owned fact; stale candidate/version returns 409 memory_changed",
        parameters: [studentId, factId],
        requestBody: { required: true, ...json(ref("FactDecisionRequest")) },
        responses: { "200": ok("The updated profile", ref("ProfileResponse")), ...studentErrors },
      }),
    },
    "/v1/students/{studentId}/chat/arrival/arm": {
      post: draftOp(["student"], {
        operationId: "armChatArrival",
        summary: "The student pressed the switch to the other site: arm the one-time note left for them (60 minutes) on PathLynks, own account only; on Vidysea hand in the one-time code the same browser brought along and get that note once. Any other tenant gets armed:false.",
        parameters: [studentId],
        requestBody: { required: false, content: { "application/json": { schema: { type: "object", description: "An object under 1 KiB. Only code is read, any other field is ignored; the student comes from the token, never from the body.", properties: { code: str({ pattern: ARRIVAL_CODE_RE.source, description: "On Vidysea only: the switchCode that came with the reply on PathLynks. It takes the note, once." }) }, additionalProperties: true } } } },
        responses: { "200": ok("Whether a note was armed", ref("ArrivalArmed")), "413": { description: "Body larger than 1 KiB", ...json(ref("AnonymousError")) }, "503": { description: "The note could not be read; the body never carries the cause", ...json(ref("AnonymousError")) }, ...studentErrors },
      }),
    },
    ...applicationDraftPaths("Application", (o) => draftOp(["student"], o), [], studentErrors),
    "/v1/public/chat/turns": {
      post: draftOp([], {
        operationId: "postAnonymousTurn",
        summary:
          "Anonymous text turn (B21 exception): generic knowledge-base questions only; personal or ambiguous questions return sign_in_required; crisis returns the fixed message with Tele-MANAS. Nothing is stored except a text-free daily counter",
        security: [],
        requestBody: { required: true, ...json(ref("AnonymousTurnRequest")) },
        responses: {
          "200": okTurn("The answer", ref("AnonymousTurnResponse")),
          "400": { description: "Malformed body, unknown field or over-long text", ...json(ref("AnonymousError")) },
          "405": { description: "Only POST is served", headers: { Allow: { schema: { type: "string" } } }, ...json(ref("AnonymousError")) },
          "413": { description: "Body larger than 64 KiB", ...json(ref("AnonymousError")) },
          "429": { description: "More than the anonymous requests-per-minute limit from this client (crisis messages are never limited)", headers: { "Retry-After": { schema: { type: "integer", minimum: 1 } } }, ...json(ref("AnonymousError")) },
          "500": { description: "Unexpected failure; the body never carries the cause", ...json(ref("AnonymousError")) },
        },
      }),
    },
    "/v1/public/chat/history": {
      post: draftOp([], {
        operationId: "postAnonymousHistory",
        summary:
          "Guest chat read-back (3 Dec): the chat box of a guest who moved to another page of the same site reads its own chat back by the tab's random chat id. Page key required; only for a tenant whose guest log is on; at most 10 turns, question and answer text with the answer's state and https source links only; a claimed chat reads back nothing",
        security: [],
        requestBody: { required: true, ...json({ type: "object", additionalProperties: false, required: ["chatId"], properties: { chatId: { type: "string", pattern: "^[A-Za-z0-9_-]{16,64}$" } } }) },
        responses: {
          "200": ok("The turns, oldest first", { type: "object", additionalProperties: false, required: ["turns"], properties: { turns: { type: "array", maxItems: 10, items: { type: "object", additionalProperties: false, required: ["q", "a"], properties: { q: { type: "string" }, a: { type: "string" }, state: { type: "string", enum: ["ok", "no_sourced_answer", "sign_in_required"] }, sources: { type: "array", maxItems: 8, items: { type: "object", additionalProperties: false, required: ["title", "url"], properties: { title: { type: "string" }, url: { type: "string", pattern: "^https://" } } } } } } } } }),
          "400": { description: "Malformed body or any field other than chatId", ...json(ref("AnonymousError")) },
          "401": { description: "No page key, or a key that is not valid for this origin", ...json(ref("AnonymousError")) },
          "429": { description: "Over the anonymous requests-per-minute limit", headers: { "Retry-After": { schema: { type: "integer", minimum: 1 } } }, ...json(ref("AnonymousError")) },
        },
      }),
    },
  },
} as const;

/**
 * pc-docs-openapi D1 (D-111; K5 serves it at GET /v1/partner/openapi.json): the OpenAPI 3.1 document for the PARTNER routes: the public chat turn (page key),
 * the student chat routes (server key + student headers, or a site token the partner's own site signs) and this document itself. Voice sessions are not described: they arrive with pc-voice.
 *
 * Schemas are NOT copied: each one is the very object STUDENT_API_DRAFT already keeps in step with the Zod schemas of @vc/schemas, so the two documents cannot
 * diverge, and apps/api/tests/partner-openapi.test.ts re-checks every one against Zod. What is written here is only what the draft does not say: the two key kinds,
 * the headers, the errors the partner routes really return, and the limits (the D-088 defaults, checked against DEFAULT_LIMITS in the test).
 *
 * The auth facts (partners.ts, anonymous.ts, chat.ts): a PAGE key `vck_pub_<partnerId>_<43>` opens only POST /v1/public/chat/turns and the guest read-back POST /v1/public/chat/history (header X-VC-Key; from a browser the
 * Origin must be one of the partner's allowed origins); a SERVER key `vck_srv_<partnerId>_<43>` opens only the student chat routes (Authorization: Bearer, plus the
 * X-VC-Student-* headers; never CORS, never in a browser; the same routes also take a site token, and only a VERIFIED site token from one of its partner's listed origins is
 * given a served answer with the browser access headers; the one other case is the 401 for a site token that does not verify, readable from an address an active partner lists). A key of the wrong scope, a malformed, unknown, revoked or rotated-out key, or a page key from a foreign
 * origin is one uniform 401. A rotate or revoke reaches a running server within 60 s.
 */
const PD = STUDENT_API_DRAFT.components.schemas;
const PARTNER_SCHEMA_NAMES = [
  "Claim",
  "Source",
  "ProfileFact",
  "ProposedFact","PendingProfileChange","MemoryConfirmation","MemoryPrompt",
  "ProfileResponse",
  "MemoryItem","MemoryGraph","QuestContext","ThreadCreateRequest","ThreadMetadata","ThreadList","ArrivalArmed","PageState",
  "ApplicationDraft","DraftList","DraftSaveRequest","DraftRestoreRequest","DraftRefusal",
  "FactDecisionRequest",
  "TurnRequest",
  "TurnResponse",
  "ThreadCreated",
  "ThreadTurn",
  "Thread",
  "AnonymousTurnRequest",
  "AnonymousTurnResponse",
  "AnonymousError",
] as const;
const partnerSchemas = Object.fromEntries(PARTNER_SCHEMA_NAMES.map((n) => [n, PD[n]])) as { [K in (typeof PARTNER_SCHEMA_NAMES)[number]]: (typeof PD)[K] };

const hdrParam = (name: string, required: boolean, schema: object, description: string) => ({ name, in: "header", required, schema, description });
const originParam = hdrParam(
  "Origin",
  false,
  { type: "string" },
  "Sent by every browser. With a page key it must be one of the partner's allowed origins (otherwise 401). A call with no Origin header (a script, curl) is not a browser and is not origin-checked.",
);
const studentHeaders = [
  hdrParam("X-VC-Student-Id", true, { type: "string", pattern: ID.pattern }, "The student, as your backend knows them. Must equal the {studentId} in the path, otherwise 404. Missing or invalid: 400."),
  hdrParam("X-VC-Student-Age", false, { type: "integer", minimum: 0, maximum: 120 }, "Whole years. Missing or invalid means the student is treated as a minor (fail closed)."),
  hdrParam("X-VC-Guardian-Consent", false, { type: "string", enum: ["true"] }, "Only the exact value `true` counts as guardian consent; any other value sent is no consent. A minor without consent has no text stored. A partner whose site owns consent (set by VC on request) may leave this header out: its students then count as consented, while a value you do send still stands."),
] as const;

const retryAfter = { description: "Seconds until the next request is accepted", schema: { type: "integer", minimum: 1 }, required: true } as const;
const wwwAuth = { description: 'Always `Bearer realm="vc-api"`', schema: { type: "string" } } as const;
const errorRes = (description: string, schema: "Error" | "AnonymousError", headers?: object) => ({ description, ...(headers ? { headers } : {}), ...json(ref(schema)) });

const partnerResponses = {
  StudentBadRequest: errorRes("Invalid path id, body or X-VC-Student-Id (`invalid_request`)", "Error"),
  StudentUnauthorized: errorRes("One identical answer for a missing bearer, a malformed, unknown, revoked or rotated-out key, or a PAGE key (wrong scope)", "Error", { "WWW-Authenticate": wwwAuth }),
  StudentNotFound: errorRes("No such thread or fact for this student of this partner, or X-VC-Student-Id is not the {studentId} of the path. A partner can never see another partner's students", "Error"),
  StudentConflict: errorRes("`turn_in_progress` (retry after 2 s), `turn_id_conflict`, `student_fenced` or `conflict`", "Error"),
  StudentTooLarge: errorRes("Body larger than 64 KiB (never scanned; carries the static Tele-MANAS line)", "AnonymousError"),
  StudentTooMany: errorRes("More than 30 requests a minute for this partner's student (the D-088 default)", "Error", { "Retry-After": retryAfter }),
  StudentUnavailable: errorRes("`partner_registry_unavailable`, `profile_unavailable` or `writer_deadline`: nothing was changed, retry", "Error"),
  StudentInternal: errorRes("Unexpected failure; the body never carries the cause", "Error"),
  PublicBadRequest: errorRes("Malformed JSON, an unknown field, a missing `text`, or over-long text (`invalid_request`)", "AnonymousError"),
  PublicUnauthorized: errorRes(
    "One identical answer for a malformed, blank, repeated, unknown, revoked or rotated-out key, a SERVER key (wrong scope), a page key sent from an Origin that is not the partner's, or no key when the server requires one. Carries the static Tele-MANAS line",
    "AnonymousError",
    { "WWW-Authenticate": wwwAuth },
  ),
  PublicMethod: errorRes("Only POST is served", "AnonymousError", { Allow: { schema: { type: "string" } } }),
  PublicTooLarge: errorRes("Body larger than 64 KiB", "AnonymousError"),
  PublicTooMany: errorRes("More than 10 requests a minute from this client for this partner (the D-088 default). A crisis message is never limited", "AnonymousError", { "Retry-After": retryAfter }),
  PublicUnavailable: errorRes("`partner_registry_unavailable`: the key store could not be read (fail closed)", "AnonymousError"),
  PublicInternal: errorRes("Unexpected failure; the body never carries the cause", "AnonymousError"),
} as const;
const pr = (name: keyof typeof partnerResponses) => ({ $ref: `#/components/responses/${name}` });

const studentCommon = {
  "400": pr("StudentBadRequest"),
  "401": pr("StudentUnauthorized"),
  "404": pr("StudentNotFound"),
  "409": pr("StudentConflict"),
  "429": pr("StudentTooMany"),
  "500": pr("StudentInternal"),
  "503": pr("StudentUnavailable"),
} as const;
const studentOp = (op: object) => ({ security: [{ serverKey: [] }], "x-rate-limit": { requests: DEFAULT_LIMITS.requestsPerMinute, windowSeconds: 60, per: "partner + student" }, ...op });

export const PARTNER_OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "Virtual Counsellor partner API",
    version: "1.0.0",
    description:
      "Chat with the Virtual Counsellor from your own site or backend. Every partner has two keys. " +
      "The PAGE key (`vck_pub_<partnerId>_<43 characters>`) may sit in public HTML: it opens only POST /v1/public/chat/turns and the guest read-back POST /v1/public/chat/history, sent as the X-VC-Key header, and from a browser only for the partner's own origins. " +
      "The SERVER key (`vck_srv_<partnerId>_<43 characters>`) stays on your backend, never in a browser: it opens only the student chat routes, sent as `Authorization: Bearer`, together with the X-VC-Student-Id, X-VC-Student-Age and X-VC-Guardian-Consent headers (a missing age means a minor). " +
      "The student chat routes also accept a site token: a short-lived bearer token that your own site signs (RS256 or ES256) for its signed-in student, so the student's browser can call them directly. " +
      "A served answer carries the browser access header only for a verified site token whose page address is on that partner's own list. " +
      "One refusal is readable: when a site token does not verify, the 401 answer (and only that answer) carries the access header for a page address that an active partner has listed, with no credentials header and no data. " +
      "A server key never gets an access header. " +
      "A key used on the wrong route, a malformed, unknown, revoked or rotated-out key, and a page key from a foreign origin all get the same 401. " +
      "A rotate or revoke takes effect within 60 seconds. Limits (per minute, with a Retry-After on 429): 10 anonymous turns per partner and client, 30 student requests per partner's student (the chat list and the saved profile are counted apart, 30 of their own). " +
      "A crisis message always gets the fixed crisis answer (state `escalated`) with Tele-MANAS 14416 (112 in immediate danger), and is never rate limited on the anonymous route.",
  },
  servers: [{ url: "/" }],
  "x-voice": { status: "coming with pc-voice", description: "Voice sessions for partner keys are not part of this document yet; their routes and fields will be added when pc-voice ships." },
  security: [],
  components: {
    securitySchemes: {
      pageKey: {
        type: "apiKey",
        in: "header",
        name: "X-VC-Key",
        description: "The PAGE key, `vck_pub_<partnerId>_<43 characters>`. Public by design; works only on POST /v1/public/chat/turns and POST /v1/public/chat/history and, from a browser, only from the partner's allowed origins.",
      },
      serverKey: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "vck_srv_<partnerId>_<43 characters>",
        description: "The SERVER key, sent as `Authorization: Bearer vck_srv_...`. Secret: keep it on your backend, never in a browser (it gets no CORS headers). Works only on the student chat routes, which also need the X-VC-Student-* headers. The tenant is your partner id. The student chat routes also accept a site token (a bearer token your site signs with RS256 or ES256); that is the only student credential a browser may carry, and a server key never gets an access header, not even on a 401.",
      },
    },
    responses: partnerResponses,
    schemas: { Error: OPENAPI_DOCUMENT.components.schemas.Error, ...partnerSchemas },
  },
  paths: {
    "/v1/partner/openapi.json": {
      get: {
        operationId: "getPartnerOpenApi",
        summary: "This document. No key needed; CORS is granted to a partner's page key from its allowed origins",
        security: [],
        responses: {
          "200": ok("The OpenAPI 3.1 document"),
          "405": { description: "Only GET and OPTIONS are served", headers: { Allow: { schema: { type: "string" } } }, ...json({ type: "object", properties: { error: { type: "string" } } }) },
        },
      },
    },
    "/v1/public/chat/turns": {
      post: {
        operationId: "postPartnerPublicTurn",
        summary:
          "Anonymous text turn from a web page (page key). Generic knowledge-base questions only; personal or ambiguous questions return `sign_in_required`; a crisis returns the fixed message with Tele-MANAS. Nothing is stored except a text-free daily counter",
        description:
          "Send X-VC-Key with the PAGE key. Without a key the route still answers unless the server runs with VC_PARTNER_KEY_REQUIRED=true (then 401). With a key, the limit is per partner and client and your partner id is counted in usage (never the text). A browser needs the Origin to be in the partner's allowed list; the answer then carries Access-Control-Allow-Origin for exactly that origin (never `*`) and exposes Retry-After.",
        security: [{ pageKey: [] }, {}],
        "x-rate-limit": { requests: DEFAULT_LIMITS.anonymousRequestsPerMinute, windowSeconds: 60, per: "partner + client", crisisExempt: true },
        parameters: [originParam],
        requestBody: { required: true, ...json(ref("AnonymousTurnRequest")) },
        responses: {
          "200": okTurn("The answer", ref("AnonymousTurnResponse")),
          "400": pr("PublicBadRequest"),
          "401": pr("PublicUnauthorized"),
          "405": pr("PublicMethod"),
          "413": pr("PublicTooLarge"),
          "429": pr("PublicTooMany"),
          "500": pr("PublicInternal"),
          "503": pr("PublicUnavailable"),
        },
      },
    },
    "/v1/public/chat/history": {
      post: {
        operationId: "postPartnerPublicHistory",
        summary:
          "Guest chat read-back (page key): the chat window of a guest who moved to another page of your site reads its own chat back by the tab's random chat id. Only when guest chats are kept for your partner id; at most 10 turns, question and answer text with the answer's state and https source links only; a chat already carried into an account reads back nothing",
        description:
          "Send X-VC-Key with the PAGE key and the body {\"chatId\": \"<the id the window sent with its turns>\"}; any other field is a 400. Same CORS as the turn route, with its own limit (30 per minute per partner and client). Answers are never cached (Cache-Control: no-store).",
        security: [{ pageKey: [] }],
        "x-rate-limit": { requests: 30, windowSeconds: 60, per: "partner + client" },
        parameters: [originParam],
        requestBody: { required: true, ...json({ type: "object", additionalProperties: false, required: ["chatId"], properties: { chatId: { type: "string", pattern: "^[A-Za-z0-9_-]{16,64}$" } } }) },
        responses: {
          "200": ok("The turns, oldest first", { type: "object", additionalProperties: false, required: ["turns"], properties: { turns: { type: "array", maxItems: 10, items: { type: "object", additionalProperties: false, required: ["q", "a"], properties: { q: { type: "string" }, a: { type: "string" }, state: { type: "string", enum: ["ok", "no_sourced_answer", "sign_in_required"] }, sources: { type: "array", maxItems: 8, items: { type: "object", additionalProperties: false, required: ["title", "url"], properties: { title: { type: "string" }, url: { type: "string", pattern: "^https://" } } } } } } } } }),
          "400": pr("PublicBadRequest"),
          "401": pr("PublicUnauthorized"),
          "413": pr("PublicTooLarge"),
          "429": pr("PublicTooMany"),
          "500": pr("PublicInternal"),
          "503": pr("PublicUnavailable"),
        },
      },
    },
    "/v1/students/{studentId}/chat/threads": {
      get: studentOp({operationId:"listPartnerChatThreads",summary:"List owned sessions",parameters:[studentId,...studentHeaders,{name:"limit",in:"query",schema:{type:"integer",minimum:1,maximum:50}},{name:"cursor",in:"query",schema:str({maxLength:1024})}],responses:{"200":ok("Owned sessions",ref("ThreadList")),...studentCommon}}),
      post: studentOp({
        requestBody:{required:false,content:{"application/json":{schema:ref("ThreadCreateRequest")}}},
        operationId: "createPartnerChatThread",
        summary: "Start a thread for one of your students (server key)",
        parameters: [studentId, ...studentHeaders],
        responses: { "201": ok("The new thread", ref("ThreadCreated")), ...studentCommon },
      }),
    },
    "/v1/students/{studentId}/chat/threads/{threadId}": {
      get: studentOp({
        operationId: "getPartnerChatThread",
        summary: "One history of turns, in order",
        parameters: [studentId, threadId, ...studentHeaders],
        responses: { "200": ok("The thread", ref("Thread")), ...studentCommon },
      }),
    },
    "/v1/students/{studentId}/chat/threads/{threadId}/turns": {
      post: studentOp({
        operationId: "postPartnerChatTurn",
        summary:
          "Send a text turn; idempotent on clientTurnId. The answer is personalised to the student's profile. A crisis returns state `escalated` with the fixed crisis message and Tele-MANAS 14416 (112 in immediate danger)",
        parameters: [studentId, threadId, ...studentHeaders],
        requestBody: { required: true, ...json(ref("TurnRequest")) },
        responses: { "200": okTurn("The answer", ref("TurnResponse")), ...studentCommon, "413": pr("StudentTooLarge") },
      }),
    },
    "/v1/students/{studentId}/chat/arrival/arm": {
      post: studentOp({
        operationId: "armPartnerChatArrival",
        summary: "The student pressed the switch to the other site: arm the one-time university search left for them so it may open by itself (60 minutes). Hosted PathLynks sessions only; any other tenant gets armed:false",
        parameters: [studentId, ...studentHeaders],
        requestBody: { required: false, content: { "application/json": { schema: { type: "object", description: "Send {}. Any JSON object under 1 KiB is accepted and ignored; the student comes from the token, never from the body.", additionalProperties: true } } } },
        responses: { "200": ok("Whether a note was armed", ref("ArrivalArmed")), ...studentCommon, "413": errorRes("Body larger than 1 KiB", "Error") },
      }),
    },
    "/v1/students/{studentId}/chat/profile": {
      get: studentOp({
        operationId: "getPartnerChatProfile",
        summary: "Facts in use (supplied by your backend or confirmed by the student) and chat-extracted facts proposed for confirmation",
        parameters: [studentId, ...studentHeaders],
        responses: { "200": ok("The profile", ref("ProfileResponse")), ...studentCommon },
      }),
    },
    "/v1/students/{studentId}/chat/profile/facts/{factId}/decision": {
      post: studentOp({
        operationId: "decidePartnerProfileFact",
        summary: "Confirm, correct, reject or erase an owned fact; stale candidate/version returns 409 memory_changed",
        parameters: [studentId, factId, ...studentHeaders],
        requestBody: { required: true, ...json(ref("FactDecisionRequest")) },
        responses: { "200": ok("The updated profile", ref("ProfileResponse")), ...studentCommon, "413": errorRes("Body larger than 64 KiB", "Error") },
      }),
    },
    ...applicationDraftPaths("PartnerApplication", studentOp, studentHeaders, studentCommon),
  },
} as const;

/**
 * 28 Dec, feature 21: the student side of "ask a human counsellor". Kept apart from STUDENT_API_DRAFT on purpose: that draft is pinned equal to CHAT_ROUTES, and these
 * five paths are served by handover.ts (a separate handler with its own per-site switch). tests/handover-openapi.test.ts keeps this list equal to HANDOVER_STUDENT_ROUTES.
 * Every path answers 404 `not_available` (with `message` in the asked language) when the site has the feature off.
 */
const hLang = { name: "lang", in: "query", required: false, schema: { enum: [...HANDOVER_LANGS] } } as const;
const hStudentOp = (operationId: string, summary: string, extra: object = {}) => ({ operationId, summary, "x-roles": ["student"], ...extra });
export const HANDOVER_STUDENT_API = {
  openapi: "3.1.0",
  info: { title: "Virtual Counsellor: ask a human counsellor (student side)", version: "1.0.0" },
  paths: {
    "/v1/students/{studentId}/handover/preview": {
      get: hStudentOp("previewHandover", "The draft of what would be shared. Nothing is stored. 200 {enabled, owner, lang, parts:[{key, value, maxLength}], texts, openRequest?}", { parameters: [studentId, hLang], responses: { "200": ok("The draft"), ...errors } }),
    },
    "/v1/students/{studentId}/handover/requests": {
      get: hStudentOp("listHandoverRequests", "The student's own requests with status text and reply. 200 {owner, requests, texts}", { parameters: [studentId, hLang], responses: { "200": ok("The requests"), ...errors } }),
      post: hStudentOp("createHandoverRequest", "Confirm and send: the parts as the student left them, a one-time request key and the owner tag the preview carried (another tag: 409 owner_changed, nothing stored). 201 {outcome:created, request, maskedKeys?, crisisMessage?}; 200 {outcome:same_request|already_open, request, message?}", {
        parameters: [studentId, hLang],
        requestBody: { required: true, ...json({ type: "object", additionalProperties: false, required: ["requestKey", "owner", "parts"], properties: {
          requestKey: { type: "string", pattern: "^[A-Za-z0-9_-]{16,64}$" }, owner: { type: "string", pattern: "^[0-9a-f]{16}$" }, lang: { enum: [...HANDOVER_LANGS] },
          parts: { type: "array", minItems: 1, maxItems: Object.keys(HANDOVER_PART_LIMITS).length, items: { type: "object", additionalProperties: false, required: ["key", "value"], properties: { key: { enum: Object.keys(HANDOVER_PART_LIMITS) }, value: { type: "string", minLength: 1 } } } } } }) },
        responses: { "200": ok("The same or the open request"), "201": ok("Created"), ...errors } }),
    },
    "/v1/students/{studentId}/handover/requests/{handoverId}/withdraw": {
      post: hStudentOp("withdrawHandoverRequest", "Take the request back, until it is replied. 200 {request}; 409 not_allowed_now", { parameters: [studentId, handoverId], responses: { "200": ok("The request"), ...errors } }),
    },
    "/v1/students/{studentId}/handover/requests/{handoverId}/helped": {
      post: hStudentOp("markHandoverHelped", "After a reply, once: did it help. 200 {request, thanks}; 409 not_allowed_now", {
        parameters: [studentId, handoverId], requestBody: { required: true, ...json({ type: "object", additionalProperties: false, required: ["helped"], properties: { helped: { type: "boolean" } } }) }, responses: { "200": ok("The request"), ...errors } }),
    },
  },
} as const;
