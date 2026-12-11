'use strict';
// Installer studio's toolchains: each is pinned to one official download by size and
// SHA-256. A download is checked before anything in it is unpacked or run, and deleted
// if it does not match. Tools live in this app's own data folder; nothing is installed
// for the computer, and nothing here signs.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const studio = require('./installer-studio');

const PINS = {
  sevenzr: { name: '7-Zip extractor (7zr)', version: '24.09', url: 'https://github.com/ip7z/7zip/releases/download/24.09/7zr.exe', size: 593408, sha256: 'd2c0045523cf053a6b43f9315e9672fc2535f06aeadd4ffa53c729cd8b2b6dfe', kind: 'file' },
  sevenza: { name: '7-Zip extra (7za)', version: '24.09', url: 'https://github.com/ip7z/7zip/releases/download/24.09/7z2409-extra.7z', size: 1624377, sha256: '43ae97658d0fc5b4eec4d409d85f7bed74a80945fd5704333a3599e0bd79b5fc', kind: '7z', needs: ['sevenzr'] },
  lzma: { name: 'LZMA SDK (self-extractor module)', version: '24.09', url: 'https://github.com/ip7z/7zip/releases/download/24.09/lzma2409.7z', size: 1747679, sha256: '79b39f10b7b69eea293caa90c3e7ea07faf8f01f8ae9db1bb1b90c092375e5f3', kind: '7z', needs: ['sevenzr'] },
  inno: { name: 'Inno Setup', version: '6.4.3', url: 'https://github.com/jrsoftware/issrc/releases/download/is-6_4_3/innosetup-6.4.3.exe', size: 6454616, sha256: 'f3c42116542c4cc57263c5ba6c4feabfc49fe771f2f98a79d2f7628b8762723b', kind: 'inno-setup' },
  nsis: { name: 'NSIS', version: '3.11', url: 'https://downloads.sourceforge.net/project/nsis/NSIS%203/3.11/nsis-3.11.zip', alt: ['https://sourceforge.net/projects/nsis/files/NSIS%203/3.11/nsis-3.11.zip/download', 'https://prdownloads.sourceforge.net/nsis/nsis-3.11.zip?download'], size: 2361546, sha256: 'c7d27f780ddb6cffb4730138cd1591e841f4b7edb155856901cdf5f214394fa1', kind: 'zip' },
  wix: { name: 'WiX Toolset', version: '5.0.2', url: 'https://www.nuget.org/api/v2/package/wix/5.0.2', size: 4587200, sha256: 'f30ef0c74e2a986126539c5780be93ac24e8136eaf723b1937b26272703ae173', kind: 'zip', note: 'Needs the .NET 6 or later runtime.' },
  squirrel: { name: 'Squirrel.Windows', version: '2.0.1', url: 'https://www.nuget.org/api/v2/package/squirrel.windows/2.0.1', size: 5172461, sha256: '923e18abb4fd50b5a4878a39dbcd042ed3f7eb68fc0f82c0955cd5380c921ac7', kind: 'zip' },
  lessmsi: { name: 'lessmsi', version: '2.10.3', url: 'https://github.com/activescott/lessmsi/releases/download/v2.10.3/lessmsi-v2.10.3.zip', size: 691765, sha256: '06d5b864759c4c036e6c23661fd0a99e93cfa37a481906cc38592dad9a95fdc1', kind: 'zip' },
  sevenzip: { name: '7-Zip (full, for reading installers)', version: '24.09', url: 'https://github.com/ip7z/7zip/releases/download/24.09/7z2409-x64.msi', size: 1987584, sha256: 'ec6af1ea0367d16dde6639a89a080a524cebc4d4bedfe00ed0cac4b865a918d8', kind: 'msi', needs: ['lessmsi'] },
  nuget: { name: 'NuGet command line', version: '6.11.1', url: 'https://dist.nuget.org/win-x86-commandline/v6.11.1/nuget.exe', size: 8593856, sha256: 'c0ddc9cb0633c4607da7e8028eb4f91248c8b74e45a68b0c79fcfa7d78c2a481', kind: 'file' }
};
// Which tools each installer type needs.
const NEEDS = { inno: ['inno'], nsis: ['nsis'], wix: ['wix'], squirrel: ['squirrel', 'nuget'], sfx: ['sevenzr', 'sevenza', 'lzma'], zip: ['sevenzr', 'sevenza'], msix: [] };

// MakeAppx comes with the Windows SDK, which is far too large to pin; the newest one
// installed is used, and its path and version are reported with the build.
function findMakeAppx(roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)) {
  for (const r of roots) {
    const bin = path.join(r, 'Windows Kits', '10', 'bin');
    if (!fs.existsSync(bin)) continue;
    const vers = fs.readdirSync(bin).filter((v) => /^10\.\d+\.\d+\.\d+$/.test(v)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const v of vers) { const f = path.join(bin, v, 'x64', 'makeappx.exe'); if (fs.existsSync(f)) return { file: f, version: v }; }
  }
  return null;
}
// A plain square PNG for the package's required logos when the project has no images.
function solidPng(size, rgb) {
  const zlib = require('node:zlib');
  const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const b of buf) x = t[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(size).fill(Buffer.from(rgb)))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(size).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

class Toolchains {
  constructor(dir, opts = {}) {
    this.dir = dir;
    this.fetch = opts.fetch || globalThis.fetch;
    this.run = opts.run || runProcess;
    this.platform = opts.platform || process.platform;
  }
  folder(id) { return path.join(this.dir, id + '-' + PINS[id].version); }
  download(id) { return path.join(this.dir, 'downloads', id + '-' + PINS[id].version + '-' + path.basename(new URL(PINS[id].url).pathname)); }
  ready(id) { return fs.existsSync(path.join(this.folder(id), '.ready')); }
  status() { return Object.keys(PINS).map((id) => ({ id, ...PINS[id], ready: this.ready(id) })); }

  // Fetches one pinned file, or uses the copy already here if it still matches.
  async fetchPinned(id, log = () => {}) {
    const pin = PINS[id], file = this.download(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) && await sha256File(file) === pin.sha256) return file;
    // Each official address is tried in turn, twice; the hash below decides what is used,
    // whichever address answered.
    let buf = null, last = '';
    for (const url of [pin.url, ...(pin.alt || [])]) {
      for (let attempt = 1; attempt <= 2 && !buf; attempt++) {
        log('Downloading ' + pin.name + ' ' + pin.version + ' from ' + new URL(url).host + (attempt > 1 ? ' (again)' : ''));
        try {
          const res = await this.fetch(url, { redirect: 'follow' });
          if (!res.ok) { last = 'the download answered ' + res.status; continue; }
          buf = Buffer.from(await res.arrayBuffer());
        } catch (e) { last = e.message + (e.cause && e.cause.message ? ' (' + e.cause.message + ')' : ''); }
      }
      if (buf) break;
    }
    if (!buf) throw new Error(pin.name + ': ' + last + '.');
    const tmp = file + '.part';
    fs.writeFileSync(tmp, buf);
    const got = crypto.createHash('sha256').update(buf).digest('hex');
    if (got !== pin.sha256 || buf.length !== pin.size) {
      fs.rmSync(tmp, { force: true });
      throw new Error(pin.name + ' was not used: the download measured SHA-256 ' + got + ' (' + buf.length + ' bytes), not the pinned ' + pin.sha256 + ' (' + pin.size + ' bytes). Nothing from it was unpacked or run, and the file was deleted.');
    }
    fs.renameSync(tmp, file);
    log('Checked ' + pin.name + ': SHA-256 matches the pin');
    return file;
  }

  // Makes a tool usable: fetched, checked, then unpacked or set up in its own folder.
  async ensure(id, log = () => {}) {
    if (this.ready(id)) return this.folder(id);
    for (const dep of PINS[id].needs || []) await this.ensure(dep, log);
    const pin = PINS[id], file = await this.fetchPinned(id, log), dest = this.folder(id);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });
    if (pin.kind === 'file') fs.copyFileSync(file, path.join(dest, path.basename(new URL(pin.url).pathname)));
    else if (pin.kind === 'zip') await unzip(file, dest);
    else if (pin.kind === 'msi') await this.run(path.join(this.folder('lessmsi'), 'lessmsi.exe'), ['x', file, dest + path.sep], { log });
    else if (pin.kind === '7z') await this.run(path.join(this.folder('sevenzr'), '7zr.exe'), ['x', '-y', '-o' + dest, file], { log });
    else if (pin.kind === 'inno-setup') {
      // Inno Setup's own setup, unpacked into this folder only: no Start menu entry, no uninstaller entry.
      await this.run(file, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER', '/PORTABLE=1', '/NOICONS', '/DIR=' + dest], { log });
      if (!fs.existsSync(path.join(dest, 'ISCC.exe'))) throw new Error('Inno Setup did not unpack ISCC.exe into its folder.');
    }
    fs.writeFileSync(path.join(dest, '.ready'), pin.sha256 + '\n');
    return dest;
  }

  exe(id, rel) { return path.join(this.folder(id), rel); }
  // Finds a file by name anywhere in a tool's folder, for tools whose layout comes from their own package.
  findExe(id, name) {
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isFile() && e.name.toLowerCase() === name.toLowerCase()) return f; if (e.isDirectory()) { const r = walk(f); if (r) return r; } } return null; };
    const f = fs.existsSync(this.folder(id)) && walk(this.folder(id));
    if (!f) throw new Error(PINS[id].name + ' has no ' + name + '.');
    return f;
  }

  // Builds every installer type that is on. Each result says what was made, or why not.
  async build(p, outDir, o = {}) {
    const log = o.log || (() => {});
    if (this.platform !== 'win32') throw new Error('Installers are built on Windows.');
    const problems = studio.validate(p);
    if (problems.length) throw new Error('Fix the project first: ' + problems.map((x) => x.text).join(' '));
    fs.mkdirSync(outDir, { recursive: true });
    const work = fs.mkdtempSync(path.join(outDir, '.work-'));
    const results = [];
    try {
      for (const t of studio.TARGETS) {
        if (!p.targets[t]) continue;
        if (o.only && !o.only.includes(t)) continue;
        const started = Date.now();
        try {
          for (const id of NEEDS[t]) await this.ensure(id, log);
          log('▸ ' + t);
          const file = await this.buildOne(t, p, outDir, work, log, o.projectFile);
          const stat = fs.statSync(file);
          results.push({ target: t, ok: true, file, size: stat.size, ms: Date.now() - started, sha256: await sha256File(file) });
        } catch (e) {
          results.push({ target: t, ok: false, error: e.message, ms: Date.now() - started });
          log('✗ ' + t + ': ' + e.message);
        }
      }
      const sums = results.filter((r) => r.ok).map((r) => r.sha256 + '  ' + path.basename(r.file)).join('\n');
      if (sums) fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), sums + '\n');
      return results;
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }

  async buildOne(t, p, outDir, work, log, projectFile) {
    const base = studio.base(p);
    const out = (name) => { const f = path.join(outDir, name); if (fs.existsSync(f)) throw new Error(name + ' is already in the output folder; it is never overwritten.'); return f; };
    const g = studio.generate(p, { outDir: work, projectFile: projectFile ? path.basename(projectFile) : '' });
    if (t === 'inno') {
      const target = out(base + '-setup.exe');
      fs.writeFileSync(path.join(work, 'install.iss'), g['install.iss']);
      await this.run(this.exe('inno', 'ISCC.exe'), ['/Q', '/O' + work, path.join(work, 'install.iss')], { log, cwd: work });
      fs.renameSync(path.join(work, base + '-setup.exe'), target);
      return target;
    }
    if (t === 'nsis') {
      const target = out(base + '-nsis.exe');
      fs.writeFileSync(path.join(work, 'install.nsi'), '﻿' + g['install.nsi']);
      await this.run(this.exe('nsis', 'nsis-3.11\\makensis.exe'), ['/V2', path.join(work, 'install.nsi')], { log, cwd: work });
      fs.renameSync(path.join(work, base + '-nsis.exe'), target);
      return target;
    }
    if (t === 'wix') {
      const target = out(base + '.msi');
      fs.writeFileSync(path.join(work, 'Product.wxs'), g['Product.wxs']);
      await this.run(this.exe('wix', 'tools\\net6.0\\any\\wix.exe'), ['build', path.join(work, 'Product.wxs'), '-arch', 'x64', '-o', path.join(work, base + '.msi')], { log, cwd: work });
      fs.renameSync(path.join(work, base + '.msi'), target);
      return target;
    }
    if (t === 'squirrel') {
      const sq = path.join(outDir, 'squirrel');
      if (fs.existsSync(path.join(sq, 'Setup.exe'))) throw new Error('squirrel\\Setup.exe is already in the output folder; it is never overwritten.');
      const nuspec = Object.keys(g).find((k) => k.endsWith('.nuspec'));
      fs.writeFileSync(path.join(work, nuspec), g[nuspec]);
      await this.run(this.exe('nuget', 'nuget.exe'), ['pack', path.join(work, nuspec), '-OutputDirectory', work, '-NoDefaultExcludes', '-NoPackageAnalysis', '-NonInteractive'], { log, cwd: work });
      const pkg = fs.readdirSync(work).find((f) => f.endsWith('.nupkg'));
      if (!pkg) throw new Error('NuGet did not write a package.');
      fs.mkdirSync(sq, { recursive: true });
      await this.run(this.exe('squirrel', 'tools\\Squirrel.exe'), ['--releasify', path.join(work, pkg), '--releaseDir', sq, '--no-msi', '--no-delta'], { log, cwd: work });
      return path.join(sq, 'Setup.exe');
    }
    if (t === 'msix') {
      const mk = (this.findMakeAppx || findMakeAppx)();
      if (!mk) throw new Error('MSIX needs MakeAppx from the Windows SDK, which is not on this computer.');
      log('  MakeAppx from Windows SDK ' + mk.version);
      const target = out(base + '.msix');
      const stage = path.join(work, 'stage-msix');
      for (const e of studio.zipEntries(p)) { const d = path.join(stage, ...e.name.split('/')); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(e.source, d); }
      fs.mkdirSync(path.join(stage, 'Assets'), { recursive: true });
      for (const [n, sz] of [['StoreLogo.png', 50], ['Square150x150Logo.png', 150], ['Square44x44Logo.png', 44]]) fs.writeFileSync(path.join(stage, 'Assets', n), solidPng(sz, [0x1f, 0x5e, 0x3a]));
      fs.writeFileSync(path.join(stage, 'AppxManifest.xml'), g['AppxManifest.xml']);
      await this.run(mk.file, ['pack', '/o', '/d', stage, '/p', target], { log, cwd: work });
      return target;
    }
    if (t === 'sfx' || t === 'zip') {
      const stage = path.join(work, 'stage-' + t);
      for (const e of studio.zipEntries(p)) { const d = path.join(stage, ...e.name.split('/')); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(e.source, d); }
      const za = this.exe('sevenza', 'x64\\7za.exe');
      if (t === 'zip') {
        const target = out(base + '-portable.zip');
        await this.run(za, ['a', '-tzip', '-mx=7', target, '.\\*'], { log, cwd: stage });
        return target;
      }
      const target = out(base + '-sfx.exe');
      const payload = path.join(work, 'payload.7z');
      await this.run(za, ['a', '-t7z', '-mx=7', payload, '.\\*'], { log, cwd: stage });
      fs.writeFileSync(target, Buffer.concat([fs.readFileSync(this.exe('lzma', 'bin\\7zSD.sfx')), Buffer.from(g['sfx-config.txt'], 'utf8'), fs.readFileSync(payload)]));
      return target;
    }
    throw new Error('Unknown installer type ' + t + '.');
  }
}

function runProcess(cmd, args, o = {}) {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { cwd: o.cwd, windowsHide: true });
    const tail = [];
    const take = (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => { tail.push(l); if (tail.length > 40) tail.shift(); if (o.log) o.log('  ' + l); });
    c.stdout.on('data', (d) => { if (o.out) o.out(String(d)); else take(d); }); c.stderr.on('data', take);
    c.on('error', reject);
    c.on('close', (code) => code === 0 ? resolve() : reject(new Error(path.basename(cmd) + ' stopped with code ' + code + (tail.length ? ': ' + tail.slice(-3).join(' | ') : '') + '.')));
  });
}

function unzip(file, dest) {
  // fflate is already shipped with the app (renderer/vendor). Entries that would land
  // outside the folder are refused.
  const { unzipSync } = require('../renderer/vendor/fflate.js');
  const files = unzipSync(fs.readFileSync(file));
  const root = path.resolve(dest) + path.sep;
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/')) continue;
    const to = path.resolve(dest, name);
    if (!to.startsWith(root)) throw new Error('The archive has an entry outside its folder: ' + name);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, data);
  }
}

module.exports = { PINS, NEEDS, Toolchains, sha256File, unzip, findMakeAppx, solidPng };
