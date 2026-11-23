#!/usr/bin/env bash
# runs inside the lock
R=D:/vc/.worktrees/sounding-board
E=D:/vc/.worktrees/sounding-board/qa/evidence/check-sounding-board-b-20261123
date -Iseconds
powershell -NoProfile -Command "\$o=Get-CimInstance Win32_OperatingSystem; 'free_ram_gb='+[math]::Round(\$o.FreePhysicalMemory/1MB,2); 'free_C_gb='+[math]::Round((Get-PSDrive C).Free/1GB,2)"
cd $R/packages/engine
pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/student-classify.test.ts tests/student-graph.test.ts tests/crisis-defaults.test.ts tests/capability-manifest.test.ts tests/loader.test.ts tests/pathlynks-tools.test.ts tests/routing-probe.test.ts > $E/r1-engine.log 2>&1; echo "engine exit $?"
cd $R/packages/providers
pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/index.test.ts > $E/r1-providers.log 2>&1; echo "providers exit $?"
cd $R/apps/api
pnpm exec tsx --test --test-timeout=60000 --test-force-exit tests/anonymous-zero-persistence.test.ts > $E/r1-api.log 2>&1; echo "api exit $?"
date -Iseconds
