#!/usr/bin/env bash
# phase 2 of the checker-B round: express probe, then per-mutant green-before / edit / red-after in isolated copies
SCR=C:/Users/Lenovo/AppData/Local/Temp/claude/d07d3b0535c71b0b/bc92182c-0fa9-4f91-ab58-ed580a3c8ff8/scratchpad
R=D:/vc/.worktrees/host-proxy-ref
E=$R/qa/evidence/host-proxy-ref-checker-b
mkdir -p $E/mut
echo "phase2 start $(date -Iseconds)" >> $E/run1.status
node $SCR/probe-express.cjs > $E/probe-express.log 2>&1
echo "probe exit=$? $(date -Iseconds)" >> $E/run1.status
for id in m01 m02 m03 m04 m05 m06 m07 m08 m09 m10 m11 m12 m12b m13 m14 m15 m16 m17; do
  C=$SCR/cb/$id
  PAT=$(node -e "const m=JSON.parse(require('fs').readFileSync('$SCR/mutants.json','utf8')).find(x=>x.id==='$id');process.stdout.write(m.pat)")
  pnpm -C $C/apps/api exec tsx --test --test-timeout=60000 --test-force-exit "--test-name-pattern=$PAT" tests/host-proxy-contract.test.ts > $E/mut/$id-green.log 2>&1
  G=$?
  node $SCR/edit.mjs $SCR/mutants.json $id $C > $E/mut/$id-edit.log 2>&1
  EE=$?
  diff -r -q $R/apps $C/apps --exclude=node_modules > $E/mut/$id-diff.log 2>&1
  diff -u $R/$(node -e "const m=JSON.parse(require('fs').readFileSync('$SCR/mutants.json','utf8')).find(x=>x.id==='$id');process.stdout.write(m.file)") $C/$(node -e "const m=JSON.parse(require('fs').readFileSync('$SCR/mutants.json','utf8')).find(x=>x.id==='$id');process.stdout.write(m.file)") > $E/mut/$id-edit.diff 2>&1
  pnpm -C $C/apps/api exec tsx --test --test-timeout=60000 --test-force-exit "--test-name-pattern=$PAT" tests/host-proxy-contract.test.ts > $E/mut/$id-red.log 2>&1
  Rr=$?
  echo "$id green_exit=$G edit_exit=$EE red_exit=$Rr $(date -Iseconds)" >> $E/mut/summary.txt
done
echo "RUN2-DONE $(date -Iseconds)" >> $E/run1.status
