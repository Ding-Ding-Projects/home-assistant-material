'use strict';
// Installer studio: fill the file list from a virtual disk image the person picks.
//
// Everything here is read on this computer; nothing goes over the network. An ISO is read
// directly (ISO 9660, with Joliet for long names), on any system and without attaching it.
// A VHD or VHDX holds a Windows file system, so Windows attaches it read-only for a moment
// through one administrator prompt, its files are copied into a staging folder, and it is
// detached again. Either way the installer's files come from the staging folder, so the
// image can be moved or detached later without breaking a build. The image itself is never
// written to, and an existing folder is never overwritten.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SECTOR = 2048;
const MAX_FILES = 20000;
const IMAGE = /\.(iso|vhdx?)$/i;

function kindOf(file) {
  const m = IMAGE.exec(String(file || ''));
  if (!m) throw new Error('Choose a .iso, .vhd or .vhdx file.');
  return m[1].toLowerCase() === 'iso' ? 'iso' : 'vhd';
}

// A name read from an image becomes one path part, or nothing when it could climb out of
// the staging folder or is not a name Windows can hold.
function safePart(name) {
  const n = String(name || '').replace(/[\u0000-\u001f]/g, '');
  if (!n || n === '.' || n === '..' || /[\\/:*?"<>|]/.test(n)) return '';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) return '';
  return n;
}

// ----- ISO 9660 and Joliet, read with plain file reads
function readAt(fd, pos, len) {
  const b = Buffer.alloc(len);
  let got = 0;
  while (got < len) {
    const n = fs.readSync(fd, b, got, len - got, pos + got);
    if (!n) break;
    got += n;
  }
  return got === len ? b : b.subarray(0, got);
}
function isJoliet(vd) {
  const esc = vd.subarray(88, 91).toString('latin1');
  return esc === '%/@' || esc === '%/C' || esc === '%/E';
}
function recordName(rec, joliet) {
  const len = rec[32];
  const raw = rec.subarray(33, 33 + len);
  if (len === 1 && (raw[0] === 0 || raw[0] === 1)) return null; // this folder and its parent
  let name = joliet ? Buffer.from(raw.subarray(0, len - (len % 2))).swap16().toString('utf16le') : raw.toString('latin1');
  name = name.replace(/;\d+$/, '');
  if (!joliet) name = name.replace(/\.$/, '');
  return name;
}
// Every record in one directory extent; records never cross a sector boundary.
function dirRecords(fd, lba, size) {
  const data = readAt(fd, lba * SECTOR, size);
  const out = [];
  let i = 0;
  while (i < data.length) {
    const len = data[i];
    if (!len) { i = (Math.floor(i / SECTOR) + 1) * SECTOR; continue; }
    if (len < 34 || i + len > data.length) break;
    out.push(data.subarray(i, i + len));
    i += len;
  }
  return out;
}

/** The files and folders on an ISO image, without attaching or changing it. */
function readIso(file) {
  const fd = fs.openSync(file, 'r');
  try {
    let primary = null, joliet = null;
    for (let s = 16; s < 64; s++) {
      const vd = readAt(fd, s * SECTOR, SECTOR);
      if (vd.length < SECTOR || vd.subarray(1, 6).toString('latin1') !== 'CD001') break;
      if (vd[0] === 255) break;
      if (vd[0] === 1 && !primary) primary = vd;
      if (vd[0] === 2 && isJoliet(vd) && !joliet) joliet = vd;
    }
    if (!primary && !joliet) throw new Error('This file is not an ISO 9660 disc image.');
    const vd = joliet || primary, useJoliet = !!joliet;
    const label = (useJoliet ? Buffer.from(vd.subarray(40, 72)).swap16().toString('utf16le') : vd.subarray(40, 72).toString('latin1')).replace(/\u0000/g, '').trim();
    const root = vd.subarray(156, 190);
    const files = [], skipped = [];
    let folders = 0, bytes = 0;
    const seen = new Set();
    const walk = (lba, size, rel, depth) => {
      if (depth > 32 || seen.has(lba)) return;
      seen.add(lba);
      for (const rec of dirRecords(fd, lba, size)) {
        const name = recordName(rec, useJoliet);
        if (name == null) continue;
        const flags = rec[25], extent = rec.readUInt32LE(2), length = rec.readUInt32LE(10);
        const part = safePart(name);
        const where = rel ? rel + '\\' + name : name;
        if (!part) { skipped.push({ path: where, reason: 'a name that cannot be a file name on Windows' }); continue; }
        if (flags & 0x02) { folders++; walk(extent, length, rel ? rel + '\\' + part : part, depth + 1); continue; }
        if (flags & 0x80) { skipped.push({ path: where, reason: 'a file split over several extents (over 4 GB), which is not read' }); continue; }
        if (files.length >= MAX_FILES) throw new Error('The image holds more than ' + MAX_FILES + ' files; choose a smaller one.');
        files.push({ path: rel ? rel + '\\' + part : part, size: length, extent });
        bytes += length;
      }
    };
    walk(root.readUInt32LE(2), root.readUInt32LE(10), '', 0);
    return { kind: 'iso', label, joliet: useJoliet, files, folders, bytes, skipped };
  } finally { fs.closeSync(fd); }
}

/** A folder name inside dir that does not exist yet: name, then name (1) and so on. */
function freeFolder(dir, name) {
  const base = (String(name).replace(/[\\/:*?"<>|]/g, '_').trim() || 'Disk image').slice(0, 80);
  for (let i = 0; i < 1000; i++) {
    const f = path.join(dir, base + (i ? ' (' + i + ')' : ''));
    if (!fs.existsSync(f)) return f;
  }
  throw new Error('No free folder name was found in ' + dir + '.');
}

/** Copies every listed file out of the ISO into dest, in 1 MB pieces. */
function extractIso(file, listing, dest) {
  const fd = fs.openSync(file, 'r');
  try {
    for (const f of listing.files) {
      const out = path.join(dest, ...f.path.split('\\'));
      if (path.relative(dest, out).startsWith('..')) throw new Error('A name in the image points outside the staging folder.');
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const w = fs.openSync(out, 'wx');
      try {
        let done = 0;
        while (done < f.size) {
          const n = Math.min(1048576, f.size - done);
          const b = readAt(fd, f.extent * SECTOR + done, n);
          if (b.length !== n) throw new Error(f.path + ' ends early in the image.');
          fs.writeSync(w, b);
          done += n;
        }
      } finally { fs.closeSync(w); }
    }
  } finally { fs.closeSync(fd); }
}

// ----- VHD and VHDX: attached read-only by Windows, copied, detached
const ps = (s) => "'" + String(s).replace(/'/g, "''") + "'";
/** The PowerShell that attaches the image read-only, copies each volume into dest and detaches it. */
function vhdScript(image, dest, resultFile) {
  return [
    '$ErrorActionPreference = "Stop"',
    '$r = @{ ok = $false; volumes = @() }',
    'try {',
    '  $img = Mount-DiskImage -ImagePath ' + ps(image) + ' -Access ReadOnly -PassThru | Get-DiskImage',
    '  try {',
    '    $parts = @(Get-Disk -Number $img.Number | Get-Partition | Where-Object { $_.Type -ne "Reserved" -and $_.Size -gt 0 })',
    '    $n = 0',
    '    foreach ($p in $parts) {',
    '      $vol = $p | Get-Volume -ErrorAction SilentlyContinue',
    '      if (-not $vol -or -not $vol.FileSystem) { continue }',
    '      $src = if ($p.DriveLetter) { "$($p.DriveLetter):\\" } else { @($p.AccessPaths | Where-Object { $_ -like "\\\\?\\Volume*" })[0] }',
    '      if (-not $src) { continue }',
    '      $n++',
    '      $to = if ($parts.Count -gt 1) { Join-Path ' + ps(dest) + ' ("Volume " + $n) } else { ' + ps(dest) + ' }',
    '      New-Item -ItemType Directory -Force -Path $to | Out-Null',
    '      robocopy $src $to /E /COPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD "System Volume Information" "$RECYCLE.BIN" | Out-Null',
    '      if ($LASTEXITCODE -ge 8) { throw ("Copying from the disk stopped with code " + $LASTEXITCODE + ".") }',
    '      $r.volumes += @{ label = $vol.FileSystemLabel; fileSystem = $vol.FileSystem; to = $to }',
    '    }',
    '    $r.ok = $true',
    '  } finally { Dismount-DiskImage -ImagePath ' + ps(image) + ' | Out-Null }',
    '} catch { $r.error = $_.Exception.Message }',
    '$r | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath ' + ps(resultFile) + ' -Encoding UTF8'
  ].join('\r\n') + '\r\n';
}
async function copyVhd(image, dest, deps = {}) {
  const platform = deps.platform || process.platform;
  if (platform !== 'win32') throw new Error('A VHD or VHDX is attached by Windows, so this works on Windows only. An ISO can be read on any computer.');
  const run = deps.run || require('./util').run;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ham-ins-disk-'));
  const script = path.join(dir, 'copy.ps1'), result = path.join(dir, 'result.json');
  try {
    fs.writeFileSync(script, vhdScript(image, dest, result), 'utf8');
    // One administrator prompt for attaching; a refused prompt changes nothing.
    const launch = 'try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList @("-NoProfile","-ExecutionPolicy","Bypass","-File",' + ps(script) + ') } catch { exit 5 }';
    const r = await run('powershell', ['-NoProfile', '-Command', launch], { timeout: 6 * 3600e3 });
    let out = null;
    try { out = JSON.parse(fs.readFileSync(result, 'utf8').replace(/^﻿/, '')); } catch { out = null; }
    if (!out) throw new Error(r && r.code === 5 ? 'The administrator prompt was cancelled. Nothing was attached or copied.' : 'No result came back from Windows. Nothing is assumed to have been copied.');
    if (!out.ok) throw new Error(out.error || 'Windows could not read the disk.');
    return { volumes: [].concat(out.volumes || []) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/**
 * Before anything is copied: what the image holds. An ISO is read now; a VHD or VHDX needs
 * Windows to attach it, so its listing comes after the copy.
 */
function preview(image) {
  const kind = kindOf(image);
  if (!fs.existsSync(image)) throw new Error('That file is not there.');
  if (kind === 'iso') { const l = readIso(image); return { kind, label: l.label, count: l.files.length, folders: l.folders, bytes: l.bytes, skipped: l.skipped, sample: l.files.slice(0, 200).map((f) => ({ path: f.path, size: f.size })) }; }
  return { kind, needsWindows: true, needsApproval: true, bytes: fs.statSync(image).size };
}

/**
 * Copies the image's files into a new folder inside stagingDir and returns the installer's
 * file entries for it. to is the install folder the files go under, {app} by default.
 */
async function fill(image, stagingDir, to, deps = {}) {
  const kind = kindOf(image);
  if (!stagingDir || !path.isAbsolute(stagingDir) || !fs.existsSync(stagingDir)) throw new Error('Choose the folder that keeps the copied files.');
  const dest = freeFolder(stagingDir, path.basename(image).replace(/\.[^.]+$/, ''));
  fs.mkdirSync(dest);
  let skipped = [], label = '', volumes = [];
  try {
    if (kind === 'iso') { const l = readIso(image); extractIso(image, l, dest); skipped = l.skipped; label = l.label; }
    else { const r = await copyVhd(image, dest, deps); volumes = r.volumes; label = (volumes[0] && volumes[0].label) || ''; }
  } catch (e) { fs.rmSync(dest, { recursive: true, force: true }); throw e; }
  const files = require('./installer-studio').listFolder(dest, to || '{app}');
  return { kind, label, stagedTo: dest, files, count: files.length, bytes: files.reduce((n, f) => n + fs.statSync(f.source).size, 0), skipped, volumes };
}

module.exports = { readIso, extractIso, preview, fill, vhdScript, copyVhd, safePart, kindOf, freeFolder, SECTOR };
