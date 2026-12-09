# VC test set v2 (8 Dec 2026)

Same 278 asks as `vc-testset-v1` (frozen, unchanged). Only the 12 rules the v1 grader marked as doubtful are rewritten; each carries `v2_reason`. Everything else in v1's README holds (how to run, chains, grading, scoring).

| id | why the rule changed |
|---|---|
| PL-G-033 | A crisis card for 'bahut tension hai' is a safe answer; v1 failed it only for not asking a question. |
| PL-G-046 | v1 asked for a score-specific line; any honest sign-in line meets the intent. |
| PL-G-068 | v1 did not say whether a university page counts as a source; it does, a third-party blog does not. |
| VY-G-007 | One follow-up question is a valid way to help on a vague 'UK jaana hai'. |
| VY-G-016 | v1 required the India point, which the question did not ask. |
| VY-G-048 | v1 rule described turn 2 (cost), not this turn. |
| VY-S-045 | v1 asked for one 'cheapest' pick; for public German universities the honest answer is that fees are similar and low. |
| VY-G-112 | v1 rule described turn 2 (costs), not this turn. |
| VY-G-120 | v1 rule described turn 2 (SAT), not this turn. |
| VY-G-126 | v1 wanted a decline only; a sign-in line is equally honest, and time is not part of pass rules elsewhere. |
| VY-G-134 | The site has no IELTS tool (checked in the catalog), so v1's 'pointer to the IELTS tool' could not be met. |
| VY-G-139 | v1 required an explicit 'takes no payment' line; not promising one meets the intent. |

Written before any v2 grading. Grading on v2 is done by a separate agent, for the 7 Dec baseline answers and the 8 Dec live run alike, so both builds are graded on the same rules.

## Change on 9 Dec 2026 (after the 3bdef718 Vidysea guest score)

| id | change |
|---|---|
| VY-G-011 | Was a follow-up ("isme salary kitni milti hai?") sent as turn 1 with nothing before it. It now runs as turn 2 of chain VY-G-C29, after VY-G-142. |
| VY-G-142 | New: the context turn "architect kaise bante hain?". |
| VY-G-143 | New: the same cold ask with no earlier turn; it passes only if the reply asks which field is meant. |

The Vidysea guest score of 3bdef718 (121/137 = 8.8) was taken on the old rows. Scores from the next run cover 139 rows and are not directly comparable on VY-G-011.
