# Intent — widget-extras (DRAFT, 2026-11-22)

**Originator:** Umesh (chat, 2026-11-22: widget items T-068 left open that need no new owner decision) · **Date:** 2026-11-22 · **Status:** draft for the plan gate. No product code exists for this feature. Task: T-073.

Sources: `TASKS.md` T-073 (this unit), T-068 (the layout this builds on) and T-064 (chips, not here); `qa/manifests/widget-stitch-layout.md`; `qa/contracts/partner-chatbot.md` (W1, W2, V3, I1 to I4, read only); the widget file `apps/widget/src/vc-widget.js` (v1.2.0) read at `9256b85a`, the head of this worktree; `apps/api/src/chat.ts:728` and `apps/api/src/openapi.ts:484-485` for the profile response.

Audience: `external-ui [ASSUMPTION: maker]`. The project docs on this base do not state an audience for the widget. They name its users as a "Pathlynks student (logged in)" and a "Vidysea website visitor (anonymous)" (`docs/features/partner-chatbot/intent.md`, `docs/features/vc-admin-control/intent.md`). The branch `wave/sounding-board` records `external-ui` for students on the widget (its gate Q1); that branch is not merged here, so it is not relied on.

## Problem
T-068 (widget v1.2.0) built the card layout on what the widget already does. Three things it left open need no new owner decision, no API change and no new file:

1. **The "What I remember" sheet is a list only.** The profile response already carries the student's facts. A student cannot see at a glance that VC holds a set of facts about them, and which. A small picture of the facts around the student would show it. Nothing draws it today.
2. **The widget has one look.** Every colour is a hard-coded value inside `css()` (`apps/widget/src/vc-widget.js:327-428`: 85 hex values and 7 `rgba` values). A partner whose page is dark gets a light panel, and a student on a phone in dark mode gets a bright panel at night.
3. **The widget is always a floating window.** A partner who wants chat as the whole page (a "chat" route, or a phone home-screen app) cannot have it. The pop-out button opens `/vc-popout`, which nothing in this repo serves (a search of `apps/api`, `apps/web`, `packages` and `infra` finds no match).

What is true in the code today (read at `9256b85a`):
- `mount()` is at `vc-widget.js:450`, `parseConfig` at `:62`, `refreshProfile` at `:781`, the pop-out click handler at `:1086-1089`. `popUrl` is `null` when signed in (`:467`).
- The profile response is `memory.{items,nodes,edges}`: a star from the student to each fact (`apps/api/src/chat.ts:728`; `MemoryGraph` at `apps/api/src/openapi.ts:485`). The widget reads only `items` (`refreshProfile`, `:799-840`). It follows `nextCursor` for up to 5 more pages and shows at most 100 items (`:786-791`, `:803`).
- A signed-in widget is reachable only when the host page mounts it itself with the `authenticated` option and a proxy to the student routes. No data attribute sets it. No such proxy exists in this repo (the host proxy reference is T-071). So the memory picture can be proved on fixtures only; it is not verified against the real API.
- Voice (`apps/widget/src/voice.js`) holds no colour or style of its own (a search of the file for `color`, `style` and `css` finds nothing). The theme needs no hook there.

## Proposed outcomes
Each is written so that it can be observed in a page or a test.

- **O1: a picture of what VC remembers.** A signed-in student who opens "What I remember" sees, above the list, a small picture: "You" in the middle and one node for each remembered fact, joined by a line. It is drawn only from the `items` the widget already holds.
- **O2: nothing invented.** The picture shows no count, score, rank or label that the profile response does not carry. With no items, nothing is drawn. An anonymous visitor never sees it.
- **O3: dark theme, opt-in.** `data-vc-theme="dark"` gives a dark panel. Every text sits on its background at 4.5:1 or better.
- **O4: follow the system, opt-in.** `data-vc-theme="auto"` follows the visitor's operating-system setting, live, with nothing stored.
- **O5: light stays exactly as it is.** With no option, or `light`, every colour is the one v1.2.0 draws today, also when the visitor's system is set to dark.
- **O6: page layout, opt-in.** `data-vc-layout="page"` makes the same widget fill the window. The panel is open, there is no bubble, and the helpline footer and the composer stay on screen.
- **O7: a bad option is harmless.** A value that is not one of the named ones falls back to the default (light, floating). The widget still starts.
- **O8: every existing rule holds** under every combination of the new options (see "The widget's rules").
- **O9: a way to see each.** The demo page gets a link to `demo.html?layout=page`, and query switches for the theme and for a signed-in view, so a person can look at each item in a browser.

## Affected users and systems

### User types
Two types are named for the widget in the project docs. Neither carries a persona-ladder row in `docs/intent.md` (that table lists counsellors and staff, not students), and no click-level persona has been confirmed for the widget by an owner answer. The flows in `spec.md` use these two and add nothing to them. If the owner wants named student personas for the widget, that is a new question.

**pathlynks-student (signed in)**
- Source: `docs/features/partner-chatbot/intent.md` and `docs/features/vc-admin-control/intent.md`, "Affected users" (decisions D-111 and D-113, ACTIVE): "chats in the bubble on Pathlynks; Pathlynks' backend vouches for the student; student-aware answers through proxy mode".
- Goal: talk to VC, and see and correct what VC remembers about them.
- Device, language, literacy, patience: not stated in the docs.

**vidysea-visitor (anonymous)**
- Source: the same two files: "chats in the bubble, with no login; general answers only".
- Goal: ask a question without signing in.
- Device, language, literacy, patience: not stated in the docs.

Not used: `sapna-expert`, `gaurav-pm`, `gaurav-bhaiya`, `jaipur-counsellor`, `school-counsellor`, `govt-teacher` and the four policy personas in `docs/intent.md`. They are counsellor, staff and market personas, not widget student types. The three student types of the sounding-board feature (`undecided-school`, `one-choice-abroad`, `hinglish-first`) are confirmed on `wave/sounding-board` for that feature only and are not merged here.

### Systems
- `apps/widget/src/vc-widget.js`: the one product file. Edited in place.
- `apps/widget/tests/` (`floater.test.js`, `config.test.js`, `request.test.js`): extended in place. `tests/stub-server.js` and `demo.html`: edited in place to give the demo a signed-in view and the new switches (a fixture and a demo, not product code).
- `apps/widget/README.md`, `apps/widget/package.json`: version and docs.
- Read, not touched: the profile response shape in `apps/api`.

## The widget's rules (every one still holds; the test that guards each is in `spec.md`, WX-20)
1. Text enters the page through `textContent` only. No HTML injection.
2. No `localStorage`, `sessionStorage`, IndexedDB or cookies.
3. Source links are `http` or `https` only. The source scan bans any URL literal in the file except the SVG namespace.
4. The 14416 / 112 helpline footer is always visible. A crisis reply stays a crisis block.
5. No external dependency. No font or stylesheet is fetched.
6. The widget shows only what the code can really do: no mock data, no invented figures.
7. The product name on screen is "Virtual Counsellor". The light-mode colours stay the live Vidysea and Pathlynks ones.

Contract anchors (read from `qa/contracts/partner-chatbot.md`, quoted, not edited):
- [W1] "It renders a floating bubble inside a shadow DOM", "It works at phone width (360 px) and on desktop, and supports the keyboard and screen readers (aria roles)", "It is configured with `data-vc-key`, `data-vc-api`, `data-vc-proxy`, `data-vc-title`, `data-vc-color` and `data-vc-voice`." The page layout changes the first line (no bubble in that layout) and the new options extend the third. The checker owns that wording; the proposed text is in `qa/feedback-inbox.md`.
- [W2] "The footer always shows 14416 / 112." "The conversation is kept in memory only. Nothing goes into `localStorage`."
- [V3] "A crisis turn shows the fixed crisis message and the helpline."
- [I1] "crisisGuard and the LK10 wording." [I2] "D-110: Tele-MANAS appears only on distress, and the footer always." [I3] the anonymous zero-persistence rule. [I4] grounding redaction. This unit changes nothing that [I1], [I3] or [I4] cover.

## Constraints
- No new file. Every change is an edit in place (`vc-widget.js`, its tests, `demo.html`, `stub-server.js`, `README.md`, `package.json`).
- No API change, no new route, no change under `apps/api/` or `packages/`.
- One product file with one owner, so the three items are built one after another (see `plan.md`).
- The widget is one script with no build step and no dependency (W1). The new picture is drawn with the SVG elements the widget already uses for its icons.
- The pop-out button's behaviour does not change.
- The version stays in major 1 (the hosted name `vc-widget.v1.js` does not change): 1.2.0 to 1.3.0.
- Synthetic data only in fixtures (B13). The demo's signed-in facts are made up.
- Real-browser checks run through the `playwright` package that resolves from the widget folder. A test that finds no browser must SKIP with its reason; it never passes without measuring.

## Non-goals
- Starter and follow-up chips (T-064, at its own plan gate).
- The 3-step bar, the report card and upload, "forget everything", on-device memory, shared public facts, the language pill.
- A landing page in the style of the design mock-up. The page layout is the same widget made large, not a new screen.
- Making the pop-out button work in key mode. A browser key is locked to the host's origin, so that needs an owner decision.
- A theme switch inside the widget (a button the student presses). The theme is chosen by the host page or by the system, and nothing is remembered.
- Locking the host page's own scroll behind the page layout.
- Translating the picture's words ("You" and the picture's description) into Hindi. The widget's labels are English today.
- Any change to what the API returns or to what the widget sends.

## Decisions taken (maker defaults, owner informed)
Fixed for this unit. The owner can change any of them; the second and the last two are marked as assumptions.

1. **The dark theme is opt-in.** The default stays `light`. A partner changes nothing and sees no difference.
2. **Dark values: `[ASSUMPTION: maker]`.** No brand source gives dark colours. The dark neutrals are chosen by a contrast rule (every text against its background at 4.5:1 or better, an input border at 3:1 or better, both checked by a test that computes the ratio), and the brand accents keep their hue: sky `#3cb2fb`, the gradient `#5b6bff` to `#8b5cf6`, gold `#eaaa43`, and the partner colour from `data-vc-color`. The owner can swap the values in one table (`spec.md`, WX-5).
3. **The memory picture draws only what the profile response holds.** It shows no count, score or label the response does not carry.
4. **No new file.** Every change is an edit in place.
5. **`auto` is a CSS media query only.** No JavaScript reads the system setting, so nothing is stored and nothing can be overridden by a stored choice.
6. **A bad option value falls back to the default** and `parseConfig` returns a warning that `init` logs once to the console. It does not stop the widget.
7. **In the page layout the Close button is hidden, Esc does not close, and the panel does not take keyboard focus when it opens.** There is no bubble to reopen a closed panel, and a keyboard focus on load would raise the keyboard on a phone. `[ASSUMPTION: maker]`.
8. **The pop-out button is left exactly as it is** in both layouts: shown when there is a site id and a usable origin, hidden otherwise, and the same `window.open` call.
9. **The picture draws at most 8 fact nodes**, in the order of the list. Beyond that it draws the first 8 and a one-line note that the list below has all of it, with no number. `[ASSUMPTION: maker]`.
10. **The picture is not drawn on a viewport 420 px high or less.** The list below holds the same facts, and the sheet needs the room. `[ASSUMPTION: maker]`.
11. **In the page layout a message bubble is at most 46 rem wide**, so a line stays readable on a wide screen. `[ASSUMPTION: maker]`.
12. **The demo gets a signed-in view** (`?auth=on`) served by new stub routes with made-up facts, so the picture can be looked at without the real API. Fixture only. `[ASSUMPTION: maker]`.

## Open questions
- [x] Dark values (answered: the maker's table in `spec.md` WX-5; the owner can swap it).
- [x] Page layout and the Close button (answered: hidden; decision 7).
- [x] Page layout and the pop-out button (answered: unchanged; decision 8).
- [x] How many nodes the picture draws (answered: 8; decision 9).
- [x] Picture on a short viewport (answered: not drawn at 420 px high or less; decision 10).
- [x] A signed-in demo view and stub routes (answered: yes, fixture only; decision 12).
- [x] Contract wording for the new options (answered: proposed to the checker in `qa/feedback-inbox.md`; the maker does not edit `qa/contracts/`).
- [ ] Should `auto` become the default later? PARKED: today's default is `light` by the owner's rule that the light look stays as it is. A change of default is a product call for the owner, with partner notice.
- [ ] The pop-out button in key mode. PARKED: a browser key is locked to the host's origin, so `/vc-popout` would need its own origin and key handling. Owner decision, out of this unit.
- [ ] A host proxy for the student routes. PARKED: not in this repo (T-071). Until a host site adds one, the memory picture is reachable only on fixtures and in a manual mount.
- [ ] Hindi words for the picture. PARKED: the widget has no language option; the language pill is a non-goal.
- [ ] An edge around the student's own bubble in dark mode. PARKED: with the default navy `#0a1e44` on the dark panel the bubble's edge is faint (1.06:1) though its text is 16:1. Left as the partner colour is given. The owner can ask for an edge when they see it.
