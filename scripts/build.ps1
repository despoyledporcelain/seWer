param(
    [string]$Target = 'all',
    [string]$Config = 'Release',
    [ValidateRange(1,64)][int]$Jobs = 4,
    [switch]$Test
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $root
$process = [System.Diagnostics.Process]::GetCurrentProcess()
$priority = $process.PriorityClass
$saved = @{}
foreach ($key in 'PATH','CMAKE_BUILD_PARALLEL_LEVEL','QT_QPA_PLATFORM','QT_QUICK_BACKEND','QT_LOGGING_RULES') {
    $saved[$key] = [Environment]::GetEnvironmentVariable($key)
}
try {
    $process.PriorityClass = 'Idle'
    $env:PATH = "$root\.tools\compiler\Tools\mingw1310_64\bin;$root\.tools\bin;$env:PATH"
    if (!(Test-Path .tools\compiler\Tools\mingw1310_64\bin\g++.exe)) { throw "Run scripts/setup.ps1 first." }
    $env:CMAKE_BUILD_PARALLEL_LEVEL = "$Jobs"
    $env:QT_QPA_PLATFORM = 'offscreen'
    $env:QT_QUICK_BACKEND = 'software'
    $env:QT_LOGGING_RULES = 'qt.multimedia.ffmpeg.*=false'
    & .\.tools\bin\qt-cmake.bat -S . -B out/build -G Ninja "-DCMAKE_BUILD_TYPE=$Config"
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    cmake --build out/build --parallel $Jobs --target $Target
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    if ($Test) {
        ctest --test-dir out/build -j $Jobs --output-on-failure
        exit $LASTEXITCODE
    }
} finally {
    $process.PriorityClass = $priority
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key,$saved[$key]) }
}
