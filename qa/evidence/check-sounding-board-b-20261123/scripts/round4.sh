#!/usr/bin/env bash
# inside the lock: falsification re-runs (M7b2 clean pattern, MA1/MA2/MA3 anonymous layers), isolated copies
E=D:/vc/.worktrees/sounding-board/qa/evidence/check-sounding-board-b-20261123
date -Iseconds
source D:/_chk_sounding_board_b/scripts/floors.sh
if ! floors; then echo "BLOCKED-PROCESS: floor not met after 5 waits"; exit 3; fi
cd D:/_chk_sounding_board_b
node D:/_chk_sounding_board_b/scripts/runmut.mjs M7b2 MA1 MA2 MA3 > $E/mutants-run2.out 2>&1; echo "mutants2 exit $?"
mv $E/mutants-summary.json $E/mutants-summary-r4.json
date -Iseconds
