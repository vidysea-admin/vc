# Push record: guest stress turns with no question answer before any model call

Written: 2026-12-04T18:23:05+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: PathLynks tester run r29 on ff3f0d2c (4 Dec): PL-58 correct 17/17, but the fixed stress reply took
9.6 to 25.5 s (Speed 1), because the turn still went through the language model, privacy judge, search and answer
model before the reply was replaced.

## Push: ff3f0d2c..e1003e0b (05d06a8f, e1003e0b)

What:
- A guest stress or coping turn with no question beside it is answered in the route node: check-in, one ask-first
  question, Tele-MANAS once, language from offline detection. No language model, judge, search or answer model call.
- The crisis node and the safety screen still run first; a "possible" screen verdict or a screen outage still
  ends escalated (tested on the early path).
- A stressed guest who asks VC to do something keeps the normal path with its tool and sign-in lines: English
  request words at a clause start (write, draft, review, edit, proofread, open, book, sign, shortlist, apply, save)
  and Hinglish request words (likho, likh do, banao, bana do, kholo, khol do, review karo, check karo).
- Counting change, intended: these turns count "answered" with state ok in the counters, guest log and usage. Some
  (stress plus personal details) used to count sign_in_required. A fixed ask-first reply is an answer.
- 05d06a8f: push record and D-203 for the previous release.

Verified:
- Two blind reviews (guest privacy; safety), no blocker. Fixed from them: request turns kept on the normal path;
  tests for a site/own-data ask staying normal, own details with no question going early with no echo, the safety
  screen overriding the early reply; the API test asserts the exact Hinglish reply again.
- Engine 2686 pass, 0 fail, 45 skip; API 1208/1208; type checks clean (engine, api).
- Exposure scan of the added lines: no address, key, secret, IP or phone number.

Push: `git push vidysea HEAD:main` -> `ff3f0d2c..e1003e0b  HEAD -> main` (company GitHub account, for this call only).

Open (not fixed): the guest gate log (vc_guest_gate) is not written for early-path turns; language on these turns is
offline detection only. The Hindi and Hinglish texts are not human-vetted.

To retest (guest, both sites, time to the reply): "pareshan hoon", "I am so stressed, nothing is going right",
"मुझे बहुत तनाव है", "exam stress kaise kam karein?"; and "I am stressed, write my SOP" (normal path, sign-in/tool line).
