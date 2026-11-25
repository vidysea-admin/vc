# Manifest - widget-served-by-api (the VC API serves the chat-window script; the Cloud Run image carries it)
**Contract:** none new. Ground truth for the criteria below: the three nginx aliases in `infra/ubuntu/nginx-vc.conf` lines 159-175 (`/widget/vc-widget.v1.js`, `/widget/vc-widget.js`, `/widget/vc-widget-voice.v1.js`) and the script tag in `docs/partner-integration.md` section 1. `qa/contracts/` was not edited.
**Goal task:** none (owner approval 2026-11-25, D-152 item 2: the VC API itself serves the script, and the image carries the widget files)
**Date:** 2026-11-25
**Issues addressed:** none
**Executor:** claude-sonnet-subagent (one builder; worktree `D:/vc/.worktrees/vmain-merge`, branch `wave/vidysea-main-merge`)
**Fix cycle:** 0
**Dual check:** required
dual-trigger: auth apps/api/src/index.ts:1132
**Round cap:** (a) SECURITY CLASS -- auth. The unit mounts a new route outside every login wrapper, go-live gate and limiter on the public bind (apps/api/src/index.ts:1132) and answers with files read from disk; a wrong match would let a request skip those wrappers or read another file. It is also the first check of a new unit ordered by the owner (D-152 item 2), not round N+1 of an earlier unit: the 12 prior PASSes belong to other units that share apps/api/src/index.ts and the docs. The class is claimed, so the dual check is paid (see Dual check and dual-trigger).
**Persona walk:** skip (api-only: no human screen changed; the script bytes are unchanged)
**Status:** checked-PASS

Policy-Version: proportional-verification/2026-11-22.19

## Acceptance criteria (verbatim from the brief)
- **C1.** The API serves exactly the widget files that nginx aliased, at the same public paths (read the conf; expected `/widget/vc-widget.v1.js` -> apps/widget/src/vc-widget.js, plus the voice file the widget loads). GET and HEAD return 200 with the file's exact bytes, a JavaScript content type, `X-Content-Type-Options: nosniff`, and the cache and cross-origin headers the nginx block set (mirror them; if the widget loads the voice file in a way that needs a CORS or CORP header, set it and say which). No partner key, login or go-live gate is needed, on the loopback bind and on the Cloud Run bind (VC_BIND_HOST=0.0.0.0 with VC_CLIENT_IP_SOURCE=cloud-run). Any other method gets 405. Any other path under /widget/ gets 404. The route maps fixed request paths to fixed files: no part of the request path is ever joined into a file path. Every existing route behaves as before.
- **C2.** The Cloud Run image contains those files: `.dockerignore` re-includes exactly the files the route reads (not the whole apps/widget tree, no tests). Prove it WITHOUT a docker build: a deterministic test that applies the .dockerignore patterns in order (last match wins) to the files the route reads (must be kept) and to one widget test file (must stay excluded). If a file is missing at runtime the route answers 404 and logs one line `vc_widget_file_missing` naming the file, and the API still starts.
- **C3.** Docs match the code: docs/DEVOPS-HANDOVER.md A1 (it currently says the image serves no widget) and A7 (add an up-check line for the script); docs/partner-integration.md and apps/widget/README.md name the VC server address as the script source on Cloud Run. In A7, say how the widget finds the API address (read vc-widget.js: its own script src, or a data attribute?) so a site developer knows what to put in the tag.

**C1 amendment (maker, after senior review, 2026-11-25):** the cache header no longer mirrors nginx for the two versioned names. All three addresses answer `Cache-Control: public, max-age=300` with an `ETag`; a request whose `If-None-Match` names that ETag gets 304 with no body. Reason: on Cloud Run the bytes behind a `.v1` name change with each deploy, so a one-year immutable cache would pin old widget code in browsers.

## Review (senior-software-engineer agent, fresh and read-only, on 33eb1efd): Warning, no code defect
1. [medium] one-year immutable cache on the two `.v1` names -> all three addresses now `public, max-age=300` (`WIDGET_CACHE` in `server.ts`); doc wording changed to match (A1, A7 check 6, partner guide section 1, widget README).
2. [medium] partner guide S13 still gave the `/widget/releases/<40-hex>/...` form, 404 on Cloud Run -> S13 now says that form exists only on the Ubuntu and nginx runbook and gives the two Cloud Run values (script URL `https://<vc-origin>/widget/vc-widget.v1.js`, base `https://<vc-origin>/widget`).
3. [low] no ETag and no 304 -> strong ETag (first 32 hex of the sha256 of the file bytes, double-quoted) on every 200, and 304 with no body for a matching `If-None-Match` (comma list, `W/` ignored, lone `*`); a missing or invalid file stays 404 whatever the header says.
4. [low] tests -> added: `vc_widget_file_invalid` (one line, also after a second request, 404 even with `If-None-Match: *`); the missing-file log assertion now checks the exact level, event and file of both lines in request order, and that a second name of the same file adds none; hostile cases for `/widget`, `/Widget/...`, `/WIDGET/...`, `/widgets/...`, `//widget/...` and four absolute-form request targets sent on a raw socket.

**Re-review of the repair (senior-software-engineer agent, fresh and read-only, on 3d2e5130, 2026-11-25): Approve.** Three low notes, not repaired:
1. `load` keeps only a successful read, so a missing or invalid file is read from disk again on each request (two fixed files, a 404 each time; the log line stays one per file).
2. A lowercase `w/` weak prefix is not recognised and gets a normal 200 (a re-download, nothing else).
3. The test constant `NGINX_ALIASES` no longer mirrors nginx's cache values (name only).
The reviewer could not run the test file in the shared worktree: another unit's uncommitted file stopped a workspace package from loading. That is not this unit's code; a check should run on a clean copy of the bound head.

**Absolute-form target (pinned by a test):** `GET http://host/widget/vc-widget.v1.js` does not start with `/widget/`, so the widget route does not match it; the request goes to the rest of the API, which parses the URL, finds no route and answers its fixed 404 `{"error":"not_found"}`. HEAD gets the same 404 with no body. No file is chosen by the request.

## What this unit does not prove
- **No docker build was run.** C2 applies the `.dockerignore` patterns on paper with a test-local matcher that copies Docker's rule (patterns in order, last match wins, a pattern matching a parent directory matches the file). The re-include of a file inside the excluded `apps/widget` directory relies on the same mechanism the existing `!apps/widget/package.json` line already relies on.
- **`infra/ubuntu/nginx-vc.conf` was not changed:** on the Ubuntu plan nginx still sends the one-year immutable header for the `.v1` names (Part B only; the API route does not).
- **Nothing is deployed.** No Cloud Run revision serves these routes yet; A7 check 6 is for the vendor to run after deploy.
- **No browser loaded the script.** The bytes, headers and statuses are proved over real HTTP with node's client. That a browser executes the script from the VC address, and that the voice add-on loads beside it, is not shown (code reading only: `vc-widget.js` loads the add-on with a plain `createElement("script")`, no `crossorigin` attribute).
- **The `/widget/releases/<sha>/...` addresses are not served** (they are an nginx directory of the Ubuntu runbook). Partner guide S13 now says so and gives the Cloud Run values for `NEXT_PUBLIC_VC_WIDGET_SCRIPT_URL` and `NEXT_PUBLIC_VC_WIDGET_BASE_URL`; the host frontends' own build settings were not touched.
- **The cloud-run test pins the listener to loopback** (as the existing cloud-run tests do) while the env selects the cloud-run mode; it does not open a public port.

## What changed
- `apps/api/src/server.ts` (new block after `withHealthRoutes`): `WIDGET_ROUTES` (three fixed path -> file -> Cache-Control entries), `DEFAULT_WIDGET_DIR` (`../../widget/src` next to the package), `withWidgetRoutes(main, deps)`, `WidgetLogLine`. Repair round: `WIDGET_CACHE` (one value), a strong ETag from the file bytes cached with the file, `If-None-Match` handling (`matches`), and `load` now returns a typed result instead of a string sentinel. Matches the RAW request path (query and fragment cut off) against a `Map` of the three paths; any other path starting `/widget/` is 404 whatever the method; GET and HEAD answer 200; other methods on a known path 405 with `Allow: GET, HEAD`. The file name comes only from the table, never from the request. A read failure or a non-UTF-8 file is 404 plus one log line per file per process (`vc_widget_file_missing`, or `vc_widget_file_invalid`), naming the repo-relative file, never an absolute path.
- `apps/api/src/index.ts`: imports, `StartApiHttpOptions.widget` (tests only: dir and log), and the mount `withHealthRoutes(withWidgetRoutes(mountedHandler, http?.widget), ...)`, so the route sits outside every wrapper (no key, login, gate or anonymous limiter).
- `.dockerignore`: `!apps/widget/src/vc-widget.js` and `!apps/widget/src/voice.js` after `!apps/widget/package.json`.
- `apps/api/tests/main.test.ts`: 10 new tests (C1 x2 binds, C1 hostile, C1 ETag and 304 x2 binds, C1 `/widget` and absolute-form, C2 dockerignore, C2 missing file, C2 invalid UTF-8, C3 docs), in the existing file that starts the API over real HTTP.
- `docs/DEVOPS-HANDOVER.md` A1 (the image now holds the script; the three addresses), A7 (new check 6, old 6 is 7; how the widget finds the API address), A9 item 4 (checks 1 to 6); repair round: A1 and A7 check 6 now give the 5-minute cache, the ETag and the 304. `docs/partner-integration.md` section 1 (script source on Cloud Run, 5-minute cache and ETag) and S13 (Cloud Run values; the releases form is Ubuntu only). `apps/widget/README.md` Hosting.

## Decisions
- **Headers (nginx mirrored, except the cache):** `Cache-Control: public, max-age=300` on all three addresses (nginx used one year immutable for the two versioned names; not mirrored, see the C1 amendment); a strong `ETag`; `X-Content-Type-Options: nosniff`; `Content-Type: application/javascript; charset=utf-8` (nginx used `default_type application/javascript`; the charset is added because the files hold non-ASCII text and the API sends a string body); `Content-Length` set from the file so HEAD matches GET.
- **ETag rule:** the ETag is a double-quoted string of the first 32 hex characters of the sha256 of the file bytes; it comes only from the file, never from the request. A GET or HEAD on a known path whose `If-None-Match`, after splitting on commas, trimming and dropping a leading `W/`, has the same value, or is a lone `*`, gets 304 with no body and the `ETag`, `Cache-Control` and `X-Content-Type-Options` headers. Anything else is the normal 200. A missing or invalid file is a 404 whatever the header says; a 405, or a 404 for another path, is never turned into a 304.
- **No CORS or CORP header:** nginx set none, and the widget loads the voice add-on with a classic `<script>` element without `crossorigin` (`vc-widget.js` lines 1372-1380), which needs none. The partner script tag is also a classic script. If a site ever adds `crossorigin` to the tag, an `Access-Control-Allow-Origin` header would be needed; not added.
- **Query string: served (ignored).** nginx `location =` ignores the query, so `/widget/vc-widget.v1.js?v=2` is 200 with the same bytes. A query never changes which file is read.
- **How the widget finds the API address:** `data-vc-api` if set, otherwise the origin of its own script `src` (`parseConfig` in `apps/widget/src/vc-widget.js`, lines 126-131; `TURN_PATH` is `/v1/public/chat/turns`). A script tag from the VC address needs no `data-vc-api`. The voice add-on is loaded from the same folder as the script (`voiceScriptUrl`, line 189). A7 and the partner guide say this; the C3 test calls `parseConfig` to prove it.
- **Log once per file per process:** an unauthenticated route must not let a client flood the log; the first miss names the file.

## Verification scope
Tier: L (`.dockerignore` is build config)
Round: 7 files, 3 criteria, est 40 min - route and mount are one block, ten tests in one existing file, four doc files (repair round: the same files, plus ETag and 304).
Owners: api+tests+docs (one builder)
Base / checked state: base ff9db9da; code head 3d2e5130 (builder commits e1067e5f, 8b4d150e, then the repair commit 3d2e5130; the manifest commits change only this file).
Gate answers: none; no go-live gate is read or changed, the route is outside the gate wrappers.
Affected tests / full-suite trigger: `apps/api/tests/main.test.ts` only (32 tests, 10 new). The builder ran no other file and no full suite. Siblings that could be touched by the new outermost wrapper: `health.test.ts` and `server.test.ts` (they build handlers directly and do not mount `withWidgetRoutes`), not run here; the checker may run them.
Tests[C1]: apps/api/tests/main.test.ts::"C1 (loopback)", "C1 (cloud-run)", "C1: hostile and near-miss paths ...", "C1 (loopback|cloud-run): every address caches for 5 minutes and carries a strong ETag ..." and "C1: /widget, a different case, and an absolute-form target ..." - real HTTP: exact bytes, headers incl. 5-minute cache and ETag, 304 rules, GET and HEAD on both binds, existing routes, 19 hostile raw paths, 5 other methods, query string, /widget and case variants, absolute-form targets on a raw socket.
Tests[C2]: apps/api/tests/main.test.ts::"C2: .dockerignore keeps exactly the widget files ..." and "C2: a missing widget file answers 404 ..." - ordered-pattern matcher over the real `.dockerignore` and every file under apps/widget; missing-file 404 plus exact log lines, invalid-UTF-8 file 404 plus one vc_widget_file_invalid line, API still up.
Tests[C3]: apps/api/tests/main.test.ts::"C3: the docs name the three served script addresses ..." - reads the three docs (5-minute cache, ETag, 304, S13 Cloud Run values) and calls the widget's own `parseConfig`.
Falsification[C1] (cycle 0): green 28/28 before; in `server.ts` the path lookup was lowercased (`.toLowerCase()` on the raw path) -> `C1: hostile and near-miss paths` red with `AssertionError ... /widget/VC-WIDGET.V1.JS`; restored (re-applied from the saved block and committed as e1067e5f; the first restore by `git checkout` also dropped the then-uncommitted block, so the block was re-inserted from the saved copy).
Falsification[C2] (cycle 0): green 28/28 before; deleted the `!apps/widget/src/voice.js` line from `.dockerignore` -> `C2: .dockerignore keeps exactly the widget files ...` red; restored with `git checkout -- .dockerignore`.
Falsification[C3] (cycle 0): green 28/28 before; renamed `vc_widget_file_missing` to `vc_widget_gone` in `docs/DEVOPS-HANDOVER.md` -> `C3: the docs name the three served script addresses ...` red; restored with `git checkout -- docs/DEVOPS-HANDOVER.md`.
Falsification[C1] (repair round; run in a copy of the tree in the session scratchpad, with junctions to node_modules and packages, never in the bound tree): green 32/32 at 3d2e5130 before; the `.replace(/^W\//, "")` that drops a leading `W/` was removed from `matches` in the copy -> both `C1 (loopback|cloud-run): every address caches for 5 minutes and carries a strong ETag ...` tests red with `AssertionError: GET /widget/vc-widget.v1.js If-None-Match: W/"299cd3da..."`, the other 30 green; the copy was then discarded and the bound tree was never edited. A first, cruder edit that broke `matches` for every request reddened six tests and isolated nothing; it was not used. Red-before for the cache and ETag change: the new tests run against the cycle-0 `server.ts` in the copy, 5 of 32 red.
Falsification[C3] (repair round, in the copy): green 32/32 before; `NEXT_PUBLIC_VC_WIDGET_BASE_URL=https://<vc-origin>/widget` changed to the releases form in the copy of `docs/partner-integration.md` -> `C3: the docs name the three served script addresses ...` red (31 pass, 1 fail); discarded.
Pre-check[C1]: 3d2e5130 `cd apps/api && bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/main.test.ts` -> exit 0, 32 pass t=29 blobs=apps/api/tests/main.test.ts:e378c79
Pre-check[C2]: 3d2e5130 `cd apps/api && bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/main.test.ts` -> exit 0, 32 pass t=29 blobs=apps/api/tests/main.test.ts:e378c79
Pre-check[C3]: 3d2e5130 `cd apps/api && bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/main.test.ts` -> exit 0, 32 pass t=29 (typecheck: `bash ../../scripts/vc-testlock.sh pnpm typecheck` in apps/api, exit 0) blobs=apps/api/tests/main.test.ts:e378c79
Metrics: start=unavailable end=2026-11-25T13:28:36+05:30 wall_min=unavailable agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=6 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=unavailable mutants=6 defects_unit=unavailable defects_6c=unavailable

## How to verify (commands + expected)
- `cd apps/api && bash ../../scripts/vc-testlock.sh npx tsx --test --test-concurrency=1 tests/main.test.ts` -> expected: 32 pass, 0 fail.
- `cd apps/api && bash ../../scripts/vc-testlock.sh pnpm typecheck` -> expected: exit 0.

## Actual outputs (from maker's own run)
- main.test.ts at 3d2e5130: `ℹ tests 32`, `ℹ pass 32`, `ℹ fail 0`, `ℹ skipped 0` (cycle 0 at 8b4d150e: 28 of 28). Typecheck: `tsc --noEmit`, exit 0.
- Red first (before the route existed): the whole file failed to load (the new exports did not exist), `ℹ pass 0 ℹ fail 1`.
- Repair round red-before (cycle-0 `server.ts` in the copy, new tests): 5 of 32 red (C1 headers x2, C1 ETag x2, C1 absolute-form), 27 green.
- Before the `.dockerignore` edit: `✖ C2: .dockerignore keeps exactly the widget files ...` `apps/widget/src/vc-widget.js must be in the image`, the other 26 passed.

## Capability coverage (each new claim -> its isolating falsification)
| Criterion | capability | the check that covers it | the falsifying edit | observed |
|---|---|---|---|---|
| C1 | (repair: 5-minute cache, ETag, 304) the API serves the three widget files with exact bytes and headers, 404 elsewhere under /widget/, 405 for other methods | main.test.ts "C1: hostile and near-miss paths ..." | lowercase the raw path in `withWidgetRoutes` (cycle 0); drop the `W/` strip in `matches` (repair, in a copy) | green 28/28 then 32/32 before; after: `✖ C1: hostile and near-miss paths ...` (`AssertionError: /widget/VC-WIDGET.V1.JS`); `✖ C1 (loopback): every address caches for 5 minutes and carries a strong ETag ...` (`GET /widget/vc-widget.v1.js If-None-Match: W/"299cd3da..."`) |
| C2 | the image keeps exactly the two route files | main.test.ts "C2: .dockerignore keeps exactly ..." | delete `!apps/widget/src/voice.js` | green before; after: `✖ C2: .dockerignore keeps exactly ...` |
| C3 | the docs name the addresses, the up-check and the address rule | main.test.ts "C3: the docs name ..." | rename `vc_widget_file_missing` in A7 (cycle 0); change the S13 base value to the releases form (repair, in a copy) | green before; after: `✖ C3: the docs name the three served script addresses ...` both times |

## Live browser evidence
Not UI-touching - no surface changed: `apps/api/src/server.ts`, `apps/api/src/index.ts`, `.dockerignore`, docs and tests only; the widget bytes are unchanged and no browser loaded them (see "What this unit does not prove").

## Status: ready-for-check
