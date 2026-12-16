[CmdletBinding()]
param([switch]$Rebuild)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$oldPath = $env:PATH
Push-Location -LiteralPath $root
try {
    if ($Rebuild -or !(Test-Path out/build/sewer_dev_build.exe)) {
        & ./scripts/build.ps1 -Target sewer_dev
        if ($LASTEXITCODE) { throw 'Dev build failed' }
    }
    $env:PATH = "$root\.tools\compiler\Tools\mingw1310_64\bin;$root\.tools\bin;$oldPath"
    # Keep the linker output writable while the preview is running.
    Copy-Item -LiteralPath out/build/sewer_dev_build.exe -Destination out/build/sewer_dev.exe -Force
    & ./out/build/sewer_dev.exe
    if ($LASTEXITCODE) { throw "Preview exited ($LASTEXITCODE). Check whether another preview is running." }
} finally {
    $env:PATH = $oldPath
    Pop-Location
}
