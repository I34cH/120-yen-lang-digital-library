param(
    [ValidatePattern('^[a-z0-9][a-z0-9_-]*$')]
    [string]$ProjectName = 'library-member',
    [ValidateRange(1024, 65535)]
    [int]$DbPort = 15434,
    [ValidateRange(1024, 65535)]
    [int]$ApiPort = 8002,
    [string]$EnvFile = 'local/member.env'
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if ((Get-Location).Path -ne $repoRoot) { throw 'Run from the repository root.' }
if ($DbPort -eq $ApiPort) { throw 'DB and API ports must differ.' }
if (Test-Path -LiteralPath $EnvFile) { throw 'Env file already exists; keep its credentials or choose a new -EnvFile.' }

function New-HexSecret([int]$Length) {
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}

$template = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '.env.example'))
$template = $template.Replace('COMPOSE_PROJECT_NAME=library-member', "COMPOSE_PROJECT_NAME=$ProjectName")
$template = $template.Replace('MEMBER_DB_PORT=15434', "MEMBER_DB_PORT=$DbPort")
$template = $template.Replace('MEMBER_API_PORT=8002', "MEMBER_API_PORT=$ApiPort")
$template = $template.Replace('MEMBER_DB_PASSWORD=CHANGE_ME_GENERATE_WITH_INIT', "MEMBER_DB_PASSWORD=$(New-HexSecret 24)")
$template = $template.Replace('JWT_SECRET=CHANGE_ME_GENERATE_WITH_INIT', "JWT_SECRET=$(New-HexSecret 32)")
$target = [IO.Path]::GetFullPath((Join-Path $repoRoot $EnvFile))
[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
# CreateNew refuses to overwrite credentials, including a concurrent init.
$stream = [IO.File]::Open($target, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
try {
    $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($template)
    $stream.Write($bytes, 0, $bytes.Length)
} finally { $stream.Dispose() }
Write-Output "Created $EnvFile for $ProjectName (DB $DbPort, API $ApiPort); secrets were not printed."
