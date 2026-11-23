#!/bin/bash
# Checker A round: runs inside ONE call of scripts/vc-testlock.sh. Sequential, no process fan-out.
B=D:/_chk_sounding_board_a
R=D:/vc/.worktrees/sounding-board
L=$B/logs
mkdir -p $L $B/m
date -Iseconds > $L/00-start.txt

# free RAM / C: read once, first thing inside the lock
for i in 1 2 3 4 5 6; do
  RAM_KB=$(powershell -NoProfile -Command "(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory" | tr -d '\r')
  CFREE=$(powershell -NoProfile -Command "[math]::Round((Get-PSDrive C).Free/1GB,1)" | tr -d '\r')
  echo "read$i ram_kb=$RAM_KB c_free_gb=$CFREE $(date -Iseconds)" >> $L/00-resources.txt
  OKRAM=$(node -e "console.log(Number('$RAM_KB')>=3145728 && Number('$CFREE')>=6 ? 'ok':'low')")
  [ "$OKRAM" = "ok" ] && break
  [ $i -eq 6 ] && { echo "BLOCKED-PROCESS resources" >> $L/00-resources.txt; exit 9; }
  sleep 60
done

run_tsx() { # dir, logname, args...
  local dir=$1 log=$2; shift 2
  (cd "$dir" && pnpm exec tsx --test --test-timeout=120000 --test-force-exit "$@") > $L/$log.log 2>&1
  echo "$log exit=$? $(grep -E '^# (tests|pass|fail|skipped) ' $L/$log.log | tr '\n' ' ')" >> $L/01-summary.txt
}

# ---- Round 1: the manifest's verify commands, in the bound tree (read-only toward it) ----
for f in student-graph student-classify crisis-defaults capability-manifest loader pathlynks-tools routing-probe; do
  run_tsx $R/packages/engine r1-$f tests/$f.test.ts
done
run_tsx $R/packages/providers r1-providers-index tests/index.test.ts
run_tsx $R/apps/api r1-api-anon-zero tests/anonymous-zero-persistence.test.ts

# ---- Round 2: my hostile probe, in the verified-identical copy ----
CHK_OUT=$B/probe-out.json run_tsx $B/base/packages/engine r2-probe tests/chk-a-probe.test.ts

# ---- Round 3: falsification, one copy per mutant, green before / red after ----
for id in "$@"; do
  M=$B/m/$id
  rm -rf $M 2>/dev/null; mkdir -p $M/packages/engine
  cp -r $B/base/packages/engine/src $B/base/packages/engine/tests $B/base/packages/engine/package.json $B/base/packages/engine/tsconfig.json $M/packages/engine/
  cp -r $B/base/skills $M/skills; cp $B/base/tsconfig.base.json $M/
  cmd //c "mklink /J $(cygpath -w $M/packages/engine/node_modules) $(cygpath -w $R/packages/engine/node_modules)" > /dev/null
  rm -f $M/packages/engine/tests/chk-a-probe.test.ts
  TEST=$(node -e "const s=JSON.parse(require('fs').readFileSync('$B/spec.json','utf8')).find(x=>x.id==='$id');console.log(s.test)")
  PAT=$(node -e "const s=JSON.parse(require('fs').readFileSync('$B/spec.json','utf8')).find(x=>x.id==='$id');console.log(s.pattern)")
  run_tsx $M/packages/engine m-$id-green --test-name-pattern="$PAT" $TEST
  node $B/mut.mjs $B/spec.json $id $M >> $L/02-mutapply.txt 2>&1 || echo "$id APPLY-FAILED" >> $L/01-summary.txt
  run_tsx $M/packages/engine m-$id-red --test-name-pattern="$PAT" $TEST
done
date -Iseconds > $L/99-end.txt
