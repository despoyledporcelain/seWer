$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
if ((Get-FileHash out\build\seWer.exe).Hash -ne (Get-FileHash portable\seWer.exe).Hash) {
    throw 'Portable executable differs from the current build'
}
if ((Get-FileHash docs\START.md).Hash -ne (Get-FileHash portable\README.md).Hash) {
    throw 'Portable quick start is missing or outdated'
}
New-Item -ItemType Directory out\validation\platforms -Force | Out-Null
Copy-Item out\build\ui_smoke.exe,out\build\core_tests.exe,.tools\bin\Qt6Test.dll -Destination out\validation -Force
Copy-Item .tools\plugins\platforms\qoffscreen.dll -Destination out\validation\platforms -Force
@('[Paths]','Prefix=../../portable','Plugins=.','QmlImports=qml') | Set-Content -Encoding ascii out\validation\qt.conf
$saved = @{}
foreach ($key in 'PATH','QT_QPA_PLATFORM','QT_QUICK_BACKEND','QT_FORCE_STDERR_LOGGING','QT_QPA_PLATFORM_PLUGIN_PATH','QML_IMPORT_PATH','QT_PLUGIN_PATH') {
    $saved[$key] = [Environment]::GetEnvironmentVariable($key)
}
try {
    $env:PATH = "$pwd\portable;$env:SystemRoot\System32;$env:SystemRoot"
    $env:QT_QPA_PLATFORM = 'offscreen'
    $env:QT_QUICK_BACKEND = 'software'
    $env:QT_FORCE_STDERR_LOGGING = '1'
    $env:QT_QPA_PLATFORM_PLUGIN_PATH = "$pwd\out\validation\platforms"
    $env:QML_IMPORT_PATH = "$pwd\portable\qml"
    $env:QT_PLUGIN_PATH = "$pwd\portable"
    & out\validation\core_tests.exe -o .tools/portable-core.log,txt
    $core = $LASTEXITCODE
    Get-Content .tools\portable-core.log -Tail 8
    & out\validation\ui_smoke.exe *> .tools/portable-smoke.log
    $ui = $LASTEXITCODE
    Get-Content .tools\portable-smoke.log -Tail 12
    if ($core -or $ui) { throw "Portable checks failed (core $core, UI $ui)" }
    foreach ($scenario in 'recap','commands','spotify','victory') {
        & out\validation\ui_smoke.exe "--$scenario" *> ".tools/portable-$scenario.log"
        $result = $LASTEXITCODE
        Get-Content ".tools/portable-$scenario.log" -Tail 12
        if ($result) { throw "Portable $scenario check failed ($result)" }
    }
} finally {
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key,$saved[$key]) }
}
