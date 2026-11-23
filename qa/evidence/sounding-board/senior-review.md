# Senior engineering review, T-070 sounding-board slice 1

Saved by the maker from the reviewer's hand-back on 2026-11-22. The findings are the reviewer's words; the last section is the maker's.
Reviewer: a fresh `senior-software-engineer` agent (Sonnet), read-only. It read the code and git only, ran no test, and did not read qa/manifests, qa/verdicts, qa/evidence or qa/briefs.
Head reviewed: 13a87b32 (diff da97efbb..13a87b32, packages and skills).

## Verdict: Warning

No block-level routing, safety or fallback defect found. Several vetting gaps against B24.10 should be fixed before merge.

## Passes, with evidence (graph.ts and classify.ts at 13a87b32)

- Routing. The anonymous branch of the route node returns only `search_kb` or `sign_in_required` (graph.ts:1499-1509). `explore` is set only at graph.ts:1510 (signed-in), and `explore()` refuses non-authenticated input again (line about 2227). Wiring is gate -> crisis -> (finish or route) -> explore -> finish (graph.ts:1549-1567). The crisis node runs before route and the safety screen is still awaited in `finish`.
- Fallback paths. The provider call is inside try/catch with `Promise.race`, so a late rejection after a timeout is handled. A parse failure, empty draft, failed vet, bad reply build, `promisesOutcome`, `noQuoteGuard` change and the priorFlag crisis-wording check all return `answerFromKb`. The draft is never returned on a failure.
- Unchanged code. The src diff has only 9 removed lines, all import, type or array edits. `classifyQuestion`, `guardClaims`, the score limit, `crisisGuard` and the safety screen have an empty diff, and nothing changed under `packages/engine/src/cards` or `guards`.
- Tests. No assertion deleted or weakened (two removed lines are an import and a fixture signature widened). The providers change only adds `student-explore` to the `answer` role. The loader and manifest tests were updated.

## Findings

1. Fix before merge. classify.ts:71 `TWO_OPTIONS_RE` contains bare `या`, a substring of `क्या`, `किया` and `लिया`. Every Devanagari yes/no "क्या मुझे … चाहिए" therefore sets `namesOption:false` (classify.ts:119). The 3-to-5 option requirement is skipped, so a Hindi turn that names one option can show 0 to 2 options. This breaks clause 3 for Hindi. Fix: `(?<![ऀ-ॿ])या(?![ऀ-ॿ])`, and add a Devanagari yes/no row to the tests.
2. Fix before merge. A second "?" in a form other than `? ？ ؟` is not counted (graph.ts:203 `QUESTION_MARK_RE`, 232). Missed forms: ﹖ ⁇ ⁈ ⁉ ‽ ❓ ❔ ⸮ ¿ ՞ ፧. `EXPLORE_NAME_BAD_RE` (211) does not reject any "?" in a name, and nothing normalises to NFKC. A question or option name with such a mark shows two questions. Fix: NFKC-normalise draft strings before every check, count a wider class, and reject `\p{Cf}` characters (zero-width characters also hide "best" from `\bbest\b`).
3. Fix before merge. A reason is any free text once `reasonFactKey` names a real fact key (graph.ts:315-318). The only other check is a blacklist (`EXPLORE_REASON_BAD_RE`, graph.ts:214). "Nursing graduates get hired quickly" with key `interest` is shown with no source. That breaks clauses 3 and 7. Fix: build the reason in code ("ties to your <fact value>") and drop the model's reason text, or require the fact's value to appear in it and cap it at about 8 words.
4. Fix before merge (medium). Option names are checked by blacklist plus length. Names of up to 6 words pass if no listed word appears, for example "Nursing pays very well" or "Nursing is oversupplied". "easiest" also escapes `easy|easier`. Names containing "." or "!" pass, and "Nursing" vs "Nursing." count as two options (padding past the dedupe at graph.ts:311-313). Fix: allow only letters, spaces, hyphen, apostrophe and "&"; at most 4 words; no verbs or copulas; dedupe on a letters-only key.
5. Later. The question check cannot catch an embedded factual clause, such as "Given that Canada offers work visas, why Canada?" or "Nursing is hot right now, why?" with a dash (graph.ts:229-245). Cheap hardening: reject `since|given|because|as you know|although|while|known for|offers|provides` and an em dash inside the question. Only a real-model run will measure the rest.
6. Later. The "ask why" check accepts `what do you want/like/hope…` (graph.ts:221), so "What do you want to know?" counts as asking the reason.
7. Later. The known-fact check (graph.ts:278-292) relies on the model's `askedFactKeys` plus a short phrase list. There is no `interest` entry in `QUESTION_TOPICS`, so an under-declared ask for an interest or country goes through.
8. Later. The "just tell me" list misses `बताइये`, `बोलो` and `बस बताइए` variants (classify.ts:26; the lookahead rejects any trailing matra).
9. Later (flake risk). The ReDoS test in student-classify.test.ts uses a `6 * max(short, 2)` ratio plus a 200 ms bound. It will flake on a loaded laptop, as will any wall-clock-sensitive timing test. Prefer a larger floor.
10. Later. The explore budget is `left - 1s` (graph.ts:2230), so a late timeout leaves the fallback about 1 s. Reserve fallback time, as `GENERAL_MIN_REMAINING_MS` does.

## Reviewer's open questions

- Tests assert "which country should I choose" -> `navigate_steps`, so that flagship sounding-board question never explores. Is that intended by the gate?
- Rule 1 may over-route "I want to do/take X" statements that no earlier intent catches.

## Not looked at (reviewer)

apps/api, the rest of student-graph.test.ts (headings only), the skills/vc-capabilities diff, the qa folders (by instruction), and any real-model behaviour.

## Maker's disposition (not the reviewer's words)

- The dual check that was running on 13a87b32 was stopped as superseded. No verdict was written for that head. Fix cycle stays 0.
- Repair before the check: findings 1, 2, 3 and 4, plus finding 8 because it is a small list addition for clause 5. Each one test first.
- Recorded as later items, not fixed in this unit: findings 5, 6, 7, 9 and 10.
- The first open question is answered by the builder from the gate and the spec in the repair report.
