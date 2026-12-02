param([Parameter(Mandatory=$true)][string]$Path)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($Path)
@{target=$shortcut.TargetPath;arguments=$shortcut.Arguments;cwd=$shortcut.WorkingDirectory} | ConvertTo-Json
