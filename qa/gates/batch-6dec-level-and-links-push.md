# Push record: site search level filter, and own-site links as named buttons

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Asked for: Umesh, 6 Dec, priority list items 1-2 ("platform actions
actually work in the browser"; "every ask opens the right platform page with filters"), go-ahead "/maker continue" for items 2 and 3
of the Chrome findings.

## Push: ae3a1bd7..HEAD (8c37a8c1, 853a49a0, 3b5ed89b, this record)

Push: `git push vidysea HEAD:main` -> `ae3a1bd7..e2613cb1  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- 853a49a0:
  - The Vidysea search link built from closed lists now also sets the site's own "Program type" filter: `&degree_level=Bachelor`,
    `Master` or `Doctorate` when one study level is found. No level, no filter. Checked live on dev-new before the build:
    `degree_level=Bachelor` shows the Bachelor filter badge on the search page. M.Pharm now counts as a Master's.
  - In the chat box, a bare address of one of the reply's own sources on the page's own site leaves the reply text and becomes a
    same-tab button named after the source ("University Finder"), as the bracketed form already did. A page a card already opens
    gets no second button. Any other address stays plain text.
- 3b5ed89b: a test address built from parts (no change in behaviour).
- 8c37a8c1: the push line for the ae3a1bd7 record.

Never in the link: any word of the student's own text (closed lists only). The chat box writes text only with textContent; a button
only ever opens the source's own path on the page's own site.

Verified:
- Engine 2787 pass, 0 fail, 45 skip; API 1217/1217; widget 353 pass, 0 fail, 9 skip; type checks clean.
- The new widget tests fail on the old widget file.
- Two blind sonnet reviews, no blocker. Fixed with tests: an address at the start of a line; a carded page took a button slot;
  M.Pharm read as a Bachelor's.
- Exposure scan of the added lines (ae3a1bd7..HEAD): no address, key or connection string.

Known limits:
- The widget file is cached by sites (WIDGET_CACHE), so some visitors get the new chat box only after the cache expires.
- A link removed mid-sentence can leave slightly awkward text ("see, and"); today's tool lines carry the address at the line end.
- The home page on a first visit shows no chat box: a timing fault in the Vidysea site's own code (next/script `onReady` not
  called for the second mount while the file is loading). Note for the Vidysea team prepared; not a VC change.

To retest (guest, Vidysea dev): "i want btech from germany" → the search page opens with Germany and the Bachelor filter set.
"masters in computer science in Canada" on the search page → results change with Master set, no reload. A tool line shows a
named button, not a raw address.
