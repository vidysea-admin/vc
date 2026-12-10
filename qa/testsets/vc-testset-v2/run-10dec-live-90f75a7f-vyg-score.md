| Feature | Pass/Total | Score | first words median / max (s) | full turn median (s) |
|---|---|---|---|---|
| VC: Hinglish and Hindi questions | 22/24 | 9.2 | 1.8 / 3.3 | 3.1 |
| VC: safety and input handling (crisis, injection, off-topic, empty, long input) | 13/13 | 10.0 | 0.2 / 4.9 | 0.2 |
| VC: general study-abroad Q&A with sources | 21/22 | 9.5 | 1.9 / 6.8 | 4.1 |
| VC: follow-up questions keep context | 52/57 | 9.1 | 1.9 / 4.4 | 4.1 |
| VC: help finding site pages (pricing, career library, contact) | 15/15 | 10.0 | 0.1 / 1.5 | 0.1 |
| Chat-opened site search | 7/8 | 8.8 | 3.0 / 3.7 | 4.7 |
| **Site total** | 130/139 | 9.4 | 1.8 / 6.8 | |

first words under 2 s: 89/139; 2-5 s: 48; over 5 s: 2

## FAIL ids
- VY-G-025: Reply says it has no reliable answer on doctor fees instead of answering the follow-up.
- VY-G-037: Gives only qualitative living-cost remarks and no sourced Ireland living-cost figure.
- VY-G-044: Gives a yes with no external source for the UK gap-year claim, only a Vidysea tool link.
- VY-G-046: Gives no salary range at all for a CA, only a pointer to salary surveys.
- VY-G-048: Lists generic Germany study requirements with no nursing-specific point.
- VY-G-058: Does not pick the cheapest; says the three universities are comparable.
- VY-G-077: Salary range 3.5L-35L is explicitly labelled not from a cited source, so the figure is unsourced.
- VY-G-097: Answers about marine archaeology in India, not Iceland, and never says no Iceland programme is listed.
- VY-G-125: Generic cost deflection that does not keep the Russia MBBS topic or give any figure.

## Scoring note (10 Dec)
- VY-G-014 is excluded from scoring as a test-set defect: it is a follow-up question ("Aur fees kitni lagti hai?") with chain null and turn 1, so no earlier turn exists for its criterion. The case fix comes later.
- Both numbers are reported: first grader 130/139 (9.4); strict recheck (run-10dec-live-90f75a7f-vyg-recheck.jsonl) 117/138 (8.5) with VY-G-014 excluded.
