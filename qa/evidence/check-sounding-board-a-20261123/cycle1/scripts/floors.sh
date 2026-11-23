#!/bin/bash
# prints the three floors; exit 0 if all hold
RAM=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,2)" | tr -d '\r')
VM=$(powershell -NoProfile -Command "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory/1MB,2)" | tr -d '\r')
CF=$(powershell -NoProfile -Command "[math]::Round((Get-PSDrive C).Free/1GB,2)" | tr -d '\r')
echo "ram_gb=$RAM commit_free_gb=$VM c_free_gb=$CF $(date -Iseconds)" | tee -a D:/_chk_sounding_board_a/c1/floors.log
node -e "process.exit(Number('$RAM')>=1.5 && Number('$VM')>=4 && Number('$CF')>=6 ? 0:1)"
