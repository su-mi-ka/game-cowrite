param([Parameter(Mandatory=$true)][string]$Path)
$ErrorActionPreference='Stop'
Start-Process -FilePath $Path -WindowStyle Normal
