# T038 selective integration plan review — 2026-11-11

**Verdict: PLAN REVISE — one import-list amendment.**

This is an independent senior engineering review of the revised integration plan, not retained-source acceptance, a product FAIL, a budget decision or runtime admission. No implementation or acceptance PASS is issued.

## Exact amendment

In `qa/.delivery/briefs/t038-integration-20261111.md:13`, make the `apps/api/src/server.ts:90` schema import additions explicit:

`ConsentSchema, FactSchema, DraftMappingInputSchema, DraftMappingOutputSchema, DraftDocumentMetadataSchema, DRAFT_MAPPING_LIMITS, type DraftMappingInput, type DraftMappingOutput`.

Preserve the existing `ErasureReasonSchema` import. The retained source imports this exact set at `apps/api/src/server.ts:86`. Its route uses `FactSchema` at307/313/337 and `ConsentSchema` at323/378. The current destination imports only `ErasureReasonSchema` at90; neither missing symbol is imported elsewhere. The plan's restrictive “add only … draft schema constants/types” wording does not explicitly include these two existing shared schemas. Adding only the named draft symbols would leave unresolved route identifiers. This is a source-grounded plan correction; no typecheck was run and no runtime failure is claimed.

No other amendment was identified within this focused review. The schema insertion and existing wildcard export, selective route placement and preserved auth/error handling, composition into the existing counsellor OpenAPI document, appended twelve tests and protected-route16→17 update match the prior four-file reconciliation. The named synthetic authenticated HTTP client plus serialized-output schema parsing addresses the downstream instrument without claiming a production UI integration. The ownership recheck, privacy-guard handback, actual dependency binding and impact-selected final checks remain mandatory.

## Evidence and identity

- Reviewed plan SHA256: `CA2F2F99DBA54D4C5E845FD3CFDBE6ACE2514D1207A00D713160C77EDEC019FD`; matches supplied handoff.
- Current destination HEAD: `52a877e8bf1e7242ba4072617b700b44e9eb5748`.
- Fresh hashes of all four destination files exactly match `qa/evidence/draft-admission-20261111.md:130-133`; fresh hashes of all four retained source files exactly match that report:37-40. This is individual-file identity, not a newly sealed candidate/dependency envelope.
- Direct source checks: destination schemas:355-372/index:2; server:26-48/89-98/790-826/963; OpenAPI:43/45/60/408/809; tests:131/172/205-206/1463-1476 and EOF1795. Retained route boundaries287-488, imports86 and grant/fact uses307-378 were checked. Both versions already have `rawAll` at tests:131. Package names are `@vc/api` and `@vc/schemas`; existing lock script documents `bash scripts/vc-testlock.sh <command...>`.
- Prior feedback reviewed at admission report:122-159. Read installed project instructions, relevant architecture and D074/D077/D081/task context, senior engineering skill, brain INDEX/proportional-verification routing and relevant installed maker/checker pin guidance. No recursive delegation: the explicit task boundary overrides the review skill's dispatch instruction.
- Installed maker/checker hashes remain `236BC0E7C075F9729EF464DBD8AA2BDBEC02754E95E228C936480C96D4C8FE39` / `835D6A2764C50567B4573C7AA8F4F991430E2240A46107256B4A07D934799CF1`. They identify current instructions, not replacement adoption. Retained binding metadata pins `proportional-verification/2026-10-10.9` with historical maker/checker/tick identities recorded in admission report:46-49. The exact default .9 archive path documented there was rechecked: `Test-Path` returned `False`. Complete pinned protocol provenance therefore remains unresolved; no policy-check or runtime dispatch occurred.

## Lawful next step and limits

The coordinator can amend that single existing-plan import sentence and obtain independent plan approval. Separately, retained acceptance must close lawfully or Umesh must explicitly approve the pending bounded replacement route, preserving all historical failures, counters and costs. This review establishes no unused allowance, reset, new budget or acceptance entitlement. Preserve all seven original falsifier floors and fresh integrated-candidate final checking under the admitted protocol; old acceptance stamps cannot certify integrated bytes.

Uncertainty remains in historical acceptance/protocol/accounting admission, future peer ownership and dependency closure, and execution results. These are unresolved, not zero or implicitly approved. No A/B acceptance verdict bodies were used as an oracle. No source edits, tests, runtimes, commits, provider/live DB/secret access, launches or root-registry writes occurred. Read-only commands were focused `Get-Content`/`rg`, `Get-FileHash`, `Test-Path` and git HEAD/scoped status. Scoped status showed no edits to the four integration targets. Only this verdict was written; peers and histories were preserved.
