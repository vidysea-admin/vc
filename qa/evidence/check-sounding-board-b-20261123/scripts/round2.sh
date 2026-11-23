#!/usr/bin/env bash
# runs inside the lock: probe + falsification mutants (all in copies under D:/_chk_sounding_board_b)
E=D:/vc/.worktrees/sounding-board/qa/evidence/check-sounding-board-b-20261123
date -Iseconds
powershell -NoProfile -Command "\$o=Get-CimInstance Win32_OperatingSystem; 'free_ram_gb='+[math]::Round(\$o.FreePhysicalMemory/1MB,2); 'free_C_gb='+[math]::Round((Get-PSDrive C).Free/1GB,2)"
if [ ! -d D:/_chk_sounding_board_b/probecopy ]; then
  powershell -NoProfile -File D:/_chk_sounding_board_b/scripts/mkcopy.ps1 -Name probecopy
  cp D:/_chk_sounding_board_b/probe/zz-probe-b.test.ts D:/_chk_sounding_board_b/probecopy/packages/engine/tests/zz-probe-b.test.ts
fi
cd D:/_chk_sounding_board_b/probecopy/packages/engine
PROBE_OUT=$E/probe-out.json pnpm exec tsx --test --test-timeout=120000 --test-force-exit tests/zz-probe-b.test.ts > $E/probe-run.log 2>&1; echo "probe exit $?"
cd D:/_chk_sounding_board_b
node D:/_chk_sounding_board_b/scripts/runmut.mjs > $E/mutants-run.out 2>&1; echo "mutants exit $?"
date -Iseconds
