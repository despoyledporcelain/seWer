$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
$ffmpeg = (Get-Command ffmpeg.exe).Source
$originalPath = $env:PATH
try {
    $env:PATH = "$pwd\.tools\compiler\Tools\mingw1310_64\bin;$pwd\.tools\bin;$env:PATH"
    $fixtures = "$pwd\out\format-fixtures"
    New-Item $fixtures -ItemType Directory -Force | Out-Null
    $codecs = @{ wav='pcm_s16le'; mp3='libmp3lame'; flac='flac'; m4a='aac'; aac='aac'; ogg='libvorbis'; opus='libopus'; wma='wmav2' }
    foreach ($format in $codecs.Keys) {
        & $ffmpeg -nostdin -loglevel error -y -f lavfi -i 'sine=frequency=330:sample_rate=44100:duration=3' -threads 1 -c:a $codecs[$format] "$fixtures\sample.$format"
        if ($LASTEXITCODE) { exit $LASTEXITCODE }
    }
    cmake --build out/build --target audio_soak --parallel 4
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    & out\build\audio_soak.exe --formats $fixtures
    exit $LASTEXITCODE
} finally {
    $env:PATH = $originalPath
}
