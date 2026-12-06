# Push record: a guest follow-up carries Wharton (PL-29)

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Asked for: Umesh, 6 Dec, "keep improving with /product-scorecard and
/maker ... dont stop".

## Push: abd624b1..HEAD (65b716bc, 45d6d5d0, this record)

Push: `git push vidysea HEAD:main` -> `abd624b1..553da3c4  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- 45d6d5d0 (engine), PL-29 from the PathLynks guest retest on e2613cb1: "Which of them is the cheapest?" after an answer naming
  "Stanford, Harvard, and Wharton" carried only Stanford and Harvard. Six short names are added to the fixed list (Wharton, INSEAD,
  EPFL, RWTH, HKUST, Tsinghua). Names that are also a crypto ticker, a surname or a region (ETH, Cornell, Purdue, Kellogg,
  Northwestern) are left out; tests prove they are not carried.
- 65b716bc: the push line for the abd624b1 record.

Never carried: any text next to a matched name. Only the fixed name itself travels; the guest path passes the redactor.

Verified:
- Engine 2801 pass, 0 fail, 45 skip; API 1217/1217; type check clean.
- Two blind sonnet reviews (false positives; hostile context and privacy), no blocker. Fixed with tests: ETH, Cornell, Purdue,
  Kellogg and Northwestern carried by mistake.
- Exposure scan of the added lines (abd624b1..HEAD): no address, key or connection string.

Live check of abd624b1 (6 Dec, guest API, PathLynks pre-prod): PL-56, PL-57 and PL-41 pass (quiz and Career Library links on a
Hindi career ask and on the "what should I do first" follow-up; the self-description wholly in Hindi). The first round, started
as soon as one new answer was seen, still reached old instances for two of the three cases.

Not checked live: SS-4 (the chat stays closed on a phone after opening the search). In a headless and in a visible test browser
the dev site's search page stayed blank (page loaded, content 0 px tall, no failed request) for up to 2 minutes, at 375 px and at
1280 px, also when opened directly without the chat. Left for a real phone or the Vidysea tester session.

To retest (guest, PathLynks): "Which are good universities for MBA in USA?", then "Which of them is the cheapest?" → the answer
compares Stanford, Harvard and Wharton.
