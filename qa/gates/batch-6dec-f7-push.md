# Push record: "Also, what is UCAT?" after a Canada question is answered as a new question

Written: before the push. The push line is added after it.
Answered: standing release order D-151 (validated features). Asked for: Umesh, 6 Dec, "keep improving with /product-scorecard and
/maker ... dont stop".

## Push: 07792b79..HEAD (42593479, 36390999, this record)

Push: `git push vidysea HEAD:main` -> `07792b79..d7c0b128  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- 36390999 (engine): "Also / And / aur, what is <ACRONYM>?" (and "aur UCAT kya hai?") is no longer rewritten with the earlier
  country ("(for studying in Canada)") or the earlier question, and runs no context-judge call, when the acronym appeared in no
  earlier question or answer. A same-topic follow-up keeps its carry ("what about fees?", "the cost there?", "And what is IT?",
  and an acronym the earlier answer brought in, such as SDS or PGWP in a Canada answer).
- 42593479: the push line for the TUM carry record.

Verified:
- Engine 2803 pass, 0 fail, 45 skip; API 1217/1217; type check clean.
- One fresh sonnet review (the change only removes a carry), no blocker; its minors fixed with tests.
- Exposure scan of the added lines (07792b79..HEAD): no address, key or connection string.

Known limits:
- A lowercase acronym ("also what is ucat?") still carries the country.
- Live check of 07792b79 (TUM carry): the follow-up compares the named universities when the answer writes "TU Munich, RWTH Aachen,
  TU Berlin" (Vidysea dev). When the live answer lists "TUM, RWTH Aachen, and KIT", the follow-up stayed generic on both sites,
  although the resolver carries "(among TUM, RWTH Aachen in Germany)" for that text locally and neither redactor changes "TUM",
  "RWTH Aachen" or "KIT". Cause not found yet; the next carry unit looks at the live answer text the resolver received.

To retest (guest): "What IELTS score do I need for Canada?", then "Also, what is UCAT?" -> the answer explains UCAT with no Canada
framing.
