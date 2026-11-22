# host-proxy-ref (T-071) builder precheck, code head 492444f9

Branch `wave/host-proxy-ref`, code head `492444f9` (the repair after the senior review). Check base 9256b85a; D3.15 scope diff base 4aea79fe.
Run 2026-11-22 20:15 to 20:25 (`date -Iseconds` in the batch log), in ONE lock acquisition together with the 17 mutants of `falsify-492444f.md`:
`VC_TESTLOCK_RAM_RETRIES=2 VC_TESTLOCK_RAM_RETRY_SLEEP_SECS=20 VC_TESTLOCK_TIMEOUT_SECS=7200 bash D:/vc/scripts/vc-testlock.sh bash <scratch>/final.sh`.
The batch ran on the committed head: the commit 492444f9 was made first and the four product files were clean in `git status --short` when the batch started. Each command ran under `timeout`, wrote to a file, and was never piped to tail or head. Statuses, counts and lengths only; no key, token, cookie, address or student text.

Commands, in order (apps/api first, then apps/widget):
1. `pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts`
2. `pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/partners.test.ts`
3. `pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/partner-voice.test.ts`
4. `pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/partner-openapi.test.ts`
5. `pnpm exec tsc --noEmit`
6. `node --check host-proxy/vc-host-proxy.js` (apps/widget)
7. `node --test --test-timeout=60000 --test-force-exit tests/config.test.js` (apps/widget)

| # | File | tests | pass | fail | skipped | exit |
|---|---|---|---|---|---|---|
| 1 | tests/host-proxy-contract.test.ts | 67 | 67 | 0 | 0 | 0 |
| 2 | tests/partners.test.ts | 78 | 78 | 0 | 0 | 0 |
| 3 | tests/partner-voice.test.ts | 40 | 40 | 0 | 0 | 0 |
| 4 | tests/partner-openapi.test.ts | 15 | 15 | 0 | 0 | 0 |
| 5 | tsc --noEmit (apps/api) | n/a | n/a | 0 errors (output 0 bytes) | n/a | 0 |
| 6 | node --check host-proxy/vc-host-proxy.js | n/a | n/a | n/a | n/a | 0 |
| 7 | apps/widget tests/config.test.js | 12 | 12 | 0 | 0 | 0 |

No run was killed for memory (no exit 134 or 137, no heap error). 67 tests in command 1 are the 63 of the earlier head 75a44eac plus 4 new ones (below).

## Per clause (test names start with the spec behaviour id)
| Clause | Tests in `tests/host-proxy-contract.test.ts` | Result |
|---|---|---|
| D3.1 seven routes, nothing else | HP-1 (four tests), HP-12 (route table matches the full path), HP-17 (mounted path, the full path outside the base path, an odd `originalUrl`) | pass |
| D3.2 identity only from the session | HP-2 (three Part A, two Part B) | pass |
| D3.3 headers built from nothing | HP-3 (two Part A, one Part B) | pass |
| D3.4 key never leaves the server | HP-4 (six tests); HP-15 scan | pass |
| D3.5 unknown age and consent left out | HP-5 (Part A, Part B) | pass |
| D3.6 VC's answer reaches the widget | HP-6 (five tests, Part B 429 and revoked key) | pass |
| D3.7 refused before upstream, in order | HP-7 (four tests) | pass |
| D3.8 one plain 502 | HP-8 (five Part A incl. the new hung key function test, one Part B) | pass |
| D3.9 only allow-listed body fields | HP-10 (three Part A, Part B), HP-9 | pass |
| D3.10 voice mint | HP-11 (three Part A, Part B) | pass |
| D3.11 no CORS | HP-13 | pass |
| D3.12 logs | HP-16 (two tests) | pass |
| D3.13 real chat API | Part B tests incl. HP-14 whole widget journey | pass |
| D3.14 documents corrected in place | HP-15 (three tests) | pass |
| D3.15 scope and isolation | test "D3.15: nothing but this test imports the handler ..." and commands 2 to 4 and 7 as canaries | pass |

## The repair round (review findings, each proven before any code change)
Review file: `qa/evidence/host-proxy-ref/senior-review.md` (verdict Warning, head reviewed 75a44eac).
- H1 mounted path. Red first: the new test "HP-17: mounted on a path (the framework strips it from req.url and keeps originalUrl) ..." failed on 75a44eac code with `404 !== 200`. Then `nodeHandler` was made to pass `req.originalUrl` when it is a non-empty string. Two companion tests passed on both heads by design (a full path outside the base path is 404 with no session lookup and no upstream call; an empty or non-string `originalUrl` is ignored) and the earlier HP-17 test (a bare `node:http` request with no `originalUrl`) stayed green.
- H2 a key function that never settles. D3.8 lists a throwing key function as a failure; it names no bound for one that never settles. I treated it as covered (as the maker's follow-up said). Red first: "HP-8: a key function that never settles gives the plain 502 within the session timeout, with no upstream call" failed with "the answer did not arrive" (hung until the test's own 2.5 s guard). Then the key function got the session timer.
- H3 three guide sentences in `docs/partner-integration.md` (mount on the base path only; student ids with an at-sign, a plus or a colon get 401; `SameSite=Lax` or stricter). No code. The red run of H1 and H2 (67 tests, 65 pass, 2 fail, exit 1: exactly the two new tests above) was a separate lock call at about 20:08, taken before the handler edit; its log is in the session scratchpad, not committed.

## D3.15 whitelist and isolation, on the final commits
- `git -C D:/vc/.worktrees/host-proxy-ref diff --name-only 4aea79fe HEAD`: product and test files are exactly `apps/api/tests/host-proxy-contract.test.ts`, `apps/widget/README.md`, `apps/widget/host-proxy/vc-host-proxy.js`, `docs/partner-integration.md`; the rest are the unit's own plan, checker, evidence, manifest and stage-log files (see the list in the manifest).
- `git grep -n "host-proxy" -- apps/api/src packages mcp apps/widget/src apps/widget/package.json package.json '*package.json' apps/widget/nginx-widget.conf.snippet infra/ubuntu/nginx-vc.conf`: no match (exit 1).
- `git ls-files | grep vc-host-proxy`: one file, `apps/widget/host-proxy/vc-host-proxy.js` (498 lines).
- Key and address scans over the four changed files at 492444f9: address shape, key shape (`vck_<kind>_...`), a 43-character secret-like token and a `Bearer <20+ characters>` literal each have 0 matches; no `.env` read.
