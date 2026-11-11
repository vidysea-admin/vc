import datetime
import hashlib
import json
import pathlib
import re
import subprocess
import time

ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = pathlib.Path(__file__).resolve().parent
record = json.loads((OUT / 'revalidation-a.json').read_text())
verdict = ROOT / 'qa/verdicts/authority-guard-120-121.a.md'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(verdict) == record['previous_verdict_sha256'], 'Concurrent verdict edit; preserve it'
manifest = ROOT / 'qa/manifests/authority-guard-120-121.md'
if sha(manifest) != record['manifest_sha256']:
    # A concurrent maker added the four remaining Metrics fields. Re-pin only
    # after verifying the precise metadata delta and freshly linting readiness.
    saved = (OUT / 'manifest-at-format-fixup-a.md').read_text().splitlines()
    latest = manifest.read_text().splitlines()
    assert [s for s in saved if not s.startswith('Metrics:')] == [s for s in latest if not s.startswith('Metrics:')]
    old_metric = next(s for s in saved if s.startswith('Metrics:'))
    new_metric = next(s for s in latest if s.startswith('Metrics:'))
    assert new_metric == old_metric.replace(
        'policy=proportional-verification/2026-10-19.17.',
        'policy=proportional-verification/2026-10-19.17 check_s=0 mutants=0 defects_unit=0 defects_6c=0.')
    fresh = {}
    for label, args in [
        ('manifest-lint', ['node', 'C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs', '--lint-manifest', str(manifest.relative_to(ROOT))]),
        ('policy', ['node', 'C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs', '--policy-check']),
        ('scope', ['git', 'diff', '--check', '--', *record['source']]),
    ]:
        t = time.monotonic()
        result = subprocess.run(args, cwd=ROOT, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, timeout=60)
        log = OUT / (label + '-latest-a.log')
        log.write_bytes(result.stdout)
        fresh[label] = dict(argv=args, exit=result.returncode,
                            output=result.stdout.decode('utf-8', 'replace'),
                            seconds=round(time.monotonic() - t, 3), sha256=sha(log))
        assert result.returncode == 0, fresh[label]
    record['previous_manifest_sha256'] = record['manifest_sha256']
    record['manifest_sha256'] = sha(manifest)
    record['latest_readiness_commands'] = fresh
    record['metadata_delta'] = dict(old=old_metric, new=new_metric)
    (OUT / 'manifest-latest-a.md').write_bytes(manifest.read_bytes())
    (OUT / 'readiness-latest-a.json').write_text(json.dumps(record, indent=2), encoding='utf-8')
assert sha(manifest) == record['manifest_sha256']
assert all(sha(ROOT / f) == h for f, h in record['initial_inputs'].items())
end = datetime.datetime.now().astimezone()
start = datetime.datetime.fromisoformat(record['start'])
wall = round((end - start).total_seconds() / 60, 3)
text = '''# authority-guard-120-121 — independent checker A, final disposition

Cycle checked: 0
Policy-Version: proportional-verification/2026-10-19.17
Adapter: codex-native/2026-10-05.3
VERDICT: PASS
Terminal: completed independent checker A acceptance of the approved smaller guard only.

The maker's readiness FORMAT-FIXUP is accepted. All three former lint errors are resolved; current manifest lint, policy check and scoped diff check exit 0. A1-A5 and all five mandatory falsification floors are evidenced. No in-scope product defect was found. This is one required coordinator verdict, not dual-check completion, issue closure, full B15/B23 compliance, or T052 release approval.

CHECK-PLAN: A1 actual summary selector/legacy/tenant/owned undo -> DB suite + A-owned driver assertion + selector falsifier; A2 graph private wiring/zero stale leaves/winner preservation -> persistence suite + wiring falsifier; A3 original capture/publication/resume/recovery/inspect/replay -> erasure suite + five A-owned held-state controls + publication falsifier; A4 normal lifecycle/replay/legacy/deadline/concurrency -> affected suites + legacy falsifier; A5 source/scope/downstream compilation -> exact pins, four affected test files, DB/engine types, validator, type falsifier, manifest/policy checks.

SERIAL: the assigned independent checker applied the installed checker, senior-software-engineer and data-engineer instructions itself. This task expressly forbids recursive delegation; no additional specialist agent or model substitution is claimed. Earlier floor mutants ran serially in five distinct A-owned copies. All earlier test/type/validator executions used the byte-verified existing `scripts/vc-testlock.sh`; the current format repair runs read-only identity/lint checks and no test/type commands. No lock setting changed, no holder was killed, and no new budget or reset of historical T052 cycles is claimed.

## Readiness repair and evidence reuse

Initial A verdict was BLOCKED solely on `no-pre-check`, `dual-no-trigger`, and `builder-suite`. Its exact bytes are preserved at `qa/evidence/authority-guard-120-121-a-format-fixup-20261111/verdict-before-format-fixup-a.md` (SHA256 `__OLD_SHA__`). Original A logs/controls/copies and the earlier blocked evidence were left intact. No product failure cycle or resume was charged for this metadata repair.

Current manifest remains `ready-for-check`, cycle 0, pin `.17` / adapter `.3`, Tier L, dual required. It supplies parseable Pre-check[A1-A5] records, the real `dual-trigger: security packages/db/src/facts.ts:820`, and reconciles full `suite_runs=0` with the retained scoped execution history. Exact source/test hashes still match all seven final pins. The older BLOCKED result was correct for the then-invalid manifest; it is superseded only as the current disposition, not erased as history.

The prior A executions are reused under the same-checker format-repair rule, not substituted by plan approval, builder green or peer results. Fresh readback verified **259/259** original tracked source/test/config/script/lock inputs, **16/16** skill fixtures, all **six A-owned QA trees** (275 expected files each, with only the two recorded A-owned test additions), both saved control-test hashes, all restored mutation bytes, runtime **Node v24.13.1 / Windows**, and **230/230** recorded dependency-junction targets. The pnpm lock, package/TS configurations, scope/selection and actual links match. This verifies the saved runtime/dependency graph and lock identities; it does not invent historical hashes of every transitive installed package blob. No input change invalidated an affected execution. No product tests, typechecks or mutants were repeated merely for metadata repair.

Fresh commands from `D:/vc/.worktrees/vc-completion`:

| Command | Exit / exact output |
| --- | --- |
| `node C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs --policy-check` | 0; `proportional-verification/2026-10-19.17 targets=2 drift=0 mode=--policy-check` |
| `node C:/Users/Lenovo/.agents/skills/maker/tools/tick.mjs --lint-manifest qa/manifests/authority-guard-120-121.md` | 0; empty stdout/stderr |
| `git diff --check -- packages/db/src/collections.ts packages/db/src/facts.ts packages/engine/src/scribe/nodes.ts packages/engine/src/scribe/graph.ts packages/db/tests/facts.test.ts packages/engine/tests/scribe-persistence.test.ts packages/engine/tests/scribe-erasure-fence.test.ts` | 0; empty stdout/stderr |
| `python qa/evidence/authority-guard-120-121-a-format-fixup-20261111/validate-a.py` | 0; `Ready cycle 0; lint/policy/scope exit 0; original inputs 259 + fixtures 16 unchanged; six QA trees verified.` |

Machine-readable command argv/cwd/output/time, log hashes, reusable identity closure and copy/link checks: `qa/evidence/authority-guard-120-121-a-format-fixup-20261111/revalidation-a.json`. During finalization the maker appended four Metrics fields on manifest line 111; the pre-write identity guard detected the changed raw pin and wrote no verdict from stale readiness. A fresh exact delta check found only that Metrics suffix, re-ran lint/policy/scope (all exit 0), and recorded the final pin and snapshot in `readiness-latest-a.json` / `manifest-latest-a.md` beside the original revalidation. Product inputs remain unchanged. No peer verdict/evidence was read. No automated verdict-lint PASS is claimed: the prior attempted `--lint-verdict` is unsupported; required verdict fields are checked explicitly below.

## Exact checked state

CHECKED-STATE: HEAD `52a877e8bf1e7242ba4072617b700b44e9eb5748`; manifest raw SHA256 `__MANIFEST_SHA__`; A source digest `edc5c00329add79877018c182444a12ef54f6df14575f5a6e6782941332b7adb` (SHA256 of sorted path + space + raw SHA256 joined by LF). The maker's differently defined state identity is not substituted for these raw pins.

| Pinned existing file | SHA256 |
| --- | --- |
| `packages/db/src/collections.ts` | `c34396cf0423411064af8639f0efbd0fc68fe712f85083444af0a9f7bcef33de` |
| `packages/db/src/facts.ts` | `acc3c1b81b68cd74935374c88a851f5b8e45ead5fe38e12fda7aac7b82a344d7` |
| `packages/engine/src/scribe/nodes.ts` | `a06b771b9ab9063b99397060b06f4872cb2b1bca96e98c78c8a60e1a70f5449a` |
| `packages/engine/src/scribe/graph.ts` | `5d209721bb30f002d41828809003345c8212b1f49aa5fbca833ecb5fc72a662d` |
| `packages/db/tests/facts.test.ts` | `febbda3910273a787eb9544583926f1da31c6df0f9217e002461184ab511605d` |
| `packages/engine/tests/scribe-persistence.test.ts` | `550bbcc55413bbbcf0bcb7efba7a15af548d597411dde63185beccc86972e4c5` |
| `packages/engine/tests/scribe-erasure-fence.test.ts` | `273338ae88b396e5636109cb1eef9c5c8a92946381a42c92d530c7533105219d` |

Installed hashes freshly match the final manifest: maker `236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39`; checker `835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1`. Approved original plan SHA256 `31538758812f5e836ee70dce5c61ccea3a18ab13a2f2271d49636b4ff7864caa` and permitted independent plan review SHA256 `873fa65c61d40cf67d7d545f514f3deb903d54dc2882b9a14b4f356b8096a5ba` match disk. Architecture, D-012/D-016, relevant contract and brain persistence routing were consulted. No hook firing, managed-interception guarantee or adoption by another session is claimed.

## Own completed acceptance executions, reused with matching identities

All following executions belong to the earlier **same checker A** attempt and remain valid after the identity checks above. They ran in `qa/evidence/authority-guard-120-121-a/copy`, with prefix `"C:/Program Files/Git/bin/bash.exe" scripts/vc-testlock.sh`. Their unmodified logs are under `qa/evidence/authority-guard-120-121-a/`; current raw log hashes and terminal tails are in the revalidation JSON.

| Command after lock prefix | Exit / terminal output | Own raw log |
| --- | --- | --- |
| `pnpm --filter @vc/db exec tsx --test tests/facts.test.ts tests/db-scope.test.ts` | 0; tests 74, pass 74, fail/cancelled/skipped 0 | `db-green-a.log` |
| `pnpm --filter @vc/engine exec tsx --test tests/scribe-persistence.test.ts tests/scribe-erasure-fence.test.ts` | 0; tests 66, pass 66, fail/cancelled/skipped 0 | `engine-green-fixtures-a.log` |
| `pnpm --filter @vc/db typecheck` | 0; `tsc --noEmit` | `db-types-a.log` |
| `pnpm --filter @vc/engine typecheck` | 0; `tsc --noEmit && tsc --noEmit -p evals/tsconfig.json && tsc --noEmit -p scripts/tsconfig.json` | `engine-types-a.log` |
| `python contracts/verify_contracts.py` | 0; `verify_contracts: no frozen contracts yet (research phase) -- PASS by vacuity` | `contracts-a.log` |
| `pnpm --filter @vc/db exec tsx --test '--test-name-pattern=checker A independent' tests/facts.test.ts` | 0; tests 1, pass 1, fail/cancelled/skipped 0 | `own-db-executed-a.log` |
| `pnpm --filter @vc/engine exec tsx --test '--test-name-pattern=checker A independent' tests/scribe-erasure-fence.test.ts` | 0; tests 5, pass 5, fail/cancelled/skipped 0 | `own-engine-executed-a.log` |

- **A1 PASS:** held actual summary update rejects stale identity with `SessionRowMissingError`, preserving the whole independently written winner row byte-for-byte. Stamp-once/recreation/unchanged ensure return shape, missing versus legacy, absent/absent and both string/absent mismatch directions, intentionally omitted library expectation, tenant/student scope and stale owned-undo controls pass. A's additional driver assertion directly sees the original identity in the mutation selector.
- **A2 PASS, bounded held-summary path:** direct `writeApproved` and actual start -> approve resume hold the summary driver across actual request/double-confirm/approver/purge/verified zero residue/simulated release/identical public-consent regrant/recreation. Reached assertions require refusal, **0 stale facts, 0 stale edges, 0 stale claims**, exact winner row and checkpoint preservation. Summary precedes facts. The refused-before-fact-insert compensation control validates owned summary undo without an active fence; it does not certify P2 leaf compensation.
- **A3 PASS:** final materialized start read with missing/recreated row; first approval/recovery/inspect read; recovery under-lease reread; duplicate-claim winner/already-resolved; unreadable capture; wrong student/session/thread binding; and concurrent invocation controls pass. A's own five-mode controls independently use actual purge/regrant and compare the replacement row/checkpoint and zero stale claim/fact/edge counts. Outcomes are exactly fenced or `ProviderAuthorizationRefusedError`, with no old request/result/summary/facts/decision published.
- **A4 PASS:** normal start/approve/written, pending/completed inspect, replay, null recovery, extra thread without marker rotation, legacy compatibility, concurrent original identities and existing shortened/unfenced deadline, no-consent/crisis, withheld-summary, cited-fact/index/tenant assertions remain green. Existing assertions are retained; the relevant two transcript fixtures use the in-process MongoDBSaver. No shared fake or contract was weakened.
- **A5 PASS:** scoped 140 affected + 6 A-owned checks, both downstream typechecks, vacuous validator, all five falsification floors, source/scope pins and corrected readiness are complete. No full suite was run. FakeProvider/in-process fake Mongo/real MongoDBSaver/local skill fixtures establish this library behavior, not live/API/UX or full privacy outcomes.

## Five mandatory falsification floors

Original serial execution records: `qa/evidence/authority-guard-120-121-a/falsification-a.json` and `falsify-a.py`; five distinct `mutant-A*` trees. Exact argv/cwd/time/hash/log records are preserved and embedded by reference/hash in current revalidation evidence. Every exact command was GREEN, one cause was falsified, the intended assertion was RED, bytes restored in `finally`, then the exact command GREEN again. All restored tree inputs have now been rehashed. No setup/import failure counts as a killed mutant, and no extra mutant beyond the five-criterion floor was run.

| Criterion / falsifier | Exact command after lock prefix | GREEN -> intended RED -> restored GREEN |
| --- | --- | --- |
| A1 remove actual summary incarnation selector | `pnpm --filter @vc/db exec tsx --test '--test-name-pattern=held STALE recordApprovedSessionSummary|checker A independent' tests/facts.test.ts` | 0 -> 1 -> 0; 2 tests, 2 intended failures: stale write accepted and original driver identity absent |
| A2 drop node-to-summary captured incarnation | `pnpm --filter @vc/engine exec tsx --test '--test-name-pattern=ISS-120 A2 graph' tests/scribe-persistence.test.ts` | 0 -> 1 -> 0; 1 intended failure: `no stale facts`, 2 versus 0 |
| A3 drop only final readOutcome authorization | `pnpm --filter @vc/engine exec tsx --test '--test-name-pattern=checker A independent: start|ISS-121 A3: a startScribe' tests/scribe-erasure-fence.test.ts` | 0 -> 1 -> 0; 2 intended failures: old awaiting_approval request contains private payload instead of fenced/refused |
| A4 make explicit legacy predicate require presence | `pnpm --filter @vc/db exec tsx --test '--test-name-pattern=ISS-120 A4 positive controls' tests/facts.test.ts` | 0 -> 1 -> 0; legitimate legacy summary raises `SessionRowMissingError` at test line 926 |
| A5 falsify optional incarnation schema type to number | `pnpm --filter @vc/db typecheck` | 0 -> 2 -> 0; intended TS2322 at facts.ts:698 and TS2345 selector errors |

Logs use names `<A1-selector|A2-wiring|A3-publication|A4-legacy|A5-types>-<green|red|restored>-a.log` in the original A evidence directory. Each original and restored source SHA256 matches, not merely the test result.

## Completed engineering and data review

**Senior engineering lens — Approve for this bounded guard.** Completed review covered all four product diffs and three test diffs, tenant scoping, private graph/dependency binding, capture timing, start/resume/recovery/inspect/readOutcome/writeApproved and callers. The actual mutation selector at facts.ts:820 binds the captured expectation; the invocation-local authority at graph.ts:84/128 persists through outer publication and is checked before/after writes. Resume at graph.ts:953 and inspect at :1225 capture before state reads. The summary undo in nodes.ts:1683 and facts.ts:891 retains its own stamp and row expectation, protecting a replacement winner. No raw input/checkpoint/config field becomes authority. No in-scope finding above 80% confidence was found. Current targeted readback agrees with the prior full source review; all reviewed source inputs are unchanged. This is A's completed lens, not a separately delegated specialist verdict.

**Data engineering lens — Approve for the bounded path, with P1/P2 retained.** Synthetic fixture: 3 transcript turns, 2 candidate facts. The held-summary erased lifecycle measures zero old residue before regrant, zero stale writes after release, full winner bytes and checkpoint survival. Ensure preserves identity on retry/additional thread and rotates on real recreation; tenant/student data do not cross. Optional marker introduces no index/migration and leaves D-012 fact identity/content-hash replay semantics intact. A missing/unreadable capture cannot downgrade to legacy or omit the graph expectation. There is no observed count-loss/growth defect inside this path. P2 prevents any broader erasure completion conclusion. V3.3 portal/entity-resolution instruments are inapplicable to this counselling race guard.

## Retained limits and exclusions

- **P2 remains open:** `ISS-authority-guard-P2` at qa/issues.jsonl:1001, verified read-only. A held driver inside applyApprovedDiff after summary success lacks original row authority and may land stale facts/edges after simulated release/regrant. Outer refusal/owned summary undo cannot remove leaves it does not own. No full B15/B23 or ISS-120/121/T052 closure follows from this PASS.
- **P1 retained by explicit user direction:** exportStudent returns the raw non-secret SessionDoc marker. No erasure.ts/export-policy edit or B23.6 compliance approval is implied; no externally supplied authority or secret capability is accepted.
- Legacy absent==absent cannot distinguish two independently recreated unstamped legacy rows. The marker supplements consent/history/fence; it is not the broader persisted production grant-incarnation writer required by B23.2.
- Existing broader created-row/thread cleanup and stale rejection-audit ownership limits remain. D-016 deadlines and the real 90 s technical fence hold are unchanged. Tests advance the fence-release **input clock** and show defense in depth under a synthetic schedule, not failure of the real hold guarantee.
- Root remains paused/protected. No peer verdict/checkpoint/evidence was opened. No product/original-test/manifest/ledger/contract/architecture/history/model/dependency changes, production/live/provider/secrets/network, commits or pushes occurred. Only this A verdict and A-labelled QA evidence were written. The explicit handoff prohibits the usual landplane commit/history actions, so none is attempted.

SCOREBOARD: A1-A5 PASS (5/5); mandatory falsification floors 5/5 rejected and restored GREEN; 140 affected + 6 independently authored A controls; DB/engine types PASS; validator PASS by vacuity; readiness/policy/scope PASS; 0 in-scope product findings.
FAILURES: none in the approved scope. Historical three readiness errors resolved; P1/P2 and broader privacy obligations are not waived.
REMAINING: none for checker A's bounded acceptance. Required checker B result remains intentionally unknown; both independent PASS verdicts are needed for dual completion. Full privacy/T052 and residual work require separate acceptance.
LIVE-BROWSER: not applicable — library-only fake-DB surface, no UI/live authorization.
ISSUES-WRITTEN: none; canonical P2 row read only, ISS-120/121 remain open.

Metrics: start=__START__ end=__END__ wall_min=__WALL__ agent_min=unavailable blocked_min=0 suite_runs=0 repeat_runs=14 mutations=5 cycle=0 resumes=0 tokens=unavailable builder_min=28.1 check_min=unavailable maker_tokens=unavailable checker_tokens=unavailable policy=proportional-verification/2026-10-19.17 check_s=unavailable mutants=0 defects_unit=0 defects_6c=0

Metrics scope: this latest `start/end/wall_min` measures the saved format-revalidation/finalization interval; initial context/source inspection is excluded and complete dispatch/aggregate `check_s/check_min` is unavailable. The initial independent A execution interval was 16.45 min and is preserved verbatim in the BLOCKED snapshot; it is not reset or replaced by this interval. Fresh command step timings are in `revalidation-a.json`; saved falsification subprocesses total 50.200 s. `repeat_runs=14`, `mutations=5`, full `suite_runs=0`, fix cycle/resumes are retained cumulative counters; this format repair adds zero test/type/falsification executions. Prior history includes 20 scoped test-command executions (2 fixture-failed + 2 no-matching-assertion setup attempts included), 5 typecheck executions and 1 validator. Full dispatch-to-verdict and token telemetry are unknown, not zero. Builder timing is attributed maker data, not A's independent measurement. No extra old-T052 allowance is asserted.
'''
text = text.replace('__OLD_SHA__', record['previous_verdict_sha256']).replace('__MANIFEST_SHA__', record['manifest_sha256'])
text = text.replace('__START__', record['start']).replace('__END__', end.isoformat()).replace('__WALL__', str(wall))
for field in ['Cycle checked:', 'Policy-Version:', 'VERDICT: PASS', 'CHECK-PLAN:',
              'SCOREBOARD:', 'CHECKED-STATE:', 'FAILURES:', 'REMAINING:',
              'LIVE-BROWSER:', 'ISSUES-WRITTEN:', 'Metrics:']:
    assert field in text
assert len(re.findall(r'^VERDICT:', text, re.M)) == 1
verdict.write_text(text, encoding='utf-8')
(OUT / 'final-verdict-a.json').write_text(json.dumps(dict(
    verdict=str(verdict.relative_to(ROOT)), sha256=sha(verdict),
    written_at=end.isoformat(), source_digest=record['source_digest'],
    manifest_sha256=record['manifest_sha256'], verdict_fields_valid=True,
    unchanged_original_inputs=259, own_previous_verdict_preserved=True,
    product_checks_reexecuted=0), indent=2), encoding='utf-8')
print('VERDICT: PASS; cycle 0; A1-A5 and five floors complete; original BLOCKED preserved; no product rerun.')
print('Verdict SHA256', sha(verdict))
