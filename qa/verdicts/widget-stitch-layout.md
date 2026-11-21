# Verdict: widget-stitch-layout (T-068)
Cycle checked: 0
Checker: one coordinator (no dual check). Code judged: 443cb6b6 on wave/widget-stitch-layout (base da97efbb; commits after 443cb6b6 touch only qa/, 0 non-qa files). Policy-Version: proportional-verification/2026-10-19.17. Checked 2026-11-22T02:06:13+05:30.

VERDICT: FAIL 443cb6b6

Check plan (tier M, shared rendering in one product file): own real-browser pass at 1280x800 and 360x640, anonymous and signed-in; hostile inputs; geometry at small heights against the base da97efbb; one falsification per changed criterion in a copy; the three test files plus the whole apps/widget folder. The stub API (apps/widget/tests/stub-server.js) is a fixture, not the real API; signed-in mode was mounted in-page with a fixture fetch. Evidence: qa/evidence/widget-stitch-layout-checker-c0-r2/ (screenshots, anon-main.json, signed-main.json, heights-new.json, heights-base.json, falsification.json). The older folder qa/evidence/widget-stitch-layout-checker-c0/ is from an aborted run and was not used.

## Criteria
- A1 MET. Anonymous: 0 sheet buttons, no sessions or memory element, no aria-controls. Signed-in: Past chats and What I remember appear before the mode toggle, open one at a time, aria-expanded follows. Keyboard Tab/Enter/Space operates both buttons and Confirm/Reject/Correct/Forget (posts seen: reject, correct, erase). Falsified: "if (auth) {" -> "if (true) {" before the sheet buttons, T-068 header test green -> red.
- A2 MET. First open shows one welcome card in the log, at desktop and 360. Falsified: the welcome class not added, green -> red.
- A3 MET. Answer card, claim rows, source chips, https-only links, unverified tag. Anonymous never gets "From your profile", even when the reply carries profileFactsUsed (real browser, both viewports); signed-in still does. A value over 200 characters ends with an ellipsis and a half emoji at the 200th unit is dropped (no lone surrogate in 5 long-value cases). Falsified: the lone-surrogate drop disabled, green -> red.
- A4 MET. The element named by aria-controls exists before the memory loads (also with the profile call held 1.5 s), after rebuild, and during and after a chat switch (held 1.5 s). Falsified: list not built at mount, green -> red.
- A5 MET. Typing indicator has words during a held reply. Tap targets at 360x640 and 1280x800: Close 44, new-window 44, text box 44, Send 44, mic 44; header overflow 0. Falsified: typing text blanked, green -> red.
- A6 NOT MET. The footer helpline (Tele-MANAS 14416 / Emergency 112) leaves the panel on a short viewport. Measured at width 360, anonymous, chat mode: the footer is 81.3 px tall and does not shrink while the conversation is held at 24 px. Its last line sits 22.7 px below the panel bottom at viewport height 320 and 2.7 px below at 340; it is fully inside only from height 345 upward (the footer box itself is still 5.7 px out at 345). The base da97efbb at the same sizes keeps the footer inside from 320 upward (1.4 px out at 300 only), with a smaller footer (50 px, one line). Same in voice mode and with a long title (heights-new.json). Contract [W2] says "The footer always shows 14416 / 112" and [I2] says "the footer always" (qa/contracts/partner-chatbot.md); the change turned a footer that fit at 320 into one that does not. The README states "The footer and the composer never leave the panel, also on a 360 px phone with a sheet open", which is false at these heights. The maker's footer test checks the text and pins CSS strings in the source; it measures no geometry, so it cannot see this. Falsified (text part only): dropping "112" from the helpline, green -> red.
- A7 MET. Default colour is Vidysea navy; a partner colour still overrides; no font, stylesheet or CDN request (requests were only the page, the widget script and API paths); localStorage, sessionStorage, IndexedDB and cookie all empty in both modes. Falsified: DEFAULT_COLOR changed, green -> red.
- A8 MET. VERSION 1.2.0 equals package.json. Falsified: VERSION 1.2.1, green -> red.

## Other acceptance points
- States (normal answer, no-answer, crisis, rate limit, error, 401) rendered with no blank or broken panel at both viewports, anonymous and signed-in. Crisis is still a crisis block with the helpline text. Signed-in 429/500 show the generic message, same as the base (not a regression).
- Hostile inputs (profileFactsUsed keys/values, claim sourceIds, source titles and addresses with markup, javascript:, data:, vbscript:, file:, protocol-relative, __proto__, constructor, wrong types, 5000-char strings): nothing ran (window.__xss never set), no unsafe link, Object.prototype stayed clean, no injected img/script/iframe nodes.
- Helpline [W2]/[I1]-[I4]: holds at 360x350 and taller, desktop, both sheets, voice mode, long title; fails only below the heights in A6 (screenshots anon-360x340-helpline-cut.png and anon-360x320-helpline-cut.png in the evidence folder).
- Conversation height with What I remember open, 12 items, 360x640: 24 px (the builder's ~24 px is confirmed); composer, footer and helpline stay inside. No contract line makes this a failure, so it is P1 below.
- The eight changed existing-test lines: read each against the base; none removes an assertion or lowers a threshold (version pin, default colour, label and name strings, counts moved with the new layout). No protection weakened.
- Tests run: apps/widget/tests/*.test.js, 150 tests, 150 pass, 0 fail (my run on 443cb6b6). Manifest lint exit 0.
- Not checked: widths between 361 and 480 for the A6 cut (a landscape phone is wider and may use another layout), the real API, a real screen reader, voice with a real microphone.

## FAILURES
- F1 (A6, severity medium, contract [W2]/[I2]): the helpline can sit outside the panel at viewport heights up to 344 px on a 360 px wide phone, where v1.1.0 fit from 320 px. Fix direction: let the footer shrink or the log keep its floor so the footer stays in the panel (for example less footer padding or one helpline line at low heights), add a geometry test at 360x320 and 360x340 that asserts the helpline rectangle is inside the panel, and correct the README sentence.

## PROPOSED-ISSUE
- P1 (low): with What I remember open and 12 items at 360x640 the conversation is 24 px tall. Composer, footer and helpline stay inside, so no contract line fails; the README already names it as a known limit. Consider a smaller max-height for the sheet.
- P2 (low): at 360 wide the round mark is hidden when the header is in the full state (480 px and below); the README does not say so.
- P3 (low): the profile key is cut with slice(0, 128) and can split a surrogate pair (the value is handled, the key is not).
- P4 (low): after the memory list is rebuilt, focus is lost, so Escape does not close the panel until a control is focused again.
- P5 (low, pre-existing): signed-in 429 and 500 show the generic message, not the retry text the anonymous path shows.
- P6 (low): the signed-in Past chats sheet squeezes the conversation to the 24 px floor at 360x360 and 360x400; composer stays inside.

EXECUTOR: checker subagent, fresh context; no product code, tests, contracts, gates or .claude files edited; falsifications ran in throwaway copies on D: (to be deleted).
EXPLANATION: seven of eight criteria are MET with my own browser evidence; A6 fails because the new two-line footer no longer fits inside the panel on a short phone viewport, which breaks a contract [W2] line.
Metrics: start=unavailable end=2026-11-22T02:06:13+05:30 wall_min=unavailable agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=8 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=unavailable mutants=0 defects_unit=1 defects_6c=0
