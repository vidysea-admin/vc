# Push record: guest stress turns with no question get the one ask-first reply

Written: 2026-12-04T17:46:17+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: PathLynks tester run r28 on c7cabcb9 (4 Dec), PL-58 still failing: (1) distress turns got the model's tips
("Sab theek ho jayega") with tool and sign-in lines instead of the single ask-first question; (2) the Hinglish coping
ask "exam stress kaise kam karein?" got tips with no 14416; (3) "pareshan hoon" got an English footer under a Hinglish body.

## Push: c7cabcb9..ff3f0d2c (f3913b84, ff3f0d2c)

What:
- A guest stress or stress-coping turn with no question beside it gets a fixed reply: the check-in (distress turns),
  one ask-first question in the turn's language, Tele-MANAS 14416 once (Hindi gloss on a Devanagari turn). The model's
  text, tool lines and the sign-in footer are dropped; claims and sources are empty.
- A turn that also asks something keeps its answer, with the check-in and the helpline: a clause with a question
  mark, an English question or request word at its start (which, can, compare, show, tell ...), or a Hinglish/Hindi
  question word (kaunsa, kitni, कौन ...). More distress detail ("nothing is going right", "रात को सो नहीं पाता") and
  pleas ("please help", "kya karun", "क्या करूँ") are not questions. When in doubt the ask-first reply wins (D-020).
- Signed-in answers are never replaced (built from the student's own records); they keep the check-in and helpline.
- Stress is read from the text as typed (graph state, never sent out). The guest masker read "I am stressed" as a
  name ("I am [NAME]"), so the stress lines were lost; the masker is unchanged.
- "pareshan", "accha" read as Hinglish for language detection; "pareshan" stays off the guest whitelist.
- f3913b84: push record and D-202 for the previous release.

Verified:
- Two blind reviews (guest privacy; safety replies), two cycles. Cycle 1: exempting feeling words in the masker let
  "I am tired Rohan here" leak the name; reverted, stress read from the typed text instead (cycle 2: masks as before,
  typed text reaches no model, search, log or response). Cycle 1: unlisted study asks lost their answer and signed-in
  answers were replaced; fixed (question clause rule, guests only). Cycle 2: distress detail went back to tips; rule
  inverted, every reviewer repro is a test. No blocker left.
- Engine 2682 pass, 0 fail, 45 skip; API 1208/1208; type checks clean (engine, api).
- Exposure scan of the added lines: no address, key, secret, IP or phone number.

Push: `git push vidysea HEAD:main` -> `c7cabcb9..ff3f0d2c  HEAD -> main` (company GitHub account, for this call only).

Open (not fixed): a stressed question with no comma and no study word ("I'm stressed which one should I pick") gets
the ask-first reply (recall-first); "I'm anxious, Priya from Delhi" leaves the name unmasked (existing, not from this
change). The Hindi and Hinglish texts are not human-vetted.

To retest (guest, both sites): "pareshan hoon", "exam ki tension se neend nahi aati", "मैं बहुत परेशान हूँ, कुछ अच्छा
नहीं लग रहा", "exam stress kaise kam karein?": one question about what is worrying them most, 14416 once, no tips, no
Career Library or sign-in line, same language as the turn. "I am stressed, which universities in Germany are good for
MS?": the answer, with the check-in and 14416.

Undo: `git revert ff3f0d2c` and push.
