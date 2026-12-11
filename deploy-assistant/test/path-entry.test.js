'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const pe = require('../src/backend/path-entry');

// A stand-in for the registry: the PowerShell read returns the stored value and
// type, the write stores what arrives on standard input with the type it names.
function fakeRegistry(initial) {
  const reg = { ...initial, writes: 0 };
  const run = (script, input) => {
    if (script.includes('GetValueKind')) {
      return JSON.stringify(reg.exists ? { exists: true, kind: reg.kind, value: reg.value } : { exists: false });
    }
    const kind = /RegistryValueKind\]::(\w+)/.exec(script)[1];
    Object.assign(reg, { exists: true, kind, value: input });
    reg.writes += 1;
    return 'ok';
  };
  return { reg, run };
}

const BIN = 'C:\\Users\\Ana Lú\\AppData\\Local\\ham_deploy_assistant\\bin';

test('adds the folder once and keeps every other entry exactly', () => {
  const before = '%USERPROFILE%\\bin;C:\\Tools;;C:\\Program Files\\Git\\cmd';
  const after = pe.addEntry(before, BIN);
  assert.strictEqual(after, before + ';' + BIN);
  // An update adds nothing, whatever the case or a trailing slash.
  assert.strictEqual(pe.addEntry(after, BIN.toUpperCase() + '\\'), after);
});

test('removing restores the PATH exactly as it was', () => {
  const before = '%USERPROFILE%\\bin;C:\\Tools;;C:\\Program Files\\Git\\cmd';
  assert.strictEqual(pe.removeEntry(pe.addEntry(before, BIN), BIN), before);
  assert.strictEqual(pe.removeEntry(before, BIN), before);
});

test('a PATH ending with a separator comes back exactly after removal', () => {
  const before = 'C:\\Windows;C:\\Tools;';
  const added = pe.addEntry(before, BIN);
  assert.strictEqual(added, before + BIN + ';');
  assert.strictEqual(pe.removeEntry(added, BIN), before);
});

test('a PATH longer than 1024 characters is kept whole', () => {
  const long = Array.from({ length: 80 }, (_, i) => `C:\\Tools\\folder-number-${i}`).join(';');
  assert.ok(long.length > 1024);
  const { reg, run } = fakeRegistry({ exists: true, kind: 'ExpandString', value: long });
  pe.editUserPath((v) => pe.addEntry(v, BIN), { key: 'Software\\HamTest', run });
  assert.strictEqual(reg.value, long + ';' + BIN);
});

test('a missing PATH is created as an expandable string', () => {
  const { reg, run } = fakeRegistry({ exists: false });
  pe.editUserPath((v) => pe.addEntry(v, BIN), { key: 'Software\\HamTest', run });
  assert.deepStrictEqual([reg.kind, reg.value], ['ExpandString', BIN]);
});

test('the registry type is kept and variables stay unexpanded', () => {
  const { reg, run } = fakeRegistry({ exists: true, kind: 'String', value: '%USERPROFILE%\\bin' });
  pe.editUserPath((v) => pe.addEntry(v, BIN), { key: 'Software\\HamTest', run });
  assert.deepStrictEqual([reg.kind, reg.value], ['String', '%USERPROFILE%\\bin;' + BIN]);
});

test('an unexpected registry type writes nothing', () => {
  const { reg, run } = fakeRegistry({ exists: true, kind: 'Binary', value: 'x' });
  assert.throws(() => pe.editUserPath((v) => pe.addEntry(v, BIN), { run }), /unexpected registry type/);
  assert.strictEqual(reg.writes, 0);
});

test('install, update and uninstall leave one entry, then none', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ham path ü '));
  const bin = path.join(root, 'bin');
  const { reg, run } = fakeRegistry({ exists: true, kind: 'ExpandString', value: 'C:\\Tools' });
  pe.install(root, 'ham-deploy-assistant.exe', { run });
  pe.install(root, 'ham-deploy-assistant.exe', { run });
  assert.strictEqual(reg.value, 'C:\\Tools;' + bin);
  const launcher = fs.readFileSync(path.join(bin, 'ham-deploy-assistant.cmd'), 'utf8');
  // Arguments and the exit code pass through, and the quoted path survives spaces.
  assert.match(launcher, /"%~dp0\.\.\\ham-deploy-assistant\.exe" %\*/);
  assert.match(launcher, /exit \/b %ERRORLEVEL%/);
  pe.uninstall(root, { run });
  assert.strictEqual(reg.value, 'C:\\Tools');
  assert.ok(!fs.existsSync(path.join(bin, 'ham-deploy-assistant.cmd')));
});

test("another program's launcher is kept and the failure is logged, not thrown", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ham-path-'));
  fs.mkdirSync(path.join(root, 'bin'));
  const theirs = path.join(root, 'bin', 'ham-deploy-assistant.cmd');
  fs.writeFileSync(theirs, '@echo someone else\r\n');
  const { reg, run } = fakeRegistry({ exists: true, kind: 'ExpandString', value: 'C:\\Tools' });
  const result = pe.install(root, 'ham-deploy-assistant.exe', { run });
  assert.match(result.error, /another program/);
  assert.strictEqual(reg.writes, 0);
  pe.uninstall(root, { run });
  assert.strictEqual(fs.readFileSync(theirs, 'utf8'), '@echo someone else\r\n');
  assert.match(fs.readFileSync(path.join(root, 'path-setup.log'), 'utf8'), /not put on PATH/);
});
