'use strict';
// Turns an existing installer into an Installer studio project. The installer is only
// unpacked, never run. What is read back is listed, and what is not (custom actions,
// scripts, conditions) is listed by name rather than guessed.

const fs = require('node:fs');
const path = require('node:path');
const studio = require('./installer-studio');

// What kind of installer a file is, from its first bytes and a few markers inside it.
function detect(file, buf) {
  const ext = path.extname(file).toLowerCase();
  const head = buf.subarray(0, 8);
  if (head.equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return 'msi';
  if (head.subarray(0, 4).equals(Buffer.from('PK\x03\x04', 'latin1'))) return ext === '.nupkg' ? 'nupkg' : 'zip';
  if (head.subarray(0, 2).toString('latin1') !== 'MZ') return 'unknown';
  if (buf.includes(Buffer.from('Inno Setup Setup Data'))) return 'inno';
  if (buf.includes(Buffer.from(';!@Install@!UTF-8!'))) return 'sfx';
  if (buf.includes(Buffer.from('NullsoftInst'))) return 'nsis';
  if (buf.includes(Buffer.from('SquirrelSetup')) || /setup\.exe$/i.test(file) && fs.readdirSync(path.dirname(file)).some((f) => /-full\.nupkg$/i.test(f))) return 'squirrel';
  return 'exe';
}

// Reads one value from a Windows program's version information (VS_VERSIONINFO), which
// stores each key and value as UTF-16 text, padded to four bytes.
function versionValue(buf, key) {
  const k = Buffer.from(key + '\0', 'utf16le');
  let at = buf.indexOf(k);
  while (at >= 0) {
    let v = at + k.length; while (v % 4) v++;
    let end = v; while (end + 1 < buf.length && (buf[end] || buf[end + 1])) end += 2;
    const text = buf.toString('utf16le', v, end).trim();
    if (text && text.length < 200 && !/[\u0000-\u001f]/.test(text)) return text;
    at = buf.indexOf(k, at + 2);
  }
  return '';
}

// Reads a CSV that lessmsi writes for one table.
function csvRows(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  if (!rows.length) return [];
  const [h, ...rest] = rows;
  return rest.filter((r) => r.length > 1).map((r) => Object.fromEntries(h.map((k, i) => [k.trim(), r[i]])));
}

function listFiles(dir) {
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.isFile()) out.push(f); } };
  if (fs.existsSync(dir)) walk(dir);
  return out;
}

// The app's own folder is the one holding the main program; files below it keep their
// sub-folders, and files elsewhere are listed instead of being guessed at.
function projectFrom(files, root, meta) {
  const exes = files.filter((f) => /\.exe$/i.test(f) && !/^(unins\d*|uninstall|update|squirrel|setup)\.exe$/i.test(path.basename(f)));
  const main = meta.main ? files.find((f) => path.basename(f).toLowerCase() === meta.main.toLowerCase()) : exes.sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || fs.statSync(b).size - fs.statSync(a).size)[0];
  const appRoot = main ? path.dirname(main) : root;
  const p = studio.defaultProject(meta.name || path.basename(appRoot));
  if (meta.version && /^\d+(\.\d+){0,3}$/.test(meta.version)) p.product.version = meta.version;
  if (meta.publisher) p.product.publisher = meta.publisher;
  if (meta.upgradeCode && /^\{[0-9A-F-]{36}\}$/i.test(meta.upgradeCode)) p.product.upgradeCode = meta.upgradeCode.toUpperCase();
  const outside = [];
  for (const f of files) {
    const rel = path.relative(appRoot, f);
    if (rel.startsWith('..')) { outside.push(path.relative(root, f)); continue; }
    if (meta.skip && meta.skip(rel)) continue;
    const dir = path.dirname(rel);
    p.files.push(dir === '.' ? { source: f } : { source: f, to: '{app}\\' + dir.split(path.sep).join('\\') });
  }
  if (main) p.product.mainProgram = '{app}\\' + path.basename(main);
  if (meta.shortcuts && meta.shortcuts.length) p.shortcuts = meta.shortcuts.map((n) => ({ name: n, target: '', where: 'startmenu' }));
  return { project: p, outside };
}

async function convert(file, workDir, tc, o = {}) {
  const log = o.log || (() => {});
  const buf = fs.readFileSync(file);
  const kind = detect(file, buf);
  const dest = path.join(workDir, path.basename(file).replace(/\.[^.]+$/, '') + '-files');
  if (fs.existsSync(dest)) throw new Error(dest + ' already exists; choose another folder.');
  fs.mkdirSync(dest, { recursive: true });
  const read = [], notRead = [];
  let meta = {};
  if (kind === 'inno') throw new Error('This is an Inno Setup installer. None of the pinned tools can unpack Inno Setup 6.4 or later, so it is not converted rather than half-read.');
  if (kind === 'unknown' || kind === 'exe') throw new Error('This file is not an installer Installer studio can read (MSI, NSIS, Squirrel, a 7-Zip self-extractor, a zip or a .nupkg).');
  if (kind === 'msi') {
    await tc.ensure('lessmsi', log);
    const lm = tc.exe('lessmsi', 'lessmsi.exe');
    const table = async (t) => { let text = ''; await tc.run(lm, ['l', '-t', t, file], { out: (s) => { text += s; } }).catch(() => {}); return csvRows(text); };
    const props = Object.fromEntries((await table('Property')).map((r) => [r.Property, r.Value]));
    meta = { name: props.ProductName, version: props.ProductVersion, publisher: props.Manufacturer, upgradeCode: props.UpgradeCode };
    read.push('Product name, version and publisher', 'Upgrade code');
    const sc = await table('Shortcut'); meta.shortcuts = sc.map((r) => String(r.Name || '').split('|').pop()).filter(Boolean); if (sc.length) read.push('Shortcuts (' + sc.length + ')');
    const ca = await table('CustomAction'), named = ca.map((r) => r.Action).filter(Boolean); if (ca.length) notRead.push('Custom actions (' + ca.length + ')' + (named.length ? ': ' + named.join(', ') : ''));
    const lc = await table('LaunchCondition'); if (lc.length) notRead.push('Launch conditions (' + lc.length + ')');
    const env = await table('Environment'); if (env.length) notRead.push('Environment entries (' + env.length + '); add PATH entries in the project');
    await tc.run(lm, ['x', file, dest + path.sep], { log });
  } else if (kind === 'nupkg' || kind === 'squirrel') {
    const pkg = kind === 'nupkg' ? file : path.join(path.dirname(file), fs.readdirSync(path.dirname(file)).find((f) => /-full\.nupkg$/i.test(f)));
    const { unzipSync } = require('../renderer/vendor/fflate.js');
    const entries = unzipSync(fs.readFileSync(pkg));
    const spec = Object.keys(entries).find((n) => /^[^/]+\.nuspec$/i.test(n));
    if (spec) {
      const x = Buffer.from(entries[spec]).toString('utf8'), tag = (t) => { const m = new RegExp('<' + t + '>([^<]*)</' + t + '>').exec(x); return m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : ''; };
      meta = { name: tag('title') || tag('id'), version: tag('version'), publisher: tag('authors') };
      read.push('Product name, version and publisher (from the package)');
    }
    for (const [name, data] of Object.entries(entries)) {
      const m = /^lib\/net45\/(.+)$/.exec(name); if (!m || name.endsWith('/')) continue;
      if (/\.(squirrel|shortcuts)$|^(Squirrel|Update)\.exe$/i.test(m[1])) continue;
      const to = path.resolve(dest, ...m[1].split('/'));
      if (!to.startsWith(path.resolve(dest) + path.sep)) throw new Error('The package has an entry outside its folder: ' + name);
      fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data);
    }
    notRead.push('Squirrel install and update hooks, if the app handles them itself');
  } else if (kind === 'zip') {
    await tc.ensure('sevenza', log);
    await tc.run(tc.exe('sevenza', 'x64\\7za.exe'), ['x', '-y', '-o' + dest, file], { log });
  } else {
    // NSIS and 7-Zip self-extractors are opened with the full 7-Zip.
    await tc.ensure('sevenzip', log);
    const sz = tc.findExe('sevenzip', '7z.exe');
    await tc.run(sz, ['x', '-y', '-o' + dest, file], { log });
    if (kind === 'sfx') {
      const cfg = buf.toString('utf8', buf.indexOf(';!@Install@!UTF-8!'), buf.indexOf(';!@InstallEnd@!') + 15);
      const run = /RunProgram="([^"]+)"/.exec(cfg), title = /Title="([^"]+)"/.exec(cfg);
      if (run) { meta.main = path.basename(run[1]); read.push('The program it runs after unpacking'); }
      if (title) { const t = title[1].match(/^(.*?)\s+(\d+(?:\.\d+){1,3})$/); meta.name = t ? t[1] : title[1]; if (t) meta.version = t[2]; read.push('Title'); }
    } else {
      const script = listFiles(dest).find((f) => path.basename(f) === '[NSIS].nsi');
      if (script) {
        const t = fs.readFileSync(script, 'latin1');
        const nm = /^\s*Name\s+"([^"]+)"/m.exec(t), vv = /VIAddVersionKey\s+(?:\/LANG=\S+\s+)?"?FileVersion"?\s+"([^"]+)"/m.exec(t), pub = /VIAddVersionKey\s+(?:\/LANG=\S+\s+)?"?CompanyName"?\s+"([^"]+)"/m.exec(t);
        if (nm) { meta.name = nm[1]; read.push('Product name'); } if (vv) { meta.version = vv[1]; read.push('Version'); } if (pub) meta.publisher = pub[1];
        if (/\bExec(Wait|Shell)?\b|nsExec::/.test(t)) notRead.push('Commands the script runs (Exec, ExecWait, nsExec)');
        if (/WriteReg/.test(t)) notRead.push('Registry values the script writes');
      } else {
        notRead.push('The NSIS script (this installer does not carry a readable copy)');
        const nm = versionValue(buf, 'ProductName'), vv = versionValue(buf, 'FileVersion') || versionValue(buf, 'ProductVersion'), pub = versionValue(buf, 'CompanyName');
        if (nm) { meta.name = nm; read.push('Product name (from the version information)'); }
        if (vv) { meta.version = vv; read.push('Version (from the version information)'); }
        if (pub) meta.publisher = pub;
      }
      meta.skip = (rel) => /^(\$PLUGINSDIR|\[NSIS\]\.nsi)$/i.test(rel.split(path.sep)[0]) || /^uninstall\.exe$/i.test(rel);
    }
  }
  // NSIS keeps the install folder as $INSTDIR inside the archive; that is the app's folder.
  const instdir = path.join(dest, '$INSTDIR');
  const base = fs.existsSync(instdir) ? instdir : dest;
  const files = listFiles(base).filter((f) => !(meta.skip && meta.skip(path.relative(base, f))));
  if (!files.length) throw new Error('Nothing could be unpacked from this installer.');
  const { project, outside } = projectFrom(files, base, meta);
  const elsewhere = base === instdir ? listFiles(dest).filter((f) => !f.startsWith(instdir + path.sep) && !(meta.skip && meta.skip(path.relative(dest, f)))).map((f) => path.relative(dest, f)) : [];
  const away = outside.concat(elsewhere);
  if (away.length) notRead.push('Files outside the app\'s folder (' + away.length + '): ' + away.slice(0, 8).join(', ') + (away.length > 8 ? ', …' : ''));
  read.push('Files (' + project.files.length + ')');
  return { kind, project, read, notRead, unpackedTo: dest };
}

module.exports = { convert, detect, csvRows, projectFrom, versionValue };
