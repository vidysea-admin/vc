#!/bin/bash
# Checker A retry 1: ONE call of scripts/vc-testlock.sh, sequential, node --test-concurrency=1.
B=D:/_chk_sounding_board_a
R=D:/vc/.worktrees/sounding-board
L=$B/logs-r1
mkdir -p $L $B/m
date -Iseconds > $L/00-start.txt
readres() {
  RAM=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,2)" | tr -d '\r')
  VM=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory/1MB,2)" | tr -d '\r')
  CF=$(powershell -NoProfile -Command "[math]::Round((Get-PSDrive C).Free/1GB,2)" | tr -d '\r')
  echo "$1 ram_gb=$RAM commit_free_gb=$VM c_free_gb=$CF $(date -Iseconds)" >> $L/00-resources.txt
  node -e "process.exit(Number('$RAM')>=1.5 && Number('$VM')>=4 && Number('$CF')>=6 ? 0:1)"
}
for i in 1 2 3 4 5 6; do
  readres "round1-read$i" && break
  [ $i -eq 6 ] && { echo "BLOCKED-PROCESS resources" >> $L/00-resources.txt; exit 9; }
  sleep 60
done
run_tsx() { # dir, logname, args...
  local dir=$1 log=$2; shift 2
  (cd "$dir" && pnpm exec tsx --test --test-concurrency=1 --test-timeout=180000 --test-force-exit "$@") > $L/$log.log 2>&1
  echo "$log exit=$? $(grep -E '^# (tests|pass|fail|skipped) ' $L/$log.log | tr '\n' ' ') $(date -Iseconds)" >> $L/01-summary.txt
}
# Round A: hostile probe in the verified copy
CHK_OUT=$B/probe-out.json run_tsx $B/base/packages/engine r2-probe tests/chk-a-probe.test.ts
# Round B: falsification, one copy per mutant, green before / red after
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
readres "round2-pre-verify"
# Round C: the manifest's verify commands in the bound tree (read-only toward it)
for f in student-graph student-classify crisis-defaults capability-manifest loader pathlynks-tools routing-probe; do
  run_tsx $R/packages/engine r1-$f tests/$f.test.ts
done
run_tsx $R/packages/providers r1-providers-index tests/index.test.ts
run_tsx $R/apps/api r1-api-anon-zero tests/anonymous-zero-persistence.test.ts
readres "end"
date -Iseconds > $L/99-end.txt
