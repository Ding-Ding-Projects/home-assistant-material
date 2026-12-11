'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { convert, detect, csvRows } = require('../src/backend/installer-convert.js');
const { zipSync } = require('../src/renderer/vendor/fflate.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ins-conv-'));
const pe = (marker) => Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100), Buffer.from(marker)]);

test('installers are recognised from their bytes', () => {
  assert.equal(detect('a.msi', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0])), 'msi');
  assert.equal(detect('a.zip', Buffer.from('PK\x03\x04xx', 'latin1')), 'zip');
  assert.equal(detect('a.nupkg', Buffer.from('PK\x03\x04xx', 'latin1')), 'nupkg');
  assert.equal(detect('a.exe', pe('Inno Setup Setup Data (6.4.0)')), 'inno');
  assert.equal(detect('a.exe', pe(';!@Install@!UTF-8!')), 'sfx');
  assert.equal(detect('a.exe', pe('xxNullsoftInstyy')), 'nsis');
  assert.equal(detect('a.exe', pe('nothing')), 'exe');
  assert.equal(detect('a.txt', Buffer.from('hello')), 'unknown');
});

test('lessmsi tables are read as rows, quotes and commas included', () => {
  const rows = csvRows('Property,Value\r\nProductName,"Fish, ""Chips"""\r\nProductVersion,2.4.0\r\n');
  assert.deepEqual(rows, [{ Property: 'ProductName', Value: 'Fish, "Chips"' }, { Property: 'ProductVersion', Value: '2.4.0' }]);
});

test('an Inno Setup installer is refused with the reason, not half-read', async () => {
  const d = tmp(); const f = path.join(d, 'setup.exe'); fs.writeFileSync(f, pe('Inno Setup Setup Data (6.4.3)'));
  await assert.rejects(convert(f, d, {}), /Inno Setup 6\.4 or later/);
});

test('a Squirrel package becomes a project with its files, name and version', async () => {
  const d = tmp();
  const nuspec = '<?xml version="1.0"?><package><metadata><id>WeatherBoard</id><version>2.4.0</version><title>Weather Board</title><authors>Example Co</authors></metadata></package>';
  fs.writeFileSync(path.join(d, 'WeatherBoard-2.4.0-full.nupkg'), zipSync({ 'WeatherBoard.nuspec': Buffer.from(nuspec), 'lib/net45/WeatherBoard.exe': Buffer.from('MZ app'), 'lib/net45/runtimes/tiles.pak': Buffer.from('t'), 'lib/net45/WeatherBoard.exe.squirrel': Buffer.from('') }));
  const r = await convert(path.join(d, 'WeatherBoard-2.4.0-full.nupkg'), path.join(d, 'work'), {});
  assert.equal(r.kind, 'nupkg');
  assert.equal(r.project.product.name, 'Weather Board');
  assert.equal(r.project.product.version, '2.4.0');
  assert.equal(r.project.product.publisher, 'Example Co');
  assert.equal(r.project.product.mainProgram, '{app}\\WeatherBoard.exe');
  assert.deepEqual(r.project.files.map((f) => (f.to || '{app}') + '|' + path.basename(f.source)).sort(), ['{app}\\runtimes|tiles.pak', '{app}|WeatherBoard.exe']);
  assert.ok(r.notRead.some((x) => /hooks/.test(x)));
});

test('a package entry that would land outside its folder is refused', async () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'bad.nupkg'), zipSync({ 'x.nuspec': Buffer.from('<package/>'), 'lib/net45/../../../escape.exe': Buffer.from('MZ') }));
  await assert.rejects(convert(path.join(d, 'bad.nupkg'), path.join(d, 'w'), {}), /outside its folder/);
});

test('a file that is not an installer is refused', async () => {
  const d = tmp(); const f = path.join(d, 'notes.txt'); fs.writeFileSync(f, 'hello');
  await assert.rejects(convert(f, d, {}), /not an installer/);
});

test('a value is read from a program\'s version information', () => {
  const { versionValue } = require('../src/backend/installer-convert.js');
  // Laid out as Windows does: a 6-byte header, the key, padding to a 4-byte boundary, the value.
  const parts = [Buffer.from('MZ'), Buffer.alloc(30)]; let len = 32;
  const add = (b) => { parts.push(b); len += b.length; };
  for (const [k, v] of [['ProductName', 'Weather Board'], ['FileVersion', '2.4.0']]) {
    while (len % 4) add(Buffer.alloc(1));
    add(Buffer.alloc(6)); add(Buffer.from(k + '\0', 'utf16le'));
    while (len % 4) add(Buffer.alloc(1));
    add(Buffer.from(v + '\0', 'utf16le'));
  }
  const buf = Buffer.concat(parts);
  assert.equal(versionValue(buf, 'ProductName'), 'Weather Board');
  assert.equal(versionValue(buf, 'FileVersion'), '2.4.0');
  assert.equal(versionValue(buf, 'CompanyName'), '');
});
