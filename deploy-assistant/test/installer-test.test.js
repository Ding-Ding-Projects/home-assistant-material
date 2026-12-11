'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const studio = require('../src/backend/installer-studio.js');
const { installTest, plan } = require('../src/backend/installer-test.js');

function project() {
  const p = studio.defaultProject('Weather Board');
  p.files = [{ source: 'C:\\pub\\WeatherBoard.exe' }, { source: 'C:\\pub\\runtimes\\tiles.pak', to: '{app}\\runtimes' }];
  p.product.mainProgram = '{app}\\WeatherBoard.exe';
  p.path = ['{app}'];
  return p;
}
// A pretend computer: installing adds files, a PATH entry and an uninstall entry; uninstalling takes them away.
function computer(o = {}) {
  const files = new Set(), listed = new Set(); let userPath = 'C:\\tools;';
  const app = path.join('L', 'Programs', 'Weather Board');
  return {
    localAppData: 'L', sleep: async () => {}, signature: () => o.signature || 'NotSigned', userPath: () => userPath, listed: (k) => listed.has(k), exists: (f) => files.has(f),
    run(cmd, args) {
      if (/unins000|Uninstall|\/x/.test(cmd + args.join(' '))) { files.clear(); listed.clear(); if (!o.leavePath) userPath = 'C:\\tools;'; if (o.leaveFile) files.add(path.join(app, 'WeatherBoard.exe')); return 0; }
      files.add(path.join(app, 'WeatherBoard.exe')); if (!o.missing) files.add(path.join(app, 'runtimes', 'tiles.pak'));
      userPath += app; listed.add(project.code + '_is1'); listed.add(project.code); return 0;
    }
  };
}

test('a clean install and uninstall passes every check', async () => {
  const p = project(); project.code = p.product.productCode;
  const r = await installTest('inno', 'C:\\out\\setup.exe', p, { probe: computer() });
  assert.equal(r.ok, true, JSON.stringify(r.checks.filter((c) => !c.ok)));
  assert.deepEqual(r.checks.map((c) => c.text), ['Signature status read from the file', 'The installer finished', 'Every file is in ' + path.join('L', 'Programs', 'Weather Board'), 'PATH has {app} once', 'Listed in Apps and Features', 'The uninstaller started', 'Every installed file is gone', 'PATH has exactly the entries it had before', 'No longer listed in Apps and Features']);
});

test('a missing file, a leftover file and a leftover PATH entry each fail with what was seen', async () => {
  const p = project(); project.code = p.product.productCode;
  const r = await installTest('nsis', 'x.exe', p, { probe: computer({ missing: true, leaveFile: true, leavePath: true }) });
  assert.equal(r.ok, false);
  const bad = Object.fromEntries(r.checks.filter((c) => !c.ok).map((c) => [c.text.split(' in ')[0], c.seen]));
  assert.match(bad['Every file is'], /missing tiles\.pak/);
  assert.match(bad['Every installed file is gone'], /left WeatherBoard\.exe/);
  assert.match(bad['PATH has exactly the entries it had before'], /before C:\\tools;/);
});

test('an install already on the computer is never touched', async () => {
  const p = project(); const pc = computer(); pc.exists = () => true;
  await assert.rejects(installTest('inno', 'x.exe', p, { probe: pc }), /already installed/);
});

test('only per-user projects and the three installer types are tested', async () => {
  const p = project(); p.install.scope = 'machine';
  await assert.rejects(installTest('inno', 'x.exe', p, { probe: computer() }), /current user only/);
  assert.throws(() => plan('zip', 'x', project(), 'd'), /Inno Setup, NSIS and MSI/);
  assert.deepEqual(plan('wix', 'a.msi', project(), 'd').install, ['msiexec', ['/i', 'a.msi', '/qn', '/norestart']]);
});

test('a signed file in an unsigned project fails the signature check', async () => {
  const p = project(); project.code = p.product.productCode;
  const r = await installTest('inno', 'x.exe', p, { probe: computer({ signature: 'Valid' }) });
  assert.equal(r.checks[0].ok, false);
});
