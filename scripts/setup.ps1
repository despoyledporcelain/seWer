# Windows x64, PowerShell 7. Extract the exact SDK locally without altering PATH globally.
$ErrorActionPreference='Stop'
[System.Diagnostics.Process]::GetCurrentProcess().PriorityClass='Idle'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
New-Item .tools -ItemType Directory -Force | Out-Null
$packages = Get-Content -Raw -LiteralPath scripts/sdk.lock.json | ConvertFrom-Json
foreach($package in $packages) {
    $file = Join-Path .tools $package.file
    if (!(Test-Path -LiteralPath $file) -or (Get-FileHash -LiteralPath $file).Hash -ne $package.hash) {
        Write-Output "Fetching $($package.file)"
        curl.exe -fsSL --retry 2 --limit-rate 3M --connect-timeout 15 --max-time 900 $package.url -o $file
        if ($LASTEXITCODE) {throw "Download failed for $file"}
    }
    if ((Get-FileHash -LiteralPath $file).Hash -ne $package.hash) { throw "Invalid checksum for $file" }
    $folder = switch -Wildcard ($package.file) {
        'compiler.7z' { '.tools/compiler' }
        'webview2-*.zip' { '.tools/webview2' }
        default { '.tools' }
    }
    New-Item $folder -ItemType Directory -Force | Out-Null
    tar.exe -xf $file -C $folder
    if ($LASTEXITCODE) { throw "Extract failed for $file" }
}
@('[Paths]','Prefix=..') | Set-Content -Encoding ascii .tools/bin/qt.conf
