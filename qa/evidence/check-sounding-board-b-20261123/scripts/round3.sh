#!/usr/bin/env bash
# runs inside the lock: reference-hit candidate tests (.13-8) that the builder's selection did not name; bound tree, read-only runs
R=D:/vc/.worktrees/sounding-board
E=$R/qa/evidence/check-sounding-board-b-20261123
date -Iseconds
source D:/_chk_sounding_board_b/scripts/floors.sh
if ! floors; then echo "BLOCKED-PROCESS: floor not met after 5 waits"; exit 3; fi
cd $R/packages/engine
pnpm exec tsx --test --test-timeout=60000 --test-concurrency=1 --test-force-exit tests/claims-guard.test.ts tests/coach-first.test.ts tests/crisis-escalation.test.ts tests/index.test.ts tests/lang.test.ts tests/lk5.test.ts tests/navigate.test.ts tests/rank.test.ts tests/source-kind.test.ts tests/student-fact-extractor.test.ts > $E/r3-engine.log 2>&1; echo "engine-cand exit $?"
cd $R/apps/api
pnpm exec tsx --test --test-timeout=60000 --test-concurrency=1 --test-force-exit tests/chat.test.ts tests/chat-privacy.test.ts tests/chat-profile.test.ts tests/chat-rank.test.ts tests/chat-pathlynks.test.ts tests/voice-crisis-lang.test.ts tests/voice-crisis-turn.test.ts > $E/r3-api.log 2>&1; echo "api-cand exit $?"
date -Iseconds
