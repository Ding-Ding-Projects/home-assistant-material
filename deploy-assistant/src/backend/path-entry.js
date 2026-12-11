'use strict';
// Puts the app's command on the user PATH when it is installed, and takes it
// off again when it is removed.
//
// A launcher, bin\ham-deploy-assistant.cmd, sits in the install root next to
// Squirrel's own stub, so the one PATH entry never changes between versions.
// The user PATH is read unexpanded and written back with its own registry
// type (REG_EXPAND_SZ or REG_SZ), never with setx, which cuts PATH at 1024
// characters. No other entry is added, reordered, expanded or dropped. A
// failure never stops the install: it is written to a log and tried again on
// the next update.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const COMMAND = 'ham-deploy-assistant';
const MARKER = 'rem Home Assistant Material Deploy Assistant launcher';

// Windows compares PATH entries without regard to case or a trailing slash.
const same = (a, b) =>
  a.trim().replace(/[\\/]+$/, '').toLowerCase() === b.trim().replace(/[\\/]+$/, '').toLowerCase();

/** PATH with `dir` added at the end, or unchanged when it is already there. */
function addEntry(value, dir) {
  const current = value || '';
  const parts = current.split(';');
  if (parts.some((part) => part && same(part, dir))) return current;
  if (!current) return dir;
  // A PATH that ends with a separator keeps ending with one, so removing the
  // entry later gives back exactly what was there.
  return current.endsWith(';') ? current + dir + ';' : current + ';' + dir;
}

/** PATH without `dir`; every other entry, and its spelling, stays as it was. */
function removeEntry(value, dir) {
  const current = value || '';
  const parts = current.split(';');
  const kept = parts.filter((part) => !(part && same(part, dir)));
  return kept.length === parts.length ? current : kept.join(';');
}

/** The launcher's text: runs the stub, passes every argument and the exit code through. */
function launcherText(stubName) {
  return ['@echo off', MARKER, `"%~dp0..\\${stubName}" %*`, 'exit /b %ERRORLEVEL%', ''].join('\r\n');
}

/** True when a file at `file` is this app's own launcher, so uninstall may remove it. */
function isOwnLauncher(file) {
  try {
    return fs.readFileSync(file, 'utf8').includes(MARKER);
  } catch {
    return false;
  }
}

// Reads and writes HKCU\<key> Path without expanding it, keeping its type, and
// tells running programs the environment changed. The new value arrives on
// standard input, never on the command line.
const READ_PS = (key) => `
$k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${key}', $false)
if ($null -eq $k) { '{"exists":false}'; exit 0 }
$v = $k.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
if ($null -eq $v) { '{"exists":false}'; exit 0 }
@{ exists = $true; kind = [string]$k.GetValueKind('Path'); value = [string]$v } | ConvertTo-Json -Compress
`;
const WRITE_PS = (key, kind) => `
$value = [Console]::In.ReadToEnd()
$k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('${key}')
$k.SetValue('Path', $value, [Microsoft.Win32.RegistryValueKind]::${kind})
Add-Type -Namespace Ham -Name Env -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern System.IntPtr SendMessageTimeout(System.IntPtr h, uint m, System.UIntPtr w, string l, uint f, uint t, out System.UIntPtr r);'
$r = [System.UIntPtr]::Zero
[void][Ham.Env]::SendMessageTimeout([System.IntPtr]0xffff, 0x1A, [System.UIntPtr]::Zero, 'Environment', 2, 3000, [ref]$r)
'ok'
`;

function powershell(script, input) {
  const out = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: input ?? '', encoding: 'utf8', timeout: 10000, windowsHide: true,
  });
  if (out.error) throw out.error;
  if (out.status !== 0) throw new Error((out.stderr || '').trim() || `PowerShell exited ${out.status}`);
  return out.stdout.trim();
}

/**
 * Changes the user PATH with `change(value)`. `key` is the registry key under
 * HKCU, Environment by default; tests give a scratch key. Writes nothing when
 * the read fails or the value has an unexpected type.
 */
function editUserPath(change, { key = 'Environment', run = powershell } = {}) {
  const read = JSON.parse(run(READ_PS(key)));
  if (read.exists && read.kind !== 'ExpandString' && read.kind !== 'String') {
    throw new Error(`PATH has the unexpected registry type ${read.kind}; nothing was changed`);
  }
  const before = read.exists ? read.value : '';
  const after = change(before);
  if (after === before) return { changed: false, value: before };
  // A PATH that did not exist is created as REG_EXPAND_SZ, as Windows does.
  run(WRITE_PS(key, read.exists ? read.kind : 'ExpandString'), after);
  return { changed: true, value: after };
}

function logFailure(root, err) {
  try {
    fs.appendFileSync(path.join(root, 'path-setup.log'),
      `${new Date().toISOString()} The command was not put on PATH: ${err && err.message ? err.message : err}\r\n`);
  } catch { /* nowhere to write it; the install still goes on */ }
}

/** After install or update: write the launcher and make sure bin is on PATH. */
function install(root, stubName, options) {
  const bin = path.join(root, 'bin');
  try {
    fs.mkdirSync(bin, { recursive: true });
    const launcher = path.join(bin, COMMAND + '.cmd');
    if (fs.existsSync(launcher) && !isOwnLauncher(launcher)) {
      throw new Error(`${launcher} belongs to another program and was kept`);
    }
    fs.writeFileSync(launcher, launcherText(stubName));
    return editUserPath((value) => addEntry(value, bin), options);
  } catch (err) {
    logFailure(root, err);
    return { changed: false, error: String(err && err.message ? err.message : err) };
  }
}

/** Before uninstall: take bin off PATH and remove only this app's own launcher. */
function uninstall(root, options) {
  const bin = path.join(root, 'bin');
  try {
    const result = editUserPath((value) => removeEntry(value, bin), options);
    const launcher = path.join(bin, COMMAND + '.cmd');
    if (isOwnLauncher(launcher)) fs.rmSync(launcher);
    try { fs.rmdirSync(bin); } catch { /* not empty: something else lives there */ }
    return result;
  } catch (err) {
    logFailure(root, err);
    return { changed: false, error: String(err && err.message ? err.message : err) };
  }
}

module.exports = { COMMAND, addEntry, removeEntry, launcherText, isOwnLauncher, editUserPath, install, uninstall };
