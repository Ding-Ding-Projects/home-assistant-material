  // ---------- Installer studio ----------
  // One project file (.isproj.json) builds every installer type. This app's own studio:
  // the project, its files and targets, the scripts each toolchain reads, and problems,
  // in docked panels. Nothing is signed unless a certificate is chosen.
  var ins = { p: null, file: '', sec: 'product', target: 'inno', scripts: null, problems: [], dirty: false, busy: false, tools: null, results: null, log: [] };
  var INS_SECTIONS = [
    ['Product', [['product', 'Product and identity'], ['install', 'Where it installs']]],
    ['Contents', [['files', 'Files and folders'], ['shortcuts', 'Shortcuts'], ['path', 'PATH entries'], ['registry', 'Registry values']]],
    ['Build', [['signing', 'Signing'], ['targets', 'Installer types']]]
  ];
  var INS_TARGETS = [['inno', 'Inno Setup', 'install.iss'], ['nsis', 'NSIS', 'install.nsi'], ['wix', 'WiX MSI', 'Product.wxs'], ['squirrel', 'Squirrel.Windows', '.nuspec'], ['sfx', '7-Zip self-extractor', 'sfx-config.txt'], ['zip', 'Portable zip', 'zip-entries.json'], ['msix', 'MSIX (needs the Windows SDK; installs only with -AllowUnsigned)', 'AppxManifest.xml']];
  function insDemoProject() {
    return { format: 1, product: { name: 'Weather Board', version: '2.4.0', publisher: 'Example Co', supportUrl: '', productCode: '{3F2A8C41-7B0E-4D2A-9C61-5E0B7D19A2F4}', upgradeCode: '{B19D4E77-0C55-41F8-8A3E-2D6C90F1E3B8}', mainProgram: '{app}\\WeatherBoard.exe', icon: '' },
      install: { scope: 'user', folder: '{programs}\\Weather Board' }, files: [{ source: 'C:\\src\\publish\\WeatherBoard.exe' }, { source: 'C:\\src\\publish\\WeatherBoard.dll' }],
      shortcuts: [{ name: 'Weather Board', target: '', where: 'startmenu' }], path: [], registry: [], associations: [], languages: ['en'], license: '', signing: { mode: 'unsigned' },
      targets: { inno: true, nsis: true, wix: true, squirrel: true, sfx: true, zip: true } };
  }
  function insCall(fn) {
    var args = [].slice.call(arguments, 1);
    if (DEMO) return Promise.reject(new Error('In the app this ' + ({ open: 'opens a project', save: 'saves the project', addFolder: 'adds a folder', writeScripts: 'writes the scripts' }[fn] || 'runs') + '.'));
    return API.ins.apply(null, [fn].concat(args));
  }
  function insRefresh() {
    if (!ins.p) return;
    if (DEMO) { ins.problems = []; ins.scripts = null; wsRefill('installer', ['problems', 'scripts', 'sections']); return; }
    Promise.all([insCall('validate', ins.p), insCall('generate', ins.p, ins.file)]).then(function (r) { ins.problems = r[0]; ins.scripts = r[1]; wsRefill('installer', ['problems', 'scripts', 'sections']); }, function (e) { toast(e.message); });
  }
  var insTimer = null;
  function insChanged() { ins.dirty = true; clearTimeout(insTimer); insTimer = setTimeout(insRefresh, 250); }
  function wsRefill(key, ids) { ids.forEach(function (id) { wsFill(key, id); }); }
  function insGet(pathStr) { return pathStr.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, ins.p); }
  function insSet(pathStr, v) { var ks = pathStr.split('.'), o = ins.p; for (var i = 0; i < ks.length - 1; i++) o = o[ks[i]]; o[ks[ks.length - 1]] = v; }
  function insField(label, key, help, mono) {
    var id = 'insf-' + key.replace(/\W/g, '-');
    return '<label class="fld" for="' + id + '"><span class="ll">' + esc(label) + '</span><input id="' + id + '" class="field' + (mono ? ' mono' : '') + '" data-ins-field="' + esc(key) + '" value="' + esc(insGet(key) || '') + '">' + (help ? '<span class="bs mu">' + esc(help) + '</span>' : '') + '</label>';
  }
  function insPanelSections() {
    if (!ins.p) return '<p class="bs mu">Open or start a project.</p>';
    var count = { files: ins.p.files.length, shortcuts: ins.p.shortcuts.length, path: ins.p.path.length, registry: ins.p.registry.length, signing: ins.p.signing.mode === 'unsigned' ? 'Off' : 'On', targets: INS_TARGETS.filter(function (t) { return ins.p.targets[t[0]]; }).length };
    return '<nav aria-label="Project sections">' + INS_SECTIONS.map(function (g) {
      return '<p class="ll" style="margin:10px 0 4px">' + esc(g[0]) + '</p>' + g[1].map(function (s) {
        var on = ins.sec === s[0], bad = ins.problems.some(function (x) { return x.where.split('.')[0] === s[0] || (s[0] === 'product' && x.where.indexOf('product') === 0); });
        return '<button class="ins-sec' + (on ? ' on' : '') + '" data-ins-sec="' + s[0] + '" aria-current="' + (on ? 'page' : 'false') + '">' + esc(s[1]) + (bad ? '<span class="tag e" style="margin-left:auto">Fix</span>' : count[s[0]] != null ? '<span class="count" style="margin-left:auto">' + esc(String(count[s[0]])) + '</span>' : '') + '</button>';
      }).join('');
    }).join('') + '</nav>';
  }
  function insPanelEditor() {
    if (!ins.p) return insStart();
    var s = ins.sec, h = '';
    if (s === 'product') h = '<div class="ins-grid">' + insField('Product name', 'product.name', 'Shown in Apps and Features and on every setup page.') + insField('Version', 'product.version', 'Numbers and dots, such as 2.4.0.') + insField('Publisher', 'product.publisher') + insField('Support link', 'product.supportUrl') + insField('Main program', 'product.mainProgram', 'Where it is installed, such as {app}\\MyApp.exe.', true) + insField('Icon file', 'product.icon', '', true) + insField('Product code', 'product.productCode', 'Made once for this project.', true) + insField('Upgrade code', 'product.upgradeCode', 'Never changes between versions; it is how an upgrade finds the old one.', true) + '</div>';
    else if (s === 'install') h = '<p class="ll">Install for</p>' + seg2('insscope', ins.p.install.scope, [['user', 'This user, no administrator prompt'], ['machine', 'Everyone on this computer'], ['choose', 'Let the person choose']], 'Install for') + insField('Install folder', 'install.folder', 'Folder constants: {programs}, {localappdata}, {userappdata}, {desktop}. Each installer type spells them its own way.', true);
    else if (s === 'files') h = '<div class="chipline"><button class="btn tonal sm" data-act="insaddfiles">Add files…</button><button class="btn tonal sm" data-act="insaddfolder">Add a folder…</button></div>' +
      (ins.p.files.length ? '<ul class="ins-list">' + ins.p.files.map(function (f, i) { var main = ins.p.product.mainProgram && ins.p.product.mainProgram.split('\\').pop() === f.source.split('\\').pop(); return '<li><span class="grow mono" style="overflow-wrap:anywhere">' + esc(f.source) + '</span><span class="tag">' + esc(f.to || '{app}') + '</span>' + (main ? '<span class="tag g">Main program</span>' : /\.exe$/i.test(f.source) ? '<button class="btn text sm" data-ins-main="' + i + '">Mark as main</button>' : '') + '<button class="btn text sm" data-ins-rmfile="' + i + '" aria-label="Remove ' + esc(f.source) + '">Remove</button></li>'; }).join('') + '</ul>' : '<p class="bs mu">No files yet. Add the folder your app was published to.</p>');
    else if (s === 'shortcuts') h = insRows('shortcuts', ['name'], 'Shortcut name') + '<p class="bs mu">Each shortcut opens the main program from the Start menu.</p>';
    else if (s === 'path') h = insRows('path', null, 'Folder, such as {app}\\bin') + '<p class="bs mu">Each folder is added to PATH once and taken out again on uninstall; the rest of PATH is left as it was.</p>';
    else if (s === 'registry') h = insRows('registry', ['key', 'name', 'value'], 'Key') + '<p class="bs mu">Values are written under the current user for a per-user install, and removed on uninstall.</p>';
    else if (s === 'signing') h = '<div class="note"><span><b>Unsigned</b> is the default. Every installer type builds and installs unsigned; each output says whether it is signed from a real check, never from this setting.</span></div><p class="bs mu">Choosing a certificate is not offered in this version.</p>';
    else if (s === 'targets') h = INS_TARGETS.map(function (t) { return '<div class="setting"><span class="col grow"><span class="ll">' + esc(t[1]) + '</span><span class="bs mu mono">' + esc(t[2]) + '</span></span><button class="sw' + (ins.p.targets[t[0]] ? ' on' : '') + '" role="switch" aria-checked="' + !!ins.p.targets[t[0]] + '" aria-label="Build ' + esc(t[1]) + '" data-ins-target="' + t[0] + '"><i></i></button></div>'; }).join('');
    var title = INS_SECTIONS.reduce(function (a, g) { return a.concat(g[1]); }, []).filter(function (x) { return x[0] === s; })[0][1];
    return '<h2 class="tl" style="margin:0 0 12px">' + esc(title) + '</h2>' + h;
  }
  function insRows(key, fields, placeholder) {
    var rows = ins.p[key];
    return '<ul class="ins-list">' + rows.map(function (r, i) {
      var cells = fields ? fields.map(function (f) { return '<input class="field" aria-label="' + esc(f) + '" placeholder="' + esc(f) + '" data-ins-field="' + key + '.' + i + '.' + f + '" value="' + esc(r[f] || '') + '">'; }).join('') : '<input class="field mono grow" aria-label="' + esc(placeholder) + '" data-ins-field="' + key + '.' + i + '" value="' + esc(r) + '">';
      return '<li>' + cells + '<button class="btn text sm" data-ins-rmrow="' + key + '.' + i + '">Remove</button></li>';
    }).join('') + '</ul><button class="btn tonal sm" data-ins-addrow="' + key + '">Add</button>';
  }
  function insStart() {
    return '<div class="col" style="gap:12px;max-width:640px"><h2 class="hs">Start an installer project</h2><p class="bm mu">One project builds every installer type. Nothing is signed unless you choose a certificate.</p>' +
      '<div class="chipline"><button class="btn fill sm" data-act="insnew">New project</button><button class="btn tonal sm" data-act="insopen">Open a project…</button><button class="btn tonal sm" data-act="insconvert">Open an installer…</button></div><p class="bs mu">An existing MSI, NSIS, Squirrel, 7-Zip self-extractor or zip installer becomes a project: it is unpacked, never run, and what cannot be read back is listed by name.</p></div>';
  }
  var INS_TOOLS_FOR = { inno: ['inno'], nsis: ['nsis'], wix: ['wix'], squirrel: ['squirrel', 'nuget'], sfx: ['sevenzr', 'sevenza', 'lzma'], zip: ['sevenzr', 'sevenza'], msix: [] };
  function insPanelTargets() {
    if (!ins.p) return '';
    if (!ins.tools && !DEMO) { ins.tools = []; API.insTools().then(function (t) { ins.tools = t; wsFill('installer', 'targets'); }, function () {}); }
    var byId = {}; (ins.tools || []).forEach(function (t) { byId[t.id] = t; });
    return INS_TARGETS.map(function (t) {
      var on = ins.p.targets[t[0]], r = (ins.results || []).filter(function (x) { return x.target === t[0]; })[0];
      var tools = INS_TOOLS_FOR[t[0]].map(function (id) { return byId[id]; }).filter(Boolean);
      var toolText = tools.length ? tools.map(function (x) { return x.name + ' ' + x.version; }).join(', ') + (tools.every(function (x) { return x.ready; }) ? ' · ready' : ' · fetched and checked by SHA-256 on first build') : '';
      var state = !on ? '<span class="tag">Off</span>' : r ? (r.ok ? '<span class="tag g">Built, unsigned</span>' : '<span class="tag e">Did not build</span>') : '';
      return '<div class="setting"><span class="col grow"><span class="ll">' + esc(t[1]) + '</span><span class="bs mu">' + esc(toolText) + '</span>' +
        (r && r.ok ? '<span class="bs mono" style="overflow-wrap:anywhere">' + esc(r.file.split(/[\\/]/).pop()) + ' · ' + fmtSize(r.size) + ' · SHA-256 ' + esc(r.sha256.slice(0, 12)) + '…</span>' : r ? '<span class="bs" style="color:var(--err)">' + esc(r.error) + '</span>' : '') +
        (r && r.test ? '<span class="bs" style="color:' + (r.test.ok ? 'var(--green)' : 'var(--err)') + '">' + (r.test.ok ? 'Install test passed: ' + r.test.checks.length + ' checks' : 'Install test failed: ' + esc(r.test.checks.filter(function (c) { return !c.ok; }).map(function (c) { return c.text + (c.seen ? ' (' + c.seen + ')' : ''); }).join('; '))) + '</span>' : '') +
        '</span>' + state + (r && r.ok && ['inno', 'nsis', 'wix'].indexOf(t[0]) >= 0 && ins.p.install.scope === 'user' ? '<button class="btn text sm" data-ins-test="' + t[0] + '"' + (ins.busy ? ' disabled' : '') + '>Test install</button>' : '') + '<button class="btn text sm" data-ins-show="' + t[0] + '"' + (on ? '' : ' disabled') + '>Script</button></div>';
    }).join('') +
      '<div class="chipline" style="margin-top:10px"><button class="btn fill sm" data-act="insbuild"' + (ins.busy ? ' disabled' : '') + '>' + (ins.busy ? 'Building…' : 'Build every type…') + '</button></div>' +
      '<p class="bs mu">Each toolchain is pinned to one official download and checked by SHA-256 before anything in it runs. Outputs go into the folder you choose and are never overwritten. Nothing is signed.</p>' +
      (ins.log.length ? '<pre class="logbox mono" aria-live="polite" style="max-height:220px">' + esc(ins.log.slice(-200).join('\n')) + '</pre>' : '');
  }
  function insLog(line) { ins.log.push(String(line)); if (ins.log.length > 2000) ins.log.splice(0, 500); wsFill('installer', 'targets'); }
  function insPanelScripts() {
    if (!ins.p) return '';
    var t = INS_TARGETS.filter(function (x) { return x[0] === ins.target; })[0];
    var name = ins.scripts && Object.keys(ins.scripts).filter(function (k) { return k === t[2] || (t[0] === 'squirrel' && /\.nuspec$/.test(k)); })[0];
    return '<div class="chipline">' + seg2('insshow', ins.target, INS_TARGETS.map(function (x) { return [x[0], x[1]]; }), 'Script') + '<button class="btn tonal sm" data-act="inswrite">Save all scripts…</button></div>' +
      (DEMO ? '<p class="bs mu">In the app the script for ' + esc(t[1]) + ' is shown here as it is written.</p>' : name ? '<pre class="logbox mono ins-script" tabindex="0" aria-label="' + esc(name) + '">' + esc(ins.scripts[name]) + '</pre>' : '<p class="bs mu">' + esc(t[1]) + ' is off.</p>');
  }
  function insPanelProblems() {
    if (!ins.p) return '';
    var conv = ins.converted ? '<div class="note" style="margin-bottom:8px"><span><b>Converted from ' + esc(ins.converted.kind.toUpperCase()) + '.</b> Read: ' + esc(ins.converted.read.join('; ')) + '.' + (ins.converted.notRead.length ? ' Not read back, listed by name: ' + esc(ins.converted.notRead.join('; ')) + '.' : '') + ' Unpacked to <span class="mono">' + esc(ins.converted.unpackedTo) + '</span>.</span></div>' : '';
    if (conv) return conv + (ins.problems.length ? '<ul class="ins-list" role="status">' + ins.problems.map(function (x) { return '<li><span class="tag e">' + esc(x.where) + '</span><span class="grow">' + esc(x.text) + '</span></li>'; }).join('') + '</ul>' : '<p class="bs" role="status">No problems found.</p>');
    if (!ins.problems.length) return '<p class="bs" role="status">No problems found.</p>';
    return '<ul class="ins-list" role="status">' + ins.problems.map(function (x) { return '<li><span class="tag e">' + esc(x.where) + '</span><span class="grow">' + esc(x.text) + '</span></li>'; }).join('') + '</ul>';
  }
  wsDefine('installer', {
    label: 'Installer studio panels',
    panels: {
      sections: { title: 'Project', html: insPanelSections },
      editor: { title: 'Editor', html: insPanelEditor },
      targets: { title: 'Installer types', html: insPanelTargets },
      scripts: { title: 'Scripts', html: insPanelScripts },
      problems: { title: 'Problems', html: insPanelProblems }
    },
    layout: function (api) {
      wsAdd(api, 'installer', 'editor');
      wsAdd(api, 'installer', 'sections', { referencePanel: 'editor', direction: 'left' });
      wsAdd(api, 'installer', 'targets', { referencePanel: 'editor', direction: 'right' });
      wsAdd(api, 'installer', 'scripts', { referencePanel: 'editor', direction: 'within' });
      wsAdd(api, 'installer', 'problems', { referencePanel: 'editor', direction: 'below' });
      var e = api.getPanel('editor'); if (e) e.api.setActive();
    }
  });
  R.installer = function () {
    return '<section class="section" data-k="installer"><div class="row" style="gap:12px;flex-wrap:wrap;align-items:center"><div class="col grow"><h1 class="hl" style="margin:0">Installer studio</h1><p class="bs mu" style="margin:0">' +
      (ins.p ? esc(ins.p.product.name) + (ins.file ? ' · <span class="mono">' + esc(ins.file.split(/[\\/]/).pop()) + '</span>' : ' · not saved yet') + (ins.dirty ? ' · changed' : '') : 'No project open') + '</p></div>' +
      '<button class="btn tonal sm" data-act="insnew">New</button><button class="btn tonal sm" data-act="insopen">Open…</button><button class="btn tonal sm" data-act="insconvert">Open an installer…</button><button class="btn fill sm" data-act="inssave"' + (ins.p ? '' : ' disabled') + '>Save</button><button class="btn text sm" data-act="insreset">Reset layout</button></div>' +
      wsSlot('installer') + '</section>';
  };
  function insPickSave() { return API.saveAs ? API.saveAs('Save the installer project', (ins.p.product.name.replace(/[^A-Za-z0-9._-]+/g, '') || 'installer') + '.isproj.json') : Promise.resolve(''); }
  document.addEventListener('input', function (e) {
    var f = e.target.closest && e.target.closest('[data-ins-field]'); if (!f || !ins.p) return;
    insSet(f.dataset.insField, f.value); insChanged();
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act^="ins"], [data-ins-sec], [data-ins-target], [data-ins-show], [data-ins-main], [data-ins-rmfile], [data-ins-addrow], [data-ins-rmrow], [data-insscope], [data-insshow], [data-ins-test]'); if (!b) return;
    var a = b.dataset.act, d = b.dataset;
    if (d.insTest) {
      var res = (ins.results || []).filter(function (x) { return x.target === d.insTest; })[0]; if (!res) return;
      ins.busy = true; ins.log.push('▸ Install test: ' + d.insTest); wsFill('installer', 'targets');
      API.insTest(d.insTest, res.file, ins.p).then(function (r) { res.test = r; toast(r.ok ? 'Install test passed.' : 'Install test failed; see Installer types.'); }, function (er) { toast(er.message); }).then(function () { ins.busy = false; wsFill('installer', 'targets'); });
      return;
    }
    if (d.insSec) { ins.sec = d.insSec; wsRefill('installer', ['sections', 'editor']); wsFocusPanel('installer', 'editor'); return; }
    if (d.insscope) { ins.p.install.scope = d.insscope; insChanged(); wsFill('installer', 'editor'); return; }
    if (d.insshow || d.insShow) { ins.target = d.insshow || d.insShow; wsFill('installer', 'scripts'); wsFocusPanel('installer', 'scripts'); return; }
    if (d.insTarget) { ins.p.targets[d.insTarget] = !ins.p.targets[d.insTarget]; insChanged(); wsRefill('installer', ['editor', 'targets']); return; }
    if (d.insMain != null) { ins.p.product.mainProgram = '{app}\\' + ins.p.files[+d.insMain].source.split('\\').pop(); insChanged(); wsFill('installer', 'editor'); return; }
    if (d.insRmfile != null) { ins.p.files.splice(+d.insRmfile, 1); insChanged(); wsFill('installer', 'editor'); return; }
    if (d.insAddrow) { var k = d.insAddrow; ins.p[k].push(k === 'path' ? '{app}' : k === 'registry' ? { key: 'Software\\' + ins.p.product.name, name: '', value: '' } : { name: ins.p.product.name, target: '', where: 'startmenu' }); insChanged(); wsFill('installer', 'editor'); return; }
    if (d.insRmrow) { var pr = d.insRmrow.split('.'); ins.p[pr[0]].splice(+pr[1], 1); insChanged(); wsFill('installer', 'editor'); return; }
    if (a === 'insnew') { ins.converted = null; if (DEMO) { ins.p = insDemoProject(); ins.file = ''; ins.dirty = false; render(); insRefresh(); return; } insCall('create', 'My app').then(function (p) { ins.p = p; ins.file = ''; ins.dirty = false; ins.sec = 'product'; render(); insRefresh(); }, function (er) { toast(er.message); }); }
    else if (a === 'insopen') { if (DEMO) { toast('In the app this opens a project.'); return; } API.pickFiles('Open an installer project').then(function (f) { if (!f.length) return; return insCall('open', f[0]).then(function (p) { ins.p = p; ins.file = f[0]; ins.dirty = false; render(); insRefresh(); }); }).catch(function (er) { toast(er.message); }); }
    else if (a === 'inssave') { if (DEMO) { toast('In the app this saves the project.'); return; } (ins.file ? Promise.resolve(ins.file) : insPickSave()).then(function (file) { if (!file) return; return insCall('save', file, ins.p).then(function () { ins.file = file; ins.dirty = false; toast('Saved.'); render(); }); }).catch(function (er) { toast(er.message); }); }
    else if (a === 'insreset') wsReset('installer');
    else if (a === 'insconvert') {
      if (DEMO) { toast('In the app this turns an MSI, NSIS, Squirrel, self-extractor or zip installer into a project.'); return; }
      var srcFile;
      API.pickFiles('An installer to turn into a project').then(function (f) { if (!f.length) return null; srcFile = f[0]; return API.pickFolders('Where to keep its unpacked files'); }).then(function (dirs) {
        if (!dirs || !dirs.length) return;
        ins.busy = true; ins.log = ['▸ Open ' + srcFile.split(/[\\/]/).pop()]; wsFill('installer', 'targets');
        return API.insConvert(srcFile, dirs[0]).then(function (r) { ins.p = r.project; ins.file = ''; ins.dirty = true; ins.sec = 'product'; ins.results = null; ins.converted = r; render(); insRefresh(); toast('Converted from ' + r.kind.toUpperCase() + '. See what was read in the Problems panel.'); });
      }).catch(function (er) { toast(er.message); }).then(function () { ins.busy = false; wsFill('installer', 'targets'); });
    }
    else if (a === 'insbuild') {
      if (DEMO) { toast('In the app this builds every installer type into a folder you choose.'); return; }
      if (ins.problems.length) { toast('Fix the problems first.'); wsFocusPanel('installer', 'problems'); return; }
      API.pickFolders('Where the installers go').then(function (dirs) {
        if (!dirs.length) return;
        ins.busy = true; ins.results = null; ins.log = []; wsFill('installer', 'targets');
        return API.insBuild(ins.p, dirs[0], ins.file).then(function (r) { ins.results = r; ins.tools = null; var n = r.filter(function (x) { return x.ok; }).length; toast(n + ' of ' + r.length + ' installers built.'); narrate('installer', n + ' installers built.', '整好 ' + n + ' 個安裝程式。'); });
      }).catch(function (er) { toast(er.message); }).then(function () { ins.busy = false; wsFill('installer', 'targets'); });
    }
    else if (a === 'insaddfiles') { if (DEMO) { toast('In the app this opens a file picker.'); return; } API.pickFiles('Files to install').then(function (f) { f.forEach(function (x) { ins.p.files.push({ source: x }); }); if (f.length) { insChanged(); wsFill('installer', 'editor'); } }); }
    else if (a === 'insaddfolder') { if (DEMO) { toast('In the app this adds every file in a folder.'); return; } API.pickFolders('A folder to install').then(function (dirs) { return Promise.all(dirs.map(function (dir) { return insCall('addFolder', dir); })); }).then(function (lists) { (lists || []).forEach(function (l) { ins.p.files = ins.p.files.concat(l); }); insChanged(); wsFill('installer', 'editor'); }, function (er) { toast(er.message); }); }
    else if (a === 'inswrite') { if (DEMO) { toast('In the app this writes every script to a folder.'); return; } API.pickFolders('Where to save the scripts').then(function (dirs) { if (!dirs.length) return; return insCall('writeScripts', ins.p, dirs[0], ins.file).then(function (r) { toast(r.written.length + ' scripts saved. Files already there were kept as .previous.'); }); }).catch(function (er) { toast(er.message); }); }
  });
