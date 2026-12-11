'use strict';
// Real Quick pack round trips on Windows (run elevated, as on a GitHub Actions Windows runner):
// pack a folder tree that forces the disk to grow, mount the result read-only and compare every
// file and an alternate data stream; cancel a pack and check only its own disk was removed; and
// check a taken name gets a number. Sources are compared before and after.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { QuickPack } = require('../../src/backend/quick-pack');

const ps = (cmd) => execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }).trim();
const hashTree = (root) => {
  const out = {};
  const walk = (d) => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); const s = fs.statSync(f); if (s.isDirectory()) walk(f); else out[path.relative(root, f)] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); } };
  walk(root); return out;
};
const fail = (m) => { console.error('FAIL: ' + m); process.exitCode = 1; };

(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'qp-e2e-'));
  const src = path.join(base, "Holiday photos's");
  fs.mkdirSync(path.join(src, 'day 1', 'raw'), { recursive: true });
  for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(src, 'day 1', 'raw', 'img ' + i + '.bin'), crypto.randomBytes(3 * 1048576 + i));
  for (let i = 0; i < 300; i++) fs.writeFileSync(path.join(src, 'note-' + i + '.txt'), 'note ' + i);
  ps("Set-Content -LiteralPath '" + path.join(src, 'note-0.txt').replace(/'/g, "''") + "' -Stream Zone.Identifier -Value '[ZoneTransfer]','ZoneId=3'");
  const before = hashTree(src);

  const events = [];
  const qp = new QuickPack({ db: {}, save() {} }, (p) => events.push(p));

  // 0. A plainly named folder, at its measured size.
  const plain = path.join(base, 'Plain');
  fs.mkdirSync(plain); fs.writeFileSync(path.join(plain, 'a.txt'), 'a');
  const r0 = await qp.start([plain]);
  console.log('plain: ' + JSON.stringify({ ok: r0.ok, complete: r0.complete, file: r0.file, error: r0.error, skipped: r0.skipped, mismatched: r0.mismatched }));
  if (!r0.ok || !r0.complete) { fail('a plain pack did not finish'); return; }

  // 1. A pack that has to grow: it starts at 82 MiB for about 120 MiB of files.
  const r = await qp.start([src], { startSize: 82 * 1048576, fs: 'NTFS', type: 'expandable' });
  console.log(JSON.stringify({ ok: r.ok, complete: r.complete, filesDone: r.filesDone, growth: r.growth, skipped: r.skipped, mismatched: r.mismatched, error: r.error }));
  if (!r.ok || !r.complete) { fail('the pack did not finish complete'); return; }
  if (!(r.growth || []).length) fail('the disk did not grow');
  if (r.filesDone !== Object.keys(before).length) fail('checked ' + r.filesDone + ' files, expected ' + Object.keys(before).length);
  if (r.file !== path.join(base, "Holiday photos's.vhdx")) fail('unexpected place or name: ' + r.file);
  if (!events.some((e) => e.stage === 'verify')) fail('no progress was reported for the check');
  const letter = ps("$d = Mount-DiskImage -ImagePath '" + r.file.replace(/'/g, "''") + "' -Access ReadOnly -PassThru | Get-Disk; ($d | Get-Partition | Where-Object DriveLetter | Select-Object -First 1).DriveLetter");
  const inside = hashTree(letter + ':\\' + path.basename(src));
  if (JSON.stringify(inside) !== JSON.stringify(before)) fail('the files inside the disk differ from the sources');
  const zone = ps("Get-Content -LiteralPath '" + letter + ":\\" + path.basename(src).replace(/'/g, "''") + "\\note-0.txt' -Stream Zone.Identifier -ErrorAction SilentlyContinue");
  if (!/ZoneId=3/.test(zone)) fail('the mark of the web was not carried over');
  ps("Dismount-DiskImage -ImagePath '" + r.file.replace(/'/g, "''") + "' | Out-Null");

  // 2. The name is taken now, so the next pack gets a number; then it is cancelled during the check.
  const p2 = qp.plan([src]);
  if (p2.file !== path.join(base, "Holiday photos's (1).vhdx")) fail('a taken name did not get a number: ' + p2.file);
  const watch = setInterval(() => { if (events.length && events[events.length - 1].stage === 'verify') { qp.control('cancel'); clearInterval(watch); } }, 200);
  const c = await qp.start([src]);
  clearInterval(watch);
  console.log(JSON.stringify({ cancelled: c.cancelled, removed: c.removed, stage: c.stage }));
  if (!c.cancelled || c.removed !== true) fail('the cancel did not stop the pack and remove its own disk');
  if (fs.existsSync(p2.file) || fs.readdirSync(base).some((n) => n.startsWith('.quick-pack-'))) fail('the cancelled pack left its disk behind');
  if (!fs.existsSync(r.file)) fail('the cancel removed a disk it did not make');

  // 3. Add to the existing disk: the same folder again (all kept) and a new one (copied and checked).
  const extra = path.join(base, 'Extra');
  fs.mkdirSync(extra); for (let i = 0; i < 3; i++) fs.writeFileSync(path.join(extra, 'x' + i + '.bin'), crypto.randomBytes(200000));
  const add = await qp.start([src, extra], { into: r.file });
  console.log('add: ' + JSON.stringify({ ok: add.ok, complete: add.complete, filesDone: add.filesDone, kept: (add.kept || []).length, file: add.file, error: add.error }));
  if (!add.ok || !add.complete || add.filesDone !== 3 || (add.kept || []).length !== Object.keys(before).length || add.file !== r.file) { fail('adding to the existing disk did not copy the new files and keep the old ones'); return; }
  const l2 = ps("$d = Mount-DiskImage -ImagePath '" + r.file.replace(/'/g, "''") + "' -Access ReadOnly -PassThru | Get-Disk; ($d | Get-Partition | Where-Object DriveLetter | Select-Object -First 1).DriveLetter");
  if (JSON.stringify(hashTree(l2 + ':\\' + path.basename(src))) !== JSON.stringify(before)) fail('adding changed files that were already on the disk');
  if (JSON.stringify(hashTree(l2 + ':\\Extra')) !== JSON.stringify(hashTree(extra))) fail('the added files differ from their sources');
  ps("Dismount-DiskImage -ImagePath '" + r.file.replace(/'/g, "''") + "' | Out-Null");
  if (fs.readdirSync(base).some((n) => n.startsWith('.quick-pack-'))) fail('the working link was left behind');

  // 3b. Pause in the middle of a copy, then resume: one large file, paused while it is being copied.
  const big = path.join(base, 'Big');
  fs.mkdirSync(big); fs.writeFileSync(path.join(big, 'large.bin'), crypto.randomBytes(400 * 1048576));
  let paused = false, resumed = false;
  const pw = setInterval(() => {
    const last = events[events.length - 1] || {};
    if (!paused && last.stage === 'copy' && last.bytesDone > 0) { qp.control('pause'); paused = true; setTimeout(() => { qp.control('resume'); resumed = true; }, 3000); }
  }, 100);
  const pr = await qp.start([big]);
  clearInterval(pw);
  console.log('pause: ' + JSON.stringify({ ok: pr.ok, complete: pr.complete, filesDone: pr.filesDone, paused, resumed, sawPaused: events.some((e) => e.paused), error: pr.error }));
  if (!paused || !resumed) fail('the copy finished before it could be paused; the test needs a larger file');
  else if (!events.some((e) => e.paused)) fail('the pause was not reported');
  if (!pr.ok || !pr.complete || pr.filesDone !== 1) fail('a paused and resumed pack did not finish complete');

  // 4. A new pack with permissions copied and the disk fitted afterwards.
  const fitted = path.join(base, 'Fitted');
  fs.mkdirSync(fitted); for (let i = 0; i < 10; i++) fs.writeFileSync(path.join(fitted, 'f' + i + '.bin'), crypto.randomBytes(2 * 1048576));
  execFileSync('icacls', [path.join(fitted, 'f0.bin'), '/grant', '*S-1-5-32-546:(R)']);
  const ft = await qp.start([fitted], { permissions: true, fit: true, startSize: 400 * 1048576 });
  console.log('fit: ' + JSON.stringify({ ok: ft.ok, complete: ft.complete, filesDone: ft.filesDone, fitVolume: ft.fitVolume, fitDisk: ft.fitDisk, fitFile: ft.fitFile, virtualSize: ft.virtualSize, error: ft.error }));
  if (/resized/.test(ft.fitDisk || '') && !(ft.virtualSize < 400 * 1048576)) fail('the disk was said to be resized but its virtual size did not fall');
  if (!ft.ok || !ft.complete || ft.filesDone !== 10) { fail('the fitted pack did not finish complete'); return; }
  if (!ft.fitVolume || !(ft.fitVolume.to < ft.fitVolume.from)) fail('the volume was not fitted');
  if (!ft.fitDisk) fail('the disk file was not fitted or compacted');
  const l3 = ps("$d = Mount-DiskImage -ImagePath '" + ft.file.replace(/'/g, "''") + "' -Access ReadOnly -PassThru | Get-Disk; ($d | Get-Partition | Where-Object DriveLetter | Select-Object -First 1).DriveLetter");
  const acl = execFileSync('icacls', [l3 + ':\\Fitted\\f0.bin'], { encoding: 'utf8' });
  if (!/S-1-5-32-546|Guests/i.test(acl)) fail('the permission was not copied: ' + acl.trim());
  if (JSON.stringify(hashTree(l3 + ':\\Fitted')) !== JSON.stringify(hashTree(fitted))) fail('the fitted disk lost or changed a file');
  ps("Dismount-DiskImage -ImagePath '" + ft.file.replace(/'/g, "''") + "' | Out-Null");

  if (JSON.stringify(hashTree(src)) !== JSON.stringify(before)) fail('a source file changed');
  fs.rmSync(base, { recursive: true, force: true });
  if (!process.exitCode) console.log('Quick pack on Windows: OK');
})().catch((e) => { fail(e.stack || e.message); });
