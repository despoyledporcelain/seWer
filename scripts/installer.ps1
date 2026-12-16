param([switch]$ReusePackage)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    $framework = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
    $dest = "$pwd\out\setup"
    New-Item -ItemType Directory -Force $dest | Out-Null
    $flags = '/nologo','/target:winexe','/platform:x64','/optimize+','/win32icon:assets\icon.ico','/codepage:65001'
    if (!$ReusePackage) {
        & "$framework\csc.exe" @flags /out:out\setup\Remove.exe installer\Remove.cs
        if ($LASTEXITCODE) { throw 'Uninstaller compilation failed' }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $stage = "$dest\payload-$([guid]::NewGuid())"
        Copy-Item portable $stage -Recurse
        Copy-Item out\build\seWer.exe,out\build\WebView2Loader.dll,"$dest\Remove.exe" -Destination $stage -Force
        [IO.Compression.ZipFile]::CreateFromDirectory($stage,"$stage.zip")
        Move-Item "$stage.zip" "$dest\app.zip" -Force
        Remove-Item -LiteralPath $stage -Force -Recurse
    }
    & "$framework\csc.exe" @flags /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /resource:out\setup\app.zip,app /resource:seWer.png,banner /resource:assets\fonts\nunito.ttf,font /out:out\seWer-Setup.exe installer\Setup.cs
    if ($LASTEXITCODE) { throw 'Setup compilation failed' }
    Get-Item out\seWer-Setup.exe
} finally { Pop-Location }

