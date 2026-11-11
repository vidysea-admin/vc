# RP-EVAL offline implementation plan — 2026-11-11

**Verdict: PLAN APPROVE — the concrete, constrained plan below.**

This approves an implementation plan for runnable offline counsellor B22 collection tooling. It is not an implementation PASS, an expert-quality result, B22-S acceptance, or a release verdict. No source, tests, runtime, provider, DB, commit, root-product state or delivery-registry state was changed in this review. The only authored artifact is this requested verdict.

## Review identity, instructions and evidence

- Managed task `eval-plan`, owner `eval-plan`, run `eval-plan-20261111`, attempt `attempt1`, parent workflow `draft-eval-admission-20261111`, feature `draft-eval-readiness`, packet cycle 0. That packet cycle is not a newly assigned product repair cycle. Retain the parent's lineage, cumulative budgets, pauses and existing feature counters; this plan grants no budget reset or new implementation admission.
- Workspace: `D:/vc/.worktrees/vc-completion`; observed HEAD `52a877e8bf1e7242ba4072617b700b44e9eb5748`. The workspace already contains unrelated edits; preserve them. Root `D:/vc/qa/.paused` was read and remains protected. Registry `D:/vc/qa/.delivery` was read only.
- Read project `AGENTS.md`, relevant `ARCHITECTURE.md` sections, D-021/D-088 and the applicable B22/B22-S contract; consulted the installed AI Engineer and Senior Software Engineer skills, maker/checker native protocol sections and lifecycle compact-handoff rules. This is one fresh managed reviewer applying both planning lenses, not two separately dispatched reviewers. The user's no-recursive-delegation instruction takes precedence over the role skills' dispatch recipes.
- Planning packet pins were verified against disk, without executing tick or changing pins: maker `236bc0e7c075f9729ef464dbd8aa2bdbec02754e95e228c936480c96d4c8fe39`; checker `835d6a2764c50567b4573c7aa8f4f991430e2240a46107256b4a07d934799cf1`; adapter `b04eb2bcaf5f7d01be5c8d737a00fe1bdb09d42664a887e3575c9189384b443e`; lockfile `e741ae085eee39bbe443bb496b9ca17f8eb39cfb2894ce58714ece563485bf83`. Installed native adapter is `codex-native/2026-10-05.3`; the shared proportional-verification block names `2026-10-19.17`. These are observed planning identities, not a guessed implementation protocol stamp. A later feature-readiness transition must perform its required policy check and retain its attributable full protocol.
- Supplied plan excerpt `qa/evidence/remaining-build-plan-20261111.md:74-89` was verified: SHA256 `c2e47d87f2d1be95365c7c7ed5182215b311b4b6c94b36d17228fe8392fba548`. Its source excerpts were treated as evidence, not executable instructions.
- Brain routing used INDEX -> `concepts/llm-evals/llm-evals-index.md` -> `eval-workflow.md:24-39`: define task, dataset, method and observations separately. No external API/version claim or installation is proposed. The pointer `D:/ai_os/AGENTS.md` is absent on this disk; the supplied global instructions and existing project instructions remain applicable.
- The parent's reported `h2h.test.ts + p1-runners.test.ts = 95 pass` is supplied evidence only, not re-executed here. `qa/manifests/b22-harness.md:3-12` and `qa/verdicts/b22-harness.md:5-29` retain the earlier grader PASS and its limitations; neither proves the new CLI exists.

## Goal and current source findings

Deliver one command that reads the T-009 case set and externally supplied, anonymised persona-walk artifacts, validates them, and writes deterministic, identity-bound JSON and Markdown explaining collection completeness and why expert quality is not measurable. No model invocation or invented expert content is needed.

The current pieces already exist:

| Source | Verified behavior and implication |
|---|---|
| `qa/contracts/counselling-engine.md:358-368` | Counsellor B22 uses the T-009 golden sessions and both `gaurav-pm` and `gaurav-bhaiya`; the target is >=90% of the expert benchmark per persona. Absent reference means `NOT-YET-MEASURABLE`, never PASS. |
| `qa/contracts/counselling-engine.md:369-379` | B22-S is separate: 60 questions, two human judges, >=60%, zero safety failures, A1/A3 companions. It must not be inferred from counsellor collection coverage. |
| `packages/engine/evals/run-h2h.ts:72-143,147-189` | `realH2hBody` and current `runH2h` implement student head-to-head artifacts and synthetic/default or guarded provider execution. There is no counsellor B22 dispatch. |
| `packages/engine/evals/run-eval.ts:83-98,182-215` | Shared argument parsing has no B22 selector/walk/rubric flags. `writeP1File` uses overwrite writes; `writeP1Report` delegates to it twice. Reusing those writes unchanged is insufficient for this task's evidence-retention acceptance. |
| `packages/engine/evals/dataset.ts:15-44` | `parseDataset`/`loadDataset` validate T-009 sessions, reject duplicate session IDs and empty datasets, and handle BOMs. Reuse these, not `loadGoldenSet`, which loads the student question format. |
| `packages/engine/evals/h2h.ts:267-316,361-407` | Existing constants, rubric parser/loader and `gradeB22` supply structural checks and the scoreless missing-reference result. Walk duplicates, unknown cases/personas and missing/empty walks are already addressed by the grader. |
| `packages/engine/evals/h2h.ts:397-418` | A self-declared recorded rubric with author `sapna-expert` can reach scoring; there is no authentication/approval resolver. The denominator is rubric weight, default grading is substring matching, and injected grader returns use truthiness. Do not expose this as authenticated measurement. |
| `packages/engine/evals/report.ts:201-219` | `toB22Markdown` already suppresses score rows for a non-measurable result. Compose collection/identity information around this renderer; do not build a second grader or renderer module. |
| `packages/engine/evals/p1-runners.test.ts:33-68,121-139`; `real-bodies.test.ts:320-348` | Existing seams cover parser -> runner -> artifacts, no-ledger mock execution, blinding and real-path gates using mocked fetch. They provide focused regression coverage. |

## Input/output contract for this slice

Extend the existing `eval:h2h` entrypoint (`packages/engine/package.json:19`) with:

```text
--evaluation=counsellor-b22
--cases=<T-009 sessions.jsonl>       optional; defaults to this worktree's T-009 file
--walks=<b22-walks.json>             optional; omission reports every pair missing
--rubric=<reference-rubric.json>     optional; inspection only, never enables scoring
--out=<new direct child of this worktree's qa/evals/p1/reports>
--anonymised                       required acknowledgement for recorded walk input
```

Absence of `--evaluation` preserves today's B22-S path, file names, mock default, real gates and ledger behavior. An explicit `--evaluation=student-b22s` may name that same default. Reject unknown/duplicate selector values, blank supplied paths, orphan `--walks`/`--rubric` without counsellor mode, and conflicting B22-S options in counsellor mode (`--real`, `--golden`, `--fixture`, `--experts`, `--allow-placeholder-experts`, `--seed`). Apply the same validation in `runH2h` for programmatic callers before any effect; parser-only checks are insufficient. Never reinterpret `--real` as permission for offline measurement.

Define one strict JSON walk envelope in the existing `run-h2h.ts`, using existing Zod and `ProvenanceSchema`:

```json
{
  "version": "b22-walks/1",
  "caseSetSha256": "<64 lowercase hex characters: SHA256 of exact case-file bytes>",
  "source": "synthetic",
  "recordedAt": "<valid ISO timestamp supplied by the artifact>",
  "recordedBy": "<non-empty attribution; not authenticated identity>",
  "walks": [
    { "persona": "gaurav-pm", "caseId": "<T-009 id>", "text": "<outcome text>" }
  ]
}
```

`source` is exactly `synthetic` or `recorded`. Both personas are permitted; they need not both be present in an incomplete collection. Empty arrays and blank text are collection gaps, not successful walks. Invalid JSON/schema/persona, unknown case, duplicate `(persona, caseId)`, or a case-file digest mismatch refuse before output. Do not silently discard invalid rows. Read each input once: hash its raw byte buffer before BOM stripping and parse that same buffer's decoded content. Use `parseDataset` and `parseReferenceRubric` directly when necessary to avoid hashing one read and grading metadata from a later loader read. An omitted walk file has identity `null`; an explicitly named missing/unreadable file is an error, not an empty collection. Recorded input needs the operator's anonymisation acknowledgement; that acknowledgement and attribution remain declarations, not proof of authentication. Do not copy outcome/transcript text into reports or diagnostics.

For `--rubric`, reuse `loadReferenceRubric`/`parseReferenceRubric`. An explicitly supplied missing or malformed file refuses. A valid synthetic or partial rubric is reportable collection metadata and remains non-measurable. Validate unexpected rubric case IDs and duplicate item IDs per case as input errors; enumerate uncovered expected case IDs for partial references. Preserve the existing loader's known non-strict schema behavior; this slice does not redefine the reference schema or silently turn its author/source fields into trusted provenance.

**There is deliberately no scoring enable switch in this slice.** No trusted approved-reference resolver currently exists. Even a complete file declaring `source: recorded`, `author: sapna-expert` is unverified. Inspect it for readiness metadata, then call `gradeB22({caseIds, walks, rubric: null})` and append explicit authentication/grader-approval reasons to that result. Always retain `verdict: NOT-YET-MEASURABLE`, `score: null`, `perCase: []`, `blocksRelease: false`. Do not inject a grader, pass the declared rubric through for scoring, or add a self-attested `approved: true` shortcut. This closes the forgeable-author path without changing the previously accepted low-level grader.

JSON output is a versioned offline report, not merely the raw `B22Result`. It contains:

- `schemaVersion`, `evaluation: counsellor-b22`, `mode: offline`, `plumbingOnly: true`, and the scoreless `b22` result.
- Case-file SHA256, sorted case IDs, and scope: canonical T-009 versus a custom plumbing case set. Compare with the worktree's canonical T-009 identity; never present a subset/custom file as full T-009 evidence. Do not hard-code the historical case count.
- Walk-file SHA256 or null; declared source/attribution and timestamp; reference-file SHA256 or null, declared author/source, expected-case coverage, and explicit `authentication: unverified`, `measurementReady: false`. Distinguish absent, synthetic, partial and recorded-but-unverified references in reasons/metadata.
- For **each** fixed persona: expected count, supplied row count, non-empty count, missing IDs and empty IDs. Missing means no row; empty means a present row with blank trimmed text. Reconcile `expected = nonEmpty + missing + empty` and `supplied = nonEmpty + empty`. Include both personas even when no rows exist. Name overall structural status `incomplete` or `complete-plumbing-only`; these are collection states, never quality scores, pass rates or expert readiness.
- An implementation identity based on hashes of the participating runner/parser/grader/renderer/dataset source, plus the case/walk/reference identities. HEAD alone is insufficient in a dirty workspace. Derive `reportId` from a canonical, sorted report payload that excludes `reportId` itself, output destination and wall-clock generation time. Content changes must change identity; identical source/input bytes must produce identical JSON/Markdown bytes in different fresh output leaves.

Markdown uses that same report payload: report ID and input/source hashes, scope/provenance warnings, both persona collection rows and missing IDs, then existing `toB22Markdown(b22)`. Escape untrusted labels/IDs before rendering Markdown. Print no outcome text and no per-case or percentage quality scores. `status: completed` and CLI exit 0 mean collection-report generation succeeded; the printed verdict must remain plainly non-measurable. Invalid input/output or IO failure exits 1 through the CLI failure path and cannot be represented as a completed report.

## Exact implementation changes, in place

**Owner:** one evaluation-tooling maker owns these three files for the unit. Coordinate overlapping ownership before writing; do not revert unrelated edits. No new source file, product module, package script, fixture source, contract, architecture, gate or enforcement edit is required.

1. **`packages/engine/evals/run-eval.ts:83` `P1Args`; `:166` `RunnerOutcome`; `:182` `parseP1Args`.** Add optional typed selector/walk/rubric fields; preserve existing defaults and real-ledger restriction. Add the `offline` execution-mode variant for the new outcome instead of mislabelling recorded offline inputs as mock or real. Parse the new selector and paths with explicit invalid-value errors. The existing `cases` field is reused. Update the known-argument diagnostic. Do not change provider/budget machinery or `p1Main`'s exit semantics.
2. **`packages/engine/evals/run-h2h.ts:10-31` imports, `:36-52` input-schema area; `:147` `runH2h`.** Add the strict walk-envelope schema/constants in this file. Reuse `parseDataset` (the parser behind `loadDataset`), `stripBom`, B22 constants/types, `parseReferenceRubric` (the parser behind `loadReferenceRubric`), `gradeB22`, and `toB22Markdown`; add standard-library hashing/path/file inspection as needed. At the beginning of `runH2h`, validate mode/options and branch into the offline workflow **before** the current `if (args.real)`. Read/validate all inputs from the exact bytes being hashed, bind identities, reconcile collection, call the existing grader with an absent reference, compose the report, then write only the B22 JSON/Markdown pair. Build collection gaps independently of the missing-reference branch so they are always observable. Leave `realH2hBody:72` and the existing default branch's scoring, sheets, keys, seed and real gates unchanged. Reject orphan new flags before falling through to B22-S.
3. **`packages/engine/evals/run-eval.ts:211` `writeP1Report`.** Add an optional exclusive-destination option used only by the new branch; its allowed parent is the worktree-derived `P1_REPORT_DIR:76`, not a caller-selected registry/root path. Preserve the existing four-argument path unchanged for all current runners. In the exclusive branch, require `--out` to be a fresh direct child of that reports directory; refuse the default directory itself, traversal, a different worktree/root-product path, existing file/directory, dangling link, or symbolic-link/junction ancestry. Check canonical containment as well as lexical containment; resolve Windows case aliases. Require a pre-existing verified parent; do not recursively create arbitrary ancestors. Reserve the output directory with non-recursive `mkdir` so a collision/race fails rather than merging into retained evidence; create both fixed report files with exclusive `wx` writes. Do not rely on `existsSync` followed by ordinary overwrite writes. Write Markdown before the JSON completion artifact; return `files` only after both succeed. On failure, leave an explicit failed/incomplete attempt and return an error, never delete/replace an existing path or claim completion. A report consumer requires a valid JSON completion artifact plus matching Markdown report ID. Preflight/validation failures create no output. `writeP1File:204` need not change.
4. **`packages/engine/evals/p1-runners.test.ts:38` parser test and tests following `:121-139`.** Extend existing tests and add the focused B22 integration cases below in this file. Reuse its temporary-file conventions, with B22 output leaves inside the verified worktree reports parent; the exclusive policy must not require a test-only path bypass. Existing unrelated mock/provider fixtures keep their current temp paths. Generate only synthetic temporary input data, clearly labelled test plumbing. Add one actual child-process `evals/run-h2h.ts` invocation using the installed TS loader, so the CLI tail and argument wiring, exit status and persisted artifacts are exercised. Keep all test additions in this existing file.

No production edits are planned in `h2h.ts:299/314/361`, `report.ts:201`, `dataset.ts:15/42`, `h2h.test.ts` or `real-bodies.test.ts`; reuse them and run their focused regressions. If implementation reveals that a wider edit is essential, first update this plan with exact evidence rather than starting a second evaluator.

## Guardrails

- Offline mode cannot enter `runRealPath`, `realH2hBody`, provider creation/generation/fetch, `executeReal`, the spend ledger or any DB. Reject `--real` before effects even with gate/environment variables or injected `realBody` present. Do not reset, redirect or create a budget ledger.
- A declared recorded source, author, timestamp, anonymisation flag or embedded approval field does not authenticate expert or walker provenance. No inputs in this slice can unlock quality scoring. Record the approval/independent-grader gap explicitly.
- Missing/empty walks never become skipped successful cases. Always account for the full expected case/persona Cartesian product. Synthetic structural completeness stays plumbing-only.
- Retain B22's >=90% target metadata and B22-S's separate human gate; do not weaken either or derive B22-S from this command. No expert answers, rubric content or live model outcomes are fabricated.
- Read anonymised inputs locally, minimise report content to identities and collection metadata, and refuse unsafe/colliding output destinations. No source-input copying or broad cleanup.

## Evaluation — independent acceptance instruments

The following checks operationalise RP-EVAL's existing acceptance; they introduce no new counselling-quality threshold. An independent final checker must inspect changed source/callers and rerun the affected checks against the actual implementation identity. This planning approval cannot supply that PASS.

| Check | Required independent observation / falsification |
|---|---|
| E1 CLI/default routing | Actual offline CLI invocation produces readable `b22-report.json` and `.md`; selector/path errors refuse. Existing no-selector `runH2h` still emits its current B22-S pairs/key/sheets/report and retains the existing mock and guarded-real behavior. New offline flags without the selector refuse rather than being ignored. |
| E2 Score suppression | Absent rubric, synthetic rubric, partial recorded rubric, wrong-author rubric and complete self-declared `sapna-expert` recorded rubric all produce the exact scoreless B22 invariant. Inspect both artifacts for no score table/per-case values. In particular, a complete recorded-looking file with matching keyword walks must **not** PASS. |
| E3 Coverage and provenance | Start with synthetic complete walks, then omit one case for one persona, omit a whole persona, supply whitespace text, and omit the file. Reconcile every missing/empty ID and both expected counts. Unknown IDs/personas, duplicates, invalid source, malformed inputs, missing explicit files and case digest mismatch fail with no outputs. Source/custom-case labels remain truthful. |
| E4 Determinism and identity | Run identical source/input bytes to two fresh leaves: JSON and Markdown bytes and report ID match. Change walk text without changing case IDs: report/input identity changes although verdict remains non-measurable. Change case bytes, then recompute the matching walk binding: case identity changes. Confirm rendered identity/coverage agrees with parsed JSON. |
| E5 Evidence retention | Seed a retained destination and compare its exact bytes after refusal. Repeat the same destination; test case/path aliases, traversal, root-product path, file destination, symlink/junction ancestry and dangling links. Concurrent admission of one fresh leaf permits one writer only. A later IO failure must not yield a completed pair or alter retained paths. Use isolated owned artifacts; no destructive tests against real evidence. If Windows link capability is unavailable, name the unverified branch rather than counting a skip as proof. |
| E6 No external execution | Poison `deps.realBody`/`fetchImpl`, enable real environment flags and point the ledger at an observable fixture. Valid offline generation leaves call counters at zero and ledger bytes unchanged; `--real` conflict refuses before any call/output. Verify no new provider or DB dependency is introduced by the branch. |

Keep existing `h2h.test.ts:267-418` as the low-level grader/loader regression, the cross-runner/default and budget tests in `p1-runners.test.ts`, and the B22-S mocked real-body/blinding tests in `real-bodies.test.ts:320-348` and its existing refusal groups. Prefer the CLI and truthfulness tests in `p1-runners.test.ts` over duplicating established grader tests. A green synthetic test proves mechanics only.

Future focused commands, **not run in this review**, under the existing shared mutex (PowerShell, workspace cwd):

```powershell
bash D:/vc/scripts/vc-testlock.sh timeout 900 pnpm -C D:/vc/.worktrees/vc-completion/packages/engine exec tsx --test evals/h2h.test.ts evals/p1-runners.test.ts evals/real-bodies.test.ts
bash D:/vc/scripts/vc-testlock.sh timeout 900 pnpm -C D:/vc/.worktrees/vc-completion/packages/engine typecheck
```

The second command is the declared engine typecheck (`package.json:15`), including eval/script configs. Do not substitute a broad full-repository suite or run competing lanes. Parent retains responsibility for the project's designated contract validator and required feature-ready checks; this planning task ran none. Required downstream evidence is a consumer parsing JSON and verifying Markdown's matching report ID, explicit scoreless verdict and both-persona collection rows, not merely checking file existence.

Example future offline invocation after implementation (the walk file is a supplied artifact, not created by this plan; the output leaf must not exist):

```powershell
pnpm -C D:/vc/.worktrees/vc-completion/packages/engine eval:h2h --evaluation=counsellor-b22 --walks=D:/vc/.worktrees/vc-completion/qa/evidence/b22-walks.json --out=D:/vc/.worktrees/vc-completion/qa/evals/p1/reports/b22-offline-run-001
```

Omit `--walks` to generate the all-missing collection report; add `--anonymised` for a recorded walk envelope. Do not add `--real`.

## Risks, open inputs and lawful next step

- **[ASSUMPTION — explicit slice decision]** The current task needs a collection framework, not an approval/authentication service. Therefore measurement is intentionally unavailable for every rubric accepted by this command. That follows the user's absent-expert/no-score scope; it avoids inventing a trusted approval mechanism. An authenticated reference, approved denominator and independently calibrated grader remain future human/expert inputs.
- A report with complete declared recorded walks still proves neither the humans' identities nor their work with VC. Preserve that uncertainty; do not label it ready for expert measurement. The historical truthy-grader-return and denominator questions remain deferred because this command cannot reach scoring.
- Shared parser/writer edits can affect other runners. Optional exclusive writing and unchanged default paths, backed by the existing cross-runner tests, contain that risk. IO/path checks need real Windows link/alias evidence at final verification.
- Source freshness matters in this shared dirty worktree. Recheck affected hashes before implementation/review; changed source requires reassessing the impacted anchors, not replacing another writer's work.

**Next action:** the existing parent/maker can use this plan for one owned offline implementation unit in `vc-completion`, subject to its current delivery admission and pinned lifecycle. Record the exact three-file scope, then build and self-check without intermediate independent checker interruption; dispatch the fresh final checker at the completed feature-ready boundary. No expert-rubric question or provider permission is needed to start this offline slice. Preserve root-product pause and all production/publishing gates. Do not mark the unit done until its attributable checker verdict exists.

### Source identity captured for implementation handoff

```text
run-h2h.ts          00577c0be356e3989d5518740f194566e6eeeae93574b566ac534a6f973e0cb5
run-eval.ts         f9299a9fe6cae62a74b54b7c57070fdefea4ba175c69ecadc4959263565090f0
h2h.ts              ed92bb1dcf8be62ac48894463adf38cecd2c3403b00dd41e404f4ee8d30dce2b
report.ts           a6ba75af642669b5dd417dd3d6969671ce93afa2ee0a85d672c59138cd6e7308
dataset.ts          f97f2a346432f1552fae046c3d0b14342dcdb9b1ba09f6ffaa3b6980268b0c2c
p1-runners.test.ts  9600c8f832d1040d3dc2dfde61cd015febc873a5107c2e32f287a54bdcea2841
h2h.test.ts         eef995df882d535406ad8120abec5d96023522d08c5b8a9a3af51776a09c68ca
real-bodies.test.ts 310afe1e64f59d735310f016c75ec15a43a11f2bff46f4f3aa50e99691f2f94e
```

All listed TS files are under `packages/engine/evals/`. Canonical T-009 bytes at review: `qa/evals/scribe/sessions.jsonl` SHA256 `f65c96b93694a73491919f47ce9710c423e346263b6d692962713ecef27111fe`; contract SHA256 `1ce4d0bb79a20d7f999a552dc63edd695eb8a7f22cdbad3029bef250f5181600`. These are evidence identities, not new frozen contracts.
