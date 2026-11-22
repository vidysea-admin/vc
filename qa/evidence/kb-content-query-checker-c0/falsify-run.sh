#!/bin/bash
# usage: falsify-run.sh <name> <check> <file> <old> <new>   (one exact single-occurrence replacement in a throwaway copy)
set -u
PKG=d:/vc/.worktrees/kb-content-query/mcp/university-kb
E=d:/vc/.worktrees/kb-content-query/qa/evidence/kb-content-query-checker-c0
D=$PKG/node_modules/.c0-falsify/$1
mkdir -p "$D" && cp -r $PKG/src $PKG/tests $PKG/kb-fixture $PKG/package.json $PKG/tsconfig.json "$D"/
echo "--- $1 green-before (copy, unedited)"
C0_SRC="$D/src" pnpm --dir $PKG exec tsx $E/falsify-checks.ts $2; echo "exit $?"
OLD="$4" NEW="$5" F="$D/src/$3" node -e '
const fs=require("fs");const s=fs.readFileSync(process.env.F,"utf8");const o=process.env.OLD;const n=s.split(o).length-1;
if(n!==1){console.log("EDIT FAILED: occurrences="+n);process.exit(3)}
fs.writeFileSync(process.env.F,s.replace(o,()=>process.env.NEW));console.log("edited "+process.env.F.split("/").slice(-2).join("/"))'
echo "--- $1 red-after"
C0_SRC="$D/src" pnpm --dir $PKG exec tsx $E/falsify-checks.ts $2; echo "exit $?"
