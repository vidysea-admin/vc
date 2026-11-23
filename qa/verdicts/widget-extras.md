# Verdict - widget-extras
Cycle checked: 0
Verdict: BLOCKED-PROCESS
Retry: 0
Bound to: D:/vc/.worktrees/widget-extras. Policy: proportional-verification/2026-11-22.19. Tier: M (route floor null, dual false). One checker. Checkpoint: qa/checkpoints/widget-extras.md

## Check plan (step 0)
Signals: logic changed (affected tests + falsification floor); UI surface changed (Mode D live browser, required); external-ui widget with two user types (persona walks: anonymous visitor, signed-in Pathlynks student with the What I remember sheet); a11y/contrast on touched screens (W7). No data artifact, no LLM prompt, no security/auth/hook change (no security audit routed).
SERIAL: no sub-checkers spawned. The five-file run, the nine falsification copies and the browser run share the one test lock and the RAM lane on a laptop that read 0.5 to 3.4 GB free, so they ran one after another. SERIAL: the browser run waits on the RAM gate.

## Cause of BLOCKED-PROCESS
Machine rule: before a browser or test round, C: free >= 6 GB and free RAM >= 3 GB, 5 reads 60 s apart. The Mode D round read free RAM 2.76, 2.50, 2.96, 2.15, 1.93 GB (C: 9 GB) from 11:40:44 to 11:44:57 and did not start (log: qa/evidence/widget-extras-2026-11-23-checker/modeD-gate-blocked.txt). The same gate passed for the test rounds (3.36 GB at 11:37:30, 3.08 GB at 11:40:13). A UI-touching feature cannot PASS without the live browser run, so the verdict is neither PASS nor FAIL. No criterion failed, and no fix cycle is burned. This is not a code defect.
LIVE-BROWSER: NOT RUN (BLOCKED-PROCESS). No report.json exists for this check.

## Criterion table (evidence the checker produced itself)
| Id | State | Evidence |
|---|---|---|
| W5 | unit-proved; browser part pending | config and floater tests green; Falsify W5 red: AssertionError on "Dark " |
| W6 | unit-proved; the checker's own v1.2.0 re-capture pending | real-browser light-parity test green; the frozen-table test goes red when --ph moves one digit |
| W7 | unit-proved; checker's own computed walk pending | dark/auto real-browser test green; Falsify W7 red: the dark table passes the rule |
| W8 | unit-proved; checker's own six-size walk pending | page real-browser test green; Falsify W8 red: the page panel has left:0 |
| W9 | unit-proved (12-combination DOM loop); checker's own matrix pending | combined real-browser test green; Falsify W9 red: the 14416 / 112 footer is in the tree |
| W10 | unit-proved | picture tests green; Falsify W10 red: 9 items: 8 nodes |
| W11 | unit-proved; hostile-value skeleton equality pending | picture real-browser tests green; Falsify W11 red: .map and .mapnote are display:none at 420 px high or less |
| W12 | unit-proved | all-12 spy test and source scans green; Falsify W12 red: no localStorage, sessionStorage or IndexedDB access |
| W13 | unit-proved; demo switches pending | VERSION, README, demo and stub tests green; Falsify W13 red: input did not match var VERSION = "1.3.0" |
| W14 | MET | git diff --name-only 259d3f48..c98fb9c7 is the 7 listed files; git diff -U0 on tests removes only the 3 VERSION lines; no pop-out hunk |

Falsification floor (W5-W13, one each, in a copy, green before, red after, bound tree untouched): MET, 9 of 9, each red on the assertion the test is named for. W14 is a diff guard with no behaviour to perturb, as the manifest says.
Test counts: 5 files, 189 tests, 189 pass, 0 fail, 0 skipped; the 7 real-browser tests ran. full-suite trigger: none (no security/auth/tenancy file, no production write, no dependency or conftest change; only apps/widget changed).

## Findings (ledger rows, none blocks)
- ISS-widget-extras-1 (low, wording): the manifest says 0 changed lines name the pop-out code; the api export line is a changed line containing popoutUrl. There is no pop-out hunk and W14 is met.
- ISS-widget-extras-2 (low, to confirm): demo.html reads ?facts= only inside the auth=on branch; contract W13 lists ?facts=hostile as its own switch.
- To prove at the Mode D retry (not yet a finding): a zero-length label gets no textLength attribute (see the checkpoint).

## Next step
Re-dispatch the checker (Retry: 1) when free RAM is 3 GB or more, resuming from qa/checkpoints/widget-extras.md, and run only the Mode D round (the driver is written and copied into the evidence folder). The test and falsification evidence above needs no repeat while apps/widget is unchanged (compare git rev-parse c98fb9c7:apps/widget).
HUMAN_GATE-REQUEST: none.
Metrics: start=2026-11-23T11:29:00+05:30 end=2026-11-23T11:48:30+05:30 wall_min=19 agent_min=unavailable blocked_min=9 suite_runs=0 repeat_runs=0 mutations=9 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=1140 mutants=9 defects_unit=0 defects_6c=0
