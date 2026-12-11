  // ---------- Quick pack ----------
  // Drop or pick files and folders: one new VHDX is made beside them, sized
  // automatically, and every file is checked by SHA-256. Express (on by default)
  // starts at once; with it off, the plan is shown first and waits for Pack.
  var qpv = { settings: null, plan: null, items: null, prog: null, result: null, busy: false };
  function qpLoad() {
    if (qpv.settings) return Promise.resolve();
    if (DEMO) { qpv.settings = { express: true, fs: 'NTFS', type: 'expandable' }; return Promise.resolve(); }
    return API.qp('settings').then(function (s) { qpv.settings = s; }, function () { qpv.settings = { express: true, fs: 'NTFS', type: 'expandable' }; });
  }
  var QP_STAGES = { fit: 'Fitting the disk', make: 'Making the disk', copy: 'Copying', verify: 'Checking every file (SHA-256)', detach: 'Detaching', done: 'Done', stopped: 'Stopped' };
  function qpSection() {
    if (!qpv.settings) { qpLoad().then(function () { if (st.active === 'disks') render(); }); }
    var s = qpv.settings || { express: true, fs: 'NTFS', type: 'expandable' };
    var body = '';
    if (qpv.prog && !qpv.prog.final) {
      var g = qpv.prog, verify = g.stage === 'verify';
      var done = verify ? g.bytesDone : g.bytesDone, total = g.bytesTotal || 1, pct = Math.min(100, Math.round(done / total * 100));
      body = '<div class="card" style="padding:14px" role="status" aria-live="polite"><p class="ll">' + esc(QP_STAGES[g.stage] || g.stage) + (g.paused ? ' (paused)' : '') + '</p>' +
        '<span class="pbar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="Quick pack progress"><i style="width:' + pct + '%"></i></span>' +
        '<p class="bs mu">' + fmtSize(done) + ' of ' + fmtSize(g.bytesTotal || 0) + (verify ? ' · ' + (g.filesDone || 0) + ' of ' + (g.filesTotal || 0) + ' files checked' : '') + (g.current ? ' · <span class="mono">' + esc(g.current) + '</span>' : '') + '</p>' +
        '<div class="chipline">' + (g.paused ? '<button class="btn tonal sm" data-act="qpresume">Resume</button>' : '<button class="btn tonal sm" data-act="qppause">Pause</button>') + '<button class="btn text sm" data-act="qpcancel">Cancel</button></div>' +
        '<p class="bs mu">Pause stops the copy where it is; Resume carries on, copying the interrupted file again. Cancel removes only the disk this pack made; your files are never touched.</p></div>';
    } else if (qpv.plan) {
      var p = qpv.plan;
      body = '<div class="card" style="padding:14px"><p class="ll">' + (p.into ? 'Adding to an existing disk' : 'The plan') + '</p><p class="bm mono">' + esc(p.file) + '</p><p class="bs mu">' + p.measured.files + ' files in ' + p.measured.folders + ' folders, ' + fmtSize(p.measured.raw) + ' · a ' + (p.type === 'fixed' ? 'fixed' : 'dynamically expanding') + ' VHDX of ' + fmtSize(p.size) + ', GPT, one ' + esc(p.fs) + ' volume labelled ' + esc(p.label) + '. It grows by itself if the copy runs short.</p>' +
        (p.notes.length ? '<ul class="bs">' + p.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="chipline"><button class="btn fill sm" data-act="qpgo">' + icon('Harddisk', 's') + 'Pack</button><button class="btn text sm" data-act="qpclear">Clear</button></div><p class="bs mu">Making the disk asks once for administrator rights.</p></div>';
    } else if (qpv.result) {
      var r = qpv.result;
      var extra = (r.kept && r.kept.length ? ' · ' + r.kept.length + ' already on the disk, kept' : '') + (r.fitVolume ? ' · volume fitted ' + fmtSize(r.fitVolume.from) + ' → ' + fmtSize(r.fitVolume.to) : '') + (r.fitDisk ? ' · disk ' + esc(r.fitDisk) : '');
      body = '<div class="card" style="padding:14px" role="status"><p class="ll">' + (r.ok ? (r.complete ? 'Packed and checked' : 'Packed, but partial') : r.cancelled ? 'Cancelled' : 'Not packed') + '</p><p class="bm mono">' + esc(r.file) + '</p>' +
        (r.ok ? '<p class="bs mu">' + fmtSize(r.virtualSize || 0) + ' virtual, ' + fmtSize(r.fileBytes || 0) + ' on disk · ' + (r.filesDone || 0) + ' files match their source by SHA-256' + extra + ((r.growth || []).length ? ' · grown ' + r.growth.map(function (x) { return fmtSize(x.from) + ' → ' + fmtSize(x.to); }).join(', ') : '') + '</p>' : '<p class="bs">' + esc(r.error || '') + (r.cancelled || r.removed ? ' The new disk was removed; your files were not touched.' : '') + '</p>') +
        ((r.skipped || []).length ? '<p class="bs">Skipped:</p><ul class="bs">' + r.skipped.slice(0, 20).map(function (x) { return '<li><span class="mono">' + esc(x.path) + '</span>: ' + esc(x.reason) + '</li>'; }).join('') + '</ul>' : '') +
        ((r.mismatched || []).length ? '<p class="bs">Did not match their source: ' + r.mismatched.slice(0, 20).map(esc).join(', ') + '</p>' : '') +
        (r.ok ? '<div class="chipline"><button class="btn tonal sm" data-act="qpshow">Show in its folder</button><button class="btn text sm" data-act="qpattach">Attach it now</button></div>' : '') + '</div>';
    }
    return '<section class="section" id="quickpack" data-k="quickpack"><h2 class="hs">Quick pack</h2><p class="bm mu">Drop files or folders here, or pick them, to make one new VHDX beside them. It is sized for you and every file is checked by SHA-256. Your files are only read; nothing is overwritten.</p>' +
      '<div class="setting"><span class="col grow"><span class="ll">Express</span><span class="bs mu">Start packing as soon as items are dropped. Off: show the plan first.</span></span><button class="sw' + (s.express ? ' on' : '') + '" role="switch" aria-checked="' + !!s.express + '" aria-label="Express" data-qpexpress><i></i></button></div>' +
      '<div class="setting"><span class="ll grow">File system</span>' + seg2('qpfs', s.fs, [['NTFS', 'NTFS'], ['exFAT', 'exFAT'], ['ReFS', 'ReFS']], 'File system') + '</div>' +
      qpSwitch('permissions', 'Copy permissions', 'Also copy who may open each file and folder (NTFS and ReFS).', s.permissions) +
      qpSwitch('fit', 'Fit tightly afterwards', 'Shrink the volume to its contents plus a little room, then compact the file.', s.fit) +
      '<div class="setting"><span class="ll grow">Disk type</span>' + seg2('qptype', s.type, [['expandable', 'Dynamically expanding'], ['fixed', 'Fixed']], 'Disk type') + '</div>' +
      '<div class="drop-help qp-drop" data-drop-for="quickpack" data-kind="pack"><span class="drop-text bs">Drop files and folders to pack</span><span class="drop-msg bs" role="status" aria-live="polite"></span></div>' +
      '<div class="chipline"><button class="btn tonal sm" data-act="qppickfiles">Pick files…</button><button class="btn tonal sm" data-act="qppickfolders">Pick folders…</button></div>' + body + '</section>';
  }
  function qpSwitch(key, title, help, on) { return '<div class="setting"><span class="col grow"><span class="ll">' + title + '</span><span class="bs mu">' + help + '</span></span><button class="sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + !!on + '" aria-label="' + title + '" data-qpsw="' + key + '"><i></i></button></div>'; }
  function qpBegin(items, into) {
    if (!items.length) return;
    if (DEMO) { toast('In the app this makes a VHDX beside the dropped items.'); return; }
    qpv.result = null; qpv.items = items; qpv.into = into || null;
    API.qp('plan', items, into ? { into: into } : {}).then(function (p) {
      qpv.plan = p;
      // Express never applies to adding onto an existing disk: that keeps its review step.
      if (!into && qpv.settings && qpv.settings.express && !p.measured.unreadable.length) qpGo(); else { render(); go('disks:quickpack'); }
    }, function (e) { toast(e.message); });
  }
  function qpGo() {
    var items = qpv.items; qpv.plan = null; qpv.prog = { stage: 'make', bytesDone: 0, bytesTotal: 0 }; render();
    API.qp('start', items, qpv.into ? { into: qpv.into } : {}).then(function (r) { qpv.prog = null; qpv.result = r; render(); narrate('quickpack', r.ok ? 'The pack is ready.' : 'The pack stopped.', r.ok ? '打包好喇。' : '打包停咗。'); },
      function (e) { qpv.prog = null; qpv.result = { ok: false, file: '', error: e.message }; render(); });
  }
  function qpDrop(el, files) {
    if (!files || !files.length) { dropHelperState(el, 'bad', 'Nothing was dropped.'); return; }
    if (DEMO) { dropHelperState(el, 'bad', 'In the app this packs the dropped items.'); return; }
    var paths = Array.prototype.map.call(files, function (f) { return API.pathOf(f); }).filter(Boolean);
    if (paths.length !== files.length) { dropHelperState(el, 'bad', (files.length - paths.length) + ' of the dropped items have no path on this computer. Nothing was started.'); return; }
    dropHelperState(el, 'good', paths.length + ' item' + (paths.length === 1 ? '' : 's') + ' dropped');
    qpBegin(paths);
  }
  function qpProgress(p) { if (p.final) return; qpv.prog = p; if (st.active === 'disks') { var sec = $('#quickpack'); if (sec) sec.outerHTML = qpSection(); } }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act^="qp"], [data-qpfs], [data-qptype], [data-qpexpress], [data-qpsw]'); if (!b) return;
    var a = b.dataset.act;
    if ('qpexpress' in b.dataset) { qpv.settings.express = !qpv.settings.express; if (!DEMO) API.qp('setSettings', { express: qpv.settings.express }); render(); return; }
    if (b.dataset.qpsw) { var k = b.dataset.qpsw, o = {}; qpv.settings[k] = !qpv.settings[k]; o[k] = qpv.settings[k]; if (!DEMO) API.qp('setSettings', o); render(); return; }
    if (b.dataset.qpfs || b.dataset.qptype) { if (b.dataset.qpfs) qpv.settings.fs = b.dataset.qpfs; else qpv.settings.type = b.dataset.qptype; if (!DEMO) API.qp('setSettings', qpv.settings); render(); return; }
    if (a === 'qppickfiles') { if (DEMO) { toast('In the app this opens a file picker.'); return; } API.pickFiles('Files to pack').then(qpBegin); }
    else if (a === 'qppickfolders') { if (DEMO) { toast('In the app this opens a folder picker.'); return; } API.pickFolders('Folders to pack').then(qpBegin); }
    else if (a === 'qpinto') { if (DEMO) { toast('In the app this adds files to the disk.'); return; } var target = b.dataset.qpinto; API.pickFiles('Files to add to ' + target).then(function (f) { if (f.length) qpBegin(f, target); }); }
    else if (a === 'qpgo') qpGo();
    else if (a === 'qpclear') { qpv.plan = null; render(); }
    else if (a === 'qppause' || a === 'qpresume' || a === 'qpcancel') API.qp('control', a.slice(2));
    else if (a === 'qpshow') API.showFile(qpv.result.file);
    else if (a === 'qpattach') vdDialog('attach', qpv.result.file);
  });
