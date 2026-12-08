# Partner keys narrowed to dev origins (8 Dec 2026)

**Done:** 2026-12-08T17:44:26+05:30 to 17:44:33+05:30, from the worktree `batch-4dec-d`, through the audited
`updatePartner` (`apps/api/src/partners.ts:552`) on the `virtual_counsellor` database, `partners` collection.
**Why:** release option A (Umesh via goal-41, 8 Dec): VC goes to the dev environment only, not live. The two
production-origin keys are narrowed before the push so the production sites cannot use the new build.
**Live effect:** the running service re-reads partners within 60 s (`PARTNER_CACHE_TTL_MS`).

## Exact values

| partnerId | allowedOrigins before | allowedOrigins after | status |
|---|---|---|---|
| `vidysea` | `["http://localhost:3001","https://www.vidysea.com"]` | `["http://localhost:3001"]` | active (unchanged) |
| `pathlynks` | `["http://localhost:3000","https://pathlynks.vidysea.com"]` | `["http://localhost:3000"]` | active (unchanged) |

Keys, ids, names, memory policy and student-token settings were not touched. Read back after the write: as in "after".
The dev partners (`vidysea-dev`, `pathlynks-preprod`) were not changed.

## Traffic check before the change (read-only, 8 Dec)

- `https://www.vidysea.com` and `https://pathlynks.vidysea.com`: page load shows no VC widget script and no request
  to the VC service. dev-new.vidysea.com and preprodpathlynks.vidysea.com do load the widget.
- `turn_usage` on the two keys since 24 Nov: 26 Nov, 5 signed-in turns (validation tokens); 8 Dec, 264 guest turns,
  of which 213 are our own mistaken run 744cbc6c (recorded in
  `qa/testsets/vc-testset-v1/run-8dec-live-744cbc6c-guest-PROD-PARTNER-KEYS.jsonl`); the rest is test traffic.
- `guest_chat_log`: no rows for these tenants. `chat_threads`: last activity 29 Oct (pathlynks), 26 Nov (vidysea),
  validation accounts only.
- Verdict: no real traffic, so the narrowing went ahead (goal-41 condition 2).

## Undo (one step)

Run with `npx tsx --env-file=<.env>` from `apps/api`:

```ts
import { connectFromEnv } from "@vc/db";
import { createMongoPartnerStore, updatePartner } from "./src/partners.ts";
const { client, db } = connectFromEnv(process.env); await client.connect();
const store = createMongoPartnerStore(db);
await updatePartner(store, "vidysea", { origins: ["http://localhost:3001", "https://www.vidysea.com"] });
await updatePartner(store, "pathlynks", { origins: ["http://localhost:3000", "https://pathlynks.vidysea.com"] });
await client.close();
```

The admin console's site page (PATCH sites/:id) does the same edit.
