'use strict';
// Installer studio on a real Windows computer (a GitHub Actions runner): fetch every pinned
// toolchain, build all six installer types from one project, check each output is unsigned,
// then install, check and uninstall the Inno Setup, NSIS, MSI and Squirrel outputs for the
// current user, and check PATH ends exactly as it began. The self-extractor and zip are
// tested as archives.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const studio = require('../../src/backend/installer-studio');
const { Toolchains } = require('../../src/backend/installer-toolchains');

// Windows PowerShell cannot load its own modules with the PowerShell 7 module path the runner
// passes down, so that variable is left out.
const psEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'));
const ps = (cmd) => execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', env: psEnv }).trim();
const userPath = () => { try { return ps("(Get-ItemProperty -Path 'HKCU:\\Environment' -Name Path -ErrorAction Stop).Path"); } catch { return ''; } };
let failures = 0;
const fail = (m) => { console.error('FAIL: ' + m); failures++; };
const ok = (m) => console.log('ok   ' + m);
const check = (cond, m) => (cond ? ok(m) : fail(m));
const wait = async (cond, ms = 90000) => { const end = Date.now() + ms; while (Date.now() < end) { if (cond()) return true; await new Promise((r) => setTimeout(r, 1000)); } return cond(); };

(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ins-e2e-'));
  const pub = path.join(base, 'publish');
  fs.mkdirSync(path.join(pub, 'runtimes'), { recursive: true });
  // A real Windows program stands in for the app; it exits at once when run.
  fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), path.join(pub, 'WeatherBoard.exe'));
  fs.writeFileSync(path.join(pub, 'settings defaults.json'), '{"units":"metric"}\n');
  fs.writeFileSync(path.join(pub, 'runtimes', 'tiles.pak'), Buffer.alloc(300000, 7));

  const p = studio.defaultProject('Weather Board');
  p.product.version = '2.4.0';
  p.product.publisher = 'Example Co';
  p.files = studio.listFolder(pub);
  p.product.mainProgram = '{app}\\WeatherBoard.exe';
  p.path = ['{app}'];
  check(studio.validate(p).length === 0, 'the sample project has no problems');

  const tc = new Toolchains(path.join(base, 'tools'));
  const out = path.join(base, 'out');
  const results = await tc.build(p, out, { log: (l) => console.log('     ' + l) });
  for (const r of results) check(r.ok, r.target + (r.ok ? ' built: ' + path.basename(r.file) + ', ' + r.size + ' bytes, SHA-256 ' + r.sha256 : ' did not build: ' + r.error));
  const built = Object.fromEntries(results.filter((r) => r.ok).map((r) => [r.target, r.file]));
  check(fs.existsSync(path.join(out, 'SHA256SUMS.txt')), 'SHA256SUMS.txt was written');

  for (const [t, f] of Object.entries(built)) {
    if (!/\.(exe|msi)$/i.test(f)) continue;
    const status = ps("(Get-AuthenticodeSignature -LiteralPath '" + f.replace(/'/g, "''") + "').Status");
    check(status === 'NotSigned', t + ' reports ' + status + ' (unsigned, as chosen)');
  }

  const startPath = userPath();
  const appDir = path.join(process.env.LOCALAPPDATA, 'Programs', 'Weather Board');
  const installed = () => fs.existsSync(path.join(appDir, 'WeatherBoard.exe')) && fs.existsSync(path.join(appDir, 'runtimes', 'tiles.pak')) && fs.existsSync(path.join(appDir, 'settings defaults.json'));
  // Windows Installer writes a folder with a trailing backslash; it is the same PATH entry.
  const norm = (x) => x.replace(/\\+$/, '').toLowerCase();
  const pathHasApp = () => userPath().split(';').filter((x) => norm(x) === norm(appDir)).length;
  const entries = (v) => v.split(';').filter(Boolean).map(norm);
  const listed = (key) => spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + key, '/v', 'DisplayName']).status === 0;
  const afterUninstall = async (name) => {
    check(await wait(() => !fs.existsSync(path.join(appDir, 'WeatherBoard.exe'))), name + ': the program was removed');
    // Uninstallers relaunch themselves and finish after their files are gone, so wait for PATH.
    await wait(() => JSON.stringify(entries(userPath())) === JSON.stringify(entries(startPath)), 30000);
    const now = userPath();
    check(JSON.stringify(entries(now)) === JSON.stringify(entries(startPath)), name + ': PATH has exactly the entries it had before installing' + (now === startPath ? '' : ' (before: ' + JSON.stringify(startPath) + ', after: ' + JSON.stringify(now) + ')'));
  };

  if (built.inno) {
    execFileSync(built.inno, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER']);
    check(installed(), 'Inno Setup: every file installed per user');
    check(pathHasApp() === 1, 'Inno Setup: the app folder is on PATH once');
    check(listed(p.product.productCode + '_is1'), 'Inno Setup: listed in Apps and Features');
    execFileSync(path.join(appDir, 'unins000.exe'), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART']);
    await afterUninstall('Inno Setup');
    check(!listed(p.product.productCode + '_is1'), 'Inno Setup: no longer listed');
  }
  if (built.nsis) {
    execFileSync(built.nsis, ['/S']);
    check(await wait(installed, 60000), 'NSIS: every file installed per user');
    check(pathHasApp() === 1, 'NSIS: the app folder is on PATH once');
    check(listed(p.product.productCode), 'NSIS: listed in Apps and Features');
    execFileSync(path.join(appDir, 'Uninstall.exe'), ['/S']);
    await afterUninstall('NSIS');
    check(await wait(() => !listed(p.product.productCode), 30000), 'NSIS: no longer listed');
  }
  if (built.wix) {
    const log = path.join(base, 'msi-install.log');
    const r = spawnSync('msiexec', ['/i', built.wix, '/qn', '/norestart', '/l*v', log]);
    check(r.status === 0, 'MSI: msiexec installed it (exit ' + r.status + ')');
    check(installed(), 'MSI: every file installed per user');
    check(pathHasApp() === 1, 'MSI: the app folder is on PATH once (' + JSON.stringify(userPath()) + ')');
    const u = spawnSync('msiexec', ['/x', built.wix, '/qn', '/norestart']);
    check(u.status === 0, 'MSI: msiexec removed it (exit ' + u.status + ')');
    await afterUninstall('MSI');
    if (r.status !== 0 && fs.existsSync(log)) console.log(fs.readFileSync(log, 'utf16le').split(/\r?\n/).filter((l) => /error|return value 3/i.test(l)).slice(0, 20).join('\n'));
  }
  if (built.squirrel) {
    const sqDir = path.join(process.env.LOCALAPPDATA, 'WeatherBoard');
    const r = spawnSync(built.squirrel, ['--silent'], { timeout: 120000 });
    check(r.status === 0, 'Squirrel: Setup.exe finished (exit ' + r.status + ')');
    check(await wait(() => fs.existsSync(path.join(sqDir, 'app-2.4.0', 'WeatherBoard.exe')), 60000), 'Squirrel: the app is in its own versioned folder');
    check(fs.existsSync(path.join(sqDir, 'app-2.4.0', 'runtimes', 'tiles.pak')), 'Squirrel: files in subfolders came too');
    spawnSync(path.join(sqDir, 'Update.exe'), ['--uninstall', '-s'], { timeout: 120000 });
    check(await wait(() => !fs.existsSync(path.join(sqDir, 'app-2.4.0', 'WeatherBoard.exe')) || fs.existsSync(path.join(sqDir, '.dead')), 60000), 'Squirrel: uninstalled');
  }
  const za = tc.exe('sevenza', 'x64\\7za.exe');
  if (built.sfx) {
    const t = spawnSync(za, ['t', built.sfx], { encoding: 'utf8' });
    check(t.status === 0 && /Everything is Ok/.test(t.stdout), 'Self-extractor: its archive tests OK');
    check(fs.readFileSync(built.sfx).includes(Buffer.from('RunProgram="WeatherBoard.exe"')), 'Self-extractor: runs the main program after unpacking');
  }
  if (built.zip) {
    const l = spawnSync(za, ['l', '-slt', built.zip], { encoding: 'utf8' }).stdout;
    const names = [...l.matchAll(/^Path = (.+)$/gm)].map((m) => m[1].replace(/\\/g, '/')).slice(1).filter((n) => !/^runtimes$/.test(n)).sort();
    check(JSON.stringify(names) === JSON.stringify(['WeatherBoard.exe', 'runtimes/tiles.pak', 'settings defaults.json']), 'Portable zip: holds every file in its folder (' + names.join(', ') + ')');
  }

  const again = await tc.build(p, out, { only: ['zip'] });
  check(!again[0].ok && /never overwritten/.test(again[0].error), 'A second build never overwrites an earlier output');

  console.log(failures ? failures + ' checks failed' : 'All checks passed');
  process.exitCode = failures ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
