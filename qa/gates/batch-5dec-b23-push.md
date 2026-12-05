# Push record: B2-3, figure table for money facts that drift

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Decision D-213.
Asked for: scorecard fix order of 5 Dec, item B2-3. F9 and H4 gave different Germany blocked-account figures (€11,904 vs about 11,200).

## Push: 91a7adcf..HEAD (401a1c8c, 6e533134, D-213 entry, this record)

Push: `git push vidysea HEAD:main` -> `91a7adcf..824cf102  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- 6e533134, B2-3: one curated table in code, holding two rows. Each has an official https source and was checked on 5 Dec 2026:
  - Germany blocked account: €11,904 for the first year, at most €992 released a month;
  - UK student-visa living money: £1,570 a month in London, £1,203 outside, for up to 9 months.

  On a funds or living-cost ask about exactly one of these countries (English, Hinglish or Hindi), two things happen:
  - the model and web question carries the figure;
  - the reply ends with a fixed line in the reply's language with the figure and the link.

  No figure on:
  - crisis, helpline, stress or distress turns;
  - a "possible" screen verdict;
  - declines;
  - visa-fee or tuition-only asks;
  - asks naming two countries, another country or neither.

  PathLynks gets it too, because it is a fact and not a site tool.
- 401a1c8c: the push line for the 91a7adcf record.

Verified:
- b23 tests 10/10.
- Engine 2771 pass, 0 fail, 45 skip; API 1212/1212; type checks clean.
- Two blind sonnet reviews and one cycle-2 review found no blocker. Their missed asks and false positives are now tests.
- The graph tests fail with the wiring removed.
- Exposure scan of the added lines (91a7adcf..HEAD): no address, key or connection string.

Known limits:
- Pilot CPL cost, MBBS private fees and salaries are not in the table yet. They need trusted sources picked by Umesh.
- The Hindi lines have not been read by a Hindi speaker.
- A figure source turns a "no sourced answer" turn into "ok", the same as tool links do.

To retest (guest, either site):
- "जर्मनी में कितना खर्चा आएगा?" → the Hindi line with €11,904 and the link.
- "What is the cost of living in Germany for students?" → the same €11,904.
- "How much funds do I need for a UK student visa?" → £1,570 / £1,203.
- "Germany visa fee kitni hai" → no figure.
