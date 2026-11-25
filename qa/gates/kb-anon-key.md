# Gate: which knowledge-base key the deployed anonymous chat uses
Opened: 2026-11-25T12:11:39+05:30 (maker tick; time read from the shell)
Blocks: the M1 deploy (the app does not start without this value).

## Question
Which value should the deployed service get for `VC_KB_ANON_API_KEY`?

## Facts (names-only comparison, 25 Nov; no value was displayed)
- A search-only key for the anonymous path has not been requested yet.
- Whether the deployed service's settings hold this value is not known.
- The app needs a value to start: apps/api/src/main.ts:192.

## Options
- **(a) [recommended]** A search-only key from the KB team for the anonymous path.
- **(b)** No new key for now. A search-only key can come later. (25 Nov: not available on the Cloud Run knowledge-base service; see Findings.)

## Answer format
"a" or "b" in chat. The maker appends `Answered:` here before acting on it.

## Owner's follow-up, 2026-11-25 about 12:47 IST (gate stays open)
- He asked the maker to check whether the knowledge base can issue a new key for VC.
- He raised a third option: **(c)** VC reads the knowledge base's MongoDB data directly and makes no call to the knowledge-base service, so no key is needed.
- Both were checked read-only the same day; the findings are below. No decision yet. D-152 item 3.

## Findings, 2026-11-25 about 12:55 IST (read-only, KB code at D:/KnowledgeBase HEAD c32c8bbc; nothing was created, no database was opened)
- **A new key for VC is possible, and it can be narrow.**
  - The knowledge base can issue a key limited to search and listing sources.
  - Effort: about a minute for whoever is allowed to issue keys. No code change on either side.
  - Not established: who would issue it.
- **(c) Reading the KB's MongoDB directly: possible, not recommended.**
  - **Correction, 2026-11-25 13:23 IST:** this comparison missed a file. The KB repo holds its own read contract for VC (`D:/KnowledgeBase/docs/VC-DB-READ-CONTRACT.md`, v1, 2026-10-28, owner-approved). It names the database, the tenant, the collections VC may read and the visibility rules. So the direct read was already an approved route, and the "contract change and an owner gate" point below was already half answered. The points on copied rules and on reach still stand. The plan in `docs/features/kb-direct-read/plan.md` follows that contract.
  - Search is more than a read. It scores word overlap over a prefilter, overlays reviewed transcript text, and applies visibility rules: a WhatsApp source shows only if its link is live, not suspended, carries no student data, and the message has an approved claim (KB visibility/knowledge.ts:115-128, :150-189). VC would have to copy about four modules and keep them in step by hand. A KB schema change would then give empty or wrong hits with no error.
  - Reach. A direct read depends on what the read path is allowed to see, including text nobody has approved. A narrow key reaches three filtered routes and can be revoked on its own.
  - VC's own rule allows production reads from an allow-list of one database (packages/db/src/client.ts:111, :192; B12). The KB database `lkb_prod` would need a contract change and an owner gate.
  - No speed gain: the cost is the scan plus the visibility lookups, which VC would repeat.
- **Recommendation: (a).** A narrow key limited to search and listing sources. Creating a key needs the owner's yes, and his choice of who creates it.
- **The address and both current keys are stale (probe 2026-11-25T12:56:13+05:30, no key value displayed):**
  - The host in `VC_KB_BASE_URL` accepts no connection (qa/evidence/t057-demo.md, Root causes 4).
  - The knowledge base answers on its own Cloud Run service: `/health` 200 in 83 ms with the KB's own health body. The base address is the service root, with no port and no path prefix.
  - On that service `VC_KB_ANON_API_KEY` and `VC_KB_API_KEY` both answer 401 (one search request each). So option (b) is not available there, and a new key is needed whichever option is chosen.
  - Not established: why the keys are refused (a different set of keys behind the new service is the likely reason).

Answered: 2026-11-25 — c (direct MongoDB read) — owner in chat, about 13:00 IST: "direct db se data le loo, no need of api thing right". On the address: "tu khud krr lee but need hai nhi aur kyu hi hai , like we have to get data from the mongo db".
- The maker's recommendation was (a); the owner chose (c). No knowledge-base key is requested, and `VC_KB_BASE_URL` is left as it is.
- The unit keeps two conditions as part of the build: read-only access, and the knowledge base's visibility rules ported into VC with tests.
- Until that unit is merged and deployed, the app still needs `VC_KB_ANON_API_KEY` to start (apps/api/src/main.ts:192).
- D-153 items 2 and 3; queue row `kb-direct-read`.
