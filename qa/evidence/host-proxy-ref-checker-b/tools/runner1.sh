#!/usr/bin/env bash
R=D:/vc/.worktrees/host-proxy-ref
E=$R/qa/evidence/host-proxy-ref-checker-b
echo "start $(date -Iseconds)" > $E/run1.status
pnpm -C $R/apps/api exec tsx --test --test-timeout=60000 --test-force-exit tests/host-proxy-contract.test.ts > $E/run1-contract.log 2>&1
echo "contract exit=$? $(date -Iseconds)" >> $E/run1.status
pnpm -C $R/apps/api exec tsc --noEmit > $E/run1-tsc.log 2>&1
echo "tsc exit=$? $(date -Iseconds)" >> $E/run1.status
node --check $R/apps/widget/host-proxy/vc-host-proxy.js > $E/run1-check.log 2>&1
echo "nodecheck exit=$? $(date -Iseconds)" >> $E/run1.status
(cd $R/apps/widget && node --test --test-timeout=60000 --test-force-exit tests/config.test.js) > $E/run1-config.log 2>&1
echo "config exit=$? $(date -Iseconds)" >> $E/run1.status
echo "RUN1-DONE" >> $E/run1.status
bash C:/Users/Lenovo/AppData/Local/Temp/claude/d07d3b0535c71b0b/bc92182c-0fa9-4f91-ab58-ed580a3c8ff8/scratchpad/runner2.sh
