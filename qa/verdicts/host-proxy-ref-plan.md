# host-proxy-ref (T-071): independent goal-aligned plan verdict

Plan verdict: CHANGES-NEEDED
Date: 2026-11-22T15:23:48+05:30 · Reviewer: /checker (fresh context, read-only toward the plan) · Practice: `qa/feedback-inbox.md` line 291 (2026-09-30: routine reversible plans are approved by a fresh goal-aligned agent; the maker cannot self-approve; the post-build checker verdict stays mandatory).
Scope: `docs/features/host-proxy-ref/plan.md` against the contract section `pc-host-proxy-ref` [D3] in `qa/contracts/partner-chatbot.md`. This is plan approval at most, never a product PASS.

## Goal lines checked against
- `qa/contracts/counselling-engine.md:476` B24.1: VC is an API only and owns no UI, login or chat page, so the host owns the session.
- `qa/contracts/partner-chatbot.md` K3 (student routes take the partner SERVER key plus student headers; fail closed on age) and K4 (no CORS on student routes); `docs/features/host-proxy-ref/intent.md` O2 to O5 (identity only from the host session; the key never in a response, log or error).
- `qa/contracts/quest-successor.md` I5 (no deploy, push or publish; no duplicate product modules) and Q16 (does not apply to T-071, see the D3 ruling).
- `ARCHITECTURE.md:8` north star: AI assists, the human decides.

## Findings
- Goal alignment: yes. VC stays a separate API; a host plugs in by copying one handler that trusts only its own session and holds the server key. Inside the non-goals: no deploy, no host-repo change, no widget or API source change, no token route, no CORS.
- Buildable by ONE builder, test-first: yes. U1 to U5 share one handler file and one test file, so the serial order with its `SERIAL:` line is a named dependency. The manifest still needs the `Round:` line (.14-1), `Tests[<id>]` lines (.13-6) and `Owners`/`SERIAL` lines.
- Age and consent default: SAFE as a fail-closed default. Omitting both makes VC treat the student as a minor with no consent: `403 consent_required` on list, profile and decision, and the fixed minor reply on turns. No wrong data is shown. Two cautions the docs must carry: (a) a host that wires nothing gets a degraded widget (no past chats, no memory), so the docs say so first; (b) the age must come from the host's verified record, never from a field the student or the browser can edit, or the student can declare themselves an adult.
- Why not APPROVE: the plan and spec disagree with the folded contract in six places. All are small edits; no re-plan is needed.

## Required changes (`file / section / what`)
1. `plan.md` / Risks R9 and Gates; `qa/gates/plan-approved-host-proxy-ref.md` is untouched / replace the `partners.test.ts` fallback by the ruling: the new file `apps/api/tests/host-proxy-contract.test.ts` is required, and Q16 does not apply.
2. `plan.md` / Gates and checks after the build / point acceptance at [D3.1 to D3.15] in `qa/contracts/partner-chatbot.md`, not at the inbox entry; add: tier L, dual check, manifest line `dual-trigger: auth apps/widget/host-proxy/vc-host-proxy.js:<line>` (.8-3).
3. `plan.md` / Verify commands / untouched-source check: diff from the commit that carries [D3], not `9256b85a`; replace by the D3.15 `git diff --name-only` whitelist plus `git grep` for importers of `host-proxy` and the nginx snippet.
4. `plan.md` / Build units U1 to U3 and `spec.md` HP-4, HP-6, HP-8, HP-12: add the tightened items of the contract: 502 when the upstream text holds the key (replaces the HP-4 "limit" paragraph); `vcBaseUrl` and `allowedOrigins` validated at construction; session timeout 5 s decided (R3); cursor alphabet `^[A-Za-z0-9_-]{1,1024}$` decided (R4); upstream body must be a JSON object; `retry-after` `^[0-9]{1,6}$`; status 200 to 599; body read and timeout cover a stalled or endless body.
5. `plan.md` / Build unit U4 and `spec.md` HP-2: add the fact-decision and profile-cursor cross-student tests, and the interleaved two-session test.
6. `plan.md` / U5 document edits: add the two age cautions above; add that the test mints its keys at run time so no key literal exists in any of the four files.

Recheck: the maker applies the six edits, and a fresh read of the plan diff against D3 is enough; no second full plan review.

## Re-read, 2026-11-22T15:42:43+05:30 (commit 55569dd4, `plan.md` and `spec.md` only)
Plan verdict: APPROVE
Checked in the text of the diff, not on the planner's word. The first verdict above stays as written.
1. R9 and the fallback: APPLIED. R9 is "ruled", the new test file is required, the `partners.test.ts` fallback is withdrawn.
2. Acceptance and tier: APPLIED. The plan points at D3.1 to D3.15, states tier L with a dual check and the `dual-trigger` line, and adds `Round:`, `Tests[<id>]`, `Owners`/`SERIAL` and the ten mutants.
3. Scope diff base: APPLIED. Base is `4aea79fe`, with `--name-only`, the importer `git grep` and the nginx grep. The planner's note that the plan documents show in the diff was right; the D3.15 whitelist was too narrow, so the checker corrected it (see the amendment log). Product-file limits are unchanged.
4. Tightened items: APPLIED in spec HP-4, 6, 8, 9, 12 and plan U1/U2, R3 and R4 (key-in-answer 502, vcBaseUrl and allowedOrigins checks, 5 s session timeout, cursor alphabet, object-only body, `retry-after` 1 to 6 digits, status 200 to 599, stalled and endless bodies, exported defaults).
5. U4 tests: APPLIED (cross-student fact decision and cursor, interleaved sessions, once-per-request `getSession`).
6. U5 documents: APPLIED (both age cautions, run-time keys, no key literal).
