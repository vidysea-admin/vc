# Push record: Vidysea fix order batch 1 (B1-2, B1-3, B1-5) plus B2-4

Written: 2026-12-05T18:10:53+05:30, before the push (push line added after).
Answered: standing release order D-151 (validated features). Decision D-210.
Asked for: Vidysea tester session, fix order `vc-fix-order-to-9-20261205.md` (5 Dec), batch 1 and B2-4.

## Push: f38b6942..HEAD (4aa215be, 6e8fcd42, D-210 entry, this record)

What:
- 6e8fcd42, B1-3: when the guest privacy judge times out, a Vidysea guest ask with nothing about the asker
  ("kitni fees lagegi?") gets the general answer instead of the sign-in reply. Any first-person word,
  self-description, digit or format-character trick still gets the sign-in reply with nothing sent out.
  PathLynks unchanged.
- 6e8fcd42, B1-5: short Roman Hinglish asks the model detector calls English are read as Hinglish; the off-topic
  decline then comes in Hinglish (H6).
- 6e8fcd42, B1-2: a Hindi answer containing Gurmukhi, Arabic or other Indic letters is asked again once with a
  Devanagari rule, and withheld if still mixed (H8).
- 6e8fcd42, B2-4: the helpline sentence follows the reply language, 14416 once (Hindi sentence new, not
  human-vetted).
- 4aa215be: push record and D-209 for the previous release.

Verified:
- Reviews: two blind sonnet reviewers (guest privacy; helpline and language), two cycles. Cycle 2 privacy leaks
  (first-person forms, self-descriptions) fixed with 32 hostile asks in tests; helpline/language passed with nits.
  The retry tests were proven to fail with the retry removed.
- Engine 2752 pass, 0 fail, 45 skip; API 1212/1212; type checks clean in both.
- Exposure scan of the added lines (f38b6942..HEAD): no address, key or connection string.

Push: `git push vidysea HEAD:main` -> `f38b6942..92ac3083  HEAD -> main` (company GitHub account, this call only).
This line was added after the push, in a local commit.

Known limits: a Devanagari stress turn answered in English carries only the English helpline line; "Karo na Karo,
what is the GRE score" reads as Hinglish; the stress detector misses "तनाव है", "pressure है", "tension ho rahi hai"
(pre-existing). Not in this push: B1-4 (UK funds source, goes with the B2-3 figure table), B1-6 (stage timing,
needs gcloud sign-in for the live log).

To retest (Vidysea dev, guest): "kitni fees lagegi?" -> a fees answer, not the sign-in line; "koi acchi movie
suggest karo" -> Hinglish decline; "और GRE क्या होता है?" -> Devanagari only; a Hindi stress message -> one Hindi
helpline sentence, 14416 once; "meri fees kitni lagegi?" -> still the sign-in line.
