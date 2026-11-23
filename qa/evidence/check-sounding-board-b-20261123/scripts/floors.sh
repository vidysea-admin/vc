# reads the three floors; echoes readings; returns 0 if all met, else waits 60s up to 5 times
floors() {
  for i in 1 2 3 4 5 6; do
    RAM=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,2)" | tr -d '\r')
    VIR=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory/1MB,2)" | tr -d '\r')
    CGB=$(powershell -NoProfile -Command "[math]::Round((Get-PSDrive C).Free/1GB,2)" | tr -d '\r')
    echo "floor read $i: free_ram_gb=$RAM commit_free_gb=$VIR free_C_gb=$CGB at $(date -Iseconds)"
    if awk "BEGIN{exit !($RAM >= 1.5 && $VIR >= 4 && $CGB >= 6)}"; then return 0; fi
    [ $i -lt 6 ] && sleep 60
  done
  return 1
}
