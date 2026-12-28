# VC chat widget (pc-widget)

One script tag puts a chatbot bubble on any page. Plain JavaScript, no dependencies, no build step. The UI lives in a shadow DOM so no CSS leaks either way. The conversation is kept in memory only (no localStorage, sessionStorage or cookies). One exception, on the two test sites only: the five-minute one-time code of the site switch, see "From PathLynks to Vidysea and back".

## Embed

Key mode (the page talks to VC directly; the key is a public, per-partner, origin-locked key):

    <script src="https://VC_HOST/widget/vc-widget.v1.js" data-vc-key="vck_..." defer></script>

Proxy mode (Pathlynks and any host with a backend; the host backend adds the key and student headers and forwards to VC):

    <script src="https://VC_HOST/widget/vc-widget.v1.js" data-vc-proxy="/api/vc" defer></script>

Signed-in direct mode (no proxy; your site hands the logged-in student a short-lived signed token and the window calls VC itself, see `docs/partner-integration.md` section 2b):

    <script src="https://VC_HOST/widget/vc-widget.v1.js" data-vc-token-url="/student/vc-token" data-vc-voice="on" defer></script>

Authenticated proxy voice is an explicit opt-in; the mint path must be on the embedding page's origin:

    <script src="https://VC_HOST/widget/vc-widget.v1.js" data-vc-proxy="/api/vc" data-vc-voice="on" data-vc-voice-proxy="/api/pathlynks-quest/ai/voice/session" defer></script>

| Attribute | Meaning |
|---|---|
| `data-vc-key` | Partner key. Sent as `X-VC-Key` to `<api>/v1/public/chat/turns`. Ignored when `data-vc-proxy` is set. |
| `data-vc-api` | API origin. Default: the origin the script was loaded from. |
| `data-vc-proxy` | URL (absolute http/https, or a path starting with one `/`) that receives the same `{text}` body. No key is sent. |
| `data-vc-token-url` | Signed-in direct mode: a path on your site starting with one `/`, or a full https address (plain http only for `localhost`, `127.0.0.1` and `[::1]`; the VC address, from `data-vc-api` or the script address, follows the same rule). The window POSTs to it with the student's session cookie and gets `{token, expiresAt, studentId}`; the token stays in memory only, goes to VC as `Authorization: Bearer` (no cookies to VC), is renewed when under 60 s remain, and a `401` from VC is retried once. A route that gives no answer in 15 s counts as unavailable; if a refresh fails (and the student is not signed out) the window keeps the current token until it expires. The window learns of a sign-out only at its next refresh, so on sign-out, or when another student signs in without a page reload, remove the `[data-vc-widget]` element or reload the page. Past chats, memory, decisions and voice all work. `data-vc-proxy` wins over it (one warning); it wins over `data-vc-key`; `data-vc-voice-proxy` is ignored. An invalid or non-https address logs a console error and shows no window on a script tag, and never falls back to the anonymous chat. Guide: `docs/partner-integration.md` section 2b. |
| `data-vc-signin-url` | Your sign-in page as a path on your site (one leading `/`, a query is allowed, no `#`, backslash or space), e.g. `/signin?redirect=%2Fdashboard`. A guest who gets a `sign_in_required` reply sees a **Sign in** button that opens it in the same tab. The same button is shown on an answer (state `ok`) whose response carries `signInSuggested: true` (exactly `true`; any other value shows nothing): from 30 Nov 2026 a PathLynks guest's general career question is answered from the public Career Library and then invited to sign in for guidance personal to them. Signed-in mode (`data-vc-token-url` or an `authenticated` mount) never shows it; in plain `data-vc-proxy` mode the widget cannot tell, so leave it off there. An invalid value shows no button and logs one warning that does not repeat the value; the chat still works. |
| `data-vc-signin-invite` | `false` turns every sign-in invitation off, for a site that handles sign-in itself (from 30 Nov 2026). The anonymous request then carries `"invite": false`; the server leaves every "sign in" line out of guest replies, a `sign_in_required` reply becomes "I can't use personal details here; ask it in a general way" (with an example, no mention of signing in), and the widget never shows a **Sign in** button, even with `data-vc-signin-url` set. In a JS config (manual mount) use `vcSigninInvite: false`. Absent, empty or `true` keeps the default; any other value is the default with one console warning. A crisis reply is never changed. |
| `data-vc-greet` | `false` turns off the greeting beside the launcher (from 1 Dec 2026). By default, in the floating layout, a short "Hi! Have a question about careers, courses or colleges? Ask me." appears about 1.5 s after the page loads and hides itself after about 8 s; clicking it opens the chat, and × dismisses it. It shows once per page load, never over an open chat, and nothing is stored. In a JS config use `vcGreet: false`. Absent, empty or `true` keeps it on; any other value keeps it on with one console warning. |
| `data-vc-title` | Panel title (max 60 chars). Default `Virtual Counsellor`. |
| `data-vc-color` | Main colour, `#rgb` or `#rrggbb`: the header, the student's own messages, Send and the sheet buttons. Default `#0a1e44` (Vidysea navy). Text colour is chosen for contrast. The accent stripe, the round mark and the source dots keep the fixed sky-to-violet brand colours. The launcher is always the Vidysea logo on a white circle (from 1 Dec 2026), on every site. |
| `data-vc-site` | Site id (`a-z`, `0-9`, `-`, 2 to 32 chars) used by the pop-out window address. Default: the partner id inside a `vck_pub_<partnerId>_...` key. With neither, the pop-out button is not shown. |
| `data-vc-theme` | `light` (default), `dark`, or `auto` (follows the system setting live, with one CSS media query and no script). Anything else is `light`, with one console warning. Your `data-vc-color` is the same in every theme. |
| `data-vc-layout` | `float` (default) or `page`. `page` fills the page: open from the start without taking focus, no bubble, no Close button, no drag, no resize, Esc does nothing. Anything else is `float`, with one console warning. |
| `data-vc-side-by-side` | `off` gives the page the chat as it was before 22 Dec 2026 (no page reading, no search opened beside the chat). It only means something on the two test sites (`preprodpathlynks.vidysea.com`, `dev-new.vidysea.com`); on every other site side by side is always off. In a JS config use `vcSideBySide: "off"`. `false`, `0` and `no` mean `off` too. Default `on`; a value that says neither is the default with one console warning. |
| `data-vc-voice` | `on` adds a mic button in key mode or with an explicit proxy mint path: tap to talk, live transcript, the reply, a crisis notice with the helpline. Denied/unavailable voice returns to Chat. The widget loads `vc-widget-voice.v1.js` from its own folder (see `nginx-widget.conf.snippet`). |
| `data-vc-voice-proxy` | Explicit root-relative session mint path in proxy mode. Rejects absolute/protocol-relative URLs, backslashes, controls, query and fragment. Sends POST with same-origin credentials, no key or identity/body, and rejects redirects. Host must authenticate, check origin/CSRF as appropriate, resolve the verified student's owned text thread and return `{token,wsUrl,expiresAt,threadId}` with HTTP 200 or 201. No browser identity/thread attributes are accepted. |

Floater (v1.1.0): the panel is a floating window.

- Drag it by the header (pointer events, mouse or touch). It is clamped to the viewport, also after the browser window is resized.
- Resize it from the bottom-right corner. Minimum 300 x 380, never larger than the viewport. The grip is pointer-only; at its default size the panel is fully usable from the keyboard.
- Header `Chat | Voice` toggle: shown only when voice is usable (`data-vc-voice="on"` plus a key or explicit proxy mint path). Both modes share one in-memory history (one log). Switching back to Chat ends a running voice call. If the voice add-on does not load, the toggle disappears.
- Pop-out button: opens `<api or host origin>/vc-popout?site=<id>` in a new window with `noopener,noreferrer`. The URL holds the site id only: no key, no token, no chat text. The chat so far is not handed over (nothing is stored and `noopener` leaves no channel), so the pop-out window starts a fresh conversation. Serving `/vc-popout` is not part of this file.
- Still no `localStorage`, `sessionStorage`, IndexedDB or cookie writes for the window; geometry lives in memory only and resets on reload.

Layout (v1.2.0): the same features in a card layout. No API change, no new attribute, no new feature.

- Header: a round mark, the title, then (signed-in mode only) two buttons, `Past chats` and `What I remember`, that each open a sheet under the header. One sheet is open at a time; each button carries `aria-expanded` and names the sheet it opens in `aria-controls`. The `What I remember` button names the list itself, and that list is in the page from the moment the panel is built, also before the memory has loaded. An anonymous visitor does not get these buttons.
- The first message is a greeting with a reminder that AI can make mistakes. Messages start just above the input and scroll up. The floating panel normally opens at the bottom right at about 60% of screen height, up to 560 px. On portrait screens up to 480 px wide, the guest panel uses the available height up to 560 px, leaving space for the launcher and any host lift. Visitors can move or resize it. Signed-in and full-page layouts keep their existing sizes.
- Answer: the message, then one row per claim. A claim shows chips for its own sources (from the claim's `sourceIds`); a claim the API marks `unverified` carries an amber `Not verified` tag. Below that, a `Sources` row with every source, and in signed-in mode a `From your profile` row built from `profileFactsUsed` (key, value and where it came from: Pathlynks, Vidysea, or "you confirmed"). An origin the API does not define is left blank. A value longer than 200 characters is cut and ends with an ellipsis. An anonymous visitor never gets this row, whatever a reply carries.
- Memory (signed-in mode): a pending change shows as a `Should I remember this?` card with Confirm and Reject, and stays visible while the sheets are closed. The `What I remember` sheet lists saved facts with Correct and Forget.
- While a reply is awaited the typing card says what is awaited ("Looking for a sourced answer...").
- Composer: one rounded bar with the text box, the mic (when voice is on) and Send.
- Tap targets: Close, the new-window button, the text box, Send and the mic are 44 px, as in v1.1.0, at every width. The `Chat | Voice` toggle is 36 px high. The two sheet buttons are 38 px, and 34 px wide in a narrow phone header, so the title keeps its room. This is deliberate; all of them are above the 24 px minimum of WCAG 2.2 AA.
- Footer: two lines. "AI assists. The student decides. Not a substitute for a counsellor." and "In distress? Tele-MANAS 14416 (24x7) · Emergency 112". The footer and the composer stay inside the panel, also on a 360 px phone with a sheet open; the sheets scroll instead. Measured in a real browser (Chrome) at 320, 360, 400 and 480 px wide, in chat, voice, a long title and both sheets: the helpline holds from a viewport height of 300 px upward (at 360 px wide, below 300 px the panel is too short for its header, composer and footer, and the helpline is cut). On a viewport 420 px high or less the header, conversation and composer padding tighten, the footer gets less padding, and the two sheets shrink first, so with a sheet open the conversation can be only a few pixels high.
- Fonts are a system stack (`Inter, Montserrat, Poppins, system-ui, ...`). No web font or other file is loaded.
- When the claims exactly match the answer or its first paragraph, the widget displays that text once with each claim’s source chips. It keeps separate rows for unverified claims, live evidence and wording that differs from the answer.
- **Known limits on narrow screens.** On a 360 px phone with both the sheet buttons and the `Chat | Voice` toggle, a long title is cut with an ellipsis. On a 360 x 640 phone the conversation shrinks to about 24 px while the `What I remember` sheet is open with a long list. Closing the sheet brings it back.

Theme, page layout and memory picture (v1.3.0): three additions, no API change.

- Theme: `data-vc-theme` is `light` (the v1.2.0 look, unchanged), `dark` or `auto`. `auto` follows the visitor's system setting live through one CSS media query, with no script and no stored choice. Text is 4.5:1 and control borders 3:1 in dark; the crisis block, the `Not verified` tag and the error line keep their own colours.
- Page layout: `data-vc-layout="page"` makes the panel the whole page, for a page that is the chat. There is no bubble, no Close button and no resize grip, and the pop-out button and the `Chat | Voice` toggle work as before. The footer and the composer stay inside the page.
- Memory picture (signed-in only): inside the `What I remember` sheet, a small picture with "You" in the middle and one node per remembered fact (the first 8, in list order; above 8 a note says "Showing some of what I remember. The list below has all of it."). A proposed fact has a dashed outline. It is text only, has no numbers, is one image for a screen reader (the list is the accessible form), and is not drawn on a viewport 420 px high or less, where the list alone shows the facts.
- In Chrome at 360 × 640, the guest conversation measured 312 px inside the floating panel. In a signed-in session it measured 169.1 px with `What I remember` closed, 79.8 px with the sheet open and one saved fact, and 59.4 px with 12 facts. The sheet scrolls and keeps the footer and composer inside the panel. The picture truncates labels at 14 characters. The list shows each label in full.
- Demo: `demo.html?layout=page`, `?theme=dark`, `?theme=auto`, `?auth=on&facts=5` and `?facts=hostile` against the stub (made-up facts only).

Stitch layout (28 Dec 2026): no API change, no new attribute, nothing new is sent.

- Home: a guest's welcome is followed by 3 or 4 starter questions for the site (PathLynks, Vidysea, or a general set), in Hindi on a Hindi page. Pressing one asks it as typed text; opening sends nothing; the row goes after the first question.
- Phone (375 px): header buttons, sheet buttons, history list and save buttons are 44 px targets; nothing scrolls sideways.
- Wide page (`data-vc-layout="page"`, signed in, 900 px or more): the chat history stands at the left as a list, the answer is a centred column of at most 760 px, and the Past chats button is not needed.
- Escape closes an open sheet (Past chats, What I remember, My application draft) and puts focus back on its button; a second Escape closes the floating chat as before.

Behaviour: Enter sends (Shift+Enter is a new line), Esc closes. 401/403 shows "Chat unavailable" and disables input. 429 shows a countdown for `Retry-After` seconds (1 to 300) and gives the message back to the box. The footer always shows Tele-MANAS 14416 / 112; an `escalated` reply is rendered as a crisis block with the same line. Model text is written with `textContent` only; source links must be http or https.

## Reusing voice in a host UI

The existing add-on exports `window.VCWidgetVoice`. React Quest Guide can load the same versioned script and supply its authenticated HTTP interceptor through `fetch`:

```js
const voice = window.VCWidgetVoice.create({
  cfg: { mode: "proxy", voice: true, voiceProxy: "/api/pathlynks-quest/ai/voice/session" },
  fetch: async (_url, _init) => {
    // Existing authenticated service; role/island are allowlisted presentation context.
    // The service must expose non-2xx errors as their HTTP status, rather than throwing them as network errors.
    const result = await pathlynksQuestService.aiVoiceSession({ role, island });
    return { ok: result.status >= 200 && result.status < 300, status: result.status,
      headers: { get: name => result.headers?.[name.toLowerCase()] ?? null },
      json: async () => result.data };
  },
  on: { state, transcript, sources, crisis, error, fallback, ended }
});
```

`fetch(url, init)` must return a Fetch-like `{ok,status,headers.get(name),json()}`. Normalize any service envelope to the direct mint DTO before returning `json()`. The add-on requests mic permission before invoking it; no session is minted on permission denial. The DTO uses a nonempty owned `threadId` (up to 200 characters, no whitespace, never `anonymous`), a future `expiresAt` timestamp string, and an absolute `ws:`/`wss:` URL with no userinfo, query or fragment. The token travels only in the `vc-token.<token>` WebSocket subprotocol; `start` carries the returned thread. Do not inject server keys or read authentication tokens into the add-on. Public-key mint keeps its original HTTP 201 DTO, cookie omission and `anonymous` start thread.

`state` receives `idle | connecting | listening`; `transcript` receives `{role,text,final}`; `sources` receives sanitized `{title,href}` entries; `crisis` receives `{help}`; `error` receives `{code,message,help}`; `fallback` receives a reason (including `permission`, `no_mic`, `unsupported`, `unavailable`, `off`, `busy`, `rate`, `network`, `error`); `ended` receives `{reason}`. Call `voice.stop()` on Chat selection, unmount, panel close or identity/context change. Keep both modes in one visible log, switch to text on fallback, and refresh server-redacted history after returning to Chat. The standalone widget keeps its log in memory; the host owns authenticated history refresh and deduplication.

## Signed-in mode (host proxy, thirteen routes)

Past chats, `What I remember`, decisions and voice for a signed-in student need the widget's authenticated mode. For the proxy form (the host routes below), a script tag cannot turn it on: there is no attribute for it. (The proxy-free form, `data-vc-token-url`, is a script attribute: see the table above.) Load the script with `data-vc-manual="true"` (the script then does not start itself), then mount it from your own code:

    <script src="https://VC_HOST/widget/vc-widget.v1.js" data-vc-manual="true" defer></script>
    <script>
      window.addEventListener("load", function () {
        var cfg = VCWidget.parseConfig({ vcProxy: "/api/vc" }, document.querySelector("script[data-vc-manual]").src);
        cfg.authenticated = { basePath: "/api/vc" };   // optional: getHeaders (async, extra headers, for example a CSRF token) and transport (a fetch-like function)
        VCWidget.mount(cfg, document);
      });
    </script>

`basePath` is a root-relative path on the host (a single leading `/`, no query, fragment, `%` or dot segments). The widget calls thirteen routes under it with the host's session cookie (`credentials: same-origin`, no redirects, no key): `GET /threads`, `POST /threads`, `GET /threads/{tid}`, `POST /threads/{tid}/turns`, `GET /profile`, `POST /profile/facts/{fid}/decision`, `POST /voice/session` (body `{threadId}`, answer `{token, wsUrl, expiresAt, threadId}`), `POST /arrival/arm` (body `{}`, only when the student presses a switch to the other site) and, for the student's own application draft, `GET /drafts`, `POST /drafts` (body `{draftId?, revision, lines, documents}`), `GET /drafts/{did}`, `POST /drafts/{did}/restore` (body `{revision, version}`) and `POST /drafts/{did}/delete` (body `{}`). The host answers them and forwards to VC with the partner server key.

A reference handler for all thirteen is `host-proxy/vc-host-proxy.js`: one plain CommonJS file with no dependency, imported only by its contract test (`apps/api/tests/host-proxy-contract.test.ts`), not packaged with the widget and not served by nginx. Copy it into the host's own server code; the guide `docs/partner-integration.md` (section 2a) has the route table, the wiring and the guarantees.

Age and consent: the host's `getSession` should return the student's `age` and `guardianConsent` when it knows them. A host that sends no age and no consent gets a degraded widget: VC then treats the student as a minor and answers `403 consent_required` on past chats, memory and decisions. When the thread list, the profile or a decision gets that answer, the window shows one calm note in the memory box instead of an error: "Your past chats and saved memory need a parent or guardian's consent on this site. Until your parent or guardian gives consent here, I can't answer your questions." It never says "refresh", because refreshing cannot fix it, and it shows no memory cards. The note is a `role="status"` line, so a screen reader announces it. VC does not answer such a student: creating a chat and sending a turn are allowed for a minor, but the reply to an ordinary question is the fixed "a parent or guardian needs to give consent first" message (a crisis text still gets the vetted crisis answer), and an opened chat has no history. So the first Send still starts a new chat and shows that reply (the window does not create an empty chat at load), but the student gets real answers only after the host sends the age or the consent. The generic messages ("Could not load your chats. Please refresh or start a new chat.", "Memory unavailable. Please refresh before making a decision.") stay for every other failure, and the anonymous visitor is unchanged. When no chat is open for any reason (the list could not load, or a chat could not be opened), Send now starts a new chat; before, it did nothing. The age must come from the host's own verified record of the student, never from a field or value the student or the browser can edit.

## Message length limit

A message is at most 4,000 characters (the API's `MAX_TURN_TEXT_LENGTH`; longer text is answered `400 invalid_request`). The message box carries `maxlength="4000"`, so typing and pasting stop at the limit. From 3,800 characters a small counter ("3,950 / 4,000") shows under the log. The counter is `aria-hidden`; a separate polite live region says "200 characters left", "100 characters left" and "Character limit reached" only when one of those thresholds is crossed, so a screen reader does not read every keystroke. If text over the limit still reaches Send (a script set the value), the widget makes no request, shows "Your message is too long. Please shorten it to 4,000 characters." and leaves the text in the box. When any send fails (4xx, 5xx, network, sign-in needed), the student's text goes back into the box unless they have already typed something new, for visitors and signed-in students alike. Server errors still show the Tele-MANAS line the API sends.

## Hosting (W4)

On Cloud Run (no nginx) the VC API itself serves the script: `GET https://<VC server address>/widget/vc-widget.v1.js`, `/widget/vc-widget.js` and the voice add-on `/widget/vc-widget-voice.v1.js` (from `src/voice.js`). All three answer `Cache-Control: public, no-cache` with an `ETag`: the browser keeps the file but asks again on each page load (a request with a matching `If-None-Match` gets `304`, no body), so a new deploy reaches browsers on their next page load; nginx's one-year immutable value is not used because the bytes behind a `.v1` name change with each deploy. The route table is `WIDGET_ROUTES` in `apps/api/src/server.ts`; the image carries exactly `src/vc-widget.js` and `src/voice.js` (`.dockerignore`). Needs no key. A query string is ignored (`?v=2` works), any other path under `/widget/` is 404, any method but GET and HEAD is 405. The widget sends its chat calls to the origin it was loaded from (`data-vc-api` overrides it), so a script tag from the VC server address needs nothing more.

On the old Ubuntu plan nginx did the same:

`nginx-widget.conf.snippet` serves `src/vc-widget.js` at `/widget/vc-widget.v1.js` (cache one year, immutable) and `/widget/vc-widget.js` (alias, cache 5 minutes). It is a snippet because `infra/ubuntu/nginx-vc.conf` belongs to pc-partner-keys. The version in the hosted name is the major of `VERSION` in the file (a test keeps it equal to `package.json`).

## Test and demo

    node --test "apps/widget/tests/*.test.js"      # or: pnpm -C apps/widget test
    node apps/widget/tests/stub-server.js 5174       # stub API + demo at http://127.0.0.1:5174/demo.html (?mode=proxy for proxy mode)

The stub is a fixture, not the API. Trigger words in a message: `crisis`, `nosource`, `xss`, `ratelimit`, `revoke`, `slow`, `boom`.

## Side by side (22 Dec 2026, the two test sites only)

The chat suggests; the site's own search does the work and shows the results; the chat speaks only about what the page shows.

- **What is read.** With each question the widget adds `page`: the kind of page (search, compare, shortlist, other), its state, the search words (`q`) and the filters in the address, and up to 8 visible rows (name, place, rank, a fee only when the card itself labels one). Of the address only the filters of the site's own filter window are read, by a closed list (`FILTER_KEYS`); click tracking and any other key are not. The site's MBBS form writes the student's score or rank, category, gender and home state into the address: none of those keys is read, and neither is `q` there, because the form writes the same details into it. The India NEET list cannot be read from here and is reported as open but not readable. Never a field on the page, an id, a link or a total. Over 4000 characters it is left out. It is not stored by the widget.
- **Opening a search.** Only this site's own `/search` address that matches the shared rule (`SITE_SEARCH_PATH_RE`, a copy of the schema package's). On `/search` the address changes in the open tab and the filters the student set in the site's filter window stay (the same closed list); the words, the programmes, the country and the level are the new search's own, a new country drops the state and the city, and nothing of the MBBS form travels. The page is never moved by itself over typed work, a draft in the chat, a voice call, or after the student went to another page: a button "Open the search" waits instead.
- **The outcome.** After a search the chat opened, the widget watches the page and sends one turn (`outcome: true`, a fixed text that is never drawn) when the results have settled. A search that found nothing gets the same one turn, so the chat can offer ways on (for example the search without the budget, or another country); while the student types, or with the chat closed, a fixed line with Retry stands instead; a page that failed is a fixed line with Retry (at most twice) and no turn. A slow page is said after 8 s and gets "Check again" at the limit. If the student is typing, talking, went on with the page, or the newest reply is a crisis reply, a button "Tell me what the site found" waits instead. A crisis in a voice call ends the watch.
- **No second search.** The programme cards below are not drawn while side by side is on.
- **From PathLynks to Vidysea and back.** The switch card needs the tick and the press, as before. For a search the press also tells VC (`POST .../chat/arrival/arm`, no body fields, not waited for), so Vidysea opens exactly that search by itself with one line; without that call Vidysea shows the button "Open university search". So that the talk also goes along when the two accounts are not linked yet, the server sends a random one-time code with the switch card (`switchCode`); only the press puts it in one cookie (`vc_switch`, 32 characters, five minutes, `.vidysea.com`, secure), and the chat on Vidysea hands it in once and clears it. The code holds no name, address or text, brings only the note of that one press, and never links two accounts (approved by Umesh, 23 Dec). If the newest chat belongs to PathLynks, a new one is started first, because a chat of the other site can only be read. Nothing opens over typed work or after a crisis line. A chip the student pressed can draw the switch card; records, activities and forms still need typed words. On PathLynks the landing menu also offers "Add my Vidysea shortlist here", which sends that sentence and nothing else.
- **Guests.** A guest's chat is read back on every page of the tab (key mode), with the chat staying closed. Never after a crisis reply in that tab.
- **Phone (480 px and below).** A handle at the top of the panel (a 44 px button, `aria-expanded`, Arrow keys, tap or drag) makes the chat half or full height. The choice is kept in this tab (`vc-size` in the tab's session storage, the one the reopen marker uses) and the next page of the site opens the chat at the same size. At half height the page above it scrolls and takes taps, and the page gets bottom room through one style element (`data-vc-room`) so its own bottom part can be scrolled into view; closing the chat takes it out. When the chat opens a page or a search it goes to half height and stays open (`vc-size` = `auto`), unless the student chose a size: a hand-chosen full height still gives way to the page and the chat stays closed on arrival, as before 28 Dec. The panel keeps its newest message in view when the keyboard opens or closes. No motion is added, so `prefers-reduced-motion` has nothing to turn off. Off a phone, and without side by side, nothing changes.
- **Two countries (28 Dec).** A reply that holds the engine's two-country block (a lead line ending in `:` and then exactly two `Name: text` lines, per group, with the same two names each time) is drawn as one `vc-records` table, one column per country, with the engine's text unchanged in the history. Any other shape stays plain text.
- **Beside the page (from 1280 px).** The open chat is a 360 px column at the right, from the site's fixed header down, and the page gets narrower by the same 360 px through one style element (`data-vc-dock`), so `Log in`, the menu and the site's Compare button stay free. Closing the chat, a narrower window or `destroy()` removes it. A place or a size the student dragged wins: no column.
- **Nothing covered (below 1280 px).** The panel and the button sit above the site's Compare button and any fixed bar up to 80 px high, and the panel stays below the site's header. While the student types on a phone the panel stands on top of the keyboard (`visualViewport`).
- **The site's own windows.** A press, a wheel turn or the focus inside the chat is not passed on to the page, so an open filter window of the site stays open while the student uses the chat. When no such window is open the page still hears its fields lose the focus.
- **Adding a university on PathLynks** (`pl.university.add`, `preprodpathlynks.vidysea.com` only, signed-in only). The card shows the exact name; it needs the tick and the press. Then the list of the student's chats is read again (another account in another tab ends the chat and sends nothing), the page's own `authenticated.getHeaders()` is asked for its login, and one call goes to the page's own origin. That login is not stored, logged or put in a call to VC by this step, and no browser storage is read for it. A page that passes no `getHeaders` gets no card. "Added" shows only on a 2xx answer; a full list, a sign-in that ended and no answer each have their own line, and the last says to open the list and look.
- **Compare.** The chat never presses Compare. When a reply names two or more universities that are on the page, one line points to the site's own "+ Compare" button.

## Programme cards under a site-search reply

When a fresh reply carries a valid site-search `hostAction` and the page is `https://dev-new.vidysea.com` (the only origin in the widget's closed page-to-API map), the widget also reads up to 3 programmes from the site's own search API (`POST /api/v1/exploration/college_results_v2`, `credentials: "omit"`, 8 s timeout) and shows them as text-only cards with View links to the site. The query comes only from the `hostAction` URL (never the student's text); any error shows nothing. It is skipped when the page is leaving and for replies replayed from history.


Save on a programme card (D-178, Vidysea dev, signed-in only): Save, then a confirm, then one call from the student's own browser to the site's favourites route with the student's own site login. The login (the site's `access_token` cookie) is read at the confirm press only, is never stored and never goes to VC. It is off unless the page was opened with `?vc_save=1`, until the first real press has been checked.