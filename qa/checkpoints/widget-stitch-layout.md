# Checkpoint: widget-stitch-layout checker
- Cycle checked: 0; code 443cb6b6; verdict FAIL; written 2026-11-22T02:06:13+05:30
- Done: A1-A8 own evidence (real browser at 1280x800 and 360x640, anonymous and signed-in fixture mount), hostile inputs, storage and network, small-height geometry against base da97efbb, 8/8 falsifications green->red in copies, apps/widget tests 150/150, manifest lint exit 0.
- Finding: A6 NOT MET (helpline outside the panel at 360 wide, viewport height up to 344). Details in qa/verdicts/widget-stitch-layout.md.
- Not checked: widths between 361 and 480 for the cut, real API, screen reader, real microphone.
- Resume (cycle 1): re-measure the footer at 360x300..360x360 and 360x640 anonymous and signed-in; check the new geometry test; rerun the A1-A8 tests.
- Evidence: qa/evidence/widget-stitch-layout-checker-c0-r2/ (identity: code 443cb6b6, fixture stub, Chromium via D:/node_modules/playwright).
