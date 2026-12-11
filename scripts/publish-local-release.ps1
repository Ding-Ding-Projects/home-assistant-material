<#
Publishes what build-installer.bat built locally as a normal GitHub release,
the same way the release workflow does.

  -Mode Preflight   before building: refuses when the GitHub CLI is missing or
                    not signed in, so hours of building never end in nothing.
  -Mode Plan        every check of Publish, then prints what it would publish.
  -Mode Publish     checks, creates the release and reads it back.

  -Kind os          the operating system image in dist\os (-Board names it)
  -Kind assistant   the Deploy Assistant installer in deploy-assistant\out\make

It refuses, publishing nothing, when the tracked files have changes, when HEAD
is not on the default branch of origin, when the tag already exists or when an
expected file is missing. A release is a normal release, never a draft or a
prerelease, tagged on the HEAD commit. After creating it, it reads it back and
needs every file there with its size and the tag on that commit; otherwise it
removes the release again and fails. Nothing here is code-signed.
#>
param(
  [ValidateSet('Preflight', 'Plan', 'Publish')][string]$Mode = 'Publish',
  [ValidateSet('os', 'assistant')][string]$Kind = 'os',
  [string]$Board = 'ova',
  [string]$Root = (Split-Path -Parent $PSScriptRoot)
)
$ErrorActionPreference = 'Stop'

function Refuse([string]$Reason, [string]$Fix) {
  Write-Host "Not published: $Reason"
  if ($Fix) { Write-Host "To fix it: $Fix" }
  exit 1
}

function Run([string]$Exe, [string[]]$Arguments) {
  # Windows PowerShell 5.1 turns a native command's error output into an error
  # record when errors stop the script, so this call lets them through.
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $output = & $Exe @Arguments 2>&1; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $previous }
  return [pscustomobject]@{ Code = $code; Text = (($output | ForEach-Object { "$_" }) -join "`n").Trim() }
}

# Before anything else, in every mode: the GitHub CLI, signed in.
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  Refuse 'the GitHub CLI (gh) is not installed.' 'winget install --id GitHub.cli, then run gh auth login.'
}
if ((Run 'gh' @('auth', 'status')).Code -ne 0) {
  Refuse 'the GitHub CLI is not signed in.' 'Run gh auth login, then build again.'
}
if ($Mode -eq 'Preflight') { Write-Host 'The GitHub CLI is ready; the build will be published when it finishes.'; exit 0 }

Set-Location $Root
$versions = Get-Content (Join-Path $Root 'versions.json') -Raw | ConvertFrom-Json
$repo = $versions.repository

# The tracked files are exactly the commit being published.
$changes = (Run 'git' @('status', '--porcelain', '--untracked-files=no')).Text
if ($changes) { Refuse "tracked files have changes that are not committed:`n$changes" 'Commit or put them aside, then build again.' }
$sha = (Run 'git' @('rev-parse', 'HEAD')).Text
$default = (Run 'gh' @('repo', 'view', $repo, '--json', 'defaultBranchRef', '--jq', '.defaultBranchRef.name')).Text
if (-not $default) { Refuse "the default branch of $repo could not be read." 'Check the network and gh auth status.' }
if ((Run 'git' @('fetch', '--quiet', 'origin', $default)).Code -ne 0) { Refuse "origin/$default could not be fetched." 'Check the network.' }
if ((Run 'git' @('merge-base', '--is-ancestor', $sha, "origin/$default")).Code -ne 0) {
  Refuse "HEAD ($($sha.Substring(0, 9))) is not on origin/$default." "Push it to $default first, or check out a commit that is there."
}
$short = $sha.Substring(0, 9)

# What to publish, and its tag.
if ($Kind -eq 'os') {
  $dir = Join-Path $Root 'dist\os'
  $files = @(Get-ChildItem -Path $dir -Filter 'haos_*' -File -ErrorAction SilentlyContinue)
  if (-not $files.Count) { Refuse "there is no operating system image in $dir." 'Run build-installer.bat to build one.' }
  $version = "$($versions.os)"
  $tag = "os-$Board-$version-$short"
  $title = "Operating system $version for $Board (built locally from $short)"
} else {
  $dir = Join-Path $Root 'deploy-assistant\out\make\squirrel.windows\x64'
  $version = (Get-Content (Join-Path $Root 'deploy-assistant\package.json') -Raw | ConvertFrom-Json).version
  $files = @(Get-ChildItem -Path $dir -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'HAM-Deploy-Assistant-Setup.exe' -or $_.Name -eq 'RELEASES' -or $_.Extension -eq '.nupkg' })
  foreach ($need in @('HAM-Deploy-Assistant-Setup.exe', 'RELEASES')) {
    if (-not ($files | Where-Object Name -eq $need)) { Refuse "$need is missing from $dir." 'Run build-installer.bat --deploy-assistant again.' }
  }
  if (-not ($files | Where-Object Extension -eq '.nupkg')) { Refuse "no .nupkg is in $dir." 'Run build-installer.bat --deploy-assistant again.' }
  $tag = "deploy-assistant-v$version-$short"
  $title = "Deploy Assistant $version (built locally from $short)"
}
if ((Run 'gh' @('release', 'view', $tag, '--repo', $repo)).Code -eq 0 -or
    (Run 'gh' @('api', "repos/$repo/git/ref/tags/$tag")).Code -eq 0) {
  Refuse "the tag $tag already exists." 'Each commit is published once; commit the next change and build again.'
}

# The notes: what it is, the commit, signing, every file's SHA-256 and the line count.
$hashes = $files | ForEach-Object { '| `' + $_.Name + '` | ' + $_.Length + ' | `' + (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower() + '` |' }
$lines = 'The line count needs Python: run python scripts\count-lines.py.'
foreach ($py in @('python', 'py')) {
  if (Get-Command $py -ErrorAction SilentlyContinue) {
    $count = Run $py @((Join-Path $Root 'scripts\count-lines.py'))
    if ($count.Code -eq 0) { $lines = $count.Text; break }
  }
}
$notes = @(
  "$title.", '',
  "Built locally by build-installer.bat from commit $sha and published with the GitHub CLI.",
  'Nothing in this release is code-signed.', '',
  '| File | Bytes | SHA-256 |', '| --- | ---: | --- |') + $hashes + @('', '### Size', '', $lines)
$notesFile = Join-Path ([System.IO.Path]::GetTempPath()) "release-notes-$short.md"
Set-Content -Path $notesFile -Value ($notes -join "`n") -Encoding UTF8

if ($Mode -eq 'Plan') {
  Write-Host "Would publish $tag on $sha to $repo with $($files.Count) files:"
  $files | ForEach-Object { Write-Host "  $($_.Name) ($($_.Length) bytes)" }
  exit 0
}

# Create it, then read it back before saying it is published.
$create = Run 'gh' (@('release', 'create', $tag) + ($files | ForEach-Object { $_.FullName }) + @('--repo', $repo, '--target', $sha, '--title', $title, '--notes-file', $notesFile))
if ($create.Code -ne 0) { Write-Host $create.Text; Refuse 'creating the release failed.' 'Read the message above, then run the build again.' }
$read = Run 'gh' @('release', 'view', $tag, '--repo', $repo, '--json', 'isDraft,isPrerelease,assets,url')
$tagSha = (Run 'gh' @('api', "repos/$repo/commits/$tag", '--jq', '.sha')).Text
$problem = $null
if ($read.Code -ne 0) { $problem = 'it could not be read back' } else {
  $release = $read.Text | ConvertFrom-Json
  if ($release.isDraft -or $release.isPrerelease) { $problem = 'it is a draft or a prerelease' }
  elseif ($tagSha -ne $sha) { $problem = "its tag points at $tagSha, not $sha" }
  else {
    foreach ($f in $files) {
      $asset = $release.assets | Where-Object name -eq $f.Name
      if (-not $asset -or $asset.size -ne $f.Length) { $problem = "$($f.Name) is missing or has the wrong size"; break }
    }
  }
}
if ($problem) {
  Run 'gh' @('release', 'delete', $tag, '--repo', $repo, '--yes', '--cleanup-tag') | Out-Null
  Refuse "the release read back wrong: $problem. It was removed again." 'Run the build again.'
}
Write-Host "Published: $($release.url)"
exit 0
