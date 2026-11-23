param([string]$Name)
$src = "D:\vc\.worktrees\sounding-board"
$dst = "D:\_chk_sounding_board_b\$Name"
if (Test-Path $dst) { throw "exists $dst" }
New-Item -ItemType Directory -Path $dst | Out-Null
New-Item -ItemType Directory -Path "$dst\packages" | Out-Null
foreach ($f in @("package.json","tsconfig.base.json","pnpm-workspace.yaml",".npmrc","pnpm-lock.yaml")) { Copy-Item "$src\$f" "$dst\$f" }
foreach ($d in @("node_modules","apps","config","contracts","docs","infra","mcp","qa","scripts","skills")) { New-Item -ItemType Junction -Path "$dst\$d" -Target "$src\$d" | Out-Null }
foreach ($p in Get-ChildItem "$src\packages" -Directory) {
  if ($p.Name -eq "engine") { continue }
  New-Item -ItemType Junction -Path "$dst\packages\$($p.Name)" -Target $p.FullName | Out-Null
}
$e = "$dst\packages\engine"
New-Item -ItemType Directory -Path $e | Out-Null
foreach ($f in Get-ChildItem "$src\packages\engine" -Force) {
  if ($f.Name -eq "node_modules") { New-Item -ItemType Junction -Path "$e\node_modules" -Target $f.FullName | Out-Null }
  elseif ($f.PSIsContainer) { Copy-Item $f.FullName "$e\$($f.Name)" -Recurse }
  else { Copy-Item $f.FullName "$e\$($f.Name)" }
}
"ok $dst"
