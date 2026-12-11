'use strict';
// Quick pack: files and folders dropped (or picked) become one new VHDX in the folder they came
// from, sized automatically, with every file checked by SHA-256 against its source. Sources are
// only read: nothing is moved, changed or deleted, and an existing file is never overwritten.
//
// The plan (place, name, size) is worked out here without administrator rights. Making the disk
// needs them, so the work runs as one PowerShell script through a single UAC prompt (or directly
// when the app already runs elevated). The script reports progress to a JSON file and watches a
// control file for pause, resume and cancel.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run } = require('./util');

const MiB = 1048576;
const CLUSTER = 4096;
const VHDX_MAX = 64 * 1099511627776;
const FILESYSTEMS = ['NTFS', 'exFAT', 'ReFS'];
const ps = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const win = path.win32;

function checkItem(p) {
  if (typeof p !== 'string' || !win.isAbsolute(p) || /[\r\n"*?<>|]/.test(p.slice(2)) || p.length > 32000) throw new Error('Give full paths of files or folders.');
  if (/^[a-z]:\\?$/i.test(p)) throw new Error('A whole drive cannot be packed; choose folders or files on it.');
  return p;
}

/** The name the disk takes: the single item (less its extension) or the folder the items came from. */
function baseName(items) {
  const one = items.length === 1 ? win.basename(items[0]) : win.basename(win.dirname(items[0]));
  const stem = items.length === 1 ? one.replace(/\.[^.]+$/, '') || one : one;
  return (stem.replace(/[\\/:*?"<>|]/g, '_').trim() || 'Quick pack').slice(0, 120);
}

/** A free file name in folder: Name.vhdx, then Name (1).vhdx and so on. Nothing is overwritten. */
function freeName(folder, name, exists) {
  for (let i = 0; i < 10000; i++) {
    const file = win.join(folder, name + (i ? ' (' + i + ')' : '') + '.vhdx');
    if (!exists(file)) return file;
  }
  throw new Error('No free name was found for the new disk in ' + folder + '.');
}

/**
 * Disk size for the measured content: each file rounded up to whole clusters, file-system records
 * for every file and folder, the partition table and reserved partition, and headroom. Rounded up to
 * a whole MiB. The copy grows the disk anyway if it still runs short.
 */
function sizeFor({ bytes, files, folders }) {
  const data = bytes;
  const records = (files + folders) * 4096;          // a file record plus index space per entry
  const fixed = 16 * MiB + 2 * MiB + 32 * MiB;       // reserved partition, GPT and alignment, volume metadata
  const headroom = Math.max(32 * MiB, Math.ceil((data + records) * 0.05));
  const total = Math.max(64 * MiB, data + records + fixed + headroom);
  return Math.ceil(total / MiB) * MiB;
}

/** Walks the dropped items and totals what will be copied, rounded to clusters. Unreadable entries are listed. */
function measure(items, fsx = fs) {
  const out = { bytes: 0, raw: 0, files: 0, folders: 0, unreadable: [] };
  const walk = (p) => {
    let st; try { st = fsx.lstatSync(p); } catch (e) { out.unreadable.push({ path: p, reason: e.code || e.message }); return; }
    if (st.isSymbolicLink()) { out.unreadable.push({ path: p, reason: 'a link, which is not followed' }); return; }
    if (st.isDirectory()) {
      out.folders++;
      let names; try { names = fsx.readdirSync(p); } catch (e) { out.unreadable.push({ path: p, reason: e.code || e.message }); return; }
      for (const n of names) walk(path.join(p, n));
    } else if (st.isFile()) {
      out.files++; out.raw += st.size; out.bytes += Math.ceil(st.size / CLUSTER) * CLUSTER;
    }
  };
  for (const i of items) walk(i);
  return out;
}

/** The whole plan, without touching anything. */
function plan(items, o = {}, deps = {}) {
  if (!Array.isArray(items) || !items.length) throw new Error('Drop or pick at least one file or folder.');
  items = [...new Set(items.map(checkItem))];
  const exists = deps.exists || ((f) => fs.existsSync(f));
  const folder = win.dirname(items[0]);
  const mixed = items.some((i) => win.dirname(i).toLowerCase() !== folder.toLowerCase());
  const m = deps.measured || measure(items, deps.fs);
  const fsType = FILESYSTEMS.includes(o.fs) ? o.fs : 'NTFS';
  const type = o.type === 'fixed' ? 'fixed' : 'expandable';
  // startSize lets a caller begin smaller than measured (the copy then grows the disk); never below 82 MiB.
  const size = Number.isFinite(o.startSize) && o.startSize >= 82 * MiB ? Math.ceil(o.startSize / MiB) * MiB : sizeFor(m);
  if (size > VHDX_MAX) throw new Error('That is more than a VHDX can hold (64 TB).');
  const into = typeof o.into === 'string' && o.into ? o.into : null;
  if (into) {
    if (!win.isAbsolute(into) || !/\.vhdx?$/i.test(into)) throw new Error('Files can be added to a .vhdx or .vhd file.');
    if (!exists(into)) throw new Error('That virtual disk is not there: ' + into + '.');
  }
  const file = into || (o.file ? o.file : freeName(folder, baseName(items), exists));
  const label = baseName(items).replace(/[^A-Za-z0-9 _-]/g, '').slice(0, fsType === 'NTFS' ? 32 : 11) || 'Quick pack';
  const notes = [];
  if (mixed) notes.push('The items came from different folders, so the disk is placed in the first one: ' + folder + '.');
  if (m.unreadable.length) notes.push(m.unreadable.length + ' item' + (m.unreadable.length === 1 ? '' : 's') + ' cannot be read and will be listed as skipped; the pack will be partial.');
  if (into) notes.push('Adds to the existing disk. Files already on it are kept, not replaced; it grows if it needs room.');
  if (o.permissions) notes.push('Permissions are copied as well.');
  if (o.fit && !into) notes.push('After the check, the volume is shrunk to fit and the disk file compacted.');
  return { items, folder, file, into, mixed, size, type, fs: fsType, label, measured: m, notes, permissions: !!o.permissions, fit: !!o.fit && !into };
}

/** The PowerShell the elevated step runs. Paths are passed in a JSON job file, never on a command line. */
function script() {
  return String.raw`$ErrorActionPreference = 'Stop'
$job = Get-Content -LiteralPath $args[0] -Raw -Encoding UTF8 | ConvertFrom-Json
$progressFile = $job.progress; $control = $job.control; $created = $false; $mounted = $false
$adding = [bool]$job.into; $final = $job.file
if (-not $adding) { $job.file = Join-Path (Split-Path -LiteralPath $final) ('.quick-pack-' + [guid]::NewGuid().ToString('N') + '.vhdx') }
$copyFlag = if ($job.permissions) { '/COPY:DATS' } else { '/COPY:DAT' }
function Say($o) { $o.at = (Get-Date).ToString('o'); ($o | ConvertTo-Json -Depth 6 -Compress) | Set-Content -LiteralPath $progressFile -Encoding UTF8 }
$state = @{ kept = @(); stage = 'make'; bytesDone = 0; filesDone = 0; bytesTotal = [int64]$job.raw; filesTotal = [int]$job.files; current = ''; growth = @(); skipped = @(); mismatched = @() }
function Wait-Control { while ($true) { $c = if (Test-Path -LiteralPath $control) { "$(Get-Content -LiteralPath $control -Raw)".Trim() } else { '' }
  if ($c -eq 'cancel') { throw 'QUICKPACK_CANCELLED' }; if ($c -ne 'pause') { $state.paused = $false; return }; $state.paused = $true; Say $state; Start-Sleep -Milliseconds 500 }; }
function Hash([string]$p) { $sha = [System.Security.Cryptography.SHA256]::Create(); $fs = [System.IO.File]::Open($p, 'Open', 'Read', 'ReadWrite'); try { -join ($sha.ComputeHash($fs) | ForEach-Object { $_.ToString('x2') }) } finally { $fs.Dispose(); $sha.Dispose() } }
# Runs robocopy while watching the control file: pause stops it and resume runs it again (robocopy
# skips files already copied whole and copies the interrupted one again); cancel stops it at once.
function Robo($roboArgs) {
  while ($true) {
    $proc = Start-Process robocopy.exe -ArgumentList $roboArgs -PassThru -WindowStyle Hidden
    $stopped = $false
    while (-not $proc.HasExited) {
      $c = if (Test-Path -LiteralPath $control) { "$(Get-Content -LiteralPath $control -Raw)".Trim() } else { '' }
      if ($c -eq 'pause' -or $c -eq 'cancel') { try { $proc.Kill() } catch {}; $proc.WaitForExit(); $stopped = $true; break }
      if ($state.root) { try { $vv = (Volume) | Get-Volume; $state.bytesDone = [int64]($vv.Size - $vv.SizeRemaining); Say $state } catch {} }
      Start-Sleep -Milliseconds 400
    }
    if (-not $stopped) { $proc.WaitForExit(); return $proc.ExitCode }
    # A file cut off mid-copy is removed so the next run copies it whole. Only copies this run is
    # making are looked at (never files that were on the disk before), and only unfinished ones.
    foreach ($pp in $script:current) { if (Test-Path -LiteralPath $pp[1]) { $a1 = Get-Item -LiteralPath $pp[0] -Force; $b1 = Get-Item -LiteralPath $pp[1] -Force
      if ($a1.Length -ne $b1.Length -or $a1.LastWriteTimeUtc -ne $b1.LastWriteTimeUtc) { Remove-Item -LiteralPath $pp[1] -Force } } }
    Wait-Control
    $state.paused = $false; Say $state
  }
}
function Q([string]$p) { if ($p.EndsWith('\')) { $p += '.' }; '"' + $p + '"' }
function Root { ((Volume).AccessPaths | Where-Object { $_ -match '^[A-Z]:\\$' } | Select-Object -First 1) }
function Volume { Get-DiskImage -ImagePath $job.file | Get-Disk | Get-Partition | Where-Object Type -ne 'Reserved' | Select-Object -Last 1 }
function Grow([int64]$need) {
  $p = Volume; $v = $p | Get-Volume; if ($v.SizeRemaining -ge $need) { return $p }
  $img = Get-DiskImage -ImagePath $job.file; $from = $img.Size; $to = [int64]([math]::Ceiling(($from + ($need - $v.SizeRemaining) * 1.1 + 64MB) / 1MB) * 1MB)
  $host_ = (Get-Item -LiteralPath (Split-Path -LiteralPath $job.file)).PSDrive; if ($host_.Free -lt ($to - $from)) { throw ('There is not enough free space beside the disk to grow it: ' + [math]::Round(($to - $from - $host_.Free) / 1MB) + ' MB short.') }
  Dismount-DiskImage -ImagePath $job.file | Out-Null
  $dp = Join-Path $env:TEMP ('qp-grow-' + [guid]::NewGuid() + '.txt'); $l1 = 'select vdisk file="' + $job.file + '"'; $l2 = 'expand vdisk maximum=' + [int64]($to / 1MB); Set-Content -LiteralPath $dp -Encoding ASCII -Value @($l1, $l2)
  $o = & diskpart.exe /s $dp; Remove-Item -LiteralPath $dp -Force; if ($LASTEXITCODE -ne 0) { throw ('DiskPart could not grow the disk: ' + ($o -join ' ')) }
  Mount-DiskImage -ImagePath $job.file | Out-Null; Start-Sleep -Milliseconds 800
  $p = Volume; $max = (Get-PartitionSupportedSize -DiskNumber $p.DiskNumber -PartitionNumber $p.PartitionNumber).SizeMax; Resize-Partition -DiskNumber $p.DiskNumber -PartitionNumber $p.PartitionNumber -Size $max
  $state.growth += @{ from = $from; to = $to }; return (Volume)
}
try {
  if ($adding) {
    if (-not (Test-Path -LiteralPath $job.file)) { throw ('That virtual disk is not there: ' + $job.file + '.') }
    if ((Get-DiskImage -ImagePath $job.file).Attached) { throw 'That disk is attached. Detach it first, so nothing else is writing to it.' }
    # DiskPart refuses some characters in a file name, so the disk is reached through a plain-named
    # hard link beside it. The disk itself is never renamed; the link is removed at the end.
    $link = Join-Path (Split-Path -LiteralPath $final) ('.quick-pack-' + [guid]::NewGuid().ToString('N') + '.vhdx')
    New-Item -ItemType HardLink -Path $link -Target $final | Out-Null; $job.file = $link
    Say $state
    Mount-DiskImage -ImagePath $job.file | Out-Null; $mounted = $true; Start-Sleep -Milliseconds 800
  } else {
  if (Test-Path -LiteralPath $final) { throw ('A file is already there: ' + $final + '. Nothing was overwritten.') }
  Say $state
  $dp = Join-Path $env:TEMP ('qp-make-' + [guid]::NewGuid() + '.txt')
  $make = 'create vdisk file="' + $job.file + '" maximum=' + [int64]($job.size / 1MB) + ' type=' + $job.type
  Set-Content -LiteralPath $dp -Encoding ASCII -Value $make
  $o = & diskpart.exe /s $dp; Remove-Item -LiteralPath $dp -Force
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $job.file)) { throw ('DiskPart could not create the disk (' + $make + '): ' + (($o | Where-Object { $_ -and $_ -notmatch 'Microsoft DiskPart|Copyright|On computer' }) -join ' ')) }
  $created = $true
  $d = (Mount-DiskImage -ImagePath $job.file -PassThru | Get-DiskImage).Number; $mounted = $true
  Initialize-Disk -Number $d -PartitionStyle GPT
  $p = New-Partition -DiskNumber $d -UseMaximumSize -AssignDriveLetter
  Format-Volume -Partition $p -FileSystem $job.fs -NewFileSystemLabel $job.label -Confirm:$false | Out-Null
  }
  $root = Root
  if (-not $root) { throw 'The new volume has no drive letter.' }
  $state.stage = 'copy'; $state.root = $root; Say $state
  $pairs = @()
  # In add mode, what is already on the disk is listed first and never replaced.
  $existing = @{}
  if ($adding) { Get-ChildItem -LiteralPath $root -Recurse -Force -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\System Volume Information\\' } | ForEach-Object { $existing[$_.FullName.Substring($root.Length)] = $true } }
  foreach ($item in $job.items) {
    Wait-Control
    $name = Split-Path -Leaf $item; $state.current = $item; Say $state
    if (Test-Path -LiteralPath $item -PathType Container) {
      $item = (Get-Item -LiteralPath $item -Force).FullName.TrimEnd('\')
      $files = @(Get-ChildItem -LiteralPath $item -Recurse -Force -File -Attributes !ReparsePoint -ErrorAction SilentlyContinue)
      $new = @($files | Where-Object { -not $existing.ContainsKey((Join-Path $name $_.FullName.Substring($item.Length + 1))) })
      $need = ($new | Measure-Object Length -Sum).Sum + 4096 * ($files.Count + 1) + 16MB; Grow $need | Out-Null; $root = Root
      $dest = Join-Path $root $name
      $keep = @(); if ($adding) { $keep = @('/XC', '/XN', '/XO') }
      $script:current = @($new | ForEach-Object { ,@($_.FullName, (Join-Path $dest $_.FullName.Substring($item.Length + 1))) })
      $rc = Robo ((@((Q $item), (Q $dest), '/E', $copyFlag, '/DCOPY:DAT', '/XJ') + $keep + @( '/R:1', '/W:1', '/NP', '/NFL', '/NDL', '/NJH', '/NJS')))
      if ($rc -ge 8) { $state.skipped += @{ path = $item; reason = 'robocopy reported code ' + $rc } }
      foreach ($f in $files) { $rel = Join-Path $name $f.FullName.Substring($item.Length + 1); if ($existing.ContainsKey($rel)) { $state.kept += $rel } else { $pairs += ,@($f.FullName, (Join-Path $root $rel), $f.Length) } }
    } else {
      $f = Get-Item -LiteralPath $item -Force
      if ($existing.ContainsKey($name)) { $state.kept += $name; continue }
      Grow ($f.Length + 16MB) | Out-Null; $root = Root
      $script:current = @(,@($f.FullName, (Join-Path $root $name)))
      $rc = Robo (@((Q (Split-Path -LiteralPath $item)), (Q $root), ('"' + $name + '"'), $copyFlag, '/R:1', '/W:1', '/NP', '/NFL', '/NDL', '/NJH', '/NJS'))
      if ($rc -ge 8) { $state.skipped += @{ path = $item; reason = 'robocopy reported code ' + $rc } }
      $pairs += ,@($f.FullName, (Join-Path $root $name), $f.Length)
    }
    $state.bytesDone = [int64](((Volume) | Get-Volume).Size - ((Volume) | Get-Volume).SizeRemaining); Say $state
  }
  $state.stage = 'verify'; $state.bytesDone = 0; Say $state
  foreach ($pair in $pairs) {
    Wait-Control
    $src = $pair[0]; $dst = $pair[1]; $state.current = $src
    if (-not (Test-Path -LiteralPath $dst)) { if (-not ($state.skipped | Where-Object { $src.StartsWith($_.path) })) { $state.skipped += @{ path = $src; reason = 'not copied' } }; continue }
    try { $a = Hash $src } catch { $state.skipped += @{ path = $src; reason = $_.Exception.Message }; continue }
    $b = Hash $dst
    if ($a -ne $b) { $state.mismatched += $src } else { $state.filesDone++ }
    $state.bytesDone += [int64]$pair[2]; if (($state.filesDone % 20) -eq 0) { Say $state }
  }
  if ($job.fit -and -not $adding) {
    $state.stage = 'fit'; Say $state
    $p = Volume; $sz = Get-PartitionSupportedSize -DiskNumber $p.DiskNumber -PartitionNumber $p.PartitionNumber
    $target = [int64]([math]::Ceiling(($sz.SizeMin + 64MB) / 1MB) * 1MB)
    if ($target -lt $p.Size) { Resize-Partition -DiskNumber $p.DiskNumber -PartitionNumber $p.PartitionNumber -Size $target; $state.fitVolume = @{ from = $p.Size; to = $target } }
  }
  $state.stage = 'detach'; Say $state
  Dismount-DiskImage -ImagePath $job.file | Out-Null; $mounted = $false
  if ($job.fit -and -not $adding) {
    $before = (Get-Item -LiteralPath $job.file).Length
    if (Get-Command Resize-VHD -ErrorAction SilentlyContinue) { Resize-VHD -Path $job.file -ToMinimumSize; $state.fitDisk = 'resized to its smallest size' }
    elseif ($job.type -eq 'expandable') {
      $dp = Join-Path $env:TEMP ('qp-fit-' + [guid]::NewGuid() + '.txt'); $l1 = 'select vdisk file="' + $job.file + '"'; Set-Content -LiteralPath $dp -Encoding ASCII -Value @($l1, 'compact vdisk')
      $o = & diskpart.exe /s $dp; Remove-Item -LiteralPath $dp -Force
      $state.fitDisk = if ($LASTEXITCODE -eq 0) { 'compacted; its virtual size stays because this Windows has no Hyper-V module' } else { 'not compacted: ' + (($o | Where-Object { $_ -and $_ -notmatch 'Microsoft DiskPart|Copyright|On computer' }) -join ' ') }
    } else { $state.fitDisk = 'a fixed disk keeps its size without the Hyper-V module' }
    $state.fitFile = @{ from = $before; to = (Get-Item -LiteralPath $job.file).Length }
  }
  if (-not $adding -and (Test-Path -LiteralPath $final)) { throw ('A file appeared at ' + $final + ' while packing. Nothing was overwritten.') }
  if (-not $adding) { Rename-Item -LiteralPath $job.file -NewName (Split-Path -Leaf $final) } else { Remove-Item -LiteralPath $job.file -Force }
  $job.file = $final
  $state.stage = 'done'; $state.ok = $true; $state.complete = ($state.skipped.Count -eq 0 -and $state.mismatched.Count -eq 0)
  $state.fileBytes = (Get-Item -LiteralPath $job.file).Length; $state.virtualSize = (Get-DiskImage -ImagePath $job.file).Size; Say $state
} catch {
  $msg = "$($_.Exception.Message)"; if ($_.TargetObject -eq 'QUICKPACK_CANCELLED' -or $msg -eq 'QUICKPACK_CANCELLED') { $state.cancelled = $true; $msg = 'Cancelled.' }
  try { if ($mounted) { Dismount-DiskImage -ImagePath $job.file | Out-Null } } catch {}
  if ($created) { try { Remove-Item -LiteralPath $job.file -Force; $state.removed = $true } catch { $state.removed = $false } }
  if ($adding -and $job.file -ne $final) { try { Remove-Item -LiteralPath $job.file -Force } catch {} }
  if ($adding -and $state.stage -ne 'make') { $msg += ' Files already copied stay on the disk; nothing that was on it was changed.' }
  $state.stage = 'stopped'; $state.ok = $false; $state.error = $msg; Say $state
}
`;
}

class QuickPack {
  constructor(mgr, onProgress) { this.m = mgr; this.onProgress = onProgress || (() => {}); this.active = null; this.db = mgr.db.quickpack = mgr.db.quickpack || { express: true, fs: 'NTFS', type: 'expandable', log: [] }; }
  settings() { return { express: this.db.express !== false, fs: this.db.fs, type: this.db.type, permissions: !!this.db.permissions, fit: !!this.db.fit }; }
  setSettings(o) { if ('express' in o) this.db.express = !!o.express; if ('permissions' in o) this.db.permissions = !!o.permissions; if ('fit' in o) this.db.fit = !!o.fit; if (FILESYSTEMS.includes(o.fs)) this.db.fs = o.fs; if (['fixed', 'expandable'].includes(o.type)) this.db.type = o.type; this.m.save(); return this.settings(); }
  plan(items, o) { return plan(items, Object.assign({}, this.settings(), o || {})); }
  log() { return this.db.log; }
  control(cmd) {
    if (!this.active) return false; if (!['pause', 'resume', 'cancel'].includes(cmd)) throw new Error('Unknown action.');
    fs.writeFileSync(this.active.control, cmd === 'resume' ? '' : cmd); return true;
  }
  async start(items, o) {
    if (process.platform !== 'win32') throw new Error('Quick pack makes a Windows virtual disk, so it runs on Windows. This computer runs ' + os.type() + '.');
    if (this.active) throw new Error('A Quick pack is already running. Wait for it, or cancel it.');
    const p = this.plan(items, o);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ham-qp-'));
    const job = { into: p.into, permissions: p.permissions, fit: p.fit, items: p.items, file: p.file, size: p.size, type: p.type, fs: p.fs, label: p.label, raw: p.measured.raw, files: p.measured.files, progress: path.join(dir, 'progress.json'), control: path.join(dir, 'control.txt') };
    fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify(job), 'utf8');
    fs.writeFileSync(path.join(dir, 'pack.ps1'), '﻿' + script(), 'utf8');
    fs.writeFileSync(job.control, '');
    this.active = { dir, control: job.control };
    const read = () => { try { return JSON.parse(fs.readFileSync(job.progress, 'utf8').replace(/^﻿/, '')); } catch { return null; } };
    const timer = setInterval(() => { const s = read(); if (s) this.onProgress(Object.assign({ file: p.file }, s)); }, 500);
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'pack.ps1'), path.join(dir, 'job.json')];
    const elevated = (await run('powershell', ['-NoProfile', '-Command', '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'])).out.trim() === 'True';
    const r = elevated
      ? await run('powershell', args, { timeout: 24 * 3600e3 })
      : await run('powershell', ['-NoProfile', '-Command', 'try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList @(' + args.map((a) => ps(a.includes(' ') ? '"' + a + '"' : a)).join(',') + ') } catch { exit 5 }'], { timeout: 24 * 3600e3 });
    clearInterval(timer);
    const s = read();
    fs.rmSync(dir, { recursive: true, force: true }); this.active = null;
    const result = s || { ok: false, stage: 'stopped', error: r.code === 5 ? 'The administrator prompt was cancelled or refused. Nothing was made.' : 'No result came back from the pack. Check whether ' + p.file + ' exists before trusting it.' };
    const entry = Object.assign({ at: new Date().toISOString(), file: p.file, items: p.items.length, size: p.size, notes: p.notes }, result);
    this.db.log.unshift(entry); this.db.log = this.db.log.slice(0, 100); this.m.save();
    this.onProgress(Object.assign({ file: p.file, final: true }, result));
    return entry;
  }
}

module.exports = { QuickPack, plan, measure, sizeFor, freeName, baseName, script, checkItem };
