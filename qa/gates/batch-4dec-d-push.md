# Push record: out-of-scope token never shown, cost follow-ups keep the earlier question, faster guest gate

Written: 2026-12-04T21:20:35+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: Vidysea tester retest of f9d5fa3b (N1 token shown as the answer, F3 cost follow-up answered with site
pricing, F12 Hinglish cost ask lost the earlier question, answers taking 7-25 s).

## Push: f9d5fa3b..bfee29bf (4aebee3b, 338f2c20, bced08d2, bfee29bf)

What:
- N1: a model or grounded reply that is the out-of-scope token in any form ("OUT_OF_SCOPE", "out_of_scope",
  half-transliterated "आउट_OF_SCOPE", "आउट ऑफ़ स्कोप") is read as a decline and never shown. Plain prose that
  mentions "out of scope" mid-sentence stays an answer.
- F3: a guest follow-up shaped like a carry ("How much does it cost?", "Can you tell how much it costs?",
  "kitna kharcha aayega?") after a career question, which does not name the site, turns a site_help verdict into
  general (only when the judge mask passes the usual guard), so it answers about the earlier question. A cost
  question that names the site ("How much does Vidysea cost?", "Vidysea kitne ka hai?") or follows a question
  about the site keeps the site answer.
- F12: a bare Hinglish cost ask (kitna/kitni/kitne, at most 5 words, no other topic, no country) carries the
  earlier answered guest question; "paise/paisa" read as cost words.
- Speed: the guest privacy judge and the context judges start in parallel with language detection instead of
  after it. Not for saved-data asks (they still reach no model) and not for turns a fixed reply answers (site
  guidance, sign-in tool, off-topic, tool location); a turn that matched that check but was not answered early
  runs its judges at the gate, as before. A guest's corrective web retry is capped at 6 s. Gate log judgeMs is the
  judge's own time. Streaming is not in this release.
- 4aebee3b: push record and D-205 for the previous release.

Verified:
- Two blind reviews (guest privacy; safety), then a second round on the fixes; no blocker. Fixed from them: no
  early judge on fixed-reply turns; prose "out of scope" not declined; bare "you" no longer counts as naming the
  site; a follow-up after a site question keeps the site answer; judgeMs; lower-case token mid-text; the
  gate-time judge fails closed on a throw.
- Engine 2710 pass, 0 fail, 45 skip (at bced08d2; bfee29bf re-ran the affected files, 398 pass 0 fail);
  API 1208/1208; type checks clean (engine, api).
- Exposure scan of the added lines: no address, key, secret or phone number.

Push: `git push vidysea HEAD:main` -> `f9d5fa3b..bfee29bf  HEAD -> main` (company GitHub account, for this call only).

Open (not fixed): streaming the reply; "exam stress kaise kam karein?" still gets ask-first (owner's 3 Dec rule,
tester wants tips; owner's call); signed-in Vidysea blocked by the dev backend settings (vc-token 403); the
Hinglish helpline line is not human-vetted; the publicNav recipe turn can still leave one early judge call unread.

To retest (guest, Vidysea dev):
- "How do I become an architect?" then "How much does it cost?" (about B.Arch, no package prices)
- "How do I become a pilot?" then "kitna kharcha aayega?" (about pilot training, in Hinglish)
- "How much does Vidysea cost?" (site pricing still shown)
- a Hindi off-topic ask, e.g. "मुझे क्रिकेट के बारे में बताओ" (decline text, no "आउट_OF_SCOPE")
- time to the answer on a plain study question (expect less than before)
