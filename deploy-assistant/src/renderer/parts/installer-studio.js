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
    else if (s === 'files') h = insFilesHtml();
    else if (s === 'shortcuts') h = insRows('shortcuts', ['name'], 'Shortcut name') + '<p class="bs mu">Each shortcut opens the main program from the Start menu.</p>';
    else if (s === 'path') h = insRows('path', null, 'Folder, such as {app}\\bin') + '<p class="bs mu">Each folder is added to PATH once and taken out again on uninstall; the rest of PATH is left as it was.</p>';
    else if (s === 'registry') h = insRows('registry', ['key', 'name', 'value'], 'Key') + '<p class="bs mu">Values are written under the current user for a per-user install, and removed on uninstall.</p>';
    else if (s === 'signing') h = '<div class="note"><span><b>Unsigned</b> is the default. Every installer type builds and installs unsigned; each output says whether it is signed from a real check, never from this setting.</span></div><p class="bs mu">Choosing a certificate is not offered in this version.</p>';
    else if (s === 'targets') h = INS_TARGETS.map(function (t) { return '<div class="setting"><span class="col grow"><span class="ll">' + esc(t[1]) + '</span><span class="bs mu mono">' + esc(t[2]) + '</span></span><button class="sw' + (ins.p.targets[t[0]] ? ' on' : '') + '" role="switch" aria-checked="' + !!ins.p.targets[t[0]] + '" aria-label="Build ' + esc(t[1]) + '" data-ins-target="' + t[0] + '"><i></i></button></div>'; }).join('');
    var title = INS_SECTIONS.reduce(function (a, g) { return a.concat(g[1]); }, []).filter(function (x) { return x[0] === s; })[0][1];
    return '<h2 class="tl" style="margin:0 0 12px">' + esc(title) + '</h2>' + h;
  }
  // Files and folders: add files, a folder, or every file on a virtual disk image; filter the
  // list (with the pattern workbench); and settle two entries that would land on one path.
  function insDest(f) { return ((f.to || '{app}').replace(/[\\/]+$/, '') + '\\' + f.source.split(/[\\/]/).pop()).toLowerCase(); }
  function insClashes() {
    var seen = {}, out = [];
    ins.p.files.forEach(function (f, i) { var k = insDest(f); if (seen[k] != null) out.push({ dest: k, a: seen[k], b: i }); else seen[k] = i; });
    return out;
  }
  function insFileRows() {
    var m = matcher(ins.fq || ''), rows = [];
    if (!m.ok) return '<p class="field-err" role="alert">This pattern does not work: ' + esc(m.error) + '</p>';
    ins.p.files.forEach(function (f, i) {
      if (!m.test(f.source + ' ' + (f.to || '{app}'))) return;
      var main = ins.p.product.mainProgram && ins.p.product.mainProgram.split('\\').pop() === f.source.split(/[\\/]/).pop();
      rows.push('<li><span class="grow mono" style="overflow-wrap:anywhere">' + esc(f.source) + '</span><span class="tag">' + esc(f.to || '{app}') + '</span>' + (main ? '<span class="tag g">Main program</span>' : /\.exe$/i.test(f.source) ? '<button class="btn text sm" data-ins-main="' + i + '">Mark as main</button>' : '') + '<button class="btn text sm" data-ins-rmfile="' + i + '" aria-label="Remove ' + esc(f.source) + '">Remove</button></li>');
    });
    if (!ins.p.files.length) return '<p class="bs mu">No files yet. Add the folder your app was published to, or fill the list from a virtual disk.</p>';
    return '<p class="bs mu" role="status">' + (ins.fq ? rows.length + ' of ' : '') + ins.p.files.length + ' file' + (ins.p.files.length === 1 ? '' : 's') + '</p>' + (rows.length ? '<ul class="ins-list">' + rows.join('') + '</ul>' : '<p class="bm mu">' + L('noMatch') + '</p>');
  }
  function insFilesHtml() {
    var d = ins.disk, clashes = insClashes();
    return '<div class="chipline"><button class="btn tonal sm" data-act="insaddfiles">Add files…</button><button class="btn tonal sm" data-act="insaddfolder">Add a folder…</button><button class="btn tonal sm" data-act="insfilldisk">Fill from a virtual disk…</button></div>' +
      (d ? '<div class="note" role="status" style="margin-top:8px"><span><b>Filled from ' + esc(d.name) + ':</b> ' + d.count + ' file' + (d.count === 1 ? '' : 's') + ', ' + fmtSize(d.bytes) + ', copied into <span class="mono" style="overflow-wrap:anywhere">' + esc(d.stagedTo) + '</span>. The installer reads them there, so the disk can be detached or moved.' + (d.skipped && d.skipped.length ? ' Not copied, listed by name: ' + esc(d.skipped.map(function (x) { return x.path + ' (' + x.reason + ')'; }).join('; ')) + '.' : '') + '</span></div>' : '') +
      clashes.map(function (c) {
        var A = ins.p.files[c.a], B = ins.p.files[c.b];
        return '<div class="note e" role="alert" style="margin-top:8px"><span><b>Two entries go to the same place.</b> <span class="mono">' + esc(c.dest) + '</span> comes from both <span class="mono">' + esc(A.source) + '</span> and <span class="mono">' + esc(B.source) + '</span>. Keep one, or send one to a different folder.</span></div>' +
          '<div class="chipline"><button class="btn tonal sm" data-ins-keep="' + c.a + ':' + c.b + '">Keep ' + esc(A.source.split(/[\\/]/).pop()) + ' from ' + esc(A.source.split(/[\\/]/).slice(-2, -1)[0] || '') + '</button><button class="btn tonal sm" data-ins-keep="' + c.b + ':' + c.a + '">Keep the other</button><button class="btn text sm" data-ins-refolder="' + c.b + '">Change its folder…</button></div>';
      }).join('') +
      '<div style="margin-top:10px">' + findField('insfq', 'Filter files', ins.fq || '') + '</div><div id="ins-filelist">' + insFileRows() + '</div>';
  }
  function insDiskDialog(image, pv) {
    var name = image.split(/[\\/]/).pop(), iso = pv.kind === 'iso';
    dialog('Fill from a virtual disk', (iso
      ? '<p class="bm"><b>' + esc(name) + '</b>' + (pv.label ? ' (' + esc(pv.label) + ')' : '') + ' holds ' + pv.count + ' file' + (pv.count === 1 ? '' : 's') + ' in ' + pv.folders + ' folder' + (pv.folders === 1 ? '' : 's') + ', ' + fmtSize(pv.bytes) + '. It was read on this computer and is not changed.</p>' +
        (pv.sample.length ? '<div class="scrollbox" style="max-height:220px"><ul class="ins-list" aria-label="Files on the disk">' + pv.sample.slice(0, 60).map(function (f) { return '<li><span class="grow mono" style="overflow-wrap:anywhere">' + esc(f.path) + '</span><span class="bs mu">' + fmtSize(f.size) + '</span></li>'; }).join('') + (pv.count > 60 ? '<li class="bs mu">and ' + (pv.count - 60) + ' more</li>' : '') + '</ul></div>' : '') +
        (pv.skipped.length ? '<p class="bs mu">Not copied, listed by name: ' + esc(pv.skipped.map(function (x) { return x.path; }).join('; ')) + '.</p>' : '')
      : '<p class="bm"><b>' + esc(name) + '</b> (' + fmtSize(pv.bytes) + ') is a Windows virtual disk. Windows attaches it read-only for a moment to copy its files, which needs your approval once in Windows\' own prompt, then detaches it. The disk is never written to.</p>' +
        (API.platform && API.platform !== 'win32' ? '<div class="note e" role="alert"><span>This computer is not running Windows, so it cannot attach a VHD or VHDX. An ISO can be read here.</span></div>' : '')) +
      '<label class="fld"><span class="ll">Install them under</span><input class="input mono" id="insdisk-to" value="{app}" autocomplete="off" spellcheck="false"><span class="bs mu">The disk\'s folders are kept below this one.</span></label>' +
      '<p class="bs mu">The files are copied into a new folder inside the staging folder you choose next, so a build still works after the disk is detached or moved. Nothing there is overwritten.</p>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap"><span class="grow"></span><button class="btn text" data-act="dlg-close">' + L('cancel') + '</button><button class="btn fill" id="insdisk-go">Choose the staging folder and copy…</button></div>', { focus: '#insdisk-go' });
    $('#insdisk-go').addEventListener('click', function () {
      var to = ($('#insdisk-to').value || '{app}').trim().replace(/[\\/]+$/, '') || '{app}';
      if (!/^\{[a-z]+\}/.test(to) || /(^|\\)\.\.(\\|$)/.test(to)) { toast('Start the folder with a folder constant, such as {app}.'); return; }
      API.pickFolder('Where to keep the files copied from ' + name).then(function (staging) {
        if (!staging) return;
        closeDialog(); ins.busy = true; toast(iso ? 'Copying the files from ' + name + '…' : 'Windows asks for approval to attach ' + name + '…');
        return insCall('fillFromDisk', image, staging, to).then(function (r) {
          ins.p.files = ins.p.files.concat(r.files);
          if (!ins.p.product.mainProgram) { var exes = r.files.filter(function (f) { return !f.to && /\.exe$/i.test(f.source); }); if (exes.length === 1) ins.p.product.mainProgram = '{app}\\' + exes[0].source.split(/[\\/]/).pop(); }
          ins.disk = { name: name, count: r.count, bytes: r.bytes, stagedTo: r.stagedTo, skipped: r.skipped };
          ins.sec = 'files'; insChanged(); wsRefill('installer', ['sections', 'editor']);
          toast(r.count + ' files copied from ' + name + ' and added.');
        });
      }).catch(function (er) { toast(er.message); }).then(function () { ins.busy = false; });
    });
  }
  // Tokens the person pastes (GitHub, Fly.io). The page gives one to the main process and can
  // only ask whether one is held; it never reads one back.
  var credState = null;
  function credLoad(cb) { if (DEMO || !API.credStatus) return; API.credStatus().then(function (s) { credState = s; if (cb) cb(); }, function () {}); }
  function credHeld(kind) { return !!(credState && credState[kind] && credState[kind].held); }
  function credBlock(kind, label, help) {
    if (DEMO) return '';
    var c = credState && credState[kind];
    if (c && c.held) return '<div class="setting"><span class="col grow"><span class="ll">' + esc(label) + '</span><span class="bs mu">' + (c.remembered ? 'Remembered on this computer, encrypted by the system.' : 'Held for this session only.') + ' It is never shown again.</span></span><button class="btn text sm" data-cred-forget="' + kind + '">Forget it</button></div>';
    return '<div class="fld"><label class="ll" for="cred-' + kind + '">' + esc(label) + '</label><input class="field mono" type="password" id="cred-' + kind + '" autocomplete="off" spellcheck="false"><span class="bs mu">' + esc(help) + '</span>' +
      '<label class="row bs" style="gap:8px;min-height:48px"><input type="checkbox" id="cred-' + kind + '-keep" style="width:20px;height:20px"> Remember it on this computer, encrypted by the system</label><div class="chipline"><button class="btn tonal sm" data-cred-save="' + kind + '">Use this token</button></div></div>';
  }
  function credRefill() { wsFill('installer', 'remote'); wsFill('webapp', 'deploy'); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-cred-save], [data-cred-forget]'); if (!b) return;
    if (b.dataset.credForget) { API.credForget(b.dataset.credForget).then(function (s) { credState = s; credRefill(); toast('Forgotten.'); }, function (er) { toast(er.message); }); return; }
    var k = b.dataset.credSave, inp = $('#cred-' + k), keep = $('#cred-' + k + '-keep');
    if (!inp || !inp.value.trim()) { toast('Paste the token first.'); return; }
    API.credSet(k, inp.value.trim(), !!(keep && keep.checked)).then(function (s) { inp.value = ''; credState = s; credRefill(); toast(s[k].remembered ? 'Token kept, encrypted, on this computer.' : 'Token held for this session.'); }, function (er) { inp.value = ''; toast(er.message); });
  });
  // Remote builds on GitHub Actions: write the scripts and workflow into the repository folder,
  // the person commits and pushes them, then a build starts with their token and is followed here.
  var insR = (function () { try { return Object.assign({ repo: '', ref: 'main', run: null, artifacts: null, got: {}, ack: false }, JSON.parse(localStorage.getItem('ins.remote') || '{}'), { run: null, artifacts: null, got: {}, ack: false }); } catch (e) { return { repo: '', ref: 'main', run: null, artifacts: null, got: {}, ack: false }; } })();
  function insRSave() { try { localStorage.setItem('ins.remote', JSON.stringify({ repo: insR.repo, ref: insR.ref })); } catch (e) { /* storage may be unavailable */ } }
  var INS_REMOTE = ['inno', 'nsis', 'wix', 'zip'];
  function insPanelRemote() {
    if (!ins.p) return '';
    if (DEMO) return '<p class="bs mu">In the app, Inno Setup, NSIS, WiX and the portable zip can also be built on GitHub Actions in your own repository, with your own token.</p>';
    if (credState == null) { credState = {}; credLoad(function () { wsFill('installer', 'remote'); }); }
    var on = INS_REMOTE.filter(function (t) { return ins.p.targets[t]; }), run = insR.run;
    var jobs = run ? run.jobs.map(function (j) {
      var st = j.status !== 'completed' ? (j.status === 'in_progress' ? ['p', 'Building'] : ['', 'Waiting']) : j.conclusion === 'success' ? ['g', 'Built'] : ['e', j.conclusion === 'cancelled' ? 'Cancelled' : 'Failed'];
      return '<li><span class="grow">' + esc(j.name) + (j.failedSteps.length ? '<span class="bs" style="color:var(--err)"> · stopped at ' + esc(j.failedSteps.join(', ')) + '</span>' : '') + '</span><span class="tag ' + st[0] + '">' + st[1] + '</span></li>';
    }).join('') : '';
    return '<p class="bs mu">Inno Setup, NSIS, WiX and the portable zip can build on GitHub Actions in your own repository. Remote builds keep going if you close this app.</p>' +
      '<div class="ins-grid"><label class="fld"><span class="ll">Repository</span><input class="field mono" id="insr-repo" value="' + esc(insR.repo) + '" placeholder="you/weather-board" autocomplete="off" spellcheck="false"></label><label class="fld"><span class="ll">Branch</span><input class="field mono" id="insr-ref" value="' + esc(insR.ref) + '" autocomplete="off" spellcheck="false"></label></div>' +
      credBlock('github', 'GitHub token', 'A fine-grained token for this repository with Actions: read and write. It goes to GitHub only.') +
      '<p class="ll" style="margin:12px 0 4px">1. Put the build into the repository</p><p class="bs mu">Writes the scripts into installer-studio/ and the workflow into .github/workflows/installer-studio.yml of the folder you choose. Every file must be inside that repository. Nothing is committed or pushed from here: commit and push them yourself.</p>' +
      '<div class="chipline"><button class="btn tonal sm" data-act="insrwrite">Write into the repository folder…</button></div>' +
      '<p class="ll" style="margin:12px 0 4px">2. Start the build</p>' +
      '<div class="note"><span><b>GitHub Actions minutes.</b> Builds in a public repository are free. In a private one, each minute on a Windows runner counts twice against your account\'s monthly allowance, and GitHub bills minutes beyond it if your account allows spending.</span></div>' +
      '<label class="row bs" style="gap:8px;min-height:48px"><input type="checkbox" id="insr-ack"' + (insR.ack ? ' checked' : '') + ' style="width:20px;height:20px"> I understand this build uses my GitHub Actions minutes</label>' +
      '<div class="chipline"><button class="btn fill sm" data-act="insrstart"' + (!on.length || !credHeld('github') || insR.busy ? ' disabled' : '') + '>' + (insR.busy ? 'Starting…' : 'Start on GitHub: ' + (on.length ? on.join(', ') : 'nothing on')) + '</button></div>' +
      (on.length ? '' : '<p class="bs mu">Turn on Inno Setup, NSIS, WiX or the portable zip under Installer types.</p>') +
      (run ? '<p class="ll" style="margin:12px 0 4px">Run ' + esc(String(run.id)) + ': ' + esc(run.status === 'completed' ? (run.conclusion === 'success' ? 'finished' : 'finished, ' + run.conclusion) : run.status.replace('_', ' ')) + '</p><ul class="ins-list" aria-live="polite">' + (jobs || '<li class="bs mu">Waiting for GitHub to start the jobs…</li>') + '</ul>' +
        (/^https:\/\/github\.com\//.test(run.url || '') ? '<p class="bs"><a href="' + esc(run.url) + '" target="_blank" rel="noopener">Open the run on GitHub</a></p>' : '') : '') +
      (insR.artifacts ? '<p class="ll" style="margin:12px 0 4px">Outputs</p><ul class="ins-list">' + (insR.artifacts.length ? insR.artifacts.map(function (a) { var g = insR.got[a.id]; return '<li><span class="grow mono">' + esc(a.name) + '</span><span class="bs mu">' + fmtSize(a.size) + '</span>' + (g ? '<span class="bs mono" title="SHA-256">SHA-256 ' + esc(g.sha256.slice(0, 12)) + '…</span><button class="btn text sm" data-insr-show="' + esc(a.id) + '">Show</button>' : a.expired ? '<span class="tag">Expired</span>' : '<button class="btn text sm" data-insr-get="' + esc(a.id) + '">Download and check</button>') + '</li>'; }).join('') : '<li class="bs mu">The run made no outputs.</li>') + '</ul>' : '');
  }
  function insRFollow(id) {
    if (!insR.run || insR.run.id !== id) return;
    API.insRemoteRun(insR.repo, id).then(function (r) {
      if (!insR.run || insR.run.id !== id) return;
      insR.run = r; wsFill('installer', 'remote');
      if (r.status === 'completed') { toast('The remote build finished: ' + r.conclusion + '.'); API.insRemoteArtifacts(insR.repo, id).then(function (a) { insR.artifacts = a; wsFill('installer', 'remote'); }, function (er) { toast(er.message); }); }
      else setTimeout(function () { insRFollow(id); }, 10000);
    }, function (er) { toast(er.message); setTimeout(function () { insRFollow(id); }, 30000); });
  }
  document.addEventListener('input', function (e) {
    if (e.target.id === 'insfq') { ins.fq = e.target.value; var l = $('#ins-filelist'); if (l) l.innerHTML = insFileRows(); }
    if (e.target.id === 'insr-repo') { insR.repo = e.target.value.trim(); insRSave(); }
    if (e.target.id === 'insr-ref') { insR.ref = e.target.value.trim(); insRSave(); }
  });
  document.addEventListener('change', function (e) { if (e.target.id === 'insr-ack') insR.ack = e.target.checked; });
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
      '<div class="chipline" style="margin-top:10px"><button class="btn fill sm" data-act="insbuild"' + (ins.busy ? ' disabled' : '') + '>' + (ins.busy ? 'Building…' : 'Build every type…') + '</button><button class="btn tonal sm" data-act="insremote">Remote builds</button></div>' +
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
      problems: { title: 'Problems', html: insPanelProblems },
      remote: { title: 'Remote builds', html: insPanelRemote }
    },
    layout: function (api) {
      wsAdd(api, 'installer', 'editor');
      wsAdd(api, 'installer', 'sections', { referencePanel: 'editor', direction: 'left' });
      wsAdd(api, 'installer', 'targets', { referencePanel: 'editor', direction: 'right' });
      wsAdd(api, 'installer', 'scripts', { referencePanel: 'editor', direction: 'within' });
      wsAdd(api, 'installer', 'problems', { referencePanel: 'editor', direction: 'below' });
      wsAdd(api, 'installer', 'remote', { referencePanel: 'targets', direction: 'within' });
      var tg = api.getPanel('targets'); if (tg) tg.api.setActive();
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
    var b = e.target.closest && e.target.closest('[data-act^="ins"], [data-ins-sec], [data-ins-target], [data-ins-show], [data-ins-main], [data-ins-rmfile], [data-ins-addrow], [data-ins-rmrow], [data-insscope], [data-insshow], [data-ins-test], [data-ins-keep], [data-ins-refolder], [data-insr-get], [data-insr-show]'); if (!b) return;
    var a = b.dataset.act, d = b.dataset;
    if (d.insTest) {
      var res = (ins.results || []).filter(function (x) { return x.target === d.insTest; })[0]; if (!res) return;
      ins.busy = true; ins.log.push('▸ Install test: ' + d.insTest); wsFill('installer', 'targets');
      API.insTest(d.insTest, res.file, ins.p).then(function (r) { res.test = r; toast(r.ok ? 'Install test passed.' : 'Install test failed; see Installer types.'); }, function (er) { toast(er.message); }).then(function () { ins.busy = false; wsFill('installer', 'targets'); });
      return;
    }
    if (d.insKeep) { var kp = d.insKeep.split(':'); var gone = ins.p.files[+kp[1]]; ins.p.files.splice(+kp[1], 1); insChanged(); wsFill('installer', 'editor'); toast('Removed ' + gone.source + ' from the list.'); return; }
    if (d.insRefolder != null) {
      var rf = ins.p.files[+d.insRefolder]; if (!rf) return;
      dialog('Change its folder', '<p class="bm mono" style="overflow-wrap:anywhere">' + esc(rf.source) + '</p><label class="fld"><span class="ll">Install it under</span><input class="input mono" id="insrf-to" value="' + esc(rf.to || '{app}') + '" autocomplete="off" spellcheck="false"></label><div class="row" style="gap:8px"><span class="grow"></span><button class="btn text" data-act="dlg-close">' + L('cancel') + '</button><button class="btn fill" id="insrf-ok">Change</button></div>', { focus: '#insrf-to' });
      $('#insrf-ok').addEventListener('click', function () { var v = $('#insrf-to').value.trim().replace(/[\\/]+$/, ''); if (!/^\{[a-z]+\}/.test(v) || /(^|\\)\.\.(\\|$)/.test(v)) { toast('Start the folder with a folder constant, such as {app}.'); return; } if (v === '{app}') delete rf.to; else rf.to = v; closeDialog(); insChanged(); wsFill('installer', 'editor'); });
      return;
    }
    if (d.insrGet) {
      API.pickFolder('Where the installers from GitHub go').then(function (dir) { if (!dir) return; return API.insRemoteDownload(insR.repo, +d.insrGet, dir).then(function (r) { insR.got[d.insrGet] = r; wsFill('installer', 'remote'); toast('Downloaded ' + r.file.split(/[\\/]/).pop() + ', ' + fmtSize(r.size) + ', SHA-256 ' + r.sha256.slice(0, 12) + '…'); }); }).catch(function (er) { toast(er.message); });
      return;
    }
    if (d.insrShow) { var gf = insR.got[d.insrShow]; if (gf) API.showFile(gf.file).catch(function (er) { toast(er.message); }); return; }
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
    else if (a === 'insremote') wsFocusPanel('installer', 'remote');
    else if (a === 'insfilldisk') {
      if (DEMO) { toast('In the app this reads an ISO, or has Windows attach a VHD or VHDX read-only, copies its files into a staging folder and adds them.'); return; }
      API.pickFiles('A virtual disk image to fill the list from', ['iso', 'vhd', 'vhdx']).then(function (f) { if (!f.length) return; return insCall('diskPreview', f[0]).then(function (pv) { insDiskDialog(f[0], pv); }); }).catch(function (er) { toast(er.message); });
    }
    else if (a === 'insrwrite') {
      API.pickFolder('The local folder of the GitHub repository').then(function (dir) { if (!dir) return; return API.insRemoteWrite(ins.p, dir, ins.file).then(function (r) { toast(r.written.length + ' files written for ' + r.targets.join(', ') + '. Commit and push them, then start the build.'); }); }).catch(function (er) { toast(er.message); });
    }
    else if (a === 'insrstart') {
      if (!($('#insr-ack') || {}).checked) { toast('Tick that you understand the build uses your GitHub Actions minutes.'); return; }
      insR.busy = true; insR.run = null; insR.artifacts = null; insR.got = {}; wsFill('installer', 'remote');
      API.insRemoteStart({ repo: insR.repo, ref: insR.ref, targets: INS_REMOTE.filter(function (t) { return ins.p.targets[t]; }) }).then(function (r) { insR.run = r; toast('The build started on GitHub.'); setTimeout(function () { insRFollow(r.id); }, 5000); }, function (er) { toast(er.message); })
        .then(function () { insR.busy = false; wsFill('installer', 'remote'); });
    }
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
