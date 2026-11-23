#!/usr/bin/env bash
# runs INSIDE the shared test lock (one call). Checker B, cycle 1.
R=D:/vc/.worktrees/sounding-board
E=$R/qa/evidence/check-sounding-board-b-20261123/c1
K=D:/_chk_sounding_board_b
C=$K/cycle1
echo "lock-held start $(date -Iseconds)" | tee $E/00-start.txt
powershell -NoProfile -Command "\$o=Get-CimInstance Win32_OperatingSystem; 'free_ram_gb='+[math]::Round(\$o.FreePhysicalMemory/1MB,2); 'commit_free_gb='+[math]::Round(\$o.FreeVirtualMemory/1MB,2); 'free_C_gb='+[math]::Round((Get-PSDrive C).Free/1GB,2)" | tee -a $E/00-start.txt

echo "== 1 srcdiff (regex source + flags, old vs new)"
node $C/srcdiff.mjs $E/01-srcdiff.json > $E/01-srcdiff.log 2>&1; echo "srcdiff exit $?"

echo "== 2 differential probe through exploreQuestionReason / vetExploreDraft: OLD 9e86240f (base copy) vs NEW 7c8b8f53 (bound tree)"
cd $R/packages/engine
pnpm exec tsx $C/diffprobe.mts $K/base $R $E/02-diffprobe-new.json > $E/02-diffprobe-new.log 2>&1; echo "diffprobe new exit $?"

echo "== 2b falsification of C7 (old state red; copy F1 green then red after one hunk; also prepares F2)"
node $C/falsify.mjs > $E/08-falsify.log 2>&1; echo "falsify exit $?"

echo "== 3 probe teeth: same probe against F2 (class shrunk by one code point, in a copy)"
pnpm exec tsx $C/diffprobe.mts $K/base $K/F2 $E/03-diffprobe-F2.json > $E/03-diffprobe-F2.log 2>&1; echo "diffprobe F2 exit $? (3 expected)"

echo "== 4 engine tests on the bound tree"
pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/lang.test.ts tests/student-graph.test.ts tests/crisis-defaults.test.ts tests/routing-probe.test.ts tests/pathlynks-tools.test.ts > $E/04-engine.log 2>&1; echo "engine exit $?"
grep -E "^ℹ (tests|pass|fail|skipped|cancelled)" $E/04-engine.log
cd $R/apps/api
pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/anonymous-zero-persistence.test.ts > $E/05-api.log 2>&1; echo "api exit $?"
grep -E "^ℹ (tests|pass|fail|skipped|cancelled)" $E/05-api.log
cd $R/apps/widget
node --test --test-timeout=60000 tests/voice.test.js > $E/06-widget.log 2>&1; echo "widget exit $?"
grep -E "^ℹ (tests|pass|fail|skipped|cancelled)" $E/06-widget.log

echo "== 5 engine typecheck"
cd $R/packages/engine
pnpm run typecheck > $E/07-typecheck.log 2>&1; echo "typecheck exit $?"

echo "lock-held end $(date -Iseconds)" | tee -a $E/00-start.txt
