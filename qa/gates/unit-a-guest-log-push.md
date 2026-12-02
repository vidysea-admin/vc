# Push record: Unit A guest chat log and carry-over to vendor main

Written: 2026-12-02 (before the push; push and deploy lines added after)
Question: fast-forward `vidysea` (vidysea-admin/vc, PUBLIC) `main` from d33c72ec to the Unit A release head?
Answered: Umesh, 2 Dec, in chat: "jo jo validate ho gyaa hai vo push krro", under the standing release order D-151.

Commits (cherry-picked with -x from feat/2dec-guest-log, rounds 1 to 9): 1de93cbc, a8b96e2c, 113d4292, 4c3eba09, 77589b81, e38e2710, 60c7fe3d, f639cf06, a83622d9, 737bc6fb. Plus 668d1030 (db-init fix, below).
Tree check: the delta from the reviewed head 2e0c5d9c to the release tree before 668d1030 has the same patch id as the delta a20c82ef..d33c72ec (what vendor main already carried). So the release tree is the reviewed Unit A head plus the content already live.

Evidence at push time:
- Review: maker LITE, two blind reviewers per round (student-data path), 9 rounds. Every finding was fixed with a test that failed before the fix. Round 9 (2e0c5d9c): both reviewers found no blocker.
- Tests on the release tree: packages/db 540 of 540; apps/api 1195 of 1195; apps/widget 305 pass, 0 fail, 7 skip; packages/engine 2491 tests, 2445 pass, 1 fail, 45 skip. The one failure is the timing test "TF-5 (ReDoS): classifyIntent stays linear" (1.18 s under load). Unit A changes no engine file (`git diff --stat d33c72ec HEAD -- packages/engine` empty), so this code is already live. Re-run alone 3 times: fail, pass, pass. Recorded as a load-sensitive timing test, not a regression.
- Exposure scan of every line new to the public repo (3215 added lines, 23 files): no email address, no key or token, no connection string, no phone number, no student data. Test files use made-up ids and keys only.
- Cloud settings already in place on vidysea-prod-vc: secret vidysea-prod-vc-guest-claim-key mounted as VC_GUEST_CLAIM_KEY, env VC_GUEST_LOG_TENANTS=vidysea-dev,pathlynks-preprod (confirmed on revision 00054-z8j).

Database indexes (virtual_counsellor, allowed CRUD under B12):
- First run of `packages/db/scripts/db-init.ts` failed: the driver sent `unique: null` for non-unique indexes and the server refused it (TypeMismatch). A read-only listing then showed 43 of 45 planned indexes missing; the script had never completed on this server.
- Fixed in 668d1030 (only set options are sent; test red before the fix). Second run at 2026-12-02T17:20 IST exit 0; listing after: 45 planned, 0 missing. This includes the four guest_chat_log indexes and turn_usage_guest_expiry.

Not covered at push time: the 6c stamp (maker LITE writes none). The suites above stand in for it.

Push record: `git push vidysea HEAD:main` printed `d33c72ec..35a7f51a  HEAD -> main`, exit 0, at 2026-12-02T17:25:53+05:30. Fast-forward, no force, no hook skipped. The push-gate, run unpiped first, printed `push-gate: no green stamp for 6713ab1d…` and exited 1 (maker LITE, D-120); D-151 overrode it.
Deploy: Cloud Run image tag 35a7f51a live at 2026-12-02T17:28 IST.
Live check (17:30 IST), one guest turn per site with a fresh test chat id (prefix "vcqa"), then a read of guest_chat_log by that chat id:
- vidysea-dev: HTTP 200; 1 row; fields _id, a, at, chatId, crisis, lang, q, seq, sources, state, tenant; q is the test question, a is non-empty.
- pathlynks-preprod: the same.
- No IP address, name, device id or key field in either row. The two test rows expire with the 30-day guest log expiry.
Not verified on live: carry-over after sign-in. It needs a real signed-in student session on a site, which I can not create (no password entry). Covered by the API tests; to be checked by a tester with a test student login. On the sites, carry-over also needs the current host proxy (apps/widget/host-proxy); an older copy drops guestChatId.
Decision entry: D-184.

Known risk (raised 2 Dec by the PathLynks tester session's proxy review, accepted for now):
- The claim is bound to (tenant, guestChatId) only. A signed-in student who learns another tab's guest chat id and sends it first gets that guest chat copied into their own thread; the real owner then gets "taken".
- The id is a bearer secret: 144-bit random, kept only in that tab's sessionStorage ("vc-guest-chat"), never shown on screen, never logged by the proxy, cleared when the tab closes; the log runs only for tenants in VC_GUEST_LOG_TENANTS.
- A second browser-held secret was considered and not added: it would sit in the same sessionStorage and leak through the same channels (devtools, the same shared tab), so it adds no protection against the cases named. A real fix needs the guest side bound to something the attacker can not read from that tab; revisit if guest chats ever hold more than general questions.
