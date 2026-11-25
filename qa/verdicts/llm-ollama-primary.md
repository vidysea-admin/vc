# Verdict: llm-ollama-primary (Mode A, single check)
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Bound to: D:/vc/.worktrees/vmain-merge (branch wave/vidysea-main-merge), bound head 9feecb55; source f61272e7, tests fc103a03. Checked 2026-11-25 13:42 to 13:50 (+05:30).
Bound-tree check: `git status --short packages/providers` empty and `git diff 9feecb55 -- packages/providers` empty before running; providers blobs index.ts dfcbd60, ollama.test.ts 6bafd15 (match the manifest).

## Check plan
Logic change in one provider (no UI, no auth, no data write): tests + 1 falsification per changed criterion (C1; C2 is a live criterion, no code). Floor recompute: `tick.mjs --route f61272e7^..fc103a03` gave floor null, dual false; manifest Tier L kept (never lowered). Live check per .15: probe first, then extraction, cap 4 calls.

VERDICT: PASS
SCOREBOARD: 2/2 criteria met, 0/0 invariants
TIER: L (as dispatched; one parser call in OllamaProvider.generate, src/index.ts:2072; route floor null)

## C1 PASS
Evidence: my own script (scratch dir outside the repo; outputs in `qa/evidence/llm-ollama-primary/probe*.out.txt`) drove `OllamaProvider.generate` with a stubbed fetch. OK = value returned, ERR = error class.
- clean JSON OK; one fence with tag OK; fence without tag OK; fenced array OK under an array schema.
- bare keys `{answer: "hi"}` OK (accepted now; malformed before f61272e7).
- string VALUE containing a fence, colons, commas, braces: OK, byte for byte equal. Escaped quotes plus key-like text: byte for byte equal. Corruption attempts on the bare-key repair (backslash at end of a string then a bare key; escaped quote then `y: 2`; nested braces and colons inside strings): all parsed with string values intact. An unbalanced inner quote stays OllamaMalformedResponseError.
- prose before the fence, prose after the closing fence, two fenced blocks: ERR OllamaMalformedResponseError. Unterminated fence OK. BOM plus clean OK; BOM plus fence OK.
- empty reply, whitespace only, fence with empty body: ERR OllamaMalformedResponseError.
- 200 KB clean and fenced: about 4 ms. Worst malformed 200 KB inputs (35,000 bare keys; quote soup): 50 to 62 ms. No pathological time.
- Also still rejected (not claimed by the manifest): single quotes, trailing comma, a fence tag containing a digit (json5).
Tests: `ollama.test.ts` 60/60 on the bound tree (my run, under the lock). Typecheck `tsc --noEmit` in packages/providers exit 0 (my run).
Falsification (copy under the scratchpad dir chk-ollama/falsify, junction to node_modules, bound tree untouched): green 60/60 in the copy; only line 2072 set back to `JSON.parse(content)` (the diff is that one line, CRLF kept) gave 6 red, 54 pass: fenced object, fenced array, no-tag fence, the schema-invalid-fence test, bare-key repair, unterminated fence plus BOM. Restored, identical. The 6 match the manifest.

## Schema and chain still judge (point 2)
- `{"answer":5}` bare and fenced -> ModelOutputSchemaError (instanceof true). Not JSON -> OllamaMalformedResponseError ("message.content was not valid JSON").
- FailoverProvider chain [malformed, fenced-valid]: returned the second model's value after 2 calls. Chain [malformed, malformed]: AiUnavailableError after 2 calls (OllamaMalformedResponseError is on the retryable list, index.ts:1386).

## Manifest statement, line by line (point 3)
(1) trim, incl. BOM: true. (2) leading and trailing fence stripped independently, so an unterminated fence parses: true. (3) bare-key repair: true; "before f61272e7 an OllamaMalformedResponseError": true (the mutant run). "Does NOT accept prose before or after, nor two fenced blocks": true. Nothing to correct. Unstated: a fence tag with a digit is not stripped (rejected); harmless.

## Other provider paths (point 4) PASS
f61272e7 changes `packages/providers/src/index.ts` in one hunk (line 2072 plus a comment line) and the tests file; fc103a03 changes only `tests/ollama.test.ts` (28 lines). `parseModelJson` call sites at 757 and 966 are untouched; no other raw `JSON.parse(content)` of a model reply remains in product code (git grep). No sibling path left unexamined.

## C2 PASS (live, my own run)
probe: ollama ok (text chain deepseek-v4.1-flash then glm-5.3-flash; 1 tiny call, HTTP 200, 939 ms).
live: fact extraction through loadTextChainConfig + createProvider + createStudentFactExtractor with an invented sentence (chemistry, Australia; no name, no student data).
- Attempt A: both hops aborted (hop 1 at the 8,025 ms hop timeout; hop 2 cut at 3,966 ms by the 12 s chain deadline) -> extraction threw AiUnavailableError. See ISS-llm-ollama-primary-1.
- Attempt B: deepseek-v4.1-flash, HTTP 200, 2,998 ms, fenced reply (783 chars), 3 facts kept (target_country, intended_major, intake_year), no schema-invalid events.
4 live HTTP calls in total.

## "Does not prove" list: judgement
The listed gaps are accurate. Missing for a release decision:
(a) timing: one of my two extraction attempts failed on the 8 s hop timeout and 12 s deadline, so after one slow hop the chain has no real second chance (filed, medium). C2 is one pass, not a rate.
(b) B13: production chat text reaches the Ollama service only when the chain is switched on. B13 (a) says a processor not in the signed register gets no production student text, and no code gate here enforces that. This is a release-gate matter outside this unit.
(c) Hindi untested (already listed).

FAILURES: none
CAPABILITY-COVERAGE: 1/1 rows reproduced (C1; C2 has no code edit)
LIVE-BROWSER: not-applicable (no UI path changed)
ISSUES-WRITTEN: ISS-llm-ollama-primary-1
EXECUTOR: claude-sonnet-subagent (checker: claude-sonnet-subagent)
EXPLANATION: The one-line swap makes the native provider accept fenced JSON, and everything else behaves as the shared parser does on the other paths; wrong shapes still reach the caller's schema, malformed replies still raise the Ollama error and the chain moves on, and the live extraction passed on its second attempt. The first attempt's timeout is a separate reliability finding, not a defect of this change. The inbox line on the B13 register was left unfolded: it is a CRITICAL amendment (production student data to an external processor, signature-gated by B13) and not this unit's subject.
Metrics: start=2026-11-25T13:42:54+05:30 end=2026-11-25T13:51:00+05:30 wall_min=8 agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=0 mutations=2 cycle=0 resumes=0 tokens=unavailable policy=proportional-verification/2026-11-22.19 check_s=486 mutants=0 defects_unit=0 defects_6c=0
