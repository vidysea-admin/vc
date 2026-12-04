# Push record: no false platform-tool claims, guest follow-ups keep the earlier question, Hinglish helpline

Written: 2026-12-04T20:30:11+05:30, after the push.
Answered: standing release order D-151 (validated features). Goal: both sites' /product-scorecard above the threshold.
Asked for: PathLynks tester runs r21-r29 (PL-61/PL-43 false platform claims, PL-53 follow-ups losing the topic,
r29 nits: calming opener before the check-in, English helpline under a Hinglish reply).

## Push: e1003e0b..f9d5fa3b (c0466905, 5ab9e5b7, f9d5fa3b)

What:
- PL-61/PL-43: the product-first prompt line no longer says the platform has its own tools; it forbids claiming
  any tool, page, test or feature here. A deterministic filter drops any answer sentence that still makes such a
  claim ("our platform", "this site", "right here", "built-in tools", "hamare platform", Hindi forms).
- PL-53 (guest follow-ups):
  - "kaun sa better hai?" after a two-option comparison ("Engineering vs medical") carries the pair.
  - "that one" / "isme" after a how-to question no longer picks a word from the answer ("about Physics").
  - An unresolved pick, a short pronoun cost ask ("How much does it cost?") or a leading "aur / and / what about"
    ask with a fixed study-topic word carries the earlier answered question: already judged and masked as guest
    context, passed through the guest redactor, max 160 chars, instruction-like text, links and "@" refused.
  - List and pair asks that find no list stay bare; "how much does it pay?", "Also, what is UCAT?", "And you?",
    "Thank you, that helps" stay bare (earlier review decisions kept).
- r29 nits: a bare calming opener ("Take a deep breath!", "Tension mat lo!") before VC's own check-in is dropped;
  a Hinglish stress reply ends with a Hinglish Tele-MANAS line (14416, free, always open). English and Hindi
  replies unchanged.
- c0466905: push record and D-204 for the previous release.

Verified:
- Two blind reviews (guest privacy; safety), no blocker. Fixed from them: the "aur/and" carry narrowed (leading
  word, at most 8 words, a fixed study-topic word); an earlier bare follow-up is never carried; the calming-opener
  filter drops only a bare opener ("Relaxation techniques help", "It's okay to take a gap year." are kept).
- Engine 2697 pass, 0 fail, 45 skip; API 1208/1208; type checks clean (engine, api).
- Exposure scan of the added lines: no address, key, secret or phone number.

Push: `git push vidysea HEAD:main` -> `e1003e0b..f9d5fa3b  HEAD -> main` (company GitHub account, for this call only).

Open (not fixed): the Hinglish helpline line is not human-vetted; the platform-claim filter can drop a rare
general sentence ("built-in ... tests"), failing closed; a dangling list number may remain after a dropped claim.

To retest (guest, both sites):
- "How do I become an architect?" then "How much does it cost?" and "isme salary kitni milti hai?"
- "Engineering vs medical, which is better?" then "kaun sa better hai?" and "Aur fees kitni lagti hai?"
- "How can I apply for Germany?" (no "use our tool here" sentence)
- "bahut tension hai, kuch samajh nahi aa raha" (Hinglish check-in, Hinglish Tele-MANAS line, no "take a deep breath")
