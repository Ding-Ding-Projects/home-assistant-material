'use strict';
// The app's main process: one window, the instance manager, and a narrow bridge to the page.
const { app, session, BrowserWindow, ipcMain, shell, dialog, safeStorage, nativeTheme, autoUpdater, protocol, net } = require('electron');
const studioProtocol = require('./backend/studio-protocol');
// quicktype Studio, in the Types and JSON tab, needs an origin of its own for its engine worker.
studioProtocol.registerScheme(protocol);
const path = require('node:path');
const fs = require('node:fs');
const { Manager, LABEL } = require('./backend/manager');
const { Downloads } = require('./backend/downloads');
const pi = require('./backend/pi-writer');
const { Extensions } = require('./backend/extensions');
const updates = require('./backend/updates');
const { DimSum } = require('./backend/dimsum');
const ha = require('./backend/ha');
const school = require('./backend/school');
const { Choco } = require('./backend/choco');
const { Minecraft } = require('./backend/minecraft');
const { Ollama, fit } = require('./backend/ollama');
const { VDisk } = require('./backend/vdisk');
const { QuickPack } = require('./backend/quick-pack');
const installerStudio = require('./backend/installer-studio');
const { Toolchains } = require('./backend/installer-toolchains');
const webapp = require('./backend/webapp-builder');
const { WebappDeployer } = require('./backend/webapp-deploy');

if (require('node:os').platform() === 'win32' && require('./squirrel-events')(app)) app.quit();

let win;
let mgr;
const enc = (s) => (safeStorage.isEncryptionAvailable() ? 'k:' + safeStorage.encryptString(s).toString('base64') : 'p:' + Buffer.from(s).toString('base64'));
const dec = (s) => (s.startsWith('k:') ? safeStorage.decryptString(Buffer.from(s.slice(2), 'base64')) : Buffer.from(s.slice(2), 'base64').toString());

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 880, minWidth: 360, minHeight: 520, show: false,
    // On Windows the system draws the window buttons over our own title bar, so Snap layouts appear
    // when you hover the maximise button. Elsewhere the window is frameless with the app's own buttons.
    ...(process.platform === 'win32' ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#E1E2E8' : '#191C20', height: 48 } } : { frame: false }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111418' : '#F8F9FF',
    title: 'Home Assistant Material Deploy Assistant',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  // For release checks: HAM_SNAPSHOT=<file.png> saves a picture of the window, then quits.
  if (process.env.HAM_SNAPSHOT) win.webContents.once('did-finish-load', () => setTimeout(async () => { fs.writeFileSync(process.env.HAM_SNAPSHOT, (await win.webContents.capturePage()).toPNG()); app.quit(); }, Number(process.env.HAM_SNAPSHOT_WAIT || 5000)));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  ['maximize', 'unmaximize'].forEach((ev) => win.on(ev, () => send('window', { maximized: win.isMaximized() })));
}

// Opens an instance's compose.yaml in VS Code when it is installed, otherwise its folder.
async function editor(id) {
  const inst = mgr.get(id);
  const file = path.join(inst.dir || '', 'compose.yaml');
  const { run } = require('./backend/util');
  if (inst.target === 'docker' && fs.existsSync(file)) {
    const r = await run(process.platform === 'win32' ? 'code.cmd' : 'code', [file]);
    if (r.code === 0) return 'Opened in VS Code';
  }
  await shell.openPath(inst.dir || mgr.dir);
  return 'Opened its folder';
}

function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send('ham', { channel, payload }); }

app.whenReady().then(() => {
  studioProtocol.serve(protocol, net);
  // Only the camera (for scanning a QR code in Tools) and writing to the clipboard are allowed.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => cb((perm === 'media' && !((details && details.mediaTypes) || []).includes('audio')) || perm === 'clipboard-sanitized-write'));
  mgr = new Manager(path.join(app.getPath('userData'), 'data'), { encrypt: enc, decrypt: dec });
  const { BackupUploads } = require('./backend/backup-archive');
  const { BackupJobs } = require('./backend/backup-jobs');
  const { HostBridge } = require('./backend/host-bridge');
  const backupUploads = new BackupUploads(path.join(mgr.dir, 'backup-uploads'));
  const bootstrap = require('./backend/backup-bootstrap-service').bootstrapService({ rootDir: path.join(mgr.dir, 'backup-appliances'), cacheDir: mgr.cacheDir(), safeStorage });
  const backupJobs = new BackupJobs(mgr, backupUploads, { prepareBootstrap: bootstrap.prepare });
  mgr.backupBootstrap = { available: bootstrap.available, reason: bootstrap.reason };
  const backupDrives = new Map();
  const nativePairing = async (pending) => {
    if (!win || win.isDestroyed()) return false;
    const result = await dialog.showMessageBox(win, { type: 'question', title: 'Approve Home Assistant connection', message: 'Allow this Home Assistant instance to create independent hosts from backups?', detail: 'Instance: ' + pending.core_instance_id + '\nClient: ' + pending.client_id + '\nCertificate SHA-256: ' + pending.certificate_fingerprint + '\nExpires: ' + pending.expires_at, buttons: ['Cancel', 'Approve this connection'], defaultId: 0, cancelId: 0, noLink: true });
    return result.response === 1;
  };
  const hostBridge = new HostBridge(mgr, backupUploads, backupJobs, safeStorage, { nativePairing });
  backupJobs.on('changed', (job) => send('backup-host-job', job));
  app.on('before-quit', () => { hostBridge.close().catch(() => {}); });
  ['changed', 'log', 'step', 'busy', 'done', 'downloads'].forEach((ev) => mgr.on(ev, (p) => send(ev, p)));
  const dl = new Downloads(mgr);
  const ext = new Extensions(mgr, path.join(__dirname, 'extensions'));
  const upd = updates.start({ app, autoUpdater, send, dir: mgr.dir });
  const h = (name, fn) => ipcMain.handle(name, async (_e, ...a) => { try { return { ok: true, value: await fn(...a) }; } catch (e) { return { ok: false, error: e.message }; } });
  const backupIpc = (name, fn) => ipcMain.handle(name, async (event, ...args) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return { ok: false, error: 'unauthorized' };
    try { return { ok: true, value: await fn(...args) }; } catch (e) { return { ok: false, error: e.code || 'hosting_failed' }; }
  });
  backupIpc('backupPick', async () => {
    const result = await dialog.showOpenDialog(win, { title: 'Choose a Home Assistant backup', properties: ['openFile'], filters: [{ name: 'Home Assistant backup', extensions: ['tar', 'gz', 'zip'] }] });
    return result.canceled ? null : backupUploads.pick(result.filePaths[0]);
  });
  backupIpc('backupPiDrives', async () => {
    backupDrives.clear();
    return (await pi.listDrives()).map((drive) => { const drive_handle = require('node:crypto').randomUUID(); backupDrives.set(drive_handle, { drive, expires: Date.now() + 600000 }); return { drive_handle, name: drive.name, size: drive.size, bus: drive.bus }; });
  });
  backupIpc('backupHostStart', async (input) => {
    const { previous: existing } = backupJobs.validateStartBinding(input, { owner: 'native' });
    if (input.target === 'pi' && input.options && input.options.drive_handle && !existing?.instance_id) {
      const selected = backupDrives.get(input.options.drive_handle);
      if (!selected || selected.expires <= Date.now()) throw new Error('drive_selection_expired');
      const current = (await pi.listDrives()).find((drive) => drive.id === selected.drive.id && drive.size === selected.drive.size && drive.name === selected.drive.name);
      if (!current) throw new Error('drive_changed');
      const choice = await dialog.showMessageBox(win, { type: 'warning', title: 'Erase removable drive', message: 'Erase all data on ' + current.name + '?', detail: 'Size: ' + current.size + ' bytes. This writes the operating system image. Existing data cannot be recovered. The computer itself will not restart.', buttons: ['Cancel', 'Erase selected removable drive'], defaultId: 0, cancelId: 0, noLink: true });
      if (choice.response !== 1) throw new Error('drive_write_cancelled');
      backupDrives.delete(input.options.drive_handle); backupJobs.piApprovals.set(input.request_id, current);
    }
    return backupJobs.start(input, { owner: 'native' });
  });
  backupIpc('backupHostJobs', () => ({ jobs: backupJobs.jobs.filter((job) => job.owner === 'native').map((job) => backupJobs.public(job)) }));
  backupIpc('backupHostCancel', (id) => { if (!backupJobs.jobs.some((job) => job.id === id && job.owner === 'native')) throw new Error('unauthorized'); return backupJobs.cancel(id); });
  backupIpc('hostBridgeStatus', async () => {
    const target_status = {};
    await Promise.all(['docker', 'virtualbox', 'vmware'].map(async (target) => { const check = await mgr.check(target); target_status[target] = target !== 'docker' && !bootstrap.available ? { available: false, reason: bootstrap.reason } : check.ok ? { available: true } : { available: false, reason: 'setup_required' }; }));
    target_status.ssh = { available: false, reason: 'saved_host_required' };
    target_status.pi = { available: false, reason: 'hardware_required' };
    return { ...hostBridge.status(), target_status, bind_addresses: Object.values(require('node:os').networkInterfaces()).flat().filter((address) => address && address.family === 'IPv4' && !address.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address.address)).map((address) => address.address) };
  });
  backupIpc('hostBridgeEnable', (options) => hostBridge.enable(options));
  backupIpc('hostBridgePairApprove', async (id) => {
    const pending = hostBridge.authority.approval(id);
    return hostBridge.authority.approve(id, await nativePairing(pending));
  });
  backupIpc('sshHostKeyApprove', async (hostId) => {
    const saved = mgr.db.hosts.find((host) => host.id === hostId);
    if (!saved) throw Object.assign(new Error('invalid_host'), { code: 'invalid_host' });
    const descriptor = { address: saved.address, port: saved.port || 22, user: saved.user };
    const key = await require('./backend/ssh').probeHostKey(descriptor);
    const result = await dialog.showMessageBox(win, { type: 'warning', title: 'Approve SSH host key', message: 'Trust this exact SSH host key before sending authentication?', detail: 'Host: ' + key.address + ':' + key.port + '\nSHA-256 fingerprint (hex): ' + key.fingerprint + '\nCompare this fingerprint with the host through an independent trusted channel. A changed key can indicate a different computer.', buttons: ['Cancel', 'Trust this exact key'], defaultId: 0, cancelId: 0, noLink: true });
    const current = mgr.db.hosts.find((host) => host.id === hostId);
    if (!current || current.address !== descriptor.address || (current.port || 22) !== descriptor.port) throw Object.assign(new Error('host_changed'), { code: 'host_changed' });
    if (result.response === 1) mgr.approveHostKey(hostId, key.fingerprint);
    return { host_id: hostId, approved: result.response === 1, host_key_fingerprint: key.fingerprint };
  });
  h('snapshot', () => mgr.snapshot());
  h('labels', () => LABEL);
  h('defaults', (t, hId) => mgr.defaults(t, hId));
  h('check', (t, hId) => mgr.check(t, hId));
  h('deploy', (o) => mgr.deploy(o));
  h('action', (id, a, arg) => { mgr.run(id, a, arg).catch(() => {}); return true; });
  h('saveHost', (x) => mgr.saveHost(x));
  h('removeHost', (id) => mgr.removeHost(id));
  h('testHost', (x) => { const id = mgr.saveHost(x); return mgr.check('ssh', id); });
  h('schedule', (s) => mgr.setSchedule(s));
  h('update', (id, p) => mgr.update(id, p));
  h('refresh', () => mgr.refresh());
  h('exportList', () => mgr.exportList());
  h('open', (url) => { if (!/^https?:\/\//.test(url)) throw new Error('Only web addresses open here.'); return shell.openExternal(url); });
  h('openFolder', (id) => shell.openPath(id ? mgr.get(id).dir : mgr.dir));
  h('pickKey', async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose your SSH private key', properties: ['openFile', 'showHiddenFiles'], defaultPath: path.join(app.getPath('home'), '.ssh') }); return r.canceled ? '' : r.filePaths[0]; });
  h('saveFile', async (name, text) => { const r = await dialog.showSaveDialog(win, { defaultPath: name }); if (r.canceled) return ''; fs.writeFileSync(r.filePath, text); return r.filePath; });
  // Files the converter and Base64 toolkit write: into a folder you picked, or beside a file you
  // picked or dropped. Never over an existing file (a number is added), written to a temporary name
  // first and renamed, so a half-written file is never left under the real name.
  const pickedDirs = new Set(); const written = new Set();
  const freeName = (dir, name) => { const ext = path.extname(name); const stem = name.slice(0, name.length - ext.length); let n = 0; let f = path.join(dir, name); while (fs.existsSync(f)) f = path.join(dir, stem + ' (' + (++n) + ')' + ext); return f; };
  const writeAtomic = (dir, name, bytes) => {
    if (!/^[^\\/:*?"<>|\u0000-\u001f]{1,200}$/.test(name) || name === '.' || name === '..') throw new Error('That file name is not allowed.');
    const buf = Buffer.from(bytes); if (buf.length > 2 * 1024 * 1024 * 1024) throw new Error('The result is larger than 2 GB.');
    const free = fs.statfsSync ? fs.statfsSync(dir) : null; if (free && free.bavail * free.bsize < buf.length + 64 * 1024 * 1024) throw new Error('Not enough free space in that folder.');
    const f = freeName(dir, name); const tmp = f + '.partial-' + process.pid;
    fs.writeFileSync(tmp, buf); fs.renameSync(tmp, f); written.add(f); return f;
  };
  const choco = new Choco(); choco.on('line', (l) => send('choco', l));
  h('chocoStatus', () => choco.status());
  h('chocoInstall', (keys) => choco.install(keys));
  const mc = new Minecraft(mgr); mc.on('console', (p) => send('mc-console', p)); mc.on('state', (p) => send('mc-state', p)); mc.on('progress', (p) => send('mc-progress', p)); mc.on('generate', (p) => send('mc-generate', p));
  h('mc', (fn, ...args) => {
    const allowed = ['list', 'catalog', 'create', 'start', 'stop', 'restart', 'command', 'status', 'stats', 'logs', 'players', 'playerAction', 'properties', 'setProperties', 'gamerule', 'search', 'install', 'addons', 'toggleAddon', 'removeAddon', 'backup', 'restore', 'deleteBackup', 'switchVersion', 'remove', 'presets', 'setSchedule', 'live'];
    if (!allowed.includes(fn)) throw new Error('Unknown action.'); return mc[fn](...args);
  });
  setInterval(() => mc.tick().catch(() => {}), 60000);
  h('mcMeta', () => { const m = require('./backend/minecraft'); return { flavours: m.FLAVOURS, targets: m.TARGETS, props: m.PROPS, rules: m.RULES }; });
  h('mcGenerate', async (o) => mc.generate(o, async (worldDir, output, slug) => {
    if (!pickedDirs.has(output.dir)) throw new Error('Choose the folder first.');
    if (output.kind === 'zip') {
      const { zipSync } = require('./renderer/vendor/fflate.js'); const files = {}; let total = 0;
      const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(f, r); else { total += fs.statSync(f).size; if (total > 4 * 1024 ** 3) throw new Error('The world is over 4 GB; choose a folder instead.'); files['world/' + r] = fs.readFileSync(f); } } };
      walk(worldDir, ''); const z = zipSync(files); const out = writeAtomic(output.dir, slug + '-world.zip', z);
      const back = require('./renderer/vendor/fflate.js').unzipSync(fs.readFileSync(out), { filter: () => true }); if (Object.keys(back).length !== Object.keys(files).length) throw new Error('The ZIP did not reopen with every file.');
      return out;
    }
    if (!pickedDirs.has(output.dir)) throw new Error('Choose the folder first.');
    let dest = path.join(output.dir, slug + '-world'); let n = 1; while (fs.existsSync(dest)) dest = path.join(output.dir, slug + '-world (' + (n++) + ')');
    fs.cpSync(worldDir, dest, { recursive: true }); if (!fs.existsSync(path.join(dest, 'level.dat'))) throw new Error('The copied world has no level.dat.');
    return dest;
  }));
  const ol = new Ollama(mgr); ['pull', 'chat', 'install', 'log', 'state'].forEach((ev) => ol.on(ev, (p) => send('ol-' + ev, p)));
  h('ol', (fn, ...args) => {
    const allowed = ['health', 'install', 'start', 'stop', 'installed', 'show', 'remove', 'copy', 'unload', 'pull', 'cancel', 'setCart', 'chat', 'stopChat', 'library', 'tags', 'hardware'];
    if (!allowed.includes(fn)) throw new Error('Unknown action.'); return ol[fn](...args);
  });
  h('olFit', (size, hw) => fit(size, hw));
  const vd = new VDisk(mgr);
  h('vd', (fn, ...args) => { const allowed = ['routes', 'library', 'addFiles', 'forget', 'scan', 'plan', 'execute', 'supported']; if (!allowed.includes(fn)) throw new Error('Unknown action.'); return vd[fn](...args); });
  h('vdLog', () => mgr.db.vdisk ? mgr.db.vdisk.log : []);
  // Installer studio: only the listed calls reach the file side.
  h('ins', async (fn, ...args) => {
    if (!installerStudio.HOST_CALLS.includes(fn)) throw new Error('Installer studio has no call named ' + fn + '.');
    return installerStudio.host[fn](...args);
  });
  // Web app builder: only the listed calls reach the file side; deploys go to Docker here.
  const wabHistory = new (require('./backend/webapp-history').WebappHistory)(path.join(app.getPath('userData'), 'web-apps'));
  h('wab', async (fn, ...args) => {
    if (!webapp.HOST_CALLS.includes(fn)) throw new Error('The web app builder has no call named ' + fn + '.');
    return webapp.host[fn](...args);
  });
  // Saving also keeps the project as a commit in its own history; a missing git does not stop the save.
  h('wabSave', async (file, project, message) => {
    const r = webapp.host.save(file, project);
    try { r.history = await wabHistory.record(project, message); } catch (e) { r.historyError = e.message; }
    return r;
  });
  h('wabHistory', (slug) => wabHistory.list(slug));
  h('wabHistoryGet', (slug, id) => wabHistory.get(slug, id));
  const wabDeploy = new WebappDeployer(path.join(app.getPath('userData'), 'web-apps'));
  let wabBusy = false;
  h('wabDocker', () => wabDeploy.dockerVersion());
  h('wabVersions', (slug, hostId) => wabFor(hostId).record(slug));
  h('wabVersionProject', (slug, n, hostId) => wabFor(hostId).versionProject(slug, n));
  h('wabApps', () => wabDeploy.apps());
  h('wabRollback', (slug, n, hostId) => wabFor(hostId).rollback(slug, n));
  h('wabStop', (slug, hostId) => wabFor(hostId).stop(slug));
  // A target is this computer or one of the saved SSH hosts, named by its id; secrets stay here.
  const wabFor = (hostId) => {
    if (!hostId) return wabDeploy;
    const host = mgr.db.hosts.find((x) => x.id === hostId);
    if (!host) throw new Error('That SSH host is no longer saved.');
    return new WebappDeployer(path.join(app.getPath('userData'), 'web-apps'), { target: require('./backend/webapp-deploy').sshTarget(host) });
  };
  h('wabDeploy', async (project, hostId) => {
    if (wabBusy) throw new Error('A deploy is already running.');
    wabBusy = true;
    try { return await wabFor(hostId).deploy(project, { step: (k, t) => send('wabstep', { k, t }), log: (l) => send('wablog', l) }); } finally { wabBusy = false; }
  });
  h('wabPush', async (slug, n, repo) => wabDeploy.push(slug, n, repo, { log: (l) => send('wablog', l) }));
  const insTools = new Toolchains(path.join(app.getPath('userData'), 'installer-tools'));
  let insBuilding = false;
  h('insTools', () => insTools.status());
  h('insConvert', async (file, workDir) => {
    if (insBuilding) throw new Error('A build or test is already running.');
    insBuilding = true;
    try { return await require('./backend/installer-convert').convert(file, workDir, insTools, { log: (line) => send('insbuild', line) }); } finally { insBuilding = false; }
  });
  h('insTest', async (target, file, project) => {
    if (insBuilding) throw new Error('A build or test is already running.');
    insBuilding = true;
    try { return await require('./backend/installer-test').installTest(target, file, project, { log: (line) => send('insbuild', line) }); } finally { insBuilding = false; }
  });
  h('insBuild', async (project, outDir, projectFile) => {
    if (insBuilding) throw new Error('A build is already running.');
    insBuilding = true;
    try { return await insTools.build(project, outDir, { projectFile, log: (line) => send('insbuild', line) }); } finally { insBuilding = false; }
  });
  // Tokens for remote builds and paid deploy targets: the page can give one, never read one back.
  const creds = new (require('./backend/credentials').Credentials)(path.join(app.getPath('userData'), 'credentials.json'), { enc, dec, canEncrypt: () => safeStorage.isEncryptionAvailable() });
  h('credStatus', () => creds.status());
  h('credSet', (kind, token, remember) => creds.set(kind, token, remember));
  h('credForget', (kind) => creds.forget(kind));
  // Installer studio remote builds: GitHub Actions in the person's own repository, with their token.
  // Nothing is pushed from here; the scripts and workflow go into the folder they chose.
  const remoteBuilds = require('./backend/remote-builds');
  const rbx = new remoteBuilds.RemoteBuilds();
  h('insRemoteWrite', (project, repoDir, projectFile) => { if (!pickedDirs.has(repoDir)) throw new Error('Choose the repository folder first.'); return remoteBuilds.writeIntoRepository(project, repoDir, projectFile); });
  h('insRemoteStart', (o) => rbx.dispatch({ repo: o.repo, ref: o.ref, targets: o.targets, token: creds.get('github') }));
  h('insRemoteRun', (repo, id) => rbx.run({ token: creds.get('github'), repo, id }));
  h('insRemoteArtifacts', (repo, id) => rbx.artifacts({ token: creds.get('github'), repo, id }));
  h('insRemoteDownload', async (repo, artifactId, outDir) => {
    if (!pickedDirs.has(outDir)) throw new Error('Choose where the installers go first.');
    const r = await rbx.download({ token: creds.get('github'), repo, artifactId, outDir }); written.add(r.file); return r;
  });
  // Paid deploy targets: a deploy runs only with the one-time confirmation its quote gave,
  // after the person ticked that they will be billed (see backend/paid-targets.js).
  const flyDeploy = new (require('./backend/paid-targets').FlyDeployer)(path.join(app.getPath('userData'), 'web-apps'));
  h('wabPaidEstimate', (target) => require('./backend/paid-targets').estimate(target));
  h('wabPaidQuote', (target, appName) => { if (target !== 'fly') throw new Error('There is no paid target named ' + target + '.'); return flyDeploy.quote(appName); });
  h('wabPaidCheck', (target) => { if (target !== 'fly') throw new Error('Unknown target.'); return flyDeploy.version(); });
  h('wabPaidVersions', (target, slug, appName) => flyDeploy.record(slug, appName));
  h('wabPaidDeploy', async (target, project, o, confirm) => {
    if (target !== 'fly') throw new Error('Unknown target.');
    if (wabBusy) throw new Error('A deploy is already running.');
    wabBusy = true;
    try { return await flyDeploy.deploy(project, { app: o.app, region: o.region, token: creds.get('fly') }, confirm, { step: (k, t) => send('wabstep', { k, t }), log: (l) => send('wablog', l) }); } finally { wabBusy = false; }
  });
  h('wabPaidRollback', (target, slug, n, o, confirm) => flyDeploy.rollback(slug, n, { app: o.app, region: o.region, token: creds.get('fly') }, confirm, { log: (l) => send('wablog', l) }));
  h('wabPaidStop', (target, slug, o) => flyDeploy.stop(slug, { app: o.app, region: o.region, token: creds.get('fly') }, { log: (l) => send('wablog', l) }));
  const qp = new QuickPack(mgr, (p) => send('quickpack', p));
  h('qp', async (fn, ...args) => {
    const allowed = ['settings', 'setSettings', 'plan', 'start', 'control', 'log']; if (!allowed.includes(fn)) throw new Error('Unknown action.');
    const r = await qp[fn](...args); if (fn === 'start' && r && r.ok) written.add(r.file); return r;
  });
  h('pickFolders', async (title) => { const r = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'multiSelections'] }); return r.canceled ? [] : r.filePaths; });
  h('pickFiles', async (title, exts) => { const r = await dialog.showOpenDialog(win, { title, properties: ['openFile', 'multiSelections'], filters: exts ? [{ name: 'Files', extensions: exts }] : [] }); return r.canceled ? [] : r.filePaths; });
  h('saveAs', async (title, name) => { const r = await dialog.showSaveDialog(win, { title, defaultPath: name }); return r.canceled ? '' : r.filePath; });
  h('school', () => school.read());
  h('schoolSet', (o) => school.set(o));
  school.watch((v) => send('school', v));
  h('overlay', (dark) => { if (process.platform === 'win32' && win.setTitleBarOverlay) win.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#E1E2E8' : '#191C20', height: 48 }); return process.platform === 'win32'; });
  h('extAdd', async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose an extension folder (it holds manifest.json)', properties: ['openDirectory'] }); if (r.canceled) return ext.list(); return ext.addFrom(r.filePaths[0]); });
  h('extRemove', (id) => ext.remove(id));
  h('extMaster', (on) => ext.setMaster(on));
  h('extRuns', () => ext.runs());
  // Whether a dropped path exists and is a folder, before a path box takes it.
  h('pathKind', async (p) => {
    if (typeof p !== 'string' || !p || p.length > 4096) throw new Error('That is not a path.');
    const st = await fs.promises.stat(p).catch(() => null);
    return st ? { exists: true, dir: st.isDirectory() } : { exists: false };
  });
  h('pickFolder', async (title) => { const r = await dialog.showOpenDialog(win, { title: title || 'Choose where to save', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return ''; pickedDirs.add(r.filePaths[0]); return r.filePaths[0]; });
  h('writeInto', (dir, name, bytes) => { if (!pickedDirs.has(dir)) throw new Error('Choose the folder first.'); return writeAtomic(dir, name, bytes); });
  h('writeBeside', (source, name, bytes) => { if (!path.isAbsolute(source) || !fs.existsSync(source)) throw new Error('The source file is no longer there.'); return writeAtomic(path.dirname(source), name, bytes); });
  h('showFile', (f) => { if (!written.has(f)) throw new Error('Only files this app wrote can be shown.'); shell.showItemInFolder(f); return true; });
  h('downloads', () => dl.list());
  h('downloadAll', () => { dl.all(true); return true; });
  h('autoDownload', (on) => { mgr.setAutoDownload(on); if (on) dl.all(); return on; });
  h('drives', () => pi.listDrives());
  h('writePi', (o) => mgr.writePi(o));
  // USB stick maker. The page only ever holds opaque handles: drives come from a read-only listing,
  // packs and update files from the native file dialog, and a write needs two separate confirmations.
  const stickStore = new Map();
  const stickKeep = (kind, value) => { const id = require('node:crypto').randomUUID(); stickStore.set(id, { kind, value, expires: Date.now() + 3600000 }); return id; };
  const stickGet = (id, kind) => { const e = stickStore.get(id); if (!e || e.kind !== kind || e.expires < Date.now()) throw new Error('That choice has expired. Choose it again.'); return e.value; };
  h('stickVolumes', async () => {
    const stickUsb = require('./backend/usb-stick');
    for (const [k, e] of stickStore) if (e.kind === 'volume') stickStore.delete(k);
    return (await stickUsb.listVolumes()).map((v) => ({ handle: stickKeep('volume', v), label: v.label, fs: v.fs, size: v.size, free: v.free, bus: v.bus, mount: v.mount }));
  });
  h('stickPickPack', async () => {
    const stickUsb = require('./backend/usb-stick');
    const r = await dialog.showOpenDialog(win, { title: 'Choose an offline update pack: its ZIP or its folder', properties: ['openFile', 'openDirectory'], filters: [{ name: 'Offline update pack', extensions: ['zip'] }] });
    if (r.canceled) return null;
    let folder = r.filePaths[0];
    if (/\.zip$/i.test(folder)) folder = await stickUsb.unpackZip(folder, fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ham-pack-')));
    const pack = await stickUsb.readPack(folder, { onProgress: (fraction) => send('stick-progress', { phase: 'checking-pack', fraction }) });
    return { handle: stickKeep('pack', pack), name: pack.name, board: pack.manifest.board, build: pack.manifest.build, bytes: pack.bytes, parts: pack.manifest.parts.map((p) => ({ kind: p.kind, available: p.available, version: p.version, size: p.size || 0 })) };
  });
  h('stickPickBundle', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose the update file for your board', properties: ['openFile'], filters: [{ name: 'Update file', extensions: ['raucb'] }] });
    return r.canceled ? null : { handle: stickKeep('bundle', r.filePaths[0]), name: path.basename(r.filePaths[0]) };
  });
  h('stickPlan', (o) => {
    const stickUsb = require('./backend/usb-stick');
    const volume = stickGet(o.volume, 'volume');
    const plan = o.purpose === 'recovery'
      ? stickUsb.planRecovery(volume, { action: o.action, bundle: o.bundle ? stickGet(o.bundle, 'bundle') : null })
      : stickUsb.planOfflinePack(stickGet(o.pack, 'pack'), volume);
    return { handle: stickKeep('plan', plan), summary: plan.summary, blocked: plan.blocked, bytes: plan.bytes, files: plan.files.map((f) => ({ name: f.name, size: f.size })), target: volume.label || volume.mount };
  });
  h('stickWrite', async (o) => {
    if (!o || o.armed !== true || o.confirmed !== true) throw new Error('Both confirmations are needed before anything is written.');
    const plan = stickGet(o.plan, 'plan');
    stickStore.delete(o.plan);
    const result = await require('./backend/usb-stick').copyAndVerify(plan, { onProgress: (p) => send('stick-progress', p) });
    return { ok: result.ok, error: result.error, results: result.results.map((x) => ({ name: x.name, size: x.size, sha256: x.sha256, ok: x.ok })) };
  });
  h('extensions', () => ext.list());
  h('extEnable', (id, on) => { ext.setEnabled(id, on); return ext.list(); });
  h('extRun', (id, c) => ext.run(id, c));
  h('extFolder', () => shell.openPath(ext.dir));
  h('checkUpdates', () => { upd.check(); return true; });
  h('updateTest', () => upd.selfTest());
  h('updateHistory', () => upd.history());
  h('restartToUpdate', () => { autoUpdater.quitAndInstall(); return true; });
  h('editor', (id) => editor(id));
  const dim = new DimSum(mgr.dir);
  h('dimsum', () => dim.surprise());
  h('history', () => mgr.history().map((r) => ({ rev: r.rev, at: r.at, action: r.action, text: r.text, records: r.records })));
  h('restoreRevision', (n) => mgr.restoreRevision(n));
  h('haSave', (o) => { ha.checkBase(o.base); mgr.db.ha = { base: o.base, token: o.token === '(saved)' && mgr.db.ha ? mgr.db.ha.token : o.token ? enc(o.token) : '' }; mgr.save(); return { base: o.base, saved: !!mgr.db.ha.token }; });
  h('haInfo', () => ({ base: (mgr.db.ha || {}).base || '', saved: !!(mgr.db.ha || {}).token }));
  h('haState', (entity) => { const c = mgr.db.ha || {}; return ha.entityState(c.base || '', c.token ? dec(c.token) : '', entity); });
  // Saves an export into the exports folder and opens it in VS Code, or its folder without VS Code.
  h('exportOpen', async (name, text) => {
    if (!/^[\w .()-]{1,120}$/.test(name)) throw new Error('That file name is not allowed.');
    const dir = path.join(mgr.dir, 'exports'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, name); fs.writeFileSync(file, String(text).slice(0, 50 * 1024 * 1024));
    const { run } = require('./backend/util');
    const r = await run(process.platform === 'win32' ? 'code.cmd' : 'code', [file]).catch(() => ({ code: 1 }));
    if (r.code === 0) return 'Opened ' + name + ' in VS Code';
    shell.showItemInFolder(file); return 'Saved ' + name + '; VS Code was not found, so its folder is open';
  });
  h('about', () => { let bi = {}; try { bi = require('./build-info.json'); } catch { /* a development run */ } return { version: app.getVersion(), builtAt: bi.builtAt || '', codeName: bi.codeName || '', platform: process.platform, data: mgr.dir, electron: process.versions.electron }; });
  h('win', (a) => { if (a === 'min') win.minimize(); if (a === 'max') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); } if (a === 'close') win.close(); return win.isMaximized(); });
  createWindow();
  setInterval(() => mgr.refresh().catch(() => {}), 5000);
  setInterval(() => mgr.tick().catch(() => {}), 30000);
  setTimeout(() => dl.all(), 4000);
  setInterval(() => dl.all(), 6 * 3600 * 1000);
});
app.on('window-all-closed', () => app.quit());
