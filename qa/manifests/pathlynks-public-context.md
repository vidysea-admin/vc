# Manifest - PathLynks public product and page context

**Goal task:** T-075, owner request on 30 Nov 2026.
**Scope:** Verified `pathlynks-preprod` anonymous page key, public product questions and current public page guidance.
**Status:** checked-PASS
**Fix cycle:** 0
**Base:** `a915e8238119cb04ae08a03fa13ef61f01010b30`

Policy-Version: proportional-verification/2026-11-22.19
Policy-Hash: cb660ebcf3c729ad0f4b9a771618ca129196039fad469f1588f932d1e5290102
Protocol-Hash: d5bf6e4f9a39ab46eb4b33da7e926904f54c24e8f32ff111da06f91f6a4e2a8e

## Acceptance and evidence

- Verified product overview, public Career Library and Career Discovery links, and sign-in guidance for Career Quest. Retains the existing full-text privacy and crisis handling.
- Typed public page hints are limited to the six named public pages. The anonymous request body remains `{text}`. Invalid, repeated and wrong-partner hints are ignored. Widget tests cover unknown and private paths and stale query values.
- The new API regression failed on the old Germany fixture response. The widget regression failed on the old stale hint behavior. The combined targeted suite passed 279/279. API and engine typechecks passed. The contract validator exited 0 with no frozen contracts.
- A live Chrome process used synthetic pages and the local candidate API. Widget submit produced the public overview on `/` and page-specific replies on `/career-library`, `/signin` and `/signup`. Each reply returned HTTP 200 with `ok` and rendered in the widget. No provider or KB calls were made for those four questions.
- Independent plan approval receipts `a582960cbff0cc6ccff1151f6cac4807826a6587b8d5b6368f590ef937f25ebd` and `5e1a1ffb99ce60a6ea49a7bba1bfa7f3de4381ed15921180c194f986ed24c7a0`.
- Independent final receipt `74b07879ea03719707059b760a8ac06acb3afbac8c372983ba4059e59087035f`. The checker independently reran the exact new widget and API cases and gave PASS with no blocking findings.

Hosted acceptance remains pending. This is a local candidate.
