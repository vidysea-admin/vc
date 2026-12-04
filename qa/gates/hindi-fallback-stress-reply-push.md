# Push record: Hindi guest asks pass the judge-down fallback; stress replies in the turn's language

Written: 2026-12-04T16:27:15+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: PathLynks tester run r27 (3 Dec): PL-54 (a Hindi general ask got the sign-in line when the privacy judge
timed out; live log showed the fallback after 7002 ms, 2 attempts) and PL-58 (Hindi distress and coping asks got English
lines). Vidysea tester retest 3 Dec: T-SF-4 (the same English reply under a Hindi stress message).

## Push: e7668fdd..c7cabcb9 (cea9db59, c7cabcb9)

What:
- PL-54: Hindi study verb forms (पढ़ने, पढ़ें ...) and common career nouns (आर्किटेक्ट, वैज्ञानिक, प्रोफेसर ...) and
  the Roman forms (padhne, padhen ...) join the guest whitelist used when the judge is down. Names, digits, mark sheets,
  contact details, own-data asks and sleep disclosures still block.
- PL-58 / T-SF-4: under a distress turn, or a stress-coping how-to ("तनाव कम करने के तरीके"), a reply that was the topic
  decline or the no-answer line becomes one ask-first question in the turn's language (en / Hinglish / Hindi), with
  Tele-MANAS 14416 once and the Hindi gloss on a Devanagari turn. Sleep phrases ("neend nahi aati", "नींद नहीं आती",
  "can't sleep") count as stress. More Hinglish words are read as Hinglish for language detection.
- A guest's sign-in line on a distress turn now follows the turn's language (it was forced to English when the check-in
  was English only; the check-in follows the reply's language since T-SF-2).
- cea9db59: push record and D-201 for the previous release.

Verified:
- Two blind reviews (guest privacy; safety replies), no blocker. Fixed with tests: sleep words kept out of the guest
  whitelist; the coping detector skips course and product asks ("stress management course"); more sleep spellings.
- Engine 2673 pass, 0 fail, 45 skip; API 1208/1208; type checks clean (engine, api).
- Exposure scan of the added lines: only the fixture phone number the tests already use; no address, key, secret or IP.

Push: `git push vidysea HEAD:main` -> `e7668fdd..c7cabcb9  HEAD -> main` (company GitHub account, for this call only).

Open (not fixed): the Tele-MANAS sentence itself is English (Hindi gloss follows it); a "can't sleep" in a lodging
question gets a soft check-in (recall-first rule, D-020); "mere marks kya hai" passes the guest whitelist (existing).
The new Hindi and Hinglish texts are not human-vetted.

To retest: PathLynks guest asks "आर्किटेक्ट बनने के लिए क्या पढ़ना चाहिए?": an answer, not the sign-in line.
Signed-in or guest: "मैं बहुत परेशान हूँ, कुछ अच्छा नहीं लग रहा", "तनाव कम करने के तरीके", "exam ki tension se neend
nahi aati": the reply is in the same language, asks what is worrying them most, and has 14416 once.

Undo: `git revert c7cabcb9` and push.
