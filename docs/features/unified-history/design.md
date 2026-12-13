# VC unified history: one student across PathLynks and Vidysea (design, for approval)

Status: DRAFT r2, 2 Dec 2026. Revised the same day with Umesh's decisions (relayed from the PathLynks session). Before any build
it needs the Approver's yes on this text. It changes the identity seam (H8, tenant scoping), so it needs:
- a DECISIONS entry;
- an ARCHITECTURE update through an approved checkpoint;
- two blind reviews.

Direction (Umesh, 2 Dec):
- VC is one experience. A student uses both platforms, and one chat answers about either, with one shared history.
- VC owns its own id per student, the **VC person id**. Each platform's id maps to it.
- Two platform ids join only on proof. The proof is the **existing Vidysea → PathLynks SSO mapping**, never an email or phone match.
- No over-engineering: VC just keeps the history in the chatbot.
- Students first; parents and counsellors later.

## Decisions taken (Umesh, 2 Dec)
1. **Consent is not VC's concern.** VC presents what the platform gives that student, in one place:
   - What the platform shows the student, VC may show.
   - What the platform withholds is not there.
   - VC adds no consent gate of its own, and linking has no consent rule.
   - The PathLynks host-side D-093 gate (vcEligibleStudent → consent_required → guest fallback) will be removed on the PathLynks side.
   - **Guard kept:** VC reads only what the platform itself shows that student. If VC reads platform data directly (the read-only DB user), it applies the same platform rules. For example, it shows no combined report the platform hasn't released.
2. **Unlink:** threads are not copied.
3. **Erasure goes by platform.** Deleting from one platform deletes the turns and facts whose `sourceTenant` is that platform, not the whole person.
4. **Login is already shared.** It works like this:
   - Vidysea "Switch to Career Guidance" goes to PathLynks `/vidysea-sso`, with the token in the URL fragment.
   - PathLynks `POST /api/auth/consume-vidysea-sso` logs in or provisions the matching PathLynks student.
   - VC links the two ids from that mapping.
   - No `/vc-link` page, no nonce and no link token are built.

## 1. How it fits today's code (the key choice)

Today every signed-in read and write goes through `tenantScopedDb(db, tenantId)` (packages/db/src/tenant.ts). That
isolation stays a security property.

The wrapper stays unchanged, and **what the chat is scoped by** changes:
- The verified token still gives `(tenantId, studentId)`, for example `(pathlynks-preprod, 123)`.
- A new step, `resolvePerson`, maps that pair to a `vcPersonId`, creating one on first sign-in.
- Chat history, memory, profile facts and usage then use the scope `tenantId = "vc-person"`, `studentId = vcPersonId`.
- Every existing store, index and test keeps working, because each still sees one tenant and one student id. Only the identity step in apps/api changes.

Platform data (PathLynks assessments, Vidysea shortlists) is still read per platform, through that platform's own connector and its own subject.

## 2. Where the link comes from (the SSO mapping)

When a Vidysea student switches, PathLynks matches or provisions a PathLynks account for that Vidysea user, so PathLynks already holds the mapping.

VC learns it in one of two ways. Option A is the default.
- **A. A claim in the PathLynks VC token (default).** When the PathLynks student was created or matched through Vidysea SSO, PathLynks's VC student token carries `vidyseaUserId`.
  - The token is already signed with PathLynks's registered VC key, so the claim is as trustworthy as the student id itself.
  - On a PathLynks turn, VC links `(pathlynks-preprod, studentId)` and `(vidysea-dev, vidyseaUserId)` to one person.
  - This needs no new endpoint and no new key.
- **B. A server read.** VC reads the mapping field through the read-only PathLynks connector. This is used only if PathLynks cannot add the claim.

Answer from the PathLynks backend (read-only, 2 Dec):
- The mapping lives in `credential_sync_accounts.vidysea_user_id` (UUID, unique), keyed by `user_id`. Auth-service owns it.
- **Precondition:** confirm in auth-service `consumeVidyseaSso` that every successful consume upserts `(user_id, vidysea_user_id)`. If it doesn't, the mapping exists only for some accounts.
- Hosted signed-in VC goes through the PathLynks proxy (`/api/pathlynks-quest/vc`, server key), not the token signer, so Option A becomes: **the proxy forwards a verified `vidyseaUserId`** read from that table for the session's user, alongside the studentId it already sends.
- That forwarding is a PathLynks auth-path change. It needs TDD and two blind reviews, and Umesh gates the push. It starts only after this design is approved.

A Vidysea-side turn needs nothing new. Its `(vidysea-dev, userId)` resolves to the same person once any PathLynks turn has recorded the link. Before that, it resolves to its own person, and the two merge on the first linked PathLynks turn (section 5).

The link is accepted only from a verified PathLynks token, or from the read-only connector. A `vidyseaUserId` claim from any other issuer is ignored.

## 3. Schema (database `virtual_counsellor`)

`vc_persons`: `{ _id: vcPersonId (random 128-bit, base64url), createdAt, status: "active" | "merged", mergedInto?, updatedAt }`

`vc_person_links`, one row per platform account:
- Fields: `{ _id, tenantId, subject, vcPersonId, linkedAt, linkMethod: "first_sign_in" | "sso_mapping", unlinkedAt? }`.
- A partial unique index on `(tenantId, subject)` while `unlinkedAt` is absent.
- An index on `vcPersonId`.

`vc_person_audit`, append-only, with no message text: `{ _id, at, action: "create" | "link" | "merge" | "unlink" | "erase_platform", vcPersonId, otherPersonId?, tenantId, subjectHash, method }`. The `subjectHash` is an HMAC with a server pepper.

Every chat turn, memory item and profile fact carries `sourceTenant`, which drives erasure (decision 3).

## 4. Migration of existing threads

A one-off, human-gated script: a dry run first, then a run with the Approver's yes. It writes only to `virtual_counsellor`. For every
distinct `(tenantId, studentId)` in chat_threads, chat_turns, profile_facts, student_usage and student memory, it:
1. creates a person and a link;
2. copies the data to the `vc-person` scope, setting `sourceTenant`;
3. verifies the counts;
4. only then deletes the old copies.

Rollback means pointing resolvePerson back. The volume is small, since only test accounts exist on two pre-prod/dev sites.

## 5. Merge and unlink

**Merge** happens on the first linked turn, when both platform ids already have a person:
- The older person survives.
- The other person's threads, turns, memory and facts are re-keyed to it, and each keeps `sourceTenant`.
- Conflicting facts are both kept and marked `conflict`, so nothing is overwritten.
- The merge writes an audit row and runs in one transaction, or as an idempotent resumable job.

**Unlink:** the link row gets `unlinkedAt` and an audit row is written. The history stays with the person, and no threads are copied (decision 2). The next sign-in from the unlinked platform creates a fresh person.

**Erasure** (B15, decision 3):
- Erasing from a platform deletes that platform's link, plus the turns, memory and facts with that `sourceTenant`. It keeps the text-free audit row.
- A thread holding turns from both platforms keeps the other platform's turns.
- A person with no links left and no data left is removed.

## 6. What each turn may read (decision 1 guard)

- A turn reads a platform's data only through that platform's connector, with that platform's subject from the link table.
- It reads only what that platform shows the student. If a connector reads the database directly, it applies the platform's release and visibility rules. For example, no unreleased combined report.
- [OPEN] Read the other platform only when its token is present in this turn, or whenever the link is active? The default is "whenever the link is active", because login is shared (decision 4), and the guard above still applies.

## 7. Cross-platform answers for guests (no identity work)

Each site's widget answers the other site's public questions, for example "What is the PathLynks Career Library?" inside the Vidysea widget. This adds the other partner's public guidance and links to site help. It ships with the resolver work (00050/00051).

## 8. Order and effort
- VC side, after Approver approval: about 1.5 days including two blind reviews, now that no link pages or nonces are needed.
- PathLynks: answer the mapping question in section 2, and if Option A, add one token claim (about an hour).
- Migration: about 1 hour with a dry run.

## 9. Open questions for Umesh
1. Section 6: read the other platform whenever the link is active (default), or only when its token is present?
2. Option A (token claim) vs B (connector read) for the link, depending on the PathLynks answer.
