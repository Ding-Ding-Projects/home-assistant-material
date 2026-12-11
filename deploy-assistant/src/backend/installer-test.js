'use strict';
// Install tests: install one built installer for the current user, check what it did,
// uninstall it, and check it took everything away again, PATH included. Each check is
// reported with what was seen. Windows only; nothing runs as administrator.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const psEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'));
const norm = (x) => String(x).replace(/\\+$/, '').toLowerCase();

function defaultProbe() {
  return {
    userPath() { const r = spawnSync('reg', ['query', 'HKCU\\Environment', '/v', 'Path'], { encoding: 'utf8' }); const m = /Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i.exec(r.stdout || ''); return m ? m[1].trim() : ''; },
    listed(key) { return spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + key, '/v', 'DisplayName']).status === 0; },
    exists: (f) => fs.existsSync(f),
    run(cmd, args) { const r = spawnSync(cmd, args, { timeout: 180000, windowsHide: true }); return r.status; },
    signature(f) { try { return execFileSync('powershell', ['-NoProfile', '-Command', "(Get-AuthenticodeSignature -LiteralPath '" + f.replace(/'/g, "''") + "').Status"], { encoding: 'utf8', env: psEnv() }).trim(); } catch { return 'Unknown'; } },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    localAppData: process.env.LOCALAPPDATA || ''
  };
}

// The steps each installer type takes to install silently per user and to uninstall.
function plan(target, file, p, appDir) {
  const code = p.product.productCode;
  if (target === 'inno') return { install: [file, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER']], uninstall: [path.join(appDir, 'unins000.exe'), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART']], key: code + '_is1' };
  if (target === 'nsis') return { install: [file, ['/S']], uninstall: [path.join(appDir, 'Uninstall.exe'), ['/S']], key: code };
  if (target === 'wix') return { install: ['msiexec', ['/i', file, '/qn', '/norestart']], uninstall: ['msiexec', ['/x', file, '/qn', '/norestart']], key: null };
  throw new Error('Install tests cover Inno Setup, NSIS and MSI outputs.');
}

async function installTest(target, file, p, o = {}) {
  const pr = { ...defaultProbe(), ...(o.probe || {}) };
  const checks = [];
  const check = (ok, text, seen) => { checks.push({ ok: !!ok, text, seen: seen == null ? '' : String(seen) }); if (o.log) o.log((ok ? 'ok   ' : 'FAIL ') + text + (seen ? ' (' + seen + ')' : '')); return ok; };
  const wait = async (cond, ms = 90000) => { for (let i = 0; i < ms / 1000; i++) { if (await cond()) return true; await pr.sleep(1000); } return cond(); };
  if (p.install.scope !== 'user') throw new Error('Install tests run for the current user only; this project installs for everyone.');
  const name = p.product.name;
  const appDir = path.join(pr.localAppData, 'Programs', name);
  const rel = (f) => path.join(appDir, ...((f.to || '{app}').replace(/^\{app\}\\?/, '').split('\\').filter(Boolean)), path.win32.basename(f.source));
  const expected = p.files.filter((f) => /^\{app\}/.test(f.to || '{app}')).map(rel);
  const steps = plan(target, file, p, appDir);
  if (pr.exists(path.join(appDir, path.win32.basename(p.product.mainProgram)))) throw new Error(name + ' is already installed in ' + appDir + '; uninstall it first, so the test does not touch an install you use.');

  const startPath = pr.userPath();
  const entries = (v) => v.split(';').filter(Boolean).map(norm);
  const signature = pr.signature(file);
  check(signature === 'NotSigned' || (p.signing && p.signing.mode !== 'unsigned'), 'Signature status read from the file', signature);

  const code = pr.run(...steps.install);
  check(code === 0, 'The installer finished', 'exit ' + code);
  const allThere = await wait(() => expected.every((f) => pr.exists(f)), 60000);
  check(allThere, 'Every file is in ' + appDir, expected.filter((f) => !pr.exists(f)).map((f) => 'missing ' + path.basename(f)).join(', '));
  for (const e of p.path) { const dir = norm(e.replace(/^\{app\}/, appDir)); check(entries(pr.userPath()).filter((x) => x === dir).length === 1, 'PATH has ' + e + ' once'); }
  if (steps.key) check(pr.listed(steps.key), 'Listed in Apps and Features');

  const ucode = pr.run(...steps.uninstall);
  check(ucode === 0, 'The uninstaller started', 'exit ' + ucode);
  check(await wait(() => expected.every((f) => !pr.exists(f))), 'Every installed file is gone', expected.filter((f) => pr.exists(f)).map((f) => 'left ' + path.basename(f)).join(', '));
  const same = () => JSON.stringify(entries(pr.userPath())) === JSON.stringify(entries(startPath));
  check(await wait(same, 30000), 'PATH has exactly the entries it had before', same() ? '' : 'before ' + startPath + ' · after ' + pr.userPath());
  if (steps.key) check(await wait(() => !pr.listed(steps.key), 30000), 'No longer listed in Apps and Features');
  return { target, ok: checks.every((c) => c.ok), checks };
}

module.exports = { installTest, plan };
