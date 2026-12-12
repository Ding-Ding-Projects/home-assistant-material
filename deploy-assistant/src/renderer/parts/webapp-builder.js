  // ---------- Web app builder ----------
  // Pages of parts, design tokens and data tables in one project file (.webapp.json). The
  // canvas shows the real page; the deploy builds one container image and runs it in
  // Docker here, each deploy a numbered version that can be rolled back.
  var wab = { history: null, hostId: '', repo: '', base: null, baseLabel: '', against: 0, previews: null, recent: null, apps: null, p: null, file: '', page: 'home', sel: '', undo: [], redo: [], problems: [], canvas: null, width: 'wide', docker: null, versions: null, steps: [], log: [], busy: false, result: null };
  var WAB_PARTS = [['Layout', [['section', 'Section'], ['columns', 'Columns'], ['nav', 'Navigation']]], ['Content', [['heading', 'Heading'], ['text', 'Text'], ['image', 'Image'], ['button', 'Button']]], ['Data', [['cardlist', 'Card list'], ['table', 'Table'], ['form', 'Form']]]];
  var WAB_LABEL = {}; WAB_PARTS.forEach(function (g) { g[1].forEach(function (x) { WAB_LABEL[x[0]] = x[1]; }); });
  var WAB_WIDTHS = [['wide', 'Wide', '100%'], ['tablet', 'Tablet', '834px'], ['phone', 'Phone', '390px']];
  // In the app the calls go to the file side; on the project page the same core runs here.
  var WAB_PAGE = DEMO || !API.wab;
  function wabCall(fn) {
    var a = [].slice.call(arguments, 1);
    if (!WAB_PAGE) return API.wab.apply(null, [fn].concat(a));
    var core = window.WebappCore;
    if (!core || ['open', 'save', 'writeBuild'].indexOf(fn) >= 0) return Promise.reject(new Error('That needs the app.'));
    try { return Promise.resolve(JSON.parse(JSON.stringify(core.host[fn].apply(null, a)))); } catch (e) { return Promise.reject(e); }
  }
  function wabDownload(name, data, type) {
    var url = URL.createObjectURL(new Blob([data], { type: type })), link = document.createElement('a');
    link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function wabPickFile() {
    return new Promise(function (resolve) {
      var i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.webapp.json,application/json';
      i.addEventListener('change', function () { var f = i.files && i.files[0]; if (!f) return resolve(null); f.text().then(function (t) { resolve({ name: f.name, text: t }); }); });
      i.click();
    });
  }
  function wabNode(id, n) { n = n || (wab.p && (wab.p.pages.filter(function (x) { return x.id === wab.page; })[0] || wab.p.pages[0]).root); if (!n) return null; if (n.id === id) return n; for (var i = 0; n.children && i < n.children.length; i++) { var f = wabNode(id, n.children[i]); if (f) return f; } return null; }
  function wabParent(id, n) { n = n || (wab.p.pages.filter(function (x) { return x.id === wab.page; })[0] || wab.p.pages[0]).root; for (var i = 0; n.children && i < n.children.length; i++) { if (n.children[i].id === id) return { node: n, index: i }; var f = wabParent(id, n.children[i]); if (f) return f; } return null; }
  // Every change goes through here: the old project is kept for undo, then the canvas and checks refresh.
  function wabApply(promise, keepSel) {
    var before = wab.p;
    return promise.then(function (p) { wab.undo.push(before); if (wab.undo.length > 200) wab.undo.shift(); wab.redo = []; wab.p = p; if (!keepSel && wab.sel && !wabNode(wab.sel)) wab.sel = ''; wab.dirty = true; wabRefresh(); }, function (e) { toast(e.message); });
  }
  function wabRefresh() {
    if (!wab.p) return;
    wab.previews = null; wab.changes = null;
    Promise.all([wabCall('canvas', wab.p, wab.page, wab.sel), wabCall('validate', wab.p)]).then(function (r) { wab.canvas = r[0]; wab.problems = r[1]; wsRefill('webapp', ['add', 'canvas', 'inspector', 'data', 'preview', 'compare']); }, function (e) { toast(e.message); });
  }
  function wabPanelAdd() {
    if (!wab.p) return '<p class="bs mu">Open or start a project.</p>';
    var page = wab.p.pages.filter(function (x) { return x.id === wab.page; })[0] || wab.p.pages[0];
    function layer(n, depth) { return '<li><button class="ins-sec' + (wab.sel === n.id ? ' on' : '') + '" style="padding-left:' + (12 + depth * 16) + 'px" data-wab-sel="' + esc(n.id) + '">' + esc(WAB_LABEL[n.type] || n.type) + (n.props.text ? '<span class="bs mu" style="margin-left:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(String(n.props.text).slice(0, 30)) + '</span>' : '') + '</button></li>' + (n.children || []).map(function (c) { return layer(c, depth + 1); }).join(''); }
    return '<p class="bs mu">Drag a part onto the canvas, or select a part and press Add to put the new one after it.</p>' +
      WAB_PARTS.map(function (g) { return '<p class="ll" style="margin:10px 0 6px">' + esc(g[0]) + '</p><div class="wab-pal">' + g[1].map(function (x) { return '<button class="wab-pi" draggable="true" data-wab-add="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>'; }).join('') +
      '<p class="ll" style="margin:14px 0 6px">Layers</p><ul class="ins-list" style="gap:2px" aria-label="Layers">' + layer(page.root, 0) + '</ul>';
  }
  function wabPanelCanvas() {
    if (!wab.p) return wabStart();
    var w = WAB_WIDTHS.filter(function (x) { return x[0] === wab.width; })[0];
    return '<div class="chipline">' + seg2('wabpage', wab.page, wab.p.pages.map(function (x) { return [x.id, x.title]; }), 'Page') + '<button class="btn text sm" data-act="wabaddpage">Add a page</button><span class="grow"></span>' + seg2('wabwidth', wab.width, WAB_WIDTHS.map(function (x) { return [x[0], x[1]]; }), 'Canvas width') + '</div>' +
      (wab.canvas ? '<style>' + wab.canvas.css + '</style><div class="wab-stage"><div class="wb-canvas" style="width:' + w[2] + '" data-wab-canvas>' + wab.canvas.html + '</div></div>' : '<p class="bs mu" role="status">Drawing the page…</p>');
  }
  function wabStart() {
    if (wab.apps == null && !WAB_PAGE) { wab.apps = []; API.wabApps().then(function (r) { wab.apps = r; wsFill('webapp', 'canvas'); }, function () {}); }
    var recent = WAB_PAGE ? [] : wabRecent();
    return '<div class="col" style="gap:12px;max-width:720px"><h2 class="hs">Start a web app</h2><p class="bm mu">Pages of parts, colours and data tables in one project file. Deploy builds one container image and runs it in Docker on this computer.</p><div class="chipline"><button class="btn fill sm" data-act="wabnew">New web app</button><button class="btn tonal sm" data-act="wabopen">Open a project…</button><button class="btn tonal sm" data-act="wabimport">Import HTML…</button></div>' +
      (recent.length ? '<p class="ll">Recent projects</p><ul class="ins-list">' + recent.map(function (r) { return '<li><b>' + esc(r.name) + '</b><span class="bs mu mono grow" style="overflow-wrap:anywhere">' + esc(r.file) + '</span><button class="btn text sm" data-wab-recent="' + esc(r.file) + '">Open</button></li>'; }).join('') + '</ul>' : '') +
      ((wab.apps || []).length ? '<p class="ll">Deployed from this computer</p><ul class="ins-list">' + wab.apps.map(function (a) { return '<li><b>' + esc(a.slug) + '</b><span class="tag ' + (a.live ? 'g' : '') + '">' + (a.live ? 'Version ' + a.live + ' live' : 'Stopped') + '</span><span class="bs mu grow">' + a.versions + ' version' + (a.versions === 1 ? '' : 's') + (a.live ? ' · http://localhost:' + a.port : '') + '</span><button class="btn text sm" data-wab-app="' + esc(a.slug) + '">Open its project</button></li>'; }).join('') + '</ul>' : '') + '</div>';
  }
  function wabPropField(n, k, v) {
    var id = 'wabp-' + k, opts = null;
    if (k === 'background') opts = [['surface', 'Surface'], ['container', 'Container'], ['primary', 'Primary']];
    if (k === 'table') opts = [['', 'Choose a table']].concat(wab.p.tables.map(function (t) { return [t.name, t.name]; }));
    if (['title', 'subtitle', 'image'].indexOf(k) >= 0 && ['cardlist'].indexOf(n.type) >= 0) { var t = wab.p.tables.filter(function (x) { return x.name === n.props.table; })[0]; opts = [['', 'Nothing']].concat((t ? t.fields : []).map(function (f) { return [f.name, f.name]; })); }
    if (k === 'links') return '<label class="fld"><span class="ll">Links</span><input id="' + id + '" class="field" data-wab-links value="' + esc((v || []).map(function (l) { return l.text + ' = ' + l.href; }).join('; ')) + '"><span class="bs mu">Text = address; separated by semicolons.</span></label>';
    if (opts) return '<label class="fld"><span class="ll">' + esc(k) + '</span><select id="' + id + '" class="select field" data-wab-prop="' + esc(k) + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(v) === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
    var num = typeof v === 'number';
    return '<label class="fld"><span class="ll">' + esc(k) + '</span><input id="' + id + '" class="field" data-wab-prop="' + esc(k) + '"' + (num ? ' type="number" data-num' : '') + ' value="' + esc(v == null ? '' : v) + '"></label>';
  }
  function wabPanelInspector() {
    if (!wab.p) return '';
    var n = wab.sel && wabNode(wab.sel);
    var probs = wab.problems.length ? '<p class="ll" style="margin-top:14px">Problems</p><ul class="ins-list" role="status">' + wab.problems.map(function (x) { return '<li><span class="grow">' + esc(x.text) + '</span>' + (/^n[0-9a-f]{10}$/.test(x.where) ? '<button class="btn text sm" data-wab-sel="' + esc(x.where) + '">Show</button>' : '') + '</li>'; }).join('') + '</ul>' : '<p class="bs" role="status" style="margin-top:14px">No problems found.</p>';
    if (!n) {
      var t = wab.p.tokens;
      var rep = wab.importReport ? '<div class="note" role="status" style="margin-bottom:12px"><span><b>Imported ' + esc(wab.importReport.name) + '</b> as a new page: ' + esc(Object.keys(wab.importReport.read).map(function (k) { return wab.importReport.read[k] + ' ' + k; }).join(', ') || 'nothing') + '.' + (wab.importReport.skipped.length ? ' Not imported, listed by name: ' + esc(wab.importReport.skipped.join('; ')) + '.' : '') + ' Nothing from the page was run.</span></div>' : '';
      return rep + '<h2 class="tl" style="margin:0 0 10px">' + esc(wab.p.name) + '</h2><p class="bs mu">Select a part on the canvas or in Layers to change it. These colours are used on every page.</p><div class="ins-grid">' +
        ['primary', 'onPrimary', 'surface', 'onSurface', 'container'].map(function (k) { return '<label class="fld"><span class="ll">' + esc(k) + '</span><input class="field mono" data-wab-token="' + k + '" value="' + esc(t[k]) + '"></label>'; }).join('') +
        '<label class="fld"><span class="ll">Corner radius</span><input class="field" type="number" min="0" max="48" data-wab-token="radius" value="' + esc(t.radius) + '"></label></div>' + probs;
    }
    return '<h2 class="tl" style="margin:0 0 10px">' + esc(WAB_LABEL[n.type] || n.type) + '</h2><div class="ins-grid">' + Object.keys(n.props).map(function (k) { return wabPropField(n, k, n.props[k]); }).join('') + '</div>' +
      '<div class="chipline" style="margin-top:12px"><button class="btn tonal sm" data-act="wabup">Move up</button><button class="btn tonal sm" data-act="wabdown">Move down</button><button class="btn text sm" data-act="wabdeselect">Done</button><button class="btn text sm" data-act="wabdelete">Remove</button></div>' + probs;
  }
  function wabPanelData() {
    if (!wab.p) return '';
    return '<p class="bs mu">Tables hold what lists, tables and forms show. The deployed app keeps them in its data volume; the rows here are where they start.</p>' +
      wab.p.tables.map(function (t, ti) {
        return '<div class="card" style="padding:12px;margin:8px 0"><p class="ll mono">' + esc(t.name) + '</p><ul class="ins-list">' + t.fields.map(function (f, fi) { return '<li><input class="field" aria-label="Field name" data-wab-field="' + ti + '.' + fi + '" value="' + esc(f.name) + '">' + seg2('wabftype', ti + '.' + fi + '.' + f.type, [['text', 'Text'], ['number', 'Number'], ['image', 'Image'], ['date', 'Date'], ['yesno', 'Yes or no']].map(function (o) { return [ti + '.' + fi + '.' + o[0], o[1]]; }), 'Type of ' + f.name) + '<button class="btn text sm" data-wab-rmfield="' + ti + '.' + fi + '">Remove</button></li>'; }).join('') + '</ul><div class="chipline"><button class="btn tonal sm" data-wab-addfield="' + ti + '">Add a field</button><span class="bs mu">' + (t.rows || []).length + ' starting rows</span></div></div>';
      }).join('') + '<div class="chipline"><input class="field" id="wab-newtable" aria-label="New table name" placeholder="table_name"><button class="btn tonal sm" data-act="wabaddtable">Add a table</button></div>';
  }
  function wabPanelDeploy() {
    if (!wab.p) return '';
    if (WAB_PAGE) return '<div class="note"><span><b>Deploying needs Deploy Assistant</b> on a computer with Docker. Here you can download the build (pages, server, Dockerfile and compose.yaml) and run it anywhere Docker runs, or save the project and open it in Deploy Assistant.</span></div><div class="chipline" style="margin-top:10px"><button class="btn fill sm" data-act="wabwrite">Download the build</button><button class="btn tonal sm" data-act="wabsave">Download the project</button></div>';
    var targets = [['', 'This computer']].concat((D.hosts || []).map(function (h) { return [h.id, h.name + ' (SSH)']; })).concat([['fly', 'Fly.io (costs money)']]);
    if (wab.hostId === 'fly') return '<div class="chipline"><span class="ll">Deploy to</span>' + seg2('wabtarget', wab.hostId, targets, 'Deploy to') + '</div>' + wabFlyPanel();
    if (wab.docker == null && !DEMO) { wab.docker = ''; API.wabDocker().then(function (v) { wab.docker = v; wsFill('webapp', 'deploy'); }, function (e) { wab.docker = { error: e.message }; wsFill('webapp', 'deploy'); }); }
    if (wab.versions == null && !DEMO) { wab.versions = { live: 0, versions: [] }; API.wabVersions(wab.p.slug, wab.hostId).then(function (r) { wab.versions = r; wsFill('webapp', 'deploy'); }, function () {}); }
    var dk = wab.docker, host = wab.hostId && (D.hosts || []).filter(function (h) { return h.id === wab.hostId; })[0], ready = host ? true : typeof dk === 'string' && dk;
    return '<div class="chipline"><span class="ll">Deploy to</span>' + seg2('wabtarget', wab.hostId, targets, 'Deploy to') + '</div>' +
      (host ? '<div class="setting"><span class="col grow"><span class="ll">' + esc(host.name) + '</span><span class="bs mu">' + esc(host.user + '@' + host.address) + ' · the build files are copied there and Docker builds and runs it · http://' + esc(host.address) + ':' + wab.p.deploy.port + ' on that network. The host\'s key must be approved in SSH hosts.</span></span></div>' :
      '<div class="setting"><span class="col grow"><span class="ll">This computer (Docker)</span><span class="bs mu">' + (DEMO ? 'In the app this shows the Docker version found.' : ready ? 'Docker ' + esc(dk) + ' is running · http://localhost:' + wab.p.deploy.port : dk && dk.error ? esc(dk.error) + ' Start Docker Desktop, then check again.' : 'Looking for Docker…') + '</span></span>' + (dk && dk.error ? '<button class="btn text sm" data-act="wabdockeragain">Check again</button>' : '') + '</div>') +
      ((D.hosts || []).length ? '' : '<p class="bs mu">Add an SSH host in SSH hosts to deploy to a server.</p>') +
      '<div class="chipline"><button class="btn fill sm" data-act="wabdeploy"' + (wab.busy || !ready ? ' disabled' : '') + '>' + (wab.busy ? 'Deploying…' : 'Deploy version ' + (((wab.versions && wab.versions.versions) || []).reduce(function (m, v) { return Math.max(m, v.n); }, 0) + 1)) + '</button><button class="btn tonal sm" data-act="wabwrite">Save the build to a folder…</button></div>' +
      '<p class="bs mu">The build has the pages, a Dockerfile and compose.yaml, so it also runs anywhere Docker does. A version built here can also be pushed to a container registry. Fly.io is offered too, as a target that costs money: it shows the cost and asks you to confirm it first.</p>' +
      wabRunHtml('Docker output') +
      (wab.versions && wab.versions.versions.length ? '<p class="ll" style="margin-top:12px">Versions</p><ul class="ins-list">' + wab.versions.versions.slice().reverse().map(function (v) { return '<li><b>Version ' + v.n + '</b><span class="tag ' + (v.state === 'live' ? 'g' : v.state === 'failed' ? 'e' : '') + '">' + esc({ live: 'Live', kept: 'Kept', failed: 'Failed', building: 'Stopped while building' }[v.state] || v.state) + '</span><span class="bs mu grow">' + esc(new Date(v.at).toLocaleString()) + '</span>' + (v.state === 'kept' ? '<button class="btn text sm" data-wab-rollback="' + v.n + '">Restore</button>' : v.state === 'live' ? '<button class="btn text sm" data-act="wabstop">Stop</button>' : '') + (!wab.hostId && (v.state === 'kept' || v.state === 'live') ? '<button class="btn text sm" data-wab-push="' + v.n + '">Push…</button>' : '') + '</li>'; }).join('') + '</ul>' +
        (!wab.hostId ? '<label class="fld" style="margin-top:8px"><span class="ll">Registry image name, for Push</span><input class="field mono" id="wab-repo" placeholder="ghcr.io/you/' + esc(wab.p.slug) + '" value="' + esc(wab.repo) + '"><span class="bs mu">Uses this computer\'s docker login for that registry; nothing is signed in from here.</span></label>' : '') : '');
  }
  // The steps, result and output of the deploy running or last run, for any target.
  function wabRunHtml(outputTitle) {
    return (wab.steps.length ? '<ol class="ins-list" aria-live="polite">' + wab.steps.map(function (s, i) { var last = i === wab.steps.length - 1; return '<li>' + (last && wab.busy ? '<span class="tag p">Now</span>' : '<span class="tag g">Done</span>') + esc(s.t) + '</li>'; }).join('') + '</ol>' : '') +
      (wab.result ? (wab.result.state === 'live' ? '<div class="note g" role="status"><span><b>Version ' + wab.result.version + ' is live</b> at <span class="mono">' + esc(wab.result.url) + '</span>.</span></div>' : '<div class="note e" role="alert"><span><b>Not deployed.</b> ' + esc(wab.result.error || '') + '</span></div>' + (wab.result.logTail ? '<pre class="logbox mono">' + esc(wab.result.logTail) + '</pre>' : '')) : '') +
      (wab.log.length ? '<details><summary class="ll">' + esc(outputTitle) + '</summary><pre class="logbox mono" style="max-height:200px">' + esc(wab.log.slice(-200).join('\n')) + '</pre></details>' : '');
  }
  // Fly.io: a target that costs money. Nothing billable runs until the person has seen the cost
  // and ticked that they understand; the main process checks the one-time confirmation again.
  var fly = { app: '', region: '', estimate: null, quote: null, versions: null, cred: null, tool: null };
  function wabFlyMoney(n) { return '$' + Number(n).toFixed(2); }
  function wabFlyPanel() {
    if (DEMO) return '<div class="note"><span><b>Fly.io costs money.</b> In the app this shows the monthly estimate, asks you to confirm it, then deploys with your own Fly.io token.</span></div>';
    if (!fly.app) fly.app = wab.p.slug;
    if (fly.estimate == null) { fly.estimate = {}; API.wabPaidEstimate('fly').then(function (e) { fly.estimate = e; wsFill('webapp', 'deploy'); }, function () {}); }
    if (fly.cred == null) { fly.cred = {}; credLoad(function () { wsFill('webapp', 'deploy'); }); }
    if (fly.tool == null) { fly.tool = ''; API.wabPaidCheck('fly').then(function (v) { fly.tool = v; wsFill('webapp', 'deploy'); }, function (e) { fly.tool = { error: e.message }; wsFill('webapp', 'deploy'); }); }
    if (fly.versions == null && fly.app) { fly.versions = { live: 0, versions: [] }; API.wabPaidVersions('fly', wab.p.slug, fly.app).then(function (r) { fly.versions = r; wsFill('webapp', 'deploy'); }, function () {}); }
    var e = fly.estimate || {}, tool = fly.tool, held = credHeld('fly');
    var head = '<div class="setting"><span class="col grow"><span class="ll">Fly.io <span class="tag a">Costs money</span></span><span class="bs mu">' + (e.usdMonth != null ? 'About ' + wabFlyMoney(e.usdMonth) + ' a month on your Fly.io account, ' + esc(e.plus || '') + '. ' : '') + 'Runs at https://' + esc(fly.app || 'your-app') + '.fly.dev.</span>' +
      '<span class="bs mu">' + (tool && tool.error ? esc(tool.error) : tool ? 'flyctl ' + esc(tool) + ' found. It builds the image with this computer\'s Docker and pushes it to Fly.io.' : 'Looking for flyctl…') + '</span></span></div>';
    var fields = '<div class="ins-grid"><label class="fld"><span class="ll">Fly.io app name</span><input class="field mono" id="wabfly-app" value="' + esc(fly.app) + '" autocomplete="off" spellcheck="false"><span class="bs mu">Lower-case letters, numbers and dashes. Made on Fly.io if it is not there yet.</span></label>' +
      '<label class="fld"><span class="ll">Region</span><input class="field mono" id="wabfly-region" value="' + esc(fly.region) + '" placeholder="ams, iad, syd…" maxlength="3" autocomplete="off" spellcheck="false"><span class="bs mu">The three-letter Fly.io region code nearest the people who use it.</span></label></div>' +
      credBlock('fly', 'Fly.io token', 'An access token from your Fly.io account. It is given to flyctl only, never shown again or written to a log.');
    var q = fly.quote, confirm = '';
    if (q) {
      confirm = '<section class="card" role="group" aria-labelledby="wabfly-costh" style="padding:16px;margin-top:12px;border:2px solid var(--amber)"><h3 class="tm" id="wabfly-costh" style="margin:0 0 6px">This target costs money</h3>' +
        '<p class="bm">' + esc(q.billedBy) + '</p><table class="t"><tbody>' + q.lines.map(function (l) { return '<tr><td class="bs">' + esc(l.what) + '</td><td class="bs mono" style="text-align:right">' + wabFlyMoney(l.usdMonth) + ' a month</td></tr>'; }).join('') +
        '<tr><td class="ll">About, in all</td><td class="ll mono" style="text-align:right">' + wabFlyMoney(q.usdMonth) + ' a month</td></tr></tbody></table>' +
        '<p class="bs mu">' + esc(q.plus.charAt(0).toUpperCase() + q.plus.slice(1)) + '. ' + esc(q.note) + ' <a href="' + esc(q.pricingUrl) + '" target="_blank" rel="noopener">Fly.io pricing</a>. This confirmation lasts ' + q.expiresInMinutes + ' minutes and is used once.</p>' +
        '<label class="row bm" style="gap:10px;min-height:48px"><input type="checkbox" id="wabfly-ok" style="width:20px;height:20px"> I understand Fly.io will bill me</label>' +
        '<div class="chipline"><button class="btn fill sm" id="wabfly-go" data-act="wabflygo" disabled>' + (q.rollback ? 'Restore version ' + q.rollback + ' on Fly.io' : 'Deploy to Fly.io') + '</button><button class="btn text sm" data-act="wabflycancel">Choose another target</button></div></section>';
    }
    var vs = fly.versions && fly.versions.versions || [];
    return head + fields +
      (q ? confirm : '<div class="chipline" style="margin-top:10px"><button class="btn fill sm" data-act="wabflyquote"' + (wab.busy || !held || (tool && tool.error) ? ' disabled' : '') + '>' + (wab.busy ? 'Deploying…' : 'Deploy to Fly.io…') + '</button></div><p class="bs mu">Nothing is created on Fly.io and nothing is billed until you have seen the cost and confirmed it.</p>') +
      wabRunHtml('flyctl output') +
      (vs.length ? '<p class="ll" style="margin-top:12px">Versions on Fly.io</p><ul class="ins-list">' + vs.slice().reverse().map(function (v) { return '<li><b>Version ' + v.n + '</b><span class="tag ' + (v.state === 'live' ? 'g' : v.state === 'failed' ? 'e' : '') + '">' + esc({ live: 'Live', kept: 'Kept', failed: 'Failed', building: 'Stopped while building' }[v.state] || v.state) + '</span><span class="bs mu grow">' + esc(new Date(v.at).toLocaleString()) + '</span>' + (v.state === 'kept' ? '<button class="btn text sm" data-wab-flyrb="' + v.n + '">Restore…</button>' : v.state === 'live' ? '<button class="btn text sm" data-act="wabflystop">Stop on Fly.io</button>' : '') + '</li>'; }).join('') + '</ul><p class="bs mu">Stop on Fly.io stops the machine, which ends its bill. The data volume stays on Fly.io, and is billed, until you remove it there.</p>' : '');
  }
  function wabPanelPreview() {
    if (!wab.p) return '';
    if (!wab.previews) { wabCall('preview', wab.p, wab.page).then(function (r) { wab.previews = r; wsFill('webapp', 'preview'); }, function () {}); return '<p class="bs mu" role="status">Drawing the previews…</p>'; }
    return '<p class="bs mu">The page at three widths, as the deployed app draws it. Links and forms here do nothing.</p><style>' + wab.previews.css + '</style><div class="wab-previews">' + [['Phone', 390], ['Tablet', 834], ['Wide', 1280]].map(function (x) {
      var sc = Math.min(1, 300 / x[1]);
      return '<figure class="wab-pv"><div class="wab-pv-frame" style="width:' + Math.round(x[1] * sc) + 'px;height:' + Math.round(560 * sc) + 'px"><div class="wb-canvas" inert style="width:' + x[1] + 'px;transform:scale(' + sc + ')">' + wab.previews.html + '</div></div><figcaption class="ll">' + x[0] + ' · ' + x[1] + ' px</figcaption></figure>';
    }).join('') + '</div>';
  }
  function wabHistoryHtml() {
    if (WAB_PAGE) return '';
    if (wab.history == null) { wab.history = []; API.wabHistory(wab.p.slug).then(function (r) { wab.history = r; wsFill('webapp', 'compare'); }, function () {}); }
    if (!wab.history.length) return '<p class="bs mu" style="margin-top:12px">Each save is kept as a version here.</p>';
    return '<p class="ll" style="margin-top:14px">Saved versions</p><ul class="ins-list">' + wab.history.slice(0, 30).map(function (x) { return '<li><span class="grow"><b>' + esc(x.message) + '</b> <span class="bs mu">' + esc(new Date(x.at).toLocaleString()) + '</span></span><button class="btn text sm" data-wab-hcompare="' + esc(x.id) + '">Compare</button><button class="btn text sm" data-wab-hrestore="' + esc(x.id) + '">Restore</button></li>'; }).join('') + '</ul>';
  }
  function wabPanelCompare() {
    if (!wab.p) return '';
    var vs = (wab.versions && wab.versions.versions || []).filter(function (v) { return v.state !== 'failed' && v.state !== 'building'; });
    var pick = WAB_PAGE ? '<p class="bs mu">Comparing with the project as you last opened or saved it.</p>' : (vs.length ? '<div class="chipline"><span class="ll">Compare with</span>' + seg2('wabagainst', String(wab.against || ''), vs.map(function (v) { return [String(v.n), 'Version ' + v.n + (v.state === 'live' ? ' (live)' : '')]; }), 'Version') + '</div>' : '<p class="bs mu">Deploy a version to compare the draft with it.</p>');
    if (!wab.base) return pick + wabHistoryHtml();
    var ch = wab.changes;
    if (!ch) { wabCall('compare', wab.base, wab.p).then(function (r) { wab.changes = r; wsFill('webapp', 'compare'); }, function (e) { toast(e.message); }); return pick + '<p class="bs mu" role="status">Comparing…</p>'; }
    var word = { added: 'Added', removed: 'Removed', changed: 'Changed', moved: 'Moved' };
    return pick + (ch.length ? '<p class="bm" role="status">' + ch.length + ' change' + (ch.length === 1 ? '' : 's') + ' from ' + esc(wab.baseLabel) + '.</p><ul class="ins-list">' + ch.map(function (c, i) {
      return '<li><span class="tag ' + (c.kind === 'removed' ? 'e' : c.kind === 'added' ? 'g' : '') + '">' + word[c.kind] + '</span><span class="grow">' + esc(c.page + ': ' + c.what) + (c.prop ? ' · ' + esc(c.prop) + ': <s>' + esc(JSON.stringify(c.from)) + '</s> → ' + esc(JSON.stringify(c.to)) : '') + '</span>' + (c.id !== 'tokens' && c.kind !== 'removed' ? '<button class="btn text sm" data-wab-sel="' + esc(c.id) + '">Show</button>' : '') + '<button class="btn text sm" data-wab-restore="' + i + '">Put back</button></li>';
    }).join('') + '</ul>' : '<p class="bs" role="status">The draft is the same as ' + esc(wab.baseLabel) + '.</p>') + wabHistoryHtml();
  }
  function wabRecent() { try { return JSON.parse(localStorage.getItem('wab.recent') || '[]'); } catch (e) { return []; } }
  function wabRemember(file, name) { try { var r = wabRecent().filter(function (x) { return x.file !== file; }); r.unshift({ file: file, name: name, at: new Date().toISOString() }); localStorage.setItem('wab.recent', JSON.stringify(r.slice(0, 12))); } catch (e) { /* storage may be unavailable */ } }
  function wabSetBase(p, label) { wab.base = JSON.parse(JSON.stringify(p)); wab.baseLabel = label; wab.changes = null; }
  wsDefine('webapp', {
    label: 'Web app builder panels',
    panels: { add: { title: 'Add', html: wabPanelAdd }, canvas: { title: 'Canvas', html: wabPanelCanvas }, inspector: { title: 'Inspector', html: wabPanelInspector }, data: { title: 'Data', html: wabPanelData }, deploy: { title: 'Deploy', html: wabPanelDeploy }, preview: { title: 'Preview', html: wabPanelPreview }, compare: { title: 'Compare', html: wabPanelCompare } },
    layout: function (api) {
      wsAdd(api, 'webapp', 'canvas');
      wsAdd(api, 'webapp', 'add', { referencePanel: 'canvas', direction: 'left' });
      wsAdd(api, 'webapp', 'inspector', { referencePanel: 'canvas', direction: 'right' });
      wsAdd(api, 'webapp', 'data', { referencePanel: 'inspector', direction: 'within' });
      wsAdd(api, 'webapp', 'deploy', { referencePanel: 'inspector', direction: 'within' });
      wsAdd(api, 'webapp', 'preview', { referencePanel: 'canvas', direction: 'within' });
      wsAdd(api, 'webapp', 'compare', { referencePanel: 'inspector', direction: 'within' });
      var i = api.getPanel('inspector'); if (i) i.api.setActive();
      var c = api.getPanel('canvas'); if (c) c.api.setActive();
    }
  });
  R.webapp = function () {
    return '<section class="section" data-k="webapp"><div class="row" style="gap:12px;flex-wrap:wrap;align-items:center"><div class="col grow"><h1 class="hl" style="margin:0">Web app builder</h1><p class="bs mu" style="margin:0">' +
      (wab.p ? esc(wab.p.name) + (wab.file ? ' · <span class="mono">' + esc(wab.file.split(/[\\/]/).pop()) + '</span>' : ' · not saved yet') + (wab.dirty ? ' · changed' : '') : 'No project open') + '</p></div>' +
      '<button class="btn tonal sm" data-act="wabundo"' + (wab.undo.length ? '' : ' disabled') + ' aria-label="Undo">' + icon('Undo', 's') + '</button><button class="btn tonal sm" data-act="wabredo"' + (wab.redo.length ? '' : ' disabled') + ' aria-label="Redo">' + icon('Redo', 's') + '</button>' +
      '<button class="btn tonal sm" data-act="wabnew">New</button><button class="btn tonal sm" data-act="wabopen">Open…</button><button class="btn tonal sm" data-act="wabimport">Import HTML…</button><button class="btn fill sm" data-act="wabsave"' + (wab.p ? '' : ' disabled') + '>Save</button><button class="btn text sm" data-act="wabreset">Reset layout</button></div>' +
      wsSlot('webapp') + '</section>';
  };
  function wabSelect(id) { wab.sel = id || ''; wabRefresh(); if (id) wsFocusPanel('webapp', 'inspector'); }
  function wabAddPart(type, parentId, index) {
    return wabCall('part', type).then(function (node) {
      if (type === 'cardlist' || type === 'table' || type === 'form') node.props.table = (wab.p.tables[0] || {}).name || '';
      wab.sel = node.id;
      return wabApply(wabCall('insert', wab.p, parentId, index, node), true);
    }, function (e) { toast(e.message); });
  }
  // Where a new part goes: into the selected section, after any other selected part, or at the end of the page.
  function wabTarget(nodeId) {
    var page = (wab.p.pages.filter(function (x) { return x.id === wab.page; })[0] || wab.p.pages[0]).root, n = nodeId && wabNode(nodeId);
    if (!n) return { parent: page.id, index: null };
    if (n.children) return { parent: n.id, index: null };
    var at = wabParent(n.id); return { parent: at.node.id, index: at.index + 1 };
  }
  document.addEventListener('dragstart', function (e) { var b = e.target.closest && e.target.closest('[data-wab-add]'); if (b) { e.dataTransfer.setData('text/x-wab-part', b.dataset.wabAdd); e.dataTransfer.effectAllowed = 'copy'; } });
  document.addEventListener('dragover', function (e) { if (e.target.closest && e.target.closest('[data-wab-canvas]') && [].indexOf.call(e.dataTransfer.types, 'text/x-wab-part') >= 0) { e.preventDefault(); $$('.wb-drop').forEach(function (x) { x.classList.remove('wb-drop'); }); var n = e.target.closest('[data-node]'); if (n) n.classList.add('wb-drop'); } });
  document.addEventListener('drop', function (e) {
    if (!(e.target.closest && e.target.closest('[data-wab-canvas]'))) return;
    var type = e.dataTransfer.getData('text/x-wab-part'); if (!type) return;
    e.preventDefault(); var n = e.target.closest('[data-node]'), t = wabTarget(n && n.dataset.node); wabAddPart(type, t.parent, t.index);
  });
  document.addEventListener('keydown', function (e) {
    var n = e.target.closest && e.target.closest('[data-wab-canvas] [data-node]');
    if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); wabSelect(n.dataset.node); return; }
    if (n && e.key === 'Delete' && wab.sel) { e.preventDefault(); wabApply(wabCall('remove', wab.p, wab.sel)); }
  });
  document.addEventListener('change', function (e) {
    var f = e.target.closest && e.target.closest('[data-wab-prop], [data-wab-token], [data-wab-links], [data-wab-field]'); if (!f || !wab.p) return;
    var d = f.dataset;
    if (d.wabProp) { var v = 'num' in d ? +f.value : f.value, o = {}; o[d.wabProp] = v; wabApply(wabCall('update', wab.p, wab.sel, o), true); }
    else if (d.wabLinks != null) { var links = f.value.split(';').map(function (x) { var q = x.split('='); return { text: (q[0] || '').trim(), href: (q[1] || '').trim() || '#' }; }).filter(function (l) { return l.text; }); wabApply(wabCall('update', wab.p, wab.sel, { links: links }), true); }
    else if (d.wabToken) { var p = JSON.parse(JSON.stringify(wab.p)); p.tokens[d.wabToken] = d.wabToken === 'radius' ? +f.value : f.value.trim(); wabApply(Promise.resolve(p), true); }
    else if (d.wabField) { var p2 = JSON.parse(JSON.stringify(wab.p)), ix = d.wabField.split('.'); p2.tables[+ix[0]].fields[+ix[1]].name = f.value.trim(); wabApply(Promise.resolve(p2), true); }
  });
  document.addEventListener('click', function (e) {
    var canvasNode = e.target.closest && e.target.closest('[data-wab-canvas] [data-node]');
    if (canvasNode) { e.preventDefault(); wabSelect(canvasNode.dataset.node); return; }
    var b = e.target.closest && e.target.closest('[data-act^="wab"], [data-wab-add], [data-wab-sel], [data-wabpage], [data-wabwidth], [data-wab-rollback], [data-wab-addfield], [data-wab-rmfield], [data-wabftype], [data-wab-restore], [data-wabagainst], [data-wab-recent], [data-wab-app], [data-wabtarget], [data-wab-push], [data-wab-hcompare], [data-wab-hrestore], [data-wab-flyrb]'); if (!b) return;
    var a = b.dataset.act, d = b.dataset;
    if (d.wabAdd) { var t = wabTarget(wab.sel); wabAddPart(d.wabAdd, t.parent, t.index); return; }
    if (d.wabSel) { wabSelect(d.wabSel); return; }
    if (d.wabHcompare || d.wabHrestore) {
      var hid = d.wabHcompare || d.wabHrestore, hx = (wab.history || []).filter(function (x) { return x.id === hid; })[0];
      API.wabHistoryGet(wab.p.slug, hid).then(function (hp) {
        if (d.wabHcompare) { wabSetBase(hp, 'the save "' + (hx ? hx.message : '') + '"'); wsFill('webapp', 'compare'); }
        else { wab.page = hp.pages[0].id; wab.sel = ''; wabApply(Promise.resolve(hp)); toast('Restored. Undo puts the draft back.'); }
      }, function (er) { toast(er.message); });
      return;
    }
    if (d.wabtarget != null) { wab.hostId = d.wabtarget; wab.versions = null; wab.result = null; wab.steps = []; fly.quote = null; wsFill('webapp', 'deploy'); return; }
    if (d.wabFlyrb) { wabFlyQuote(+d.wabFlyrb); return; }
    if (d.wabPush) { var repo = (($('#wab-repo') || {}).value || '').trim(); wab.repo = repo; if (!repo) { toast('Name the image first, such as ghcr.io/you/' + wab.p.slug + '.'); return; } API.wabPush(wab.p.slug, +d.wabPush, repo).then(function (r) { toast('Pushed ' + r.image + '.'); }, function (er) { toast(er.message); }); return; }
    if (d.wabRestore != null) { var c0 = (wab.changes || [])[+d.wabRestore]; if (!c0) return; wabApply(wabCall('restore', wab.base, wab.p, c0), true); return; }
    if (d.wabagainst) { wab.against = +d.wabagainst; API.wabVersionProject(wab.p.slug, wab.against, wab.hostId).then(function (vp) { wabSetBase(vp, 'version ' + wab.against); wsFill('webapp', 'compare'); }, function (er) { toast(er.message); }); return; }
    if (d.wabRecent || d.wabApp) {
      var opening = d.wabRecent ? wabCall('open', d.wabRecent).then(function (p) { return { p: p, file: d.wabRecent }; }) : API.wabVersions(d.wabApp).then(function (r) { var n = r.live || r.versions.filter(function (v) { return v.state !== 'failed'; }).map(function (v) { return v.n; }).pop(); return API.wabVersionProject(d.wabApp, n).then(function (p) { return { p: p, file: '' }; }); });
      opening.then(function (o) { wab.p = o.p; wab.file = o.file; wab.page = o.p.pages[0].id; wab.sel = ''; wab.undo = []; wab.redo = []; wab.versions = null; wab.dirty = false; wabSetBase(o.p, o.file ? 'the saved project' : 'the deployed version'); if (o.file) wabRemember(o.file, o.p.name); render(); wabRefresh(); }, function (er) { toast(er.message); });
      return;
    }
    if (d.wabpage) { wab.page = d.wabpage; wab.sel = ''; wabRefresh(); return; }
    if (d.wabwidth) { wab.width = d.wabwidth; wsFill('webapp', 'canvas'); return; }
    if (d.wabRollback) { API.wabRollback(wab.p.slug, +d.wabRollback, wab.hostId).then(function () { wab.versions = null; toast('Version ' + d.wabRollback + ' is live again.'); wsFill('webapp', 'deploy'); }, function (er) { toast(er.message); }); return; }
    if (d.wabAddfield) { var p3 = JSON.parse(JSON.stringify(wab.p)); p3.tables[+d.wabAddfield].fields.push({ name: 'field_' + (p3.tables[+d.wabAddfield].fields.length + 1), type: 'text' }); wabApply(Promise.resolve(p3), true); return; }
    if (d.wabRmfield) { var p4 = JSON.parse(JSON.stringify(wab.p)), r = d.wabRmfield.split('.'); p4.tables[+r[0]].fields.splice(+r[1], 1); wabApply(Promise.resolve(p4), true); return; }
    if (d.wabftype) { var p5 = JSON.parse(JSON.stringify(wab.p)), q = d.wabftype.split('.'); p5.tables[+q[0]].fields[+q[1]].type = q[2]; wabApply(Promise.resolve(p5), true); return; }
    if (a === 'wabnew') { wabCall('create', 'My web app').then(function (p) { wabSetBase(p, 'the new project'); wab.p = p; wab.file = ''; wab.page = p.pages[0].id; wab.sel = ''; wab.undo = []; wab.redo = []; wab.versions = null; wab.dirty = false; render(); wabRefresh(); }, function (er) { toast(er.message); }); }
    else if (a === 'wabopen' && WAB_PAGE) { wabPickFile().then(function (f) { if (!f) return; var p = window.WebappCore.parse(f.text); wabSetBase(p, f.name); wab.p = p; wab.file = f.name; wab.page = p.pages[0].id; wab.sel = ''; wab.undo = []; wab.redo = []; wab.dirty = false; render(); wabRefresh(); }).catch(function (er) { toast(er.message); }); }
    else if (a === 'wabopen') { API.pickFiles('Open a web app project').then(function (f) { if (!f.length) return; return wabCall('open', f[0]).then(function (p) { wabSetBase(p, 'the saved project'); wabRemember(f[0], p.name); wab.p = p; wab.file = f[0]; wab.page = p.pages[0].id; wab.sel = ''; wab.undo = []; wab.redo = []; wab.versions = null; wab.dirty = false; render(); wabRefresh(); }); }).catch(function (er) { toast(er.message); }); }
    else if (a === 'wabsave' && WAB_PAGE) { wabDownload((wab.p.slug || 'web-app') + '.webapp.json', JSON.stringify(wab.p, null, 2) + '\n', 'application/json'); wabSetBase(wab.p, 'the saved project'); wab.dirty = false; render(); toast('Downloaded. Open it here or in Deploy Assistant.'); }
    else if (a === 'wabsave') { (wab.file ? Promise.resolve(wab.file) : API.saveAs('Save the web app project', wab.p.slug + '.webapp.json')).then(function (file) { if (!file) return; var n0 = (wab.changes || []).length; return API.wabSave(file, wab.p, n0 ? 'Saved ' + n0 + ' change' + (n0 === 1 ? '' : 's') : 'Saved').then(function (r) { if (r.historyError) toast(r.historyError); wab.history = null; wabSetBase(wab.p, 'the saved project'); wabRemember(file, wab.p.name); wab.file = file; wab.dirty = false; toast('Saved.'); render(); }); }).catch(function (er) { toast(er.message); }); }
    else if (a === 'wabundo' && wab.undo.length) { wab.redo.push(wab.p); wab.p = wab.undo.pop(); if (wab.sel && !wabNode(wab.sel)) wab.sel = ''; render(); wabRefresh(); }
    else if (a === 'wabredo' && wab.redo.length) { wab.undo.push(wab.p); wab.p = wab.redo.pop(); render(); wabRefresh(); }
    else if (a === 'wabreset') wsReset('webapp');
    else if (a === 'wabimport') {
      var pick = WAB_PAGE ? wabPickFile().then(function (f) { if (!f) return null; return { name: f.name, r: window.WebappCore.importHtml(f.text) }; })
        : API.pickFiles('An HTML page to import').then(function (f) { if (!f.length) return null; return wabCall('importFile', f[0]).then(function (r) { return { name: f[0].split(/[\\/]/).pop(), r: r }; }); });
      Promise.all([pick, wab.p ? Promise.resolve(wab.p) : wabCall('create', 'Imported web app')]).then(function (x) {
        var got = x[0]; if (!got) return;
        var p8 = JSON.parse(JSON.stringify(x[1])), k = 1; while (p8.pages.some(function (pg) { return pg.id === 'imported' + k; })) k++;
        p8.pages.push({ id: 'imported' + k, title: got.r.title || got.name.replace(/\.html?$/i, ''), path: '/imported-' + k, root: got.r.root });
        if (!wab.p) { wab.p = x[1]; wab.undo = []; wab.redo = []; }
        wab.page = 'imported' + k; wab.sel = ''; wab.importReport = { name: got.name, read: got.r.read, skipped: got.r.skipped };
        render(); wabApply(Promise.resolve(p8)); wsFocusPanel('webapp', 'inspector');
      }).catch(function (er) { toast(er.message); });
    }
    else if (a === 'wabdeselect') wabSelect('');
    else if (a === 'wabdelete' && wab.sel) wabApply(wabCall('remove', wab.p, wab.sel));
    else if ((a === 'wabup' || a === 'wabdown') && wab.sel) { var at = wabParent(wab.sel); if (!at) return; var to = at.index + (a === 'wabup' ? -1 : 1); if (to < 0 || to >= at.node.children.length) return; wabApply(wabCall('move', wab.p, wab.sel, at.node.id, to), true); }
    else if (a === 'wabaddpage') { var p6 = JSON.parse(JSON.stringify(wab.p)), k = p6.pages.length + 1; wabCall('part', 'section').then(function (root) { p6.pages.push({ id: 'page' + k, title: 'Page ' + k, path: '/page-' + k, root: root }); wab.page = 'page' + k; wab.sel = ''; wabApply(Promise.resolve(p6)); }); }
    else if (a === 'wabaddtable') { var nm = ($('#wab-newtable') || {}).value || ''; nm = nm.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_'); if (!nm) { toast('Name the table first.'); return; } var p7 = JSON.parse(JSON.stringify(wab.p)); if (p7.tables.some(function (t) { return t.name === nm; })) { toast('There is already a table called ' + nm + '.'); return; } p7.tables.push({ name: nm, fields: [{ name: 'title', type: 'text' }], rows: [] }); wabApply(Promise.resolve(p7), true); }
    else if (a === 'wabdockeragain') { wab.docker = null; wsFill('webapp', 'deploy'); }
    else if (a === 'wabflyquote') wabFlyQuote(0);
    else if (a === 'wabflycancel') { fly.quote = null; wab.hostId = ''; wab.versions = null; wsFill('webapp', 'deploy'); }
    else if (a === 'wabflygo') {
      var fq = fly.quote, ok = !!($('#wabfly-ok') || {}).checked; if (!fq) return;
      if (!ok) { toast('Tick that you understand Fly.io will bill you first.'); return; }
      fly.quote = null; wab.busy = true; wab.steps = []; wab.log = []; wab.result = null; wsFill('webapp', 'deploy');
      var o = { app: fly.app, region: fly.region }, conf = { id: fq.confirmId, understood: ok };
      (fq.rollback ? API.wabPaidRollback('fly', wab.p.slug, fq.rollback, o, conf).then(function (r) { toast('Version ' + r.live + ' is live on Fly.io again.'); return null; }) : API.wabPaidDeploy('fly', wab.p, o, conf))
        .then(function (r) { if (r) { wab.result = r; narrate('webapp', r.state === 'live' ? 'Version ' + r.version + ' is live on Fly.io.' : 'The deploy stopped.', r.state === 'live' ? '第 ' + r.version + ' 版喺 Fly.io 上咗線。' : '部署停咗。'); } }, function (er) { wab.result = { state: 'failed', error: er.message }; })
        .then(function () { wab.busy = false; fly.versions = null; wsFill('webapp', 'deploy'); });
    }
    else if (a === 'wabflystop') API.wabPaidStop('fly', wab.p.slug, { app: fly.app, region: fly.region }).then(function () { fly.versions = null; wab.result = null; toast('Stopped on Fly.io. The machine is no longer billed; the data volume is.'); wsFill('webapp', 'deploy'); }, function (er) { toast(er.message); });
    else if (a === 'wabstop') API.wabStop(wab.p.slug, wab.hostId).then(function () { wab.versions = null; wab.result = null; toast('Stopped.'); wsFill('webapp', 'deploy'); }, function (er) { toast(er.message); });
    else if (a === 'wabwrite' && WAB_PAGE) {
      try { var files = window.WebappCore.build(wab.p), zip = {}; Object.keys(files).forEach(function (k) { zip[k] = new TextEncoder().encode(files[k]); }); wabDownload(wab.p.slug + '-build.zip', window.fflate ? window.fflate.zipSync(zip) : '', 'application/zip'); toast('The build is downloading: pages, server, Dockerfile and compose.yaml.'); } catch (er) { toast(er.message); }
    }
    else if (a === 'wabwrite') { API.pickFolders('An empty folder for the build').then(function (dirs) { if (!dirs.length) return; return wabCall('writeBuild', wab.p, dirs[0]).then(function (r) { toast(r.written.length + ' files saved, with a Dockerfile and compose.yaml.'); }); }).catch(function (er) { toast(er.message); }); }
    else if (a === 'wabdeploy') {
      if (wab.problems.length) { toast('Fix the problems first.'); wsFocusPanel('webapp', 'inspector'); return; }
      wab.busy = true; wab.steps = []; wab.log = []; wab.result = null; wsFill('webapp', 'deploy');
      API.wabDeploy(wab.p, wab.hostId).then(function (r) { wab.result = r; wab.versions = null; narrate('webapp', r.state === 'live' ? 'Version ' + r.version + ' is live.' : 'The deploy stopped.', r.state === 'live' ? '第 ' + r.version + ' 版上咗線。' : '部署停咗。'); }, function (er) { wab.result = { state: 'failed', error: er.message }; })
        .then(function () { wab.busy = false; wsFill('webapp', 'deploy'); });
    }
  });
  // Asks the main process for the cost and a one-time confirmation id, then shows the confirmation.
  function wabFlyQuote(rollback) {
    fly.app = ((($('#wabfly-app') || {}).value) || fly.app).trim(); fly.region = ((($('#wabfly-region') || {}).value) || fly.region).trim().toLowerCase();
    if (!rollback && wab.problems.length) { toast('Fix the problems first.'); wsFocusPanel('webapp', 'inspector'); return; }
    if (!/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(fly.app)) { toast('Name the Fly.io app with lower-case letters, numbers and dashes.'); return; }
    if (!/^[a-z]{3}$/.test(fly.region)) { toast('Give a three-letter Fly.io region, such as ams.'); return; }
    API.wabPaidQuote('fly', fly.app).then(function (q) { q.rollback = rollback || 0; fly.quote = q; wsFill('webapp', 'deploy'); var c = $('#wabfly-ok'); if (c) c.focus(); }, function (er) { toast(er.message); });
  }
  document.addEventListener('input', function (e) {
    if (e.target.id === 'wabfly-app') { fly.app = e.target.value.trim(); fly.versions = null; fly.quote = null; }
    if (e.target.id === 'wabfly-region') { fly.region = e.target.value.trim().toLowerCase(); fly.quote = null; }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'wabfly-ok') { var g = $('#wabfly-go'); if (g) g.disabled = !e.target.checked; }
    if (e.target.id === 'wabfly-app' || e.target.id === 'wabfly-region') wsFill('webapp', 'deploy');
  });
  function wabStep(s) { wab.steps.push(s); wsFill('webapp', 'deploy'); }
  function wabLog(l) { wab.log.push(String(l)); if (wab.log.length > 2000) wab.log.splice(0, 500); }
