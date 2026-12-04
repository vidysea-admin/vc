# Push record: Hindi cost follow-up keeps the earlier question, steadier follow-ups, Hindi off-topic decline

Written: 2026-12-04T22:11:48+05:30, after the push.
Answered: standing release order D-151 (validated features); Umesh "ok release kar de" (4 Dec). Goal: both sites'
/product-scorecard above the threshold.
Asked for: Vidysea tester retest of bfee29bf (G6 Hindi cost follow-up lost the pilot question, F12 intermittent,
G8 Hindi off-topic ask got the English decline after 10.4 s).

## Push: bfee29bf..1017ecc5 (e279b263, 1017ecc5)

What:
- G6: a bare Hindi cost ask ("कितना खर्चा आएगा?", "फ़ीस कितनी है?", "कितने पैसे लगेंगे") after a career question
  carries that question; a Hindi cost ask naming its own topic ("जर्मनी में कितना खर्चा आएगा?") does not. Nukta
  letters work typed either way.
- F12 intermittent: the privacy check on the earlier guest question now sends a second attempt when the first
  stalls (same hedged call as the question's own check). Fail-closed unchanged: an error, timeout or non-general
  verdict still drops the earlier question. Its wait is logged as a new "context" stage.
- G8: Hindi and Hinglish off-topic asks ("मुझे क्रिकेट के बारे में बताओ", "एक चुटकुला सुनाओ") are declined by rule,
  with no judge or model call, in Hindi (or Hinglish). Career and study asks with the same words ("क्रिकेट में करियर",
  "फिल्म मेकिंग का कोर्स") still reach the model; saved-data asks and asks with other first-person facts keep their path.
  The Hindi and Hinglish decline lines are NOT human-vetted yet.
- e279b263: push record and D-206 for the previous release.

Verified:
- Two blind reviews (guest privacy; safety); no blocker. Fixed from them: saved-data ask with an off-topic word;
  "मुझे … बताओ" exemption only without another first-person word; tests added for crisis-wins, fail-closed context
  judge (throw, timeout, personal), decomposed nukta, Hinglish decline end to end.
- The hedge test fails with the hedge switched off (3.3 s, earlier question dropped).
- Engine 2724 pass, 0 fail, 45 skip; API 1208/1208; type checks clean (engine, api).
- Exposure scan of the added lines: no address, key, secret or phone number.

Push: `git push vidysea HEAD:main` -> `bfee29bf..1017ecc5  HEAD -> main` (company GitHub account, for this call only).

Open (not fixed): streaming and a guest turn deadline (F8 UK scholarships 28 s); figure drift F1/G10 (T-FA-2);
Hindi helpline sentence in English (T-SF-2); N6 tool links; F7; signed-in Vidysea blocked (vc-token 403);
Hindi/Hinglish decline, greeting and helpline lines need a Hindi speaker; "mujhe poem likh do" is read as English
and gets the English decline.

To retest (guest, Vidysea dev):
- "मैं पायलट बनना चाहता हूँ, क्या करना होगा?" then "कितना खर्चा आएगा?" (about pilot training)
- "जर्मनी में कितना खर्चा आएगा?" (about Germany, not the pilot)
- "How do I become a pilot?" then "kitni fees lagegi?" several times (F12, should carry every time)
- "मुझे क्रिकेट के बारे में बताओ" (Hindi decline, fast) and "क्रिकेट में करियर कैसे बनाएं?" (a real answer)
