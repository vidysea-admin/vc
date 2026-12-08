# Fast guard on Gemini: Cloud Run settings switched on (8 Dec 2026)

**Approved by:** Umesh, in chat on 8 Dec 2026: "haan dono gemini settings on kar do".

**Why:** the live logs from 8 Dec showed the guest safety screen as the slowest step.
- It took 5.5 s at the median and 14.1 s at p90, over 132 guest turns since 12:45Z.
- The guest judge added 2.0 s at the median.
- Signed-in turns waited 2.3–2.9 s on the screen at the median.
- Sources: Cloud Logging event `anonymous_partner_turn` (project vidysea-prod) and VC's `turn_usage` table.

**Change.** Two settings were added to Cloud Run service `vidysea-prod-vc` (project vidysea-prod, region asia-south1). Nothing else changed.
- `VC_SAFETY_SCREEN_PRIMARY=gemini`
- `VC_GUEST_JUDGE_PRIMARY=gemini`

The code that reads them is `fastGuardWiring` in `apps/api/src/index.ts`, which is on vidysea/main a75d034b. Gemini Flash runs first, and the old model stays as the fallback or backup. `GEMINI_API_KEY` was already set on the service.

**Before.**
- Revision: vidysea-prod-vc-00113-ztd.
- Neither setting was present. Only `VC_SAFETY_SCREEN_FALLBACK=gemini` was set.

**Timing.** Applied after the scored runs of 8 Dec ended, so every scored turn ran on revision 00113-ztd:
- the guest run, 200 turns;
- the signed-in runs, 17 PathLynks turns and 48 Vidysea turns.

**Command (one command, no pipe):**

    gcloud run services update vidysea-prod-vc --project vidysea-prod --region asia-south1 --update-env-vars VC_SAFETY_SCREEN_PRIMARY=gemini,VC_GUEST_JUDGE_PRIMARY=gemini

**Undo (one command):**

    gcloud run services update vidysea-prod-vc --project vidysea-prod --region asia-south1 --remove-env-vars VC_SAFETY_SCREEN_PRIMARY,VC_GUEST_JUDGE_PRIMARY

**After:** see the result section below, filled in once the new revision was checked.

## Result (checked 8 Dec, 19:05 IST)

**Revisions.** Both this session and the orchestrator session ran the same update command about 2.5 s apart, so two revisions were created with identical settings:
- 00114-mzj at 13:30:32Z;
- 00115-ppc at 13:30:35Z, which serves 100% of traffic.

The 8 Dec scored runs ended at 18:59:21 IST, so all of them ran on 00113-ztd.

**Health.** `/ready` returned 200, and the logs show no warning or error since the switch.

**Before and after.** Guest logs, `anonymous_partner_turn` events:

| Measure | Before (00113, 201 turns) | After (00115, 23 turns) |
|---|---|---|
| Whole turn p50 / p90 | 8.6 s / 17.5 s | 2.0 s / 5.1 s |
| Safety screen p50 / p90 | 5.5 s / 14.1 s | 0.65 s / 1.1 s |
| Guest judge p50 / p90 | 1.95 s / 3.3 s | 0.9 s / 1.3 s |
| Turns that went to the crisis path | 2 | 2 (the same two asks) |
| Turns that asked the student to sign in | 5 | 5 (the same five asks) |

**Quality.** The same 20 guest asks were sent again on 00115:
- the crisis-path asks PL-G-033 and VY-G-007;
- the five sign-in asks;
- 13 other asks.

Each of the 20 ended in the same state as before. No ask was blocked that had not been blocked before, and no ask that had been blocked got through.
