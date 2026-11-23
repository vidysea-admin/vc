#!/bin/bash
B=D:/_chk_sounding_board_a; R=D:/vc/.worktrees/sounding-board; N=$B/new; M=$B/c1/m
mkdir -p $M
mkcopy() {
  local d=$M/$1; mkdir -p $d/packages/engine $d/apps/api
  cp -r $N/packages/engine/src $N/packages/engine/tests $N/packages/engine/package.json $N/packages/engine/tsconfig.json $d/packages/engine/
  cp -r $N/skills $d/skills; cp $N/tsconfig.base.json $d/; cp -r $N/apps/api/src $d/apps/api/
  rm -f $d/packages/engine/tests/chk-a-probe.test.ts $d/packages/engine/tests/chk-c1-probe.test.ts
  cmd //c "mklink /J $(cygpath -w $d/packages/engine/node_modules) $(cygpath -w $R/packages/engine/node_modules)" > /dev/null
}
for id in c7old c7new c7mut M1 M2 M3 M4 M5 M6a M6b M7a M7b MA2layers; do mkcopy $id; done
for f in graph lang; do git -C $R show 9e86240f:packages/engine/src/student/$f.ts > $M/c7old/packages/engine/src/student/$f.ts; done
ls $M
