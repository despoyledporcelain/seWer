param(
    [Parameter(Mandatory)][string]$Tag,
    [string]$Installer='out/seWer-Setup.exe',
    [string]$Output='out/latest.json'
)
$ErrorActionPreference='Stop'
$version=[Reflection.AssemblyName]::GetAssemblyName((Resolve-Path $Installer).Path).Version.ToString(3)
if ($Tag -cne "v$version") { throw "Tag must match the built installer v$version" }
$notesFile="release-notes/$Tag.md"
$notes=if (Test-Path -LiteralPath $notesFile) { (Get-Content -Raw -LiteralPath $notesFile).Trim() } else { '' }
if ($notes.Length -gt 2000) { throw 'Release notes exceed 2000 characters' }
$data=[ordered]@{
    version=$version
    sha256=(Get-FileHash $Installer -Algorithm SHA256).Hash.ToLowerInvariant()
    notes=$notes
}
$payload=[Text.Encoding]::UTF8.GetBytes(($data | ConvertTo-Json -Compress))
$rsa=[Security.Cryptography.RSACng]::new()
try {
    $read=0
    $rsa.ImportPkcs8PrivateKey([Convert]::FromBase64String($env:SEWER_UPDATE_KEY.Trim()),[ref]$read)
    $public=[Convert]::ToBase64String($rsa.Key.Export([Security.Cryptography.CngKeyBlobFormat]::GenericPublicBlob))
    if (!(Get-Content src/updatekey.h -Raw).Contains('"'+$public+'"')) { throw 'Unexpected signing key' }
    $signature=$rsa.SignData($payload,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pss)
    if (!$rsa.VerifyData($payload,$signature,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pss)) { throw 'Signature verification failed' }
    @{
        payload=[Convert]::ToBase64String($payload)
        signature=[Convert]::ToBase64String($signature)
    } | ConvertTo-Json | Set-Content -LiteralPath $Output -Encoding utf8NoBOM
} finally {
    $rsa.Dispose()
}
