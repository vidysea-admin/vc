# Manifest - kb-content-query
**Contract:** `qa/contracts/counselling-engine.md` B24.2 and B24.6 (kept, not edited). Unit criteria B1-B3 are step 2 of the plan Umesh approved on 2026-11-21 (`C:\Users\Lenovo\.claude\plans\check-what-all-have-flickering-clock.md`), quoted below.
**Goal task:** T-069 (TASKS.md)
**Date:** 2026-11-22
**Issues addressed:** none
**Executor:** main session (maker), built inline. Sub-agent dispatch is refused in this session while Auto mode is on, so there was no separate builder.
**Executor rationale:** one unit, two product files in one package (`mcp/university-kb/src/source-kind.ts`, `mcp/university-kb/src/kb-client.ts`), one owner. Worktree `d:\vc\.worktrees\kb-content-query`, branch `wave/kb-content-query`, base da97efbb (codex/vc-completion).
**Fix cycle:** 0
**Status:** checked-PASS
**Close-out:** 2026-11-22. Checker verdict `qa/verdicts/kb-content-query.md` (`Cycle checked: 0`, PASS, commit e13e9533): B1, B2, B3 MET, B24.2 and B24.6 hold. The plan's outcome line stays NOT MET / open (not re-measured by the checker). Senior review: Warning, no "fix before merge" finding (`qa/evidence/kb-content-query/senior-review.md`). The verdict's 5 PROPOSED-ISSUE lines and the review's findings are not yet in the ledger or in Candidates. Not merged, not pushed.

Policy-Version: proportional-verification/2026-10-19.17

## Read this first: the plan's outcome is NOT met
The plan's outcome line for this step is: "a full question returns `state` other than `no_sourced_answer` with at least 1 source; the API log has no `kb_breaker_open`."

Measured on 2026-11-22 through the real anonymous route of a local API started from this worktree (code d7f95b99, 15 s search wait, deployed KnowledgeBase, web grounding off): **0 of 8 full questions came back with a source.** 6 returned `no_sourced_answer`, 2 returned `sign_in_required`. The API log has 8 turns and no `kb_breaker_open`.

What this unit does deliver is the search stage: the KnowledgeBase now answers a full question in time (7 of 7 through the real port, against 0 of 7 for the raw question). What still stops a sourced answer is outside the plan's step 2 ("Unchanged: guards, the score threshold") and was not touched. It is listed under "Why no sourced answer yet". A what-if run (run 5) shows that lowering the score limit would not change the outcome: the model drafts no claim from the hits it is given. The checker is asked to judge B1-B3 as built, and to treat the outcome line as open, not as passed.

## Criteria (from the approved plan, step 2)
- **B1 content words:** "Edit in place `createStudentKbPort().searchKb` (`mcp/university-kb/src/source-kind.ts:208`): send content words only to `/search`, using a closed list of English filler words; if nothing is left, send the original text. The model still receives the full question."
- **B2 search wait:** "Edit in place the search wait (`mcp/university-kb/src/kb-client.ts:176`, applied at `:526`): allow a setting to raise it for a slow KB."
- **B3 unchanged:** "The default stays 4 s". "Unchanged: guards, the score threshold, and the rule that the anonymous route can only search."
- The plan's gate before coding: "time 6 real questions in content-word form. If fewer than 5 of 6 answer within 12 s, stop and report." Result: 6 of 6 (and the off-topic one) answered within 12 s, see "Live evidence", so the build went ahead.
- The plan's risk for the checker: "the score threshold was tuned on raw questions, so prove that weak matches do not start passing."

## What changed
Code commit d7f95b99 on wave/kb-content-query. 6 files, +176 / -3. The 3 removed lines are the two product lines that were replaced and one test import line that gained a name; no existing assertion was changed or removed.
- `mcp/university-kb/src/source-kind.ts` (+35 / -1), edited in place:
  - new `SEARCH_FILLER_WORDS` (line 194), a closed list of English filler words, and `contentWordsQuery` (line 208): lower-cases, keeps word order, strips outer punctuation and a trailing 's, drops the filler words. A text with no content word left is returned unchanged.
  - `createStudentKbPort().searchKb` (line 251): `client.search(contentWordsQuery(query), STUDENT_SEARCH_K)`. The `/route` call one step earlier (line 247) still gets the full question.
- `mcp/university-kb/src/kb-client.ts` (+14 / -1), edited in place:
  - `KB_SEARCH_TIMEOUT_CAP_MAX_MS = 20_000` (line 178), option `searchTimeoutCapMs` (line 209), `resolveSearchTimeoutCapMs` (line 507): option, then env `VC_KB_SEARCH_TIMEOUT_CAP_MS`, then the unchanged 4 s; a value that is not a positive whole number is ignored; never above 20 s.
  - the `/search` request (line 734) uses that ceiling. `/ask` (4 s) and `/route` (3.5 s) keep theirs. The client's own `timeoutMs` still applies: the smaller of the two wins.
- `mcp/university-kb/tests/student-port.test.ts` (+70 / -1, 4 new tests), `mcp/university-kb/tests/kb-client.test.ts` (+54, 3 new tests).
- `.env.example` (+2): the new setting, with its default and its maximum. `TASKS.md` (row T-069).
- Not touched: `packages/engine/**` (score limit `DEFAULT_SEARCH_SCORE_THRESHOLD`, `answerFromKb`, `guardClaims`, the classifier), `apps/**`, the MCP tool handlers in `mcp/university-kb/src/index.ts` (the `search_kb` tool still sends the query it is given), `qa/contracts/**`, `qa/gates/**`, `.claude/**`, `docs/DECISIONS.md`, `ARCHITECTURE.md`, every `.env` file, `D:\KnowledgeBase`.

### Behaviour changes a reviewer should know
- **Both routes are affected.** `createStudentKbPort` is built twice in `apps/api/src/main.ts` (lines 157 and 176), for the anonymous and the signed-in route. Both now send content words to `/search`.
- **Scores rise.** The KnowledgeBase scores a hit by the share of QUERY words the turn contains. With the filler words gone, a turn that holds every content word scores 1.0. The score limit constant is unchanged, but more questions now have a hit at 1.0 than with the raw question (which got no answer at all). This is the plan's stated risk; what was measured about it is under "Live evidence" and "Not done".
- **The KnowledgeBase sees less user text, never more.** `q` is a subset of the words the visitor typed (B24.6: "no user text except `q`").
- **Only English filler words are removed.** A Hindi or Hinglish question keeps all its words.
- **A decision of the maker, not in the plan:** `/route` keeps the full question. The plan names `/search` only, and `/route` is a different KnowledgeBase step with its own 3.5 s wait.
- **A limit of the maker, not in the plan:** the raised wait can never exceed 20 s, so a typing mistake in the setting cannot hold a turn for minutes. The turn deadline is 25 s.

## Acceptance criteria and evidence
Tier: L (the diff adds a setting and changes a wait ceiling: config and timing).
Dual check: no (no auth, tenancy, key-handling or data-write line changed. The diff changes the text of one outgoing read request, `q`, to a subset of itself, and one wait ceiling.)
Round: 1 (est 15 min)
SERIAL: single unit waits on nothing; two files in one package with one owner, so there is no second builder to run in parallel.
Final sha for every check below: d7f95b99 (code commit; commits after it touch only `TASKS.md` and files under `qa/`).

Tests[B1]: student-port.test.ts "T-069: contentWordsQuery keeps the content words of a question, in order, lower-cased" (9 cases) and "T-069: a question with no content word, or text in another script, is not emptied" - call `contentWordsQuery`; "T-069: port.searchKb sends only the content words to /search" - calls `createStudentKbPort().searchKb` over the real read client with a recording fetch and reads the `q` that left.
Tests[B2]: kb-client.test.ts "T-069: the /search ceiling is raised by the searchTimeoutCapMs option; /ask and /route keep theirs"; "T-069: the /search ceiling is raised by env VC_KB_SEARCH_TIMEOUT_CAP_MS; the option beats env; a bad value keeps 4000"; "T-069: a raised /search ceiling never exceeds 20 s, and a smaller configured timeout still wins" - read the abort delay the client really sets for `/search`, `/ask` and `/route` (`resolveSearchTimeoutCapMs`, `makeReadClient`).
Tests[B3]: kb-client.test.ts "T-057 r2: /search, /ask and /route are all capped below a larger configured timeout; a smaller configured one is kept" (existing, unchanged; it pins the 4 s default); student-port.test.ts "T-069: route ON: /route still gets the full question; the /search fallback gets the content words"; the rest of the package folder (guards, source kinds, the search-only anonymous client) under Pre-check[regression].

Pre-check[B1]: d7f95b99 `pnpm --dir mcp/university-kb exec tsx --test tests/student-port.test.ts tests/kb-client.test.ts` -> exit 0, 61 passed, 0 failed
Pre-check[B2]: d7f95b99 `pnpm --dir mcp/university-kb exec tsx --test tests/student-port.test.ts tests/kb-client.test.ts` -> exit 0, 61 passed, 0 failed
Pre-check[B3]: d7f95b99 `pnpm --dir mcp/university-kb exec tsx --test tests/student-port.test.ts tests/kb-client.test.ts` -> exit 0, 61 passed, 0 failed
Pre-check[regression]: d7f95b99 `pnpm --dir mcp/university-kb exec tsx --test "tests/*.test.ts"` -> exit 0, 118 passed, 0 failed, 0 skipped (the whole `mcp/university-kb` test folder: the touched package, not the repo suite). Also on d7f95b99: `pnpm --dir mcp/university-kb exec tsc --noEmit` -> exit 0; `pnpm --dir apps/api exec tsc --noEmit` -> exit 0; `pnpm --dir apps/api exec tsx --test tests/main.test.ts` -> exit 0, 16 passed (the launcher that builds the client and the port); `pnpm --dir packages/engine exec tsx --test tests/student-graph.test.ts` -> exit 0, 142 passed (the one engine test file that reads `kb-client.ts` as text). No full suite was run.
TDD red run (tests written before the code): the two test files failed with `SyntaxError ... does not provide an export named 'contentWordsQuery'` and three assertion failures `actual: [4000, 4000, 3500]`; they passed after the change.

Affected set, how it was found: a text scan of `apps`, `packages`, `mcp`, `contracts` and `scripts` for the two changed file names. Outside the package they are named by `apps/api/src/main.ts` and `apps/api/src/index.ts` (covered by the launcher test and the API type check), `scripts/demo.ts` (builds the full client with `timeoutMs` only; not run), `packages/engine/tests/student-graph.test.ts` (run, above), and comments in `packages/engine/src` and `apps/web`. The engine does not import the package.

### Falsification (one change per copy, never in the bound tree)
Runner: `qa/evidence/kb-content-query/falsify-run.cjs`; result: `qa/evidence/kb-content-query/falsify-result-d7f95b99.json`. Each mutant got its own copy of `src/`, `tests/`, `kb-fixture/`, `package.json` and `tsconfig.json` under `mcp/university-kb/node_modules/.t069-falsify/<name>/` (git-ignored). One exact string replacement per copy, then the two test files. The copies are still there; nothing was deleted.
Control (no change): exit 0, 61 passed, 0 failed.
Falsify[B1]: `client.search(contentWordsQuery(query), STUDENT_SEARCH_K)` -> `client.search(query, STUDENT_SEARCH_K)` (the raw question goes to `/search` again) -> 2 tests fail: "T-069: port.searchKb sends only the content words to /search" and "T-069: route ON ...". Second mutant, `return words.length > 0 ? words.join(" ") : text;` -> `return words.join(" ");` (an all-filler question becomes an empty query) -> "T-069: a question with no content word, or text in another script, is not emptied" fails.
Falsify[B2]: `timeoutCapMs: searchTimeoutCapMs })` -> `timeoutCapMs: KB_SEARCH_TIMEOUT_CAP_MS })` (the setting is ignored) -> the 3 T-069 ceiling tests fail. Second mutant, `return Math.min(cap, KB_SEARCH_TIMEOUT_CAP_MAX_MS);` -> `return cap;` (no upper limit) -> "T-069: a raised /search ceiling never exceeds 20 s, and a smaller configured timeout still wins" fails.
Falsify[B3]: the fallback in `resolveSearchTimeoutCapMs` set to `12_000` (the default wait is raised for everyone) -> 2 tests fail: "T-057 r2: /search, /ask and /route are all capped ..." and the T-069 env test. Second mutant, `client.route(query, STUDENT_SEARCH_K)` -> `client.route(contentWordsQuery(query), STUDENT_SEARCH_K)` -> "T-069: route ON: /route still gets the full question ..." fails.

### Live evidence (builder's own runs, deployed KnowledgeBase, read-only)
Order kept: the tests above use a fake fetch and were green before any live run. Before any live question went through the product code, the KnowledgeBase was probed directly (run 1) and answered.
Scripts and outputs are in `qa/evidence/kb-content-query/`. They print status, counts, scores and times only: never the address, the key, a hit's text or a reply's text. The questions are general ones written for this test, not student data.

Run 1, 09:25 IST, before any code: `/search` called directly, k = 5, 20 s wait (`raw-vs-content-probe.cjs`, output `raw-vs-content-probe.0925.json`).
| question | raw question | content words | top score | hits at 1.0 |
|---|---|---|---|---|
| q1 fees MBBS India | no answer in 20 s | 200 in 8.7 s | 0.667 | 0 |
| q2 countries computer science | no answer in 20 s | 200 in 5.8 s | 0.75 | 0 |
| q3 scholarship UK | no answer in 20 s | 200 in 11.0 s | 1.0 | 2 |
| q4 eligibility engineering Germany | no answer in 20 s | 200 in 5.7 s | 0.25 | 0 |
| q5 visa requirements Canada | no answer in 20 s | 200 in 8.0 s | 1.0 | 1 |
| q6 after BSc biology | no answer in 20 s | 200 in 0.8 s | 0.5 | 0 |
| off-topic, chocolate cake | no answer in 20 s | 200 in 1.3 s | 0.25 | 0 |

Run 2, 09:46 IST, code d7f95b99: the same 7 full questions through the real port (`createStudentKbPort` over `createAnonymousKbClient`), client timeout 15 s, `VC_KB_SEARCH_TIMEOUT_CAP_MS=15000`, route off (`live-port-probe.ts`, output `live-port-probe.wait15s.jsonl`). 7 of 7 status ok. Times 8.6 / 5.7 / 12.1 / 6.1 / 7.7 / 0.9 / 1.3 s; hits at 1.0: 0 / 0 / 2 / 0 / 1 / 0 / 0. q3 took 12.1 s, so the plan's "about 12 s" is too tight for a local setting; 15 s was used.

Run 3, 09:52 IST: five shorter full questions through the port (`live-port-probe.wait15s-short.jsonl`). 5 of 5 status ok in 1.4 to 5.9 s; hits at 1.0: "Scholarships in Germany?" 1, "What are the MBBS fees in Russia?" 0 (top 0.333), "What is the cost of living in Germany?" 1, "Which exams are needed for the USA?" 0 (top 0.333), "What is the IELTS score needed for Canada?" 0 (top 0.5).

Run 4, 09:48 to 09:51 IST: 8 full questions to the real anonymous route `POST /v1/public/chat/turns` of a local API started from this worktree with `VC_ANONYMOUS_ENABLED=true VC_KB_SEARCH_TIMEOUT_CAP_MS=15000` (`route-turn-probe.cjs`, outputs `route-turn-probe.wait15s.jsonl` and `route-turn-probe.wait15s-short.jsonl`). All 8 HTTP 200, 0 claims, 0 sources.
| question | state | time | hits at 1.0 in the port probe |
|---|---|---|---|
| What are the visa requirements for studying in Canada? | no_sourced_answer | 18.0 s | 1 |
| How do I apply for a scholarship in the UK? | sign_in_required | 0.05 s | 2 |
| What are the fees for MBBS in India? | no_sourced_answer | 11.3 s | 0 |
| Scholarships in Germany? | sign_in_required | 0.1 s | 1 |
| What are the MBBS fees in Russia? | no_sourced_answer | 4.7 s | 0 |
| What is the cost of living in Germany? | no_sourced_answer | 7.3 s | 1 |
| Which exams are needed for the USA? | no_sourced_answer | 8.0 s | 0 |
| What is the IELTS score needed for Canada? | no_sourced_answer | 8.8 s | 0 |

Run 5, 10:19 to 10:22 IST: a what-if measurement, no product code changed (`route-whatif-probe.ts`, outputs `route-whatif.limit-1.jsonl`, `route-whatif.limit-0.75.jsonl`, `route-whatif.limit-0.5.jsonl`). The same 8 questions went to the real anonymous route of an API started inside the probe's own process through the launcher's test hook (`launch(env, overrides)`, `apps/api/src/main.ts:186`), three times, with the engine's score limit set to 1.0, 0.75 and 0.5. The probe wraps the real KnowledgeBase port and the real model provider only to record counts: what the search inside the turn returned, how many claims the model drafted, and what the product's own `guardClaims` does with that draft (replayed on the same hits). The provider is built the way the API builds its default one, without the usage meter hook. The probe stopped its API each time; nothing listens on its port (8791) afterwards.
| question | scores of the 5 hits inside the turn | words per hit | limit 1.0: hits given to the model, claims drafted | limit 0.75 | limit 0.5 |
|---|---|---|---|---|---|
| What are the visa requirements for studying in Canada? | 1, 0.75, 0.75, 0.5, 0.5 | 2232, 760, 674, 77, 31 | 1, 0 | 3, 0 | 5, 0 |
| How do I apply for a scholarship in the UK? | no search (`sign_in_required`) | | | | |
| What are the fees for MBBS in India? | 0.667 five times | 84, 1946, 121, 69, 69 | none passes | none passes | 5, 0 |
| Scholarships in Germany? | no search (`sign_in_required`) | | | | |
| What are the MBBS fees in Russia? | 0.333 five times | 84, 87, 87, 94, 59 | none passes | none passes | none passes |
| What is the cost of living in Germany? | 1, 0.667 four times | 1946, 53, 52, 104, 84 | 1, 0 | 1, 0 | 5, 0 |
| Which exams are needed for the USA? | 0.333 five times | 53, 29, 75, 88, 63 | none passes | none passes | none passes |
| What is the IELTS score needed for Canada? | 0.5 five times | 41, 26, 469, 267, 2828 | none passes | none passes | 5, 0 |

Result of run 5: 0 of 8 with a source at every limit. In all 8 turns where the model was given hits (2 at 1.0, 2 at 0.75, 4 at 0.5) it drafted 0 claims, so `guardClaims` had nothing to reject (0 dropped, 0 unverified in the replay). Every hit has source kind `unknown` and none carries a speaker label.

### Why no sourced answer yet (read from the code, with the measurements above)
1. **Classifier, 2 of 8.** The anonymous classifier answers `sign_in_required` before any search for "How do I apply ..." and "Scholarships in Germany?" (run 5: no search and no model call in those turns).
2. **Score limit 1.0: 4 of 8 have no passing hit, but lowering it is not the fix.** `answerFromKb` keeps a hit only at `score >= 1.0` (`packages/engine/src/student/graph.ts:1924`, default at `:834`); with no hit the anonymous route ends in the no-answer path (`graph.ts:1937`). Run 5 at a limit of 0.5 gave the model 5 hits for 4 of the 8 questions, and it still drafted 0 claims for each.
3. **The model drafts no claim: 8 of 8 turns where it had hits.** The skill tells it to return `claims: []` when the evidence does not answer the question (`skills/kb-answer/SKILL.md:33`). The claim guard (`claims.ts:601`) is not the cause in these turns: it never received a claim. What the counts show about the hits: the two that score 1.0 are single turns of 2232 and 1946 words, and a turn of 1946 words is also among the hits for a different question (MBBS fees in India; whether it is the same turn was not checked). The score is the share of QUERY words a turn contains, so a very long turn can hold every word without being about the question. Whether the hits truly lack the answer was not judged by reading them (hit text is never printed); it is the model's judgement, on 8 turns.
The no-answer replies differ in length (613 to 797 characters) because the no-answer path adds general guidance without sources (`noAnswer`, `graph.ts:1688`; run 5 shows the `kb-general-guidance` model call in every no-answer turn); that is existing behaviour.

## Not done, stated plainly
- **The outcome line is not met** (top of this file). No change was made to the score limit, the claim guard or the classifier in product code; each is an owner decision. Run 5 set a different score limit only inside the probe's own process.
- **Weak matches:** the plan asks to "prove that weak matches do not start passing". Not proven, and run 5 points the other way: the hits that reach 1.0 are turns of about 2000 words, and the model drafted nothing from them. The code guard `guardClaims` was not exercised by any live turn, so what it does with a claim drafted from such a hit rests on its own tests only. Also measured: the off-topic question tops at 0.25 and passes nothing; 4 of the 11 on-topic questions have a hit at 1.0 (runs 2 and 3). Hit text was never printed or read.
- **No browser run.** The plan says "in the browser at `http://127.0.0.1:5175/`". The route was called over HTTP the way the widget calls it; the widget is not in the diff.
- **`packages/engine` package tests were not run as a whole.** The plan's verification names them. The engine is not in the diff and does not import the package; the one engine test file that reads a changed file was run (142 passed).
- **Hindi and Hinglish questions were not measured.** Only English filler words are removed, so a Hinglish question keeps words such as "hai" or "ki" and may still not answer in time.
- **The raw-question measurement was not repeated** after 09:25 (each raw question holds the deployed KnowledgeBase for 20 s).
- **The breaker was not changed or measured with a long wait:** 2 failed searches still open it for 120 s. Run 4 logged no breaker event.
- **`docs/DEVOPS-HANDOVER.md` was not updated** with the new setting; `.env.example` was. The existing `.env.example` comment "Unset = 10000" for `VC_KB_TIMEOUT_MS` (the client default is 8000) was left as it is.
- **`scripts/demo.ts` was not run.**
- Nothing was pushed or merged. No `.env` file was edited: the 15 s wait was given to my own local process at launch only.
- **Left running:** the local API of run 4 (port 8787). The harness stop ended its shell but not the server process, and the command to stop it by its recorded process id was refused. Reported to Umesh. A checker that needs port 8787 will find it taken.
- **Leftovers, not deleted:** `mcp/university-kb/node_modules/.t069-falsify/` (7 copies, git-ignored).

## Asks for the checker (outcome, not construction)
1. Prove B1 by what leaves the process, not by reading the function: send full questions through `createStudentKbPort().searchKb` and read `q`. Try hostile input: punctuation only, an all-filler question ("What is it?"), apostrophes straight and curly ("What's the UK's fee?"), numbers ("Top 10 colleges"), mixed case, very long text, Devanagari, Hinglish, an email address or a phone number inside the question, words joined by a hyphen or a slash. The query must never be empty and never hold a word the visitor did not type.
2. Prove B2 by the wait the client really sets: option, env, option over env, 0, a negative number, a fraction, text, a huge number, and a smaller `timeoutMs`. `/ask` and `/route` must keep 4 s and 3.5 s.
3. Prove B3: with no setting the `/search` wait is 4 s; `/route` gets the full question; the anonymous client still cannot call `/ask` or read a session; no guard file and no engine file is in the diff.
4. Attack the weak-match risk: can a question now reach a hit at 1.0 that it should not, for example a one-content-word question ("What about fees?" sends `fees`)? Say what the guards do with it. A finding here is a candidate for the owner, since the score limit is his decision.
5. Judge the outcome line as written at the top: it is not met, and this manifest does not claim it.
6. Long waits on the shared test lock are normal; single test files run without it. Do not delete the falsification copies or anything else outside your own throwaway copy.

## Metrics
Metrics: start=2026-11-22T09:28:15+05:30 end=2026-11-22T10:23:08+05:30 builder_min=54 check_min=unavailable wall_min=unavailable agent_min=unavailable blocked_min=unavailable suite_runs=0 repeat_runs=0 mutations=6 cycle=0 policy=proportional-verification/2026-10-19.17 tokens=unavailable
Start is the branch creation time read from the reflog; the 09:25 gate probe ran just before it.
Sessions: bc92182c-0fa9-4f91-ab58-ed580a3c8ff8
