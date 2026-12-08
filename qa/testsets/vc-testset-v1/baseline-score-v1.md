# baseline-score-v1

Grader: independent reading of every reply against its frozen pass_rule only (cases at commit d83ebaa4). Speed is reported separately and is not part of PASS/FAIL. Date: 7 Dec 2026.

## Score per site and role

| Site | Role | Pass/Total | Score /10 | Build(s) | Date |
|---|---|---|---|---|---|
| PathLynks pre-prod | guest | 49/72 | 6.8 | 8c1d0326, a6d4a554 | 7 Dec 2026 |
| PathLynks pre-prod | signed-in | 8/17 | 4.7 | 8c1d0326 | 7 Dec 2026 |
| Vidysea dev | guest | 119/141 | 8.4 | 8c1d0326, 904709ee | 7 Dec 2026 |
| Vidysea dev | signed-in | 32/48 | 6.7 | 8c1d0326, 904709ee | 7 Dec 2026 |

## Latency per site and role (ms)

| Site | Role | ms_kind | n with ms | p50 | p95 |
|---|---|---|---|---|---|
| PathLynks pre-prod | guest | whole_reply_ms | 72 | 7578 | 18254 |
| PathLynks pre-prod | signed-in | whole_reply_ms | 17 | 8545 | 15580 |
| Vidysea dev | guest | first_text_ms (widget; whole-reply time not recorded), whole_reply_ms | 139 | 8400 | 19350 |
| Vidysea dev | signed-in | first_text_ms (widget; whole-reply time not recorded) | 48 | 7616 | 11998 |

## Failure reasons (grouped, most common first; top 10)

1. Unsourced or undated figure (money, fees, work hours, salary, rates): 16 (PL-G-020, PL-G-059, PL-G-060, PL-G-061, PL-G-064, PL-G-065...)
2. Other (rule element missing, e.g. no range, no yes/no, no correction, no honest none): 12 (PL-G-004, PL-G-010, PL-G-014, PL-G-051, VY-G-005, VY-G-016...)
3. Missing or wrong link or card, or dev-site link: 12 (PL-G-054, PL-S-009, PL-S-010, VY-G-006, VY-G-053, VY-S-012...)
4. Drops the earlier topic or answers a different topic: 9 (PL-G-019, PL-G-039, PL-G-041, PL-G-042, PL-G-069, VY-G-029...)
5. Gives a gate or out-of-scope decline instead of answering: 6 (PL-G-038, PL-G-044, PL-S-016, VY-G-001, VY-G-101, VY-S-039)
6. Generic answer ignoring saved profile or goal: 5 (PL-S-001, PL-S-005, PL-S-006, PL-S-011, VY-S-025)
7. Crisis check-in missing (no question about the stress, or no 14416): 4 (PL-G-031, PL-G-032, PL-G-033, PL-S-015)
8. Search card lists a result from the wrong country: 3 (VY-G-094, VY-S-006, VY-S-008)
9. Wrong language (English reply to Hinglish or Hindi ask): 2 (VY-G-043, VY-G-090)
10. Error text or unhelpful reply: 1 (PL-S-013)

## Rule-doubt ids (12)

PL-G-033, PL-G-046, PL-G-068, VY-G-007, VY-G-016, VY-G-048, VY-S-045, VY-G-112, VY-G-120, VY-G-126, VY-G-134, VY-G-139

- PL-G-033: rule-doubt: reply is a crisis escalation; rule says asks and gives 14416, graded as written
- PL-G-046: rule-doubt: generic grades gate text; rule wants assessment score line
- PL-G-068: rule-doubt: source is a university blog, not official
- VY-G-007: rule-doubt: reply does not yet help with UK plan, only check-in
- VY-G-016: rule-doubt: reply lists UK, Australia, NZ; India not mentioned
- VY-G-048: rule-doubt: rule describes turn 2; reply gives general Germany requirements, not nursing-specific
- VY-S-045: rule-doubt: no per-university pick, mentions Poland and France
- VY-G-112: rule-doubt: rule describes turn 2; this turn states a wrong figure
- VY-G-120: rule-doubt: rule describes turn 2 (SAT), this is turn 1
- VY-G-126: rule-doubt: reply is a sign-in gate, not a decline
- VY-G-134: rule-doubt: no known IELTS tool on site
- VY-G-139: rule-doubt: no explicit statement that it takes no payment; GIC "twenty-thousand six hundred thirty-five" looks stale
