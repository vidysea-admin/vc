# Partner integration guide

Put the Virtual Counsellor on your site with one script tag, or call the same API from your own backend. The machine-readable contract is `GET https://VC_HOST/v1/partner/openapi.json` (OpenAPI 3.1, no key needed). Replace `VC_HOST` below with the host Vidysea gives you.

## Your two keys

Vidysea ops registers you and prints two keys, once each:

| Key | Looks like | Where it lives | What it opens |
|---|---|---|---|
| Page key | `vck_pub_<id>_<43 chars>` | In your public HTML. | Only `POST /v1/public/chat/turns` and `POST /v1/public/voice/sessions` (anonymous chat and voice), sent as header `X-VC-Key`, and from a browser only from your registered origins. |
| Server key | `vck_srv_<id>_<43 chars>` | Only on your backend. **Never in a browser, an app bundle or a repo.** | Only the student chat routes, sent as `Authorization: Bearer`. |

A key used on the wrong route, a wrong, unknown, revoked or replaced key, and a page key sent from a foreign origin all get the same `401`.

The student chat routes also accept a short-lived token that your site signs for one logged-in student (section 2b). It is not a key: it opens that one student's chats only, and VC refuses it at most 15 minutes after it was issued, plus 30 seconds of clock tolerance.

## 1. Widget, key mode (public site, anonymous visitors)

```html
<script src="https://VC_HOST/widget/vc-widget.v1.js" data-vc-key="vck_pub_acme_..." defer></script>
```

Optional: `data-vc-title`, `data-vc-color` (`#rrggbb`), `data-vc-api` (API origin, default the script's origin). Your page origin must be on your registered origin list, or the widget shows "chat unavailable".

Optional: `data-vc-signin-url` (from 30 Nov 2026), your own sign-in page as a path on your site, for example `data-vc-signin-url="/signin?redirect=%2Fdashboard"`. When a guest asks something that needs their own details, the reply ("sign in to continue") then carries a **Sign in** button that opens that page in the same tab. The button is also shown on an answer whose public turn response has `signInSuggested: true` (only ever `true`, absent otherwise): from 30 Nov 2026 a PathLynks guest's general career question (for example "Which careers suit a student who likes maths and drawing?") gets a short answer built only from the public Career Library, the line "Career Library is free to use", and an invitation to sign in. Questions about the visitor's own details still get the sign-in reply. Only a path starting with one `/` is accepted (no other site, no `#`, no backslash or space); anything else shows no button and logs one console warning. The widget in signed-in mode (`data-vc-token-url`, or mounted with `authenticated`) never shows it. In plain `data-vc-proxy` mode the widget does not know whether the visitor is signed in, so leave this setting off there. The pop-out window has no Sign in button.

Optional: `data-vc-signin-invite="false"` (from 30 Nov 2026; `vcSigninInvite: false` in a JS config) turns every sign-in invitation off. The page-key request then carries `"invite": false` (an optional boolean in the `POST /v1/public/chat/turns` body, default `true`; any non-boolean value is a `400`). The server leaves every "sign in" line out of guest replies, including the Career Library and PathLynks closing lines, and drops `signInSuggested`; a `sign_in_required` reply (the state is unchanged) reads "I can't use personal details here; ask it in a general way, like ..." with no mention of signing in. The widget then never shows a **Sign in** button, even if `data-vc-signin-url` is set. The crisis reply is never changed.

Optional: `data-vc-greet="false"` (from 1 Dec 2026; `vcGreet: false` in a JS config) turns off the short greeting that appears beside the launcher about 1.5 s after the page loads (floating layout only; once per page load; it hides itself after about 8 s, opens the chat on click, and stores nothing).

`VC_HOST` is the address of the VC server itself. On Cloud Run that is the service address Vidysea gives you: the VC API serves the script at `https://VC_HOST/widget/vc-widget.v1.js` (also `/widget/vc-widget.js`, and the voice add-on `/widget/vc-widget-voice.v1.js` that the widget loads from the same folder). No key is needed to fetch the script, and any other name under `/widget/` answers `404`. The VC server answers `Cache-Control: public, no-cache` with an `ETag`: a browser keeps the script but asks again on each page load, and while the file is unchanged it gets `304` and no body. A new VC deploy therefore reaches browsers on their next page load, and a site does not need to redeploy to pick up a widget change. Because the widget sends its chat calls to the origin it was loaded from, a script tag from `VC_HOST` needs no `data-vc-api`.

## 2. Widget, proxy mode (logged-in students)

```html
<script src="https://VC_HOST/widget/vc-widget.v1.js" data-vc-proxy="/api/vc" defer></script>
```

The widget posts `{"text": "..."}` to `/api/vc` on your site and sends no key. Your backend adds the server key and the student headers and forwards to VC (the answer is then personalised to the student's profile). Headers on every student call:

- `X-VC-Student-Id`: your student's id; must equal the `{studentId}` in the path (otherwise `404`).
- `X-VC-Student-Age`: whole years. Missing or invalid means the student is treated as a minor.
- `X-VC-Guardian-Consent`: `true` only when you hold a guardian's consent; a minor without it gets no stored text.

### Node/Express proxy (the server key stays here)

```js
import express from "express";
const VC = "https://VC_HOST", KEY = process.env.VC_SERVER_KEY; // vck_srv_...
const threads = new Map(); // studentId -> threadId; keep this in your database in production
async function vc(path, s, body) {
  const headers = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", "X-VC-Student-Id": s.id, "X-VC-Guardian-Consent": String(s.guardian === true) };
  if (Number.isInteger(s.age)) headers["X-VC-Student-Age"] = String(s.age);
  return fetch(`${VC}/v1/students/${encodeURIComponent(s.id)}/chat/${path}`, { method: "POST", headers, body: JSON.stringify(body ?? {}) });
}
const app = express();
app.post("/api/vc", express.json({ limit: "64kb" }), requireLogin, async (req, res) => { // requireLogin sets req.student = { id, age, guardian }
  const s = req.student;
  if (!threads.has(s.id)) threads.set(s.id, (await (await vc("threads", s)).json()).threadId);
  const r = await vc(`threads/${threads.get(s.id)}/turns`, s, { text: req.body.text });
  if (r.headers.get("retry-after")) res.set("Retry-After", r.headers.get("retry-after")); // the widget shows "please wait N s"
  res.status(r.status).json(await r.json());
});
app.listen(3000);
```

The Express sample above serves the older `data-vc-proxy` mode only: one text route that starts a thread and sends a turn. Past chats, memory and voice need the thirteen routes of section 2a.

### 2a. Signed-in mode: the thirteen host routes

The widget's signed-in mode (past chats, "What I remember", "My application draft", voice, and the switch between the two sites) calls thirteen routes on YOUR site, with your session cookie. Your server forwards each one to the VC API with the partner SERVER key. A reference handler for all thirteen is in `apps/widget/host-proxy/vc-host-proxy.js`: plain CommonJS, no dependency, meant to be copied into your own server code (VC does not serve or package it).

| Your route (under your `basePath`) | Forwarded to VC (`/v1/students/{studentId}/chat/...`) |
|---|---|
| `GET /threads` | `GET .../threads` |
| `POST /threads` | `POST .../threads` (empty body `{}`) |
| `GET /threads/{tid}` | `GET .../threads/{tid}` |
| `POST /threads/{tid}/turns` | `POST .../threads/{tid}/turns` with `{text, clientTurnId?}` |
| `GET /profile` (optional `?cursor=`) | `GET .../profile` |
| `POST /profile/facts/{fid}/decision` | `POST .../profile/facts/{fid}/decision` |
| `POST /voice/session` with `{threadId}` | `POST .../threads/{tid}/voice/sessions` (empty body) |
| `POST /arrival/arm` (empty body `{}`, only when the student presses a switch to the other site) | `POST .../arrival/arm` (empty body `{}`) |
| `GET /drafts` | `GET .../drafts` |
| `POST /drafts` with `{draftId?, revision, lines, documents, owner?}` (`owner` = the mark `GET /drafts` gave, so another student who signed in on the same page cannot save the first one's words) | `POST .../drafts` |
| `GET /drafts/{did}` | `GET .../drafts/{did}` |
| `POST /drafts/{did}/restore` with `{revision, version}` | `POST .../drafts/{did}/restore` |
| `POST /drafts/{did}/delete` (empty body `{}`) | `POST .../drafts/{did}/delete` (empty body `{}`) |

Wire it up (the page side sets the widget to signed-in mode in script, because this proxy mode has no script attribute; the proxy-free mode of section 2b does, `data-vc-token-url`):

```js
const { createVcHostProxy, nodeHandler } = require("./vc-host-proxy.js");
const proxy = createVcHostProxy({
  vcBaseUrl: "https://VC_HOST",
  serverKey: () => process.env.VC_SERVER_KEY,            // vck_srv_..., read for each request so a rotation takes effect
  basePath: "/api/vc",
  allowedOrigins: ["https://www.acme.example"],          // your own page origins
  getSession: (req) => sessionFor(req.headers.cookie),   // your own session: { studentId, age?, guardianConsent? } or null
});
app.use("/api/vc", nodeHandler(proxy));                  // mount it before any body parser: it reads the request body itself
```

What the handler guarantees, and what stays yours:

- Who the student is comes only from `getSession`. A student id, tenant, key, cookie or header from the browser is never forwarded; the upstream request is built from nothing, with an allow-list of fields.
- The server key is never in a response, a log line or an error. If VC's answer would carry it, the browser gets a plain `502`. The browser's own `Authorization` or cookie never goes upstream.
- A request from another origin is refused with `403` before your session is even looked up, and a POST with no `Origin` is refused. There is no CORS: the handler answers only your own pages.
- The handler answers `404` for every path outside its `basePath`, so mount it on that path only (as `app.use("/api/vc", ...)` above) and never on the whole site. A framework that strips the mount path from `req.url` (Express and Connect do) keeps the full path in `req.originalUrl`; `nodeHandler` reads that one when it is there.
- A `studentId` is accepted only if it starts with a letter or digit and holds only letters, digits, dot, underscore and hyphen, up to 128 characters (VC's own rule). An id with an at-sign, a plus, a colon or any other character is refused with `401`; map your own ids to this form before you return them from `getSession`.
- A GET with no `Origin` header is served (browsers leave it out on some same-site requests), so a page on another site could make the student's browser send one and spend the student's rate limit, even though it cannot read the answer. Set your session cookie to `SameSite=Lax` or stricter.
- Bodies over 64 KiB get `413`; a non-JSON POST gets `415`; a malformed or over-long field gets `400`. Any failure on the way to VC (network, timeout, redirect, non-JSON, oversize) is one plain `502`.
- If VC answers `401`, your server key is wrong or revoked: the browser sees a plain `502` (not "please sign in") and the handler logs the fixed event `vc_key_rejected`. Log lines hold only an event, a route id and status numbers, never a student, thread, text, cookie or key.
- The list and profile routes answer `403 consent_required` for a student VC treats as a minor without consent; the handler passes VC's answer through unchanged, with `Retry-After` for a `429`.

Age and consent: if `getSession` returns no `age` and no `guardianConsent`, the widget is degraded. VC then treats the student as a minor and answers `403 consent_required` on past chats, memory and decisions (create, open and turns still work, with the fixed minor behaviour). Send `age` (whole years) and `guardianConsent: true` only when you hold them. The age must come from your own verified record of the student, never from a field or value the student or the browser can edit, or a student could declare themselves an adult.

### 2b. Signed-in mode without a proxy: the token route (`data-vc-token-url`)

Section 2a puts a proxy on your site that holds the server key. This mode needs no proxy. Your site gives the logged-in student's browser a short-lived signed token, and the chat window talks to VC directly with it. A script tag turns it on:

```html
<script src="https://VC_HOST/widget/vc-widget.v1.js" data-vc-token-url="/student/vc-token" defer></script>
```

Add `data-vc-api="https://VC_HOST"` if the script is not loaded from the VC address, and `data-vc-voice="on"` for voice. `data-vc-token-url` is a path on your site starting with one `/` (use this form), or a full `https://` address. This mode carries a bearer token and your cookies, so the VC address and an absolute token address must be `https://`; plain `http://` is accepted only for `localhost`, `127.0.0.1` and `[::1]`, for testing on one machine. If `data-vc-proxy` is also set, the proxy wins and the token address is ignored (one console warning). If `data-vc-key` is also set, the token mode wins and the key is dropped. `data-vc-voice-proxy` is ignored in this mode. A token address or VC address that is not valid (including a plain `http://` one) logs a `vc-widget:` error in the browser console and shows no window at all on a script tag. Only a manual mount that ignores `cfg.ok` (see the README) gets a window: it shows no greeting and no error text, its input and Send are disabled, and it sends nothing; it never falls back to the anonymous chat.

An absolute token address on another origin also needs your route to allow cross-origin requests with credentials and a session cookie that the browser sends cross-site. The two sample patches below do neither, so use a path on your own site.

Why it works this way, in steps:

1. Your site already knows who is logged in. So your site, not VC and not the browser, decides who the student is: it signs a token that says "this is student X". (Reason: a student id typed or sent by the browser cannot be trusted.)
2. The page asks your route for a token with its normal session cookie. The token is kept in the page's memory only: no cookie, no localStorage, no URL. (Reason: nothing stays behind on the student's device.)
3. The window then calls VC itself with `Authorization: Bearer <token>`. It never sends your cookies to VC. (Reason: VC never sees your session.)
4. VC checks the signature against the public key you registered, the lifetime, the issuer and audience, and that the page's own address is on your partner record. Only then does it answer for that one student.
5. When under 60 seconds of life remain, the window asks your route again. A route that gives no answer within 15 seconds counts as unavailable, and the window asks again on its next call. If that refresh fails for any reason other than "signed out" (an error, no network, no answer) and the current token has not yet expired, the window keeps using the current token until it expires. If VC answers `401` the window asks your route once more and retries that call once; a second `401` is shown as the error.
6. What the student sees when your route says nobody is logged in (`401` or `403`): when this happens while the student sends a chat turn, the window shows "Please sign in again. Your question is kept for Retry."; when it happens as the page loads, the student sees "Could not load your chats. Please refresh or start a new chat." (The same text shows if the route or VC fails at load for any other reason.)
7. MUST: when the student signs out, and when a different student signs in without the page being reloaded, your site must remove the chat window (the `[data-vc-widget]` element) from the page or reload the page. (Reason: the window learns that the login changed only when it next asks your route, which is only when under 60 seconds of its token's life remain. Until then it keeps using the previous student's token: with the sample's 600 second lifetime that is up to about 9 minutes, and the next student's questions would be stored under the previous student.)

#### What your route returns

`POST <your token route>`, with your session cookie, no body. Answer `200`, `Cache-Control: no-store`, JSON:

```json
{ "token": "<signed token>", "expiresAt": "2026-11-25T10:10:00.000Z", "studentId": "stu-42" }
```

`expiresAt` is an ISO time in the future. `studentId` must match the token's `studentId` claim and must start with a letter or digit and hold only letters, digits, dot, underscore and hyphen, up to 128 characters (VC's own rule). If it changes between two answers for one page, the window treats the student as signed out. Answer `401` when nobody is logged in. Do not redirect (the window refuses redirects). Answer within 15 seconds: the window gives up on a route that is slower. Check the page's `Origin` header on this route like any other state-changing route of yours.

#### The token

A JWT signed with RS256 (RSA key of 2048 bits or more) or ES256 (P-256 key). VC picks the algorithm from the registered key, never from the token. The header carries `kid`, the id of the key you registered.

| Claim | Value |
|---|---|
| `iss` | The issuer you registered with the first key. |
| `aud` | The audience you registered with the first key. |
| `tenant` | Your partner id, exactly. |
| `studentId` | Your id for the student (the rule above). |
| `role` | `"student"`. |
| `age` | Optional, a number, whole years, from your own verified record. If you send neither `age` nor `isMinor: false`, VC treats the student as a minor (the same as the degraded case in section 2a). |
| `isMinor` | Optional. `true` always means a minor. `false` states an adult, unless `age` is a number under 18, which still counts as a minor. Set it only from your own verified record. |
| `guardianConsent` | `true` only when your own record shows consent; otherwise `false`. Only the boolean `true` counts; any other value is read as `false`. |
| `iat`, `exp` | Issue and expiry in seconds. `exp - iat` must be 900 or less. Use 600. |
| `jti` | A new random id for each token. |

What the code enforces, so you can check your own side:

- All of `exp`, `iat`, `iss`, `aud` and `jti` are required. VC refuses a token missing any of them, with a longer life, or signed by a key it does not hold.
- Your site's clock must be right (use NTP). VC allows 30 seconds of difference: a token whose `iat` is more than 30 seconds in the future is refused, and an expired token is refused 30 seconds after `exp`.
- The `kid` is 1 to 64 characters: letters, digits, dot, dash and underscore. The issuer and the audience are each 1 to 200 characters with no space and no control character.
- The partner is chosen from the `tenant` claim. Once a partner has a token key, a token that names that partner is checked only against that partner's own keys, never against any other way of signing in, and the `tenant` claim must be that partner's id.
- The partner's address list (the page addresses on its record) is a browser rule, not a lock on the token. A call that carries an `Origin` header from an address that is not on the list is refused with `401`; a call with no `Origin` header (a script, not a browser) is served. So treat the token like a password for as long as it lives. A server key never gets browser access.
- VC keeps keys and records for up to 60 seconds, so a change takes up to a minute to apply.

#### Registering the key (Vidysea ops)

1. Make a key pair on your server side and keep the private half secret. For ES256: `openssl ecparam -name prime256v1 -genkey -noout -out vc-token-private.pem` then `openssl ec -in vc-token-private.pem -pubout -out vc-token-public.pem`. For RS256: `openssl genrsa -out vc-token-private.pem 2048` then `openssl rsa -in vc-token-private.pem -pubout -out vc-token-public.pem`. (Reason: VC holds only the public half, so a leak at VC cannot mint tokens.)
2. Send the public file and your chosen `kid`, issuer and audience to Vidysea ops. The private file never leaves your side.
3. Ops registers it on the VC server (see section 4): `pnpm -C apps/api partner token-key add acme --kid acme-2026-11 --pem-file vc-token-public.pem --issuer https://www.acme.example --audience vc-acme`. The first key needs the issuer and audience; a second key reuses them. A partner holds at most 2 keys.
4. Your page addresses must be on the partner record, because VC refuses a browser call from any other address (reason: this keeps a stolen token from being used from a page you did not list). They are set when the partner is added (`partner add ... --origin https://www.acme.example`). For a partner that already exists there is no `partner` command for it: a Vidysea admin changes the list in the admin console, which sends `PATCH /admin/api/sites/<partner id>` with a body such as `{"origins": ["https://www.acme.example", "https://app.acme.example"]}`. The list you send replaces the whole old list, so send every address you want to keep as well as the new one. An address is `https://host` with an optional port (plain `http://` only for `localhost` and `127.0.0.1`), with no path and no wildcard. This is the `sites.update` action of `apps/api/src/admin-routes.ts` and needs the admin role.
5. Ship your token route (the patches below) and the script tag.

Rotating with no downtime, in steps:

1. Add the new key B with `token-key add` and a new `--kid`. (Reason: at most 2 keys can be registered at a time, so the old key A stays.)
2. Wait 60 seconds, then switch your route to sign with B. (Reason: VC keeps its key list for up to 60 seconds, so before that a token signed with B can still be refused.)
3. Wait the token lifetime plus 30 seconds of clock tolerance plus 60 seconds of cache: 17 minutes for the 900 second maximum, 12 minutes for the sample's 600 seconds. (Reason: tokens signed with A are still alive for that long, and they stop working the moment A is removed.)
4. Remove A: `partner token-key remove acme --kid <old kid>`.

`partner token-key list acme` prints the issuer, audience and kids and never the key text.

#### If the window says "Please sign in again" or "Could not load your chats"

These can look like a login problem when the cause is a setting. Check in this order:

1. Is the page's own address (scheme, host and port, exactly) on the partner's address list? (`pnpm -C apps/api partner list` shows it as `origins`.) If it is missing, VC sends no cross-origin access header: a valid token from an address that is not on its own partner's list gets a `401` without it, and an address that no active partner lists never gets it. So the browser hides the answer and reports a failed request (the browser console and Network tab show a blocked cross-origin call). The window does not see a `401`, does not retry, and shows "Could not get a reply" on a chat turn and "Could not load your chats" at load. Fix this first.
2. Is the token acceptable to VC? When VC refuses the token itself (wrong `iss`, `aud` or `tenant`, a `kid` that is not registered, a lifetime over 900 seconds, a bad signature, an expired token or a wrong clock, see the list above) and the page's address is on some partner's list, the window sees the `401`, gets a fresh token, retries once, and shows "Please sign in again" on a chat turn or "Could not load your chats" at load.
3. Does your token route answer `401` or `403` only when nobody is logged in, `200` with the right shape otherwise, and within 15 seconds?
4. Are the VC address and an absolute token address `https://` (or `localhost`)? Otherwise there is no window at all, only a console error.
5. Does the token say `role: "student"`? VC answers any other role with `403 forbidden`. VC adds the cross-origin access header only to a `401`, so the browser hides this `403` and the window shows "Could not get a reply" on a chat turn and "Could not load your chats" at load. (A `401` or `403` from your own token route is different: that means "signed out", see step 6 of "Why it works this way".)
6. Is the student a minor without `guardianConsent: true`? VC then answers the list, profile and decision routes with `403 consent_required`. The window shows one note in the memory box, "Your past chats and saved memory need a parent or guardian's consent on this site. Until your parent or guardian gives consent here, I can't answer your questions.", with no "refresh" advice and no memory cards. The student cannot get real answers: VC answers an ordinary question with its fixed "a parent or guardian needs to give consent first" message (a crisis text still gets the vetted crisis answer), and the first Send only starts a new chat to show that reply. (Older widget versions showed "Could not load your chats" for this case, and their Send did nothing.) The fix is on your side: return the student's verified `age`, or `guardianConsent: true`, from `getSession` or your token route.
7. Is the token 4096 characters or shorter? VC accepts up to 8192, but the window refuses a longer token from your route as a wrong answer and shows "Could not get a reply" on a turn or "Could not load your chats" at load. A normal RS256 or ES256 token is well under 2000 characters.

#### If your login is not a cookie

The script-tag window asks your token route with your site's cookies only. If your site keeps the student's login as a bearer header in browser storage, the route cannot see it that way. Load the script with `data-vc-manual="true"`, then mount from your own code (the README, section "Signed-in mode", shows the pattern): `cfg = VCWidget.parseConfig({ vcTokenUrl: "/student/vc-token" }, <the script's src>)`, then `cfg.authenticated = { getHeaders: async () => ({ Authorization: "Bearer " + yourLoginToken }) }`, then `VCWidget.mount(cfg, document)`. `getHeaders` is called before each request to your token route and its headers go to that route only, never to VC.

#### Patch for the Vidysea backend (Python, FastAPI, python-jose)

Names marked "adapt" are placeholders: replace them with your own session and student helpers. Do not read the VC server key or the demo flag here; this route needs neither.

```python
# routes/vc_token.py   (add to the student router)
import os, time, uuid
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from jose import jwt

router = APIRouter()

def _age_in_years(dob: date) -> int:
    t = date.today()
    return t.year - dob.year - ((t.month, t.day) < (dob.month, dob.day))

@router.post("/student/ai-counsellor/vc-token")
async def vc_token(request: Request, response: Response, student=Depends(current_student)):  # adapt: your own logged-in student dependency (401 when nobody is logged in)
    if request.headers.get("origin") != os.environ["VC_PAGE_ORIGIN"]:   # your own page origin, e.g. https://www.acme.example
        raise HTTPException(status_code=403)
    now = int(time.time())
    claims = {
        "iss": os.environ["VC_TOKEN_ISSUER"],
        "aud": os.environ["VC_TOKEN_AUDIENCE"],
        "tenant": os.environ["VC_PARTNER_ID"],
        "studentId": str(student.id),            # adapt: must follow the id rule above
        "role": "student",
        "guardianConsent": False,                # this site sends false
        "iat": now,
        "exp": now + 600,
        "jti": uuid.uuid4().hex,
    }
    if student.date_of_birth:                    # adapt: your verified record, never a value the student typed this session
        claims["age"] = _age_in_years(student.date_of_birth)
    token = jwt.encode(claims, os.environ["VC_TOKEN_SIGNING_KEY"], algorithm="ES256",   # RS256 if you registered an RSA key
                       headers={"kid": os.environ["VC_TOKEN_KID"]})
    response.headers["Cache-Control"] = "no-store"
    return {"token": token, "expiresAt": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(now + 600)), "studentId": str(student.id)}
```

Settings: `VC_TOKEN_SIGNING_KEY` (the private key PEM), `VC_TOKEN_KID`, `VC_PARTNER_ID`, `VC_TOKEN_ISSUER`, `VC_TOKEN_AUDIENCE`, `VC_PAGE_ORIGIN`. Page tag: `data-vc-token-url="/student/ai-counsellor/vc-token"`.

#### Patch for the Pathlynks backend (Node, Express, jsonwebtoken)

```js
// routes/vcToken.js   (mount behind your normal login check)
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");

router.post("/ai/vc-token", verifyToken, async (req, res) => {          // adapt: verifyToken is your own login middleware (401 when nobody is logged in)
  if (req.get("origin") !== process.env.VC_PAGE_ORIGIN) return res.sendStatus(403);
  const student = await loadStudent(req.user.id);                        // adapt: your own record of the logged-in student
  if (!student) return res.sendStatus(401);
  const claims = {
    tenant: process.env.VC_PARTNER_ID,
    studentId: String(student.id),                                       // adapt: must follow the id rule above
    role: "student",
    guardianConsent: student.guardianConsentOnRecord === true,           // true only when this site's own record shows consent
  };
  if (Number.isInteger(student.ageYears)) claims.age = student.ageYears; // adapt: from your verified record
  const token = jwt.sign(claims, process.env.VC_TOKEN_SIGNING_KEY, {
    algorithm: "RS256",                                                  // ES256 if you registered a P-256 key
    keyid: process.env.VC_TOKEN_KID,
    issuer: process.env.VC_TOKEN_ISSUER,
    audience: process.env.VC_TOKEN_AUDIENCE,
    expiresIn: 600,
    jwtid: crypto.randomUUID(),
  });                                                                    // iat is added by the library
  const { exp } = jwt.decode(token);
  res.set("Cache-Control", "no-store");
  res.json({ token, expiresAt: new Date(exp * 1000).toISOString(), studentId: claims.studentId });
});
```

Settings are the same six names as above. Page tag: `data-vc-token-url="/api/pathlynks-quest/ai/vc-token"` (use the path your router is mounted on).

What stays yours: who is logged in, the student id, and the `age` and `guardianConsent` values. VC trusts what a correctly signed token says, so sign them only from your own verified records. The consent rules themselves are not set here.

## 3. curl

Page key (anonymous; `Origin` is what a browser sends, and is checked when present):

```sh
curl -sS https://VC_HOST/v1/public/chat/turns \
  -H "X-VC-Key: vck_pub_acme_..." -H "Origin: https://www.acme.example" \
  -H "Content-Type: application/json" -d '{"text":"What can I study after 12th with maths?"}'
```

Server key (one of your students; start a thread, then send turns):

```sh
H=(-H "Authorization: Bearer vck_srv_acme_..." -H "X-VC-Student-Id: stu-42" -H "X-VC-Student-Age: 17" -H "X-VC-Guardian-Consent: true" -H "Content-Type: application/json")
curl -sS -X POST "${H[@]}" https://VC_HOST/v1/students/stu-42/chat/threads                       # {"threadId":"..."}
curl -sS -X POST "${H[@]}" https://VC_HOST/v1/students/stu-42/chat/threads/THREAD_ID/turns -d '{"text":"Which colleges suit me?"}'
```

The answer carries `state`, `message`, `claims` (each `verified`, `attributed` or `unverified`) and `sources`. Other student routes: `GET .../chat/threads/{threadId}`, `GET .../chat/profile`, `POST .../chat/profile/facts/{factId}/decision`. Voice (a signed-in student): `POST .../chat/threads/{threadId}/voice/sessions` with an empty body returns `{token, wsUrl, expiresAt}` for that student's own thread; a refusal keeps VC status (`404` for another student's thread, `403`, `429` with `Retry-After`). The host route `POST /voice/session` of section 2a wraps it for the widget.

## 4. Add, rotate, revoke (Vidysea ops, on the VC server)

```sh
pnpm -C apps/api partner add "Acme" --id acme --origin https://www.acme.example   # prints page key and server key once
pnpm -C apps/api partner rotate acme --scope pub     # new page key; --scope srv for the server key; the other key is unchanged
pnpm -C apps/api partner revoke acme                 # both keys stop working
pnpm -C apps/api partner list                        # status and key prefixes, never a key
pnpm -C apps/api partner token-key add acme --kid acme-2026-11 --pem-file vc-token-public.pem --issuer https://www.acme.example --audience vc-acme   # section 2b; at most 2 keys
pnpm -C apps/api partner token-key remove acme --kid acme-2026-11   # stops working within 60 s
pnpm -C apps/api partner token-key list acme         # issuer, audience, kids; never the key text
```

A partner id is lower-case letters, digits and hyphens (2 to 32). It is also the tenant id of everything your server key reaches, so `add` refuses an id that is, or looks like, an existing tenant: `sandbox`, `admin`, `system`, `root`, `default` or `internal` alone or followed by a separator and suffix (`sandbox-1`, `admin_2`), any tenant id listed in `VC_RESERVED_TENANT_IDS` (list every `tenant` your student JWTs carry; **an empty list protects only the built-in names and the repo's own tenants**, and `add` and `list` warn on stderr when it is empty), and the repo's own demo and evaluation tenants. The running server applies the same rule to every key, so an older partner record with such an id gets the plain `401` too, and `rotate` on such a partner refuses without minting a key (`revoke` still works). Run `pnpm -C apps/api partner list --check` before deploying a new list: it marks each partner whose id is now reserved and exits 1 if any active partner is flagged. A listed tenant matches by its exact id only (only the built-in names have a suffix family), so listing `pathlynks` does not refuse a partner `pathlynks-2`, which reaches only its own tenant `pathlynks-2`.

If a partner's own id is also a real JWT tenant (for example `pathlynks`), the operator binds it explicitly with `VC_PARTNER_OWN_TENANTS=pathlynks:pathlynks`: that exact partner is then not blocked by the list. A partner key reaches only the tenant named by its own id, so the two halves must be equal; any other partner whose id equals or looks like that tenant is still refused, and the built-in names, the repo's tenants and the sandbox tenant can never be bound.

Only a hash is stored, so a lost key cannot be shown again: rotate it. A rotate or revoke reaches a running server within 60 seconds. If two rotates of the same key overlap, only the first takes effect: the other fails with "rotated concurrently, run again" and prints no key. Any other unexpected CLI failure prints only the error class and code, never the driver's message (it can quote the connection string). Origins are `https://host[:port]` (or `http://localhost[:port]`); no path and no wildcard.

## 5. Limits and errors

| Route | Limit (per minute) | Over the limit |
|---|---|---|
| Public turn (page key) | 10 per partner and client | `429` with `Retry-After` seconds |
| Student routes (server key): messages, a new chat, opening a chat, a memory decision | 30 per partner's student | `429` with `Retry-After` seconds |
| Student routes (server key): reading the chat list and the saved details | 30 per partner's student, counted apart from the row above | `429` with `Retry-After` seconds |

### Anonymous voice caps

The page key's voice session is capped per visitor (`maxActivePerClient`, default 2) and per partner (`maxActivePerPartner`, default 50) in the API's voice configuration. At capacity the session request answers `429 {"error":"voice_busy"}` with `Retry-After`: busy, try again shortly, and the widget says so. Set `0` to turn anonymous voice off for that visitor or partner: the session request then answers `403 {"error":"voice_unavailable"}` (no `Retry-After`, it is not transient) and the widget tells the visitor that voice is not available here and to type. A negative or invalid value falls back to the default; it never switches the cap off.

Bodies over 64 KiB get `413`. `400` is a malformed body or student header, `404` an unknown thread or a student that is not yours, `409` a turn still in progress or a student under erasure, `503` a temporary store failure (retry). Always wait the `Retry-After` and retry; do not loop.

## 6. Crisis behaviour

If a message shows signs of crisis, VC does not run a normal answer: it returns state `escalated` with the fixed crisis message, which names Tele-MANAS 14416 (also 1800-891-4416) and says to call 112 in immediate danger. A crisis message is never rate limited on the public route. The widget shows it as a crisis block and always shows "14416 / 112" in its footer. If you build your own UI, show the `message` of an `escalated` or `concern` turn unchanged and keep a 14416 / 112 footer on every screen.

## Never

- Never put the server key in a browser, a mobile app, a public repo or a log. If it leaks, rotate it at once.
- Never send student data in the page-key (anonymous) call; it is for generic questions and stores nothing.
- Never trust a browser for the student id or age: your backend sets them from your own session.

## Vidysea handover received — 2026-10-27

Source: https://docs.google.com/document/d/1oZU5yV8N_4qOXlObQ9ZKhd22du7V-K1w/edit . Connection values below are non-secret metadata; passwords and database URIs are deliberately absent. This is an integration inventory, not a claim that Vidysea is connected or deployed.

| Existing component | Production source | Verified reuse point |
|---|---|---|
| Gateway backend | `vidysea-admin/vidysea-main-service-backend`, branch `prod` | Python/FastAPI + SQLAlchemy; existing authentication, users, student shortlist and conversation routes. `app/models/user.py` defines users/user_sessions/user_preferences; use server-verified ownership. |
| AI/ML engine | `vidysea-admin/furtherstudies-aiml-engine`, branch `prod` | Existing Python service; `dbfunc.py` uses MongoDB, `main.py` provides `/health`, existing university/programme and compare APIs should be reused after their contracts are mapped. |
| Student UI | `vidysea-admin/vidysea-user-frontend`, branch `prod` | Next16/React19; existing course/university compare, shortlisted-programme and auth flows. This is the future host for the existing central widget/API, not another counsellor implementation. |
| Admin UI | `vidysea-admin/vidysea-admin-frontend`, branch `prod` | Next16/React19; keep this platform admin separate from VC's existing control console. |
| Sanity CMS | user frontend `prod/src/sanity` | Integration source provided; standalone Studio repository/branch are still placeholders in the handover. |

Gateway Postgres: host `vidysea-prod-ecs.clk264aaira9.ap-south-1.rds.amazonaws.com`, port5432, database `vidyseaprodecs`, SSL enabled. AI/ML Mongo database: `Vanced_new`. AI/ML deployment names for gateway credentials are `PROD_NEW_GATEWAY_DB_HOST`, `PROD_NEW_GATEWAY_DB_USER`, `PROD_NEW_GATEWAY_DB_PASSWORD`, `PROD_NEW_GATEWAY_DB_NAME`. These describe another service's environment; do not replace VC's own `MONGODB_URL`/`virtual_counsellor` database with the Vidysea application database.

Pre-S12 runtime limits to preserve: `config/sources.json` was a single-site bootstrap; its Postgres credential refs are Pathlynks-bound and its student-data adapter explicitly targets `pathlynks-db`. Adding Vidysea records under the Pathlynks site, relabelling its password as a Pathlynks credential, or supplying an API key alone would not create a correct personalized Vidysea connection. Admin already supports per-site source records and encrypted credentials. Reuse those surfaces; prepare the explicit Vidysea ownership/schema/API mapping before enabling personal reads. No Vidysea production data was queried or changed in this inventory pass.

The supplied Virtual Counsellor tab `t.bo52uq822dd2` is a Living Knowledge Base task/architecture snapshot. It names the existing `D:/KnowledgeBase` and `POST /ask`; it supplies no deployed KB base URL or integration key. Keep the existing VC KB client and request contract; do not treat historical task PASS labels in that document as current live-connection evidence.

### S12 isolated local adapter contract

The version1 bootstrap now carries paired optional `siteId` / `platform` on each source. Legacy records without both retain the top-level site and Pathlynks meaning. Explicit Vidysea records use platform `vidysea`; credential names are `VIDYSEA_DB_*` only. Runtime callers must resolve the authenticated tenant to exactly one enabled Postgres source, then bind kind, exact site, source id, destination and ref against the trusted bootstrap before any environment lookup. Unknown tenants, ambiguous sources and disabled sources have no default personal adapter. Mutable Admin source destination/platform/site changes must reject or clear and re-provision encrypted credentials; a secret cannot silently travel with a retargeted source. Root owns that store/Admin and text/voice integration.

The Vidysea seed is disabled and its role `UNPROVISIONED_READONLY_ROLE` is an explicit placeholder, not a discovered database user. The team must supply a readonly role, password and official CA configuration before enabling it. This changes no production configuration and initiates no connection. The nonsecret host/database match the handover above; no deployment or live schema parity is claimed.

The existing `@vc/mcp-pathlynks` barrel exports `createVidyseaPort` with native labelled profile, shortlisted programmes and saved AI profile classifications. Each SELECT joins active/nondisabled users through `students.id = users.id`, excludes deleted students/shortlist rows, binds the verified student UUID as `$1`, and caps output before materialization (profile/classification1, shortlist51 to detect a50-row truncation; preference arrays20 bounded string excerpts). Stored shortlist decisions are labelled `stored_student_decision`, not asserted to be the latest UI round. Assessment classifications are not psychometric completion or career ranking. Comparison selection is explicitly unavailable because the proven selection store is browser-local. No shortlist GET/self-healing endpoint, other Mongo database, raw assessment JSON or contact/document columns are used.

The shared SQL runner retains TLS verification, bounded connection/query deadlines, SELECT-only fixed read models, read-only sessions and fail-closed write-privilege checks. Vidysea never inherits `PATHLYNKS_ALLOW_PRIVILEGED_ROLE`. Existing Pathlynks SQL/table joins and its explicitly approved G1 behavior are preserved.

### S13 release configuration — preparation, not deployment approval

Pathlynks's production workflow targets `pathlynks.vidysea.com` from `production_frontend`; pushing that branch triggers deployment. Both local Vidysea `prod` buildspecs name UAT ECR repositories, so DevOps must resolve the actual CodePipeline/ECS service and immutable image digest before rollout. The central VC API/Admin origin remains unresolved: `VC_HOST` and `vc.example.org` are placeholders. The two `/autotesting` links resolve to AutoTester sign-in and do not identify a VC endpoint.

The two host backends authenticate their existing user, derive student/eligibility server-side, and forward the per-site server key. Pathlynks uses `VC_QUEST_ENABLED`, `VC_BASE_URL`, `VC_PARTNER_SERVER_KEY`; Vidysea uses `VC_STUDENT_CENTRAL_ENABLED`, `VC_BASE_URL`, `VC_PARTNER_SERVER_KEY`. Provision each site independently; a page key alone is anonymous access. Keep central VC persistence in `virtual_counsellor`, and use provisioned read-only roles and verified CA certificates for both host Postgres sources. Consent/test identities remain team-provisioned.

Build the host images with public asset settings, not runtime-only environment injection:

- Pathlynks: repository variable/build argument `NEXT_PUBLIC_VC_WIDGET_BASE_URL=https://<confirmed-vc-origin>/widget/releases/<reviewed-40-character-commit>`.
- Vidysea: CodeBuild variable/build argument `NEXT_PUBLIC_VC_WIDGET_SCRIPT_URL=https://<confirmed-vc-origin>/widget/releases/<reviewed-40-character-commit>/vc-widget.v1.js`.
- The `/widget/releases/<40-hex>/...` form exists only on the Ubuntu and nginx runbook (`docs/DEVOPS-HANDOVER.md`, Part B). On Cloud Run the VC API does not serve it (it answers `404`). There, set `NEXT_PUBLIC_VC_WIDGET_SCRIPT_URL=https://<vc-origin>/widget/vc-widget.v1.js` and `NEXT_PUBLIC_VC_WIDGET_BASE_URL=https://<vc-origin>/widget` (the `/widget` folder of the VC address; the three script files are in it). The next bullet applies only to the Ubuntu and nginx plan.
- Place the reviewed `apps/widget/src/vc-widget.js` in that release directory as `vc-widget.js` and `vc-widget.v1.js`, and reviewed `voice.js` as `vc-widget-voice.v1.js`. These are deployment artifacts from the same source revision. Record their SHA256 values; never overwrite a released directory. The voice loader resolves beside its widget. Existing immutable v1 URLs must not be reused for changed bytes.
- Vidysea's built headers allow that configured script origin and microphone permission on `/student/*`; other routes retain their existing microphone denial. Verify the final CDN/reverse-proxy headers too.

Voice requires explicit `VC_VOICE_MODEL` plus the existing provider/WS/crisis settings in `.env.example`. The paid allowance is exhausted. No new model fallback, paid probe or production enablement is authorized by these instructions. A separate reviewed, bounded synthetic probe must prove the exact question, authoritative finalized speech, and scoped DB readback; generated acknowledgement alone proves none of them. The optional transcription `finished` flag is documented by the SDK, but runtime emission still needs verification for the configured model.

Deploy only after independent acceptance and explicit approval. Record reviewed and pushed SHAs for central VC and both host repos, resulting image digests, actual origins and asset hashes. Verify API health/auth and Admin roles; then both actual signed-in pages: personalized source-backed answer, memory confirm/reject/correct/forget, history/new session, Chat/Voice controls, move/resize/input focus, microphone permission/reconnect, logout and account/tenant isolation. Keep fixture, real-provider and live-data evidence distinct. Rollback restores the previous central/host image digests and their prior asset directory/settings together; it does not roll back or copy student databases. An older runtime that cannot interpret S13 publication metadata is not a safe storage rollback target.
