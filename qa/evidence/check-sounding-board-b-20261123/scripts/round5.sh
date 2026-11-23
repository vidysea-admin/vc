#!/usr/bin/env bash
# inside the lock: anonymous layer probe on the intact copy and on the both-layers-removed copy (MA3); plus C7 on a base-commit copy
E=D:/vc/.worktrees/sounding-board/qa/evidence/check-sounding-board-b-20261123
date -Iseconds
source D:/_chk_sounding_board_b/scripts/floors.sh
if ! floors; then echo "BLOCKED-PROCESS: floor not met after 5 waits"; exit 3; fi
for c in probecopy MA3; do
  cp D:/_chk_sounding_board_b/probe/zz-probe-anon.test.ts D:/_chk_sounding_board_b/$c/packages/engine/tests/zz-probe-anon.test.ts
  cd D:/_chk_sounding_board_b/$c/packages/engine
  PROBE_OUT=$E/probe-anon-$c.json pnpm exec tsx --test --test-timeout=120000 --test-concurrency=1 --test-force-exit tests/zz-probe-anon.test.ts > $E/probe-anon-$c.log 2>&1; echo "$c anon probe exit $?"
done
date -Iseconds
