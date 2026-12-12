'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const d = require('../src/backend/disk-listing.js');

// A small ISO 9660 writer, enough to make test images: a primary volume descriptor with
// short upper-case names and, when joliet is on, a Joliet descriptor with the real names.
function makeIso(tree, { joliet = true, label = 'PAYLOAD' } = {}) {
  const S = 2048;
  const sectors = [];
  let next = 20; // 16 primary, 17 Joliet, 18 terminator, 19 spare
  const files = new Map();
  const assignFiles = (t) => { for (const [, v] of Object.entries(t)) { if (Buffer.isBuffer(v)) { files.set(v, next); next += Math.max(1, Math.ceil(v.length / S)); } else assignFiles(v); } };
  assignFiles(tree);
  const record = (nameBuf, lba, size, dir) => {
    const len = 33 + nameBuf.length + ((33 + nameBuf.length) % 2);
    const r = Buffer.alloc(len);
    r[0] = len; r.writeUInt32LE(lba, 2); r.writeUInt32BE(lba, 6); r.writeUInt32LE(size, 10); r.writeUInt32BE(size, 14);
    r[25] = dir ? 2 : 0; r.writeUInt16LE(1, 28); r.writeUInt16BE(1, 30); r[32] = nameBuf.length; nameBuf.copy(r, 33);
    return r;
  };
  const build = (t, nameOf) => {
    const dirs = [];
    const assign = (node, parent) => { const me = { node, lba: next++, parent }; dirs.push(me); for (const v of Object.values(node)) if (!Buffer.isBuffer(v)) assign(v, me); return me; };
    const root = assign(t, null);
    for (const dd of dirs) {
      const buf = Buffer.alloc(S); let at = 0;
      const put = (r) => { r.copy(buf, at); at += r.length; };
      put(record(Buffer.from([0]), dd.lba, S, true));
      put(record(Buffer.from([1]), (dd.parent || dd).lba, S, true));
      for (const [k, v] of Object.entries(dd.node)) {
        if (Buffer.isBuffer(v)) put(record(nameOf(k, false), files.get(v), v.length, false));
        else put(record(nameOf(k, true), dirs.find((x) => x.node === v).lba, S, true));
      }
      sectors.push([dd.lba, buf]);
    }
    return root;
  };
  const pRoot = build(tree, (k, dir) => Buffer.from(dir ? k.toUpperCase() : k.toUpperCase() + ';1', 'latin1'));
  const jRoot = joliet ? build(tree, (k, dir) => Buffer.from(dir ? k : k + ';1', 'utf16le').swap16()) : null;
  const img = Buffer.alloc(next * S);
  const vd = (type, root, j) => {
    const b = Buffer.alloc(S); b[0] = type; b.write('CD001', 1, 'latin1'); b[6] = 1;
    if (j) { b.write('%/E', 88, 'latin1'); Buffer.from(label.padEnd(16, ' '), 'utf16le').swap16().copy(b, 40); } else b.write(label.padEnd(32, ' '), 40, 'latin1');
    record(Buffer.from([0]), root.lba, S, true).copy(b, 156);
    return b;
  };
  vd(1, pRoot, false).copy(img, 16 * S);
  if (jRoot) vd(2, jRoot, true).copy(img, 17 * S);
  const term = Buffer.alloc(S); term[0] = 255; term.write('CD001', 1, 'latin1'); term[6] = 1; term.copy(img, (joliet ? 18 : 17) * S);
  for (const [lba, b] of sectors) b.copy(img, lba * S);
  for (const [b, lba] of files) b.copy(img, lba * S);
  return img;
}

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'disk-listing-')); }
const big = Buffer.alloc(5000, 7);
const tree = { 'WeatherBoard.exe': Buffer.from('MZ program'), 'settings.json': Buffer.from('{"a":1}'), runtimes: { 'e_sqlite3.dll': big, 'empty.txt': Buffer.alloc(0) } };

test('an ISO is listed with its Joliet names, sizes and folders, without changing it', () => {
  const dir = tmp(), iso = path.join(dir, 'payload.iso');
  fs.writeFileSync(iso, makeIso(tree));
  const before = fs.readFileSync(iso);
  const l = d.readIso(iso);
  assert.equal(l.joliet, true);
  assert.equal(l.label, 'PAYLOAD');
  assert.deepEqual(l.files.map((f) => f.path).sort(), ['WeatherBoard.exe', 'runtimes\\e_sqlite3.dll', 'runtimes\\empty.txt', 'settings.json']);
  assert.equal(l.folders, 1);
  assert.equal(l.bytes, 10 + 7 + 5000);
  assert.deepEqual(fs.readFileSync(iso), before);
});

test('without Joliet the short names are read, less their version number', () => {
  const dir = tmp(), iso = path.join(dir, 'short.iso');
  fs.writeFileSync(iso, makeIso({ 'readme.txt': Buffer.from('hi'), bin: { 'app.exe': Buffer.from('x') } }, { joliet: false }));
  const l = d.readIso(iso);
  assert.equal(l.joliet, false);
  assert.deepEqual(l.files.map((f) => f.path).sort(), ['BIN\\APP.EXE', 'README.TXT']);
});

test('filling from an ISO copies every file into a new staging folder and lists them for the installer', async () => {
  const dir = tmp(), iso = path.join(dir, 'WeatherBoard-payload.iso'), staging = path.join(dir, 'staging');
  fs.mkdirSync(staging);
  fs.writeFileSync(iso, makeIso(tree));
  const r = await d.fill(iso, staging);
  assert.equal(r.kind, 'iso');
  assert.equal(r.count, 4);
  assert.equal(path.basename(r.stagedTo), 'WeatherBoard-payload');
  assert.deepEqual(fs.readFileSync(path.join(r.stagedTo, 'runtimes', 'e_sqlite3.dll')), big);
  const byName = Object.fromEntries(r.files.map((f) => [path.basename(f.source), f]));
  assert.equal(byName['WeatherBoard.exe'].to, undefined);
  assert.equal(byName['e_sqlite3.dll'].to, '{app}\\runtimes');
  assert.equal(r.bytes, 5017);
  // A second fill never overwrites the first copy.
  const again = await d.fill(iso, staging);
  assert.equal(path.basename(again.stagedTo), 'WeatherBoard-payload (1)');
});

test('the preview of an ISO says what it holds; a VHDX says it needs Windows to attach it', () => {
  const dir = tmp(), iso = path.join(dir, 'p.iso'), vhd = path.join(dir, 'p.vhdx');
  fs.writeFileSync(iso, makeIso(tree)); fs.writeFileSync(vhd, Buffer.alloc(4096));
  const p = d.preview(iso);
  assert.equal(p.count, 4); assert.equal(p.folders, 1);
  const v = d.preview(vhd);
  assert.equal(v.needsWindows, true); assert.equal(v.needsApproval, true);
  assert.throws(() => d.preview(path.join(dir, 'p.zip')), /\.iso, \.vhd or \.vhdx/);
});

test('names that could leave the staging folder are skipped and listed', () => {
  assert.equal(d.safePart('..'), '');
  assert.equal(d.safePart('a/b'), '');
  assert.equal(d.safePart('CON.txt'), '');
  assert.equal(d.safePart('ok.dll'), 'ok.dll');
  const dir = tmp(), iso = path.join(dir, 'bad.iso');
  fs.writeFileSync(iso, makeIso({ 'a:b.txt': Buffer.from('x'), 'fine.txt': Buffer.from('y') }));
  const l = d.readIso(iso);
  assert.deepEqual(l.files.map((f) => f.path), ['fine.txt']);
  assert.equal(l.skipped.length, 1);
});

test('a file that is not an ISO is refused with a reason', () => {
  const dir = tmp(), f = path.join(dir, 'not.iso');
  fs.writeFileSync(f, Buffer.alloc(40 * 2048));
  assert.throws(() => d.readIso(f), /not an ISO 9660/);
});

test('a VHD or VHDX is attached read-only, copied and detached in one elevated script', async () => {
  const s = d.vhdScript('C:\\disks\\pay\'load.vhdx', 'C:\\staging\\payload', 'C:\\t\\r.json');
  assert.match(s, /Mount-DiskImage -ImagePath 'C:\\disks\\pay''load\.vhdx' -Access ReadOnly/);
  assert.match(s, /finally \{ Dismount-DiskImage/);
  assert.match(s, /robocopy/);
  assert.doesNotMatch(s, /ReadWrite|Format-Volume|Remove-Item/);
  await assert.rejects(d.copyVhd('C:\\x.vhdx', 'C:\\y', { platform: 'linux' }), /Windows only/);
  // A refused administrator prompt changes nothing and says so.
  await assert.rejects(d.copyVhd('C:\\x.vhdx', os.tmpdir(), { platform: 'win32', run: async () => ({ code: 5 }) }), /cancelled/);
});

test('a failed VHDX copy leaves no staging folder behind', async () => {
  const dir = tmp(), vhd = path.join(dir, 'p.vhdx');
  fs.writeFileSync(vhd, Buffer.alloc(10));
  await assert.rejects(d.fill(vhd, dir, '{app}', { platform: 'linux' }), /Windows only/);
  assert.deepEqual(fs.readdirSync(dir), ['p.vhdx']);
});
