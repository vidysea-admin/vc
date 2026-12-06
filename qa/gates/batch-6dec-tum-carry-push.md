# Push record: a follow-up carries German and Dutch technical universities by short name

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Asked for: Umesh, 6 Dec, "keep improving with /product-scorecard and
/maker ... dont stop".

## Push: 553da3c4..HEAD (d5f60c4f, 5259a409, this record)

Push: `git push vidysea HEAD:main` -> `553da3c4..07792b79  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- 5259a409 (engine): "Which of them is the cheapest?" after an answer naming "RWTH Aachen, TUM and Toronto" dropped Toronto, and after
  "TUM, RWTH and ..." carried the question's topic instead of the names. Cause: the check that keeps a student's own school out read the
  short name "TUM" as the Hinglish word "tum" (you) and dropped every name after it. Now:
  - "TUM" counts as a university only when it stands in a list (followed by a comma, "and", "or", a bracket or the end of a sentence);
    "TUM KAR SAKTE HO" or "TUM Stanford ..." is still the pronoun and still protects what follows;
  - RWTH Aachen, ETH Zurich and TU Munich, Berlin, Delft, Dresden, Darmstadt, Wien, Eindhoven and Dortmund are carried as one option each;
  - KIT, LMU, bare ETH and bare TU stay out (common acronyms); hyphenated uses ("TUM-based") are no option; "Technical University of
    Munich, also called TUM" is one option.
- d5f60c4f: the push line for the PL-29 record.

Never carried: any text next to a matched name. Only the fixed name itself travels; the guest path passes the redactor.

Verified:
- Engine 2801 pass, 0 fail, 45 skip; API 1217/1217; type check clean.
- Two blind sonnet reviews (false positives; privacy and hostile input), no blocker. Fixed with tests: KIT and LMU as acronyms, an
  all-caps pronoun "TUM", a duplicate of a full name and its short name, hyphenated uses, a two-word name across a line break.
- Exposure scan of the added lines (553da3c4..HEAD): no address, key or connection string.

Live check of 553da3c4 (6 Dec, guest API, PathLynks pre-prod), PL-29: 3 of 3 runs. "Which are good universities for MBA in USA?", then
"Which of them is the cheapest?": the follow-up answer compares all the universities named (Stanford, Harvard and Wharton; once also
Chicago Booth and MIT).

Known limit (also before this push): when names are carried, the PathLynks guest's topic-only library search keeps only fixed words
("options cheapest") and drops the country. The model and the web search get the full question with the names and the country.

To retest (guest): "Good universities for CS in Germany?" until the answer names TUM and RWTH Aachen, then "Which of them is the
cheapest?" -> the answer compares the named universities.
