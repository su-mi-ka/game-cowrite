$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'node_modules\electron\dist\electron.exe'
if (!(Test-Path -LiteralPath $target)) { throw 'Electron is missing. Run npm ci first.' }
if (!(Test-Path -LiteralPath (Join-Path $root 'dist\main.js'))) { throw 'Run npm run build first.' }
$name = -join ([char[]](0x30B2,0x30FC,0x30E0,0x57F7,0x7B46))
$destination = Join-Path (Join-Path $env:USERPROFILE 'Desktop') ($name + '.lnk')
if (Test-Path -LiteralPath $destination) { Copy-Item -LiteralPath $destination -Destination (Join-Path $root 'out\previous-game-shortcut.lnk') -Force }
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($destination)
$shortcut.TargetPath = $target
$shortcut.Arguments = '"' + $root + '"'
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = $target + ',0'
$shortcut.Description = 'Open the game writing desk'
$shortcut.WindowStyle = 1
$shortcut.Save()
@{path=$destination;target=$target;arguments=$shortcut.Arguments;workingDirectory=$root} | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $root 'out\shortcut.json')
Write-Output $destination
