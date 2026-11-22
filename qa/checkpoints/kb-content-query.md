# Checkpoint - kb-content-query, cycle 0, checker c0 (single coordinator)
Code identity: d7f95b99 (src/source-kind.ts, src/kb-client.ts, tests, .env.example). Runtime: node via tsx, win32. Lock: none (single files and the package folder).
- b1-probe.ts over createStudentKbPort + the real read client: 39 cases x 2 clients = 78 requests; all subset-in-order; none empty for non-blank text.
- b2-probe.ts timer instrument: 33 cases + ask/route + 5 real hangs; matrix in the verdict.
- b3-probe.ts: anonymous keys search,sources; diff paths clean.
- tsx --test "tests/*.test.ts" in mcp/university-kb: 118 pass, 0 fail, 0 skipped; tsc --noEmit kb and api exit 0; engine student-graph 142 pass; api main.test 16 pass.
- live-probe.ts, 10 questions, read-only: live-probe.run1-default-cap.jsonl and live-probe.run2-cap15000.jsonl.
- falsify-c0.out.txt: 3 own falsifications, green before and red after.
Reuse only while the two src files, kb-fixture and the KnowledgeBase deploy are unchanged.
