#!/bin/bash
export TEMP=D:/_chk_widget_extras/tmp TMP=D:/_chk_widget_extras/tmp
bash D:/_chk_widget_extras/gate.sh || exit 3
S=D:/_chk_widget_extras; OUT=$S/out/fals.txt; : > $OUT
SRC=D:/vc/.worktrees/widget-extras
echo "head=$(git -C $SRC rev-parse HEAD) start=$(date -Iseconds)" >> $OUT
for ID in W5 W6 W7 W8 W9 W10 W11 W12 W13; do
  FILE=$(node $S/mut.js list | awk -F'\t' -v id=$ID '$1==id{print $2}'); PAT=$(node $S/mut.js list | awk -F'\t' -v id=$ID '$1==id{print $3}')
  D=$S/m/$ID; rm -rf $D; mkdir -p $D; cp -r $SRC/apps/widget $D/widget; rm -rf $D/widget/node_modules
  cd $D/widget || exit 1
  node --test --test-timeout=90000 --test-force-exit --test-name-pattern="$PAT" tests/$FILE > $S/out/$ID.green 2>&1; GE=$?
  node $S/mut.js $ID $D/widget/src/vc-widget.js >> $OUT 2>&1 || { echo "$ID: MUTATION NOT APPLIED" >> $OUT; continue; }
  node --test --test-timeout=90000 --test-force-exit --test-name-pattern="$PAT" tests/$FILE > $S/out/$ID.red 2>&1; RE=$?
  GP=$(grep -E "^ℹ pass " $S/out/$ID.green | awk '{print $3}'); GF=$(grep -E "^ℹ fail " $S/out/$ID.green | awk '{print $3}'); GS=$(grep -E "^ℹ skipped " $S/out/$ID.green | awk '{print $3}')
  RP=$(grep -E "^ℹ pass " $S/out/$ID.red | awk '{print $3}'); RF=$(grep -E "^ℹ fail " $S/out/$ID.red | awk '{print $3}')
  MSG=$(grep -E -m2 "^\s+(error|message): |AssertionError" $S/out/$ID.red | sed 's/^\s*//' | cut -c1-260 | tr '\n' '|')
  echo "RESULT $ID $FILE '$PAT' before: exit=$GE pass=$GP fail=$GF skip=$GS | after: exit=$RE pass=$RP fail=$RF | $MSG" >> $OUT
done
echo "done $(date -Iseconds)" >> $OUT
