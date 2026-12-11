'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../src/backend/installer-studio.js');

function project() {
  const p = s.defaultProject('Weather Board');
  p.product.version = '2.4.0';
  p.product.publisher = 'Example Co';
  p.files = [
    { source: 'C:\\src\\publish\\WeatherBoard.exe' },
    { source: 'C:\\src\\publish\\WeatherBoard.dll' },
    { source: 'C:\\src\\publish\\runtimes\\e_sqlite3.dll', to: '{app}\\runtimes' }
  ];
  p.product.mainProgram = '{app}\\WeatherBoard.exe';
  p.path = ['{app}'];
  return p;
}

test('a new project is valid once it has files and a main program', () => {
  const p = s.defaultProject('X');
  assert.ok(s.validate(p).some((x) => x.where === 'files'));
  assert.deepEqual(s.validate(project()), []);
});

test('codes are GUIDs and differ between projects', () => {
  const a = s.defaultProject('A'), b = s.defaultProject('A');
  assert.match(a.product.productCode, /^\{[0-9A-F-]{36}\}$/);
  assert.notEqual(a.product.upgradeCode, b.product.upgradeCode);
});

test('validation names each problem and where it is', () => {
  const p = project();
  p.product.version = 'two';
  p.files.push({ source: 'D:\\other\\WeatherBoard.dll' });
  p.files.push({ source: 'C:\\x\\evil.dll', to: '{app}\\..\\..\\Windows' });
  p.signing = { mode: 'certificate' };
  const where = s.validate(p).map((x) => x.where);
  assert.ok(where.includes('product.version'));
  assert.equal(where.filter((x) => x === 'files').length, 2);
  assert.ok(where.includes('signing'));
});

test('a main program that is not among the files is caught', () => {
  const p = project();
  p.product.mainProgram = '{app}\\Missing.exe';
  assert.ok(s.validate(p).some((x) => x.where === 'product.mainProgram'));
});

test('folder constants are spelled the way each toolchain reads them', () => {
  assert.equal(s.spell('{programs}\\A', 'inno', 'user'), '{userpf}\\A');
  assert.equal(s.spell('{programs}\\A', 'inno', 'machine'), '{autopf}\\A');
  assert.equal(s.spell('{programs}\\A', 'nsis', 'user'), '$LOCALAPPDATA\\Programs\\A');
  assert.equal(s.spell('{app}\\bin', 'wix', 'user'), 'INSTALLFOLDER\\bin');
});

test('the person\'s own text is escaped but constants are not', () => {
  const p = project();
  p.product.name = 'Price $ Board';
  p.install.folder = '{programs}\\Price $ Board';
  const n = s.nsis(p);
  assert.match(n, /InstallDir "\$LOCALAPPDATA\\Programs\\Price \$\$ Board"/);
  assert.match(n, /SetOutPath "\$INSTDIR"/);
  assert.doesNotMatch(n, /\$\$INSTDIR|\$\$LOCALAPPDATA|\$\$SMPROGRAMS/);
});

test('Inno Setup: per user without a prompt, with an uninstall entry and PATH added once', () => {
  const t = s.inno(project());
  assert.match(t, /^AppId=\{\{[0-9A-F-]{36}\}\r$/m);
  assert.match(t, /PrivilegesRequired=lowest/);
  assert.match(t, /DefaultDirName=\{userpf\}\\Weather Board/);
  assert.match(t, /DestDir: "\{app\}\\runtimes"/);
  assert.match(t, /Check: NeedsAddPath/);
  assert.match(t, /function NeedsAddPath/);
  assert.match(t, /\r\n/);
});

test('Inno Setup: everyone on the computer asks for administrator rights', () => {
  const p = project();
  p.install.scope = 'machine';
  const t = s.inno(p);
  assert.match(t, /PrivilegesRequired=admin/);
  assert.match(t, /DefaultDirName=\{autopf\}/);
  assert.match(t, /Root: HKLM/);
});

test('NSIS: installs, writes its uninstall entry, and removes everything it added', () => {
  const n = s.nsis(project());
  assert.match(n, /RequestExecutionLevel user/);
  assert.match(n, /File "C:\\src\\publish\\WeatherBoard\.exe"/);
  assert.match(n, /WriteUninstaller/);
  assert.match(n, /Delete "\$INSTDIR\\runtimes\\e_sqlite3\.dll"/);
  assert.match(n, /RMDir "\$INSTDIR\\runtimes"/);
  assert.match(n, /\$\{UnStrRep\}/);
  assert.match(n, /!include "StrFunc\.nsh"/);
});

test('NSIS without PATH entries needs no string functions', () => {
  const p = project();
  p.path = [];
  assert.doesNotMatch(s.nsis(p), /StrFunc|UnStrRep/);
});

test('WiX: balanced XML with a per-user package and one component per file', () => {
  const x = s.wix(project());
  assert.match(x, /Scope="perUser"/);
  assert.match(x, /Version="2\.4\.0"/);
  assert.equal((x.match(/<File /g) || []).length, 3);
  const open = (x.match(/<[A-Za-z][^>]*[^/]>/g) || []).filter((t) => !t.startsWith('<?')).length;
  const close = (x.match(/<\/[A-Za-z]+>/g) || []).length;
  assert.equal(open, close);
  assert.match(x, /<Environment [^>]*Name="PATH"[^>]*Value="\[INSTALLFOLDER\]"/);
});

test('WiX escapes XML characters in names', () => {
  const p = project();
  p.product.name = 'Fish & "Chips"';
  assert.match(s.wix(p), /Name="Fish &amp; &quot;Chips&quot;"/);
});

test('Squirrel: a nuspec with a three-part version and files under lib\\net45', () => {
  const n = s.nuspec(project());
  assert.match(n, /<id>WeatherBoard<\/id>/);
  assert.match(n, /<version>2\.4\.0<\/version>/);
  assert.match(n, /target="lib\\net45\\runtimes\\"/);
});

test('the self-extractor runs the main program after unpacking', () => {
  assert.match(s.sfxConfig(project()), /RunProgram="WeatherBoard\.exe"/);
});

test('the portable zip keeps each file in its folder and nothing outside the app folder', () => {
  const p = project();
  p.files.push({ source: 'C:\\d\\settings.json', to: '{userappdata}\\Weather Board' });
  const names = s.zipEntries(p).map((e) => e.name);
  assert.deepEqual(names, ['WeatherBoard.exe', 'WeatherBoard.dll', 'runtimes/e_sqlite3.dll']);
});

test('generate writes a script for each target that is on', () => {
  const p = project();
  p.targets.wix = false;
  const g = s.generate(p, { projectFile: 'WeatherBoard.isproj.json' });
  assert.deepEqual(Object.keys(g).sort(), ['WeatherBoard.nuspec', 'install.iss', 'install.nsi', 'sfx-config.txt', 'zip-entries.json']);
  assert.match(g['install.iss'], /from WeatherBoard\.isproj\.json/);
});

test('a project file round-trips, and an unknown file is refused', () => {
  const p = project();
  const back = s.parse(JSON.stringify(p));
  assert.deepEqual(back, p);
  assert.throws(() => s.parse('{"format":99}'), /not an Installer studio project/);
  const partial = s.parse(JSON.stringify({ format: 1, product: { name: 'Only a name' } }));
  assert.equal(partial.install.scope, 'user');
  assert.equal(partial.targets.inno, true);
});

test('nothing is signed unless a certificate is chosen', () => {
  const p = project();
  assert.equal(p.signing.mode, 'unsigned');
  for (const text of Object.values(s.generate(p))) assert.doesNotMatch(text, /SignTool|signtool|\/sign|Signature/i);
});

test('WiX components of a per-user install have GUIDs that stay the same between builds', () => {
  const p = project();
  const a = s.wix(p), b = s.wix(JSON.parse(JSON.stringify(p)));
  assert.doesNotMatch(a, /Guid="\*"/);
  assert.equal(a, b);
  assert.match(a, /Guid="\{[0-9A-F]{8}-[0-9A-F]{4}-5[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}\}"/);
  const other = project();
  assert.notEqual(s.stableGuid(p.product.upgradeCode + '|x'), s.stableGuid(other.product.upgradeCode + '|x'));
});

test('MSIX: off by default, and its manifest names an unsigned publisher and the main program', () => {
  assert.equal(s.defaultProject('A').targets.msix, false);
  const p = project(); p.targets.msix = true;
  const m = s.generate(p)['AppxManifest.xml'];
  assert.match(m, /<Identity Name="WeatherBoard" Publisher="CN=Example Co, OID\.2\.25\.311729368913984317654407730594956997722=1" Version="2\.4\.0\.0"/);
  assert.match(m, /Executable="WeatherBoard\.exe" EntryPoint="Windows\.FullTrustApplication"/);
  assert.match(m, /rescap:Capability Name="runFullTrust"/);
});
