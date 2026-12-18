<#
.SYNOPSIS
    Local deployment of nephrosite.polascin.net to WebSupport over the SSH alias websupport.

.DESCRIPTION
    Local replacement for .github/workflows/deploy.yml and csp-regression.yml.
    It performs the same work without GitHub:

      1. PHP syntax check on every tracked .php file (the workflow's validate job).
      2. CSP regression check (php tools/test-csp.php).
      3. Deployable file list from git, filtered by .deployignore (same source of truth
         as the rsync exclude list in the workflow).
      4. SHA-256 comparison against the remote web root, so only new and changed files
         are uploaded. rsync is not available on Windows and WSL is not used, so the
         delta is computed over SSH and transferred as a tar stream.
      5. Verification: every uploaded file is hashed again on the server.
      6. Smoke test of the public URLs.

    The script is a plan by default. Nothing is written to the server without -Apply.

.PARAMETER Apply
    Upload the changed files. Without this switch the script only reports the plan.

.PARAMETER SkipValidation
    Skip the PHP lint and the CSP regression check.

.PARAMETER SkipSmoke
    Skip the post-deploy smoke test.

.EXAMPLE
    powershell -File .\tools\deploy.ps1

.EXAMPLE
    powershell -File .\tools\deploy.ps1 -Apply

.NOTES
    Windows PowerShell 5.1 and PowerShell 7. No rsync, no lftp, no WSL.
    Authoritative production path while GitHub DEPLOY_* secrets are unset;
    GHA Deploy may succeed with rsync skipped. See DEPLOY.md.
#>
[CmdletBinding()]
param(
    [string]   $RemotePath = '/data/8/6/868f981d-e598-4e71-b7f5-246f2e180cef/polascin.net/sub/nephrosite',
    [string]   $SshHost = 'websupport',
    [string]   $BaseUrl = 'https://nephrosite.polascin.net',
    [string[]] $SmokePaths = @('/', '/privacy', '/terms', '/nefrologia'),
    [switch]   $Apply,
    [switch]   $SkipValidation,
    [switch]   $SkipSmoke
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)
$userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

function Invoke-Native {
    param([string]$Exe, [string[]]$Arguments, [string]$WorkingDirectory = $root)
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    Push-Location -LiteralPath $WorkingDirectory
    try {
        $out = & $Exe @Arguments 2>&1
        $code = $LASTEXITCODE
    }
    finally {
        Pop-Location
        $ErrorActionPreference = $prev
    }
    if ($code -ne 0) {
        throw ("{0} failed with exit code {1}`n{2}" -f $Exe, $code, ($out -join "`n"))
    }
    return $out
}

function Get-IgnorePatterns {
    $file = Join-Path $root '.deployignore'
    if (-not (Test-Path -LiteralPath $file)) { return @() }
    $patterns = @()
    foreach ($line in [System.IO.File]::ReadAllLines($file)) {
        $t = $line.Trim()
        if ($t.Length -eq 0 -or $t.StartsWith('#')) { continue }
        $patterns += $t
    }
    return $patterns
}

function Test-Ignored {
    param([string]$RelativePath, [string[]]$Patterns)
    $segments = $RelativePath -split '/'
    foreach ($p in $Patterns) {
        if ($p.Contains('/')) {
            if ($RelativePath -like $p) { return $true }
        }
        else {
            foreach ($s in $segments) { if ($s -like $p) { return $true } }
        }
    }
    return $false
}

function Get-DeployFiles {
    $raw = Invoke-Native -Exe 'git' -Arguments @('-C', $root, 'ls-files', '-z')
    $joined = ($raw -join '')
    $paths = $joined -split "`0" | Where-Object { $_.Length -gt 0 }
    $patterns = Get-IgnorePatterns
    $kept = @()
    foreach ($p in $paths) {
        if (Test-Ignored -RelativePath $p -Patterns $patterns) { continue }
        if (-not (Test-Path -LiteralPath (Join-Path $root $p))) {
            Write-Warning "Tracked file missing from the working tree, skipped: $p"
            continue
        }
        if (Test-LfsPointer -Path (Join-Path $root $p)) {
            Write-Warning "Git LFS pointer instead of real content, skipped (would overwrite the production file): $p"
            continue
        }
        $kept += $p
    }
    return $kept
}

function Test-LfsPointer {
    # .lfsconfig excludes large LFS files from fetch, so a fresh clone holds a
    # small text pointer in their place. Such a file must never be uploaded.
    param([string]$Path)
    $item = Get-Item -LiteralPath $Path
    if ($item.Length -gt 1024) { return $false }
    $head = [System.IO.File]::ReadAllText($item.FullName)
    return $head.StartsWith('version https://git-lfs.github.com/spec/v1')
}

function Get-LocalHashes {
    param([string[]]$Files)
    $map = @{}
    foreach ($f in $Files) {
        $map[$f] = (Get-FileHash -LiteralPath (Join-Path $root $f) -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    return $map
}

function Get-RemoteHashes {
    $remote = "cd '$RemotePath' && find . -type f -print0 | xargs -0 -r sha256sum"
    $out = Invoke-Native -Exe 'ssh' -Arguments @('-o', 'BatchMode=yes', $SshHost, $remote)
    $map = @{}
    foreach ($line in $out) {
        if ($line -match '^([0-9a-f]{64})\s+\*?\./(.+)$') {
            $map[$Matches[2]] = $Matches[1]
        }
    }
    return $map
}

function Invoke-Validation {
    Write-Host 'Validation'
    $phpFiles = (Invoke-Native -Exe 'git' -Arguments @('-C', $root, 'ls-files', '*.php')) | Where-Object { $_.Length -gt 0 }
    foreach ($f in $phpFiles) {
        $null = Invoke-Native -Exe 'php' -Arguments @('-l', (Join-Path $root $f))
    }
    Write-Host ("  php -l: {0} files OK" -f $phpFiles.Count)
    $null = Invoke-Native -Exe 'php' -Arguments @((Join-Path $root 'tools\test-csp.php'))
    Write-Host '  CSP regression: OK'
}

function Invoke-Smoke {
    # Clean canonical paths must answer 200 at the public URL without a hop.
    Write-Host 'Smoke test (direct 200, no redirect)'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $failed = @()
    foreach ($p in $SmokePaths) {
        $url = $BaseUrl.TrimEnd('/') + $p
        try {
            $r = Invoke-WebRequest -Uri $url -UseBasicParsing -UserAgent $userAgent -MaximumRedirection 0 -TimeoutSec 30
            $code = [int]$r.StatusCode
        }
        catch {
            $resp = $_.Exception.Response
            if ($null -ne $resp) { $code = [int]$resp.StatusCode } else { $code = 0 }
        }
        Write-Host ("  {0,-24} {1}" -f $p, $code)
        if ($code -ne 200) { $failed += $p }
    }
    if ($failed.Count -gt 0) { throw ("Smoke test failed (need direct 200): " + ($failed -join ', ')) }
}

if (-not (Test-Path -LiteralPath (Join-Path $root '.git'))) {
    throw "Not a git working tree: $root"
}

Write-Host 'NephroSite local deploy (authoritative while GHA DEPLOY_* secrets are unset)'
Write-Host ("  mode: {0}" -f $(if ($Apply) { 'APPLY' } else { 'PLAN' }))
Write-Host ("  host: {0}" -f $SshHost)

if (-not $SkipValidation) { Invoke-Validation }

Write-Host 'Payload'
$files = Get-DeployFiles
Write-Host ("  {0} deployable files" -f $files.Count)
$local = Get-LocalHashes -Files $files
Write-Host ("  remote {0}" -f $RemotePath)
$remote = Get-RemoteHashes

$changed = @()
$same = 0
foreach ($f in $files) {
    if ($remote.ContainsKey($f) -and $remote[$f] -eq $local[$f]) { $same++ } else { $changed += $f }
}
$remoteOnly = @()
foreach ($k in $remote.Keys) {
    if (-not $local.ContainsKey($k)) { $remoteOnly += $k }
}

Write-Host ("  unchanged {0}, to upload {1}, remote-only {2}" -f $same, $changed.Count, $remoteOnly.Count)
foreach ($f in $changed) { Write-Host ("    upload {0}" -f $f) }
if ($remoteOnly.Count -gt 0) {
    Write-Host '    remote-only files are left in place (no --delete; needs explicit approval to remove):'
    foreach ($f in $remoteOnly) { Write-Host ("      keep {0}" -f $f) }
}

if (-not $Apply) {
    Write-Host ''
    Write-Host 'Plan only. Re-run with -Apply to deploy.'
    exit 0
}

if ($changed.Count -gt 0) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $tarLocal = Join-Path ([System.IO.Path]::GetTempPath()) ("nephrosite-$stamp.tar")
    $tarRemote = "/tmp/nephrosite-$stamp.tar"
    try {
        $null = Invoke-Native -Exe 'tar' -Arguments (@('-cf', $tarLocal, '-C', $root) + $changed)
        $size = (Get-Item -LiteralPath $tarLocal).Length
        Write-Host ("Uploading {0} files ({1:N0} bytes)" -f $changed.Count, $size)
        $null = Invoke-Native -Exe 'scp' -Arguments @('-q', $tarLocal, ("{0}:{1}" -f $SshHost, $tarRemote))
        $remoteCmd = "cd '$RemotePath' && tar -xf '$tarRemote' && rm -f '$tarRemote'"
        $null = Invoke-Native -Exe 'ssh' -Arguments @('-o', 'BatchMode=yes', $SshHost, $remoteCmd)

        $after = Get-RemoteHashes
        $bad = @()
        foreach ($f in $changed) {
            if (-not $after.ContainsKey($f) -or $after[$f] -ne $local[$f]) { $bad += $f }
        }
        if ($bad.Count -gt 0) { throw ("Verification failed for: " + ($bad -join ', ')) }
        Write-Host 'Verification: all uploaded files match their local SHA-256.'
    }
    finally {
        if (Test-Path -LiteralPath $tarLocal) { Remove-Item -LiteralPath $tarLocal -Force }
    }
}
else {
    Write-Host 'Nothing to upload.'
}

if (-not $SkipSmoke) { Invoke-Smoke }
Write-Host 'Done.'
