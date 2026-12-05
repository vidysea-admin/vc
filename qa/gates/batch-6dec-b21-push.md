# Push record: B2-1 step 1, instant lead line on guest turns

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Decision D-215, approved by Umesh on 6 Dec ("Lead line now, sentences next").
Asked for: scorecard fix order of 5 Dec, item B2-1. Speed is timed to the first useful words; full answers take 4 to 10 s.

## Push: 1bcd4c42..HEAD (9c4a9a38, 9735e01f, 6435dec1, D-215 entry, this record)

Push: `git push vidysea HEAD:main` -> `1bcd4c42..ae3a1bd7  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- 9735e01f: on a guest turn that reaches the library step, when an intent tool fits (B2-5), the engine reports a short line written by
  code plus at most two platform tool links. The guest route sends it as a server-sent event only when the request asks for
  `text/event-stream`, then the full answer as the same JSON body as before. The chat box asks for it, shows the line above the
  typing dots, and replaces it with the answer. Without the header, or with no lead, the API answers exactly as before.
- 6435dec1 (review fixes):
  - the line waits for the safety screen on the turn; none on a "possible" verdict or a screen outage;
  - more distress words suppress it;
  - the chat box's 130 s ceiling and close now also end a turn that hangs after its line.
- 9c4a9a38: the push line for the 1bcd4c42 record.

Never in the line: the guest's own words, model text, a link outside the tool catalog. Never on crisis, distress, sign-in,
off-topic or signed-in turns. Never stored or logged.

Verified:
- Engine 2786 pass, 0 fail, 45 skip; API 1217/1217; widget 349 pass, 0 fail, 9 skip; type checks clean.
- Two blind sonnet reviews, no blocker. Both should-fix items (lead before a model-screen crisis verdict; stream read outside the
  timeout) are fixed with tests; the screen-gate test fails with the gate removed.
- Exposure scan of the added lines (1bcd4c42..HEAD): no address, key or connection string.

Known limits:
- Only turns with an intent tool get a line; other turns still show the first words with the full answer.
- The widget is tested against a fake page; a real-browser pass follows the live check.
- The widget file is cached by sites (WIDGET_CACHE), so some visitors get the new chat box only after the cache expires.
- Step 2 (the checked answer streamed sentence by sentence) is not in this push.

To retest (guest, Vidysea dev): "What is the EMI on an education loan?" → a short line with the loan tool shows first, then the answer.
"I am stressed about exams" → no line.
