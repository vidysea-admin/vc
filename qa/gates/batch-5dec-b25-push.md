# Push record: B2-5, guest tool links by intent

Written: before the push (the push line is added after it).
Answered: standing release order D-151 (validated features). Decision D-212.
Asked for: scorecard fix order of 5 Dec, Ease row (80% or more of non-stress guest answers carry a relevant link or card).

## Push: 73acc77a..HEAD (20276c7b, f0d54492, D-212 entry, this record)

Push: `git push vidysea HEAD:main` -> `73acc77a..91a7adcf  HEAD -> main` (company GitHub account, this call only). This line was
added after the push, in a local commit.

What:
- f0d54492, B2-5: a Vidysea guest answer gets at most two of the site's own tools, picked by the question's intent:
  - career → Career Discovery quiz and Career Library;
  - field or course choice → Discover and Course Compare;
  - tests → test requirements;
  - visa → visa readiness;
  - scholarships, loans and costs → their calculators;
  - finding a place to study → the finders.

  The table reads English, Hinglish and Hindi. The guest judge's valid pick still comes first. The table fills in when the judge picks
  nothing, times out or is down.
- 20276c7b: push line for the 73acc77a record.

Verified:
- On the 92ac3083 guest retest questions, 61 of 67 turns carry a Vidysea link (was 14). The rest are four off-topic declines, one
  stress turn and "what is CUET".
- Engine 2761 pass, 0 fail, 45 skip; API 1212/1212; type checks clean.
- Two blind sonnet reviews found no blocker. Their false-positive and missed-ask cases are now tests. The graph tests fail with the
  wiring removed.
- Exposure scan of the added lines (73acc77a..HEAD): no address, key or connection string.

Known limits:
- PathLynks is unchanged (judge pick only).
- "Germany vs UK for masters" leads with College Compare.
- "what is the ACT" (with no score, exam or test word) gets no test tool.
- CUET and other Indian entrance tests have no tool.

To retest (Vidysea guest):
- "How do I become a pilot?" → the Career Discovery and Career Library lines, plus cards.
- Then "kitni fees lagegi?" → the cost calculator line.
- "12वीं के बाद क्या करूं" → the Career Discovery and Career Library lines.
- "koi acchi movie suggest karo" → the decline, with no tool.
