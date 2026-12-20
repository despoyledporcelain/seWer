$ErrorActionPreference = 'Stop'
$process = [System.Diagnostics.Process]::GetCurrentProcess()
$priority = $process.PriorityClass
$originalPath = $env:PATH
try {
    $process.PriorityClass='Idle'
    Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
    $compiler = "$pwd\.tools\compiler\Tools\mingw1310_64\bin"
    $qt = "$pwd\.tools\bin"
    $env:PATH = "$compiler;$qt;$env:PATH"
    $dest = "$pwd\portable"
    New-Item $dest -ItemType Directory -Force | Out-Null
    Copy-Item -LiteralPath out\build\seWer.exe -Destination $dest -Force
    Copy-Item -LiteralPath out\build\WebView2Loader.dll -Destination $dest -Force
    & "$qt\windeployqt.exe" --release --no-opengl-sw --no-translations --no-compiler-runtime --qmldir "$pwd\ui" --dir $dest "$dest\seWer.exe"
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    foreach ($dll in 'libgcc_s_seh-1.dll','libstdc++-6.dll','libwinpthread-1.dll') { Copy-Item -LiteralPath "$compiler\$dll" -Destination $dest -Force }
    foreach ($dll in 'avformat-61.dll','avcodec-61.dll','avutil-59.dll','swresample-5.dll') { Copy-Item -LiteralPath "$qt\$dll" -Destination $dest -Force }
    @('[Paths]','Prefix=.','Plugins=.','QmlImports=qml') | Set-Content -Encoding ascii "$dest\qt.conf"
    New-Item "$dest\licenses" -ItemType Directory -Force | Out-Null
    Copy-Item assets\fonts\*-OFL.txt -Destination "$dest\licenses"
    Copy-Item .tools\ffmpeg-7.1\COPYING.LGPLv2.1 -Destination "$dest\licenses\ffmpeg-LGPL.txt"
    Copy-Item .tools\ffmpeg-7.1\COPYING.LGPLv3,.tools\ffmpeg-7.1\COPYING.GPLv3,docs\THIRD-PARTY.txt -Destination "$dest\licenses"
    Copy-Item .tools\soundtouch\COPYING.TXT -Destination "$dest\licenses\soundtouch-LGPL.txt"
    Copy-Item .tools\webview2\LICENSE.txt -Destination "$dest\licenses\WebView2-SDK.txt"
    Copy-Item -LiteralPath docs\START.md -Destination "$dest\README.md" -Force
    Get-Item "$dest\seWer.exe" | Select-Object FullName,Length
} finally {
    $env:PATH = $originalPath
    $process.PriorityClass = $priority
}
