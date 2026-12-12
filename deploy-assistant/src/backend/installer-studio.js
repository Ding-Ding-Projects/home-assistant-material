'use strict';
// Installer studio: one project file (.isproj.json) describes an app's installer, and
// each generator below writes the script one installer toolchain builds from it.
// Everything here is plain data in, text out, so it is tested without Windows.
// Outputs are unsigned unless a certificate is chosen; nothing here signs.

const path = require('node:path');
const crypto = require('node:crypto');

const FORMAT = 1;
const TARGETS = ['inno', 'nsis', 'wix', 'squirrel', 'sfx', 'zip', 'msix'];

function guid() {
  const b = crypto.randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex').toUpperCase();
  return '{' + h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20) + '}';
}

// A GUID that is the same every time for the same seed, so a component keeps its identity
// between builds (Windows Installer needs that for upgrades and repairs).
function stableGuid(seed) {
  const b = crypto.createHash('sha1').update(String(seed)).digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50; b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex').toUpperCase();
  return '{' + h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20) + '}';
}

function defaultProject(name) {
  const n = String(name || 'My app').trim() || 'My app';
  return {
    format: FORMAT,
    product: { name: n, version: '1.0.0', publisher: '', supportUrl: '', productCode: guid(), upgradeCode: guid(), mainProgram: '', icon: '' },
    install: { scope: 'user', folder: '{programs}\\' + n },
    files: [],
    shortcuts: [{ name: n, target: '', where: 'startmenu' }],
    path: [],
    registry: [],
    associations: [],
    languages: ['en'],
    license: '',
    signing: { mode: 'unsigned' },
    targets: { inno: true, nsis: true, wix: true, squirrel: true, sfx: true, zip: true, msix: false }
  };
}

// Folder constants, written once in the project and spelled each toolchain's way.
const CONSTANTS = {
  '{app}': { inno: '{app}', nsis: '$INSTDIR', wix: 'INSTALLFOLDER' },
  '{programs}': { inno: '{userpf}', nsis: '$LOCALAPPDATA\\Programs', wix: 'LocalAppDataFolder' },
  '{programsall}': { inno: '{autopf}', nsis: '$PROGRAMFILES64', wix: 'ProgramFiles64Folder' },
  '{localappdata}': { inno: '{localappdata}', nsis: '$LOCALAPPDATA', wix: 'LocalAppDataFolder' },
  '{userappdata}': { inno: '{userappdata}', nsis: '$APPDATA', wix: 'AppDataFolder' },
  '{desktop}': { inno: '{userdesktop}', nsis: '$DESKTOP', wix: 'DesktopFolder' },
  '{startmenu}': { inno: '{userprograms}', nsis: '$SMPROGRAMS', wix: 'ProgramMenuFolder' }
};
// Escapes the person's own text with esc, and leaves the toolchain's constants as they are.
function spell(p, tool, scope, esc) {
  return String(p).split(/(\{[a-z]+\})/).map((part, i) => {
    if (i % 2 === 0) return esc ? esc(part) : part;
    const k = part === '{programs}' && scope === 'machine' ? '{programsall}' : part;
    return CONSTANTS[k] ? CONSTANTS[k][tool] : (esc ? esc(part) : part);
  }).join('');
}

const SAFE_VERSION = /^\d+(\.\d+){0,3}$/;
const GUID = /^\{[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\}$/;

// Problems that would make a target fail or mislead, each with where it is.
function validate(p) {
  const out = [];
  const add = (where, text) => out.push({ where, text });
  if (!p || p.format !== FORMAT) { add('format', 'This project file is not format ' + FORMAT + '.'); return out; }
  if (!p.product.name || /[<>:"/\\|?*]/.test(p.product.name)) add('product.name', 'The product name is empty or has a character Windows does not allow in a folder name.');
  if (!SAFE_VERSION.test(p.product.version)) add('product.version', 'The version must be numbers separated by dots, such as 2.4.0.');
  if (!GUID.test(p.product.productCode)) add('product.productCode', 'The product code is not a GUID.');
  if (!GUID.test(p.product.upgradeCode)) add('product.upgradeCode', 'The upgrade code is not a GUID.');
  if (!p.files.length) add('files', 'There are no files to install.');
  if (!p.product.mainProgram) add('product.mainProgram', 'No main program is marked.');
  else if (!p.files.some((f) => dest(f) === p.product.mainProgram)) add('product.mainProgram', 'The main program is not among the files.');
  const seen = new Map();
  for (const f of p.files) {
    const d = dest(f).toLowerCase();
    if (seen.has(d)) add('files', 'Two files go to ' + dest(f) + ': ' + seen.get(d) + ' and ' + f.source + '.');
    else seen.set(d, f.source);
    if (/(^|[\\/])\.\.([\\/]|$)/.test(f.to || '')) add('files', f.source + ' would be installed outside its folder.');
  }
  if (p.signing && p.signing.mode !== 'unsigned' && !p.signing.certificate) add('signing', 'Signing is on but no certificate is chosen.');
  return out;
}
function dest(f) { return (f.to ? f.to.replace(/[\\/]+$/, '') + '\\' : '{app}\\') + path.win32.basename(f.source); }

function q(s) { return String(s).replace(/"/g, '""'); }
function xml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function nsisq(s) { return String(s).replace(/\$/g, '$$$$').replace(/"/g, '$\\"'); }

function inno(p, o = {}) {
  const user = p.install.scope === 'user';
  const L = [];
  L.push('; Written by Installer studio from ' + (o.projectFile || 'the project') + '. Edit the project, not this file.');
  L.push('[Setup]');
  L.push('AppId=' + p.product.productCode.replace('{', '{{'));
  L.push('AppName=' + p.product.name, 'AppVersion=' + p.product.version);
  if (p.product.publisher) L.push('AppPublisher=' + p.product.publisher);
  if (p.product.supportUrl) L.push('AppSupportURL=' + p.product.supportUrl);
  L.push('DefaultDirName=' + spell(p.install.folder, 'inno', p.install.scope));
  L.push('PrivilegesRequired=' + (user ? 'lowest' : p.install.scope === 'choose' ? 'lowest' : 'admin'));
  if (p.install.scope === 'choose') L.push('PrivilegesRequiredOverridesAllowed=dialog');
  L.push('DisableProgramGroupPage=yes', 'ArchitecturesInstallIn64BitMode=x64compatible', 'Compression=lzma2/max', 'SolidCompression=yes', 'WizardStyle=modern');
  L.push('OutputBaseFilename=' + base(p) + '-setup', 'OutputDir=' + (o.outDir || 'output'));
  if (p.product.icon) L.push('SetupIconFile=' + p.product.icon);
  if (p.license) L.push('LicenseFile=' + p.license);
  if (p.path.length) L.push('ChangesEnvironment=yes');
  L.push('UninstallDisplayIcon={app}\\' + path.win32.basename(p.product.mainProgram || ''));
  L.push('', '[Languages]');
  for (const l of p.languages) L.push('Name: "' + l + '"; MessagesFile: "compiler:' + (l === 'en' ? 'Default.isl' : 'Languages\\' + innoLang(l) + '.isl') + '"');
  L.push('', '[Files]');
  for (const f of p.files) L.push('Source: "' + q(f.source) + '"; DestDir: "' + q(spell(f.to || '{app}', 'inno', p.install.scope)) + '"; Flags: ignoreversion');
  if (p.shortcuts.length) {
    L.push('', '[Icons]');
    for (const s of p.shortcuts) L.push('Name: "' + q((s.where === 'desktop' ? '{userdesktop}' : '{userprograms}') + '\\' + s.name) + '"; Filename: "' + q(spell(s.target || p.product.mainProgram, 'inno', p.install.scope)) + '"');
  }
  if (p.path.length || p.registry.length || p.associations.length) {
    L.push('', '[Registry]');
    const root = user ? 'HKCU' : 'HKLM';
    for (const e of p.path) L.push('Root: ' + root + '; Subkey: "' + (user ? 'Environment' : 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment') + '"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};' + q(spell(e, 'inno', p.install.scope)) + '"; Check: NeedsAddPath(\'' + q(spell(e, 'inno', p.install.scope)) + '\')');
    for (const r of p.registry) L.push('Root: ' + (r.root || root) + '; Subkey: "' + q(r.key) + '"; ValueType: ' + (r.type || 'string') + '; ValueName: "' + q(r.name || '') + '"; ValueData: "' + q(r.value) + '"; Flags: uninsdeletevalue');
    for (const a of p.associations) {
      const id = p.product.name.replace(/\W+/g, '') + a.ext.replace('.', '_');
      L.push('Root: HKA; Subkey: "Software\\Classes\\' + a.ext + '"; ValueType: string; ValueData: "' + id + '"; Flags: uninsdeletevalue');
      L.push('Root: HKA; Subkey: "Software\\Classes\\' + id + '\\shell\\open\\command"; ValueType: string; ValueData: """{app}\\' + path.win32.basename(p.product.mainProgram) + '"" ""%1"""; Flags: uninsdeletekey');
    }
  }
  if (p.path.length) {
    L.push('', '[Code]', 'function NeedsAddPath(Dir: string): Boolean;', 'var Paths: string;', 'begin',
      "  if not RegQueryStringValue(" + (user ? 'HKEY_CURRENT_USER' : 'HKEY_LOCAL_MACHINE') + ", '" + (user ? 'Environment' : 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment') + "', 'Path', Paths) then begin Result := True; exit; end;",
      "  Result := Pos(';' + Uppercase(ExpandConstant(Dir)) + ';', ';' + Uppercase(Paths) + ';') = 0;", 'end;', '',
      // Uninstall takes out only the entries this install added; the rest of PATH stays as it was.
      'procedure RemovePath(Dir: string);', 'var Paths: string; P: Integer;', 'begin',
      "  if not RegQueryStringValue(" + (user ? 'HKEY_CURRENT_USER' : 'HKEY_LOCAL_MACHINE') + ", '" + (user ? 'Environment' : 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment') + "', 'Path', Paths) then exit;",
      "  Paths := ';' + Paths + ';';", "  P := Pos(';' + Uppercase(Dir) + ';', Uppercase(Paths));", '  if P = 0 then exit;',
      '  Delete(Paths, P, Length(Dir) + 1);', "  Paths := Copy(Paths, 2, Length(Paths) - 2);",
      "  RegWriteExpandStringValue(" + (user ? 'HKEY_CURRENT_USER' : 'HKEY_LOCAL_MACHINE') + ", '" + (user ? 'Environment' : 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment') + "', 'Path', Paths);", 'end;', '',
      'procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);', 'begin', '  if CurUninstallStep = usPostUninstall then begin',
      ...p.path.map((e) => "    RemovePath(ExpandConstant('" + spell(e, 'inno', p.install.scope).replace(/'/g, "''") + "'));"), '  end;', 'end;');
  }
  return L.join('\r\n') + '\r\n';
}
function innoLang(l) { return { 'zh-HK': 'ChineseTraditional', yue: 'ChineseTraditional', fr: 'French', de: 'German', es: 'Spanish', ja: 'Japanese' }[l] || 'Default'; }

function nsis(p, o = {}) {
  const user = p.install.scope === 'user';
  const main = path.win32.basename(p.product.mainProgram || '');
  const key = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + p.product.productCode;
  const root = user ? 'HKCU' : 'HKLM';
  const L = [];
  L.push('; Written by Installer studio from ' + (o.projectFile || 'the project') + '. Edit the project, not this file.');
  L.push('Unicode true', 'SetCompressor /SOLID lzma', '!include "MUI2.nsh"');
  if (p.path.length) L.push('!include "StrFunc.nsh"', '!include "WinMessages.nsh"', '${StrStr}', '${UnStrRep}');
  L.push('Name "' + nsisq(p.product.name) + '"', 'OutFile "' + nsisq((o.outDir || 'output') + '\\' + base(p) + '-nsis.exe') + '"');
  L.push('InstallDir "' + spell(p.install.folder, 'nsis', p.install.scope, nsisq) + '"', 'RequestExecutionLevel ' + (user ? 'user' : 'admin'));
  L.push('VIProductVersion "' + fourPart(p.product.version) + '"', 'VIAddVersionKey "ProductName" "' + nsisq(p.product.name) + '"', 'VIAddVersionKey "FileVersion" "' + nsisq(p.product.version) + '"');
  if (p.product.icon) L.push('!define MUI_ICON "' + nsisq(p.product.icon) + '"');
  L.push('!insertmacro MUI_PAGE_WELCOME');
  if (p.license) L.push('!insertmacro MUI_PAGE_LICENSE "' + nsisq(p.license) + '"');
  L.push('!insertmacro MUI_PAGE_DIRECTORY', '!insertmacro MUI_PAGE_INSTFILES', '!insertmacro MUI_PAGE_FINISH', '!insertmacro MUI_UNPAGE_CONFIRM', '!insertmacro MUI_UNPAGE_INSTFILES');
  for (const l of p.languages) L.push('!insertmacro MUI_LANGUAGE "' + nsisLang(l) + '"');
  L.push('', 'Section "Install"');
  const byDir = groupBy(p.files, (f) => spell(f.to || '{app}', 'nsis', p.install.scope, nsisq));
  for (const [dir, files] of byDir) { L.push('  SetOutPath "' + dir + '"'); for (const f of files) L.push('  File "' + nsisq(f.source) + '"'); }
  for (const s of p.shortcuts) L.push('  CreateShortcut "' + (s.where === 'desktop' ? '$DESKTOP' : '$SMPROGRAMS') + '\\' + nsisq(s.name) + '.lnk" "$INSTDIR\\' + nsisq(path.win32.basename(s.target || main)) + '"');
  for (const r of p.registry) L.push('  WriteRegStr ' + (r.root || root) + ' "' + nsisq(r.key) + '" "' + nsisq(r.name || '') + '" "' + nsisq(r.value) + '"');
  const envRoot = user ? 'HKCU' : 'HKLM', envKey = user ? 'Environment' : 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment';
  p.path.forEach((e, i) => {
    const d = spell(e, 'nsis', p.install.scope, nsisq);
    L.push('  ReadRegStr $0 ' + envRoot + ' "' + envKey + '" "Path"', '  ${StrStr} $1 ";$0;" ";' + d + ';"', '  StrCmp $1 "" 0 path_done_' + i,
      '  StrCmp $0 "" 0 +3', '  WriteRegExpandStr ' + envRoot + ' "' + envKey + '" "Path" "' + d + '"', '  Goto path_done_' + i,
      '  WriteRegExpandStr ' + envRoot + ' "' + envKey + '" "Path" "$0;' + d + '"', '  path_done_' + i + ':');
  });
  if (p.path.length) L.push('  SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000');
  L.push('  WriteUninstaller "$INSTDIR\\Uninstall.exe"');
  L.push('  WriteRegStr ' + root + ' "' + key + '" "DisplayName" "' + nsisq(p.product.name) + '"');
  L.push('  WriteRegStr ' + root + ' "' + key + '" "DisplayVersion" "' + nsisq(p.product.version) + '"');
  if (p.product.publisher) L.push('  WriteRegStr ' + root + ' "' + key + '" "Publisher" "' + nsisq(p.product.publisher) + '"');
  L.push('  WriteRegStr ' + root + ' "' + key + '" "UninstallString" "$\\"$INSTDIR\\Uninstall.exe$\\""');
  L.push('  WriteRegStr ' + root + ' "' + key + '" "DisplayIcon" "$INSTDIR\\' + nsisq(main) + '"');
  L.push('SectionEnd', '', 'Section "Uninstall"');
  for (const s of p.shortcuts) L.push('  Delete "' + (s.where === 'desktop' ? '$DESKTOP' : '$SMPROGRAMS') + '\\' + nsisq(s.name) + '.lnk"');
  for (const e of p.path) {
    const d = spell(e, 'nsis', p.install.scope, nsisq);
    L.push('  ReadRegStr $0 ' + envRoot + ' "' + envKey + '" "Path"', '  ${UnStrRep} $0 "$0" ";' + d + '" ""', '  ${UnStrRep} $0 "$0" "' + d + ';" ""', '  ${UnStrRep} $0 "$0" "' + d + '" ""', '  WriteRegExpandStr ' + envRoot + ' "' + envKey + '" "Path" "$0"');
  }
  if (p.path.length) L.push('  SendMessage ${HWND_BROADCAST} ${WM_WININICHANGE} 0 "STR:Environment" /TIMEOUT=5000');
  for (const r of p.registry) L.push('  DeleteRegValue ' + (r.root || root) + ' "' + nsisq(r.key) + '" "' + nsisq(r.name || '') + '"');
  for (const [dir, files] of [...byDir].reverse()) { for (const f of files) L.push('  Delete "' + dir + '\\' + nsisq(path.win32.basename(f.source)) + '"'); if (dir !== '$INSTDIR') L.push('  RMDir "' + dir + '"'); }
  L.push('  Delete "$INSTDIR\\Uninstall.exe"', '  RMDir "$INSTDIR"', '  DeleteRegKey ' + root + ' "' + key + '"', 'SectionEnd');
  return L.join('\r\n') + '\r\n';
}
function nsisLang(l) { return { 'zh-HK': 'TradChinese', yue: 'TradChinese', fr: 'French', de: 'German', es: 'Spanish', ja: 'Japanese' }[l] || 'English'; }

function wix(p, o = {}) {
  const user = p.install.scope === 'user';
  const id = (s) => 'i' + crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 20);
  const main = path.win32.basename(p.product.mainProgram || '');
  const tree = new Map();
  for (const f of p.files) {
    const rel = (f.to || '{app}').replace(/^\{app\}\\?/, '');
    if (!tree.has(rel)) tree.set(rel, []);
    tree.get(rel).push(f);
  }
  const L = [];
  L.push('<?xml version="1.0" encoding="utf-8"?>', '<!-- Written by Installer studio from ' + xml(o.projectFile || 'the project') + '. Edit the project, not this file. -->');
  L.push('<Wix xmlns="http://wixtoolset.org/schemas/v4/wxs">');
  L.push('  <Package Name="' + xml(p.product.name) + '" Version="' + xml(fourPart(p.product.version).split('.').slice(0, 3).join('.')) + '" Manufacturer="' + xml(p.product.publisher || p.product.name) + '" UpgradeCode="' + p.product.upgradeCode + '" Scope="' + (user ? 'perUser' : 'perMachine') + '" Compressed="yes">');
  L.push('    <MajorUpgrade DowngradeErrorMessage="A newer version of ' + xml(p.product.name) + ' is already installed." />', '    <MediaTemplate EmbedCab="yes" />');
  if (p.product.icon) L.push('    <Icon Id="AppIcon" SourceFile="' + xml(p.product.icon) + '" />', '    <Property Id="ARPPRODUCTICON" Value="AppIcon" />');
  L.push('    <StandardDirectory Id="' + (user ? 'LocalAppDataFolder' : 'ProgramFiles64Folder') + '">');
  L.push('      <Directory Id="' + (user ? 'ProgramsDir' : 'INSTALLFOLDER') + '" Name="' + (user ? 'Programs' : xml(p.product.name)) + '">');
  if (user) L.push('        <Directory Id="INSTALLFOLDER" Name="' + xml(p.product.name) + '">');
  const subdirs = [...tree.keys()].filter((k) => k).sort();
  for (const d of subdirs) L.push('          <Directory Id="' + id('d' + d) + '" Name="' + xml(d) + '" />');
  if (user) L.push('        </Directory>');
  L.push('      </Directory>', '    </StandardDirectory>');
  if (p.shortcuts.length) L.push('    <StandardDirectory Id="ProgramMenuFolder" />');
  L.push('    <Feature Id="Main">');
  for (const [rel, files] of tree) {
    for (const f of files) {
      L.push('      <Component Directory="' + (rel ? id('d' + rel) : 'INSTALLFOLDER') + '" Guid="' + (user ? stableGuid(p.product.upgradeCode + '|file|' + rel + '|' + path.win32.basename(f.source).toLowerCase()) : '*') + '">');
      L.push('        <File Source="' + xml(f.source) + '" KeyPath="' + (user ? 'no' : 'yes') + '" />');
      if (user) L.push('        <RegistryValue Root="HKCU" Key="Software\\' + xml(p.product.name) + '\\Files" Name="' + id(f.source) + '" Type="integer" Value="1" KeyPath="yes" />');
      if (user && rel) L.push('        <RemoveFolder Id="' + id('r' + rel + f.source) + '" Directory="' + id('d' + rel) + '" On="uninstall" />');
      L.push('      </Component>');
    }
  }
  for (const s of p.shortcuts) {
    L.push('      <Component Directory="ProgramMenuFolder" Guid="' + stableGuid(p.product.upgradeCode + '|shortcut|' + s.name) + '">');
    L.push('        <Shortcut Name="' + xml(s.name) + '" Target="[INSTALLFOLDER]' + xml(path.win32.basename(s.target || main)) + '" WorkingDirectory="INSTALLFOLDER" />');
    L.push('        <RegistryValue Root="HKCU" Key="Software\\' + xml(p.product.name) + '" Name="shortcut' + id(s.name) + '" Type="integer" Value="1" KeyPath="yes" />');
    L.push('      </Component>');
  }
  if (p.path.length || p.registry.length) {
    L.push('      <Component Directory="INSTALLFOLDER" Guid="' + stableGuid(p.product.upgradeCode + '|settings') + '">');
    L.push('        <RegistryValue Root="HKCU" Key="Software\\' + xml(p.product.name) + '" Name="installed" Type="integer" Value="1" KeyPath="yes" />');
    for (const e of p.path) L.push('        <Environment Id="' + id('p' + e) + '" Name="PATH" Value="' + xml(spell(e, 'wix', p.install.scope).replace(/^INSTALLFOLDER/, '[INSTALLFOLDER]')) + '" Permanent="no" Part="last" Action="set" System="' + (user ? 'no' : 'yes') + '" />');
    for (const r of p.registry) L.push('        <RegistryValue Root="' + xml(r.root || (user ? 'HKCU' : 'HKLM')) + '" Key="' + xml(r.key) + '" Name="' + xml(r.name || '') + '" Type="string" Value="' + xml(r.value) + '" />');
    L.push('        <RemoveFolder Id="RemoveInstallFolder" On="uninstall" />');
    L.push('      </Component>');
  }
  L.push('    </Feature>', '  </Package>', '</Wix>');
  return L.join('\r\n') + '\r\n';
}

function nuspec(p) {
  const pkgId = p.product.name.replace(/[^A-Za-z0-9._-]+/g, '');
  return ['<?xml version="1.0" encoding="utf-8"?>', '<package xmlns="http://schemas.microsoft.com/packaging/2010/07/nuspec.xsd">', '  <metadata>',
    '    <id>' + xml(pkgId) + '</id>', '    <version>' + xml(threePart(p.product.version)) + '</version>', '    <title>' + xml(p.product.name) + '</title>',
    '    <authors>' + xml(p.product.publisher || p.product.name) + '</authors>', '    <description>' + xml(p.product.name) + '</description>',
    '  </metadata>', '  <files>', ...p.files.map((f) => '    <file src="' + xml(f.source) + '" target="lib\\net45\\' + xml(((f.to || '{app}').replace(/^\{app\}\\?/, '') ? (f.to || '').replace(/^\{app\}\\?/, '') + '\\' : '')) + '" />'), '  </files>', '</package>', ''].join('\r\n');
}

// The 7-Zip self-extractor's config: unpack, then run the main program.
function sfxConfig(p) {
  return [';!@Install@!UTF-8!', 'Title="' + p.product.name.replace(/"/g, '') + ' ' + p.product.version + '"', 'RunProgram="' + path.win32.basename(p.product.mainProgram).replace(/"/g, '') + '"', ';!@InstallEnd@!', ''].join('\r\n');
}

// Where each file sits inside the portable zip.
function zipEntries(p) {
  return p.files.map((f) => ({ source: f.source, name: ((f.to || '{app}').replace(/^\{app\}\\?/, '') ? (f.to || '').replace(/^\{app\}\\?/, '').replace(/\\/g, '/') + '/' : '') + path.win32.basename(f.source) }))
    .filter((e) => !/^\{/.test(e.name));
}

function base(p) { return p.product.name.replace(/[^A-Za-z0-9._-]+/g, '') + '-' + p.product.version; }
function fourPart(v) { const a = String(v).split('.'); while (a.length < 4) a.push('0'); return a.slice(0, 4).join('.'); }
function threePart(v) { const a = String(v).split('.'); while (a.length < 3) a.push('0'); return a.slice(0, 3).join('.'); }
function groupBy(list, fn) { const m = new Map(); for (const x of list) { const k = fn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; }

// MSIX: the package manifest. Signing is never done here, so the publisher uses the form
// Windows sets aside for unsigned packages, which install only with -AllowUnsigned.
const UNSIGNED_OID = 'OID.2.25.311729368913984317654407730594956997722=1';
function msixManifest(p) {
  const pkgName = p.product.name.replace(/[^A-Za-z0-9.-]+/g, '').slice(0, 50) || 'App';
  const pub = (p.product.publisher || p.product.name).replace(/[,="+<>#;\\]/g, ' ').trim();
  const main = path.win32.basename(p.product.mainProgram || '');
  const rel = (p.files.find((f) => path.win32.basename(f.source) === main) || {}).to;
  const exe = ((rel || '{app}').replace(/^\{app\}\\?/, '') ? (rel || '').replace(/^\{app\}\\?/, '') + '\\' : '') + main;
  return ['<?xml version="1.0" encoding="utf-8"?>', '<!-- Written by Installer studio. Edit the project, not this file. -->',
    '<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap rescap">',
    '  <Identity Name="' + xml(pkgName) + '" Publisher="CN=' + xml(pub) + ', ' + UNSIGNED_OID + '" Version="' + fourPart(p.product.version) + '" ProcessorArchitecture="x64" />',
    '  <Properties><DisplayName>' + xml(p.product.name) + '</DisplayName><PublisherDisplayName>' + xml(p.product.publisher || p.product.name) + '</PublisherDisplayName><Logo>Assets\\StoreLogo.png</Logo></Properties>',
    '  <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" /></Dependencies>',
    '  <Resources><Resource Language="en-us" /></Resources>',
    '  <Applications><Application Id="App" Executable="' + xml(exe) + '" EntryPoint="Windows.FullTrustApplication">',
    '    <uap:VisualElements DisplayName="' + xml(p.product.name) + '" Description="' + xml(p.product.name) + '" BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png" />',
    '  </Application></Applications>',
    '  <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>', '</Package>', ''].join('\r\n');
}

// Every script for the targets that are on, keyed by the file name each toolchain reads.
function generate(p, o = {}) {
  const out = {};
  if (p.targets.inno) out['install.iss'] = inno(p, o);
  if (p.targets.nsis) out['install.nsi'] = nsis(p, o);
  if (p.targets.wix) out['Product.wxs'] = wix(p, o);
  if (p.targets.squirrel) out[p.product.name.replace(/[^A-Za-z0-9._-]+/g, '') + '.nuspec'] = nuspec(p);
  if (p.targets.sfx) out['sfx-config.txt'] = sfxConfig(p);
  if (p.targets.zip) out['zip-entries.json'] = JSON.stringify(zipEntries(p), null, 2) + '\n';
  if (p.targets.msix) out['AppxManifest.xml'] = msixManifest(p);
  return out;
}

function parse(text) {
  const p = JSON.parse(text);
  if (!p || p.format !== FORMAT) throw new Error('This is not an Installer studio project (format ' + FORMAT + ').');
  const d = defaultProject(p.product && p.product.name);
  return { ...d, ...p, product: { ...d.product, ...p.product }, install: { ...d.install, ...p.install }, targets: { ...d.targets, ...p.targets }, signing: { ...d.signing, ...p.signing } };
}

// The file side, used by the app: open and save projects, list a folder's files, write scripts.
const fs = require('node:fs');
const MAX_FILES = 20000;
function listFolder(dir, to) {
  const out = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (out.length >= MAX_FILES) throw new Error('That folder has more than ' + MAX_FILES + ' files; add a smaller folder.');
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, rel ? rel + '\\' + e.name : e.name);
      else if (e.isFile()) out.push({ source: full, to: (to || '{app}') + (rel ? '\\' + rel : '') });
    }
  };
  walk(dir, '');
  return out.map((f) => (f.to === '{app}' ? { source: f.source } : f));
}
const host = {
  create: (name) => defaultProject(name),
  open: (file) => parse(fs.readFileSync(file, 'utf8')),
  save: (file, p) => { const bad = validate(p).filter((x) => x.where === 'format'); if (bad.length) throw new Error(bad[0].text); const tmp = file + '.saving'; fs.writeFileSync(tmp, JSON.stringify(p, null, 2) + '\n'); fs.renameSync(tmp, file); return { file }; },
  validate: (p) => validate(p),
  generate: (p, projectFile) => generate(p, { projectFile: projectFile ? path.basename(projectFile) : '' }),
  addFolder: (dir, to) => listFolder(dir, to),
  // Fill from a virtual disk image: read on this computer only (see disk-listing.js).
  diskPreview: (image) => require('./disk-listing').preview(image),
  fillFromDisk: (image, stagingDir, to) => require('./disk-listing').fill(image, stagingDir, to),
  writeScripts: (p, dir, projectFile) => {
    fs.mkdirSync(dir, { recursive: true });
    const g = generate(p, { projectFile: projectFile ? path.basename(projectFile) : '' });
    const written = [];
    for (const [name, text] of Object.entries(g)) { const f = path.join(dir, name); if (fs.existsSync(f)) fs.copyFileSync(f, f + '.previous'); fs.writeFileSync(f, text); written.push(f); }
    return { written };
  }
};
const HOST_CALLS = Object.keys(host);

module.exports = { stableGuid, host, HOST_CALLS, listFolder, FORMAT, TARGETS, CONSTANTS, defaultProject, validate, spell, inno, nsis, wix, nuspec, sfxConfig, zipEntries, msixManifest, UNSIGNED_OID, generate, parse, guid, base };
