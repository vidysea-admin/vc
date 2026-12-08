# Fast safety screen (D-231): the two Cloud Run settings, for Umesh to run

Written 2026-12-08T17:02+05:30. **Not run.** Changing a setting on the live service is Umesh's own action.

## What it does
- The code is already live (`3aee575a`, D-231).
- The two settings move the guest safety screen and the guest privacy judge to Gemini Flash, with the old model kept as backup.
- Measured locally on 12 test asks: median 3.7 s fell to 0.8 s. One of 12 plain asks that wrongly got the crisis reply on the old model was answered normally.
- The screen is the slowest stage live (median 3.1 s, 55% of guest time).

## Service
- Service `vidysea-prod-vc`, region `asia-south1`, project `vidysea-prod`.
- Variables: `VC_SAFETY_SCREEN_PRIMARY=gemini` and `VC_GUEST_JUDGE_PRIMARY=gemini`.
- Both need `GEMINI_API_KEY` on the service. If it is missing, the new revision fails at start (`apps/api/src/index.ts:1324`). Cloud Run then keeps the old revision serving, so nothing breaks, but nothing changes either.

## 0. Check first (names only, no values)
```
gcloud run services describe vidysea-prod-vc --region asia-south1 --project vidysea-prod --format="value(spec.template.spec.containers[0].env[].name)"
```
`GEMINI_API_KEY` must be in the list.

## 1. Switch on
```
gcloud run services update vidysea-prod-vc --region asia-south1 --project vidysea-prod --update-env-vars VC_SAFETY_SCREEN_PRIMARY=gemini,VC_GUEST_JUDGE_PRIMARY=gemini
```
This creates a new revision with the same image and every other setting kept. Later pushes deploy the image only, so the two settings stay.

## 2. Check it worked
```
gcloud run revisions list --service vidysea-prod-vc --region asia-south1 --project vidysea-prod --limit 3
curl -s https://vidysea-prod-vc-5z2zofynhq-el.a.run.app/ready
```
- The newest revision must be serving and `/ready` must answer ready.
- After a few guest questions, the guest screen time in `turn_usage` should fall from about 3 s to about 1 s.

## Undo
```
gcloud run services update vidysea-prod-vc --region asia-south1 --project vidysea-prod --remove-env-vars VC_SAFETY_SCREEN_PRIMARY,VC_GUEST_JUDGE_PRIMARY
```
Same image, the old screen and judge models. It takes effect in about a minute.
