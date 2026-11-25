# VC reads the knowledge base's data directly: plan for approval

Status: **PROPOSED. Not approved. No code before the owner's answer** in `qa/gates/kb-direct-read-plan.md`.

- Decision already taken: D-153 item 2 (option c of `qa/gates/kb-anon-key.md`). The same entry authorizes naming the knowledge-base database as a read-only source. The proposed B12 wording is in `qa/feedback-inbox.md` for the checker and is not asked again here.
- Ground truth for the rules: the knowledge base's own contract for VC, `D:/KnowledgeBase/docs/VC-DB-READ-CONTRACT.md` (v1, 2026-10-28, owner-approved; called "the contract" below). The maker's first comparison on 25 Nov missed this file. This plan follows it.
- Written 2026-11-25 from a read-only survey of VC (branch wave/vidysea-main-merge), the knowledge base (KB) checkout at commit c32c8bbc, and two read-only database probes the same day. No test was run for this plan.

## What it does, in short
- VC searches the KB's own MongoDB data itself, read-only. It stops calling the KB service for search and needs no KB key.
- Version 1 is fail-closed and small. VC never shows text the KB's rules would hide. Where a rule is not ported, the rows it governs are left out, never shown unfiltered.
- WhatsApp text is not shown in version 1 (contract section 4 rule 4 says the same). The corrected-transcript overlay is not ported; a session that has a review record is left out instead.

## Findings that shape the work
- **Search is word-overlap scoring** over a Mongo regex prefilter (KB packages/index/src/search/lexical.ts:23-26, 45-47, 57-69; apps/api/src/search-prefilter.ts:45, 56, 64). Candidates are capped at 5000 and 5 s (apps/api/src/transcript-review/search-reader.ts:8-11). `turns` has no text index, so it is a tenant-scoped scan (contract section 7).
- **Database facts (two probes with VC's own connection, counts and category values only):**

  | Fact | Value |
  |---|---|
  | Live database | `lkb_prod` (contract section 1) |
  | Tenants present | `toc`: 3203 turns, 23 sessions, 23 sources. `vidysea`: 73 turns, 1 session, 1 source |
  | Source kinds | `toc`: document 16, recording 6, url 1. `vidysea`: recording 1. No WhatsApp-kind source |
  | Consent | given on all 24 sources |
  | Session index state | `toc`: 21 done, 1 processing, 1 failed. `vidysea`: 1 failed |
  | Search calls in the usage log | 176, all on `toc`, the latest on 2026-11-25 |
  | Collections that do not exist today | `transcript_reviews`, every `whatsapp_*` collection, `route_index` |

- **Tenant:** the contract names `toc` as the live tenant (section 1), and the usage log agrees. `vidysea` holds one recording with a failed index and no usage.
- **Why the first version can be small:** the collections the WhatsApp and overlay rules read do not exist, and no WhatsApp source exists. The KB's own rules show no WhatsApp message and no correction today either. Nothing a student can see is lost.

## 1. What VC calls on the KB today, and what changes
| Call | Where | In direct mode |
|---|---|---|
| search | mcp/university-kb/src/source-kind.ts:251; packages/engine/src/student/graph.ts:2135, 2158; both launcher ports (apps/api/src/main.ts:193-194, 212-213) | Replaced by the direct read |
| sources | source-kind.ts:105, 107 (the kind map that tags hits) | Replaced by a bounded read of `sources`, keeping `_id` and `kind` only |
| route | source-kind.ts:236, 246-251, only with `VC_KB_ROUTE=1` (default off) | Dropped. Search is already the fallback |
| ask | graph.ts:2136, 2172-2176 (signed-in chat, zero hits, search not failed) | Absent. Zero hits give the fixed no-sourced-answer text and a gap record (graph.ts:1927-1933, 1940) |
| getSession | graph.ts:2137; claims.ts:610 | Dropped. Only the ask path read it |
| gaps | no caller in apps or engine | Dropped |
| cards `ask` | packages/engine/src/cards/nodes.ts:157 | Unchanged: the launcher passes no cards client today (apps/api/src/index.ts:399) |

- The MCP server (mcp/university-kb/src/bin.ts:21) stays on the service client. Out of scope.
- If a direct search fails (deadline, cap, bad shape), the student sees what a KB outage shows today: the fixed no-answer text (graph.ts:1933) and no gap record (graph.ts:1927).

## 2. VC changes (edited in place; one new source file, which needs the owner's yes)
| File | Change |
|---|---|
| packages/db/src/client.ts (beside :111, :141-189) | `lkb_prod` is NOT added to `READ_ONLY_DB_ALLOW_LIST`: apps/api/src/index.ts:127 trusts that list for Pathlynks sources, and packages/db/tests/client.test.ts:194 pins it. Instead: `KB_DB_NAME`, a fixed list of exactly four collections (`turns`, `sessions`, `sources`, `transcript_reviews`) and `openKbReadOnlyDb(client, name?)`. It shares the facade of `openReadOnlyDb` (find, aggregate, countDocuments only; `$out` and `$merge` refused; caller options allow-listed) and refuses any other database name. Every other collection stays unreachable, `api_keys` and every `whatsapp_*` collection above all (contract section 8). `.db(` stays only in client.ts |
| mcp/university-kb/src/kb-direct.ts (NEW, about 350 lines) | `createDirectKbClient({ openDb, tenantId, deadlineMs })` returning `{ search, sources }`, typed as the existing anonymous client, so `createStudentKbPort` (source-kind.ts:229) works unchanged. Why a new file: kb-client.ts is 942 lines of HTTP code and this is database rules. One file also lets a test prove "no write verb" by reading it. If the owner says no, the same code goes into kb-client.ts |
| mcp/university-kb/src/index.ts (beside :52-60) | export the new client |
| mcp/university-kb/src/kb-client.ts :507 | `resolveSearchTimeoutCapMs` exported for reuse, so there is no new timing setting |
| apps/api/src/main.ts :184-213 | `VC_KB_SOURCE` = `service` (default, today's behaviour) or `direct`. Direct builds both ports from the direct client. The start-up checks at :192 and :198 become mode-aware: direct requires `VC_KB_TENANT_ID` and needs neither `VC_KB_BASE_URL` nor either KB key. The database handle is opened lazily on the first search, so apps/api/src/index.ts is not edited (two other units share that file). This is a second connection pool, as the contract's section 9 advises |
| ARCHITECTURE.md (Open Questions, the production-database line) | names the KB database as a second read-only source. Only at the landplane step (authorized by D-153) |

- Settings (names only): `VC_KB_SOURCE`; `VC_KB_TENANT_ID` (required in direct mode, no default in code; the value for today is `toc`); `VC_KB_DB_NAME` (optional, default `lkb_prod`, any other value refuses to start).
- Accepted: no result cache; no ask and no getSession in direct mode.
- The search text sent to the database is the same text VC sends to the KB service today. Nothing else from a student goes into a query or a log (contract section 0 rule 5).

## 3. Rules version 1 applies
| Rule | Source | In version 1 |
|---|---|---|
| Tenant on every query, as a validated plain string; every returned row checked | Contract section 3; KB packages/db/src/lib/tenantScope.ts:19-31 | Ported. Every read goes through ONE `scoped()` helper. A row of another tenant makes the search "unavailable" |
| Session is published: `status.index` is done, the index attempt is complete, and its session and source ids match | Contract section 4 rule 1 | Ported. Anything else hides the session |
| Source allowed: kind is recording, document, spreadsheet or url, and consent is not false | Contract section 4 rule 3; KB visibility/knowledge.ts | Ported |
| WhatsApp excluded | Contract section 4 rule 4 | A `whatsapp-batch` source, or one of any unknown kind, is left out with its sessions and turns |
| Corrected text | Contract section 4 rule 5 | NOT ported. Guard: a session with a row in `transcript_reviews` is left out, with one log line holding only a count. Stricter than the contract; never shows uncorrected text |
| Tokenizer, scorer, prefilter | KB lexical.ts, search-prefilter.ts | Ported verbatim |
| Bounded reads: 5000 candidates, 20000 rows, 256 queries, a deadline; hitting a ceiling is an error, never a partial list | KB search-reader.ts:8-11, 15-53 | Adapted to VC's read-only facade and applied to every read |
| Ranking: score all, check visibility on growing slices | KB search-store.ts:136-150 | Ported verbatim |
| Row validity: text, speaker reference, start not after end | KB visibility/knowledge.ts | Checked on the row already read under the tenant filter |
| Citation fields: turn id, session id, times, text, session title and date | Contract section 6 | The existing hit shape (kb-client.ts:263-272) already carries them |

- A missing collection reads as empty. A read error is "unavailable", never "empty".
- Not read at all in version 1: `claims`, `chunks`, `session_pages`, `topics`, `speakers` (the contract allows them; search does not need them).
- Known residual, from the contract itself (section 4 rule 4, open item a): a WhatsApp source relabelled as another kind can only be detected through a collection VC must not read. No such collection exists today.

## 4. Bounds
- k at most 50 (VC asks 5). At most 256 distinct query tokens; more is "unavailable", as in the KB.
- Candidates 5000, rows 20000, queries 256. Deadline = the smaller of the existing search-timeout setting (default 4000 ms) and 5000 ms. Every find has `maxTimeMS` and a limit.
- At most 4 direct searches in flight; the rest fail fast as "unavailable".
- Size today: 3203 turns for the tenant, under the 5000 cap. If a very common word nears the cap as the corpus grows, search says "unavailable"; it never returns a partial list.

## 5. Drift
- Parity fixtures taken from the KB's own tests for the tokenizer, scorer and prefilter, with a stamp of the KB commit they came from.
- A pinned-hash test over the KB files version 1 ports from. It runs only when the KB checkout is present, and a failure names the file that changed.
- A start-up shape check, and once on first search: one bounded read per collection for the tenant, with the required fields. A mismatch makes search "unavailable" and logs the collection name only.
- The contract says to re-read it at every KB release (section 10). That goes into the release checklist.

## 6. Must never happen (the checker's list)
- Text from a WhatsApp-kind or unknown-kind source shown.
- A session shown that is not published, or whose source has consent false.
- A session with a review record shown uncorrected.
- Another tenant's turn, session or source shown; any find without the tenant; the tenant taken from a request, token, student or partner.
- Any write verb, `$out`, `$merge`, `.db(` outside client.ts, or a collection outside the four.
- An unbounded scan; a partial result after a cap; a find without `maxTimeMS` and a limit.
- A hit read from any database but the KB one; `virtual_counsellor` or `pathlynks_journey` opened by this path.
- A read error treated as "no rows". A student's query or hit text in a log line.

## 7. Acceptance criteria (deterministic tests with a fake collection that records every call; no live database)
1. **Only the KB database, only four collections.** `openKbReadOnlyDb` refuses `virtual_counsellor`, `pathlynks_journey`, `admin`, empty and non-string names, and refuses `api_keys`, `claims`, `usage_events` and any `whatsapp_*` name. `READ_ONLY_DB_ALLOW_LIST` is unchanged, and the Pathlynks source opener refuses an entry naming the KB database.
2. **Read-only.** The facade has three methods and a fake throws on any other. A test reading kb-direct.ts finds no insert, update, delete, replace, drop, bulkWrite, createIndex, `$out`, `$merge`, `.db(` or MongoClient. The client has only `search` and `sources`.
3. **Tenant.** Two tenants hold the same text; only tenant T comes back; every recorded filter carries tenant T as a plain string. A hostile fake that ignores the filter and returns another tenant's rows makes search "unavailable". Invalid tenant values (empty, padded, control characters, an object, over 64 characters) refuse start.
4. **Scoring parity.** Tokenizer cases (Hindi marks, underscore, case, one-letter tokens), score fraction, stable ties, empty query gives none, prefilter tokens are a superset, metacharacters escaped; the KB's own fixtures.
5. **Fail-closed rule, with hostile rows.** Each of these returns nothing: a `whatsapp-batch` source; a source of unknown kind; consent false; a session whose source is missing; a session with index failed; an index attempt that is running, failed or uncertain; an attempt whose session id or source id does not match; a session with a `transcript_reviews` row. A clean `recording` control returns its hit. A missing collection reads as empty and the control still returns. A collection that errors gives "unavailable". The review skip logs one line holding only a count.
6. **Row validity and titles.** A turn with empty text, no speaker reference or start after end is dropped. The control keeps its title and date.
7. **Bounds.** 5001 candidates, more than 20000 rows, more than 256 queries, more than 256 tokens, a fake-clock deadline and a fifth concurrent search each give "unavailable", never a partial list. Every recorded find has `maxTimeMS` and a limit.
8. **Wrong database.** The fake client records the name given to `.db`: only the KB database. `VC_KB_DB_NAME=virtual_counsellor` is refused at start.
9. **Start-up** (apps/api/tests/main.test.ts). Direct mode with the Mongo setting and the tenant, and no KB address or key, builds both ports. Direct without a tenant names `VC_KB_TENANT_ID`. Service mode is unchanged. No value is printed.
10. **Port and output shape.** The anonymous port is search-only. The chat port has no ask and no getSession in direct mode. Hits pass the existing hit schema. Failures use existing reasons. `sources()` returns only `{id, kind}`.
11. **Drift.** The parity fixtures pass; the pinned-hash test passes or is skipped when the KB checkout is absent; a shape mismatch gives the invalid-shape reason.
12. **Live read-only proof** (after the tests, on the laptop): one search for the tenant through the built client returns hits with a title and a source id, in under the deadline, and the recorded commands are finds only. Counts and timings are reported, no text.

- **Tier L, dual check.** Manifest line: `dual-trigger: tenancy mcp/university-kb/src/kb-direct.ts:<line of scoped()>`. The second checker takes privacy (what text may be shown).
- **Builders, split by file ownership.** A: packages/db/src/client.ts, apps/api/src/main.ts and their tests. B1: the search path in kb-direct.ts and its tests (criteria 2-4, 7, 8, 10). B2: the visibility guards and shape check in the same file, after B1 (criteria 5, 6, 11).
- **SERIAL:** builder A waits on `widget-served-by-api`, which owns apps/api/tests/main.test.ts until its check ends.
- **Size, an estimate only:** about 400 source lines and 500 test lines. Rounds: A and B1 together, then B2, one dual check, one fix and re-check. 4 expected.

## 8. Questions for the owner
In `qa/gates/kb-direct-read-plan.md`, each with a recommended default.

## Later (not criteria)
- The corrected-text overlay, so reviewed sessions are shown corrected instead of left out (contract section 4 rule 5).
- WhatsApp approved claims, once the KB offers a sanctioned way to read them (contract section 10, open items).
- A narrower database login for this path is a later step (contract section 9).
- Claims, session pages and vector chunks as extra retrieval sources (contract sections 2 and 4).

## Not verified
- Where the KB code at c32c8bbc applies the published-session rule for `/search`. The rule and its cite come from the contract, which was written at an earlier KB commit; the builder confirms the line before porting.
- How many `toc` sessions have a complete index attempt (the probe read `status.index` only).
- Database-side enforcement for this path is a later step (contract section 9) and was not tested here.
- That a find on a missing collection returns an empty result through VC's facade and this driver version.
- Search latency from the VC server. The KB's own figure was about 0.7 s for 2118 turns.
- The KB's test fixtures were named, not opened.
- The operating-brain page on tree-index retrieval describes the method the KB's route call uses, which this plan does not port. It did not change the plan.

## After the build (2026-11-25): where the built head differs from this plan
The dual check passed on head 1428f0c5. In four places the head is stricter than, or worded differently from, the criteria above. The criteria text is left as approved; this section is the correction.
- **C7, long questions.** A question longer than 8000 characters is refused, and a single token longer than 512 characters is refused. Of the tokens, only the first 48 distinct ones are used and the rest are ignored. The plan said a token list above the limit gives "unavailable". Ranking can therefore differ from the knowledge-base service for long questions (ledger ISS-kb-direct-read-2).
- **C5, consent.** Consent must be a true or false value and must not be false. Any other shape hides the source.
- **C7, time bound per read.** Each read's time bound is also sent as the driver's per-operation timeout. Without that, the client's own timeout would replace it.
- **C8, database handles.** The connection helper also makes one local, unused handle for the VC database, with no I/O. Every read goes to the knowledge-base database only (ledger ISS-kb-direct-read-3).
