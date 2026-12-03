# Push record: country kept in the library answer, grounded-decline second opinion, follow-up keeps the meant items (3 Dec)

Written: 2026-12-03, after the push.
Answered: standing release order D-151 (validated feature). Goal: both sites' /product-scorecard above the threshold.

## Push: 7b238f15..80b3a7c7 (ffa0f463, 92ccb45b, c8fd7778, 5bb61532, 80b3a7c7)

What:
- VC-81: a question about one country outside India no longer gets a library answer built from another country's text
  ("cost of living in Canada" answered with a Germany passage). Library hits that name a different country are dropped;
  hits that name no country, or only India, are kept. US/USA/U.S./NZ/UAE/UK are read as countries; England, Scotland and Wales count as UK.
  The signed-in ask path gets the same check.
- PL-51: when the grounded answer declines, a signed-in turn, a PathLynks guest turn or a judged guest turn gets the model-only
  second opinion instead of the stock decline line. An unjudged guest keeps the decline (no raw guest text goes to the second call).
- VC-80: a follow-up such as "Which of these is cheapest?", "Which one is cheaper?", "inme placement kiska best hai?" or
  "isme salary kitni milti hai?" now carries the universities, careers or the compared pair from the previous answer
  (guest and signed-in). Carried names pass a strict filter: Latin letters only after NFKC, no instruction words, unchanged by the
  privacy redactor, never a name or school the student shared; at most 6 items, at most 200 added characters. Documents and steps lists
  are never carried as options.
- 80b3a7c7: test fix only (the A15a zero-persistence test questions now name Germany so its Germany fixture hit still fits).

Evidence:
- Engine full suite: 2556 tests, 2511 pass, 0 fail, 45 skip; tsc clean.
- apps/api: 1195 tests; 1194 pass before the A15a test fix, anonymous-zero-persistence.test.ts 37/37 after it.
- New test files: packages/engine/tests/country-kb-3dec.test.ts, packages/engine/tests/followup-vc80-3dec.test.ts (follow-up file 66 pass).
- Reviews: two blind reviewers each for the country/decline change and for VC-80 (guest-privacy and student-data paths). Findings fixed:
  US/NZ misses, India-only hits dropped, UK nations, signed-in ask path, unjudged guest text reaching the second call, homoglyph /
  fullwidth / Devanagari instruction text, the student's own names in signed-in picks, "which is better for CS?" not carried,
  bare-keyword picks ("Science", "Data"), documents and steps lists carried.
- Exposure scan of every line added since vidysea/main: nothing found.

Push: `git push vidysea HEAD:main` printed `7b238f15..80b3a7c7  HEAD -> main`, exit 0. Fast-forward, no force, no hook skipped.
Deploy: not read; gcloud sign-in on this laptop has expired. To be confirmed by live answers and the tester retests.

Known limits (not fixed in this push):
- City-only or local-language country names in a library hit ("Toronto", "Deutschland") are not read as a country, so such a hit is kept.
- A guest who forges a list with a person-like name as a heading can get that name carried back into their own next question.
- A pronoun follow-up ("iska matlab") can carry the first item of the previous answer.

## Push 2: 5e5411f2, "a student in <country>" keeps the country (3 Dec, after the Vidysea deploy check)

What: the Vidysea tester's "What is the monthly cost of living for a student in Canada?" was answered for India. The guest privacy floor
masks "a student in Canada" as [SCHOOL], and keepJudgedCountries restored countries only from [CITY]/[NAME]. It now restores an exact country
name from [SCHOOL] too (judge kept the word, destination cue, written once), and never when an institution word follows ("Canada Public
School"). Library hits about living in India (rupee/lakh figures, cost words next to "in India") no longer answer another country's ask.

Evidence:
- Engine: 2556 tests, 2510 pass, 1 fail, 45 skip; tsc clean. The failure is the TF-5 ReDoS timing test on classifyIntent (not in the
  diff); it passed 3 of 3 alone and also passes with the change stashed.
- apps/api 1195 pass, 0 fail.
- Two blind reviews (guest privacy path): no blocker. Fixed: country-led school names (an older leak in the [CITY] path), "in India" too
  broad, missing mixed-slot and hostile school-name tests.
- Exposure scan of the added lines since vidysea/main: nothing found.

Push: `git push vidysea HEAD:main` printed `80b3a7c7..5e5411f2  HEAD -> main`, exit 0. Fast-forward, no force, no hook skipped.
Deploy and live check: asked of the Vidysea tester session (gcloud sign-in expired here).
Known limit: a school literally named only after a country ("I study in Georgia") reads as the country; same trust level as the [CITY] restore.
