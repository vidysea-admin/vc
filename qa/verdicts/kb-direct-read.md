# Verdict: kb-direct-read (Mode A, dual check, coordinator A)
Cycle checked: 0
Policy-Version: proportional-verification/2026-11-22.19
Bound to: D:/vc/.worktrees/vmain-merge (branch wave/vidysea-main-merge), bound head 1428f0c5bbb315f207c04617948f2ced03a8a20e, base 9feecb55. Checked 2026-11-25 14:44 to 15:15 (+05:30; start from the first scratch folder, end from the shell clock). HEAD has since moved by qa-only commits; `git diff 1428f0c5 HEAD -- packages mcp apps` is empty, so the three product files are the bound blobs.

## Check plan
Tier L (tenancy trigger `mcp/university-kb/src/kb-direct.ts:313`, a read of another system's multi-tenant database from a public anonymous surface). Floor recompute: `tick.mjs --route 9feecb55..1428f0c5` gives floor null, dual false; the manifest's L and its cited trigger stand. Plan: (1) the handle (`openKbReadOnlyDb`) by own probes, live and fake; (2) `kb-direct` by own hostile fixtures (tenant, visibility, validity, ceilings); (3) the launcher differential, head versus base, in service mode; (4) the three suites and typecheck on an archive of the bound head; (5) one live read-only run through the real launcher path, 8 searches, counts and codes only; (6) one falsification per criterion, each in its own copy. I did not reuse the maker's pre-checks as proof.

VERDICT: PASS
SCOREBOARD: 12/12 criteria met
TIER: L (as dispatched)

## C1 PASS (read-only handle, four collections)
- Probe p1: every database name except the KB one is refused (including the VC and Pathlynks databases), the driver's `.db(` is never reached for a refused name, and only the four named collections open; any other name is refused. Live: the handle lists one database and four collections. Falsification: `collectionAllowed` made always true: the "every other collection is refused" test goes red; restored.
## C2 PASS (no write path)
- The handle is frozen and exposes find and countDocuments only; no aggregate. Static scan of `kb-direct.ts`: no write verb, exactly one find call site. Live command monitor: 0 of all commands carried a write-ish key. Falsification: `aggregate: true` in the facade flags: the "exposes exactly find and countDocuments" test goes red; restored.
## C3 PASS (tenant isolation)
- Foreign-tenant rows planted in each of the four collections, with a database that ignores the filter: result `unavailable`, never a hit. Hostile tenant values (objects, operators, arrays, empty) refused. Operator keys typed in visitor text never become filter keys. Live: a made-up tenant gave 0 hits, and the tenant was in 100% of find filters of both runs. Falsification: the per-row tenant check removed: the "hostile database" test goes red; restored.
## C4 PASS (ranking parity)
- Parity fixtures against the service-side order, plus the k clamp (probe p6). Falsification: score denominator changed by one: the parity test goes red; restored.
## C5 PASS (fail-closed visibility)
- 14 source kinds x 10 consent shapes x 20 session variants, in search and in `sources()`: every hidden shape hidden, only the allowed shape visible. A review row hides its session (count-only log). 300 hidden higher-scoring sessions did not hide the visible hit. Falsification: consent reduced to "is an object": the "every hostile row returns nothing" test goes red; restored.
## C6 PASS (turn validity)
- Turns with no text, a reversed span, non-finite times, wrong types are dropped and counted. Falsification: span check replaced by `true`: the "turn with no text" test goes red; restored.
## C7 PASS (ceilings and deadline)
- 8000 characters ok, 8001 refused; 512 per token ok, 513 refused; 48 tokens used, the rest ignored. Candidates 4999 and 5000 ok, 5001 `unavailable`; the text ceiling likewise. One deadline across open and reads, capped at 5000 ms. The in-flight slot is freed after a sync throw, a reject, an undefined result, a never-settling open and a never-settling read; the 5th concurrent search gets `circuit_open`. Live: maxTimeMS and a row limit on every find. Falsification: maxTimeMS removed from the find options: the "every recorded find has maxTimeMS and a limit" test goes red; restored.
## C8 PASS (database name pinned)
- Any value except the KB name is refused at launch with no echo of the value; 17 environment sets give the same result as base in service mode. Falsification: the refusal made unreachable: test (c) goes red; restored.
## C9 PASS (opt-in, service mode unchanged)
- Bad `VC_KB_SOURCE` and bad tenant refused without echo. Service-mode differential, head versus base: 17 of 17 sets identical for head, head with `service` and head with an empty value. Falsification: the bad-source throw replaced by `return "service"`: test (d) goes red; restored.
## C10 PASS (no leakage)
- The port is search-only; `sources()` returns `{id, kind}` only; driver error text never appears in results or logs (reason codes only). Falsification: `consent` added to the `sources()` row: the shape test goes red; restored.
## C11 PASS (shape drift)
- A turns sample lacking a field gives `unavailable` with a drift code, not a crash or empty hits. Falsification: drift check disabled: the "a turns sample lacking a field" test goes red; restored.
## C12 PASS (live, read-only, bounded)
- Through the real launcher path, 8 of 8 searches: 3 plain, 1 hostile (operators and a shell string), 1 wide (48 tokens used), 1 after stop, 1 made-up tenant, plus one cold start. Only the KB database and the four collections were touched; one client for the process, closed on stop; no write-ish key; no setting echo in results or console; maxTimeMS on every find. Falsification of the mechanism: the per-operation `timeoutMS` copy removed: the "with a maxTimeMS and no timeoutMS the handle sends" test goes red; restored.

## Trees and runs
Archive of 1428f0c5 with node_modules junctions: db 178, kb 68, api 52 tests pass; `tsc` exit 0 for all three. 12 mutants in isolated copies, each pattern matched once, green before, red after, restored byte-identical (sha checked). Base for the differential is 9feecb55; `main.ts` is identical at 3d2b0713.

## Not checked
Server-side kill of an abandoned cursor; getMore carries no maxTimeMS (7 of 34 data commands; bounded client-side); `$readPreference` not seen on the wire; database-side protection for this path (KB read contract section 9; the code only issues find); latency from the production network; corpus growth; a connect slower than the deadline at cold start; 256-read ceiling combined with many hidden sessions; browser or HTTP end to end beyond the 52 tests.

## Blindness
`git log` subjects showed that the other coordinator had committed a verdict. I did not open its verdict, checkpoint or folder, and counted none of its evidence; my judgment was formed first.

PROPOSED-ISSUE: low - the facade accepts a find with no limit and a timeoutMS far above maxTimeMS; kb-direct always sets both. Evidence: probe p1.
PROPOSED-ISSUE: low - getMore carries no maxTimeMS on the wire; bounded by the client deadline (disclosed in the manifest). Evidence: command monitor, 7 of 34.
PROPOSED-ISSUE: info - `$readPreference` was not observed on the wire; topology dependent. Evidence: live monitor, mode null.
PROPOSED-ISSUE: low - the local `.db()` handle for the VC database and every live hit tagged unknown (paraphrase-only) are disclosed in the manifest; keep them visible in the release note. Evidence: manifest "does not prove".
PROPOSED-ISSUE: info - wording: plan C7 says over-long token lists are refused; the code uses the first 48 and ignores the rest (a tightening, recorded in the manifest).

Metrics: start=2026-11-25T14:44:05+05:30 end=2026-11-25T15:15:34+05:30 blocked_min=3 mutations=12 cycle=0 resumes=0 live_searches=8 policy=proportional-verification/2026-11-22.19
