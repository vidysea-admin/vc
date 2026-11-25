# widget-served-by-api — blind coordinator B verdict

Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
VERDICT: PASS (coordinator B; dual check, so the maker closes out only after coordinator A also PASSes)
Tier: L (dual-trigger auth apps/api/src/index.ts:1132). Bound head fce4b958, code head 3d2e5130, base ff9db9da.

CHECK-PLAN: (1) real HTTP against the real handler, GET and HEAD on all 3 addresses, loopback and cloud-run mode; (2) 304 matrix, hostile paths, precedence, log-once; (3) auth boundary by differential: the same request set against head and against a copy with only the index.ts mount reverted to base; (4) C2 judged by hand from Docker rules (ordered patterns, last match wins, parent-directory match), then the test; (5) C3 read as a site developer and checked against parseConfig; (6) one falsification per criterion, each in its own copy; (7) tick.mjs --route floor recompute. No maker or coordinator A output used. Blind rule kept.

TREES: every run used a clean git-archive copy of fce4b958 (own scratch dir, third-party node_modules junctioned read-only, @vc/* packages loaded from the copy). Nothing ran in the shared worktree. Variant copies: no-widget-files, f1, f2, f3. All runs through the test lock, no full suite, no Start-Job.

SCOREBOARD:
- C1 PASS. Real server, GET and HEAD on /widget/vc-widget.v1.js, /widget/vc-widget.js, /widget/vc-widget-voice.v1.js: 200, JS content type, nosniff, no key, body bytes equal the LF blob (HEAD no body); same in loopback and cloud-run. Cache-Control public, max-age=300 and a strong quoted ETag (32 hex of sha256) present and equal to the blob hash. 304 matrix: exact match, comma list, W/ prefix, lone * give 304 with no body and the ETag; a non-matching or malformed tag gives 200. 404 and 405 never become 304 (wrong path, other method, missing file with a matching tag all keep their status). Hostile paths (encoded, dot-dot, double slash, trailing slash, case, null byte, extra suffix, directory, prefix-only) all 404 with no script bytes; 22 non-widget paths reached main untouched and never the file reader. A query string on a good path is ignored (served). With the widget files absent the API starts and answers its other routes; each missing file logs once per process (vc_widget_file_missing), repo-relative name, and other paths cause no log lines.
- C2 PASS. By hand: .dockerignore lines 38-39 re-include exactly apps/widget/src/vc-widget.js and apps/widget/src/voice.js after the apps/widget exclusion, so the image keeps those two files, the package manifest, and no widget tests; the Dockerfile runs COPY . . and starts from /app/apps/api, matching DEFAULT_WIDGET_DIR. The test agrees with this reading.
- C3 PASS. docs/partner-integration.md section 1, apps/widget/README.md Hosting and DEVOPS-HANDOVER A1/A7/A9 name the three addresses and the data-vc-api / own-script-origin rule. parseConfig really takes the API address from data-vc-api, else the origin of its own script src, and voiceScriptUrl asks for vc-widget-voice.v1.js in the same folder (VOICE_MAJOR 1), which is a served address.
- C1 amendment PASS (cache header and ETag/304 as above).
- AUTH BOUNDARY PASS. Mount at index.ts:1132 is withHealthRoutes(withWidgetRoutes(mountedHandler, ...)), outside every auth wrapper; no existing wrapper order changed against base. Differential vs a base-mount copy: 84 requests per mode identical in loopback and cloud-run; anonymous limiter 200 x10 then 429 x2 identical; gated-route sweep 69 requests (48 x 401) with 0 differences. A spy shows /widget/ never reaches main and no non-widget path reaches the reader.

RUNS: main.test.ts on the clean copy 32/32 (own run, 13:49-13:50). Probes A-D: real HTTP, outputs kept in the scratch dir. Typecheck not run.
FALSIFICATIONS (each in its own copy, green before, red after):
- C1 f1: decode the request path before matching (a real traversal and encoding hazard). Green; then RED at the hostile-path assertion: /widget/%76c-widget.v1.js got 200, expected 404.
- C2 f2: append !apps/widget/tests/config.test.js to .dockerignore. Green; then RED: kept list grew by apps/widget/tests/config.test.js.
- C3 f3: reword "the VC API serves the script at" to "hosts" in partner-integration.md. Green; then RED at the C3 docs assertion (falsy). Weakest of the three: it proves the sentence is pinned, not that the doc is right. The by-hand parseConfig read above carries C3.
FLOOR: tick.mjs --route ff9db9da..fce4b958 printed {"floor":null,"dual":false,"rules_fired":[]}. It disagrees with the manifest's L and dual-trigger; the manifest's dual-trigger line (index.ts:1132, auth mount) is real and I judged under it.

PROPOSED-ISSUE (dual check: the maker files these only after both coordinators PASS):
- PROPOSED-ISSUE low: the "does not prove" list omits the real image. C2 was proven from the ignore file by Docker's rules and a test of the same rules, not from a docker build and a container started from it. Add: run the built image once and GET the three addresses before release.
- PROPOSED-ISSUE low: the list omits the platform edge. Cache-Control and the 304 were proven at the API's HTTP socket only. Whatever sits in front of the managed container (a proxy or CDN rewriting ETag, compressing, or ignoring max-age) is unproven, and after a script release up to 5 minutes of stale script on the unversioned /widget/vc-widget.js is by design.
- PROPOSED-ISSUE info: the checkout on this machine is CRLF (autocrlf) while the git blob is LF, so the ETag of an image built from a Windows checkout differs from one built on Linux. Harmless (the tag follows the bytes served), but a release build should come from a Linux/LF checkout.
- PROPOSED-ISSUE info: tick.mjs --route returns no floor and dual false for this diff (see FLOOR); a tooling note for the route rules, not a defect of this unit.

NOT CHECKED: typecheck; a real docker build; any proxy or CDN in front; Access-Control headers (a script tag needs none, a fetch of the file would); behaviour under file replacement while running (files are read once and cached per process; a new script needs a restart or new image).
CLEANUP: junctions created by me removed with rmdir only; the copies stay in C:/Users/Lenovo/AppData/Local/Temp/claude/d07d3b0535c71b0b/4726688b-6f93-4abc-b310-45accdf1bf3e/scratchpad for inspection.
Metrics: start=2026-11-25T13:43:44+05:30 end=2026-11-25T14:00:16+05:30 wall_min=about 17 agent_min=about 17 blocked_min=0 suite_runs=0 repeat_runs=0 mutations=3 cycle=0 resumes=0 policy=proportional-verification/2026-11-22.19 lane=normal mutants=3 defects_unit=0
