'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { plan, sizeFor, freeName, baseName, script, checkItem } = require('../src/backend/quick-pack');

const measured = (o) => Object.assign({ bytes: 0, raw: 0, files: 0, folders: 0, unreadable: [] }, o);
const none = () => false;

test('one folder is named after itself and placed beside it', () => {
  const p = plan(['C:\\Users\\me\\Pictures\\Photos'], {}, { exists: none, measured: measured({ bytes: 4096 * 10, raw: 30000, files: 10, folders: 1 }) });
  assert.strictEqual(p.file, 'C:\\Users\\me\\Pictures\\Photos.vhdx');
  assert.strictEqual(p.folder, 'C:\\Users\\me\\Pictures');
  assert.strictEqual(p.mixed, false);
});

test('one file drops its extension; several items take their folder\'s name', () => {
  assert.strictEqual(baseName(['D:\\a\\report.final.pdf']), 'report.final');
  assert.strictEqual(baseName(['D:\\Work\\a.txt', 'D:\\Work\\b']), 'Work');
});

test('a taken name gets a number and nothing is overwritten', () => {
  const taken = new Set(['E:\\x\\Photos.vhdx', 'E:\\x\\Photos (1).vhdx']);
  assert.strictEqual(freeName('E:\\x', 'Photos', (f) => taken.has(f)), 'E:\\x\\Photos (2).vhdx');
});

test('items from different folders use the first one and say so', () => {
  const p = plan(['C:\\a\\one.txt', 'D:\\b\\two.txt'], {}, { exists: none, measured: measured({}) });
  assert.strictEqual(p.folder, 'C:\\a');
  assert.ok(p.mixed && p.notes.some((n) => /different folders/.test(n)));
});

test('the size covers data, records, partitions and headroom, in whole MiB', () => {
  const m = { bytes: 10 * 1073741824, files: 100000, folders: 5000 };
  const s = sizeFor(m);
  assert.ok(s > m.bytes + (m.files + m.folders) * 4096 + 50 * 1048576);
  assert.strictEqual(s % 1048576, 0);
  assert.strictEqual(sizeFor({ bytes: 0, files: 0, folders: 0 }), 82 * 1048576, 'an empty pack still gets the fixed space and minimum headroom');
});

test('unreadable items make the plan say the pack will be partial', () => {
  const p = plan(['C:\\a\\b'], {}, { exists: none, measured: measured({ unreadable: [{ path: 'C:\\a\\b\\locked', reason: 'EACCES' }] }) });
  assert.ok(p.notes.some((n) => /partial/.test(n)));
});

test('only full paths of files and folders are accepted, never a whole drive', () => {
  assert.throws(() => checkItem('relative\\path'));
  assert.throws(() => checkItem('C:\\'));
  assert.throws(() => checkItem('C:\\a\nb'));
  assert.strictEqual(checkItem('C:\\a b\\c'), 'C:\\a b\\c');
});

test('the file system and disk type fall back to NTFS and dynamic', () => {
  const p = plan(['C:\\a\\b'], { fs: 'FAT12', type: 'odd' }, { exists: none, measured: measured({}) });
  assert.strictEqual(p.fs, 'NTFS'); assert.strictEqual(p.type, 'expandable');
  assert.strictEqual(plan(['C:\\a\\b'], { fs: 'exFAT', type: 'fixed' }, { exists: none, measured: measured({}) }).fs, 'exFAT');
});

test('the script refuses an existing file, removes only what it made, and checks by SHA-256', () => {
  const s = script();
  assert.match(s, /A file is already there/);
  assert.match(s, /Rename-Item -LiteralPath \$job\.file -NewName/, 'the disk is made under a working name and renamed at the end');
  assert.match(s, /if \(\$created\) \{ try \{ Remove-Item -LiteralPath \$job\.file/);
  assert.match(s, /SHA256\]::Create\(\)/); assert.match(s, /\$a = Hash \$src/); assert.match(s, /\$b = Hash \$dst/);
  assert.doesNotMatch(s, /Remove-Item[^\n]*\$item/, 'sources are never removed');
  assert.doesNotMatch(s, /robocopy[^\n]*\/(MOV|MOVE|PURGE|MIR)\b/i, 'robocopy never moves or purges');
});
