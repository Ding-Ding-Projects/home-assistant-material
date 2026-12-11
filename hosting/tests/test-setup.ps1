# Checks hosting\setup.ps1 with a scratch .env, never the repository's own.
#   powershell -NoProfile -ExecutionPolicy Bypass -File hosting\tests\test-setup.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$setup = Join-Path $root 'hosting\setup.ps1'
$work = Join-Path ([IO.Path]::GetTempPath()) ("ham-setup-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory $work | Out-Null
$envFile = Join-Path $work '.env'
$failures = 0
function Check([string]$Name, [bool]$Ok) {
  if ($Ok) { Write-Host "ok   $Name" } else { Write-Host "FAIL $Name"; $script:failures++ }
}
function Run-Setup([string]$Feed, [string[]]$Arguments) {
  $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  $out = $Feed | powershell -NoProfile -ExecutionPolicy Bypass -File $setup -EnvFile $envFile @Arguments 2>&1 | Out-String
  $code = $LASTEXITCODE; $ErrorActionPreference = $previous
  return [pscustomobject]@{ Code = $code; Text = $out }
}
function Saved { if (Test-Path $envFile) { Get-Content $envFile } else { @() } }

# 1. No questions, from the environment, keeping an unrelated line.
Set-Content $envFile 'MY_OTHER=keep me'
$env:HA_MATERIAL_MODE = 'plain'; $env:HA_MATERIAL_PORT = '9000'; $env:TZ = 'Europe/London'
$env:HA_MATERIAL_TAG = '2026.12.2'; $env:HA_MATERIAL_TUNNEL_TOKEN = 's3cret'
$r = Run-Setup '' @('-Yes')
Check '-Yes writes every value' ((Saved) -contains 'HA_MATERIAL_PORT=9000' -and (Saved) -contains 'TZ=Europe/London' -and (Saved) -contains 'HA_MATERIAL_TAG=2026.12.2')
Check '-Yes keeps other lines of .env' ((Saved) -contains 'MY_OTHER=keep me')
Check 'the tunnel token is never printed' ($r.Text -notmatch 's3cret')
$acl = (icacls $envFile | Out-String)
Check '.env is readable by its owner only' ($acl -match [regex]::Escape($env:USERNAME) -and $acl -notmatch 'Everyone|BUILTIN\\Users|Authenticated Users')
foreach ($n in 'HA_MATERIAL_MODE', 'HA_MATERIAL_PORT', 'TZ', 'HA_MATERIAL_TAG', 'HA_MATERIAL_TUNNEL_TOKEN') { Remove-Item "env:$n" -ErrorAction SilentlyContinue }

# 2. A bad port is refused and nothing is written.
Remove-Item $envFile
$env:HA_MATERIAL_PORT = '99999'
$r = Run-Setup '' @('-Yes')
Remove-Item env:HA_MATERIAL_PORT
Check '-Yes refuses a bad port and writes nothing' ($r.Code -eq 1 -and -not (Test-Path $envFile) -and $r.Text -match '1 to 65535')

# 3. Line by line: full, Back from the port, plain, a port, the defaults, save.
$r = Run-Setup "2`n<`n1`n9124`n`n`n`n1`n" @()
Check 'line by line, with Back, saves the reviewed values' ($r.Code -eq 0 -and (Saved) -contains 'HA_MATERIAL_MODE=plain' -and (Saved) -contains 'HA_MATERIAL_PORT=9124')

# 4. Cancel on the review writes nothing.
Remove-Item $envFile
$r = Run-Setup "1`n9126`n`n`n`n3`n" @()
Check 'Cancel on the review writes nothing' ($r.Code -eq 1 -and -not (Test-Path $envFile))

# 5. A re-run keeps the saved values.
Set-Content $envFile "HA_MATERIAL_PORT=9127`r`nTZ=Asia/Tokyo"
$r = Run-Setup "`n`n`n`n`n1`n" @()
Check 'a re-run keeps the saved values' ((Saved) -contains 'HA_MATERIAL_PORT=9127' -and (Saved) -contains 'TZ=Asia/Tokyo')

Remove-Item -Recurse -Force $work
Write-Host "$failures failed"
exit $failures
