<#
Interactive setup for host.bat: asks for every value it cannot choose itself,
chooses the rest (a free port, this computer's time zone), shows a review and
writes .env next to compose.yaml so only you can read it. host.bat runs it on its
first run and with --setup.

In a console it is a menu you move with the arrow keys, with Back (Left or Esc)
on every step. With piped input it asks line by line. With -Yes it asks nothing
and takes the values from the environment and the existing .env:
  HA_MATERIAL_MODE=plain|full  HA_MATERIAL_PORT  TZ  HA_MATERIAL_TAG
  HA_MATERIAL_TUNNEL_TOKEN (optional; plain mode only)
A re-run keeps every saved value unless it is changed, and other lines of .env
are kept. The tunnel token is never printed. Exit code 0 saved, 1 cancelled or
refused.
#>
param(
  [switch]$Yes,
  [string]$EnvFile = (Join-Path (Split-Path -Parent $PSScriptRoot) '.env')
)
$ErrorActionPreference = 'Stop'
$Keys = @('HA_MATERIAL_MODE', 'HA_MATERIAL_PORT', 'TZ', 'HA_MATERIAL_TAG', 'HA_MATERIAL_TUNNEL_TOKEN')
$Interactive = -not [Console]::IsInputRedirected -and -not [Console]::IsOutputRedirected

function Get-Saved([string]$Name) {
  if (-not (Test-Path $EnvFile)) { return '' }
  $line = Get-Content $EnvFile | Where-Object { $_ -like "$Name=*" } | Select-Object -Last 1
  if ($line) { return $line.Substring($Name.Length + 1) } else { return '' }
}

function Test-PortFree([int]$Port) {
  $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
  return -not ($listeners | Where-Object { $_.Port -eq $Port })
}

function Get-FreePort([int]$Port) {
  while (-not (Test-PortFree $Port) -and $Port -lt 65535) { $Port++ }
  return $Port
}

# The container wants an IANA time zone name; Windows names its zones differently.
function Get-LocalIanaZone {
  $id = [TimeZoneInfo]::Local.Id
  $iana = $null
  if ([TimeZoneInfo].GetMethod('TryConvertWindowsIdToIanaId', [type[]]@([string], [string].MakeByRefType()))) {
    if ([TimeZoneInfo]::TryConvertWindowsIdToIanaId($id, [ref]$iana)) { return $iana }
  }
  $map = @{
    'UTC' = 'UTC'; 'GMT Standard Time' = 'Europe/London'; 'W. Europe Standard Time' = 'Europe/Berlin'
    'Romance Standard Time' = 'Europe/Paris'; 'Central Europe Standard Time' = 'Europe/Budapest'
    'E. Europe Standard Time' = 'Europe/Chisinau'; 'Eastern Standard Time' = 'America/New_York'
    'Central Standard Time' = 'America/Chicago'; 'Mountain Standard Time' = 'America/Denver'
    'Pacific Standard Time' = 'America/Los_Angeles'; 'China Standard Time' = 'Asia/Shanghai'
    'Tokyo Standard Time' = 'Asia/Tokyo'; 'Singapore Standard Time' = 'Asia/Singapore'
    'India Standard Time' = 'Asia/Kolkata'; 'AUS Eastern Standard Time' = 'Australia/Sydney'
  }
  if ($map.ContainsKey($id)) { return $map[$id] }
  return 'UTC'
}

function Test-Port([string]$Value, [string]$Current) {
  $n = 0
  if (-not [int]::TryParse($Value, [ref]$n) -or $n -lt 1 -or $n -gt 65535) { return 'A port is a number from 1 to 65535.' }
  if ($Value -ne $Current -and -not (Test-PortFree $n)) { return "Port $Value is in use on this computer. Choose another." }
  return ''
}
function Test-Zone([string]$Value, [string]$Current) {
  if ($Value -eq 'UTC') { return '' }
  if ($Value -notmatch '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){1,2}$') { return 'Write a time zone like Europe/London or America/Toronto.' }
  return ''
}
function Test-Tag([string]$Value, [string]$Current) {
  if ($Value -notmatch '^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$') { return 'An image tag is letters, digits, dots, dashes and underscores.' }
  return ''
}

function Read-Line { $line = [Console]::In.ReadLine(); if ($null -eq $line) { throw 'Input ended.' }; return $line }

# Returns the chosen index, or -1 for Back.
function Select-Option([string]$Title, [int]$Selected, [string[]]$Options) {
  if (-not $Interactive) {
    while ($true) {
      Write-Host ''; Write-Host $Title
      for ($i = 0; $i -lt $Options.Count; $i++) {
        $mark = if ($i -eq $Selected) { ' (default)' } else { '' }
        Write-Host "  $($i + 1)) $($Options[$i])$mark"
      }
      Write-Host -NoNewline "Choose 1 to $($Options.Count), Enter for the default, b to go back: "
      $answer = Read-Line
      if ($answer -eq 'b') { return -1 }
      if ($answer -eq '') { return $Selected }
      $n = 0
      if ([int]::TryParse($answer, [ref]$n) -and $n -ge 1 -and $n -le $Options.Count) { return $n - 1 }
      Write-Host '  That is not one of the choices.'
    }
  }
  Write-Host ''; Write-Host $Title -ForegroundColor White
  $top = [Console]::CursorTop
  while ($true) {
    [Console]::SetCursorPosition(0, $top)
    for ($i = 0; $i -lt $Options.Count; $i++) {
      $text = if ($i -eq $Selected) { "  > $($Options[$i]) " } else { "    $($Options[$i]) " }
      $text = $text.PadRight([Console]::WindowWidth - 1)
      if ($i -eq $Selected) { Write-Host $text -BackgroundColor DarkCyan -ForegroundColor White } else { Write-Host $text }
    }
    Write-Host 'Up and Down to move, Enter to choose, Left or Esc to go back' -ForegroundColor DarkGray
    $key = [Console]::ReadKey($true)
    switch ($key.Key) {
      'UpArrow' { $Selected = ($Selected + $Options.Count - 1) % $Options.Count }
      'DownArrow' { $Selected = ($Selected + 1) % $Options.Count }
      'Enter' { return $Selected }
      'LeftArrow' { return -1 }
      'Escape' { return -1 }
    }
  }
}

# Returns the value, or $null for Back.
function Read-Value([string]$Label, [string]$Default, [scriptblock]$Check, [switch]$Secret) {
  while ($true) {
    Write-Host ''; Write-Host $Label
    if ($Secret) {
      $state = if ($Default) { 'It is set.' } else { 'It is not set.' }
      Write-Host -NoNewline "  $state Enter keeps it, - clears it, < goes back: "
      if ($Interactive) {
        $secure = Read-Host -AsSecureString
        $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
      } else { $value = Read-Line; Write-Host '' }
      if ($value -eq '<') { return $null }
      if ($value -eq '') { $value = $Default }
      if ($value -eq '-') { $value = '' }
    } else {
      Write-Host -NoNewline "  [$Default] Enter keeps it, < goes back: "
      $value = if ($Interactive) { Read-Host } else { Read-Line }
      if ($value -eq '<') { return $null }
      if ($value -eq '') { $value = $Default }
    }
    $problem = if ($Check) { & $Check $value $Default } else { '' }
    if (-not $problem) { return $value }
    Write-Host "  $problem"
  }
}

function Write-EnvFile([hashtable]$Values) {
  $lines = @()
  if (Test-Path $EnvFile) {
    $pattern = '^(' + ($Keys -join '|') + ')='
    $lines = @(Get-Content $EnvFile | Where-Object { $_ -notmatch $pattern })
  } else { $lines = @('# Written by host.bat --setup. Run it again to change a value.') }
  foreach ($k in $Keys) { if ($Values[$k]) { $lines += "$k=$($Values[$k])" } }
  $tmp = "$EnvFile.$([guid]::NewGuid().ToString('N').Substring(0, 6))"
  [IO.File]::WriteAllText($tmp, (($lines -join "`r`n") + "`r`n"), (New-Object Text.UTF8Encoding $false))
  # Only the person running this can read or change it.
  & icacls $tmp /inheritance:r /grant:r "$($env:USERNAME):(F)" | Out-Null
  Move-Item -Force $tmp $EnvFile
}

$savedPort = Get-Saved 'HA_MATERIAL_PORT'
$v = @{
  HA_MATERIAL_MODE = $(if ($env:HA_MATERIAL_MODE) { $env:HA_MATERIAL_MODE } elseif (Get-Saved 'HA_MATERIAL_MODE') { Get-Saved 'HA_MATERIAL_MODE' } else { 'plain' })
  HA_MATERIAL_PORT = $(if ($env:HA_MATERIAL_PORT) { $env:HA_MATERIAL_PORT } elseif ($savedPort) { $savedPort } else { "$(Get-FreePort 8123)" })
  TZ = $(if (Get-Saved 'TZ') { Get-Saved 'TZ' } elseif ($env:TZ) { $env:TZ } else { Get-LocalIanaZone })
  HA_MATERIAL_TAG = $(if ($env:HA_MATERIAL_TAG) { $env:HA_MATERIAL_TAG } elseif (Get-Saved 'HA_MATERIAL_TAG') { Get-Saved 'HA_MATERIAL_TAG' } else { 'latest' })
  HA_MATERIAL_TUNNEL_TOKEN = $(if ($null -ne $env:HA_MATERIAL_TUNNEL_TOKEN) { $env:HA_MATERIAL_TUNNEL_TOKEN } else { Get-Saved 'HA_MATERIAL_TUNNEL_TOKEN' })
}

if ($Yes) {
  foreach ($problem in @((Test-Port $v.HA_MATERIAL_PORT $savedPort), (Test-Zone $v.TZ ''), (Test-Tag $v.HA_MATERIAL_TAG ''))) {
    if ($problem) { Write-Host "Setup stopped: $problem"; exit 1 }
  }
  if ($v.HA_MATERIAL_MODE -ne 'plain' -and $v.HA_MATERIAL_MODE -ne 'full') { Write-Host 'Setup stopped: HA_MATERIAL_MODE is plain or full.'; exit 1 }
  if ($v.HA_MATERIAL_MODE -eq 'full') { $v.HA_MATERIAL_TUNNEL_TOKEN = '' }
  Write-EnvFile $v; Write-Host "Saved $EnvFile."; exit 0
}

Write-Host 'Setting up Home Assistant Material. Nothing is written until you confirm on the last step.'
$step = 0
try {
  while ($true) {
    switch ($step) {
      0 {
        $pick = Select-Option 'Hosting mode' $(if ($v.HA_MATERIAL_MODE -eq 'full') { 1 } else { 0 }) @(
          "Plain: one container, uses this computer's Docker",
          'Full: its own Docker engine inside, for apps, the app store and real updates')
        if ($pick -lt 0) { Write-Host 'Setup cancelled. Nothing was written.'; exit 1 }
        $v.HA_MATERIAL_MODE = $(if ($pick -eq 1) { 'full' } else { 'plain' }); $step = 1
      }
      1 {
        $r = Read-Value 'Port on this computer (a free one is suggested)' $v.HA_MATERIAL_PORT ${function:Test-Port}
        if ($null -eq $r) { $step = 0 } else { $v.HA_MATERIAL_PORT = $r; $step = 2 }
      }
      2 {
        $r = Read-Value 'Time zone (found on this computer)' $v.TZ ${function:Test-Zone}
        if ($null -eq $r) { $step = 1 } else { $v.TZ = $r; $step = 3 }
      }
      3 {
        $r = Read-Value 'Image tag (latest follows new releases)' $v.HA_MATERIAL_TAG ${function:Test-Tag}
        if ($null -eq $r) { $step = 2 } else { $v.HA_MATERIAL_TAG = $r; $step = 4 }
      }
      4 {
        if ($v.HA_MATERIAL_MODE -eq 'full') { $v.HA_MATERIAL_TUNNEL_TOKEN = ''; $step = 5; break }
        $r = Read-Value 'Cloud host tunnel token (optional; it reaches this instance from outside without opening a router port)' $v.HA_MATERIAL_TUNNEL_TOKEN $null -Secret
        if ($null -eq $r) { $step = 3 } else { $v.HA_MATERIAL_TUNNEL_TOKEN = $r; $step = 5 }
      }
      5 {
        Write-Host ''; Write-Host 'Review'
        Write-Host "  Mode:       $($v.HA_MATERIAL_MODE)"
        Write-Host "  Port:       $($v.HA_MATERIAL_PORT)"
        Write-Host "  Time zone:  $($v.TZ)"
        Write-Host "  Image tag:  $($v.HA_MATERIAL_TAG)"
        Write-Host "  Cloud host: $(if ($v.HA_MATERIAL_TUNNEL_TOKEN) { 'token set' } else { 'off' })"
        Write-Host "  Written to: $EnvFile (only you can read it)"
        $pick = Select-Option 'Save these values?' 0 @('Save', 'Go back and change something', 'Cancel without saving')
        if ($pick -lt 0 -or $pick -eq 1) { $step = $(if ($v.HA_MATERIAL_MODE -eq 'full') { 3 } else { 4 }); break }
        if ($pick -eq 2) { Write-Host 'Setup cancelled. Nothing was written.'; exit 1 }
        Write-EnvFile $v; Write-Host "Saved $EnvFile."; exit 0
      }
    }
  }
} catch {
  Write-Host "Setup stopped: $($_.Exception.Message) Nothing was written."
  exit 1
}
