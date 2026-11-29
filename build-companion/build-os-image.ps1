param(
    [Parameter(Mandatory)][ValidateSet('ova', 'generic_x86_64', 'rpi5_64', 'rpi4_64', 'rpi3_64')][string]$Board,
    [Parameter(Mandatory)][ValidateSet('supervisor', 'standalone')][string]$Mode
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

function Get-StreamSha256([string]$Path) {
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
        $file = [IO.File]::OpenRead($Path)
        try {
            [BitConverter]::ToString($sha256.ComputeHash($file)).Replace('-', '').ToLowerInvariant()
        } finally { $file.Dispose() }
    } finally { $sha256.Dispose() }
}

function Confirm-StandaloneOutput([string]$Stage, [string]$BoardId, [string]$Source, [string]$Reference) {
    $folder = Get-Item -Force -LiteralPath $Stage
    if ($folder -isnot [IO.DirectoryInfo] -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The standalone staging directory must be a regular directory.'
    }

    $files = @{}
    foreach ($item in Get-ChildItem -Force -LiteralPath $Stage) {
        if ($item -isnot [IO.FileInfo] -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            $item.Length -le 0 -or $files.ContainsKey($item.Name)) {
            throw "Invalid standalone output entry: $($item.Name)"
        }
        $files.Add($item.Name, $item)
    }
    if (!$files.ContainsKey('SHA256SUMS') -or $files['SHA256SUMS'].Name -cne 'SHA256SUMS' -or
        !$files.ContainsKey('build-info.txt') -or $files['build-info.txt'].Name -cne 'build-info.txt') {
        throw 'The checksum or build identity receipt is missing.'
    }
    if ($files['build-info.txt'].Length -gt 1024 -or $files['SHA256SUMS'].Length -gt 16384) {
        throw 'The standalone build receipts are oversized.'
    }
    $identity = [IO.File]::ReadAllLines($files['build-info.txt'].FullName)
    $expected = @("source=$Source", "board=$BoardId", 'mode=standalone', "image=$Reference")
    if (($identity -join "`n") -cne ($expected -join "`n")) {
        throw 'The standalone build identity does not match the requested source, board, mode and image.'
    }

    $imagePattern = '[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:img(?:\.xz|\.zip)?|ova|(?:vdi|vmdk|vhdx|qcow2)(?:\.zip)?)'
    $linePattern = '\A([0-9a-f]{64})  (haos-standalone_' + [regex]::Escape($BoardId) + '-' + $imagePattern + ')\z'
    $seen = @{}
    foreach ($line in [IO.File]::ReadAllLines($files['SHA256SUMS'].FullName)) {
        if ($line -cnotmatch $linePattern) { throw 'Invalid board image name or checksum line.' }
        $hash, $name = $Matches[1], $Matches[2]
        if ($seen.ContainsKey($name) -or !$files.ContainsKey($name) -or $files[$name].Name -cne $name) {
            throw "Duplicate checksum entry or missing exact output file: $name"
        }
        if ((Get-StreamSha256 -Path ($files[$name].FullName)) -cne $hash) {
            throw "Standalone output checksum mismatch: $name"
        }
        $seen.Add($name, $true)
    }
    if ($seen.Count -eq 0 -or $files.Count -ne ($seen.Count + 2)) {
        throw 'The standalone staging directory contains missing or unexpected outputs.'
    }
}

# Keep this input grammar in sync with operating-system/material-appliance/validate-image.sh.
# A separate positional argument survives the builder's switch to its unprivileged user.
$imageReference = '-'
if ($Mode -eq 'standalone') {
    $imageReference = $env:HAOS_APPLIANCE_IMAGE
    $referencePattern = '\A[a-z0-9]+([.-][a-z0-9]+)+(:[0-9]+)?/([a-z0-9]+([._-][a-z0-9]+)*/)*[a-z0-9]+([._-][a-z0-9]+)*(:[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}|@sha256:[0-9a-f]{64})\z'
    if (!$imageReference -or $imageReference.Length -gt 255 -or
        $imageReference -cnotmatch $referencePattern -or $imageReference -match ':latest$') {
        [Console]::Error.WriteLine('Set HAOS_APPLIANCE_IMAGE to a fully qualified version-tagged or SHA-256-pinned image.')
        exit 2
    }
}

$inputStage = $null
$outputStage = $null
try {
    $source = git rev-parse --verify 'HEAD^{commit}'
    if ($LASTEXITCODE -ne 0 -or $source -cnotmatch '\A[0-9a-f]{40}\z') {
        throw 'A committed source checkout is required.'
    }
    $runId = [guid]::NewGuid().ToString('N')
    $outputRoot = Join-Path $PWD 'dist\os'
    if ($Mode -eq 'standalone') {
        $outputRoot = Join-Path $outputRoot 'standalone'
    }
    $outputStage = Join-Path $outputRoot ".build-$runId"
    $inputStage = Join-Path ([IO.Path]::GetTempPath()) "ham-os-$runId"
    New-Item -ItemType Directory -Path $outputStage, $inputStage | Out-Null

    $sourceArchive = Join-Path $inputStage 'source.tar'
    $builderArchive = Join-Path $inputStage 'builder.tar'
    $builderId = Join-Path $inputStage 'builder.id'
    git archive --format=tar "--output=$sourceArchive" $source operating-system build/os-in-container.sh
    if ($LASTEXITCODE -ne 0) { throw 'Could not archive the pinned OS source.' }
    git archive --format=tar "--output=$builderArchive" "${source}:operating-system" Dockerfile scripts/entry.sh
    if ($LASTEXITCODE -ne 0) { throw 'Could not archive the pinned Docker build context.' }
    $archiveHash = (Get-StreamSha256 $sourceArchive)

    Write-Host "[2/4] Building the operating system build container from $source"
    # Use the process input stream for the binary context and get the exact built image ID.
    $process = New-Object Diagnostics.Process
    $process.StartInfo.FileName = (Get-Command docker -CommandType Application).Source
    $process.StartInfo.Arguments = 'build --iidfile "' + $builderId + '" -'
    $process.StartInfo.UseShellExecute = $false
    $process.StartInfo.RedirectStandardInput = $true
    try {
        $process.Start() | Out-Null
        $context = [IO.File]::OpenRead($builderArchive)
        try { $context.CopyTo($process.StandardInput.BaseStream) }
        finally {
            $context.Dispose()
            $process.StandardInput.Close()
        }
        $process.WaitForExit()
        if ($process.ExitCode -ne 0) { throw 'The build container failed to build.' }
    } finally { $process.Dispose() }
    $builder = (Get-Content -LiteralPath $builderId -Raw).Trim()
    if ($builder -cnotmatch '\Asha256:[0-9a-f]{64}\z') { throw 'Missing or invalid build container ID.' }

    Write-Host "[3/4] Building the $Board image in $Mode mode"
    # Mount only the source archive, isolated work and output, and the existing build cache.
    docker run --rm --privileged -e BUILDER_UID=1000 -e BUILDER_GID=1000 `
        --tmpfs '/build:rw,noexec,nosuid,nodev,mode=0700,size=16m,uid=1000,gid=1000' `
        --mount "type=bind,source=$sourceArchive,target=/source.tar,readonly" `
        -v /work -v ham-os-cache:/cache --mount "type=bind,source=$outputStage,target=/out" `
        $builder bash -c 'set -eo pipefail; [[ $(sha256sum /source.tar) == $1[[:space:]]* ]]; sudo chown $(id -u):$(id -g) /work /out; tar -xf /source.tar -C /work; exec bash /work/build/os-in-container.sh $2 $3 $4 $5' `
        build-os $archiveHash $Board $Mode $imageReference $source
    if ($LASTEXITCODE -ne 0) { throw 'The operating system build failed.' }

    Write-Host '[4/4] Result'
    if ($Mode -eq 'standalone') {
        $boardId = $Board.Replace('_', '-')
        Confirm-StandaloneOutput -Stage $outputStage -BoardId $boardId -Source $source -Reference $imageReference
        $destination = Join-Path $outputRoot "$boardId-$($source.Substring(0, 12))-$runId"
        [IO.Directory]::Move($outputStage, $destination)
        Get-Content -LiteralPath (Join-Path $destination 'SHA256SUMS')
        Write-Host "Output: $destination"
    } else {
        & (Join-Path $PSScriptRoot 'publish-images.ps1') -Stage $outputStage
    }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    if ($outputStage -and (Test-Path -LiteralPath $outputStage)) {
        [Console]::Error.WriteLine("Unpublished output remains in $outputStage")
    }
    exit 5
} finally {
    if ($inputStage -and (Test-Path -LiteralPath $inputStage)) {
        Remove-Item -LiteralPath (Join-Path $inputStage 'source.tar'), (Join-Path $inputStage 'builder.tar'), (Join-Path $inputStage 'builder.id') -ErrorAction SilentlyContinue
        try { [IO.Directory]::Delete($inputStage) }
        catch { Write-Warning "Temporary build inputs could not be removed from $inputStage." }
    }
}
