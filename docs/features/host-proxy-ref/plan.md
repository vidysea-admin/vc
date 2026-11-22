# Plan: host-proxy-ref (DRAFT, 2026-11-22)

**Spec:** `docs/features/host-proxy-ref/spec.md` · **Intent:** `docs/features/host-proxy-ref/intent.md` · **Task:** T-071 · **Branch:** `wave/host-proxy-ref` (head `9256b85a` when planned) · **Status:** draft. No plan approval is claimed here; the maker's plan gate decides.

Edit in place. Two files are new, each with its reason below. Everything else is an edit to an existing file. The builder touches no `.claude/**`, no `.env`, no `qa/contracts/`, no `qa/QUEUE.md`, no `qa/issues.jsonl`, no `docs/DECISIONS.md`, no `ARCHITECTURE.md` and no `TASKS.md`.

## Files
| file | edit or add | reason |
|---|---|---|
| `apps/widget/host-proxy/vc-host-proxy.js` | **add** | The handler must be importable by a test and copyable by a host, so it cannot live in a markdown block. No existing file can hold it (below). |
| `apps/api/tests/host-proxy-contract.test.ts` | **add** | The contract test needs `tsx` and the API fixtures. No existing test file can hold it (below). |
| `docs/partner-integration.md` | edit, additions in their own section | Correct the signed-in mode and the voice line (HP-15). |
| `apps/widget/README.md` | edit, additions in their own section | Document the signed-in mode (HP-15). |

### Why no existing file can hold the handler
Looked for an existing home on 2026-11-22:
- `apps/widget/src/vc-widget.js` and `voice.js` are browser code that nginx serves to every visitor. The server key must never be near them.
- `apps/widget/tests/stub-server.js` (78 lines) is a canned-reply fixture. Its `/api/vc` route is the older proxy mode, answers by trigger words, and has no session, no key and no routes R1 to R7. Turning it into the reference would mix a fixture with the thing the fixture is meant to imitate, and it sits under `tests/`, which a host would not copy from. Left unchanged.
- `apps/api/src/*` is the VC server. A host-side handler there would ship in VC's own deploy and blur the key boundary: the server key is the host's, not VC's.
- `docs/` holds markdown. The docs already carry the Express sample; a sample in a code block cannot be imported by a test.
- There is no `examples/` folder (checked).
- `apps/widget/` is the host-side half of the widget's signed-in mode. It is plain CommonJS with no dependencies and a `node --test` runner (`apps/widget/package.json`), which suits a file a host developer copies. nginx publishes only named files under `/widget/` and answers `404` for everything else (`apps/widget/nginx-widget.conf.snippet:41-43`), so a new folder is never served.

### Why no existing test file can hold the contract test
- `apps/widget/tests/*.test.js` run under plain `node --test` with no TypeScript and no API dependency. The contract test needs the real chat and voice handlers (TypeScript).
- `apps/api/tests/partners.test.ts` is 1935 lines, already holds the partner key tests, and the root checkout `D:/vc` has uncommitted edits to it (and to `chat.test.ts`, `voice-fixtures.ts` and others). Adding there would collide at merge.
- Fixtures are reused, not copied: `chatWorld` (`apps/api/tests/chat-fixtures.ts:51`), `chatRequest` (`:78`), `call` (`:90`), `GERMANY_QUESTION` (`:22`), `CRISIS_TEXT` (`:23`); `kbAnswerProvider` and `gatesFixture` through chat-fixtures. The partner registry set-up follows `partnerWorld` in `partners.test.ts:63-80` (not exported, so the few lines are repeated). The voice composition follows `voiceWorld` (`voice-fixtures.ts:154-190`) and `pvWorld` (`partner-voice.test.ts:50-100`).

## The test world (Part B), designed once
A helper `hostWorld()` local to the new test file:
1. A partner registry on a fake Db: `createMongoPartnerStore`, `createPartnerRegistry`, `addPartner` (`apps/api/src/partners.ts`), as in `partners.test.ts:63-80`. It returns the partner's server key. The key lives only in the test.
2. A chat handler with the registry: `chatWorld({ deps: { partners: registry } })`.
3. A voice API on the same fake Db, with the registry, built the way `voiceWorld` builds it. `voiceWorld`'s own inner chat world has no partner registry, so use `voiceWorld` only if `w.chat.deps.partners = registry` is seen to take effect (the chat handler reads `deps.partners` at request time, `chat.ts:1183`); otherwise compose `createVoiceApi` over `chat.deps.dbForTenant` directly.
4. One loopback `node:http` server (`createApiServer`, `apps/api/src/server.ts:1062`) serving `withVoiceRoutes(withChatRoutes(stub, chat.handler), voice.handler)`. Port 0. Closed in `finally`.
5. `createVcHostProxy({ vcBaseUrl: "http://127.0.0.1:<port>", serverKey, basePath: "/api/vc", allowedOrigins: ["https://host.example"], getSession, fetch: recorder })`. `recorder` records the method, URL, headers and body of every upstream call, then calls the real `fetch`.
6. A fake host session: a `Map` from the value of a `host_sid` cookie to `{ studentId, age, guardianConsent }`. `getSession(req)` reads the cookie. Two sessions (students A and B) for the cross-student tests.
Requests are made by calling `proxy.handle` with objects shaped like the widget's `hostFetch` output (JSON content type, same-origin `Origin`), plus one test through `nodeHandler` and real `fetch`.

## Never change
- The widget source: `apps/widget/src/vc-widget.js`, `apps/widget/src/voice.js`. If a widget bug blocks the contract test, the builder stops that test, reports the exact line and what it breaks, and does not patch it. This includes adding `authenticated` to `parseConfig`.
- `apps/api/src/chat.ts`, `apps/api/src/partners.ts`, `apps/api/src/auth.ts`, and the rest of `apps/api/src/**`, `packages/**`, `mcp/**`.
- `qa/contracts/**`.
- `apps/widget/tests/stub-server.js` and every existing test file, including `apps/api/tests/chat-fixtures.ts`, `voice-fixtures.ts` (the root checkout has uncommitted edits to the last).
- `apps/widget/package.json`, the root `package.json`, `pnpm-lock.yaml`: the handler has no dependency.
- Anything in the list of the intent's constraints: `.claude/**`, any `.env`, `docs/DECISIONS.md`, `ARCHITECTURE.md`, `TASKS.md`, `qa/QUEUE.md`, `qa/issues.jsonl`.

## Build units
One owner for the code and the test file (U1 to U5 share two files), so they run in sequence. `SERIAL: U2 waits on U1, U3 on U2, U4 on U3, U5 on U4 (one handler file, one test file, one owner).` Tests first in every unit: write the named tests, run them red, then write the handler code, run them green. Paste the red and the green output in the manifest.

| unit | spec | tests first (names, in `apps/api/tests/host-proxy-contract.test.ts`) | code (in `apps/widget/host-proxy/vc-host-proxy.js`) |
|---|---|---|---|
| U1 core | HP-1, HP-2, HP-3, HP-9, HP-12, HP-13, HP-17 | `HP-1: the seven routes the widget calls are the seven the handler serves`; `HP-1: each route reaches its upstream route with the method, path and body of the table`; `HP-1: ... hostile paths and methods`; `HP-2: the upstream student id and path id are the session's...`; `HP-3: the upstream request carries only the allow-listed headers`; `HP-3: a redirect from VC is not followed`; `HP-9: no session gives 401 ...` (three tests); `HP-12: ...` (four tests); `HP-13: no response carries an access-control header ...`; `HP-17: nodeHandler ...` (three tests) | `createVcHostProxy`, option checks (basePath rule, `https` or loopback), the route table, the order of checks steps 1, 3 and 6, the upstream URL builder, the header builder, `nodeHandler` |
| U2 key, age, answer | HP-4, HP-5, HP-6, HP-8, HP-16 | `HP-4: ...` (five tests); `HP-5: age and consent headers follow the session exactly`; `HP-6: ...` (five Part A tests); `HP-8: ...` (five Part A tests); `HP-16: log lines hold only the fixed fields` | key check and per-call key read, age and consent rules, pass-through of status, JSON and `Retry-After`, the 401-to-502 rule, timeouts with `AbortController`, one attempt, the fixed 502, the log lines |
| U3 refusals, bodies, voice | HP-7, HP-10, HP-11 | `HP-7: ...` (four tests); `HP-10: ...` (five tests); `HP-11: the upstream mint call has an empty body`; `HP-11: a missing, empty, non-string or malformed threadId ...`; `HP-11: voice off and voice busy reach the widget with their codes` | `Origin` and content-type checks (steps 2 and 4), body reader and allow-list, R7 with the `threadId` addition |
| U4 contract walk | HP-1 (Part B), HP-2 (Part B), HP-5 (Part B), HP-6 (Part B), HP-8 (Part B), HP-10 (Part B), HP-11 (Part B), HP-12 (Part B), HP-14 | `HP-14: a signed-in student's whole widget journey works through the proxy against the real chat API`; the Part B tests named in HP-1, 2, 5, 6, 8, 10, 11, 12 | the `hostWorld()` helper (test only). Handler changes only if a Part B test finds a real difference from the API; each such change is reported in the manifest with the test that forced it |
| U5 docs | HP-15, HP-4 (file scan) | `HP-15: partner-integration says voice sessions exist and lists the seven routes`; `HP-15: the widget README documents the signed-in mode`; `HP-15: the docs hold no key, token or email address`; `HP-4: the key is not in the widget-facing files` | the two documents (below) |

### U5 document edits (additions in their own sections)
`docs/partner-integration.md`:
- After section 2 (before `## 3. curl`), add `## 2a. Widget, signed-in mode (history, memory, voice)`. Content: what the mode is; that a script tag cannot turn it on (host sets `data-vc-manual="true"`, builds the config with `VCWidget.parseConfig({ vcProxy: "<basePath>" })`, sets `authenticated: { basePath, getHeaders?, transport? }` and calls `VCWidget.mount`); the seven-route table of the spec; the reference file and a short usage block (`createVcHostProxy`, `nodeHandler`, mounted before body parsers); what the handler never forwards; the age and consent rule and the `consent_required` consequence; that a 401 from VC means the server key is wrong, not that the student must sign in; and what a Python host must implement (the table and HP-3, HP-5, HP-7). No key literal other than a placeholder with `...`.
- One added sentence at the end of section 2: the Express sample serves the older `data-vc-proxy` mode only and cannot serve the signed-in widget; see 2a.
- In section 3, replace only the last sentence ("Voice sessions are coming with pc-voice and are not part of this guide yet.") with the student voice route, `POST /v1/students/{studentId}/chat/threads/{threadId}/voice/sessions` (server key and student headers, empty body, 201 with `token`, `wsUrl`, `expiresAt`, `sessionMaxMinutes`, `audio`), and a pointer to 2a.
- Leave the Express sample code and everything after section 6 alone.

`apps/widget/README.md`:
- Before `## Hosting (W4)`, add `## Signed-in mode (host proxy)`: the config object (`authenticated.basePath`, `getHeaders`, `transport`), the manual mount, the rules the widget enforces on `basePath`, the seven calls with their `resource` lines, what the widget expects back (JSON, HTTP status passed through), that the voice mint answer needs a `threadId`, and a pointer to `apps/widget/host-proxy/vc-host-proxy.js` and `docs/partner-integration.md` section 2a.
- Touch nothing else (the root checkout is editing the layout bullets, the header and voice sections).

## Verify commands
Run each from the package folder, one file at a time, under `timeout`, through the shared lock. Never pipe the output into `tail` or `head`; redirect it to a file if it is long.

From `D:/vc/.worktrees/host-proxy-ref/apps/api`:
```
bash D:/vc/scripts/vc-testlock.sh timeout 600 pnpm exec tsx --test tests/host-proxy-contract.test.ts
bash D:/vc/scripts/vc-testlock.sh timeout 600 pnpm exec tsc --noEmit
```
From `D:/vc/.worktrees/host-proxy-ref/apps/widget`:
```
bash D:/vc/scripts/vc-testlock.sh timeout 120 node --check host-proxy/vc-host-proxy.js
bash D:/vc/scripts/vc-testlock.sh timeout 300 node --test tests/config.test.js
```
The last one is a canary that the widget package still passes untouched. Add `tests/floater.test.js` only if the builder suspects the shared lock or environment.

Untouched-source check (no lock needed), from the worktree root:
```
git -C D:/vc/.worktrees/host-proxy-ref diff --stat 9256b85a -- apps/widget/src apps/api/src packages mcp qa/contracts
```
It must print nothing. And a scan for secrets in the new files (the key regex of HP-4 and an address regex over the four changed files).

Definition of done (from `.claude/CLAUDE.md`): the validator `contracts/verify_contracts.py`, if it is present and applies, passes with its output pasted; the new test file is green with the command and output pasted; the downstream consumer is the real chat API in Part B. No full suite. If the machine's C: drive is full and the suite dies in the pagefile, say so and stop; do not claim a pass.

## Risks and first checks for the builder
- **R1 CommonJS from TypeScript.** `apps/widget` is `"type": "commonjs"`, the test is ESM run by `tsx`. Check first that `import { createVcHostProxy, nodeHandler } from "../../widget/host-proxy/vc-host-proxy.js"` gives named exports (write `module.exports = { createVcHostProxy, nodeHandler, VcHostProxyConfigError }` in the object form so the lexer sees the names). If not, use a default import. `apps/api/tsconfig.json` includes only `src/**`, so `tsc --noEmit` does not read the test, and the handler needs no type file.
- **R2 the voice composition** (the test world, point 3). If neither option works without editing a fixture, report it. Do not edit `voice-fixtures.ts`.
- **R3 a hanging `getSession`.** Decide in U1 whether the handler wraps `getSession` in a 5 second timeout (401 plus a fixed log line). Default: yes, with `timeoutMs.session`. Test it in HP-9.
- **R4 the cursor alphabet.** In U1, read `profileView` and the pager it uses (`apps/api/src/chat.ts`, search `cursor`) and set the HP-12 regex to the real alphabet. If the cursor holds characters the default regex refuses, widen the regex and add a test row. Report the alphabet.
- **R5 more than 20 facts** for the HP-12 Part B cursor test. If the fixtures cannot seed that many without new helpers, run that test in Part A and say so.
- **R6 the 429 test.** The per-student limit is 30 a minute. Spend it with real calls, or lower it through the chat deps as the existing limit tests do (`chat-usage.test.ts`, `chat.test.ts`). No sleeping.
- **R7 a widget bug.** If HP-1's source read, or the voice acceptance rules restated from `voice.js:276`, show the widget disagrees with the spec, stop that test and report. The widget is not patched.
- **R8 Express body parsers.** `nodeHandler` reads the raw stream. The docs say to mount it before `express.json()`; HP-17 covers a consumed stream.
- **R9 contract scope.** `quest-successor.md` Q16 says "No new product module/collection/test file" for the Q10 to Q15 amendment. This unit is T-071, a separate task, and the handler is a reference and not a product module. The feedback-inbox entry for this unit asks the checker to confirm. If the checker rules against a new test file, fall back to appending the test to `apps/api/tests/partners.test.ts` in a clearly marked section and say so in the manifest.

## Merge note
The root checkout `D:/vc` holds another session's uncommitted edits to `docs/partner-integration.md` (a new block after section 6, near line 115) and to `apps/widget/README.md` (the Proxy mode lines 15 to 34 and an added block at line 40 and after). The edits here are additions in their own sections placed away from those ranges: section 2a in the guide, the new README section before `## Hosting (W4)`, one replaced sentence in section 3 and one added sentence in section 2. When merging, take both sides; a conflict can only be in section 3's last sentence or the README's neighbouring headings. Do not run `git checkout` or `git stash` in the root checkout.

## Gates and checks after the build
- Independent check by `/checker` against the contract criterion, once the checker has written it (see `qa/feedback-inbox.md`, entry `## 2026-11-22 host-proxy-ref (T-071): proposed criterion`). Until then the acceptance text is `spec.md` HP-1 to HP-17.
- A fresh `senior-software-engineer` review of the handler and the test (the writer does not review its own code). The auth and identity rule is the reason for a second independent read of HP-2, HP-3, HP-4 and HP-5.
- Nothing is pushed, deployed or published. The plan approval, if given, is not a feature PASS.

## Not covered (reported honestly)
Host deployment, the real Pathlynks and Vidysea sites, a real browser walk with the widget mounted over the handler, a live call to VC, and a Python host. All are `NOT-YET-MEASURED`.
