# Gate: approve the knowledge-base direct-read plan (D-153 item 2)
Opened: 2026-11-25T13:23:20+05:30 (maker tick; time read from the shell)
Blocks: every line of code for `kb-direct-read` (qa/QUEUE.md). A new production read across several files needs the owner's approval of the written plan first.

## Question
Is the plan in `docs/features/kb-direct-read/plan.md` approved, with these two defaults?

| # | Question | Recommended default |
|---|---|---|
| 1 | One new source file `mcp/university-kb/src/kb-direct.ts` plus its test file, or the same code inside the existing `mcp/university-kb/src/kb-client.ts` (942 lines today)? The owner's standing rule is no new source file without his yes. | New file |
| 2 | Which tenant does VC read: `toc` or `vidysea`? | `toc` |

## Facts behind the defaults
- Question 2. The knowledge base's own read contract for VC names `toc` as the live tenant. A read-only probe on 2026-11-25 agrees: all 176 search calls in the usage log are on `toc`, the latest that same day; `toc` holds 23 sources and 3203 turns. `vidysea` holds one recording whose index failed, 73 turns and no usage. The tenant is a setting, not a constant, so it can be changed later without code.
- Not asked again:
  - Version 1 is fail-closed: no WhatsApp text, and a session with a review record is left out (D-154 item 3; the reason is in the plan).
  - Naming the knowledge-base database as a read-only source was authorized in D-153 item 2.
- The plan follows the knowledge base's own contract for VC (`D:/KnowledgeBase/docs/VC-DB-READ-CONTRACT.md`, v1, 2026-10-28, owner-approved).

## Answer format
"ok" in chat accepts the plan with both defaults. Otherwise name the number to change. The maker appends `Answered:` here before any code.

Answered: 2026-11-25T13:28:43+05:30 — ok, both defaults (new source file; tenant `toc`) — owner in chat, verbatim: "1 ok, 2 yes, 3 keep". Item 1 of that reply answers this gate; the question he answered read: "Knowledge-base direct read: reply ok. That accepts the plan with two defaults: one new source file, mcp/university-kb/src/kb-direct.ts, plus its test file; VC reads tenant toc." D-155 item 1.
- One tightening made at build time, inside the approved plan: the knowledge-base opener exposes `find` and `countDocuments` only, not `aggregate`. An aggregate stage such as `$lookup` or `$unionWith` could read a collection outside the four, and the search path needs no aggregate. Criterion 2 in the plan says three methods; the manifest records two.
- After the build (2026-11-25): the built head is stricter than the plan in four places (long questions, consent shape, the time bound per read, database handles). They are listed at the end of the plan, in the section "After the build". The approved criteria text is unchanged.
