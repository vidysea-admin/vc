# Push record: PathLynks tool links, Hindi self-description, search results kept visible on a phone

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Asked for: Umesh, 6 Dec, priority list (platform actions in the
browser; every ask opens the right platform page; Hindi), and "keep improving with /product-scorecard and /maker ... dont stop".

## Push: e2613cb1..HEAD (f9400300, d0d4f89a, e05cb9dc, this record)

Push: `git push vidysea HEAD:main` -> `e2613cb1..abd624b1  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- d0d4f89a (engine), from the PathLynks guest retest on e2613cb1:
  - PL-56: PathLynks career and stream asks now name the Career Discovery quiz (/discover) and the Career Library
    (/career-library). Until now the PathLynks column of the intent table was empty, so a link came only when the judge picked
    one. Vidysea tools never appear on PathLynks.
  - PL-57: a "what should I do first / pehle kya karu / पहले क्या करूँ" follow-up takes the tools of the earlier question (a closed
    list of phrases; an earlier stress or visa-fee question carries nothing).
  - Tool lines sit above the guest sign-in invite; a page the reply already names is not added again; no second sign-in sentence.
  - PL-41: "what can you do" asked in Hindi or Hinglish gets the whole self-description in that language (PathLynks and Vidysea),
    same page links. Only links on the site's own address are carried into the translated text.
- e05cb9dc (widget), SS-4 from the Vidysea 375 px retest: when the chat opens the site search and the page reopens the chat, on a
  screen 480 px wide or less the chat stays closed so the results are visible, and a note above the chat button says what was
  opened. Tapping it opens the chat with the turns. No note to show → the chat opens as before. Wider screens unchanged.
- f9400300: the push line for the e2613cb1 record.

Verified:
- Engine 2800 pass, 0 fail, 45 skip; API 1217/1217; widget 357 pass, 0 fail, 9 skip; type checks clean.
- Engine change: two blind sonnet reviews, no blocker. Fixed with tests: a path before a Devanagari full stop or a colon; links
  off the Vidysea site in the translated text; a possible second sign-in sentence.
- Widget change: one fresh sonnet review, no blocker. Fixed with a test: on a phone with no note to show, nothing was shown.
- Exposure scan of the added lines (e2613cb1..HEAD): no address, key or connection string.

Known limits:
- The Hindi and Hinglish self-description texts are not yet read by a Hindi speaker.
- The widget file is cached by sites (WIDGET_CACHE), so some visitors get the new chat box only after the cache expires.

Correction to qa/gates/batch-6dec-level-and-links-push.md: its known limit "the home page on a first visit shows no chat box (a
timing fault in the Vidysea site's own code)" was wrong. Rechecked the same day with enough free memory on the laptop: the chat box
shows on a first visit. The earlier miss came from the test browser being starved of memory. No note goes to the Vidysea team.

To retest (guest):
- PathLynks: "मुझे कंप्यूटर में रुचि है, 10वीं के बाद क्या करूँ?" → the reply names /discover. "I have no clarity about my career",
  then "Okay, what should I do first?" → the follow-up names /discover. "नमस्ते, आप क्या कर सकते हैं?" → the whole answer in Hindi.
- Vidysea at 375 px: "i want btech from germany" → the search opens, the chat stays closed, a note above the button.
