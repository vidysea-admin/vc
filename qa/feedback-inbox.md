<!-- One entry per line: <ISO date> · <source> · PATTERN: what generalises · EVIDENCE: where it showed · APPLIES NEXT: where else — not a diary line, not "fixed X". The checker folds patterns into contract criteria; a line with no PATTERN gets folded into nothing. -->
2026-09-25 · Umesh (chat) · PATTERN: the engine is built in D:/vc, not in a sibling repo · EVIDENCE: "we have to buidl here in this current directory" · APPLIES NEXT: every unit; sibling repos are read-only port sources (D-001) · FOLDED: 2026-09-25 (checker sweep) — already carried verbatim by contract A8 ("names which sibling repo supplies which reused piece (D-001), with no claim that anything in D:/vc is already built"), drafted in commit db9dbd3. No new amendment needed.
2026-09-25 · Umesh (chat) · PATTERN: architecture must name the multi-agent framework, the knowledge graph, observability, and prompts/rules as skills and tools · EVIDENCE: "konsa multiagentic framework … knowledgegraph … observablity … prompts and rules as skills and tools" · APPLIES NEXT: plan doc §5 tech map + T-002..T-006 (D-002..D-005) · FOLDED: 2026-09-25 (checker sweep) — already carried verbatim by contract A3 (4 architecture layers from D-002..D-005 plus knowledge graph, observability, hard/soft rule split, "every row has why"), drafted in commit db9dbd3. No new amendment needed.
2026-09-25T04:47:54+05:30 · ai-engineer review of T-005 (maker relay) · PATTERN: safety guards for minors need a MEASURED bar, not just structural routing. B9 says 'routes before generation' but sets no recall target · EVIDENCE: keyword crisis guard misses indirect Hinglish + all Devanagari; no crisis eval exists · APPLIES NEXT: proposed B15 = crisis recall ≥0.95 on a labelled eval set (crisis/indirect/concern/abuse/benign idioms) + script-detector precision/recall, human-approved amendment · FOLDED: 2026-09-25 into contract B16 (crisis recall >= 0.95 on the offline golden set, routine tighten) by checker sweep
2026-09-25T23:30+05:30 · lead's counselor-portal review (relayed by Umesh, plan approved) · PATTERN: the counsellor must not depend on one AI vendor, and the core flow must finish even with no AI at all · EVIDENCE: "agar kal ko Gemini hat jaye to mera pura VTC band ho jayega, aisa na ho … AI dependence ek cheez hai, Gemini dependence ek cheez hai" · APPLIES NEXT: packages/providers/src/index.ts, where VC_LLM_PROVIDER is only mock|gemini and GeminiProvider throws. Proposed B6 tightening: (1) a second real provider through the LiteLLM gateway (D:/ai_os/litellm-config.yaml classes), (2) a deterministic `rules` provider (structured forms, no model) that lets P1 scribe→facts→profile-diff→approve complete end to end, and (3) an e2e that passes with VC_LLM_PROVIDER=rules. Audio-first input ("say June instead of selecting it") is a P3 note, not a unit now. · FOLDED: 2026-09-25 into contract B6 provider independence by the checker
2026-09-25T23:30+05:30 · lead's counselor-portal review · PATTERN: releases are judged by user personas, not login roles · EVIDENCE: "make sure it is easily understandable by an average counselor operating out of a tier 2 city like Jaipur" · APPLIES NEXT: add `personas` (Jaipur counsellor, 1-2 yrs; school counsellor) and `qa/scenarios/*.csv` to qa/adapter.json per the 2026-09-25 domain-adapter fields; checker Mode C now walks them. · FOLDED: 2026-09-25 into contract B17 persona usability by the checker
2026-09-26 · Umesh (AskUserQuestion, gate crisis-guard-precision) · PATTERN: a deterministic safety guard for minors matches for recall only; precision comes from a later layer that may downgrade a flag but never hide it · EVIDENCE: T-005b stalled 3 cycles, each suppression rule opened a crisis miss ("I hurt. Myself", "kill. myself"); answer "Recall-only + later layer" · APPLIES NEXT: T-005c (recall-only guard), B16 amendment before T-012 (classifier may mark "reviewed, likely benign", never suppress) · FOLDED: 2026-09-26 into B9 + B16 (checker sweep)
2026-09-26 · Umesh (AskUserQuestion, gate citation-guarantee-scope) · PATTERN: the full chat is the ground truth and is persisted; only numbers and a fixed vocabulary auto-verify, every other text fact and every REASONING fact is kept and cited to its transcript span as needs-review, never dropped · EVIDENCE: "puri chat bhi save rehegi … knowledge graph … summarized way … numbers k alawa sometimes reasoning is also valuble" · APPLIES NEXT: B2 amendment; T-013 rescope (reasoning fact kind as a KG edge; transcript persistence covered by erasure/export) · FOLDED: 2026-09-26 into B2 (checker sweep)
2026-09-26 · Umesh (AskUserQuestion, gate scribe-concern-level) · PATTERN: distress below crisis level is recorded and followed up, never a reason to withhold the counsellor's output; the AI offers a gentle check-in (a question, not a script) and escalates to counsellor/admin as severity rises · EVIDENCE: "again knowledgegraph and also it should try to ask for it and console in friendly manner and also it will update the concerned person if things loook more serious like counsellor or admin" · APPLIES NEXT: T-022 (scribe flag-and-continue + KG concern node), T-010 check-in card type, T-012 escalation, P3 console · FOLDED: 2026-09-26 into new B20 (checker sweep)
2026-09-26 · Umesh (AskUserQuestion, gate provider-fallback) · PATTERN: a provider failure mid-session fails over across 3 models within a bounded retry budget; if all fail, engineering is alerted and the user gets an apology plus a Retry that keeps their input, never a retype · EVIDENCE: "model 1, fallback model 2, fallback 3 and with about 10 retry" + "highlighted first for the engineering team … apologetic msg and also a retry msg so they dont have to retype" · APPLIES NEXT: B6 amendment; T-021 runtime failover + live synthetic smoke run (approved) · FOLDED: 2026-09-26 into B6 (checker sweep)
2026-09-26 · Umesh (chat, gate counsellor-auth + architecture question) · PATTERN: VC is a headless intelligence API; clients (Pathlynks first, partners later) authenticate with their own backend's JWT and build their own UI, so nothing is hard-coded to one client · EVIDENCE: "api base … JWT token … intelligence yahan se chali jayegi backend team ko"; "integrated hum jitna banayenge utna wo hard coded ho jayega"; "ui vo log khud bnaa lenge" · APPLIES NEXT: apps/api HTTP server + JWT + tenant stamping, KB /ask client, webhooks, OpenAPI · FOLDED: 2026-09-26 into new B21 (checker)
2026-09-26 · Umesh (chat, gate edit-provenance) · PATTERN: an edited fact keeps who changed it and what it was edited from, and both VC and the client store that · EVIDENCE: "(a) … mai apne system me bhi store karna hai … developers apne end pe to rakhte hi hain" · APPLIES NEXT: T-008 follow-up, fact-approved webhook · FOLDED: 2026-09-26 into B2 (checker)
2026-09-26 · Umesh (chat + AskUserQuestion, gate erasure-fencing) · PATTERN: an irreversible delete of a minor's data needs two confirmations and a named human approver; automation is opt-in by config, never the default · EVIDENCE: "do baar confirmation … request jayegi admin ya ek concerned … auto delete abhi nahi … configurable"; "Delete+24h lock, HMAC haan" · APPLIES NEXT: erasure approver workflow unit (outbox, approver, autoDelete flag, HMAC) · FOLDED: 2026-09-26 into B15 (checker)
2026-09-26 · Umesh (chat + AskUserQuestion, personas) · PATTERN: usability is judged across a ladder from the expert benchmark down to a Hindi-speaking non-writer, plus international policy-heavy personas; the target is that a novice with VC reaches 90-95 % of the expert · EVIDENCE: "Sapna mam is the top renowned counsellor of India … Mayo College"; "Gaurav … IIT … product manager … no idea of counselling … Sapna ji level ya 90-95 %"; "Gaurav Bhaiya … English samajh nahi aati … Hindi samajh aati hai bat likhni nahi aati … wow I can also do it"; UK/US/Australia/Canada selected; release video to "Sapna mam and Gaurav Bhaiya" · APPLIES NEXT: qa/adapter.json personas, Hindi i18n, counsellor voice input, golden-session novice-vs-expert eval, release video with Hindi voice-over · FOLDED: 2026-09-26 into B17 + new B22 (checker)
2026-09-26 · lead's counselor-portal review (second relay by Umesh, "improve VC with whatever is in here") · PATTERN: speak instead of select (audio-first); one history timeline of everything done for a student; a second model tests what the first builds; a 20-minute end-to-end video is the single review artifact; a written pre-release checklist · EVIDENCE: "baccha June bole … audio base"; "history wala tab … line se activity record"; "ek model se banaya … dusre model ko bug karne ke liye"; "20 minute ka video dekh lunga shanti se"; "saat-aath checkpoints checklist" · APPLIES NEXT: counsellor voice-input unit, student activity timeline (read API + reference view), second-opinion tester for UI units, release video + checklist. Out of VC: Excel import, journey map, commission onboarding, subject grouping; seminar capture stays in KnowledgeBase (T-036/T-043), consumed via /ask · FOLDED: 2026-09-26 into B17/B21 + queue rows (checker)
2026-09-26 · Umesh (chat, CEO north-star transcript) · PATTERN: VC is a sounding board, never a cheating platform: it explores (questions, visuals, alternatives such as "why UK? have you thought of Ireland?"), personalises from what is already known (skip known questions), concludes with the child, then executes by pre-filling the application for the student to review · EVIDENCE: CEO: "we don't want to create a pure verbatim cheating platform … questions, visuals … sounding board … Explore, conclude … in next 15 minutes … prepare your application … That to me is our North Star" · APPLIES NEXT: already ARCHITECTURE §1 + B1/B18; verbatim transcript kept in project memory (not committed: the repo pushes to GitHub) · FOLDED: 2026-09-26 (no new criterion; B1, B18, B22 carry it)
2026-09-26 · ai-engineer review of T-013 (maker relay) · PATTERN: an auto-verify signal must fail safe: whenever the cited quote carries a negation before the value, or a unit multiplier (lakh/crore/thousand/k) or currency next to a number, the fact drops to needs-review rather than verifying. Auto-verify only narrows toward safety, it never widens · EVIDENCE: assessFactForReview auto-verified value 20 from '20 lakh' (unscaled) and UK from "I don't want the UK, I'd rather go to Canada"; the scaled correct value fell to needs-review · APPLIES NEXT: B2 wording (maker reading of D-020: the conservative direction needs no new gate); T-013 fix cycle 1 adds a bounded negation lexicon and a no-adjacent-multiplier/currency check, plus hostile rows run through the eval providers · FOLDED: 2026-09-27 (checker Mode B sweep consolidation) into contract B2 "Fail-safe + scope clarifications" · ISS-082
2026-09-26 · Umesh (chat, via AIOS brain) · PATTERN: consider calibrated decision routing, a suggestion to EVALUATE and not to switch: a fixed-option decision goes to a small calibrated classifier that returns a probability per option, and confidence routes each item to auto-accept / LLM judge / human (τ = (C_err − C_human)/(C_err − C_auto)); run /rlcd for a full audit · EVIDENCE: T-012 concern classifier (TASKS.md:22, async Flash-Lite on concern turns). Candidate: LAYA self-hosted (student counselling = PII, never a hosted API). HARD CONSTRAINT: the model may only ADD a 'likely benign' hint; it never suppresses or hides a crisis flag (B16) · APPLIES NEXT: benchmark on a labelled set against the current method (accuracy, ECE, p50 latency, cost/1k, share auto-accepted at the target precision) before any change; theory + evidence in D:/ai_os/umesh/operating-brain/wiki/patterns/calibrated-decision-routing.md

## 2026-09-26 — Umesh (chat, AskUserQuestion, gate auto-verify-property) — verbatim choice
"Write the rule down (Recommended)": Auto-verified means: the student said this value, for this fact type, in their own words, in this one turn. Earlier or later turns (a hypothetical, a retraction) are out of scope. A leak counts as high severity, not critical, since the counsellor still approves every fact.
(Recorded as D-026. For /checker: fold this into B2, and reclassify ISS-071 (cross-turn) accordingly.) · FOLDED: 2026-09-26 into B2 auto-verify property (checker); ISS-071 wontfix (outside the property)

## 2026-09-26 — Umesh (chat) — JWT issuer placeholder, verbatim
"abhi umesh k naame se lee lee" (asked why Pathlynks login details are needed: VC needs the issuer, the public key / JWKS URL, and the claim names to verify the client's JWT, B21).
PATTERN: until the Pathlynks backend team supplies its issuer and keys, VC's JWT verification runs against a placeholder issuer owned by Umesh (issuer `umesh`, a locally generated key pair), set only through config (e.g. `VC_JWT_ISSUER`, `VC_JWT_PUBLIC_KEY` / JWKS URL), never hard-coded · EVIDENCE: chat 2026-09-26 · APPLIES NEXT: T-025 reads issuer + key from .env; swapping to the real Pathlynks issuer is a config change plus a contract test, no code change; no private key is committed · FOLDED: 2026-09-26 into B21 (checker)

## 2026-09-27T00:00:00+05:30 — T-036 blind oracle, fix cycle 1 — open B2/D-026 contract questions (FOR /checker)

SOURCE: T-036 blind oracle, fix cycle 1. An independent oracle
(`packages/engine/tests/fixtures/auto-verify-oracle-blind.jsonl`, 102 rows) was authored in a separate
agent context forbidden from reading `packages/engine/src/scribe/nodes.ts`, the property test, or the
earlier fixture, from the prose of criterion B2 and decision D-026 alone. Running it against the engine
for the first time produced **0 auto-verify leaks** (every one of the 72 must-need-review rows came back
needs-review; nodes.ts was not changed) but **29 of 30 expected-auto-verify rows did not auto-verify**.
All 29 disagreements run in the SAFE direction — the engine is stricter than the contract prose. 5 were
the blind author's error and were corrected in-file against a quoted contract sentence. The remaining 24
are quarantined, unasserted, in `auto-verify-oracle-blind-unsettled.jsonl` pending the answers below.
The maker does not edit qa/contracts/**; these are for /checker to settle and fold in.

**Q1 — the accepted-sentence surface (21 of the 24 quarantined rows).** B2 says only "typed numbers, and
values matching a fixed country/alias vocabulary, matched as whole words" auto-verify, and D-026 adds
four clauses (student speaker, key-bound template, own words, one turn). Neither says the *sentence* must
match a fixed template grammar. The engine additionally requires the cited clause to match one of a
closed template set (`unrecognised-form`), so clean single-clause student assertions such as "Honestly,
Australia is the only country I'm seriously considering for my undergrad." or "I scored 7.5 overall in my
IELTS last month." are needs-review. Is B2's list a NECESSARY condition only (the engine may be as narrow
as it likes) or also SUFFICIENT (any clean single-clause student assertion with a typed number or a
vocabulary term must auto-verify)? If necessary-only, B2 should say so, because a reader of the present
text reasonably concluded the opposite — that is precisely what the blind author did, 21 times.

**Q2 — which countries are in "a fixed country/alias vocabulary" (1 row, `blind-pos-country-08`).** The
engine's vocabulary is exactly: Australia, Canada, France, Germany, India, Ireland, New Zealand,
Singapore, UK, USA. The Netherlands is absent, so "I'm only applying to the Netherlands this admission
cycle." can never auto-verify. B2 does not enumerate the vocabulary. Should the contract name it (or name
its source), and is the current 10-country list the intended scope for an international counselling
product?

**Q3 — stated currency / unit multiplier on an exactly-typed number (5 rows,
`blind-pos-budget-02/04/06/08/10`).** The engine reviews any number whose turn carries a currency word or
multiplier (`unit-multiplier`, a D-020 fail-safe), so "I've got around 30000 pounds saved up for my
tuition." is needs-review even though 30000 is typed and matches the value exactly. B2/D-026 do not
mention currency. Is the fail-safe intended to apply even when the digits match the stored value exactly,
or only when a multiplier means the stored value differs from the typed digits (the "20 lakh" -> 2000000
case)? Note the engine also assumes INR for any bare number, which is unstated in the contract.
**FOLDED: 2026-09-27 (checker Mode B sweep consolidation)** — the fail-safe applies whenever a
multiplier/currency word is adjacent, regardless of exact-digit match; folded into contract B2 · ISS-083

**Q4 — is a converted value "said by the student"? (5 rows, corrected — please confirm the reading.)** We
read B2 ("typed numbers ... matched as whole words") plus D-026 ("the student ... said this value, for
this key, in their own words") as settling this: when the student types "20 lakh rupees" and the
extractor stores 2000000, the student never said 2000000, so it must be needs-review. On that reading we
corrected `blind-pos-budget-01/03/05/07/09` from `verify` to `review` in the fixture, each with the
quoted sentence. If the checker disagrees, these five rows and the correction must be reverted. Consider
writing the unit-conversion case into B2 explicitly.
**FOLDED: 2026-09-27 (checker Mode B sweep consolidation)** — reading confirmed, no revert needed;
folded into contract B2 · ISS-083

**Q5 — which exams are in the auto-verify scope? (2 rows, `blind-pos-score-07` JEE, `blind-pos-score-09`
NEET).** The engine has key + template families for IELTS, TOEFL, PTE, GRE, GMAT, SAT, Duolingo, class 10
and class 12 only; JEE, NEET, CAT and CUET have no key and can never auto-verify. B2 says nothing about
exam scope. Is that deliberate non-coverage (record it in B2) or a gap for an India-first product?

**Q6 — Devanagari aliases and spelled-out numbers (6 rows, currently AGREEING and therefore asserted,
but on unstated grounds).** `blind-neg-devanagari-01..06` expect needs-review for "मुझे कनाडा जाना है
पढ़ाई के लिए।" and "मेरा बजट बीस लाख रुपये है।". The engine agrees, so they are asserted — but for reasons
B2 does not state. Two questions the contract should answer outright: (a) does the fixed country/alias
vocabulary include Devanagari-script aliases (कनाडा, जर्मनी)? The engine HAS Devanagari sentence templates
but the alias check is what fails here. (b) Does "typed numbers" exclude numbers spelled out in
Hindi/Hinglish words ("बीस लाख", "saade saat", "sattasi")? Until B2 says, these six rows are passing for
an unwritten reason.
**FOLDED: 2026-09-27 (checker Mode B sweep consolidation)** — recorded as Latin-script-only today,
widening deferred; folded into contract B2 · ISS-083

**Q7 — 36 of 102 blind rows agree with the engine on reasoning the contract does not state.** The blind
author flagged them AMBIGUOUS itself: hedges (6, "shayad ... sure nahi hai"), in-turn negation (6),
third-party attribution inside a student turn (6, "My father wants me to consider Germany" — D-026's four
clauses are about the turn's SPEAKER, not about whose fact it is), within-turn conditionals (6),
same-turn compound/corrected values (6, "Pehle maine socha Canada, but ab I'm leaning towards Germany" —
D-026 carves out only CROSS-turn retraction), and the Devanagari six of Q6. They are asserted in the test
because they agree with the engine, but the agreement is corroboration, not contract backing: if B2 were
read strictly, several of them could equally be argued the other way. Each of these six behaviours should
be either written into B2 or explicitly declared out of scope.
**FOLDED: 2026-09-27 (checker Mode B sweep consolidation)** — all six declared explicitly out of scope
for auto-verify; folded into contract B2 · ISS-083

**Q8 — the key vocabulary and the budget period binding are not in the contract.** The engine binds facts
to `targetCountry`, `budget_inr_per_year` / `budget_inr_total`, `ielts_overall`, `class10_percentage`,
`class12_percentage`, `toefl_total`, `pte_overall`, `gre_total`, `gmat_total`, `sat_total`,
`duolingo_score`, and it decides per-year vs total from the clause's own wording. D-026's "for this key"
clause is unusable by an independent reviewer who cannot see that list — the blind author invented plain
names (`budget`, `ieltsScore`, `boardPercentage`) and the test now carries a documented
concept-preserving alias map to bridge the gap. Should B2 (or a contract appendix) name the key
vocabulary and the period-binding rule?
**FOLDED: 2026-09-27 (checker Mode B sweep consolidation)** — the 11-key vocabulary and the per-year/
total binding rule are now named in contract B2 · ISS-083

**Standing note for future oracle work:** the blind fixture is one-sided after quarantine (1 asserted
verify row, 77 asserted review rows), so on its own it would also be satisfied by an engine that
auto-verifies almost nothing. Answering Q1 is what would let the verify direction be asserted
independently.

## 2026-09-27T00:00:00+05:30 — T-039 B18 suppression blind fixture, stage 1 — open contract questions (FOR /checker)

SOURCE: T-039 stage 1 (build agent, blind fixture authoring). `packages/engine/tests/fixtures/b18-suppression-blind.jsonl`
(55 rows) and `...-unsettled.jsonl` (11 rows) were authored in an isolated agent context forbidden from opening
`packages/engine/src/scribe/**`, `packages/engine/src/cards/**`, any existing test, or any existing fixture — from the
prose of criterion B18 (plus B1, B2, B3, B4/D-027, B9, B16, B20, B21 where a row needed a cross-clause reason) alone.
Stage 2 (a separate agent, not yet run) wires these rows to the engine and will report where the engine's actual
behaviour disagrees. The 11 quarantined rows below are genuine textual gaps in B18, not fixture author error, and the
maker does not edit qa/contracts/** — these are for /checker to settle and fold in.

**Q1 (`b18-u-01`) — does topic-suppression (bullet 2) require an APPROVED fact, or does a needs-review one suffice?**
Bullet 2 ("a topic the student's own facts make irrelevant is suppressed") never says "approved". Bullet 3
("an approved fact is never asked again") explicitly does. If a pending, later-rejected "India-only" extraction can
pre-emptively hide the whole visa topic before the counsellor confirms it, an application draft could miss a needed
visa step. Should bullet 2 require the same approval gate bullet 3 states explicitly, or is "the student's own facts"
deliberately broader (any extraction, approved or not)?

**Q2 (`b18-u-02`) — is an approved fact permanently un-askable, or does it go stale?** Bullet 3 states no expiry.
D-013 gives facts a validFrom/validTo history, but nothing ties that history to when a re-ask becomes legitimate
(e.g. a career-goal fact approved 8 months ago, before a school change). Should B18 name a staleness window, or state
explicitly that approval is permanent until superseded by a new approved value for the same key?

**Q3 (`b18-u-03`) — what is a do-not-ask entry's granularity?** F7 assumes both key-level (an entry for
`family_income` does not also cover `scholarship_need_based_eligibility`) and topic-level (an entry for
`visa_topic` covers every country's visa card) matching, with no contract text choosing between the two, or saying
who sets the granularity per entry.

**Q4 (`b18-u-04`) — can a do-not-ask entry be revoked, and by whom?** Bullet 4 only says a listed item is never
raised. It has no B15-style confirm/audit machinery for adding, editing or revoking an entry. Is the list mutable
after it's set, and if so what records a revocation (student says "actually you can ask that now")?

**Q5 (`b18-u-05`) — same-turn race: does suppression see the fact state before or after that turn's own update?**
B18's proof language ("produces zero visa items") is an outcome statement with no evaluation-timing boundary. When
a destination-changing fact lands in the SAME turn/processing step that also generates an item, which fact state
governs that item?

**Q6 (`b18-u-06`) — is "topic" matched by a fixed category, or by keyword/lexical overlap?** Bullet 2 gives one
worked example (visa items, India-only) and no taxonomy or matching mechanism. A paraphrase that never says
"visa" (e.g. "entry permit") would behave completely differently under a keyword-matching implementation vs a
fixed-category one, and the contract does not say which is intended.

**Q7 (`b18-u-07`) — what governs an explicitly undecided / deferred-intent signal (a gap year, "maybe abroad")?**
The suppress/surface model is binary. A fact that is neither a settled India-only reading nor a settled abroad
destination sits outside both headline cases, and B18 has no concept of partial or lower-priority relevance for it.

**Q8 (`b18-u-08`) — is "already known" scoped to the current session, or the whole longitudinal Student Knowledge
Graph?** B18's worked example reads within one scribe run, but ARCHITECTURE H3 describes a cross-session KG. Must a
fact approved months ago in an earlier session still block a re-ask in a brand-new session?

**Q9 (`b18-u-09`) — does bullet 3 cover a comparison card that functionally reopens an already-decided choice?**
Bullet 3's text restricts "a card or question asking for that fact" — literally an ask. B1 gives card TYPES
(question/comparison/evidence). A comparison card that invites reconsidering an already-approved choice (e.g.
"IELTS vs TOEFL, in case you want to switch," when the exam choice is already approved) does not literally ask, but
functionally does the same thing bullet 3 forbids. Which reading governs?

**Q10 (`b18-u-10`) — does a parent/guardian-voiced fact or do-not-ask instruction in a joint session carry the same
weight as the student's own?** B18 says only "the student's own facts" / "the student's do-not-ask list". D-026
ties a DIFFERENT property (auto-verify, B2) specifically to the turn's speaker being the student; B18 does not
say whether it means the same thing for a joint counselling session.

**Q11 (`b18-u-11`) — must an already-displayed item be retracted when the fact that justified it later changes?**
B18's proof language is about what the scribe "produces" going forward, not about items already shown before an
approved fact changed (e.g. a Canada visa card shown, then the Canada application is withdrawn). Does B18 require
retroactive retraction of prior output, or only that new output stop being produced?

**Standing note:** all 55 asserted rows are derived purely from contract prose (B18 plus the cross-referenced
clauses named per row); none were checked against the engine before assertion. The 11 quarantined rows above are
not guesses — each names the exact sentence-level gap in B18 that leaves its expected answer undetermined.


## 2026-09-30T15:24:32+05:30 - active Codex goal, direct user objective (verbatim)
Source: attachments/9681bd8f-2038-44f7-8045-5f36a3045f1a/goal-objective.md. Full completion scope; do not reduce to the first passing unit.

**My exact goal is to make D:\vc deliver the complete counselling journey: Explore → Conclude → Execute.** It should help a less-experienced counsellor approach expert quality, use the student’s history to support decisions, and prepare an application draft—with humans approving decisions and submission.

**Already done, according to code and recorded checker results:**

- Student knowledge graph for cited facts, reasoning, history, and decisions.
- Post-session transcript → facts → summary → profile changes → counsellor approval.
- Reference approval UI.
- Authenticated, tenant-scoped API and KnowledgeBase client.
- Signed webhooks and durable delivery infrastructure.
- Consent, export, erasure, and crisis-handling foundations.
- Model failover, retry handling, self-hosted tracing, and evaluation infrastructure.

**Still remaining:**

- **Live counselling cards:** T-010 is stalled; scripted suggestions and repeated questions remain unresolved.
- **Consistent personalization:** avoid known questions and irrelevant advice across all surfaces.
- **Safety integration:** finish crisis-escalation wiring and related coverage.
- **Real Pathlynks integration:** prove the complete client-to-engine workflow.
- **Expert-quality measurement:** obtain Sapna ma’am’s reference rubric and test the ≥90% target.
- **Application drafting:** not built; first-pilot inclusion is undecided.
- **Student voice/avatar:** later Phase 3.
- Reconcile stale documentation, pending QA close-outs, and remaining issues.

**Current position: the post-session foundation is substantially built. The complete live counselling and application journey is still unfinished; deployment readiness has not been verified.**



Now go and dont stop until you achieve your goal









**D:\vc’s goal is to build Vidysea’s reusable counselling intelligence service: understand the student, help them make a better decision, and turn that decision into action.**

The pasted summary is broadly correct. I rechecked the local contracts and pending tasks; the important distinction is between **implemented foundations** and **completed counselling outcomes**.

**The north star**

**Explore → Conclude → Execute; AI assists, the human decides.**

In practical terms:

1. **Explore:** understand the student’s interests, abilities, constraints, motivations, and history. Challenge assumptions and compare alternatives.
2. **Conclude:** help the student and counsellor reach an evidence-backed choice, preserving why they chose it.
3. **Execute:** use that approved choice and existing student information to prepare an application draft for human review.

The measurable quality target is **a novice using VC reaches at least 90% of Sapna ma’am’s expert benchmark on the same case**. Her reference rubric is still missing, so this target cannot yet be scored.

**Everything this directory needs to deliver**

| Capability                    | What it must do                                                                              | Current position                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Longitudinal student memory   | Preserve full transcripts, cited facts, reasoning, concerns, and decisions across sessions   | Substantially implemented                                            |
| Post-session scribe           | Produce a summary and proposed profile changes; save approved changes                        | Implemented with recorded checker PASSes                             |
| Live counsellor assistance    | Show timely questions, comparisons, and evidence; at most three cards                        | **T-010 stalled; branch remains unmerged**                           |
| Personalization               | Use known history, avoid repeated questions, suppress irrelevant advice                      | Incomplete across live-card and scribe/summary surfaces              |
| Grounded knowledge            | Retrieve university/course information with citations; handle unavailable knowledge honestly | KB client implemented; live integration not established              |
| Shared API                    | Serve Pathlynks with JWT authentication, tenant isolation, and signed events                 | Core implemented; real client integration outstanding                |
| Safety and privacy            | Consent, crisis escalation, export, approved erasure, and audit records                      | Implemented foundations; **T-035 wiring/coverage follow-ups remain** |
| Reliability and observability | Provider failover, preserved-input retry, self-hosted tracing, outcome evaluation            | Substantially implemented                                            |
| Application drafting          | Pre-fill available information, identify missing items, leave submission to the student      | **Not built; T-038 awaits pilot-scope decision**                     |
| Student voice/avatar          | Make the same engine available directly to students                                          | Later Phase 3                                                        |

**What this repo owns**

The approved direction is **API-first**. VC owns the intelligence, student knowledge graph, safety, orchestration, and integration interfaces. Pathlynks owns the production UI and issues authentication tokens. `apps/web` is the reference/test UI.

The chosen foundation is TypeScript + LangGraph.js, MongoDB, provider-independent model access, self-hosted Langfuse, skills, and MCP tools.

**What the selected Google Doc tab adds**

The [tab you linked](https://docs.google.com/document/d/11PEkFEyI9L67Y1tkTClxUNrDZBIpstVExlAgZqfADh4/edit?tab=t.buz2aydrulhr) discusses related Pathlynks requirements:

- A clear career-fit grid with consistent recommendation ordering.
- Clickable explanations based on specific traits and evidence.
- Support for different combinations of completed assessments.
- Counsellor adjustments and remarks.
- A ₹50-per-student total-cost target by 31 October, covering assessments, reports, infrastructure, and two languages.
- Delivery of a usable final product.

These inform VC’s integration and evidence needs. **The ₹50 figure describes the broader assessment/report workflow; the document does not establish it as VC’s counselling-session budget.**

**The main work left**

The priority is to complete the actual counselling loop: resolve live-card failures, implement consistent personalization, measure against the expert reference, and prove real Pathlynks integration. Application drafting remains necessary for the full north star, although its inclusion in the first pilot is still undecided.

The local source map is [goal.md](D:/vc/goal.md) for the original brief, [docs/DECISIONS.md](D:/vc/docs/DECISIONS.md) for approved direction changes, [the counselling contract](D:/vc/qa/contracts/counselling-engine.md) for acceptance criteria, and [TASKS.md](D:/vc/TASKS.md) for delivery tracking.

**The complete north star has not been achieved.** The memory-and-approval foundation is substantially built; trustworthy live decision support and the application-execution phase remain incomplete. No files were changed, and this review does not certify a live deployment.

2026-09-30 - DIRECT UMESH RULE CHANGE: routine reversible multi-file implementation plans are approved by a fresh goal-aligned quality/checker agent rather than human plan approval. Maker records plan and cannot self-approve; postimplementation independent checker verdict remains mandatory. Production, publishing/sending, destructive/irreversible actions, unresolved product decisions, named HUMAN_GATEs and Lab Protocol Approved-by remain human-gated. Global C:/Users/Lenovo/.codex/AGENTS.md line59 edited in place and verified that all other text is unchanged; replacement user instructions confirm the rule. T035 plan dispatched to fresh independent t035_plan_gate; no plan approval/PASS claimed yet. Previous manual-plan blocker superseded by this explicit user instruction. FOLDED: backstop sweep 2026-10-19 (see qa/verdicts/backstop-sweep-20261019.md)

- 2026-10-17T23:25+05:30 · Umesh (chat, "go for it" on the maker's 17-item list) · PATTERN: minors' safety beats recall, so fail closed · EVIDENCE: D-093 · APPLIES NEXT: contract amendments for the checker to fold in, each critical and needing Umesh's signature: A11b crisis list gains all proposed Hindi/Hinglish phrases incl. "kms" (2A); stress phrases ("pressure bahut hai") get a soft check-in + Tele-MANAS 14416 (3A); under-18 personal storage needs a guardian-consent signal from Pathlynks (4A, narrows D-086); A19 verbatim persistence becomes redacted persistence (names/phones/emails removed) (6A); B21 student JWT is config-driven until Pathlynks gives the format (11: "they will give all the user info and we will send them api so that they can integrate with chat ... unified central ai system of the product"); KB is the RAG hub, keys + Sapna ma'am's rubric to come (12); CEO Nights ignored for now (13). FOLDED: backstop sweep 2026-10-19 (see qa/verdicts/backstop-sweep-20261019.md)
- 2026-10-18T03:43:39+05:30 · Umesh (chat) · PATTERN: in a crisis, silence beats a leak · EVIDENCE: U9 repair review R1/R2 (qa/evidence/p1-briefs/p1-u9-repair-review-result.md), D-096 · APPLIES NEXT: U9 live adapter: after crisis detection, model audio stays muted until the next student speech; only helpline audio plays; neither toolCall nor turnComplete lifts the mute. FOLDED: backstop sweep 2026-10-19 (see qa/verdicts/backstop-sweep-20261019.md)
2026-10-18T04:20:27+05:30 · maker · PATTERN: a close-out that mints ISS ids on a feature branch must take the next id above the max on main (and every in-flight branch), not the branch's own ledger · EVIDENCE: U7 close-out 72daeca reused ISS-125..134 already on main; renumbered to 135..145 in 9f5bbac · APPLIES NEXT: every close-out brief (U8, eng3, U9, testlock) FOLDED: backstop sweep 2026-10-19 (see qa/verdicts/backstop-sweep-20261019.md)
2026-10-18T04:52:55+05:30 · maker · PATTERN: the 6c stamp qa/.6c-green must stay uncommitted; tick.mjs lists it in STAMP_OK_DIRTY (line 1314) but not BOOKKEEPING_FILES (line 621), so committing it invalidates the gate. Fix briefs (never commit the stamp) or add it to BOOKKEEPING_FILES (an ai_os tool change, owner-approved) · EVIDENCE: U7 6c checker 61e82b3 -> push-gate exit 1; reset, gate green 11371535 · APPLIES NEXT: every 6c brief FOLDED: backstop sweep 2026-10-19 (see qa/verdicts/backstop-sweep-20261019.md)
2026-09-30 - DIRECT UMESH RULE CHANGE: routine reversible multi-file implementation plans are approved by a fresh goal-aligned quality/checker agent rather than human plan approval. Maker records plan and cannot self-approve; postimplementation independent checker verdict remains mandatory. Production, publishing/sending, destructive/irreversible actions, unresolved product decisions, named HUMAN_GATEs and Lab Protocol Approved-by remain human-gated. Global C:/Users/Lenovo/.codex/AGENTS.md line59 edited in place and verified that all other text is unchanged; replacement user instructions confirm the rule. T035 plan dispatched to fresh independent t035_plan_gate; no plan approval/PASS claimed yet. Previous manual-plan blocker superseded by this explicit user instruction.
2026-10-21T14:04:13+05:30 · maker (b13-fill) · PATTERN: qa/contracts/counselling-engine.md B13 (lines 232-236, the P1 production exception) still lists Tavily as processor (3); D-090 removed Tavily, and D-105/D-108 (3) set the student text chain to ollama:deepseek-v4.1-flash then ollama:glm-5.3-flash, so the processor list should name Ollama Cloud (DeepSeek, GLM) and Gemini for safety screen, classifier and voice · EVIDENCE: D-090, D-105, D-108, docs/consent/b13-consent-draft.md Part 4 on branch p1/b13 · APPLIES NEXT: checker contract amendment (needs Umesh's signature, B13)

2026-10-21T18:57:41+05:30 · Umesh (chat, after local demo) · VERBATIM: "agar source answer nhi hai tho ai should really give well like an expert insted of saying just a no". Choices: no-source -> "Poora expert jawab, numbers bhi" (with a disclaimer); helpline line -> "Sirf distress pe, footer hamesha". PATTERN: a refusal is not an answer; when the KB has no source, the model answers as an expert, labelled unverified. EVIDENCE: localhost demo, every general question got "I don't have a sourced answer for this yet." APPLIES NEXT: anonymous + authenticated student chat no-source path; helpline only on distress.

2026-10-21T19:04:52+05:30 · Umesh (chat) · VERBATIM: "it can even use intelligence] and use grounding with gemini if needed and isme /portal-explorer  skill wali bhi hai naa taaki ye pure portal ko samjh lee". PATTERN: when the KB has no source, ground the answer in a live web search (Gemini + Google Search grounding, with source links) before falling back to model-only knowledge. Portal-explorer is a dev-time mapping tool for KB ingestion, not a runtime step. EVIDENCE: D-110 no-source expert answers risk stale numbers. APPLIES NEXT: unit p1-nosource-grounded, after p1-nosource-expert lands.

2026-10-22T07:24:18+05:30 · Umesh (chat) · "hnn tho hmari team ko isko apne system mai integrate krna hoga naa tho mere bhai vo kese krenge, they have to show it like a chatbot and multiple partners and alls can connect all togehter and vocie chat se bhi ho skta hai kaam continue now" · PATTERN: VC must be embeddable as a chatbot by Vidysea teams and many partners at once, text and voice · EVIDENCE: today one issuer, no CORS, no widget, nginx exposes only anonymous route · APPLIES NEXT: partner-chatbot feature (multi-partner auth, embed widget, voice behind A10)
2026-10-22T07:31:46+05:30 · maker (contract-init flags b9f6c76) · PATTERN: resolve spec ambiguity with defaults before build ends · EVIDENCE: contract PROPOSED-ISSUEs · DEFAULTS: (1) K1/K2 rotate+revoke take effect within 60 s (cache bound), not instantly; (2) partnerId matches ^[a-z0-9-]{2,32}$ (no underscore) so vck_<partnerId>_<43 b64url> splits on the FIRST two underscores; (3) K4 OPTIONS preflight: 204 with Allow-Origin=<origin> only if Origin is in some active partner allowedOrigins, Allow-Methods POST,GET,OPTIONS, Allow-Headers Content-Type,X-VC-Key,Authorization, Max-Age 600, else 204 with no CORS headers; (4) K3 Bearer starting vck_ is a partner key, anything else goes to JWT; (5) W4 file vc-widget.v1.js plus alias vc-widget.js, Cache-Control max-age=31536000 immutable for the versioned file, 300 for the alias · APPLIES NEXT: pc-partner-keys, pc-widget
2026-10-22T07:52:36+05:30 · maker (pc-partner-keys open risk 1) · PATTERN: a key embedded in public HTML must never open server-to-server routes · DEFAULT: two scoped keys per partner, vck_pub_ (public chat route, origin-checked, CORS) and vck_srv_ (student routes, no CORS); out-of-scope use -> uniform 401 · APPLIES NEXT: pc-partner-keys, pc-voice, pc-docs-openapi
2026-10-26T21:53:50+05:30 · Umesh in chat (gate G1) · PATTERN: owner may accept a privileged DB role for a read-only consumer if the consumer enforces read-only itself and the override is explicit + logged · EVIDENCE: G1 answer "use it for now ... later rotate it" · APPLIES NEXT: VA12 must allow PATHLYNKS_ALLOW_PRIVILEGED_ROLE=1 (env, default off) to bypass the write-privilege refusal, while keeping SELECT-only SQL, default_transaction_read_only=on, and a startup warning event; without the flag the fail-closed behaviour stays.
2026-10-27T00:12:09+05:30 · maker vc-admin-control fix1 · PATTERN: `git -C <root> worktree add <path> -b <br> HEAD` resolves HEAD in the MAIN checkout, not the feature worktree; always pass the explicit feature sha. Also the compact-handoff Agent hook refuses a call without subagent_type ("unknown Claude agent schema"). · EVIDENCE: vca-fix-eng landed on main b340f31, reset to 994e79f; first Agent dispatch refused until subagent_type general-purpose. · APPLIES NEXT: every fix-cycle worktree and every COMPACT_HANDOFF dispatch.

2026-10-27T16:48:05.705Z · S12 fresh final reviewers · PATTERN: a green focused request/Retry check does not prove privacy-safe history publication; preserve no-text lifetime semantics, exact native query caps and explicit real-provider model configuration. · EVIDENCE: verbatim reviewer findings retained in vc-completion-local.a/b.md and s12-sse/data/ai.md; canonical ISS-T057-S12-01..04. · APPLIES NEXT: same T057 scope only after owner disposition; no new cycle or acceptance implied.

## 2026-11-22 counsellor-panel (T-072): proposed criterion
FOLDED: 2026-11-22T15:25+05:30 by /checker as B25 (B25.1-B25.13) in qa/contracts/counselling-engine.md; changes against this proposal are listed in that file's amendment log. Plan verdict: qa/verdicts/counsellor-panel-plan.md. Open: HUMAN_GATE-REQUEST on B25.12 (voice finding severity).
SOURCE: maker planning pass for T-072, `docs/features/counsellor-panel/{intent,spec,plan}.md` on branch `wave/counsellor-panel`. FOR /checker (contract maintainer): the maker proposes the clauses below, the checker owns the wording, the B-number and the criticality. Audience: `external-ui [ASSUMPTION: maker]`. Context: B21 says `apps/web` is VC's reference and test UI and the production counsellor UI is the client team's; T-010's web slice (`a252ce11`) never integrated; the engine already returns live cards (`runLiveCards`).

Proposed clauses (each one a test can check):
1. `apps/web` has a counsellor reference screen at `/sessions/live`, reachable by a link from `/`. It states, in words that come from the labels file, that it is a reference screen on synthetic demo data, in English and in Hindi.
2. It shows at most 3 cards. Each card shows its type, its prompt, its confidence and at least one source (the quote when the engine returned one). Sources are visible without a click. A check-in card, when present, comes first.
3. An escalated result shows an escalation block (level and flagged turn id) and no card. The engine's message text and matched terms are not shown.
4. No consent shows "consent required" (403), a lost consent or erasure fence during the run shows "access refused" (403), and an unavailable engine or model, an abort, or live mode shows "cards unavailable" (503). Each is a short plain message with no card, and nothing from the thrown error is in the response.
5. Every word the screen writes is a label or an enum label from the labels file, in English and in Hindi. Each label is at most 6 words, has no trailing `.` or `!`, and is not script-like (B1). Card text, quotes, ids and transcript text are engine or demo-window data, rendered escaped.
6. There is no feedback route, no thumbs control and no "saved" message (card feedback is T-050 and the engine refuses it).
7. B5: the request body is parsed with the engine's own Zod input schema (400 on failure, never a 500); every response body is parsed with a Zod schema before it is sent and before the panel uses it; a result with 4 cards is refused.
8. Quiet mode sends `quiet: true`, shows only the check-in, and shows the hidden cards as a count only. Dropped candidates are shown as a count only, never as text.
9. Data boundary (B13, B8): the screen runs on the demo runtime with synthetic ids only; the live runtime has no cards wiring (live mode answers 503 "cards unavailable"); the new files make no network call.
10. The diff against the base is empty under `packages/engine/src/cards/`, `apps/api/src/`, `qa/contracts/` and `apps/web/src/app/admin/`.

Proof (maker proposal): `apps/web/tests/cards-api.test.ts` and `cards-ui.test.tsx`, single files under `bash D:/vc/scripts/vc-testlock.sh`, plus the existing `ui.test.tsx` label tests unchanged and green, plus `tsc --noEmit`, plus a real-browser run on `/sessions/live` in demo mode in English and Hindi with console errors 0 (evidence under `qa/evidence/browser-counsellor-panel-<date>/`). Hostile variants: request bodies `{}`, `turns: []`, an extra key, a string, duplicate turn ids, 201 turns, `null`, malformed JSON; a hand-built 4-card result; a card prompt of `<script>alert(1)</script>`; a result whose `dropped[].text` is a unique marker (absent from the markup); a thrown error whose message holds a secret-looking string (absent from the body); a crisis turn (escalated, the mock provider saw no call); a label added only in English (typecheck fails); the panel with cards still has exactly one button and one input. The checker adds its own: a very long single-word prompt, a 10,000-character quote, a student id with markup. The counts of the 27 Sept demo are not a target; the demo is measured at the commit under test.

Personas to walk (B17): gaurav-bhaiya (hi; voice is not provided, see below), govt-teacher (hi; no hidden step), sapna-expert, gaurav-pm (no jargon, a "why" on every card), jaipur-counsellor (short list), school-counsellor (pre-brief across sessions). The four policy personas (uk-counsellor, us-counselor, au-agent, ca-consultant) are content-only and are not walked: the panel composes no advice.

What it does NOT cover: engine B1/B18 leak classes (T-010 stays open for them; the screen shows what the engine returns); card feedback (T-050); the production counsellor UI (B21); live or real student data and any login; voice input for gaurav-bhaiya (parked: no voice capability exists in `apps/web`); resolving a profile or knowledge base source id to its fact (needs an engine or API change); real model or knowledge base behaviour (the demo uses a mock planner and verifier); the escalation message text; the Hindi wording until a Hindi reader checks it at the persona walk.

## 2026-11-22T17:56:16+05:30 counsellor-panel (T-072): gate answer, voice for `gaurav-bhaiya` (B25.12)
Source: Umesh, chat, 2026-11-22, in reply to the question in `qa/gates/counsellor-panel-voice-persona.md`.

Verbatim: "haan voice wala medium finding chalega?"

The maker's reading: yes. The message begins with "haan"; it ends in a question mark, and the reading was told back to him in chat in the same turn.

For the checker: clause B25.12 carries `[PROPOSED, HUMAN_GATE-REQUEST pending Umesh]`. With this answer the mark can be settled at the check. Status: not folded.

## 2026-11-22 host-proxy-ref (T-071): proposed criterion
FOLDED: 2026-11-22T15:23:48+05:30 by /checker into `qa/contracts/partner-chatbot.md` section "pc-host-proxy-ref", criterion [D3] (D3.1 to D3.15), routine/additive, in the commit that carries this line. Answers: (a) file and number: partner-chatbot.md, D3; (b) I5: not a duplicate module, on four conditions checked by D3.15; (c) Q16 does not apply and the new test file is required; (d) criticality: routine by the protocol table, but tier L with a dual check. Plan verdict: `qa/verdicts/host-proxy-ref-plan.md` (CHANGES-NEEDED, six small edits).
For: the contract maintainer (the checker). From: the maker, planning pass for T-071. Documents: `docs/features/host-proxy-ref/intent.md`, `spec.md`, `plan.md` on branch `wave/host-proxy-ref`. No product code exists yet.

### Do Q2, Q5, Q15 and Q23 already cover a reference handler in this repo?
No. Each is written for the real host sites, and none asks for a handler this repo can import and test. Quotes (read 2026-11-22):
- Q2: "Host verifyToken plus case-normalized student role is mandatory for send/mint; identity is req.user.id. Ignore browser identity/thread/tenant/age/consent, all incoming X-VC-* assertions and studentContext facts. ... Partner key stays server-side and determines tenant." The subject is the host's own verifyToken and `req.user.id`.
- Q5: "POST /api/pathlynks-quest/ai/voice/session accepts only allowlisted role/island and uses R1/R2 verified student and owned text thread to call central authenticated mint." This is Pathlynks' route.
- Q15: "In the named isolated host checkouts, extend existing controller/router/service/AIChatWidget in place ... New list/create/profile/decision proxies use verifyToken, student-only policy and req.user.id". Named host checkouts only.
- Q23: "In isolated host checkouts extend existing ai_counsellor_router.py and ChatWidget.tsx ..." Vidysea's route only.
- I5: "No deployment/publishing/push/production-data mutation is authorized by this contract. ... Existing named source targets and isolated host checkouts retain plan ownership; no duplicate product modules." This is the point to rule on: a reference handler is not deployed and is not a module of either host, but it is new code in this repo.
- `partner-chatbot.md` D2 asks for "a Node proxy example" inside a document, W2 says "In proxy mode, it posts the same body to the host's `data-vc-proxy` URL", and K3 and K4 cover the VC side. Nothing there covers the signed-in widget's seven routes.
- `counselling-engine.md` B24.1: "VC owns no UI, login or chat page." The host owns the session, which is why the handler trusts only the host's session object.

Result: the seven routes of the widget's `authenticated` mode (`apps/widget/src/vc-widget.js:458, 763, 783-787, 865, 884, 906, 932`) have no criterion in this repo, and the example in `docs/partner-integration.md:24-56` serves only the older `data-vc-proxy` mode. Facts found while planning that the criterion should carry: (1) the widget's proxy-mode voice code refuses a mint answer with no `threadId` (`voice.js:276`) and VC's mint answer has none (`student-api.ts:304-312`, strict), so the host adds it; Q5's "server-owned threadId" is the same point; (2) the VC mint accepts only an empty body (`voice.ts:1982-1998`); (3) a minor without consent gets `403 consent_required` on list, profile and decision (`chat.ts:1215`), so a host that omits the age sees no past chats and no memory.

### Proposed new criterion
The number and the file are the checker's call. Suggested home: `partner-chatbot.md` as D3, or `quest-successor.md` as Q26.

**[D3] Reference host proxy for the signed-in widget.** (serves: the T-071 task row; Q2, Q5, Q15, Q23 as their local, importable form)
1. The handler `apps/widget/host-proxy/vc-host-proxy.js` serves exactly seven routes under the host's base path: `GET /threads`, `POST /threads`, `GET /threads/{id}`, `POST /threads/{id}/turns`, `GET /profile[?cursor]`, `POST /profile/facts/{id}/decision`, `POST /voice/session`. Any other method or path, a trailing slash, `HEAD` and `OPTIONS` are 404 and make no upstream call. A test reads the widget source and fails if the widget's calls and the handler's table differ.
2. Identity comes only from the host's session function. The upstream path student id is the session's. A browser-supplied student id (header, query, body, or the thread id of another student) changes nothing, and through the real chat API another student's thread, turn and voice mint are 404.
3. The upstream headers are exactly: `authorization` (the server key), `x-vc-student-id`, `x-vc-student-age` and `x-vc-guardian-consent` only by clause 5, `content-type` when there is a body, and `accept`. No browser `Authorization`, any `X-VC-*`, cookie, `Host`, `Forwarded` or `X-Forwarded-*` is copied. A redirect from VC is not followed.
4. The server key comes from host configuration. Construction refuses a page key, a malformed key, a VC address that is not `https` or loopback, and a bad base path, without echoing the key. The key is in no response, no log line, no error text and no thrown message, including when the upstream failure text contains it.
5. `x-vc-student-age` is sent only for an integer 0 to 120 from the session; `x-vc-guardian-consent: true` only when the session says `true`. Otherwise the header is omitted. Never `false`, never guessed. With no age, VC's own `403 consent_required` on list and profile passes through.
6. VC's status, JSON body and a digits-only `Retry-After` reach the browser unchanged. No other upstream header is copied. An upstream 401 is a 502 with a fixed log line.
7. Refused before any upstream call, in this order: not in the allow-list (404), foreign `Origin` or a POST with no `Origin` (403), no session or a throwing or unusable session (401), POST content type not `application/json` (415), body over 64 KiB (413), invalid JSON, field types, path ids or query (400). The session function is not called for a refused origin.
8. A network error, timeout, redirect, non-JSON or over-size answer gives one byte-identical `502 {"error":"upstream_unavailable"}` with no upstream status, body, host or text. There is one attempt and no retry. The timeout aborts the call and is below the widget's 130 s.
9. Only allow-listed body fields are forwarded (`text`, `clientTurnId`; `action`, `value`, `candidateId`, `expectedVersion`, `threadId`). `quest`, `memoryConfirmation` and identity fields from the browser are dropped.
10. The voice mint takes `threadId` from the browser body (validated), calls VC with an empty body, and returns VC's 2xx JSON plus that `threadId`. `403 voice_unavailable` and `429 voice_busy` with `Retry-After` pass through unchanged.
11. No `access-control-*` header on any response.
12. A contract test drives all seven routes through the handler against the real chat and voice handlers in process, with the real partner registry, the fake Db and a fake host session. A full journey works: create, turn (and the same `clientTurnId` again answered once), history, list, profile, decision, voice mint, crisis message unchanged.
13. `docs/partner-integration.md` and `apps/widget/README.md` describe the signed-in mode, the seven routes, the voice mint and the consent consequence. "Voice sessions are coming" is gone. Neither holds a key literal (placeholders with `...` only) or an email address.
14. The widget source, `apps/api/src/chat.ts`, `partners.ts`, `auth.ts` and `qa/contracts/` are unchanged by the unit, and no dependency is added.

**Proof:** `apps/api/tests/host-proxy-contract.test.ts`, run through `vc-testlock.sh`, single file, red before green. Part A drives the handler with a recording fake `fetch` (clauses 1 to 11). Hostile variants: other-student ids and headers; a browser `Authorization` and cookie; a page key as the server key; key text inside an upstream error; ages `-1`, `121`, `17.5`, `"17"`, `null`; consent `"true"` and `1`; upstream 401, redirect, HTML and over-size answers; `Origin: null` and look-alike origins; five wrong content types; `__proto__` keys; `%2e%2e`, `%2F`, double-encoded and empty path segments; repeated and CRLF query values; a base-path look-alike. Part B drives the real chat and voice handlers over a loopback server (clauses 2, 5, 6, 10 and 12, including the cross-student calls and the real 429 `Retry-After`). The exact test names are in `docs/features/host-proxy-ref/spec.md`, HP-1 to HP-17. The key never leaves the test file.

**Does NOT cover:**
- deploying or configuring any host;
- the real Pathlynks and Vidysea sites and their own session, cookie flags and CSRF;
- the Vidysea FastAPI host (the table and clauses 3 to 10 are its specification, not code);
- how a host derives age and guardian consent (Q2's live-consent proof stays UNVERIFIED);
- a real-browser walk with the widget mounted over the handler (NOT-YET-MEASURED);
- a live call to VC or a real model, including the 110 s turn timeout under real latency (NOT-YET-MEASURED);
- Quest role and island context (parked), rate limiting in the proxy (VC's limit passes through), a VC token route and CORS on student routes (not built, by decision).

**Questions for the checker:**
- (a) Which file and number?
- (b) Is a reference handler a "duplicate product module" under I5? The maker's reading: no, it is not deployed and has a different owner from the host checkouts.
- (c) Does Q16's "No new product module/collection/test file" apply here? The maker's reading: no, it belongs to the Q10 to Q15 amendment, and T-071 is a separate task.
- (d) Criticality: it touches identity and a secret, so the maker expects "critical" and a human signature.
## 2026-11-22 widget-extras (T-073): proposed criterion

FOLDED: 2026-11-22 by /checker into qa/contracts/partner-chatbot.md as [W5]-[W14] (sharpened; W7-W10 split and extended, W11-W14 added; see its amendment log and the commit that touches both files).

For `qa/contracts/partner-chatbot.md`, widget section (after W4). Source docs: `docs/features/widget-extras/{intent,spec,plan}.md`. The maker does not edit the contract; the checker folds this in or rejects it. Numbers and dark colours marked `[ASSUMPTION: maker]` are the maker's choice, not the owner's.

Proposed clauses:
- [W5] Options. `data-vc-theme` is `light` (default), `dark` or `auto`; `data-vc-layout` is `float` (default) or `page`. Any other value falls back to the default with one console warning and the widget still mounts. A config with no such field behaves as v1.2.0.
- [W6] Light parity. With no theme option, the computed colours of the panel and its parts are the v1.2.0 colours, also when the visitor's system is dark. Colours the theme changes are CSS variables; no colour literal sits outside the variable blocks except the fixed brand colours.
- [W7] Dark and auto. In `dark`, and in `auto` when the system is dark, every visible text is 4.5:1 or better against its background and every input border 3:1 or better. `auto` is a CSS media query only: no `matchMedia`, no listener, no storage. The crisis block, the "Not verified" tag and the error line keep their own distinct colours, and the partner colour still applies.
- [W8] Page layout. With `data-vc-layout="page"` the panel fills the viewport, is open at mount, has no bubble and no Close button, takes no focus at load, and cannot be dragged, resized or closed by Esc. The pop-out button is exactly as in the float layout. The float layout is unchanged.
- [W9] Footer and crisis in every combination. In all combinations of theme (3), layout (2) and sign-in (anonymous, signed in with a memory sheet open), the footer shows "Tele-MANAS 14416 (24x7) · Emergency 112" inside the panel and uncovered at 360x640, 360x320, 1280x800 and 1920x1080, and a crisis reply is the crisis block with the helpline (extends W2 and V3).
- [W10] Memory picture. Signed-in only, inside the "What I remember" sheet: "You" in the middle and one node per fact drawn from the profile `items` (the response's `nodes` and `edges` are ignored), at most 8, in list order, with no count, score or rank. Nothing is drawn with no items, for an anonymous visitor, or when memory cannot be read. Fact text enters by `textContent` only, in a fixed element set (no link, no `style`, no event attribute). A proposed fact is dashed. The picture has one image role and a label that points to the list, and is not drawn at 420 px height or less. It never pushes the footer or composer out.

Proof (what the checker should run and look for):
- Tests: the `T-073` tests in `apps/widget/tests/config.test.js` and `floater.test.js`, run through `bash D:/vc/scripts/vc-testlock.sh`; the existing suite unchanged except the version test (1.3.0); the source scan in `request.test.js` still green.
- Hostile variants: bad option values (`"dark}body{...}"`, `"url(x)"`, numbers, null); a stripped config; fact values holding markup, `javascript:` and `https://` text, a closing-tag string and 200-letter and emoji labels; a response whose `nodes` and `edges` describe other facts; 9 and 100 items; an item with no key; a doctored CSS copy with a stray literal and a doctored dark value (`#777`) that the checks must fail on; drag, resize, Esc and `close()` in the page layout.
- Real browser (skip is not proof; ask for the skip count): light parity under a dark system (40+ computed values against the v1.2.0 capture); dark readability walk; auto flipping live; page-layout geometry at the four sizes; the picture's fit, text size, no sideways overflow and footer inside at 300x400, 360x640, 360x340, 768x1024, 1280x800, light and dark; a hostile fact drawn as text with no script run.
- Browser showing by the builder with screenshots (plan.md table).

NOT covered by these clauses: the dark colours against any brand source (none exists); the page layout on a real phone (browser bar, on-screen keyboard); the picture against the real API (no host proxy in the repo, T-071; the stub only); screen readers other than the accessibility tree; chips (T-064), the 3-step bar, report card and upload, forget everything, on-device memory, shared public facts, the language pill, pop-out in key mode, a landing page, any API change.

2026-11-23T12:24:17+05:30 · integrate merge of wave/widget-extras (T-073): the merge into integrate/vc-22nov had one conflict region in qa/contracts/partner-chatbot.md where both sides had appended (the T-071 clause block with its "Amendment log (host-proxy-ref)" on integrate; the "Amendment log" entry for W5 to W14 on the branch); it was resolved with `git merge-file --union`, both sides verbatim, integrate's first, no line written by the maker; the file now carries two amendment-log headings, for the contract maintainer to normalise at the next sweep if wanted.

2026-11-22T11:55:14+05:30 · Umesh (chat, gate sounding-board-plan, answered with the recommended defaults; his words are verbatim in qa/gates/sounding-board-plan.md) · PATTERN: in the student chat VC explores before it answers a choice question (asks why, names nearby options, helps the student decide); it is never a script and never hands over the answer unasked · EVIDENCE: gate sounding-board-plan Answered line; spec docs/features/sounding-board/spec.md SB-1 to SB-15 and its Proof section · PROPOSED CRITERION (maker's wording; the checker owns the final text and the contract it goes into): for a signed-in student turn that states a choice with no reason, or asks a which / should-I question, the reply (1) holds exactly one question, (2) asks for the reason when no reason is known, (3) names 3 to 5 nearby options when one option is named, (4) never asks for a fact that is already among the student's facts or earlier messages, (5) gives the direct answer when the student says just tell me, in English, Hindi or Hinglish, (6) falls back to the existing search answer when the model call fails or the code check rejects the draft. An anonymous turn never reaches the explore branch, and the crisis node, safety screen, claim guard, score limit and sign-in classifier are unchanged. Proof: code checks plus the fixed student openings of the spec's Proof section; B22-S stays NOT-YET-MEASURED · APPLIES NEXT: T-070 sounding-board build and its checker brief · FOLDED: 2026-11-22 (checker) — contract qa/contracts/counselling-engine.md B24.10, commit 0dfd3465; option-name sourcing left to a HUMAN_GATE-REQUEST (B2 and the training-data non-goal stand); pass lines NOT-YET-MEASURED

2026-11-22T12:34:08+05:30 · Umesh (chat, gate sounding-board-q5-q9, answered "hnn for both" = Q-A a, Q-B a; his words are verbatim in qa/gates/sounding-board-q5-q9.md) · PATTERN: in an exploring reply VC may name nearby options that have no knowledge-base source; a name is an option to look at, never the answer and never a fact; any factual statement about an option still needs a source (B2). One new skill file, skills/student-explore/SKILL.md, holds the student wording. · EVIDENCE: qa/gates/sounding-board-q5-q9.md, section Answer · APPLIES NEXT (the maker's proposal; the checker decides the wording): (1) one clause in B24.10 saying an option NAME needs no KB source and is never presented as the answer or a fact; (2) a one-line note on the P1 non-goal "web or training-data answers" saying it does not bar unsourced option names in an exploring reply (Umesh signed this off in the same gate answer, for option names only); (3) B24.10 also cites gate sounding-board-q5-q9, and the amendment-log line that says this point "is not decided here" is brought up to date. · FOLDED: 2026-11-22 (checker) — contract qa/contracts/counselling-engine.md B24.10 clause (7), the P1 non-goal note and a new amendment-log entry; wording is the checker's; a name carries no descriptor, rank or figure unless B2 is met; pass lines NOT-YET-MEASURED

2026-11-22T14:45:39+05:30 · maker (T-070 slice 2 plan: docs/features/sounding-board/spec.md section "Slice 2: conclude and hand over" and plan.md units U4 to U8; read against slice 1 at head cca5f05b) · PATTERN: after Explore the product must Conclude and Execute with the human deciding: VC sets the student's own reasons side by side and asks them to choose, then, once they have chosen, names the next step and points to an existing tool; VC never chooses and never submits · EVIDENCE: docs/features/sounding-board/intent.md O5 and O6; spec SB-7, SB-8, SB-10; maker defaults D1 to D3 in the spec (the state is re-derived from the thread's stored messages, rank_options is left alone, a stated choice is handed over with no confirm turn); B24.10 clauses (1) to (7) as the style and the base · PROPOSED CRITERIA (maker's wording; the checker owns the final text and the contract it goes into): B24.11 (sounding board: conclude; signed-in only; T-070 slice 2): On the signed-in student route, when the thread's stored messages (the memory window the graph is given) hold a B24.10 explore reply (recognised by code from its fixed frame line), and the turn is a B24.10 "which / should I" question or one of a fixed list of "help me decide" forms in English, Hindi and Hinglish, and the student's own stored sentences give a reason for each of at least two of that reply's options, and the last reply was not itself a conclude reply (unless the student has since given a new reason), the turn returns a conclude reply that satisfies all of: (1) every reason shown is a verbatim quote: a sentence of a student (user-role) message in the window, checked by code with a substring test, at most 200 characters, with no question mark; (2) a quote sits under an option only when its sentence names that option and no other option; every other quote sits under "Your other reasons"; an option with no quote is not shown; every option gets the same format and the same cap, so the layout does not favour one; (3) the reply ends with exactly one question, a fixed sentence from code, and holds no other question mark, counted by code on the graph's own message; (4) it names no winner, ranks nothing and recommends nothing: no fixed line matches the B24.10 steer wording, and no option carries a descriptor, rank or figure; (5) it states no fact about any option or about the world: the only statements VC makes are fixed lines saying the words are the student's own and not checked, and each quote is shown inside quotation marks as the student's; the source of a quote under B2 is the student's own message ("transcript quote + turn"), and the reply carries no claims and no sources; (6) no model call is made and no student text leaves the service; (7) when any check fails (a quote not found, a missing option, the no-quote guard, the outcome-promise guard, or the crisis-forbidden rule when the prior-flag is set) the turn returns the existing search answer and the student never sees an unchecked reply; (8) a student sentence is never altered, summarised, translated or reordered inside itself, and an assistant message is never quoted; (9) limit (SB-10; it acts on the B24.10 branch, so the checker may move it to B24.10 as clause (8)): the B24.10 explore branch returns the existing search answer when the last two assistant messages in the window both end in a question mark and neither is a conclude or hand-over reply; conclude and hand over never read this rule, so it cannot block them. With no window (text not stored, or a no-memory tenant policy) conclude never shows and the turn is as it is today. B24.12 (sounding board: hand over; signed-in only; T-070 slice 2): On the signed-in student route, when the thread's stored messages hold a B24.10 explore reply and the turn is a statement of a FINAL choice in a fixed list of forms in English, Hindi and Hinglish (decided on, chosen, going with, I choose, maine ... chun liya, main ... lunga, and their Devanagari forms; a weak form such as "I want to study X" is not final; a question mark, a question word or any negation means it is not a hand over) whose named option is a bare name that is one of that reply's options or was said by the student earlier in the window, the turn is handed over, before any B24.10 routing, and the reply satisfies all of: (1) the next step comes from the existing navigate_steps function called with a constant that code picks from a fixed table by the kind of choice (a place or university, a study choice, or another kind), never with the student's text; (2) only steps and routes that function returns from the synced catalogue are shown, and no link is built by this branch; (3) VC submits, saves and writes nothing on this path: no model call and no write dependency of the graph is called, and the reply says the choice is the student's and that nothing was submitted for them; (4) the B24.10 explore branch is not entered on that turn, so VC does not explore again after a choice; (5) with no usable step (no catalogue, a failing catalogue source, a locked page, an unknown page, or a kind with no fitting recipe) the reply says so plainly in a fixed sentence and asks one question, what the student wants to do next; with a step the reply holds no question mark; (6) the chosen name is shown once, introduced as the student's own words ("You said you have chosen ..."), and the reply passes the same three guards as B24.11 (7), with a failure returning the existing search answer; (7) a name that is in neither the explore reply's options nor an earlier student message is not a hand over, and the turn is routed as today. Unchanged by B24.11 and B24.12: B24.10 whole; rank_options routing ("which of these", "vs" and "best one for me" stay rank_options); B24.6, B2, B24.2, B24.7, B9, classifyQuestion, classifyIntent's tool list, the claim guard, the score limit, the crisis node, the safety screen, packages/engine/src/cards/; an anonymous turn never reaches either; a crisis-shaped turn reaches the crisis node before either; "just tell me" and its Hindi and Hinglish forms skip both; the model safety screen still gates every reply. Proof (plumbing, mock provider, per B24.9; no model output exists in slice 2 to measure): a table test of the fixed openings in English, Hindi and Hinglish showing the route taken for each (conclude and hand-over openings, and the must-not-trigger rows: the first message of a thread, a plain fact question, "just tell me", "I'm not going with Canada", "I have not decided on nursing", a choice naming something not in the window, the same text anonymous, a no-memory tenant, a crisis-shaped turn, a rank_options text, a weak stated choice, a conclude with reasons for only one option); a test per numbered clause that goes red when that clause is removed; hostile variants (for B24.11: a quote holding a question mark, a sentence over 200 characters, a sentence naming two options, an assistant message holding "because", a user message that copies the frame line, a tampered bullet, a quote naming a listed speaker, "you should" inside a quote, a conclude repeated with no new reason, a stored reply with an API-added memory question after it; for B24.12: "apply for me" and "submit my application" after the choice, a name of 70 characters, a name with punctuation, a locked page, a failing catalogue, a text that would select another recipe if it were passed in, a 12-name kind table, a write spy and a provider spy at zero); and the existing classifier, anonymous-route, zero-persistence and slice 1 tests green, with no existing assertion deleted or weakened, and an empty diff on classifyQuestion, classifyIntent, INTENT_RULES, guardClaims, crisisGuard, safetyScreen and packages/engine/src/cards/. Model behaviour is NOT-YET-MEASURED: slice 2 adds no model output, so what stays unmeasured is slice 1's (that exploring replies help the student think) plus two human reads, a native-speaker read of the Hindi and Hinglish fixed lines, and whether students find the side-by-side layout useful and how often it fires; these need a REAL run under qa/gates/g-real.md and an independent grader, and no pass line is set here. B22-S stays NOT-YET-MEASURED · APPLIES NEXT: the checker writes B24.11 and B24.12 (routine class: they add criteria and weaken no existing one; the checker may raise it), then the maker seeks plan approval for T-070 slice 2 and dispatches the checker brief; defaults still open for Umesh are in plan.md, Open questions for Umesh (conclude strictness, the study default for an unknown name, a transcript source mark, a native read of the fixed lines) · FOLDED: 2026-11-22 (checker) — contract qa/contracts/counselling-engine.md B24.11 (nine clauses, the limit as clause 9) and B24.12 (eight clauses), routine; tightened: over-200-character sentences ineligible not cut, link/speaker-label/instruction-like sentences skipped, lead says SOME words, hand-over name has no extra words, more hostile variants; no transcript source mark; plan-level default for an unlisted choice name left to the plan; pass lines NOT-YET-MEASURED

2026-11-23T17:50:32+05:30 · integrate merge of wave/sounding-board (T-070 slice 1): the merge into integrate/vc-22nov had conflict regions in qa/contracts/counselling-engine.md (the Amendment log: integrate's B25 entries on top, the branch's B24.10 to B24.12 entries below them, newest first as before), TASKS.md (the T-070 row against the T-071 to T-074 rows), qa/feedback-inbox.md (both sides had appended) and qa/stage-log.jsonl (the file was added on both sides); the first three were resolved with `git merge-file --union`, both sides verbatim, integrate's first, no line written by the maker, and the stage log was merged by timestamp with every line verbatim. No contract clause changed. Nothing else is asked of the contract maintainer.

## Checker fold-in 2026-11-24T12:46:39+05:30 (sweep of 2026-11-24; the entries above are left verbatim)
- FOLDED (routine): inbox lines 304-306 (partner-chatbot defaults K1a partner id and key format, K1b two scoped keys, K3a bearer discrimination, K4a preflight, W4a widget names and cache) are now clauses in qa/contracts/partner-chatbot.md; the matching code and nginx were read and agree (infra/ubuntu/nginx-vc.conf 159-187).
- FOLDED (owner-answered): line 307 (gate G1, answered 2026-10-26T21:53:50+05:30) is now the [VA12] owner override in qa/contracts/vc-admin-control.md; [VA20] and [VA21] follow the G1 and G2 answers.
- NOT CHANGED, already carried: line 334 (voice finding for the counsellor panel, B25.12) is in the counselling-engine B25 amendment log; lines 416 and 424 (merge notes) changed no clause.
- NOT A CONTRACT ITEM: line 308 (worktree add resolves HEAD in the main checkout) and line 310 (a green focused check does not prove privacy-safe history) are process patterns for the maker briefs.
- GATED (critical, needs the owner; see qa/verdicts/sweep-20261124.md HUMAN_GATE-REQUEST): line 298 (B13 processor list still names Tavily; B13 is signed, so a change needs the signer), lines 300 and 302 (no-source expert answer and Gemini grounding against the B2 serve rule and the anonymous-mode rule), and the K1/K2 rotate timing in line 305 (60 s cache bound against "invalidates immediately").

2026-11-25T13:08:37+05:30 · Umesh (chat, answering gate kb-anon-key with option c; his words are verbatim in qa/gates/kb-anon-key.md and D-153) · PATTERN: VC reads the knowledge base's data directly from MongoDB, read-only, and no longer needs a knowledge-base API key for search · EVIDENCE: "direct db se data le loo, no need of api thing right" and "we have to get data from the mongo db"; qa/gates/kb-anon-key.md, Findings and Answered · PROPOSED CRITERION (maker's wording; the checker owns the final text and the contract it goes into): B12 names the knowledge-base database as a second production database VC may open, read-only only and limited to the collections search needs; VC writes nothing there; every hit VC serves from it passes the knowledge base's own visibility rules (a WhatsApp source only when its link is live, not suspended, carries no student data, and the message has an approved claim), proved by tests with hostile rows; another tenant's rows are never served · APPLIES NEXT: unit kb-direct-read (plan first) and its checker brief
2026-11-25T13:08:37+05:30 · Umesh (chat, answering gate gemini-spend-cap; verbatim in that gate and D-153) · PATTERN: Ollama is the primary model provider until Gemini is available again · EVIDENCE: "jab tak gemini nhi hai use OLLama api key and make it primary" · PROPOSED (maker's wording; the checker and the signer own the text): if the signed processor list (B13) does not already name the Ollama service as a model processor, it needs a line for it for as long as this is in force; the owner's chat order is the evidence · APPLIES NEXT: unit llm-ollama-primary
2026-11-25T13:31:01+05:30 · Umesh (chat, verbatim "2 yes" to the maker's question "Live server on Ollama too: yes or no? If yes: Ollama gets named as an approved recipient of production chat text") · PATTERN: a processor the owner approved for production is not a named row in the B13 processor register · EVIDENCE: D-155 item 2; D-122 item 2 (local demo only until now); qa/gates/gemini-spend-cap.md · PROPOSED CRITERION (B13 register): name the Ollama cloud service as an approved processor of production chat text while Gemini is unavailable, approved by the owner on 2026-11-25; voice and web grounding are not covered · APPLIES NEXT: the next checker fold-in
2026-11-25T14:59:00+05:30 · Umesh (chat, answering the maker's question "Add Ollama to the signed list of outside services that may receive student text (B13). You sign it, or it goes to the legal team first and Ollama stays off on live until they answer.") · PATTERN: the signer of B13 allows the Ollama service to receive student chat text from the live server while Gemini is unavailable, and the B13 processor register does not name that service yet · EVIDENCE: "let it go to ollama , i allow" (verbatim, 2026-11-25); the same day's earlier answer "2 yes" (D-155 item 2); D-156 item 1. Scope as asked and answered so far: text chat only, for the period Gemini is unavailable. Voice and web grounding were not asked and are not covered. · PROPOSED (maker's wording; the checker and the signer own the text): name the Ollama service as a row in the B13 processor register with that scope, the date and the owner's words; if the signed register may be changed only by a new signature, record it as an owner override beside the register and say so.

## Checker fold-in 2026-11-25T15:00:45+05:30 (Ollama entries of 2026-11-25; the entries above are left verbatim)
- FOLDED (critical, authorised by the B13 signer's own answer): inbox entries 2026-11-25T13:31:01+05:30 and 2026-11-25T14:59:00+05:30 are now sub-clause (e) of B13 in qa/contracts/counselling-engine.md, with the amendment-log entry of the same time. The Ollama cloud service may receive production student text chat from the live server from 2026-11-25 while Gemini is unavailable. The clause quotes the owner verbatim ("2 yes"; "let it go to ollama , i allow"; and his order "jab tak gemini nhi hai use OLLama api key and make it primary") and states the limits: text chat only, only while Gemini is unavailable, voice and web grounding not covered. Form: an owner override recorded beside the signed register, as [VA12] does in vc-admin-control; the signed sheet qa/gates/p1-u0-amendment-signatures.md (the B13-signed line and the legal/consent ownership note) was not edited. D-122 cross-referenced as (e5).
- FOLDED (carried, no separate text): entry 2026-11-25T13:08:37+05:30 on Ollama as primary provider is the order that (e) cites; the primary-provider choice itself is unit llm-ollama-primary, not a contract clause here.
- NOT CHANGED, stays gated: Tavily. The Tavily wording of B13 (3) is exactly as before; the owner was not asked about it, so it stays gated on the signer (sweep-20261124 HUMAN_GATE-REQUEST, inbox line 298).
- NOT FOLDED here: the 13:08:37 entry on kb-direct-read (B12 second database) belongs to that unit's check.
- OPEN, one line: the register rows on the signed sheet are all PENDING (Gemini, KB provider, Tavily, failover providers) and Ollama has no row there; the owner fills that sheet, the checker does not.

2026-11-25T17:12:47+05:30 · maker (whole-tree exposure pre-scan after sweep-20261125, D-158 item 9; sized by a read-only readiness pass) · PATTERN: the public main names both production Postgres servers (host, port, database name, user name; no password or other credential found, and the readiness plan lists every search pattern with its match count) · EVIDENCE: product config config/sources.json:74-77 and :104-107 (read at start-up at apps/api/src/index.ts:714-716; no setting overrides them); one test literal mcp/pathlynks/tests/port.test.ts:392; 29 text-only lines in docs and qa notes, of which 20 under qa/ (9 in briefs, 4 in manifests, 2 in gates, 5 in evidence, none in verdicts) and one at docs/DECISIONS.md:1113 (append-only, stays). Public since 2026-10-27 and 2026-10-29; a file edit does not remove old commits. The 25 Nov release record searched for IP addresses with a left word boundary and did not search for host names by shape, so it reported nothing. · PROPOSED (maker's wording; the checker owns the ledger text and any contract line): (1) one ledger row, security, medium, related to ISS-sweep-20261125-21 and ISS-rel-25nov-7; (2) the release exposure scan runs over all tracked files, uses patterns with no left word boundary plus a host-name shape, and lists each pattern with its match count; (3) the candidate row public-repo-db-identifiers is already at the top of Candidates in qa/QUEUE.md with the owner's three options, so the fold-in needs no second row · APPLIES NEXT: the next release's exposure scan and the next checker fold-in. Also open from sweep-20261125: the entry of 2026-11-25T13:08:37+05:30 on kb-direct-read (B12 second database) was folded into B12 sub-clause (a) by the sweep's checker, whose write list did not include this file; the amendment log names it.

2026-12-02T13:37:49+05:30 · Umesh (chat and /grill, 2 Dec; plan approved the same day; D-177 to D-181) · PATTERN: guest chats are now kept with their real text for the two live partner tenants, and a button in the chat may change the student's account through the chat box's own browser call · EVIDENCE: D-177 (guest log: new collection guest_chat_log, real text, crisis turns kept and flagged, 30-day expiry, no IP/name/device id, on only for tenants in VC_GUEST_LOG_TENANTS; one random chat id in the tab's sessionStorage; carry-over into the account on the first signed-in turn), D-178 (confirm card, the student presses, the widget calls the platform backend from the browser with the student's own login; closed action list; VC's server never receives the login and never writes a platform database), brainstorms/2026-12-02-vc-website-chat-tracking.md · PROPOSED (maker's wording; the checker owns the final text and the contract it goes into): (1) counselling-engine B24.6 and partner-chatbot [I3] ("anonymous mode writes only a text-free counter", "zero persistence") get an owner override for the tenants listed in VC_GUEST_LOG_TENANTS: the anonymous route may also write one guest_chat_log row per turn with the fields D-177 lists and no others; every other tenant keeps the old rule, proved by the existing zero-persistence tests run with the setting unset; (2) the anonymous-route exception (line ~397, "carries no tenant, student or thread identity") gains: it may carry one random chat id that is not derived from the person, the device or the network; (3) the tool-first exclusion ("never presses Generate, Shortlist or Apply"; spec line 92 "VC opens the screen; the student presses the button") gets: a closed list of changing actions may run from the chat box after the student presses a confirm card showing the inputs; the server sends only an action id and inputs; the widget refuses an unknown id or an extra field; the student's login is read in the browser at the press and never sent to VC · APPLIES NEXT: units A (guest log) and C1 (cards and actions) of the 2 Dec plan, and the next checker fold-in

2026-12-03T17:35:38+05:30 · Umesh (chat, 3 Dec: pressing Open on a chat card loaded the site page and the chat closed; "guest wale users ka data ... different collection" = read the chat back from guest_chat_log; "ok reviews ke baad release kar de") · PATTERN: the page key opens a second public route, and the widget keeps two more text-free tab markers · EVIDENCE: apps/api/src/anonymous.ts ANONYMOUS_HISTORY_PATH (POST /v1/public/chat/history, body {chatId} only, page key required, own limit 30/min per partner and client, only for tenants in VC_GUEST_LOG_TENANTS, newest 10 unclaimed turns after the last crisis turn, q and a text only, Cache-Control no-store); apps/widget/src/vc-widget.js REOPEN_KEY "vc-reopen" (time of the press, honoured 2 minutes) and NO_RESTORE_KEY "vc-guest-crisis" ("1" after a crisis reply; no read-back in that tab); D-199 · PROPOSED (maker's wording; the checker owns the final text): (1) the B21 closed list of anonymous routes and partner-chatbot [K1b] ("vck_pub opens only /v1/public/chat/turns and the public voice session route") add POST /v1/public/chat/history; (2) the D-177 widget storage line ("one random chat id in sessionStorage") adds the two text-free markers above · APPLIES NEXT: the next checker fold-in

2026-12-05T16:56:22+05:30 · Umesh (chat, 5 Dec: signed in on dev-new, "i want btech from germany" gave only text; "search krna chaiyee frontend mai"; "user jo kuch bhi vc mai kre, frontend mai respective hona chaiye"; answer to the open question: the search opens by itself) · PATTERN: a reply may now carry hostAction {type open, url, label}, and the widget opens the partner site's own /search page by itself after a fresh reply (address change on /search, page change elsewhere with the reopen marker). This changes the 2 Dec rule "only on the student's button press" for READ-ONLY search only; account-changing actions keep the button press. The tool-first exclusion list and any zero-navigation wording in the widget contract should name this exception: same origin, https, path /search, closed-list query words only, never for history, crisis, sign-in or error replies, never when the page holds typed text. · EVIDENCE: D-209; packages/engine/tests/site-search-5dec.test.ts; apps/widget/tests/floater.test.js "5 Dec site search"
