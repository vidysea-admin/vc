#!/bin/bash
# W14 scope check. usage: wx_scope.sh <worktree> <base> <head>. Exit 0 = in scope. Prints every finding.
WT="$1"; BASE="$2"; HEAD="$3"; bad=0
ALLOWED="apps/widget/src/vc-widget.js apps/widget/package.json apps/widget/README.md apps/widget/demo.html apps/widget/tests/stub-server.js apps/widget/tests/config.test.js apps/widget/tests/floater.test.js apps/widget/tests/request.test.js"
echo "files changed $BASE..$HEAD:"
for f in $(git -C "$WT" diff --name-only "$BASE" "$HEAD"); do
  case "$f" in qa/evidence/widget-extras/*|qa/manifests/widget-extras.md|qa/stage-log*) echo "  $f (unit evidence / manifest / stage log: allowed by the brief)"; continue;; esac
  ok=0; for a in $ALLOWED; do [ "$f" = "$a" ] && ok=1; done
  if [ $ok = 1 ]; then echo "  $f (allowed)"; else echo "  $f  <-- OUTSIDE the W14 list"; bad=1; fi
done
echo "forbidden areas touched:"
n=$(git -C "$WT" diff --name-only "$BASE" "$HEAD" | grep -E '^(apps/api/|packages/|mcp/|apps/web/|apps/widget/src/voice\.js|qa/contracts/|qa/gates/|qa/verdicts/|qa/QUEUE\.md|qa/issues\.jsonl|docs/DECISIONS\.md|ARCHITECTURE\.md|TASKS\.md|\.claude/|docs/features/)|(^|/)\.env' | wc -l)
echo "  count=$n"; [ "$n" != 0 ] && bad=1
echo "pop-out code: changed lines (added or removed) in vc-widget.js that name popoutUrl, the pop button or its handler:"
c=$(git -C "$WT" diff -U0 "$BASE" "$HEAD" -- apps/widget/src/vc-widget.js | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)' | grep -E 'popoutUrl|Open in a new window|\bpop\b|pop\.|popout' | grep -vE 'MIN_W: MIN_W' | wc -l)
echo "  count=$c"; [ "$c" != 0 ] && bad=1
echo "new product files (added files under apps/widget/src):"
a=$(git -C "$WT" diff --name-status "$BASE" "$HEAD" | grep -E '^A\s+apps/widget/src/' | wc -l); echo "  count=$a"; [ "$a" != 0 ] && bad=1
echo "scope_exit=$bad"; exit $bad
