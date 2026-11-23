#!/bin/bash
# machine gate: C: >= 6 GB and free RAM >= 3 GB, 5 reads 60 s apart, else exit 3
for i in 1 2 3 4 5; do
  C=$(df -BG /c | awk 'NR==2{gsub("G","",$4);print $4}')
  R=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,2)" | tr -d '\r')
  echo "gate read $i: C_free_GB=$C ram_free_GB=$R at $(date -Iseconds)"
  if awk "BEGIN{exit !($C>=6 && $R>=3)}"; then echo GATE_OK; exit 0; fi
  [ $i -lt 5 ] && sleep 60
done
echo "GATE_FAIL C=$C ram=$R"; exit 3
