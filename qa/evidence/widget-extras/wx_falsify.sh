#!/bin/bash
# One lock call. For each mutant: a fresh copy of apps/widget from the falsify worktree, the named tests run on the UNMUTATED copy (green), the mutant applied, the same tests run again (red).
# usage (inside vc-testlock): bash falsify.sh <falsify worktree> <out file>
WT="$1"; OUT="$2"; SCR="$(dirname "$0")"
: > "$OUT"
echo "falsify head c98fb9c at $(date -Iseconds)" >> "$OUT"
for ID in W5 W6 W7 W8 W9a W10 W11 W12 W13; do
  FILE=$(node "$SCR/wx_mut.js" list | awk -F'\t' -v id="$ID" '$1==id{print $2}')
  PAT=$(node "$SCR/wx_mut.js" list | awk -F'\t' -v id="$ID" '$1==id{print $3}')
  D="$WT/_m/$ID"; rm -rf "$D"; mkdir -p "$D/apps"; cp -r "$WT/apps/widget" "$D/apps/widget"
  cd "$D/apps/widget" || exit 1
  node --test --test-timeout=60000 --test-force-exit --test-name-pattern="$PAT" "tests/$FILE" > "$OUT.$ID.green" 2>&1; GE=$?
  node "$SCR/wx_mut.js" "$ID" "$D/apps/widget/src/vc-widget.js" >> "$OUT" 2>&1; ME=$?
  if [ $ME -ne 0 ]; then echo "$ID: MUTATION NOT APPLIED (exit $ME)" >> "$OUT"; continue; fi
  node --test --test-timeout=60000 --test-force-exit --test-name-pattern="$PAT" "tests/$FILE" > "$OUT.$ID.red" 2>&1; RE=$?
  GP=$(grep -E "^ℹ pass " "$OUT.$ID.green" | awk '{print $3}'); GF=$(grep -E "^ℹ fail " "$OUT.$ID.green" | awk '{print $3}')
  RP=$(grep -E "^ℹ pass " "$OUT.$ID.red" | awk '{print $3}'); RF=$(grep -E "^ℹ fail " "$OUT.$ID.red" | awk '{print $3}')
  FIRST=$(grep -E "^\s*✖ .*T-073" "$OUT.$ID.red" | head -2 | sed 's/^\s*//' | tr '\n' ';')
  MSG=$(grep -E -m1 "^\s+(error|message): " "$OUT.$ID.red" | sed 's/^\s*//' | cut -c1-230)
  echo "RESULT $ID file=$FILE pattern='$PAT' before: exit=$GE pass=$GP fail=$GF | after: exit=$RE pass=$RP fail=$RF | failing: $FIRST | assertion: $MSG" >> "$OUT"
done
echo "falsify done at $(date -Iseconds)" >> "$OUT"
