#!/bin/bash
# Checker A cycle 1 round: ONE call of scripts/vc-testlock.sh. Sequential, no process fan-out.
B=D:/_chk_sounding_board_a; R=D:/vc/.worktrees/sounding-board; C=$B/c1; L=$C/logs; M=$C/m
mkdir -p $L; date -Iseconds > $L/00-start.txt
RAM=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,2)" | tr -d '\r')
VM=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory/1MB,2)" | tr -d '\r')
CF=$(powershell -NoProfile -Command "[math]::Round((Get-PSDrive C).Free/1GB,2)" | tr -d '\r')
echo "inside-lock ram_gb=$RAM commit_free_gb=$VM c_free_gb=$CF $(date -Iseconds)" > $L/00-resources.txt
run_tsx() { local dir=$1 log=$2; shift 2; (cd "$dir" && pnpm exec tsx --test --test-concurrency=1 --test-timeout=120000 --test-force-exit "$@") > $L/$log.log 2>&1; echo "$log exit=$? $(grep -E '^# (tests|pass|fail|skipped) ' $L/$log.log | tr '\n' ' ') $(date -Iseconds)" >> $L/01-summary.txt; }
# Round 1: the manifest's Pre-check commands, in the bound tree (read-only toward it)
for f in student-graph student-classify crisis-defaults capability-manifest loader pathlynks-tools routing-probe lang; do run_tsx $R/packages/engine r1-$f tests/$f.test.ts; done
run_tsx $R/packages/providers r1-providers-index tests/index.test.ts
run_tsx $R/apps/api r1-api-anon-zero tests/anonymous-zero-persistence.test.ts
(cd $R/apps/widget && node --test --test-concurrency=1 --test-timeout=60000 tests/voice.test.js) > $L/r1-widget-voice.log 2>&1; echo "r1-widget-voice exit=$? $(grep -E '^# (tests|pass|fail|skipped) ' $L/r1-widget-voice.log | tr '\n' ' ') $(date -Iseconds)" >> $L/01-summary.txt
(cd $R/packages/engine && pnpm run typecheck) > $L/r1-typecheck.log 2>&1; echo "r1-typecheck exit=$? $(date -Iseconds)" >> $L/01-summary.txt
# Round 2: probes. Same files on the OLD copy (9e86240f) and the NEW copy (7c8b8f53); outputs are diffed afterwards.
CHK_OUT=$L/c1-new.json run_tsx $B/new/packages/engine r2-c1probe-new tests/chk-c1-probe.test.ts
CHK_OUT=$L/c1-old.json run_tsx $B/base/packages/engine r2-c1probe-old tests/chk-c1-probe.test.ts
CHK_OUT=$L/a-new.json run_tsx $B/new/packages/engine r2-aprobe-new tests/chk-a-probe.test.ts
# Round 3: falsification. C7 first (the repaired item): OLD state red, NEW state green, then a single-hunk mutant in a copy of NEW.
run_tsx $M/c7old/packages/engine f-c7old-red --test-name-pattern="C7 no inline Devanagari" tests/lang.test.ts
run_tsx $M/c7new/packages/engine f-c7new-green --test-name-pattern="C7 no inline Devanagari" tests/lang.test.ts
for id in c7mut M1 M2 M3 M4 M5 M6a M6b M7a M7b MA2layers; do
  TEST=$(node -e "const s=JSON.parse(require('fs').readFileSync('$C/spec-c1.json','utf8')).find(x=>x.id==='$id');console.log(s.test)")
  PAT=$(node -e "const s=JSON.parse(require('fs').readFileSync('$C/spec-c1.json','utf8')).find(x=>x.id==='$id');console.log(s.pattern)")
  run_tsx $M/$id/packages/engine m-$id-green --test-name-pattern="$PAT" $TEST
  node $B/mut.mjs $C/spec-c1.json $id $M/$id >> $L/02-mutapply.txt 2>&1 || echo "$id APPLY-FAILED" >> $L/01-summary.txt
  run_tsx $M/$id/packages/engine m-$id-red --test-name-pattern="$PAT" $TEST
done
date -Iseconds > $L/99-end.txt
