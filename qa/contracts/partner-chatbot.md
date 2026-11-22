# Contract: partner-chatbot (embeddable VC widget + partner API keys + voice)
**Status:** ACTIVE, initialised 2026-10-22 by /checker (contract maintenance only, no verdict)
**Basis:** D-111 (partner-chatbot plan; voice proceeds on Umesh's owner override of A10). Source of truth for the text below: `docs/features/partner-chatbot/spec.md` (2026-10-22). Outcome numbers in `(serves: ...)` refer to "Proposed outcome" in `docs/features/partner-chatbot/intent.md`: 1 = one-script-tag chatbot bubble, 2 = teams call the same API from their backend, 3 = many partners with their own add/rotate/revoke API key, 4 = voice chat in the widget.
**Owner of this file:** /checker. The maker reads it and never edits it; feedback goes to qa/feedback-inbox.md.
**Criteria are copied verbatim from the spec.** Ids [K1]..[D2] are the spec ids; [I1].. are the spec's "Unchanged" list. Work units: pc-partner-keys (K1-K5), pc-widget (W1-W4), pc-voice (V1-V3, after pc-partner-keys and pc-widget), pc-docs-openapi (D1-D2, after pc-partner-keys).

## pc-partner-keys (apps/api, scripts, infra/ubuntu/nginx-vc.conf)
- **[K1]. Partner registry.** (serves: intent#3)
  - A `partners` collection in the virtual_counsellor DB, with these fields: `partnerId`, `name`, `keyHash`, `keyPrefix`, `allowedOrigins[]`, `status` (active or revoked), `createdAt`, `rotatedAt`.
  - `keyHash` = HMAC-SHA256(key, `VC_PARTNER_KEY_PEPPER`).
  - Key format: `vck_<partnerId>_<43-char base64url random>`.
  - The CLI `pnpm -C apps/api partner add|rotate|revoke|list`:
    - prints the raw key only on add and rotate;
    - stores only the hash and prefix;
    - `rotate` invalidates the old key immediately.
- **[K2]. Partner key on the anonymous chat route.** (serves: intent#3)
  - `POST /v1/public/chat/turns` with header `X-VC-Key` and a valid active key: the turn is limited per partner and client, and the partner's id is carried in usage and logs.
  - A malformed, unknown or revoked key gets a uniform 401.
  - No key: the current behaviour is unchanged, unless `VC_PARTNER_KEY_REQUIRED=true`, in which case it gets 401.
  - Key lookup is constant-time on the hash and cached for at most 60 s. A revoke takes effect within 60 s.
- **[K3]. Server-to-server student chat.** (serves: intent#2)
  - The student chat routes (`/v1/students/{sid}/chat/...`) accept `Authorization: Bearer vck_...` together with the headers `X-VC-Student-Id`, `X-VC-Student-Age` and `X-VC-Guardian-Consent`. The tenant is the partner's id.
  - A key from one partner can never read or write another partner's student: the answer is 404.
  - A missing or invalid age means the student is treated as a minor (fail closed).
  - The existing JWT auth is unchanged.
- **[K4]. CORS.** (serves: intent#1)
  - A request whose `Origin` is in the key's `allowedOrigins` gets `Access-Control-Allow-Origin: <that origin>`, `Vary: Origin`, and an answered `OPTIONS` preflight. This applies to the public chat route, the voice session route and the partner OpenAPI route.
  - Any other origin gets no CORS headers. The response is never `*`.
- **[K5]. nginx and the OpenAPI route.** (serves: intent#1, intent#2)
  - nginx proxies the public chat route, the student chat routes, `/v1/partner/openapi.json`, and the voice stream WebSocket (with Upgrade headers), including OPTIONS.
  - Everything else under /v1/ still returns 404.
  - `GET /v1/partner/openapi.json` serves `PARTNER_OPENAPI`, which is exported from openapi.ts. The first version re-exports `STUDENT_API_DRAFT`; pc-docs-openapi fills it in.

## pc-widget (apps/widget/**)
- **[W1]. The widget.** (serves: intent#1)
  - One script, `vc-widget.js`, with no build step at runtime and no external dependency.
  - It renders a floating bubble inside a shadow DOM, so no CSS leaks in either direction.
  - It works at phone width (360 px) and on desktop, and supports the keyboard and screen readers (aria roles).
  - It is configured with `data-vc-key`, `data-vc-api`, `data-vc-proxy`, `data-vc-title`, `data-vc-color` and `data-vc-voice`.
- **[W2]. Text chat.** (serves: intent#1)
  - In key mode, the widget sends `X-VC-Key` and posts to `/v1/public/chat/turns`. In proxy mode, it posts the same body to the host's `data-vc-proxy` URL.
  - It renders the message, the claims and the source links.
  - The footer always shows 14416 / 112.
  - It shows the 401 and 429 states (Retry-After) and a typing indicator.
  - The conversation is kept in memory only. Nothing goes into `localStorage`.
- **[W3]. Demo and tests.** (serves: intent#1)
  - `apps/widget/demo.html` embeds the widget against a local API.
  - Unit tests cover config parsing, request headers per mode, and the 401/429 handling.
- **[W4]. Hosting.** VC serves the script at `/widget/vc-widget.js` (static via nginx), with a long cache and a version in the file name. (serves: intent#1)

## pc-widget extras, T-073 (apps/widget/**; folded 2026-11-22 by /checker from the feedback-inbox entry "2026-11-22 widget-extras (T-073): proposed criterion")
Source docs: `docs/features/widget-extras/{intent,spec,plan}.md` (spec ids WX-1..WX-21), base commit `9256b85a` (the v1.2.0 widget). Clauses W5-W14 ADD to W1-W4 and never replace them. All of W5-W14 are **NOT-YET-MEASURED** at fold time: no product code exists for them. A real-browser instrument that SKIPS proves nothing: a PASS needs every named real-browser test to run with 0 skipped on the checker's machine (no browser = BLOCKED-CAPABILITY, never PASS). Dark colour values and the 8-node / 14-character / 10 px / 420 px numbers are the maker's choice (`[ASSUMPTION: maker]`, the owner can swap them); this contract judges the rules and the ratios, not a particular hex.
- **[W5]. Options.** (serves: intent#1; WX-1..3)
  - `parseConfig` returns `theme` in {`light`,`dark`,`auto`} (default `light`), `layout` in {`float`,`page`} (default `float`) and a `warnings` array. A value is trimmed and lower-cased first, so `"Dark "`, `"AUTO"` and `"Page"` are accepted.
  - No value, or the empty string: the default and no warning. Any other value, non-strings included (number, `null`, object): the default, `ok` stays `true`, and exactly one warning line naming `data-vc-theme` or `data-vc-layout` per bad attribute. `init` logs each warning once with `console.warn` and still mounts.
  - The raw value never reaches the CSS text. Hostile values: `"dark}body{background:red}"`, `"url(x)"`, `"dark; x"`, `"page; position:absolute"`, `"fullscreen"`, `"darker"`.
  - `mount()` given a hand-built config trusts nothing: only exactly `"dark"` or `"auto"` is non-light, only exactly `"page"` is non-float (`"DARK"`, `{}`, `"page "`, `1`, a missing field all give light and float). The root element carries `data-theme` and `data-layout` with the resolved values.
  - A config with neither field behaves as v1.2.0: every existing widget test passes with no edit, except the edits W14 allows.
  - Instrument: `config.test.js` and `floater.test.js` tests named `T-073 config ...` and `T-073 mount ...` (spec WX-1..3).
- **[W6]. Light parity.** (serves: intent#1; WX-4)
  - With no theme option or `light`, under a system colour scheme of light and again under dark, the computed colours of the panel and its parts equal v1.2.0. Instrument: a real-browser test comparing at least 40 (element, property) pairs over at least 30 elements (the plan U0 list) with values captured from the file at `9256b85a`. The checker re-captures from `git show 9256b85a:apps/widget/src/vc-widget.js` and does not rely on the builder's table alone.
  - The colours a theme changes are CSS variables on the root element. `THEME.light` equals the v1.2.0 hex table frozen in the test.
  - `css()` holds no colour literal outside the variable blocks except exactly: `#3cb2fb`, `#5b6bff`, `#8b5cf6`, `#eaaa43`, `#f0a100`, `#fff` and `#b3261e` only inside `.mark` and `.mic[aria-pressed=true]`, and `rgba(...)` shadows and glows. Every `var(--x)` used is defined in each block that can apply.
  - Hostile variants the checks must fail on: a doctored CSS copy with a stray `#1b1f23` in a rule; one with `background:#fff` in `.bot`; a light value changed by one digit; a variable used but not defined.
- **[W7]. Dark and auto.** (serves: intent#1; WX-5..8)
  - `dark` sets `data-theme=dark` and `color-scheme:dark`. `auto` sets `data-theme=auto` and the CSS holds exactly one `@media (prefers-color-scheme:dark)` block, whose selector is only `.root[data-theme=auto]` and whose declarations come from the same object as the dark block. The source has no `matchMedia`, no listener for the system setting and no storage call. A system that is dark gives dark under `auto`; a light system gives light; switching the system setting with the page open flips the colours with no reload (real browser, emulated scheme, computed colours checked both ways). `light` and no option stay light under a dark system.
  - By computation from `THEME.dark` with the WCAG formula the widget already uses: text 4.5:1 or better for `--ink`/`--bg`, `--ink`/`--card`, `--ink-2`/`--card`, `--muted`/`--card`, `--muted`/`--bg`, `--muted-2`/`--bg`, `--navy`/`--card`, `--navy`/`--bg`, `--link`/`--chip-bg`, `--navy`/`--chip-bg`, `--navy`/`--used-bg`, `--ink`/`--used-bg`, `--ink`/`--note-bg`, `--warn-ink`/`--warn-bg`, `--ink`/`--crisis-bg`, `--red-ink`/`--card`, `--navy`/`--mic-bg`, `--ink`/`--mic-bg`; control and crisis borders 3:1 or better for `--line-2`/`--card`, `--line-2`/`--bg`, `--red`/`--crisis-bg`, `--red`/`--bg`. A doctored copy with `--muted:#777` must fail this check.
  - In a real browser, in `dark` and in `auto` under a dark system: every element in the shadow root that holds visible text has computed colour against its first non-transparent background ancestor of 4.5:1 or better, and every text box, select, button and mic border has 3:1 or better against what it sits on. Disabled controls are exempt (WCAG 1.4.3) and the exempt elements are listed in the evidence. The fixture shows a reply with claims, the "Not verified" tag, a note, an error line, a crisis block, a source chip, a used-fact chip, both sheets open and the text box placeholder (read with `getComputedStyle(el,"::placeholder")`; if the instrument cannot reach it, that is reported NOT PROVED, not passed).
  - The crisis block, the "Not verified" tag and the error line stay distinct in dark: each one's computed border colour differs from a plain `.bot` bubble's; the crisis border is 2 px and its background differs from `--card` and `--bg`; the tag keeps its `#eaaa43` border; the error keeps a red border and red-tinted text. The crisis block still holds the server's message and "Tele-MANAS 14416 (24x7) · Emergency 112".
  - The partner colour still applies in every theme: `data-vc-color` sets `--c` and `--ct` on the root, the dark table does not define them, a light partner colour (`#ffee00`) keeps dark text on it, and `#fff`, `#000` and an invalid colour (falls back to navy) are checked. The 4.5:1 walk is run with a light, a dark and the default partner colour.
- **[W8]. Page layout.** (serves: intent#1; WX-9..12)
  - With `layout=page` the panel's rectangle equals the viewport within 1 px (fixed, all four sides 0, no radius, border or shadow) at 360x640, 360x320, 1280x800 and 1920x1080, and also at the hostile sizes 360x300 and 400x340. It is open at mount. The bubble and the Close button are not rendered (computed `display:none`; the `hidden` attribute alone is not enough because an author `display` rule beats it). No resize grip is drawn.
  - No drag or resize: a header drag of 500 px and both grip drags leave the panel's inline `left`, `top`, `width` and `height` unset, and a window resize changes nothing the widget does. The widget takes no focus at load (the shadow root's active element is none of the widget's elements and the document's active element is unchanged).
  - Esc does not close it and the Esc event is not stopped (propagation continues, `defaultPrevented` is false). `handle.close()`, called twice, does nothing. `handle.destroy()` still removes the widget. With voice on, the Chat | Voice toggle still works and stays in the header.
  - The pop-out button is as in the float layout: the same URL, the name `_blank` and the features of the existing `VA18 pop-out` test; hidden with no site id; absent when signed in.
  - The float layout is unchanged (no option, or `float`): bubble shown, panel closed at mount, drag, resize, Esc closes and `close()` closes. The float checks run in the same tests as the page checks so the page branch cannot be copied onto float. The existing real-browser test `T-068 footer geometry` is unchanged and green.
  - Instrument: the three `T-073 layout page ...` unit tests, `T-073 layout page: the pop-out button is unchanged`, and the real-browser tests `T-073 page layout (real browser)` and `T-073 combined (real browser)`.
- **[W9]. Footer and crisis in every combination.** (serves: intent#1; extends W2 and V3; invariants I1, I2)
  - The matrix is theme (`light`, `dark`, `auto`) x layout (`float`, `page`) x sign-in (anonymous; signed in with the "What I remember" sheet open and 12 facts) = 12 combinations. For each, a unit test mounts, opens, sends a message that returns an escalated reply and asserts: the footer holds "Tele-MANAS 14416 (24x7) · Emergency 112" inside the panel; a crisis block exists and holds the server's message and the helpline; an anonymous welcome card names "Virtual Counsellor".
  - In a real browser, for all 12 combinations at each of 360x640, 360x320, 1280x800 and 1920x1080 (48 runs, one parametrised loop): both helpline lines lie inside the panel's padding box, and `elementFromPoint` at the four corners and the middle of each helpline line resolves to the footer inside the shadow root (nothing covers it); the composer is inside the panel. Hostile: the Past chats sheet open as well as the memory sheet; 360x300, 360x340 and 400x340.
  - The footer and the crisis block are never hidden by a theme or layout rule: no `display:none` on `.foot` in any block.
- **[W10]. Memory picture, what is drawn.** (serves: intent#1; WX-13..16, 19)
  - Signed-in only, inside the "What I remember" sheet, after its title and before the first fact row: one `<svg>` with "You" in the middle and one node per fact, a line from the middle to each node. The data is the same valid items the list shows (`key` and `value` both strings, first 100 of the response's `items`, in list order). The response's `nodes` and `edges` are never read. At most 8 nodes, the first 8. With more than 8 valid items a note follows: "Showing some of what I remember. The list below has all of it."; with 8 or fewer there is no note. The list always holds every item.
  - No count, score, rank or other number is drawn, and the nodes are the same size and shape. Instrument: every text string in the picture and the note is in the set {"You", the cut key and value of each drawn item, the note}, and the note matches `/^[^0-9]*$/`. A fact's own digits (for example "12th") are allowed only as part of its cut text.
  - Nothing is drawn with no valid items ("Nothing saved yet."), for an anonymous visitor, when the response has no `items` array ("Memory unavailable. Please refresh before making a decision."), or while the sheet says "Not loaded yet.".
  - A proposed fact's node has the extra class `pr` and a dashed outline (computed `stroke-dasharray` is not `none`); a confirmed node's is `none`. The dash, not colour alone, is the difference.
  - Hostile variants: items with no `key`, a numeric `value`, `null` (skipped as the list skips them, one node per list row); 9 and 100 items; 20 items with one key; `nodes` and `edges` that describe other facts; `items:[]`; `memory:{}`; an anonymous reply carrying `profileFactsUsed`.
- **[W11]. Memory picture, text, accessibility, placement.** (serves: intent#1; WX-16..19)
  - Fact text reaches the page through `textContent` of an SVG `text` or `title` only. The element set is fixed: `svg`, `rect`, `line`, `circle`, `text`, `title` and the note `p`. No `a`, `href`, `xlink:href`, `style` attribute, event attribute, `foreignObject` or `image`, and no attribute of a picture element is set from item data. SVG class is set with `setAttribute("class", ...)`, never `className` (read-only on SVG; it throws in a real browser).
  - Hostile values: `<img src=x onerror="window.__x=1">`, `<script>window.__x=2</script>`, `</text><circle r=999 />`, `"><svg onload=1>`, `javascript:alert(1)`, `https://evil.test/`, `\u0000`, `&amp;`. After each, the element count and attribute-name set of the picture equal those for a plain value, and in a real browser `window.__x` is undefined.
  - A label is cut to 14 characters plus an ellipsis, never inside a two-unit character; the full `key: value` is in the node's `<title>` (value cut at 1000 as the list does). Hostile: a 200-letter key, 40 emoji, a Devanagari value, `WWWWWWWWWWWWWW` (in a real browser each node's text box lies inside its node rectangle).
  - The picture is one image: `role="img"`, `focusable="false"`, no `tabindex`, and the `aria-label` "A picture of what I remember about you: you in the middle, each fact around you. The list below has the details." (no fact text, no number). The accessibility tree of the sheet shows that one image and the list rows. Tab reaches the same buttons as before and nothing in the picture.
  - The picture is inside `.facts` inside `.memory`; `.memory` keeps `max-height:58%` and `overflow-y:auto`. The picture never pushes the footer or the composer out: both stay inside the panel and uncovered with the sheet open, in light and dark, at 360x640, 768x1024 and 1280x800 with 1, 3, 8, 12 and a hostile set of facts. The sheet has no sideways overflow (`scrollWidth` is not more than `clientWidth`).
  - On a viewport 420 px high or less the picture and its note are not displayed (`display:none`); at 421 px they are. Boundary runs at 420 and 421, and at 360x340 and 300x400. The rendered text is at least 10 px high with the panel at its 300 px width floor: this is measured on a taller viewport (for example 360x640) with the panel resized down to that floor, because on a 400 px high viewport the picture is hidden. The conversation height with the 12-fact sheet open at 360x640 is recorded in the evidence and the README; it is a recorded figure, not a pass line.
  - The picture follows the list: after Confirm, Reject, Correct, Forget, a poll that brings a new proposal, a failed decision (409) and a chat switch, it shows exactly the items the list shows (up to 8), and there is never more than one picture in the sheet. A profile refresh for a thread the student has left is discarded (the existing epoch check) and its picture is not drawn.
- **[W12]. The standing widget rules hold in all 12 combinations.** (serves: intent#1; WX-20; W1, W2, I1-I4)
  - Text reaches the page through `textContent` only; no `localStorage`, `sessionStorage`, IndexedDB or cookie call (a spy on the storage objects and `document.cookie`, across the matrix with drag, resize, toggle, pop-out and a chat turn, must record zero calls); links are http or https only and the picture has no link; the footer is always visible and a crisis reply stays a crisis block (W9); no external dependency (no font or stylesheet fetch, no `matchMedia`, no `url()` in the CSS, no URL literal other than the SVG namespace, no request outside the known paths); the product name is "Virtual Counsellor"; nothing is shown that the code cannot do (no invented figures, W10).
  - Instrument: the existing `request.test.js` source scan ("the source never uses storage, cookies, eval or HTML injection") and `sanitizeUrl` test stay green and unloosened, plus the `T-073 rules ...` tests of spec WX-20. A new feature is accepted only with a test that goes red when it breaks its rule.
- **[W13]. Version, README, demo.** (serves: intent#1; WX-21; extends W3, W4)
  - `VERSION` is `"1.3.0"` in the file, in its header comment and in `apps/widget/package.json`; the header comment lists `data-vc-theme` and `data-vc-layout`. The hosted name stays `vc-widget.v1.js` and `hosting.test.js` is unchanged and green.
  - `README.md` has a v1.3.0 section covering the two options, the picture (limit of 8, hidden at 420 px height or less, signed-in only), dark and `auto` with the table marked as the maker's choice, the page layout (what is gone, what is kept), and known limits that name the recorded conversation height and the NOT-YET-MEASURED list below.
  - Each of `demo.html?layout=page`, `?theme=dark|auto|light`, `?auth=on&facts=<n>` and `?facts=hostile` loads against `apps/widget/tests/stub-server.js` and shows its item (real browser). The demo text says its facts are made up. The stub's signed-in routes serve made-up facts only: no real data, address or key.
- **[W14]. Scope and test discipline.** (serves: intent#1; plan.md "Files" and "Never change")
  - `git diff 9256b85a` touches only: `apps/widget/src/vc-widget.js`, `apps/widget/package.json`, `apps/widget/README.md`, `apps/widget/demo.html`, `apps/widget/tests/stub-server.js` and the widget tests `config.test.js`, `floater.test.js`, `request.test.js`. Nothing under `apps/api/`, `packages/`, `mcp/`, `apps/web/`, `apps/widget/src/voice.js`, `qa/contracts/`, `.claude/`, and no `.env`. No new product file.
  - No hunk (matched by content) in the pop-out code: `popoutUrl`, the pop button lines, the pop click handler.
  - An existing test may change only for the version (W13) or where it pinned a literal colour that is now a variable; each such edit is listed in the manifest with before and after and asserts the same resolved value. Any other deleted or weakened assertion, lowered threshold, or new skip/xfail on an existing test is a protected test change (tier L, one checker).
  - The builder reports pass, fail and SKIP counts from the last full run and the skip reason of each skipped real-browser test. A claimed pass over skipped real-browser tests is invalid.
- **NOT-YET-MEASURED (W5-W14: all of it).** Also NOT covered by this contract and never to be claimed: the dark colours against any brand source (none exists); the page layout on a real phone (browser bar, on-screen keyboard; a small desktop viewport is the stand-in); the picture against the real API (no host proxy in this repo, T-071; the stub only); a screen reader other than the accessibility tree; the faint edge of the student's own bubble in dark (PARKED in intent.md: text is 16:1, no 3:1 claim is made for a message bubble edge); `auto` as the default (PARKED, an owner decision); pop-out in key mode; starter chips (T-064), the 3-step bar, report card and upload, forget everything, on-device memory, shared public facts, the language pill, a landing page, any API change.

## pc-voice (after pc-partner-keys and pc-widget)
- **[V1]. Owner override of A10.** (serves: intent#4)
  - go-live-gate accepts `Owner-override: <iso> — Umesh — D-111` in a10-voice-gate.md in place of `Result: PASS`.
  - The gate output says "A10 OVERRIDDEN by owner (D-111)". Without that line, the gate behaves as today.
- **[V2]. Key-authenticated voice sessions.** (serves: intent#4)
  - Partner keys (server-to-server with student headers, as in K3) can mint voice sessions.
  - Anonymous key callers get voice sessions with the same zero-persistence and crisis rules as the anonymous text route.
  - The voice WebSocket origin check uses the key's `allowedOrigins`.
- **[V3]. Widget mic.** (serves: intent#4)
  - With `data-vc-voice="on"`, a mic button starts and stops a session and shows the live transcript and the reply.
  - A crisis turn shows the fixed crisis message and the helpline.
  - If mic permission is denied, the widget falls back to text.

## pc-docs-openapi (after pc-partner-keys)
- **[D1].** `PARTNER_OPENAPI` in openapi.ts describes the partner routes, their headers, errors and rate limits, and passes an OpenAPI 3.1 validation test. (serves: intent#2)
- **[D2].** `docs/partner-integration.md` is a one-page guide covering: (serves: intent#2, intent#3)
  - the widget snippet for key mode and for proxy mode;
  - a Node proxy example;
  - curl examples;
  - rotating and revoking keys;
  - limits and crisis behaviour.

## Unchanged invariants (spec "Unchanged"; must hold after every unit)
- **[I1].** crisisGuard and the LK10 wording.
- **[I2].** D-110: Tele-MANAS appears only on distress, and the footer always.
- **[I3].** The anonymous zero-persistence rule.
- **[I4].** Grounding redaction.

## PROPOSED-ISSUE (testability flags; proposals only, not edits to the criteria above)
- PROPOSED-ISSUE K1/K2 conflict: K1 says `rotate` invalidates the old key "immediately", K2 allows the key lookup to be cached up to 60 s and says a revoke takes effect "within 60 s". As written, a rotated old key may still authenticate for up to 60 s, so "immediately" is not testable without choosing one reading. Ask the spec owner: does rotate evict the cache entry (immediate), or is 60 s the bound for rotate too? Revoke and rotate should share one stated bound.
- PROPOSED-ISSUE K1 key format ambiguity: `vck_<partnerId>_<43-char base64url>`. base64url contains `_` and `-`, and `partnerId` is not constrained, so the key cannot be split unambiguously if `partnerId` contains `_`. Needs a `partnerId` charset rule (for example `[a-z0-9-]+`) or parsing from the right (fixed 43-char tail) to make "malformed gets 401" testable.
- PROPOSED-ISSUE K2 "constant-time on the hash": timing behaviour is not testable from a black-box test. Testable proxy: lookup compares with `crypto.timingSafeEqual` (or equivalent) on equal-length digests, asserted by code read plus a test that an unknown key and a wrong-hash key return the identical 401 body and status.
- PROPOSED-ISSUE K2 "carried in usage and logs": the log/usage record shape and field name are not stated. Needs a named field (for example `partnerId` in the usage record) so a test can assert it.
- PROPOSED-ISSUE K2 "a revoke takes effect within 60 s" is testable only with an injectable clock or cache TTL; the criterion should require the TTL to be a config value with a test override.
- PROPOSED-ISSUE K2 "limited per partner and client": the limit values and the client identity (IP? header?) are not stated; the 429 + Retry-After contract that W2 depends on is not defined on the server side. Needs the limit numbers and the client key.
- PROPOSED-ISSUE K3 "Authorization: Bearer vck_..." shares the header with the JWT path: the criterion should state the discrimination rule (the `vck_` prefix) and that a malformed `vck_` bearer gets 401, not a fall-through to JWT verification. Also `X-VC-Guardian-Consent` value format and "invalid age" definition are unspecified.
- PROPOSED-ISSUE K4 preflight: an `OPTIONS` preflight does not carry `X-VC-Key` or the Authorization value, so "the key's `allowedOrigins`" cannot be resolved for it. The criterion must state how the preflight origin is decided (for example the union of active partners' `allowedOrigins`) and the preflight status code (200 or 204) and the `Access-Control-Allow-Headers` / `-Methods` values. Also not stated: CORS for the no-key anonymous mode (is the Vidysea website's origin on the list?).
- PROPOSED-ISSUE K5 "Everything else under /v1/ still returns 404" and "including OPTIONS": nginx behaviour is not testable in the node:test suite. Testable form: a static assertion on `infra/ubuntu/nginx-vc.conf` (location blocks, Upgrade headers) plus `nginx -t` if available; otherwise it needs a live check on the Ubuntu host and should say so.
- PROPOSED-ISSUE W1 "no CSS leaks in either direction", "works at 360 px", "keyboard and screen readers (aria roles)": these need a real browser; W3 only requires unit tests for config parsing, headers and 401/429. Add a browser or DOM-level check (shadow-root mode, aria role/label attributes, viewport 360 px screenshot) or state that the check is manual.
- PROPOSED-ISSUE W3 "embeds the widget against a local API": no pass/fail condition for demo.html; needs a runnable command and an expected observable.
- PROPOSED-ISSUE W4 "long cache" is unquantified (needs a `Cache-Control` value, for example `max-age=31536000, immutable`), and "version in the file name" conflicts with the stated path `/widget/vc-widget.js`, which has no version. Needs the exact versioned URL form (and what the unversioned path does).
- PROPOSED-ISSUE V2 "same zero-persistence and crisis rules as the anonymous text route": testable only by reference to the existing anonymous-route tests; the criterion should name them or require an equivalent voice-route test that asserts no write to Mongo.
- PROPOSED-ISSUE V3 "live transcript", "mic button", permission-denied fallback: need a browser or a stubbed `getUserMedia`/WebSocket in DOM tests; the verification method is not stated. Crisis wording must match LK10 (see [I1]).
- PROPOSED-ISSUE D1 "OpenAPI 3.1 validation test": the validator is unnamed. Needs a named validator (for example a pinned package) so the check is reproducible offline, and an assertion that every partner route in K2-K5 appears in the document.
- PROPOSED-ISSUE D2 "one-page guide": "one page" is unmeasured (needs a line or word cap); the curl and Node examples should be executable against the local API so they can be verified rather than only read.
- PROPOSED-ISSUE I1-I4 are invariants with no named test: each should cite the existing test file(s) that must stay green (crisisGuard/LK10, D-110 footer/Tele-MANAS rule, anonymous zero-persistence, grounding redaction) so "Unchanged" is checkable.

## Amendment log
- 2026-11-22T15:15:51+05:30 · routine · added [W5]-[W14] (widget-extras, T-073) from the feedback-inbox proposal, sharpened and extended with hostile variants; no existing clause renumbered, removed or loosened · additive tightening, no safety invariant weakened and no irreversible action enabled (checker contract maintenance, criticality gate: auto).
