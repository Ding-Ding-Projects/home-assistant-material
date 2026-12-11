'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PINS, NEEDS, Toolchains, unzip } = require('../src/backend/installer-toolchains.js');
const studio = require('../src/backend/installer-studio.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ins-tc-'));
const answer = (buf) => async () => ({ ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) });

test('every pin is one official https download with a size and a SHA-256', () => {
  for (const [id, p] of Object.entries(PINS)) {
    assert.match(p.url, /^https:\/\/(github\.com\/(ip7z|jrsoftware|wixtoolset|activescott)\/|downloads\.sourceforge\.net\/project\/nsis\/|www\.nuget\.org\/api\/v2\/package\/|dist\.nuget\.org\/)/, id);
    assert.match(p.sha256, /^[0-9a-f]{64}$/, id);
    assert.ok(p.size > 100000, id);
    for (const d of p.needs || []) assert.ok(PINS[d], id + ' needs ' + d);
  }
});

test('every installer type names the tools it needs, and only pinned ones', () => {
  assert.deepEqual(Object.keys(NEEDS).sort(), [...studio.TARGETS].sort());
  for (const ids of Object.values(NEEDS)) for (const id of ids) assert.ok(PINS[id], id);
});

test('a download that does not match its pin is deleted and never used', async () => {
  const dir = tmp();
  const tc = new Toolchains(dir, { fetch: answer(Buffer.from('not the real file')) });
  await assert.rejects(tc.fetchPinned('nuget'), /was not used: the download measured SHA-256 [0-9a-f]{64} \(17 bytes\), not the pinned/);
  const dl = path.join(dir, 'downloads');
  assert.deepEqual(fs.existsSync(dl) ? fs.readdirSync(dl) : [], []);
});

test('a matching copy already downloaded is used without fetching again', async () => {
  const dir = tmp();
  const real = Buffer.from('pretend tool');
  const pin = PINS.nuget, saved = { sha256: pin.sha256, size: pin.size };
  pin.sha256 = require('node:crypto').createHash('sha256').update(real).digest('hex'); pin.size = real.length;
  try {
    let fetched = 0;
    const tc = new Toolchains(dir, { fetch: async (...a) => { fetched++; return answer(real)(...a); } });
    const f1 = await tc.fetchPinned('nuget');
    const f2 = await tc.fetchPinned('nuget');
    assert.equal(f1, f2);
    assert.equal(fetched, 1);
    await tc.ensure('nuget');
    assert.ok(tc.ready('nuget'));
    assert.equal(fs.readFileSync(path.join(tc.folder('nuget'), 'nuget.exe'), 'utf8'), 'pretend tool');
  } finally { Object.assign(pin, saved); }
});

test('a failed download answer is reported with its status', async () => {
  const tc = new Toolchains(tmp(), { fetch: async () => ({ ok: false, status: 404 }) });
  await assert.rejects(tc.fetchPinned('inno'), /answered 404/);
});

test('unzip refuses an entry that would land outside its folder', () => {
  const { zipSync } = require('../src/renderer/vendor/fflate.js');
  const dir = tmp();
  const good = path.join(dir, 'good.zip'), bad = path.join(dir, 'bad.zip');
  fs.writeFileSync(good, zipSync({ 'a/b.txt': Buffer.from('ok') }));
  fs.writeFileSync(bad, zipSync({ '../escape.txt': Buffer.from('no') }));
  unzip(good, path.join(dir, 'out'));
  assert.equal(fs.readFileSync(path.join(dir, 'out', 'a', 'b.txt'), 'utf8'), 'ok');
  assert.throws(() => unzip(bad, path.join(dir, 'out2')), /outside its folder/);
  assert.equal(fs.existsSync(path.join(dir, 'escape.txt')), false);
});

test('building is refused off Windows and for a project with problems', async () => {
  const p = studio.defaultProject('A');
  await assert.rejects(new Toolchains(tmp(), { platform: 'linux' }).build(p, tmp()), /built on Windows/);
  await assert.rejects(new Toolchains(tmp(), { platform: 'win32' }).build(p, tmp()), /Fix the project first/);
});

test('status lists every pinned tool and whether it is ready', () => {
  const s = new Toolchains(tmp()).status();
  assert.equal(s.length, Object.keys(PINS).length);
  assert.ok(s.every((x) => x.ready === false));
});

test('when the first official address fails, the next is tried, and the cause is reported if all fail', async () => {
  const urls = [];
  const tc = new Toolchains(tmp(), { fetch: async (u) => { urls.push(new URL(u).host); const e = new Error('fetch failed'); e.cause = new Error('connect ETIMEDOUT'); throw e; } });
  await assert.rejects(tc.fetchPinned('nsis'), /NSIS: fetch failed \(connect ETIMEDOUT\)\./);
  assert.deepEqual([...new Set(urls)], ['downloads.sourceforge.net', 'sourceforge.net', 'prdownloads.sourceforge.net']);
  assert.equal(urls.length, 6);
});

test('the MSIX logos are real PNG files of the right size', () => {
  const { solidPng } = require('../src/backend/installer-toolchains.js');
  const png = solidPng(44, [1, 2, 3]);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.readUInt32BE(16), 44); assert.equal(png.readUInt32BE(20), 44);
  const { inflateSync } = require('node:zlib');
  const idatLen = png.readUInt32BE(33); assert.equal(png.toString('latin1', 37, 41), 'IDAT');
  assert.equal(inflateSync(png.subarray(41, 41 + idatLen)).length, 44 * (1 + 44 * 3));
});

test('MSIX without the Windows SDK is refused with the reason', async () => {
  const studio2 = require('../src/backend/installer-studio.js');
  const tc = new Toolchains(tmp(), { platform: 'win32' });
  tc.findMakeAppx = () => null;
  const d = tmp(); fs.writeFileSync(path.join(d, 'A.exe'), 'MZ');
  const p = studio2.defaultProject('A'); p.files = [{ source: path.join(d, 'A.exe') }]; p.product.mainProgram = '{app}\\A.exe';
  for (const t of studio2.TARGETS) p.targets[t] = t === 'msix';
  const r = await tc.build(p, path.join(d, 'out'));
  assert.equal(r[0].ok, false);
  assert.match(r[0].error, /MakeAppx from the Windows SDK/);
});
