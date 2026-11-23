# Intent: host-proxy-ref (DRAFT, 2026-11-22)

**Originator:** Umesh (chat, 2026-11-22: build what is remaining) · **Task:** T-071 · **Branch:** `wave/host-proxy-ref` (cut from `integrate/vc-22nov`, head `9256b85a`) · **Status:** draft, documents only. No code and no tests exist yet.

Audience: `api-only`. The readers are host-site developers (Pathlynks, Vidysea). The consuming systems are the widget and the VC chat API. There are no end-user types and no persona walk. The student sees only what the widget already shows.

Sources read on 2026-11-22 (read, not run): `apps/widget/src/vc-widget.js`, `apps/widget/src/voice.js`, `apps/api/src/chat.ts`, `apps/api/src/voice.ts`, `apps/api/src/partners.ts`, `packages/schemas/src/student-api.ts`, `docs/partner-integration.md`, `apps/widget/README.md`, and the contracts `qa/contracts/quest-successor.md` (Q2, Q5, Q15, Q23, I5), `qa/contracts/counselling-engine.md` (B24.1) and `qa/contracts/partner-chatbot.md` (K3, K4, W2, V2, D2, I1 to I4). Line numbers below are for this worktree.

## Problem
A student who is signed in on a host site should be able to chat with VC inside the embeddable widget, and VC must never trust the browser for who the student is.

What the code shows:
- The widget has a signed-in mode. It is on only when the host calls `VCWidget.mount` with `cfg.mode === "proxy"` and a `cfg.authenticated` object that has a root-relative `basePath` (`vc-widget.js:453-458`). A script tag cannot set it: `parseConfig` never produces `authenticated`, so the host sets `data-vc-manual="true"` (`:1284`) and mounts by hand. This was read, not run.
- In that mode every call goes to the host, not to VC. `hostFetch` (`:727-735`) sends `content-type: application/json` plus the host's own `getHeaders()`, with `credentials: "same-origin"` and `redirect: "error"`. The calls are: `GET /threads` (`:763`), `POST /threads` with `{}` (`:906`), `GET /threads/{id}` (`:884`), `POST /threads/{id}/turns` with `{text, clientTurnId}` (`:932`), `GET /profile?cursor=` (`:783-787`), `POST /profile/facts/{id}/decision` (`:865`), and a voice mint at `basePath/voice/session` with `{threadId}` (`:458`, `:1183-1189`).
- No such host handler exists in this repo. `docs/partner-integration.md:24-56` shows one Express handler on `POST /api/vc` that keeps one thread per student and forwards turns. That is the older proxy mode (`data-vc-proxy`, one `{text}` body, `vc-widget.js:80-87`). It has no thread list, history, profile, decision or voice route, so it cannot serve the signed-in mode. Line 76 still says voice sessions are "coming"; the student voice mint exists (`apps/api/src/voice.ts:195`, handler at `:2000`).
- `apps/widget/README.md:55-74` documents voice reuse only. The signed-in mode is not documented there.
- The VC chat API wants a server key as `Authorization: Bearer`, with the student named in `X-VC-Student-Id`, `X-VC-Student-Age` and `X-VC-Guardian-Consent` (`chat.ts:1175-1192`, `partners.ts:793-801`). The student id must equal the path id or the reply is 404 (`chat.ts:1205`). A missing or invalid age makes the student a minor, and consent counts only when the header is exactly `true`. The server key never gets CORS (`partners.ts:8-9`, `:22-25`, `:815-821`). The routes are off unless `VC_CHAT_ENABLED` is true (`chat.ts:131`).
- The contracts already describe the design for the real sites. `quest-successor.md` Q2, Q15 and Q23 require the host to verify its own session, ignore browser identity and `X-VC-*` headers, and keep the server key on the server. Q5 and Q23 require the same for the voice mint. Those criteria are written for "isolated host checkouts" (Q15, Q23). Nothing in them, and nothing in `partner-chatbot.md` (D2 asks only for "a Node proxy example" in a document), requires a handler that this repo can import and test.

Facts the first survey got wrong or left out (found while checking it):
1. The widget's proxy-mode voice code refuses a mint response that has no `threadId` (`voice.js:276`), but the VC mint answer has none (`VoiceSessionResponseSchema`, `student-api.ts:304-312`, strict). So the host proxy must add the `threadId` it minted for. A pass-through proxy would make voice fail with a generic error.
2. The VC mint route accepts only an empty body or `{}` (`voice.ts:1982-1998`, used at `:2042`), and the widget sends `{threadId}` to the host. The thread id has to move into the upstream path, not the upstream body.
3. A minor without guardian consent gets `403 consent_required` on thread list, profile and decision (`chat.ts:1215`; thread create and thread get are exempt). So a host that does not know the student's age sees an empty past-chats list and no memory. This is the fail-closed design, and the docs must say so.
4. The authenticated widget's `resource()` returns only status and body (`vc-widget.js:737-748`). It never reads `Retry-After`. Only the voice mint reads it (`voice.js:246-252`).

Not measured: how the widget behaves when mounted over this handler in a real browser. The contract test drives the handler and the real chat API in process; it does not mount the widget. A real-browser walk is `NOT-YET-MEASURED`.

## Proposed outcomes
Each outcome can be observed in a test. `spec.md` names the behaviour (HP-n) and the test for each.

- **O1: one importable handler serves every signed-in route.** A host developer takes one file, sets four options (VC address, server key, base path, own origins) and a session function, and the widget's seven calls work. Any other path or method is a plain 404 and is never forwarded.
- **O2: the student is the host's student.** The student id, age and consent sent upstream come only from the host's session object. The browser cannot name, change or add any of them. The path student id is always the session's.
- **O3: the browser's credentials stop at the host.** A browser `Authorization`, any `X-VC-*` header and cookies are never forwarded.
- **O4: the server key stays on the server.** It comes from host configuration. It is in no response, no log line and no error text, including when the upstream call fails with the key in its message.
- **O5: unknown means minor.** When the host does not know the age or consent, the handler leaves the headers out, so VC treats the student as a minor. The handler never sends a guessed age or `false`.
- **O6: the widget can read the answer.** VC's status, JSON body and `Retry-After` reach the browser unchanged. An upstream failure, timeout or non-JSON answer becomes a plain 502 that says nothing about the upstream.
- **O7: refused early.** A request with no session (401), a foreign `Origin` (403), a POST that is not JSON (415), or an invalid body (400 or 413) is refused before any VC call.
- **O8: voice mints work with the widget.** The mint takes the thread id from the browser body, validates it, calls VC with an empty body, and returns VC's answer plus that `threadId`.
- **O9: a contract test proves O1 to O8 against the real chat API in process**, with a fake host session, and fails when the widget's calls or the API's routes drift apart.
- **O10: the docs tell the truth.** `docs/partner-integration.md` and `apps/widget/README.md` describe the signed-in mode, the seven routes, the voice mint and the consent consequence, and the "voice is coming" line is gone.

## Constraints
- This repo only. No change in the Pathlynks or Vidysea site repos. `qa/contracts/quest-successor.md` I5: no deployment, publishing or push is authorized.
- The server key stays server-side (`partner-chatbot.md` K3). Student routes never get CORS (K4); the handler adds no CORS header of its own.
- VC owns no UI and no login (`counselling-engine.md` B24.1). The host owns the session. The handler asks the host's session function and trusts nothing else.
- No change to the widget source, `apps/api/src/chat.ts`, `partners.ts`, `auth.ts`, or `qa/contracts/`. If a widget bug blocks the contract test, the builder reports it and does not patch it.
- All keys, students and text in tests are invented (B13). No real key, token, student record or email address in any file.
- Edit existing files in place. A new file is allowed only where no existing file can hold the work, and each is named in `plan.md` with its reason.
- Tests run only as `bash D:/vc/scripts/vc-testlock.sh <cmd>`, single files, under `timeout`.

## Non-goals
- Any change in the Pathlynks or Vidysea site repos, and the Python (FastAPI) side of Vidysea. The route table in `spec.md` is the specification a Python host follows.
- Deployment, nginx, or any network call.
- A VC token-mint route, or CORS on student routes.
- Widget source changes. Including adding `authenticated` to `parseConfig`.
- Rate limiting in the proxy. VC limits per student (30 a minute) and its 429 passes through.
- A real-browser walk with the widget mounted over the handler, and a live call to VC. Both are `NOT-YET-MEASURED`.

## Decisions taken (maker defaults, owner informed)
- Host-side proxy. This is the design that quest-successor Q2, Q15 and Q23 already describe for the real sites.
- No VC token route.
- No CORS on student routes.
- Scope stays in this repo.
- A new file is allowed only where no existing file can hold the work. Each new file is named in `plan.md` with its reason.

Decisions the maker took while writing the spec, each a default the owner can change:
- D-a: a POST must carry an allowed `Origin`; a GET may omit it. Own origins are listed by the host.
- D-b: an upstream `401` is a host configuration fault (a bad or rotated server key), not the student's session. It becomes a plain 502 and a fixed log line. It is not passed to the widget, because the widget would tell the student to sign in again.
- D-c: only fields the VC schemas accept are forwarded. Unknown body fields are dropped, not forwarded and not refused. `quest` and `memoryConfirmation` from the browser are dropped.
- D-d: the proxy never retries an upstream call. A retry could submit a turn twice; the widget keeps the same `clientTurnId` and VC de-duplicates.
- D-e: the reference is Node, plain JavaScript (CommonJS), no dependencies, framework-neutral request and response objects, plus one adapter for `node:http` and Express.

## Open questions
- Q1. Should an upstream 401 pass through as 401? **answered** (D-b): no, 502 plus a fixed log line.
- Q2. Is `Origin` required on POST? **answered** (D-a): yes, on POST; optional on GET.
- Q3. Are unknown body fields forwarded, dropped or refused? **answered** (D-c): dropped.
- Q4. Does the handler forward the browser's `quest` (role and island) context? **answered**: no. It is browser input. `quest-successor.md` Q15 treats role and island as allowlisted presentation context; a host that wants it adds it server-side in a later unit.
- Q5. Does the reference ship a Python version for the Vidysea FastAPI host? **PARKED:** the Vidysea host repo is out of scope for T-071. The route table and the hostile-variant list in `spec.md` are what a Python host implements and is checked against.
- Q6. Should the host function that turns a date of birth into an age and a consent flag be part of the reference? **PARKED:** the real rule (`parent_consent.status=granted`, Q2) lives in each host's own data. The reference takes `{ studentId, age?, guardianConsent? }` from `getSession` and documents the rule. Writing it for the two real hosts is their repos' work.
- Q7. Is a new handler file a "duplicate product module" under `quest-successor.md` I5? **PARKED:** the contract maintainer (the checker) decides. The handler is a reference, not deployed, and has a different owner from the planned host checkouts. The feedback-inbox entry for this unit raises it.
