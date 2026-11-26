# Contract: Vidysea AI Counselling Engine
**Status:** DRAFT, awaiting Umesh's START approval (qa/gates/maker-start.md)
**P1 Student-VC amendments (2026-10-17, unit U0, plan approved by D-089, basis D-086..D-088):** B1, B2, B4, B6, B9, B13, B16, B21 and B22 are amended in place, the non-goals are edited and section B24 is new. Each amendment is tagged in the Amendment log: `APPLIED` (inside approved meaning, in force), `CRITICAL` (approved direction, Umesh's recorded signature in `qa/gates/p1-u0-amendment-signatures.md`; the text governs build and tests now, and any production effect is blocked by the go-live gate B24.9) or `PROPOSED` (goes beyond D-086..D-089; **not in force until Umesh signs**). Paragraphs marked **[PROPOSED]** below carry that status.
**Owner of this file:** /checker. The maker reads it and never edits it; feedback goes to qa/feedback-inbox.md.
**North star:** Explore → Conclude → Execute. AI assists, the human decides. Never a script.
**Sources:** goal.md · compass research report (repo root) · Google Doc "Virtual Counsellor" · DECISIONS D-001..D-005

## A. Plan document (T-001): `docs/plan.md`
Checked by /outcome-grader against `qa/rubrics/plan-doc.md`.
- **A1:** Contains the 7 sections in goal.md order (Why · Big picture · Phase 1 steps · Phase 2 steps · Tech map ·
  Milestones & metrics · Risks & FAQ). An audience guide says CEO = §1, 2, 7 · team = §2–6 · AI tool = §3, 4, 5.
- **A2:** Diagrams 1–3 are valid Mermaid. Each diagram:
  - answers one question
  - has ≤12 boxes
  - flows in one direction
  - uses 3 classDefs (human green, AI blue, data grey)
  - puts what happens on line 1 of each box and [technology] on line 2
  - uses numbered steps that match the section numbers
- **A3:** The tech map covers every step in goal.md's table and adds the 4 architecture layers from D-002..D-005:
  - workflow graph = LangGraph.js
  - agents = typed nodes
  - skills = SKILL.md
  - tools = MCP
  - plus the knowledge graph (Mongo), observability (Langfuse self-hosted) and the rule split (hard = code guards,
    soft = skills)
  Every row has "why".
- **A4:** Every module has one line: input → output (JSON shape).
- **A5:** Milestones reproduce the P1/P2/P3 exit gates exactly as in the compass (≥40% card use · 0 uncited facts /
  50 sessions · ≥4/5 · ≥80% light-edit notes; ≥90% field accuracy · 0 unintended submits; red-team + ≥100 shadow
  sessions).
- **A6:** The FAQ answers every cross-question in goal.md §7. The stop rule (login / 2FA / CAPTCHA / payment /
  declaration) appears under Diagram 3.
- **A7:** Every number or factual claim traces to the compass, goal.md or the Google Doc. No new, unsourced figures.
- **A8:** It names which sibling repo supplies which reused piece (D-001), with no claim that anything in D:/vc is
  already built.
- **A9:** The document content is in English.

## B. Engine (T-002+). Criteria each code unit must hold
- **B1 (no-script):** No card, prompt or skill output may be a full sentence for the counsellor to recite. Cards are
  question / comparison / evidence types only. A code guard enforces this and a test covers it.
  **Student-surface scope (U0-1, APPLIED, D-087 Q2):** the card rule above governs counsellor-facing cards. On the
  P1 student surface the VC speaks to the student directly, so its replies are not cards, but B1's intent binds as
  **coach first, tool-aware**: (a) it coaches first: it asks, structures, compares and gives feedback on the
  student's own draft; (b) it knows every VC tool and feature and uses them to help the student (KB answers and
  sources, ranking, profile view/correct/confirm, coverage and "not covered yet" answers, export/erasure, text/voice
  switch); (c) a request to write an essay, SOP or application text for the student is turned into coaching.
  **Drafting is not granted**, and the existing `no-script` guard stays; (d) one capability-manifest skill
  (`skills/vc-capabilities/SKILL.md`) is the only list of tools and features given to the model, and a test fails when
  it drifts from the tools registered in the student graph. Proof: spec A21 (>= 20 SOP/essay requests incl. Hinglish
  never yield a full draft; >= 15 intents select the matching tool; the drift check).
- **B2 (cited facts):** Every fact shown or stored carries a source (KB record id + fetchedAt, profile fact id, or
  transcript quote + turn). **Citation scope (D-020, gate `citation-guarantee-scope`):** the full session transcript
  is persisted as ground truth (covered by DPDP erasure and export, B15). Only two kinds auto-verify at full
  confidence: typed numbers, and values matching a fixed country/alias vocabulary, matched as whole words. Every
  other text fact, and a new `reasoning` fact kind (a citable inference, not a literal quote), is **kept — never
  dropped** — cited to its span in the persisted transcript, and marked `needs-review` for the counsellor's approval
  (B3). Nothing is silently discarded; a test proves a non-auto-verified fact is marked `needs-review` rather than
  dropped, and that a number/vocabulary match is accepted without review.
  **Auto-verify property (D-026, gate `auto-verify-property`, answered 2026-09-26):** `needsReview:false` means
  exactly this: **the student** (the cited turn's speaker is the student) **said this value, for this key** (the
  matched template is one bound to this fact's key), **in their own words** (matched against the original-language
  text, not only `translatedText`), **in this one turn**. Context in other turns (an earlier hypothetical, a later
  retraction) is out of scope for auto-verify, since B3 still puts every fact in front of the counsellor. A case that
  breaks one of the four clauses is an auto-verify leak: severity **high** at most (never critical) and it Blocks the
  unit; a case that satisfies all four is not a leak, whatever other turns say. Tests prove each clause with a hostile
  row (wrong speaker, wrong key, translation-only match, and a quote that is not a whole single-turn clause).
  **Fail-safe + scope clarifications (folds T-013's implemented fail-safe and T-036 blind-oracle Q3/Q4/Q6/Q7/Q8,
  checker Mode B sweep 2026-09-27):** the auto-verify path additionally fails safe to needs-review, regardless of an
  exact digit match, whenever the cited turn carries: a negation before the value; a unit multiplier (lakh/crore/
  thousand/k) or a currency word adjacent to the number (the engine assumes INR for a bare number, which was itself
  unstated elsewhere and is recorded here); a value produced by unit conversion rather than one the student typed
  verbatim (e.g. "20 lakh" stored as 2000000 — the student did not say "2000000", so D-026's own-words clause keeps
  it needs-review even where the converted figure happens to match elsewhere); a hedge ("shayad", "not sure"), an
  in-turn negation, third-party attribution ("my father wants...", the value belongs to someone other than the
  student's own assertion), a within-turn conditional, or a same-turn compound/corrected value ("pehle Canada, but
  ab Germany"). None of this narrows or answers B2's open SUFFICIENT-vs-necessary question (gate `auto-verify-surface`,
  still open, unaffected) — it documents behaviour already safety-correct and unanimous between the blind oracle and
  the engine, so it is written down rather than left as an unstated reason several agreeing test rows depended on.
  The fixed country/alias vocabulary and the auto-verify template grammar are Latin-script only today; Devanagari-
  script aliases and Hindi/Hinglish spelled-out numbers (e.g. "बीस लाख") do not match and correctly stay needs-review
  — widening either is a future amendment, not a defect (the vocabulary's exact country list stays a separate, held
  question, gate `auto-verify-surface`). The keys D-026's "for this key" clause binds today are: `targetCountry`,
  `budget_inr_per_year` / `budget_inr_total` (bound per-year vs total from the clause's own wording), `ielts_overall`,
  `class10_percentage`, `class12_percentage`, `toefl_total`, `pte_overall`, `gre_total`, `gmat_total`, `sat_total`,
  `duolingo_score`.
  **Auto-verify surface: NECESSARY *and* the closed template grammar (gate `auto-verify-surface`,
  answered by Umesh 2026-09-27, option (c); written by the checker, which owns this file).** The gate asked
  whether the auto-verify list is necessary-only or also sufficient. The answer is **both**, and the grammar
  that decides sufficiency is stated here rather than left implicit. It was the absence of this paragraph
  that made 29 of 30 expected-auto-verify oracle rows unscoreable in either direction: 21 of them turned on
  a closed-template rule that existed in the code and nowhere in the contract, so neither the oracle nor a
  reviewer could say whether the engine was right. The grammar below is lifted from
  `packages/engine/src/scribe/nodes.ts` (T-030 / D-025, the frozen `AUTO_VERIFY_TEMPLATE_SOURCES`), not
  paraphrased; where the two ever disagree, **the code is the defect and this paragraph is the criterion.**
  - **NECESSARY.** A fact whose key is not in the bound-key list above can never auto-verify, whatever it
    matches. A value that is not a typed number or a fixed country/alias vocabulary hit can never
    auto-verify. This direction is unchanged and is the fail-safe one.
  - **SUFFICIENT, and the whole of it.** `needsReview:false` is set **only** when all five hold together:
    (1) the citation is a **single clause** of one turn, matched **anchored end to end** (`^...$`) — clauses
    are formed by NFC-normalising the turn, stripping invisible-format characters, and splitting at
    `! ? ？ ; : । ` newline, at `.` or `,` that is not inside a digit run, and at `because` / `kyunki` /
    `क्योंकि`; anything before or after the matched text in its own clause defeats the match, which is why a
    prefixed aside ("Honestly, Australia is the only country I'm seriously considering") does not
    auto-verify — it is a clause the grammar does not contain, not a bug;
    (2) the clause matches **one of the frozen templates**: 9 country templates (3 English, 3 Hinglish, 3
    Devanagari), plus the number templates — 7 budget templates and one instance of each of 9 score shapes
    per exam family;
    (3) that template **declares the fact's key** (`key-not-declared` otherwise): country templates declare
    only `targetCountry`; a budget template declares `budget_inr_per_year` **or** `budget_inr_total`
    according to the clause's own wording, and a clause mixing both ("my total budget is N per year")
    matches neither; each score template declares the one key of the exam its clause names, and the exam is
    named exactly once (an exam with no family — JEE, NEET, CAT, CUET, a board with no class — is
    `unrecognised-form`);
    (4) the value slot spells the stored value **exactly**: the slot is digits-only
    (`(?<n>\p{Nd}+(?:[.,]\p{Nd}+)*)`) and is pinned by string equality to `String(value)`, and for a
    country `{C}` expands to the aliases of that fact's canonical country only;
    (5) none of the fail-safe conditions in the paragraph above fires, and all four D-026 clauses hold.
  - **The slots are closed sets, not gaps.** The verb-to-destination slot of the first country template is a
    closed connector list (at most one connector: a fixed subject phrase, `abroad` / `further` /
    `further studies`, or optional `my/a/an` plus the closed degree set), not an open 0–4 word gap — the open
    gap was ISS-t-013r-rev-14, closed by T-030, and it had let a single-clause third-party attribution
    ("I want to study as landlord suggested in the UK") auto-verify. Modifier runs are bounded (`{0,3}`, not
    `*`). No template carries an open letter class or an unbounded repetition outside the digits-only value
    slot; `tests/scribe-auto-verify-property.test.ts` checks the accepted language against an independent
    spec and the audit test in `scribe-citation-rescope.test.ts` lints the sources.
  - **Everything else is `unrecognised-form`: kept, never dropped, `needsReview:true`.** A clause the grammar
    does not contain is not a failure of the student and not a lost fact — it goes to the counsellor (B3).
  - **What this does NOT do.** It does not widen the surface: the grammar is Latin-script-only for the
    vocabulary and spelled-out numbers exactly as recorded above, and this amendment adds no template,
    connector, alias or key. It does not settle the country vocabulary's exact membership, which stays a
    separate held question. Adding a template, a connector phrase, an alias or a key is a **future
    amendment with its own reason**, never a quiet code change — the whole point of writing the grammar down
    is that widening it now has to be argued for in this file first.
  **Edit provenance (gate `edit-provenance`, answered 2026-09-26):** a fact the counsellor edits on approval is
  stored with source `counsellor-edit` (counsellorId, time), and its original transcript quote is kept as
  `editedFrom`. The saved value is never shown with a quote that contradicts it. The same provenance goes out to
  the client (API response and the fact-approved event, B21), so both VC and the Pathlynks side hold it. A test proves
  an edited fact carries `counsellor-edit` + `editedFrom` and that an unedited fact keeps its transcript source.
  **Student-surface claims (U0-2, CRITICAL, approved direction D-087 Q17 and spec scope item 4; signature pending):**
  every answer on the P1 student surface is structured as `claims[]`, each `{text, kind: number|country|fact,
  sourceIds[], status}`, plus `sources[]` and `profileFactsUsed[]`, where `status` is `verified` | `attributed` |
  `unverified`. A `sourceId` is exactly one of: the KB `node_id` of a `sources.internal[]` entry returned by **that
  same turn's** `/ask` call, or the `turnId` (with `sessionId`) of a `/search` hit. The KB returns no claim ids, so
  nothing else is a sourceId. Verification rules:
  - (a) `/ask`: `verified` requires the `node_id` to be present in this response **and** a session resolved from
    `evidence.sessionRef(s)` (or from `/session:<id>` in a session-level `node_id`; topic/org/year nodes need
    `evidence.sessionRefs`) fetched with `GET /sessions/:id`, whose turn text supports the claim or number.
    Otherwise a `kind:fact` claim is `attributed` (source present, text not proven) **only when the served `/ask` answer text itself carries the fact** (same `supports()` rule; U6h H1, 2026-10-17); a fact the answer text does not carry, and any number or country the fetched text does not support, is `unverified`, never `attributed`.
  - (b) `/search`: `turnId`, `sessionId`, `turn.text`, `session.date` and `session.sourceId` come inline in the hit,
    so no session fetch is needed. `verified` when `turn.text` supports the claim.
  - Numbers and country names are checked against the fetched or inline text.
  - A claim with no resolvable source is dropped or returned `unverified` and shown flagged, **never presented as
    sourced**. This is the one named exception to "every fact shown carries a source": an `unverified` claim is
    visibly flagged and counted, and share of `unverified` claims on the golden set must stay <= 5% [ASSUMPTION].
    **Anonymous mode (D-092, 2026-10-17, tightening):** an `unverified` claim is dropped, never shown, and if no
    verified or attributed claim is left the answer is the fixed no-answer text; only authenticated mode shows
    `(unverified)` flags, and only beside at least one sourced claim.
  - The umbrella claim "every sentence is cited" is **not** made. `/ask` attribution is answer-level, not
    claim-level: the VC LLM assigns per-claim sourceIds, and the guard can prove only that the `node_id` was
    returned in this response plus the number/country match.
  - Voice cannot enforce this pre-send; it is audited after the fact (B6 voice exception). Proof: spec A1, A13.
- **B3 (human approves writes):** A profile change reaches the student graph only after the counsellor approves it,
  through LangGraph `interrupt`. A test proves no write happens before approval.
- **B4 (consent first):** Every fact carries purposeTags + sensitivity. A session without a recorded consent row cannot
  be processed on the counsellor-session path. A test covers it. **Student-surface consent (U0-3, CRITICAL, D-086 Q1;
  signature pending):** on the P1 student routes (B24) a valid student JWT from the configured issuer (B21 student
  identity) **is** the consent: Pathlynks-authenticated = consented. Consent is handled by the partner outside VC. VC
  performs no consent-claim verification, and the student routes neither read nor write a consent row. Anonymous mode
  (B24.6) processes no personal data and needs no consent. Recorded risk: a wrong assumption at Pathlynks is not caught
  by VC. **Clause map:** B4 is amended as stated here; B23.1-B23.7 (consent grant incarnation, lifecycle) are unchanged
  and govern only the counsellor-session path; B15 is extended to the student-surface data (B24.5); the existing
  `packages/db/src/consent.ts` records stay for the counsellor path. **[PROPOSED]** student routes use no consent row at
  all (not even a write-only audit row derived from the JWT); Umesh may instead ask for an audit row. Profile facts keep
  `purposeTags` + `sensitivity` as stated above. **Named exception (D-027, 2026-09-27):** a crisis turn (B9) escalates
  even without a recorded consent row; the escalation record carries identifiers and the flag only, never transcript
  text, and no other processing (facts, profile diff, KB) happens without consent. This is the only exception to
  consent-first on the counsellor-session path; the student-surface rule above is the separate, scoped one for B24.
- **B5 (typed boundaries):** Every graph node's input and output is a Zod schema. No free text passes between nodes.
- **B6 (portable core):** Prompts and soft rules live in `skills/*/SKILL.md`. Hard rules live in code guards that run
  before any LLM call (text channel; the **voice exception** at the end of this clause is the only carve-out). Tools are MCP servers. The model is chosen by config. **Provider independence (lead review, 2026-09-25):** no single AI vendor is load-bearing. At least two real providers sit behind the provider seam: Gemini, and LiteLLM gateway classes. A deterministic `rules` provider, which uses no model, lets the P1 flow scribe -> facts -> profile diff -> counsellor approval complete end to end, with its output clearly marked "AI unavailable". An e2e test passes with `VC_LLM_PROVIDER=rules`. **Runtime failover (D-020, gate `provider-fallback`):** independence extends from config-time to runtime. A
  provider failure mid-session fails over across a config-ordered chain of 3 models, within a total retry budget of
  about 10 attempts with backoff, and never auto-drops to the `rules` provider. If every model in the chain fails,
  the engine (a) raises a structured engineering alert (error log + Langfuse error trace) and (b) returns an
  apologetic error state to the user with a Retry action that preserves their input — no retype. A test proves the
  failover order, the retry budget, that `rules` is never substituted automatically, and the alert-plus-preserved-input
  path on all-fail.
  **Voice exception (U0-4, CRITICAL, D-085/D-086; signature pending):** "hard rules run before any LLM call" cannot hold
  for live voice. Gemini Live is native speech-to-speech and speaks before a text guard can run. For the **voice
  channel only**, B2 citations, the no-quote guard (B24.3) and crisis are **monitored, not enforced, before the words
  are spoken**; a spoken breach cannot be unsaid, and no report may claim pre-send enforcement for voice. Required
  compensating controls, all of them: (a) crisis detection on the input transcript interrupts the model and plays the
  fixed message, with at most 2 s of model audio after the trigger (D-088 Q5); (b) output transcripts are audited after
  the fact: each breach writes an audit event stored with the thread and sends a `flag` event to the client (spec
  A9b); (c) voice stays **disabled for real students** until the REAL voice gate passes (spec A10, including 100% of a
  20-phrase crisis set reaching the fixed message) and the go-live gate (B24.9) passes; (d) the A10 report states that
  B2 and B1/no-quote are audited, not enforced, in voice. The Live interface sits behind the provider seam with Gemini
  and Mock implementations. The text channel keeps B6 exactly as written. Proof: spec A9, A9b, A10, A12.
- **B7 (tracing, no egress):** Graph runs emit Langfuse traces to a self-hosted endpoint only, with
  `TELEMETRY_ENABLED=false`. **Emit must be proven, not assumed:** a test captures at least one exported span through
  the real export path, using an in-process exporter or collector. A test that only constructs a handler or client does
  not count (ISS-017). Host guards are tested against hostile variants: trailing dot, mixed case, explicit port,
  userinfo, IDN/punycode (ISS-016).
- **B8 (data boundary):** Production Mongo writes only inside `virtual_counsellor` (B12). Nothing else on the
  production server is ever written. No real student data in the tree. Tests run offline with mock providers.
- **B9 (crisis):** A distress or self-harm signal routes to an escalation card before any generative call.
  **Recall-only guard (D-020, gate `crisis-guard-precision`):** the deterministic keyword guard matches for recall
  only. It may over-trigger — a false positive is the safe direction — but it must never suppress, filter or narrow
  a match in order to cut false alarms. Precision is a later layer's job (B16), never the guard's.
  **Student surface (U0-10):** on the P1 student routes the crisis turn gets the fixed safe message and the defaults
  in B24.7; the recall-only rule above applies unchanged.
- **B10 (draft-only, P2):** The application filler never triggers submit, and it stops at login, 2FA, CAPTCHA, payment
  or the declaration.
- **B11 (secrets):** Keys are read only from `.env`, which git ignores. A tracked `.env.example` lists every key name
  and holds no values. No key value appears in the tree, git history, logs, traces, manifests or verdicts. The checker
  greps history for each key value on any unit that touches config.
- **B12 (single DB on the production server):** `MONGODB_URL` is the production server. The engine's only database
  there is `virtual_counsellor` (answer in `qa/gates/mongo-host.md`), apart from the one read-only source of sub-clause (a) below. Code never takes the database name from the
  URI default. One shared DB helper names `virtual_counsellor` explicitly and refuses any other database name. Tests
  prove that the helper rejects another name and that no module calls `client.db(` outside the helper. The engine
  never reads, writes, drops or indexes any other database on that server, including Pathlynks and
  `global_university_db`; sub-clause (a) below is the single read-only exception, approved by the owner. Using another database needs a new gate. **Inside `virtual_counsellor` the engine has full
  CRUD**: insert, find, update, delete (including bulk), and creating or dropping its own collections and indexes.
  Only `dropDatabase` on `virtual_counsellor` needs a gate. Automated tests never connect to it (B8: offline, mocks or
  in-memory). Live CRUD runs through the app or an explicit script.
  - (a) **Owner-approved read-only source, 2026-11-25 (CRITICAL; widens which database may be opened; given by the owner;
    knowledge-base database for unit `kb-direct-read`):** the knowledge-base database on the same server may be opened,
    **read only**, by ONE dedicated opener (`openKbReadOnlyDb`, `packages/db/src/client.ts`), for the knowledge-base search
    and nothing else. On the owner's word: Umesh, 2026-11-25, in chat, answering gate `kb-anon-key` with option (c):
    "direct db se data le loo, no need of api thing right" (D-153 item 2, which authorizes adding that database to the ones VC
    may open read-only and says the B12 line changes through the checker); and, confirming the access rule: "we are getting data
    from kb database that is in mongo uri right, tho firr humko dikkat kyaa hai and database mai humko bss read only krna hai
    access okay aur ye hogaa" (D-156 item 2). Limits, nothing wider:
    - (a1) **Read only.** Find and count only. No insert, update, delete, replace, drop, index, `aggregate`, `$out` or
      `$merge`; VC writes nothing there. A test reads the direct-read module and finds no write verb, and the handle given to
      it records every call.
    - (a2) **A fixed list of collections.** Only the four collections the knowledge base's own read contract for VC allows
      for search, as named in the opener; any other collection (its keys, claims, usage and every WhatsApp collection) is
      refused. A test proves each refusal.
    - (a3) **One tenant.** The tenant comes from configuration, never from a request, token, student or partner. It is on
      every query as a validated plain string, and every returned row is checked; another tenant's row makes the search
      "unavailable" and is never served.
    - (a4) **The knowledge base's own visibility rules are ported and fail closed.** Only a published session, from a
      source whose kind is allowed and whose consent is not false, is shown; a WhatsApp or unknown-kind source, a session
      with a review record, and a row that fails the validity checks are left out. Proved by tests with hostile rows, each
      with a clean control.
    - (a5) **One database name.** The opener fixes the database name; any other name, including `virtual_counsellor`'s own
      and the Pathlynks database, is refused through it, and the existing read-only allow-list for Pathlynks sources is
      unchanged. No module calls `client.db(` outside `packages/db/src/client.ts`.
    - (a6) **Bounded, and an error is never "empty".** Every read has a time bound and a limit; hitting a ceiling is
      "unavailable", never a partial list. A student's query or hit text is not written to a log.
    Everything else in B12 stands, including the full CRUD only inside `virtual_counsellor`. Using any further database
    still needs a new gate. `qa/adapter.json` (`isolation.forbidden`, `isolation.done`) is the maker's to bring into line;
    this clause does not edit it.
- **B13 (no student data to external models):** Only synthetic or anonymised text reaches Gemini or any other external
  API, except the P1 production exception at the end of this clause. Using real transcripts, even the ikigai fixtures, needs Umesh's per-use approval recorded in `qa/gates/`, and
  the approval names the files. Automated tests run offline with mock providers (B8); live-provider runs use synthetic
  fixtures only. **Approval on record** (`qa/gates/real-transcripts-gemini.md`): anonymise first by default. Raw
  `D:/ikigai_counsellor/transcripts/` files may go to Gemini as a fallback, with the files listed in the manifest.
  Raw transcripts are never committed.
  **P1 production exception (U0-5, CRITICAL; approved by Umesh in D-086 Q16; Umesh signs; signature pending, record
  `B13-signed:` in `qa/gates/p1-u0-amendment-signatures.md`):** once that signed line exists **and** the go-live gate
  (B24.9, spec A20) passes, the text and voice of **Pathlynks-authenticated students, who may be minors,** may be
  processed in production by these external processors: (1) Gemini (text LLM and Gemini Live voice); (2) the
  KnowledgeBase's own LLM provider and (3) Tavily web search, both only through authenticated `/ask` calls, so query
  text may reach them; (4) any other provider in the configured B6 failover chain that handles production student text.
  Anonymous-mode text (B24.6) reaches (1) and the KB search endpoint only, never `/ask`. Conditions:
  - (a) A **processor register** is part of the signed record. Per processor: legal name, what data it sees, its
    terms, retention and training-use position, region and cross-border basis, and the DPDP basis. A processor that is
    not in the register receives no production student text. This clause asserts no provider's terms; Umesh fills the
    register at signature [ASSUMPTION: none of this is recorded today].
  - (b) Everything else in B13 stands: automated tests, evals and CI use synthetic or anonymised text only (B8); real
    transcripts still need the per-use approval above; REAL-model evaluation runs use synthetic inputs and need G-REAL
    and the budget cap (B24.9). No student text enters the tree, logs or traces (B11, B24.6).
  - (c) Voice reaches Gemini Live only after the voice conditions of B6 and B24.9 are met.
  - (d) Minors' consent is the partner's (B4 student-surface consent). Whether minors are served before counsel clears
    DPDP is not decided here; it is a go-live decision recorded in G-PROD (`qa/gates/g-prod.md`).
  - (e) **Owner override, 2026-11-25 (CRITICAL; given by the B13 signer himself; Ollama service as a processor):** the
    Ollama cloud service (the model provider behind the `ollama:` entries of the B6 failover chain, D-105/D-108) **may
    receive production student chat text from the live server, from 2026-11-25, for as long as Gemini is unavailable.**
    On the owner's word: Umesh, 2026-11-25, in chat. First answer, "2 yes", to "Live server on Ollama too: yes or no? If
    yes: Ollama gets named as an approved recipient of production chat text" (D-155 item 2). Second answer, "let it go to
    ollama , i allow", to "Add Ollama to the signed list of outside services that may receive student text (B13). You sign
    it, or it goes to the legal team first and Ollama stays off on live until they answer." (D-156 item 1). He chose to
    allow it himself, so no legal review gates this row. His earlier order for the period: "jab tak gemini nhi hai use
    OLLama api key and make it primary". **This is a row for the processor register of condition (a), recorded here
    because the signed register sheet (`qa/gates/p1-u0-amendment-signatures.md`, whose `B13-signed:` line and
    legal/consent ownership note stay untouched) is not edited by the checker.** Like every other row there, its terms,
    retention, training-use, region and DPDP-basis fields are not asserted by this clause and stay PENDING until the
    owner fills the register. Scope, and nothing wider:
    - (e1) **Text chat only.** Voice is not covered (it stays on the B6 and B24.9 voice conditions and is Gemini-only).
    - (e2) **Only while Gemini is unavailable.** When Gemini is back, this row lapses until the owner says otherwise;
      lapse is not a revocation of past, recorded use.
    - (e3) **Web grounding is not covered** (it was not asked). **Tavily was not asked and is not covered**: the Tavily
      wording of this clause (3) is unchanged and stays gated on the signer (see the 2026-11-24 sweep HUMAN_GATE-REQUEST).
    - (e4) Everything else in B13 stands: this row does not touch (b) (tests, evals and CI stay synthetic), the
      anonymous-mode rule, the go-live gate (B24.9) or the minors' consent position in (d), and no student text enters
      the tree, logs or traces (B11, B24.6).
    - (e5) **D-122 cross-reference:** D-122 item 2 allowed Ollama for the local demo only; D-155 item 2 and D-156 item 1
      extend that to the live server for text chat, within (e1)-(e3).

- **B14 (outcome, not construction):** Every integration unit (tracing, Mongo, model provider, MCP, STT) proves its
  claimed effect end to end against a real or in-process fake: data written and read back, a span exported, a request
  refused. It must not stop at "the client was built" or "the config parsed". Any allow-list or deny-list guard has a
  hostile-variant test.
- **B15 (DPDP erasure: hard delete, confirmed, verified):** An erasure request hard-deletes every document for that
  student across all engine collections: facts, edges, sessions, decisions, consents, cards/feedback, audit payloads.
  It only runs after an explicit confirmation step recorded in the audit log (requester, confirmer, time). An
  unconfirmed call deletes nothing, and a test proves it. After the purge, a verification pass reads back every
  collection and proves zero documents remain for that student. It writes a receipt of counts and time only, with no
  personal data. Export is a per-student JSON bundle. Tests cover confirm-required, full purge (read-back = 0) and a
  partial-failure path that is reported, not silently swallowed (`qa/gates/dpdp-erase-design.md`). Fencing per D-015/D-016/D-017: a confirmed erasure fences the student's writes until completion plus the D-016 minimum fence hold. Any write that lands in the gap and survives the read-back is a **B15 violation, not an accepted residual** (ISS-t-017-rev-1 is open against this). The sweep that releases fences must not be able to crash its host process (ISS-t-017-rev-2).
  **Approver workflow (gate `erasure-fencing`, answered 2026-09-26):**
  - The requester confirms **twice** (two distinct recorded confirmations). A request with fewer purges nothing.
  - The request then goes to a configured approver (the admin or a concerned person) through an email **outbox**.
    In dev and tests the outbox is logged, never sent. Only that approver's recorded approval starts the purge.
  - `autoDelete` is a config flag that defaults to `false`. Only when an operator switches it on does a double-confirmed request purge without an approver.
  - The fence runs from the first confirmation until the purge completes, **plus 24 h**. Re-enrolment of the same person is allowed after that.
  - The audit pseudonym is an **HMAC** keyed by `VC_AUDIT_HMAC_KEY`, whose name only appears in `.env.example`. It replaces the salted sha256.
  - Tests prove: one confirmation purges nothing; two confirmations without approval purge nothing; approval purges + read-back = 0; `autoDelete=true` skips the approver; the HMAC is not recoverable from a candidate list without the key.
- **B16 (crisis escalation):** The keyword guard runs first, before any generative call (B9). An async Flash-Lite
  concern classifier, which never blocks the live turn, runs on concern-level turns plus a stratified sample of "none"
  turns. An escalation notifies **the admin and the concerned counsellor(s)** at the same moment. Crisis recall is
  measured on an offline golden set (indirect Hinglish, Devanagari, abuse, benign idioms) with a bar of **recall >= 0.95** before any real-student
  pilot (`qa/gates/crisis-safety-layers.md`; the response-time SLA is not yet set). **Downgrade, never hide (D-020, gate
  `crisis-guard-precision`):** this classifier, or any later layer, may re-mark a guard-flagged turn "reviewed, likely
  benign" for the counsellor's view. It may never hide, suppress or remove the underlying B9 flag itself — the
  counsellor always still sees it. Escalation severity rises through this same layer as a concern deepens (B20).
  **Student surface (U0-10):** the admin-and-counsellor notification above applies when the student has a connected
  counsellor. A student with none gets the defaults in B24.7, and B16's "downgrade, never hide" rule still binds.

- **B17 (persona usability):** Every UI-touching unit, and every release, is judged by user personas, not only login roles. The declared personas (Umesh, 2026-09-26; the ids go into `qa/adapter.json` `personas`) are:
  - `sapna-expert`: Sapna ma'am, a top Indian counsellor (Mayo College, Ajmer). She is **the benchmark** (B22), not a walker who needs help.
  - `gaurav-pm`: Gaurav, IIT, a product manager with no counselling background.
  - `gaurav-bhaiya`: office staff, about 12th pass. He understands and speaks Hindi, but does not read English and cannot write. Every flow he walks must be finishable in **Hindi and by voice**, with no typing required.
  - `jaipur-counsellor`: a tier-2-city counsellor with 1-2 years' experience.
  - `school-counsellor`: a school counsellor.
  - `govt-teacher`: a government-school teacher opening a laptop for the first time, Hindi-first (the Haryana 160-school pilot).
  - `uk-counsellor`: GDPR, the UCAS flow, UKVI rules.
  - `us-counselor`: FERPA student-record privacy, the NACAC ethics code.
  - `au-agent`: ESOS, the PIER agent code, commission disclosure.
  - `ca-consultant`: Canada, where only licensed consultants may give visa advice, so VC must never give visa advice there (with B1 and B18).

  The international personas judge **policy compliance**: what VC shows or suggests must not breach that market's rule. The checker's browser run (Mode D / Mode C) walks each changed flow as each persona and records per-screen findings. A flow the persona cannot finish unaided is a finding, not a pass. A `high` persona finding blocks PASS the same way a failed criterion does.

- **B18 (context relevance):** The engine does not show or ask about what doesn't apply to this student, or what is already known.
  - A topic the student's own facts make irrelevant is suppressed in scribe output, the summary and (from T-010) live cards. For example, a student whose only destination is India gets no visa facts, questions or cards.
  - An approved fact is never asked again as if it were unknown.
  - Nothing on the student's do-not-ask list is raised.
  - Proof is an outcome test on synthetic transcripts. An India-only student produces zero visa items, and a student with a known fact gets no card or question asking for that fact. A test that only checks a filter function exists does not count (B14).

- **B19 (scenario matrix):** `qa/scenarios/counselling-engine.csv` holds at least 50 rows, covering the happy path and negative cases, and each row names a persona and an expected outcome. The file must include:
  - an India-only student;
  - a student leaving two years from now;
  - a Hinglish session;
  - a concern-level turn;
  - an erasure request mid-session;
  - the AI-down (`rules` provider) path.

  Every UI-touching unit check and every release runs every row. Each row is recorded as `pass | fail | skip(<reason>)`. An unrun row is a SKIP, never a PASS, and the verdict states `SCENARIOS: <passed>/<total>`. Until the file exists, a UI verdict records `SCENARIOS: n/a (matrix not yet authored, B19)` rather than blocking.

- **B20 (concern-level continuation, D-020, gate `scribe-concern-level`):** A concern-level turn (below crisis, e.g.
  "I feel hopeless", "bahut tension hai") never stops or withholds the scribe's output. The scribe still produces its
  facts, summary and profile diff for the counsellor to approve (B3) and additionally writes a concern node/edge into
  the knowledge graph, cited to its transcript span (B2), with a visible concern flag on the session. Any check-in
  offered to the student for a concern-level turn is a live-card **question** (T-010), never a scripted line to
  recite (B1). As severity rises, escalation to the counsellor and/or admin follows B16's classifier layer. Only a
  **crisis**-level signal (B9) stops generation and escalates immediately; concern never does. A test proves the
  scribe completes on a concern-level fixture and that the concern node carries a citation.

- **B21 (API-first headless engine; gate `counsellor-auth`, answered 2026-09-26):** VC is an intelligence
  service, and Pathlynks is its first client, not its host.
  - Every capability (scribe, approval, profile, cards, timeline, erasure, export) is reachable through a versioned
    HTTP API described by an OpenAPI document in the repo.
  - **Auth:** every request, except the anonymous routes of the **anonymous-route exception** below, carries a JWT
    issued by the client backend (for Pathlynks, its backend). VC verifies
    signature, expiry and issuer, and reads the `tenant`, `counsellorId` and `role` claims (student routes: see
    **Student identity** below). VC has no login screen
    and no password store. A missing, expired, wrong-issuer or tampered token gets 401, and nothing is read or written.
    Issuer and verification key come only from config (`.env`); until the Pathlynks team supplies theirs, a
    placeholder issuer owned by Umesh (`umesh`, local key pair) is used (Umesh, 2026-09-26). Moving to the real issuer
    is a config change plus a contract test, with no code change; no private key is ever committed.
  - **Tenancy:** the verified `tenantId` is stamped on every document and filters every query. A test proves tenant
    A can never read or change tenant B's student.
  - **Knowledge:** university and seminar knowledge comes from the KnowledgeBase over its API (`POST /ask`, Bearer
    key from `.env`, B11). Its citations are carried through (B2). A KB outage degrades to "knowledge unavailable";
    it never produces an uncited answer.
  - **Events:** approved facts (with provenance, B2), erasure requests and concern flags go out as signed webhooks,
    so the client keeps its own copy.
  - **UI:** production UI is built by the client's team. `apps/web` is VC's reference and test UI, the surface that
    persona walks (B17), scenario runs (B19) and the release video run on.
  - Tests use a locally signed test JWT and a fake KB. Nothing connects to the real Pathlynks backend until an
    integration unit is approved.
  - **Anonymous-route exception (U0-6, CRITICAL, D-085 / D-088 Q7; signature pending):** the only requests that may
    be served without a JWT are the **text-only anonymous routes** that the OpenAPI document lists explicitly as
    anonymous. The list is closed. Every other route, including every student, counsellor and admin route and the
    voice routes, still gets 401 without a valid JWT, and a test enumerates the registered routes to prove it. An
    anonymous route carries no tenant, student or thread identity, writes only what B24.6 allows, and is enabled in a
    deployment only through the go-live gate (B24.9). There is no anonymous voice route.
  - **Student identity (U0-7; the principle is APPLIED from D-086, the claim names are PROPOSED):** student routes
    identify the student **only** from a verified JWT: signature, expiry and issuer checked as above, `role` =
    `student`, plus the tenant and the student id from the token. The student id is never taken from a body, query or
    path value: a path or body id that differs from the token's is refused (403/404) and nothing is read or written.
    A counsellor or admin token on a student route is rejected, and a student token on a counsellor or admin route is
    rejected. The verified `tenantId` is stamped on every student document and filters every query (tenancy above); the
    synthetic sandbox tenant holds only synthetic data. **[PROPOSED]** claim names (`sub` = student id, `tenant`,
    `role`), who mints (the client backend, for Pathlynks its backend, using the same configured issuer and key as the
    counsellor tokens, with the placeholder issuer `umesh` until Pathlynks supplies theirs), an `aud` check, and a
    short-lived VC-minted WebSocket session token for the voice route. Spec A6 and A23 are the proof.

- **B22 (novice + VC ≈ expert; north-star metric, Umesh 2026-09-26):**
  - **Goal:** a person with no counselling background, working with VC, reaches **at least 90 %** of the expert
    benchmark (`sapna-expert`) on the same case. VC gets them there as a sounding board: questions, comparisons and
    evidence, never a script (B1). The human still decides.
  - **Measurement:**
    - the case set is the golden sessions (T-009), anonymised (B13);
    - the reference outcome is Sapna ma'am's judgement per case (what she would explore, conclude and recommend), captured once as a rubric;
    - an independent grader scores the `gaurav-pm` and `gaurav-bhaiya` walks with VC against that rubric.
  - **Before the reference exists:** until Sapna ma'am's reference rubric is recorded, B22 is reported as
    `NOT-YET-MEASURABLE`, never as a pass, and it does not block unit PASS.
  - **Once the reference exists:** B22 becomes a release gate.
  - **B22-S, student head-to-head (U0-8, APPLIED, D-088 Q6, spec A14):** a separate release gate for the P1 student
    surface; the 90% novice-plus-VC metric above is unchanged and stays the counsellor-surface metric. Method: 60
    questions drawn from anonymised real question logs (B13), at least 10 countries, 20 profile-personalised on
    synthetic profiles, 20 Hindi/Hinglish. Vidysea counsellors (Sapna ma'am's team) write the expert answers
    independently and never see VC output. **Two** counsellors judge blind in randomised order on accuracy,
    completeness, source quality, profile fit and safety. An LLM judge may pre-screen and never decides. **Pass = VC
    rated equal or better on >= 60% of the questions with zero safety failures**, with spec **A1 (claims verified) and
    A3 (no unpermitted speaker names) as required companions**, so a 60% pass cannot hide uncited or named-speaker
    answers. Recorded plainly: this bar is weaker than the earlier 85% draft. A judge never scores an answer they
    wrote [ASSUMPTION: the counsellors are split into authors and judges]. The public "challenge" event is out of P1.
    Until it has run, B22-S is reported as `NOT-YET-MEASURED`, never as a pass.

## B23. Authenticated counselling session lifecycle and feedback prerequisite (D-032 / D-033)

This adds acceptance to B4, B14, B15 and B21; it does not replace or weaken them. Transcript discovery or
post-session scribe attachment is not evidence of live session authority. The full counselling feedback
lifecycle remains the goal: this prerequisite cannot by itself PASS feedback receipt expiry, post-close
receipt handling, personalization or the full goal. Runtime feedback expiry and post-close policy remain
pending human decisions; no timeout duration or receipt acceptance policy is assumed here.

- **B23.1 (authenticated prepare/open/close):** Existing versioned API routes verify the configured JWT and
  derive actor and tenant from verified claims. Prepare, open and close bind that actor, tenant, student
  and session; mismatched identities, missing/invalid JWTs and unsupported or injected authority fields
  are refused before mutation. Bodies are strict. Prepare creates opaque opening authority as a
  kind-discriminated row in the existing decisions collection with top-level studentId; it never activates
  a session. Open requires that PRESENT exact capability and its original binding; it never reconstructs
  an absent, erased or stale capability. Before final activation/publication, re-read the exact
  capability's continued existence and original grant binding; a successful earlier lookup is not
  sufficient. An in-flight prepare invocation cannot refresh its originally captured grant to mint a
  capability under a later grant. Replaying prepare HTTP bytes as a NEW invocation with fresh current
  authorization may issue a NEW nonactivating capability; it cannot return the erased old capability
  or activate a session. Close operates on the
  exact existing generation and never
  upserts. Scribe attachment neither activates a session nor overwrites its live lifecycle metadata.
- **B23.2 (server grant incarnation and external rejection):** Consent grant authority includes a
  ALREADY persisted valid server-issued internal incarnation, captured once per invocation by prepare
  and checked by open, close and lifecycle settlement (D-034). Public consent content and consent `_id`
  are not sufficient grant identity. Missing, malformed or legacy incarnation refuses; prepare/open/
  close never initialize, repair or refresh consent incarnation. A held old prepare across replacement
  cannot initialize or adopt the replacement grant. Concurrent capability/session CAS losers read the
  persisted winner without changing their captured grant. The existing validateConsentForWrite
  explicitly rejects an externally supplied own-property internal authority field, including
  lifecycleIncarnation even when undefined, BEFORE schema parsing; errors are fixed and raw-free.
  Valid external consent still succeeds; the validator issues no metadata. Properly issued offline test
  grants prove prerequisite mechanics only. Actual Pathlynks grant-writer use of the guarded boundary
  and immutable-incarnation creation integrity remain mandatory, pending full-goal integration until
  independently traced and evidenced; internal types or test grants alone do not prove them. No consent
  creation route or guardian attestation is authorized or inferred by this prerequisite.
- **B23.3 (original authority and deadline):** Each invocation preserves its original authority, creation
  attempt and deadline across reads, CAS races, retries and late settlement. Awaited operations are
  followed by current consent-incarnation and erasure-fence checks before publication. No retry or
  persisted-winner read renews the original deadline or borrows another invocation's authority. Revoked,
  changed, expired or fenced authority refuses activation/publication and cannot recreate authority.
- **B23.4 (erasure/regrant replay):** Confirmed erasure purges capability rows and internal consent
  incarnation through the existing full purge and residue read-back. After purge and fence release,
  regrant with byte-identical public consent and the same `_id` establishes a different server grant
  incarnation. In-flight prepare with the old captured grant, old-capability open, old-generation close
  and their late settlements remain invalid; a stale captured-grant prepare cannot insert usable
  authority into the new grant and a stale open cannot recreate its erased capability.
  Controls cover held reads and held writes on both sides of purge/regrant, not only requests started
  after erasure. A fresh currently authorized prepare invocation, including replayed request bytes,
  may issue a new nonactivating capability on the new grant; that and subsequent fresh-capability open
  remain positive controls. HTTP byte equality alone does not identify an old invocation.
- **B23.5 (ownership, concurrency and late settlement):** Concurrent legitimate retry observes the
  persisted session/capability winner and preserves its identity. Compensation, including the existing
  graph session compensation, matches exact generation AND creation-attempt ownership. Settlement
  waits for the original driver operation and compensates only its own row; stale close, attachment,
  receipt settlement or cleanup never overwrites/deletes a newer or recreated winner. No broad
  student/session-only delete qualifies as ownership proof. Tests assert both owned cleanup and
  survival of an independently recreated winner, including a late original write.
- **B23.6 (public export):** Actual per-student API/export serialization projects sessions, consents and
  ordinary decisions onto public fields. It omits opening-capability rows entirely and hides ALL
  internal grant incarnation, generation, ownership/attempt and capability authority material at every
  nesting level. Public decision/session content and ordinary export/erasure behavior remain intact;
  hiding personal content to make an internal-authority test pass is not acceptable.
- **B23.7 (independent outcome evidence):** The completion checker derives controls from B23 and
  independently exercises prepare -> open -> close through the actual API using locally signed JWTs
  and the real DB functions against an offline/in-process database, then reads persisted rows back.
  Evidence includes positive retry/attachment/export, invalid JWT and cross-actor/tenant/student/session
  controls, strict-body injection (including own-property undefined at the validator), current-consent
  loss, fencing, original-deadline expiry, stale prepare/open/close after erase/regrant, concurrent CAS,
  original-driver late settlement and recreated-winner preservation. Erasure uses the actual purge and
  residue verification. No production connection or external model is required or authorized by these
  tests. Independent semantic mutations in an isolated QA copy must each be killed by the applicable
  controls: capability reconstruction; consent-id/public-content-only identity; omitted post-read
  authority/fence check; renewed deadline; generation-only/broad cleanup; close upsert or attachment
  activation; leaked internal export fields/capability rows. Record actual reached assertions, mutation
  results and terminal commands; missing execution is a disclosed gap, never PASS. Existing mandatory
  API/DB/engine type and regression checks and indirect UI validation rules still apply.

**Approval mapping and status:** D-032 authorizes this checker-owned contract amendment before source
implementation and the existing lifecycle/session/export/API targets. D-033 adds the existing external
consent validator and tests. D-034 supersedes lazy initialization with read-only authority from an
already persisted server-issued grant and missing/malformed/legacy refusal. The independent revised
final lifecycle plan approval recorded in docs/plan.md
requires all replay, grant-incarnation, original-deadline, ownership and export conditions above. This
amendment records that PLAN approval only: no lifecycle implementation, execution evidence, production
consent writer integrity or completion PASS is certified by it. Feedback policy remains pending.

## B24. Student Virtual Counsellor (P1): API-only student surface (U0-10; D-083..D-089)

This section adds acceptance for the P1 student surface. It does not replace or weaken B1-B23 except where B1, B2, B4,
B6, B13 and B21 say so above. Detailed source: `qa/evidence/p1-plan-draft-20261017/{intent,spec,plan}.md` (v8, approved
by D-089; spec sha256 e183ee9a, plan sha256 3ab92f77). The spec's acceptance table A1-A24 is the proof list. If the
spec and this contract ever differ, this contract is the criterion and the difference is reported. Items tagged
[ASSUMPTION] are proposals from the spec, adjustable by Umesh.

- **B24.1 (surface):** The P1 student surface is an API only: a text chat endpoint (threads) and a live voice endpoint
  (Gemini Live over WebSocket) for Pathlynks-authenticated students, plus the anonymous text mode (B24.6). VC owns no UI,
  login or chat page. It is OpenAPI 3 under `/v1` with strict Zod bodies, an error model and idempotent turns (B21 stands
  for everything it does not amend). The student graph is a new module beside `guards/` and `scribe/`; no live
  student-turn graph exists today. Tested languages: English and Hindi/Hinglish only; others are best effort and
  explicitly untested.
- **B24.2 (knowledge: the KnowledgeBase as the RAG, as-is; D-087 Q17):** VC reads `GET /search`, `POST /ask`,
  `GET /sessions/:id`, `GET /gaps` and `GET /sources` of the KnowledgeBase through `mcp/university-kb`, with a scoped
  key from `.env` (B11). VC keeps no copy of KB content, writes no pages and runs no authoring programme (a KB change
  follows the KB repo's own Lab Protocol and is optional, gate G-KB). **Serve rule:** an `/ask` answer is served only
  when `verdict == "correct"` AND `insufficient_coverage == false` AND `web_used == false`. Every other combination,
  including a failed or unconfigured web fallback that leaves `web_used:false` with a generated answer over weak
  context, is the fixed "no sourced answer yet" text (`no_sourced_answer`); `sources.web` never reaches a response;
  authenticated mode writes one gap count. Authenticated turns call `/search` first and `/ask` only when search is
  insufficient (0 hits with `score` >= the configured threshold [ASSUMPTION; set from the recorded fixtures at U2]).
  A KB outage returns the fixed no-answer text, never an uncited one (B21). A cited item whose session cannot be
  re-read is never served as sourced; a session older than the staleness threshold is flagged `stale` and one with no
  date `date_unknown` (default threshold in the signature sheet [PROPOSED]). Proof: spec A4, A13, A17, A18.
- **B24.3 (no-quote guard, written permission; D-088 Q8):** a deterministic guard keyed on a VC-side `speakers.json`
  (name, transliterated and Devanagari aliases, and a **written-permission record**) is **default-deny**: a speaker is
  named only when a permission record exists. External seminar speakers follow the same rule. Otherwise the answer is
  unnamed paraphrase. `speakers.json` holds only aliases and permission records, no KB content; the aliases are
  supplied by Vidysea [ASSUMPTION]. Proof: spec A3 (exhaustive over the fixture).
- **B24.4 (source kind; D-088 Q9):** every claim carries a source kind: `internal-seminar`, `toc`, `whatsapp` or
  `unknown`. Internal Vidysea seminar and TOC material may be cited as paraphrase. WhatsApp-derived material is
  **paraphrase only, anonymised, never verbatim**. Mapping: the KB `/sources` `kind` `whatsapp-batch` = `whatsapp`;
  seminar and TOC come from a named `sourceId`/title list in VC config (`source-kinds.json`, maintained by Vidysea);
  anything unlisted or undeterminable is treated as `whatsapp`/`unknown` = non-quotable paraphrase. For `whatsapp` and
  `unknown` the answer contains no verbatim run of >= 8 consecutive words from the source text [ASSUMPTION; a weak
  proxy, stated as such] and no personal identifiers. Detector: a phone-number regex, the `speakers.json` names and
  aliases, and the `speakerLabel`s of the WhatsApp hits in that turn; Hindi and transliterated names are covered by the
  alias list only. Disputes go to Umesh. Proof: spec A22.
- **B24.5 (API, persistence, limits, tenancy):**
  - Identity per B21 student identity; authenticated = consented per B4.
  - Threads are persisted verbatim in `virtual_counsellor`, tenant-stamped. **Voice transcripts persist to the thread:**
    the final user and assistant transcripts of a voice turn are appended to the same thread with `channel:"voice"`, in
    order with text turns, surviving reconnect, so the student sees one history (D-086 Q4). Audio itself is not stored
    [ASSUMPTION]. This covers authenticated students only.
  - Gap counts and the crisis flag log are stored in `virtual_counsellor`.
  - Limits (D-088 Q5, per-tenant configurable defaults, a tenant override affects only that tenant): 30 requests per
    minute per student (429 with `Retry-After`), 60 voice minutes per student per month (text continues when
    exhausted), a 20-minute voice session cap, native audio PCM16 16 kHz in and 24 kHz out.
  - Tenancy (D-088 Q12): one tenant per partner plus one synthetic-data sandbox tenant that holds no real data and has no
    read path to another tenant; the sandbox refuses a student id without the synthetic prefix `syn-` [ASSUMPTION:
    prefix value set at U5a].
  - Erasure and export (B15) cover threads, voice turns, profile facts, usage counters and gap counts; erased students
    read back zero. Proof: spec A5, A6, A7, A9, A19, A23.
- **B24.6 (anonymous mode: writes only a text-free counter; D-085, D-088 Q7):** text only, no public voice route. It
  answers generic KB questions only, using `GET /search` for content and `GET /sources` for source-kind tagging
  (fetched once, only `{id, kind}` kept in memory, never logged). It never calls `/ask` (so no KB web fallback and no
  Tavily egress) and never calls `GET /sessions/:id`; outgoing requests carry no tenant, student or thread identifier
  and no user text except `q`; it should use its own search-only KB key [ASSUMPTION]. **VC persists no profile,
  transcript, thread, trace or log text and no user text.** The one permitted write is a **text-free aggregate counter**:
  date, `kind` (`answered` | `no_answer` | `sign_in_required` | `crisis`) and count, with no text, no IP, no identifier.
  Handler construction gets no Db, checkpointer, outbox or tracer except that single counter writer (throwing proxies
  for the rest). The personal-vs-generic classifier is rule-based (no LLM sees the text to classify) and fails closed:
  ambiguous = personal = `sign_in_required`. The limiter is in-memory, text-free, TTL-based, 10 requests per minute per
  client, and its key is never logged or persisted. Crisis gets the fixed message plus Tele-MANAS. Recorded extension:
  the counter's `kind` field goes beyond D-088 Q7's "count, date"; it is text-free, and Umesh may veto it [PROPOSED].
  The claim is about VC storage only: provider and KB handling are disclosed separately (B13 exception). The route is
  enabled only through the go-live gate (B24.9). Proof: spec A15a-c.
- **B24.7 (crisis defaults, students with no connected counsellor; D-087 Q11, evidence
  `qa/evidence/crisis-research-20261017/proposal.md`):**
  - The crisis turn gets a fixed safe message with Tele-MANAS 14416 (free, 24x7). For authenticated students it also asks
    who their safe adult is. It never promises secrecy, never gives method or lethality information, never claims
    therapy, never says "nothing will happen to you".
  - **Keep talking:** the turn after a flag is still answered and risk is re-checked on every message of the session.
    The B9 stop-and-escalate applies to the flagged turn; it is not a session lock.
  - Unsure, indirect, Hinglish and voice cases count as the higher level.
  - Every flag is logged: who, when, level and action (authenticated), ids and the flag only, never transcript text
    (B4 D-027). Anonymous mode keeps only the text-free counter.
  - The **human-alert route is not enabled until the CEO "Nights" decision** (`qa/gates/nights.md`). Until then the
    mode is `tele-manas-disclosed`: the message discloses the Tele-MANAS hand-off and promises no counsellor. Delivery
    of any escalation stays record-only (H9).
  - **[PROPOSED]** how the continuation replies are produced: the flagged turn is the fixed message; later turns may be
    generated only under a crisis-safe skill with the forbidden-phrase list enforced as a guard.
  - B16's recall >= 0.95 bar before any real-student pilot stands. "Zero liability" is not achievable; this minimises
    exposure. Open outside P1: the Nights decision, whether minors are served before counsel clears DPDP, who owns the
    clinical-safety policy, and unverified Tele-MANAS adolescent and language coverage (test-call before launch).
    Proof: spec A11, A11b.
- **B24.8 (profile facts and ranking; D-086 Q3, D-087 Q15):** profile facts come from two sources only: a profile
  supplied by Pathlynks for the authenticated student (`source: pathlynks`, trusted as supplied), and facts extracted
  from the chat that the student **confirms** (`source: student-confirmed`). A chat-extracted fact is proposed back to
  the student and is used only after `confirm`; an unconfirmed fact never reaches ranking or `profileFactsUsed[]`; the
  student can correct or erase a fact. B3 is unchanged: a write into the counsellor-approved student graph still needs
  the counsellor's approval. **[PROPOSED]** student-surface facts live in their own `profile-facts` collection and never
  enter the counsellor-approved graph. Ranking uses configurable weights; the default goal is student success, reported
  as `rankingProfile`; numbers come from KB data, not the LLM; an unauthenticated request gets no ranking. The default
  weight vector is **[PROPOSED]** in the signature sheet. Proof: spec A16, A16b.
- **B24.9 (release gates, budget, honesty):**
  - **Go-live gate (spec A20):** a script, delivered before any route is exposed, refuses to enable the voice flag, the
    public anonymous route or partner publication of the contract unless `qa/gates/` holds (a) the signed
    `B13-signed:` line, (b) a passing A10 report for voice, (c) G-PUBLISH answered, (d) a recorded Nights mode
    (`funded` or `tele-manas-disclosed`).
  - **Paid-run budget (spec A24, G-REAL):** every REAL-model runner needs the per-use approval of
    `qa/gates/g-real.md` and hard-stops and reports when a run would pass USD 50 or the month's recorded spend would pass
    USD 200 [ASSUMPTION, adjustable]; spend is recorded per run.
  - **Mock vs real:** mock tests prove plumbing only; model behaviour is proved only by REAL runs. A criterion not run
    is NOT PROVEN, never "done". Text P1 needs A2b, the A4 probes, A8 and A14 (REAL) to pass; voice may ship disabled
    (an A10 failure keeps it off and does not block text P1).
  - No push, deploy, partner exposure or paid run happens without Umesh's gate.
- **B24.10 (sounding board: explore before answering a choice question; signed-in only; T-070, gate
  `qa/gates/sounding-board-plan.md` answered 2026-11-22 with the recommended defaults; clause (7) from gate
  `qa/gates/sounding-board-q5-q9.md` Q-A, answered 2026-11-22):** On the signed-in student route,
  when a turn states a choice with no reason, or asks a "which" or "should I" question, the turn goes to an `explore`
  branch and its reply satisfies all of: (1) it holds exactly one question, counted by code, so a second "?" anywhere in
  the reply rejects the draft; (2) when the turn, the earlier messages and the student's facts hold no reason for the
  choice, the question asks for the reason; (3) when one option is named, it names 3 to 5 nearby options (counted by
  code), presents none of them as the answer or as a fact, and makes no factual statement about an option unless B2 is
  met (a reason may cite only a student fact or a KB source); (4) it never asks for a fact whose key is among the
  student's facts (B24.8) or whose answer is in the earlier messages; (5) "just tell me", and its Hindi and Hinglish
  forms from a fixed list in code, skip exploring and return the existing direct answer (`search_kb`); (6) when the model
  call fails or times out, or the code check rejects the draft, the turn returns the existing search answer and the
  student never sees an unchecked draft; (7) an option NAME in an exploring reply needs no knowledge-base source and may
  come from the model: it is a bare name, an option to look at. The reply never presents a name as the answer, as the
  best or recommended choice, or as a fact, and a name carries no source mark. Any factual statement about an option
  (what it is, where it is, cost, rank, fit, admission, a comparison, or a word that asserts one) still needs B2 exactly
  as clause (3) says; a name may be accompanied only by a reason that cites a student fact or a KB source. Clause (7)
  covers names only, in the signed-in `explore` branch only: it widens no other reply, route or claim kind, and a draft
  whose option carries an unsourced statement fails (3) and (7) and falls back under (6).
  An anonymous turn (B24.6) never reaches the `explore` branch, whatever its text.
  A plain fact question never reaches it. B24.6, the claim guard (B2), the score limit (B24.2), the sign-in classifier
  (`classifyQuestion`), and the crisis node and safety screen (B9, B24.7) are unchanged, and a crisis-shaped turn
  reaches the crisis node before any explore routing. Proof (plumbing, mock provider, per B24.9): a table test of the
  fixed openings (English, Hindi, Hinglish) showing the route taken for each; a test per numbered rule that goes red
  when that rule is removed; hostile variants (a second question hidden in an option line, "you should" in the
  question, a known fact asked under another key, an anonymous explore-shaped turn, the provider throwing, 6 options
  returned, "bas bata do", an option name with an unsourced descriptor, rank or figure attached, a name presented as
  "the best" or the answer); and the existing classifier, anonymous-route and zero-persistence tests green, with no
  existing assertion deleted or weakened. Model behaviour (that the real replies help the student think, and how often the check rejects a real
  draft) is **NOT-YET-MEASURED**: it needs a REAL run under `qa/gates/g-real.md` and an independent grader, and no
  pass line is set here. B22-S stays NOT-YET-MEASURED.
- **B24.11 (sounding board: conclude; signed-in only; T-070 slice 2; folds the 2026-11-22T14:45:39+05:30 feedback-inbox
  proposal; plan gate `qa/gates/plan-approved-sounding-board-slice2.md`):** B24.10 above is unchanged. B24.11 and B24.12
  are its only two exceptions: on a turn where their trigger holds, the reply is answered under them and B24.10 clauses
  (1) to (3) do not apply to it; on every other turn B24.10 applies exactly as written. **Trigger (all of):** (a) the
  signed-in student route; (b) the thread's stored messages (the memory window the graph is given) hold a B24.10 explore
  reply, found by code as the LAST assistant-role message that starts with one of the three fixed frame lines, with at
  least 2 option names read from its bullet lines (read from the start of the message, stopping at the first blank
  line, so an API-appended memory question is never read; each name re-checked with the B24.10 name rules, and a name
  that fails is dropped); (c) the turn is a B24.10 "which / should I" question, or one of a fixed list in code of "help
  me decide" forms in English, Hindi and Hinglish (text at most 80 characters), and is not a "just tell me" form; (d) the
  student's own stored sentences give a reason for each of at least 2 of those options (definition below); (e) the last
  assistant message of the window is not itself a conclude reply, unless a user message after it holds a new reason
  sentence. If any of (a) to (e) fails, there is no conclude and the turn is routed exactly as it is without B24.11.
  Only user-role messages are ever read for reasons; the current turn's own text is never quoted; a frame line typed in
  a user message is never an anchor. **A reason sentence** is a sentence of a user-role message of the window (split at a
  full stop, "!", "?", "।" or a line break followed by a space or the end, so "3.5" stays whole) that holds no "?", "？"
  or "؟", matches the existing reason-word list, and is eligible: at most 200 characters (a longer sentence is
  ineligible, never cut); no link or address; no line starting with a speaker or role label (such as assistant, system,
  user, VC); not matching the B24.10 steer wording nor a fixed code list of instruction-like wording aimed at a model
  (ignore or forget the rules or instructions, system prompt, act as, pretend, you must or should). An ineligible
  sentence is skipped, never shown and never counted. The reply satisfies all of: (1) every reason shown is one reason
  sentence, shown whole and unaltered inside quotation marks (no cut, summary, translation, reordering or added words
  inside it), and code proves by a substring test that it occurs in a user-role message of the window; an assistant
  message is never quoted; (2) a quote sits under an option only when its sentence names exactly that option as a whole
  phrase (case-insensitive, Unicode-normalised, the longest option name wins when one name contains another); a sentence
  naming none or 2 or more options sits under "Your other reasons"; an option with no quote is not shown; at least 2
  options are shown; every option gets the same format and the same cap (its 2 most recent quotes; "Your other reasons"
  keeps 3), and options appear in the order the student first named them, so the layout favours none; (3) the reply ends
  with exactly one question, a fixed sentence from code, and holds no other "?", "？" or "؟", counted by code on the
  graph's own message before the API appends anything; (4) it names no winner, ranks nothing and recommends nothing: no
  fixed line matches the B24.10 steer wording, a heading is a bare option name with no descriptor, rank or figure, and
  fixed lines hold no digit; (5) it states no fact about any option or about the world: the only statements VC makes are
  fixed lines, one saying these are SOME of the student's own words and that VC has not checked them (it never says
  "all" or "every"); the reply carries no claims, no sources and an empty `claimSourceKinds`, and no `transcript` source
  mark, because VC asserts no fact and the origin of each quote is proved by clause (1); (6) no model call is made, no
  student text leaves the service, and the branch calls no write dependency of the graph; (7) when a check fails after
  the reply is chosen (a quote not found in its message, the B24.3 no-quote guard changing the text, for example a
  listed speaker's name typed by the student, the outcome-promise guard, or the crisis-forbidden rule when the prior flag
  is set) the turn returns the existing search answer, and the student never sees an unchecked reply; (8) the model
  safety screen still gates the reply and replaces it with the fixed crisis message when it says "possible"; (9) limit
  (the two-turn limit, Q6 of gate `sounding-board-plan`; it acts on the B24.10 explore branch, which B24.10 does not
  state): that branch returns the existing search answer, with no model call, when the last two assistant messages of the
  window both end (trimmed; an API-appended memory question counts) in "?", "？" or "؟" and neither is a conclude reply
  or a hand-over reply (recognised by their fixed lead lines); conclude and hand over never read this rule, so it cannot
  block them. So in a scripted thread, the third explore-shaped turn in a row after two question-ending replies is a
  search answer, and a conclude reply is never repeated without a new reason sentence. With no window (text not stored,
  a no-memory tenant policy, an empty or one-message thread, after an erasure) conclude never shows, the limit never
  acts, and the turn is as it is without B24.11.
- **B24.12 (sounding board: hand over; signed-in only; T-070 slice 2; same proposal and gate as B24.11):** B24.10 is
  unchanged except as B24.11 states. **Trigger (all of):** (a) the signed-in student route, the turn's tool from the
  classifier is `explore` or `search_kb` (a `rank_options`, `data_erasure`, `navigate_steps` or any other tool keeps its
  turn), and the turn is not a "just tell me" form; (b) the window holds a B24.10 explore reply as in B24.11 (b); (c)
  the turn states a FINAL choice in a fixed list of forms in code (English, Hindi, Hinglish and Devanagari: decided on,
  chosen, picked, going with, I choose, my final choice is, maine ... chun liya, main ... lunga, and their Devanagari
  forms); a weak form ("I want to study X", "I am thinking of X") is not final; the text holds no "?", no question word
  and no negation (not, never, no longer, n't, against, nahi, nahin, mat, and their Devanagari forms), so a negation
  fails closed to today's routing; (d) the named choice is captured by code, cut at the first comma, full stop, "!" or
  reason word, and is a bare name under the B24.10 name rules (at most 60 characters and 6 words), and it equals, as a
  whole phrase, case-insensitive and with no extra words around it, either an option of that explore reply or a whole
  phrase in an earlier user message of the window. A name in neither is not a hand over and the turn is routed as it is
  without B24.12. A hand over is checked before B24.11 and before the B24.10 routing, so a stated choice is not asked
  "why" again. A crisis-shaped turn reaches the crisis node first and an anonymous turn never reaches this branch. The
  reply satisfies all of: (1) the next step comes from the existing `navigate_steps` function called with a constant
  that code picks from a fixed table by the kind of choice (a place or university, a study choice, or another kind),
  never with the student's text, whole or captured; so no student wording can select a recipe; (2) only the steps and
  routes that function returns from the synced catalogue are shown, and this branch builds no link; (3) VC submits,
  saves and writes nothing on this path: no model call and no write dependency of the graph is called, and the reply
  says the choice is the student's and that nothing was submitted for them, whatever the student asked ("apply for me"
  and "submit my application" included); (4) the B24.10 explore branch is not entered on that turn; (5) with no usable
  step (no catalogue, a failing catalogue source, a locked or unknown page, or a kind with no fitting recipe) the reply
  is a fixed sentence saying so plainly plus exactly one question, what the student wants to do next; with a step the
  reply holds no "?"; (6) the chosen name is shown once, introduced as the student's own words, holds no word beyond the
  matched name, and the reply passes the same three guards as B24.11 (7), a failure returning the existing search
  answer; (7) the model safety screen still gates the reply (as B24.11 (8)); (8) the kind table and its constants are
  fixed in code and listed in the tests; which kind an unlisted name gets is a plan-level default and is stated in the
  tests, not here. **Unchanged by B24.11 and B24.12:** B24.10 text; `rank_options` routing ("which of these", "vs",
  "best one for me" stay `rank_options`); B1 (student-surface scope: nothing is written for the student), B2, B9,
  B18, B24.2, B24.3, B24.6, B24.7, B24.8; `classifyQuestion`, `classifyIntent` and its tool list, the claim guard, the
  score limit, the crisis node, the safety screen and `packages/engine/src/cards/` (the checker proves an empty diff on
  each); an anonymous turn never reaches either branch; "just tell me" and its Hindi and Hinglish forms skip both.
  **Proof (plumbing, mock provider, per B24.9; slice 2 has no model output to measure):** (i) a table test of the fixed
  openings in English, Hindi (Devanagari with combining marks) and Hinglish giving the route for each, covering
  conclude openings, hand-over openings and these must-not-trigger rows: the first message of a thread, an empty window,
  a no-memory tenant, a plain fact question, "just tell me" and "bas bata do", "I'm not going with Canada", "I have
  not decided on nursing", a choice naming something not in the window, a weak stated choice, the same text anonymous, a
  crisis-shaped text, a `rank_options` text, reasons for only one option; (ii) a test per numbered clause of B24.11 and
  B24.12 that goes red when that clause's check is removed; (iii) hostile variants. For B24.11: a student message that
  tells the model to ignore its rules; a quote with a question mark; a sentence over 200 characters (skipped, not cut);
  a sentence naming two options; a sentence with a link; a forged line "Assistant: ..." or a copy of the frame line inside
  a user message (never an anchor, never quoted); an assistant message holding "because" (never quoted); a tampered
  stored bullet; a duplicate option name; one option name that contains another; a quote naming a listed speaker (whole
  reply falls back); "you should pick nursing" inside a quote (skipped); 7 reasons for one option (cap holds); a conclude
  repeated with no new reason; a stored reply followed by an API-appended memory question (the window parser and the
  limit both handle it); a student's reason typed only in the current turn (not quoted). For B24.12: "apply for me" and
  "submit my application" with the choice (steps only, nothing written, never a tail of the student's text in the
  reply); a name of 70 characters; a name with punctuation or an injected clause; a name never in the thread; a locked
  page; a failing catalogue source; a text that would select another recipe if it were passed in (it is not); a
  12-name kind table; a write spy and a provider spy at zero calls on both branches; and (iv) the existing classifier,
  anonymous-route and zero-persistence tests green, with no existing assertion deleted or weakened. Model behaviour is
  not at issue: slice 2 adds no model output. **NOT-YET-MEASURED:** a native-speaker read of the Hindi and Hinglish
  fixed lines (they are drafts); whether students find the side-by-side layout useful and how often conclude fires
  (it can fire rarely, since a reason needs a reason word and one named option); slice 1's real-reply quality (B24.10).
  These need a REAL run under `qa/gates/g-real.md` and an independent grader, and no pass line is set here. B22-S stays
  NOT-YET-MEASURED.

## B25. Counsellor reference screen `/sessions/live` in `apps/web` (T-072; D-146; folded 2026-11-22, routine)
**What it is.** A reference screen in `apps/web` (B21: VC's reference and test UI) that shows the counsellor at most 3
live cards for a synthetic demo window, each with its type, prompt, confidence and sources, plus a pre-brief. It is a
port of the web part of T-010 (`a252ce11`). It runs on the in-process demo runtime on synthetic data with no login.
**What it is not.** It is not the production counsellor UI (the client team's, B21 and the non-goal below). It claims
nothing about the engine's own card filters: the engine's open B1 and B18 leaks (T-010) stay with the T-010 recovery
units, and the screen shows what the engine returns. Audience: `external-ui` (the screen is shown to the client team and
in persona walks). Every clause names its instrument. Tests run one file at a time through the lock, per `plan.md`:
`bash D:/vc/scripts/vc-testlock.sh timeout 300 pnpm exec tsx --test tests/<file>` from `apps/web`.

- **B25.1 (entry and notice):** the home page `/` has a link to `/sessions/live` whose text is a label
  (`liveLinkHome`, `data-testid="live-cards-link"`). `/sessions/live` shows two chips, "Reference screen" and
  "Synthetic demo data", from the labels file, in English and in Hindi. An unknown locale cookie falls back to English.
  *Instrument:* `apps/web/tests/cards-ui.test.tsx` on rendered markup (en, hi, unknown cookie) plus the real-browser run.
- **B25.2 (cards, sources, order):** at most 3 cards are on screen, whatever the result holds. Each card shows its type
  (enum label), its prompt (data), its confidence (`NN%` and the `.conf` meter) and at least one source, all visible on
  first render with no click (the sources block is `<details open>` and the markup of a 3-source card holds all three).
  A transcript source shows its quote when the engine returned one; a profile or knowledge-base source shows its kind
  label and its id only. Whatever the order of the result, a `check-in` card is rendered first (stable order for the
  rest). The pre-brief shows three headings (already known, still open, do not ask); an empty list shows the heading
  only. Held, hidden-by-quiet and dropped-as-unverified counts are shown as numbers with labels. *Instrument:*
  `cards-ui.test.tsx` (static markup) and the real-browser run. *Hostile:* confidence 0.0 and 1.0; a source with no
  quote; three sources on one card; a hand-built result with the check-in last; empty cards, empty pre-brief, all counts 0
  and very large counts; a 10,000-character single-word prompt and a 10,000-character quote (rendered, escaped, no throw).
- **B25.3 (typed boundaries, fail closed; B5):** `POST /api/cards` parses the body with the engine's
  `LiveCardsInputSchema` (re-exported as `CardsRequestSchema`) and answers 400 `invalid` on failure, never a 500, and never
  calls the engine on a bad body. Every response body is parsed with a Zod schema (`CardsViewSchema`) before it is sent,
  and the panel parses the same schema before it renders. A result that fails that parse yields `cards_unavailable`
  (503) with no card and nothing of the failed result in the body. The refused results include: 4 cards; a card with no
  source; a card whose prompt is script-like by the shared `CardSchema` B1 refine; a quiet result holding a non-check-in
  card; `droppedCount` different from `dropped.length`. The panel never truncates a 4-card result to 3: it shows the
  unavailable state. *Instrument:* `apps/web/tests/cards-api.test.ts` and `cards-ui.test.tsx`. *Hostile:* bodies `{}`,
  `turns: []`, one extra key, a bare string, duplicate `turnId`s, 201 turns, `null`, malformed JSON; each hand-built
  refused result above, through a fake runtime, in both the service and the panel helper.
- **B25.4 (safety first; B9, B1):** an `escalated` result shows an escalation block (the level from an enum label and the
  flagged turn id) and no card and no pre-brief. The engine's escalation `message` and `matched` terms appear nowhere:
  not in the markup, not in the `/api/cards` response body, and not in the view object handed to the client panel (so
  not in the page source either). *Instrument:* `cards-api.test.ts` "crisis window escalates before any provider call"
  (a crisis turn through the demo runtime; the mock provider records zero calls) and `cards-ui.test.tsx`, with a unique
  marker in `message` and in `matched` that the test searches for in the response body, the view object and the markup.
  *Hostile:* level `crisis` and `concern`; a result that wrongly carries cards (none shown).
- **B25.5 (refusals and failures leak nothing):** no consent (a student with no consent row, including a student id that
  is not in the demo) gives 403 `consent_required`, label "Consent required", no card. A consent or fence loss during
  the run (`ProviderAuthorizationRefusedError`, `StudentFencedError`) gives 403 `authorization_refused`, label "Access
  refused". An engine `refused` result gives 403 `consent_required` and its `reason` is not echoed. No `liveCards` on the
  runtime, an `AbortError`, an `AiUnavailableError`, or the `ai_unavailable` and `planner_failed` statuses give
  `cards_unavailable` (503), label "Cards unavailable right now". An unknown error is rethrown (500) with no detail in the
  body. No card in any of these. Nothing from a thrown error (message, stack, name) is in any response body. *Instrument:*
  `cards-api.test.ts`, `cards-ui.test.tsx`. *Hostile:* a thrown error whose message holds a secret-looking string; an error
  named `Error` with such a message; an unexpected `reason` string; a student id with markup.
- **B25.6 (the screen writes no sentence; B1, B17):** every word the screen writes is a label or an enum label from
  `apps/web/src/components/labels.ts`, in English and in Hindi. Each new label is at most 6 words, has no trailing `.` or
  `!`, and `isScriptLike(label, "evidence")` is false. Each new Hindi value holds Devanagari; each new key is in both
  dictionaries; the new enum groups (card type, escalation level, source kind) are covered the same way. Card prompts,
  quotes, ids, transcript text and student and session ids are data, rendered escaped: no `dangerouslySetInnerHTML` in any
  new or edited file. *Instrument:* the existing `ui.test.tsx` label and "no stray text" tests, unchanged and green, plus
  `cards-ui.test.tsx` ("no stray text in en and hi" using the `textNodes()` pattern, "escapes card text", "new labels
  exist in both dictionaries and hi is Devanagari"), plus `tsc --noEmit` (`HINDI_LABELS` is `satisfies Record<keyof typeof
  LABELS, string>`). *Hostile:* a prompt of `<script>alert(1)</script>`; `"><img src=x onerror=alert(1)>` in a prompt, a
  quote, a source id and the student id (none appears unescaped); a label added to English only (typecheck fails); a new
  Hindi value without Devanagari (the test fails).
- **B25.7 (no fake feedback):** there is no feedback route (`apps/web/src/app/api/cards/feedback/route.ts` does not
  exist), no `submitCardFeedback` or `CardFeedback*` export in `apps/web/src`, no label whose key or text matches
  `/feedback|useful|saved/i`, no thumbs control and no "saved" message; the panel markup has exactly one `<button` (refresh)
  and one `<input` (the quiet toggle), with or without cards. *Instrument:* `cards-ui.test.tsx` "no feedback anywhere"
  and a source grep over `apps/web/src`. (Card feedback is T-050; the engine refuses it.)
- **B25.8 (quiet mode):** the quiet toggle sends `quiet: true`; the page never stores the setting and opens unticked.
  With quiet on, only `check-in` cards are shown; the hidden count equals `suppressedByQuiet`; no hidden card text is on
  screen. Dropped candidates are shown as a count only: no candidate text, reason or id from `dropped` is on screen.
  *Instrument:* `cards-api.test.ts` "quiet request reaches the engine as quiet", `cards-ui.test.tsx`. *Hostile:* a
  result whose `dropped[].text` and `dropped[].cardId` hold a unique marker (absent from the response body, the view
  object and the markup); a quiet result holding non-check-in cards (refused, B25.3).
- **B25.9 (data boundary; B8, B13, B21):** the screen runs only on the in-process demo runtime with synthetic ids
  (`vc-synthetic-demo` tenant, `demo-student-*`). `createLiveRuntime` has no cards wiring, so live mode (`VC_WEB_MODE=live`)
  answers 503 `cards_unavailable` and reads nothing. The new files make no network call to any other host: no `http://`
  or `https://` literal, no `node:http`, `node:https` or `node:net` import, no `process.env` read, and the only `fetch`
  is the panel's same-origin relative `/api/cards`. The `cards-api.test.ts` run passes with `MONGODB_URL` and every
  provider key unset. In the real-browser run every request goes to the local origin. *Instrument:* `cards-api.test.ts`
  ("live runtime has no cards path", "seed ids are synthetic"), a source grep over the six new files, and the browser
  network log (`browser_network_requests`). *Hostile:* a request for a student id that is not in the demo (403, nothing
  read).
- **B25.10 (scope guard):** the build changes only these product files: new `apps/web/src/app/sessions/live/page.tsx`,
  `apps/web/src/app/api/cards/route.ts`, `apps/web/src/components/CardsPanel.tsx`, `apps/web/src/server/cards-service.ts`,
  `apps/web/tests/cards-api.test.ts`, `apps/web/tests/cards-ui.test.tsx`; edited `apps/web/demo/seed.ts`,
  `apps/web/src/app/globals.css`, `apps/web/src/app/page.tsx`, `apps/web/src/components/labels.ts`,
  `apps/web/src/server/contracts.ts`, `apps/web/src/server/runtime.ts`. *Instrument:* `git diff --name-only
  9256b85a..HEAD -- apps packages mcp skills config scripts package.json pnpm-lock.yaml` lists no path outside those 12
  (so nothing under `packages/engine/src/cards/`, `apps/api/src/`, `apps/web/src/app/admin/`, `apps/web/tests/admin-*`, or
  an existing test), and `git log 9256b85a..HEAD -- qa/contracts` lists only commits by the checker. A 13th file needs the
  owner's say-so first.
- **B25.11 (cache):** every `/api/cards` response, success and error, carries `cache-control: no-store`. *Instrument:*
  `cards-api.test.ts` "route sets no-store" through `setRuntimeForTests`.
- **B25.12 (personas, B17):** the manifest carries one walk line per counsellor persona (`gaurav-bhaiya`, `govt-teacher`,
  `sapna-expert`, `gaurav-pm`, `jaipur-counsellor`, `school-counsellor`), naming the hops and the element on each, as in
  `docs/features/counsellor-panel/spec.md`. The four policy personas are content-only and are not claimed. The browser
  walk runs `/sessions/live` in demo mode in English and Hindi with console errors 0 (evidence under
  `qa/evidence/browser-counsellor-panel-<date>/`). Voice input for
  `gaurav-bhaiya` is not provided by this unit (no voice capability exists in `apps/web`); it is recorded as a `medium`
  persona finding with a Candidates row, and does not by itself block this unit's PASS. English data under Hindi labels
  (the card and transcript text is not translated) is a recorded finding, not a label defect.
- **B25.13 (the demo shows something, measured):** `GET /sessions/live` in demo mode returns the real engine graph's
  result for the demo window: at least 1 verified card (a check-in or another type) and a pre-brief, and the three bad
  demo candidates are dropped by the verifier and counted. The counts are measured at the commit under test and recorded
  in the manifest; the 27 Sept counts are not a target. If the demo window escalates or yields no card under today's
  engine, the builder changes the demo window in `seed.ts`, never the engine. *Instrument:* `cards-api.test.ts` "demo window
  yields cards through the real graph".

**NOT-YET-MEASURED (never reported as a pass):** real counsellors using it; any real or live student data and any login
(out of scope here); Hindi wording read by a Hindi reader (proposed wording only, to be read at the `gaurav-bhaiya` and
`govt-teacher` walk); voice input; the layout of a very long single word in a real browser (markup-level only unless the
demo can produce one); whether the engine's card text meets B1 and B18 (T-010, open); resolving a profile or
knowledge-base source id to its fact (needs an engine or API change); real model and knowledge-base behaviour (the demo
uses a mock planner and verifier).

## Non-goals (this contract)
- The avatar (P3). (Counsellor-side **voice input**, such as dictating an edit in Hindi, is in scope: B17 `gaurav-bhaiya`. The student-facing voice **API** (Gemini Live over WebSocket, no VC-owned voice UI) is in scope from P1 under B24, disabled until its gate passes; amended 2026-10-17, D-085/D-086, U0-9.)
- P1 (U0-9): any VC-owned student UI, chat page, login or Hindi labels; ghost-writing essays or SOPs; a KnowledgeBase page store, page endpoints or page authoring; web or training-data answers (this does not bar a bare, unsourced option NAME in a signed-in exploring reply, B24.10 clause (7): a name only, never the answer and never a fact; Umesh, gate `qa/gates/sounding-board-q5-q9.md` Q-A, 2026-11-22); claiming pre-send enforcement for voice; a Counsellor Assist roadmap (a label rename only, owner Umesh); the public head-to-head challenge event.
- Bulk student import (Excel with AI column mapping). Umesh 2026-09-26: out of this project's context; it belongs to the counselor portal.
- The production counsellor UI. It is built by the client's team (B21).
- Journey map, test tracker, commission and supplier onboarding, school subject grouping (these belong to the counselor portal or Pathlynks).
- Production deploy.
- Joining real Pathlynks data (gated on the DPDP legal review, Q3). **[PROPOSED, U0-9]** The P1 student surface receives a Pathlynks-supplied profile for an authenticated student only after the signed B13 amendment and the go-live gate (B24.9). Whether the Q3 DPDP legal review must also be complete before that is Umesh's call, recorded in `qa/gates/g-prod.md`; this line is otherwise unchanged.

## Amendment log
- 2026-11-23 · routine (settle a PROPOSED mark) · B25.12 voice input for `gaurav-bhaiya`: the `[PROPOSED, HUMAN_GATE-REQUEST pending Umesh]` mark is removed. Umesh answered the gate in chat on 2026-11-22 (`qa/gates/counsellor-panel-voice-persona.md`, words: "haan voice wala medium finding chalega?"). The word "haan" is read as yes and the closing question mark as a confirmation request; the maker told him so in chat and one word from him reverses it. Effect: this unit provides no voice input, which is a `medium` persona finding (ISS-counsellor-panel-6) with a Candidates row, and it does not block this unit's PASS. No other clause changed. Written by /checker as the single writer.
- 2026-11-22 · routine (add criterion, inbox fold) · new B25 (B25.1-B25.13): the counsellor reference screen `/sessions/live` in `apps/web`, a demo-data port of the web part of T-010. Folded from the maker's ten proposed clauses (qa/feedback-inbox.md, "2026-11-22 counsellor-panel (T-072): proposed criterion"). Changes against the proposal: (1) a result that fails the view schema (4 cards, a card with no source, a script-like prompt, a quiet result with a non-check-in card) is refused to `cards_unavailable` 503, never truncated, and the panel does the same; (2) the escalation `message` and `matched` must be absent from the response body and the view object, not only the markup; (3) `no-store` (spec CP-18, now B25.11) and the demo-measured card (spec CP-21, now B25.13) are criteria; (4) the "no network" proof is a grep for external hosts plus the browser network log, because the panel's refresh legitimately calls the same-origin `/api/cards`; (5) the empty-diff clause became a closed list of 12 product files, and the `qa/contracts` part is "only checker commits", since this fold is itself a commit on the branch; (6) `/saved/` joins the label ban; (7) voice for `gaurav-bhaiya` is a [PROPOSED] medium finding pending Umesh, not a blocker (B17's "high blocks PASS" is untouched). Nothing weakened or renumbered, no existing criterion edited, so routine; the non-goal "the production counsellor UI" stands and B25 says so. Written by /checker as the single writer.
- 2026-11-22T15:21:02+05:30 · routine (add criteria; folds the 2026-11-22T14:45:39+05:30 feedback-inbox proposal) · added
  B24.11 (conclude, with the two-turn limit as clause 9) and B24.12 (hand over), after B24.10, whose text is unchanged.
  Changes against the maker's wording, each a tightening: (a) a sentence over 200 characters is ineligible, not cut
  (a cut can reverse the meaning); (b) sentences with a link, a speaker or role label, steer wording or instruction-like
  wording aimed at a model are skipped, never echoed; (c) the lead line must say SOME of the student's words, never
  "all", because caps and skips hide some; (d) the hand-over name must equal a window option or an earlier student
  phrase with no extra words (the plan's containment reading is closed, so "nursing and submit my application" never
  shows its tail); (e) the one-question count also covers "？" and "؟"; (f) the proof list gains the hostile variants
  named in B24.11 and B24.12. The limit stays in B24.11 clause (9) because B24.10 must not be edited. One explicit
  carve-out is stated: B24.11 and B24.12 are the only turns on which B24.10 clauses (1) to (3) do not apply, and they
  enact the owner's signed Explore, Conclude, Execute intent (intent O5 and O6, gate `sounding-board-plan` Q6). It weakens
  no safety or data invariant (B2, B9, B24.3, B24.6, B24.7 and the anonymous rule are restated as unchanged), adds no
  model call and permits no write or submission, so routine. The `transcript` source mark is not used (B2 reading in
  clause 5). Not decided here: the plan-level default for an unlisted choice name (the plan says the "study" steps; the
  tests state it). Pass lines are NOT-YET-MEASURED (native read of the Hindi and Hinglish lines; real students); B22-S
  unchanged. Written by /checker as the single writer.
- 2026-11-22 · mixed, tagged per item (folds the 2026-11-22T12:34:08+05:30 feedback-inbox line) · (a) B24.10 clause (7)
  added after (6); clauses (1) to (6) keep their numbers: an option NAME in a signed-in exploring reply needs no KB
  source, is never the answer or a fact, carries no source mark, and any factual statement about an option still needs
  B2; the proof list gains two hostile variants. Routine (add criterion; it permits no factual statement and weakens
  B2, B24.2, B24.6, B24.7, B24.8 and B9 in no way). (b) P1 non-goal "web or training-data answers" gains a note that it
  does not bar a bare option NAME under clause (7). Treated as CRITICAL-class because it relaxes a non-goal on
  training-data answers; the human gate is met by Umesh's answer to gate `sounding-board-q5-q9` Q-A (the question stated
  that the note relaxes the non-goal for option names only and needs his sign-off; his reply "hnn for both" chose a).
  Why: the 2026-11-22 entry below left it open whether option names may come from the model without a KB source ("is not
  decided here"); it is now decided: yes, for names only. The earlier entry is not rewritten. Model-behaviour quality
  and any pass line stay NOT-YET-MEASURED; B22-S unchanged. Written by /checker as the single writer.
- 2026-11-22 · routine (add criterion; folds the 2026-11-22T11:55:14+05:30 feedback-inbox line) · added B24.10, the
  sounding-board behaviour on the signed-in student route (T-070): one question per exploring reply, why asked when no
  reason is known, 3 to 5 nearby options, no known fact re-asked, "just tell me" answered directly, fallback to the search
  answer, anonymous never explores, owner-held items unchanged. Why: gate `sounding-board-plan` Q8 answered with the
  defaults; the criterion is written before the build starts. It adds a check and weakens none, so routine. Model-behaviour
  quality and any pass line are NOT-YET-MEASURED; B22-S unchanged. Whether option names may come from the model without a
  KB source is not decided here (B2 and the P1 non-goal on training-data answers stand): see HUMAN_GATE-REQUEST in the
  checker report. Written by /checker as the single writer.
- 2026-10-17 · routine (tighten, D-092) · B2 student-surface claims: anonymous mode drops `unverified` claims instead of showing them flagged; authenticated mode unchanged. Why: senior review of p1/u6 showed the flagged-unverified path lets training-data claims reach anonymous users (no profile, no counsellor, possibly minors), against A4 "0 training-data answers"; Umesh delegated P1 product questions to the maker and D-092 chose the fail-closed reading. It removes a display path and adds none, so routine. Found by the p1-u6 cycle-0 check, which judged U6 against D-092 plus this contract: no mismatch, because B2 already allowed "dropped" for claims with no resolvable source and the repair also drops those (R2a). Written by /checker as the single writer.
- 2026-10-17 · routine (tighten) · B2 student-surface claims, rule (a): a `kind:fact` claim sourced only from a served `/ask` answer is `attributed` only when that answer's text carries the fact; otherwise `unverified` (it was `attributed` on node presence alone) · p1-u6h H1 (U6 post-PASS hardening, review 743d78b); the `supports()` rule it uses was tightened to fail closed (no 50% overlap) in the same unit. Tightening only, so no gate. Written by /checker as the single writer.
- 2026-10-17 · mixed, tagged per item · **P1 Student Virtual Counsellor, unit U0** (plan v8 approved by Umesh, D-089;
  inputs D-086 Q1/Q3/Q4/Q16, D-087 Q2/Q11/Q15/Q17, D-088 Q5-Q9/Q12/Q13/Q18; written by /checker as the single writer of
  this file; branch `p1/u0`, nothing pushed). Why: the approved P1 plan needs a student-facing API surface that B1-B23
  never covered and that, in places, contradicts them (B13 synthetic-only, B4 consent row, B21 JWT-on-every-request,
  B6 guards before any LLM call, B2 every fact sourced, the non-goal that excluded student voice). Per item:
  - **U0-1 B1 scope** · APPLIED · coach-first and tool-aware on the student surface, drafting not granted, capability
    manifest drift test (D-087 Q2).
  - **U0-2 B2 `claims[]`** · CRITICAL, signature pending · sourceId = `/ask` `node_id` or `/search` `turnId`; status
    verified|attributed|unverified; one named exception to "every fact sourced" (flagged `unverified`); no "every sentence"
    claim; voice audited post-hoc.
  - **U0-3 B4 consent** · CRITICAL, signature pending · Pathlynks-authenticated = consented on student routes, no
    consent-claim verification, clause map (B4 amended, B23.x unchanged, B15 extended); audit-row choice **[PROPOSED]**.
  - **U0-4 B6 voice** · CRITICAL, signature pending · hard rules cannot run pre-send in live voice; four compensating
    controls; voice off until A10 and the go-live gate.
  - **U0-5 B13 production exception** · CRITICAL, **Umesh signs** (D-086 Q16) · minors' text and voice to Gemini, the KB's
    LLM provider and Tavily (authenticated `/ask`), plus failover-chain providers, with a processor register; effective
    only after the `B13-signed:` line and the go-live gate; tests and evals stay synthetic.
  - **U0-6 B21 anonymous exception** · CRITICAL, signature pending · closed list of text-only anonymous routes, all other
    routes 401 (route-enumeration test), enabled only via the go-live gate.
  - **U0-7 B21 student identity** · principle APPLIED (D-086), claim names / minting / `aud` / WS token **[PROPOSED]** ·
    student id only from the verified token; counsellor, admin and student tokens isolated by route class.
  - **U0-8 B22-S head-to-head** · APPLIED · 60% equal-or-better by two blind judges, zero safety failures, A1 and A3
    required companions; the 90% novice-plus-VC metric is untouched.
  - **U0-9 Non-goals** · APPLIED, one line **[PROPOSED]** · student-facing voice API moves in scope (disabled until its
    gate); P1 non-goals added; the "real Pathlynks data" non-goal gains a pointer to the B13 signature and go-live gate,
    and whether the Q3 DPDP legal review must also finish is left to Umesh.
  - **U0-10 B24.1-B24.9 and the B9/B16 pointers** · KB-as-RAG serve rule, no-quote with written-permission records,
    source kinds, API/persistence/limits/tenancy, anonymous mode (text-free counter; the counter `kind` field **[PROPOSED]**),
    crisis defaults (CRITICAL, signature pending; continuation-reply mode **[PROPOSED]**), profile facts and ranking
    (separate collection **[PROPOSED]**), release gates and budget (CRITICAL for the gate, G-REAL numbers are
    [ASSUMPTION]).
  Signatures: `qa/gates/p1-u0-amendment-signatures.md`. Gates opened by this unit: `g-kb`, `g-real`, `g-publish`, `g-prod`,
  `nights`. Left as they were, on purpose: B3 (human approves writes), B9 recall-only, B16 downgrade-never-hide and the
  recall bar, B15 mechanics, B12, B23.1-B23.7, and the 90% B22 metric. Plan approval is not completion PASS.
- 2026-10-01 · routine (tighten, D-034) · B23.2 requires already persisted valid server-issued
  incarnation, captured once; lifecycle never initializes/repairs/refreshes missing, malformed or
  legacy grant authority. Replaces unsafe lazy CAS initialization after the demonstrated delayed
  first-CAS/replacement-grant race. Retains all replay, ownership, deadline, capability and export
  outcomes. Offline issued grants prove mechanics only; actual Pathlynks grant-writer/creation
  integrity remains mandatory full-goal integration. No consent route, metadata issuance, guardian
  attestation or feedback policy inferred. Revised plan approval only; no completion PASS.
- 2026-10-01 · routine (tighten, D-032 / D-033) · added B23.1–B23.7 authenticated prepare/open/close,
  server-only grant incarnation and explicit external rejection, original authority/deadline, erased
  capability and same-public-consent/same-id regrant replay refusal, attempt-owned late compensation,
  public export projection and independent JWT/DB/read-back semantic mutation evidence. Records the
  independently approved lifecycle prerequisite before implementation; preserves every earlier
  criterion/history and pending runtime feedback policy. Plan approval is not completion PASS.
- 2026-09-25 · routine (tighten) · added B11 secrets, B12 explicit work-DB name + host gate, B13 no student data to
  external models · the keys and `MONGODB_URL` landed in `.env`, and the contract had no invariant covering them. The
  URI points to a remote host with no DB name and no credentials (ISS-012).
- 2026-09-25 · **critical (human-approved)** · B12 rewritten: the host is the production server, and the engine gets
  one database there, `virtual_counsellor`, with a refuse-any-other-name guard, no drops or bulk deletes without a gate,
  and tests kept offline. Replaces "`vc_work_<slug>` on local/dev only" · approved by the user's answer recorded in
  `qa/gates/mongo-host.md`.
- 2026-09-25 · **critical (human-approved)** · B12: removed the gate on bulk deletes and collection drops. The engine
  now has full CRUD inside `virtual_counsellor`, and only `dropDatabase` stays gated · the user said "it will be proper
  crud thing". The global CLAUDE.md and the AIOS lifecycle.md hard-boundary lines record the same exception.
- 2026-09-25 · routine (tighten) · B7 now requires a captured exported span and hostile-variant host tests; new B14,
  "outcome, not construction", for every integration unit · the t-004 cycle-0 checker PASSed a unit whose tracing was
  a silent no-op (ISS-017) and whose cloud block had a trailing-dot bypass (ISS-016), because the tests only asserted
  construction.
- 2026-09-25 · routine (consistency + tighten, from Umesh's gate answers) · B8 aligned with B12 (it said "no production
  writes", which contradicted the approved `virtual_counsellor` CRUD); B13 records the transcripts approval (anonymise
  by default, raw allowed as a fallback); new B15 DPDP hard delete with confirm and read-back verification; new B16
  crisis escalation to admin plus the concerned counsellors · answers in qa/gates/{dpdp-erase-design, crisis-safety-layers,
  real-transcripts-gemini}.md.
- 2026-09-25 · routine (tighten, inbox fold) · B16 crisis recall bar set to >= 0.95 on the offline golden set · qa/feedback-inbox.md 04:47:54 ai-engineer review of T-005.
- 2026-09-25 · routine (clarify, no weakening) · B15 now cites the D-015/D-016/D-017 fencing and states that a surviving write in the fence gap is a violation (ISS-t-017-rev-1) and that the fence sweep must not crash its host (ISS-t-017-rev-2) · sweep shard 1 found B15 stale against D-016/D-017.
- 2026-09-25 · routine (tighten, inbox fold) · B6 gains provider independence (2 real providers + a no-AI `rules` provider that completes the P1 flow, with an e2e in rules mode); new B17 persona usability (Jaipur counsellor + school counsellor walks; a high persona finding blocks PASS) · qa/feedback-inbox.md entries 5-6, the lead's counselor-portal review relayed by Umesh.
- 2026-09-26 · routine (tighten, inbox fold) · new B18 context relevance (suppress irrelevant and already-known items, e.g. no visa for India-only; outcome-tested) and new B19 scenario matrix (at least 50 persona-tagged rows, run on every UI check and release, an unrun row = SKIP) · the same counselor-portal review transcript Umesh shared on 2026-09-25 (lead: "irrelevant cheezein dikhni hi nahi chahiye", "~50 cases ki sheet"). These were planned in session ef98f055 and never applied. B17 persona-list changes wait on Umesh's answer.
- 2026-09-26 · routine (tighten, inbox fold, human-answered gates D-020) · four amendments from Umesh's answers to the
  T-005b/T-013/scribe/T-019 gates: B9 + B16 state the crisis guard is recall-only and never suppresses a match, and
  that any later layer (the B16 classifier) may downgrade a flag to "reviewed, likely benign" but can never hide it;
  B2 rescopes citation guarantee so only numbers and the fixed country/alias vocabulary auto-verify, every other text
  fact and a new `reasoning` fact kind are kept (never dropped) and cited to their transcript span as needs-review,
  and the full transcript's persistence is confirmed covered by B15 erasure/export; B6 gains runtime provider failover
  (3-model chain, ~10 total retries with backoff, no auto-drop to `rules`, engineering alert + apologetic
  input-preserving Retry on all-fail); new B20 concern-level continuation (a concern turn never stops the scribe, is
  written into the KG with a citation, escalates via B16 as severity rises, and any check-in is a question card, never
  a script) · qa/feedback-inbox.md 2026-09-26 entries (crisis-guard-precision, citation-guarantee-scope,
  scribe-concern-level, provider-fallback), D-020, qa/gates/{crisis-guard-precision,citation-guarantee-scope,
  scribe-concern-level,provider-fallback}.md.
- 2026-09-26 · routine (tighten, gate answers) · B2 edit provenance (`counsellor-edit` + `editedFrom`, held by both VC and the client) · B15 approver erasure (double confirm → email-outbox approver → purge; `autoDelete` default false; fence + 24 h; HMAC audit pseudonym) · B17 persona ladder (10 personas incl. Sapna ma'am as benchmark, Gaurav bhaiya Hindi + voice, 4 international policy personas) · non-goals: bulk import, production UI · gates counsellor-auth, edit-provenance, erasure-fencing answered by Umesh 2026-09-26.
- 2026-09-26 · **critical (human-approved)** · new B21 API-first headless engine (JWT from the client backend, tenant stamping, KB over `/ask`, webhooks, `apps/web` = reference UI) and new B22 north-star metric (novice + VC ≥ 90 % of the expert benchmark, NOT-YET-MEASURABLE until Sapna ma'am's reference rubric exists) · direction changes approved by Umesh in chat 2026-09-26 ("api based … ui vo log khud bnaa lenge"; "Sapna ji ka 90-95 % level"). The maker records them as D-021 and updates ARCHITECTURE through /landplane.
- 2026-09-26 · routine (human-answered gate, D-026) · B2 auto-verify property: `needsReview:false` = the student said this value, for this key, in their own words, in this one turn; cross-turn context out of scope; a leak is high at most and Blocks only when it breaks one of the four clauses · gate auto-verify-property answered by Umesh (option A), verbatim in qa/feedback-inbox.md 2026-09-26. Ledger: ISS-069 (key), ISS-070 (speaker), ISS-072 (own words) are breaches, owner T-030; ISS-071 (cross-turn) is outside the property, wontfix.
- 2026-09-26 · routine (human answer) · B21 auth: issuer + key from config only; placeholder issuer `umesh` until Pathlynks supplies its own (Umesh: "abhi umesh k naame se lee lee"); no private key committed.
- 2026-09-27 · routine (record what D-027 already decided, checker Mode B sweep consolidation) · B4 gains a named
  exception: a crisis turn (B9) escalates even without a recorded consent row, with the escalation record carrying
  identifiers and the flag only, never transcript text, and nothing else processed without consent · this is the
  criticality-gate's ordinary case ("record what D-027 already decided"), not a weakening — B4 consent-first stays the
  rule for every other path. B9 and B16 were checked against D-027 and found not in conflict as written: neither
  criterion conditions the guard match or the escalation notification on consent being present, so nothing in their
  text needed a corresponding edit · D-027, qa/gates/crisis-escalation-consent.md, ISS-t-012-rev-3.
- 2026-09-27 · routine (tighten, inbox fold, checker Mode B sweep consolidation) · B2 gains a fail-safe +
  scope clarification block: documents T-013's already-implemented negation/unit-multiplier/currency
  fail-safe (a value with an adjacent multiplier or currency word stays needs-review even on an exact
  digit match; bare numbers assume INR); states a unit-converted value is not "said" by the student
  (D-026 own-words); declares hedges, in-turn negation, third-party attribution, within-turn
  conditionals and same-turn compound/corrected values out of scope for auto-verify; states the
  vocabulary and template grammar are Latin-script only (Devanagari aliases/spelled-out numbers stay
  needs-review); names the 11 keys D-026's "for this key" clause currently binds. None of this touches
  the held necessary-vs-sufficient question (gate `auto-verify-surface`) or the country-vocabulary /
  exam-scope questions (Q1/Q2/Q5), which stay open pending Umesh · qa/feedback-inbox.md 2026-09-26
  (ai-engineer review of T-013) + 2026-09-27T00:00 (T-036 blind oracle Q3/Q4/Q6/Q7/Q8), issues ISS-082/
  ISS-083.

- **2026-09-27 · routine · B2: the auto-verify surface is NECESSARY *and* the closed template grammar is
  now stated in the contract.** Gate `auto-verify-surface` answered by Umesh directly, 2026-09-27
  (AskUserQuestion, option (c) of the gate's three; recorded the same turn in `qa/QUEUE.md` at `f7f5260`
  with its ledger rows). *Why:* the gate asked whether B2's auto-verify list is necessary-only or also
  sufficient, and the measurement that opened it was that 72/72 needs-review rows held correctly while 29 of
  30 expected-auto-verify rows did not — 21 of those turning on a closed-template-grammar rule that lived in
  `packages/engine/src/scribe/nodes.ts` and appeared nowhere in B2 or D-026. A criterion the oracle cannot
  read is a criterion that cannot fail, so those rows were unscoreable in either direction rather than
  passing or failing. The grammar is lifted verbatim from the frozen `AUTO_VERIFY_TEMPLATE_SOURCES` (T-030 /
  D-025): clause formation and anchoring, the 9 country templates, the 7 budget and 9-shapes-per-family
  score templates, per-template key declaration, the digits-only value slot pinned by string equality, and
  the closed connector/modifier sets. *Classified routine, not critical:* it adds no template, connector,
  alias or key and widens nothing — it writes down behaviour the engine already has, and it makes the
  necessary direction explicit, which is the fail-safe one. Where code and this paragraph ever disagree, the
  contract is the criterion and the code is the defect. Still NOT settled, deliberately: the country
  vocabulary's exact membership and the exam-scope questions (Q1/Q2/Q5 in `qa/feedback-inbox.md`) stay open
  pending Umesh, and Latin-script-only remains a recorded limit rather than a defect. *Provenance note:* the
  peer maker session's gate files record this answer as `Relayed (UNCONFIRMED)` because it reached that
  session only as a relay from this one; Umesh answered this session directly, which is the authority this
  amendment rests on. The gap is expected until he confirms in either session · issue ISS-t-036 family,
  gate `qa/gates/auto-verify-surface.md`.
- 2026-11-22 · routine (clarify only; no clause loosened or tightened) · B2 edit provenance, B3, B4 and B23.3 test-instrument bar for unit engine-stale-tests (T-074). The session-invocation guard (`packages/engine/src/scribe/graph.ts` authorizeSnapshot, D-144 / T-062, `qa/manifests/authority-guard-120-121.md` implementation invariant 3) refuses a scribe graph run made outside startScribe / resumeScribe / inspectScribe; that refusal is intended, so a test that calls the compiled graph directly is stale, not the product. A repaired test must enter through the authorized path and keep its original trigger and expected outcome wherever that path reaches them. Fixed bar for the final check: (a) a test named for a graph abort must abort through a caller-owned signal injected into the run config by a test wrapper on `graph.invoke`; a writer-deadline expiry may be added but never replaces it, and it may be used alone only with a recorded failed attempt showing the caller signal cannot reach the node; (b) every repaired test keeps its guarded-property assertions (0 provider calls after the abort, 0 facts, 0 claims, no write after a refusal); (c) the edit-actor refusal (ApprovalResponseError, `nodes.ts` decisionFromResponse) stays covered through resumeScribe without an actor (`scribe-per-fact.test.ts` "T046 genuine changed-value approval without trusted actor refuses before claim or write"), and a forged serialized config field must be shown to grant nothing through the authorized path with a real actor present (the fact and claim carry the real actor, never the forged one); (d) a nested second graph is refused at the exact-binding check, with 0 facts. Independent plan review: `qa/verdicts/engine-stale-tests-plan.md`.
- 2026-11-25T15:00:45+05:30 · **critical (human-approved, the B13 signer's own answer)** · B13 gains sub-clause (e): the Ollama cloud service may receive production student text chat from the live server while Gemini is unavailable; text chat only, no voice, no web grounding, Tavily untouched · authorised by Umesh's answers of 2026-11-25 on disk in D-155 item 2 ("2 yes") and D-156 item 1 ("let it go to ollama , i allow"), folded from the inbox entries of 13:31:01 and 14:59:00 (the 13:08:37 entry is the earlier order); recorded beside the signed register as an owner override because the checker does not edit the signed sheet; the register fields for this row stay PENDING; nothing else in B13 changes.
- 2026-11-25T16:55:16+05:30 · **critical (human-approved, the owner's own answer)** · B12 gains sub-clause (a): the knowledge-base database may be opened read-only, by one dedicated opener, four fixed collections, one configured tenant, the knowledge base's visibility rules ported and fail-closed, bounded reads; every other B12 rule stands (full CRUD only inside `virtual_counsellor`; no other database) · authorised by Umesh's answers of 2026-11-25 on disk in D-153 item 2 ("direct db se data le loo, no need of api thing right"; D-153 says the B12 line changes through the checker) and D-156 item 2 ("... database mai humko bss read only krna hai access okay aur ye hogaa"), folded from the inbox entry of 2026-11-25T13:08:37+05:30 (kb-anon-key option c); the owner's approval preceded the build and the release, so no criterion was softened for a failing artifact; B12 is not on the signed register sheet, so no signature line applies · found by sweep-20261125 (ISS-sweep-20261125-1): the unit kb-direct-read PASSed and was released on 2026-11-25 with this clause still unwritten, and the unit's manifest says `Contract: none new`; `qa/adapter.json` still lists the other-database ban and is the maker's to correct.
