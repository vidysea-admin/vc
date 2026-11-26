#!/bin/bash
# usage: run.sh <srcfile rel to apps/api/src> <testfile rel to apps/api> <find> <replace> <label>
S=C:/Users/Lenovo/AppData/Local/Temp/claude/d07d3b0535c71b0b/4726688b-6f93-4abc-b310-45accdf1bf3e/scratchpad
B=$S/base; W=D:/vc/.worktrees/signed-in-token-hook
f=$B/$1; orig=$W/$1
if [ -n "$3" ]; then node $S/mut.cjs "$f" "$4" "$5" || exit 2; fi
cd $B/apps/api
bash $W/scripts/vc-testlock.sh timeout 240 pnpm exec tsx --test $2 > $S/out-$6.txt 2>&1
echo "$6 exit=$?"; grep -E "^ℹ (pass|fail)" $S/out-$6.txt; grep -E "^s*✖|^s*not ok" $S/out-$6.txt | head -8 | cut -c1-200
[ -n "$3" ] && cp "$orig" "$f"
