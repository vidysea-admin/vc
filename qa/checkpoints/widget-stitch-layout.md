# Checkpoint: widget-stitch-layout checker
- Cycle checked: 0; code 443cb6b6; verdict FAIL; written 2026-11-22T02:06:13+05:30
- Done: A1-A8 own evidence (real browser at 1280x800 and 360x640, anonymous and signed-in fixture mount), hostile inputs, storage and network, small-height geometry against base da97efbb, 8/8 falsifications green->red in copies, apps/widget tests 150/150, manifest lint exit 0.
- Finding: A6 NOT MET (helpline outside the panel at 360 wide, viewport height up to 344). Details in qa/verdicts/widget-stitch-layout.md.
- Not checked: widths between 361 and 480 for the cut, real API, screen reader, real microphone.
- Resume (cycle 1): re-measure the footer at 360x300..360x360 and 360x640 anonymous and signed-in; check the new geometry test; rerun the A1-A8 tests.
- Evidence: qa/evidence/widget-stitch-layout-checker-c0-r2/ (identity: code 443cb6b6, fixture stub, Chromium via D:/node_modules/playwright).

## Cycle 1 (repair check), written 2026-11-22T09:02:58+05:30
- Cycle checked: 1; code 17b70507 (repair base 443cb6b6); verdict PASS; evidence qa/evidence/widget-stitch-layout-checker-c1/ (identity: sources of 17b70507, 443cb6b6 and da97efbb taken with git show; real Chrome via playwright from D:/node_modules; blank page with fixture fetch, not the stub server, not the real API).
- Done: own grid 8 widths x 8 heights x 5 modes on 3 versions, states at 360x320 and 360x340, invariants at 360x640 and 1280x800, A1 keyboard at 360x640 and 360x400, small-size usability, node --test apps/widget/tests (151 pass 0 fail 0 skipped), two falsifications in a copy (geometry red with pins green; no-playwright skip), manifest lint exit 0.
- Not checked: Firefox, Safari, real phone, real API, stub demo page, heights under 280.
- A2 A3 A4 A7 A8 keep cycle-0 results: the repair adds one max-height:420px CSS block, a README sentence and test additions.
