  // ---------- Docked workspaces ----------
  // Panels that dock, split, float and come back where they were, from dockview-core
  // (vendor/dockview-core.min.js, pinned by commit in vendor/dockview-core.provenance.json).
  // Pages draw strings, so each workspace lives in a host element that is made once and
  // moved into its slot after every render; panel contents are redrawn from strings
  // while the dock itself (its splits, tabs and floating panels) stays put.
  var wsHosts = {}, wsSpecs = {};
  // spec: { label, panels: { id: { title, html: function () { return '...'; } } }, layout: function (api) {} }
  function wsDefine(key, spec) { wsSpecs[key] = spec; }
  function wsSlot(key) {
    var s = wsSpecs[key];
    return '<div class="ws-slot" data-ws-slot="' + esc(key) + '" role="region" aria-label="' + esc(s ? s.label : key) + '"></div>';
  }
  function wsLib() { return window['dockview-core']; }
  // The host goes into its slot before the dock is made, so the first layout is worked
  // out against the real width rather than zero.
  function wsCreate(key, slot) {
    var spec = wsSpecs[key], lib = wsLib();
    if (!spec || !lib) return null;
    var el = document.createElement('div');
    el.className = 'ws-host';
    slot.appendChild(el);
    var host = { el: el, bodies: {}, dock: null };
    host.dock = lib.createMaterialDockview(el, {
      personId: 'deploy-assistant-' + key,
      compactBreakpoint: 700,
      locale: st.lang === 'yue' ? 'yue' : st.lang === 'both' ? 'en-yue' : 'en',
      dockview: {
        createComponent: function (o) {
          var body = document.createElement('div');
          body.className = 'ws-body';
          return {
            element: body,
            init: function (p) { var id = p.params && p.params.id || o.id; body.dataset.wsPanel = id; host.bodies[id] = body; wsFill(key, id); },
            dispose: function () { var id = body.dataset.wsPanel; if (host.bodies[id] === body) delete host.bodies[id]; }
          };
        }
      },
      createDefaultLayout: function (api) { spec.layout(api); }
    });
    return host;
  }
  function wsFill(key, id) {
    var host = wsHosts[key], panel = wsSpecs[key] && wsSpecs[key].panels[id];
    if (!host || !panel || !host.bodies[id]) return;
    host.bodies[id].innerHTML = panel.html();
  }
  // Adds a panel the default layout names, as a tab beside or a split of another.
  function wsAdd(api, key, id, position) {
    var p = wsSpecs[key].panels[id];
    var o = { id: id, component: 'ws', title: p.title, params: { id: id } };
    if (position) o.position = position;
    return api.addPanel(o);
  }
  function wsAfterRender() {
    $$('[data-ws-slot]').forEach(function (slot) {
      var key = slot.dataset.wsSlot;
      if (!wsHosts[key]) { wsHosts[key] = wsCreate(key, slot); if (!wsHosts[key]) { slot.innerHTML = '<p class="bs mu" role="status">Docked panels could not start.</p>'; return; } }
      var host = wsHosts[key];
      host.el.dataset.theme = isDark() ? 'dark' : 'light';
      if (host.el.parentNode !== slot) slot.appendChild(host.el);
      Object.keys(host.bodies).forEach(function (id) { wsFill(key, id); });
      host.dock.api.layout(slot.clientWidth, slot.clientHeight);
    });
  }
  function wsReset(key) { if (wsHosts[key]) { wsHosts[key].dock.resetLayout(); soon(); } }
  function wsFocusPanel(key, id) {
    var host = wsHosts[key]; if (!host) return;
    var p = host.dock.api.getPanel(id);
    if (p) p.api.setActive(); else { wsAdd(host.dock.api, key, id); }
  }
  window.addEventListener('resize', function () { Object.keys(wsHosts).forEach(function (k) { var h = wsHosts[k], s = h && h.el.parentNode; if (s && s.isConnected) h.dock.api.layout(s.clientWidth, s.clientHeight); }); });
  // Docked layout for the whole app (Settings > The tab strip): every open page is a dock
  // panel holding its own page section, so pages can sit side by side or float. Off by
  // default; the page sections are the same ones the tab strip shows.
  var pageDock = null, pageDockSyncing = false, pageSections = {}, pageDockLast = '', pageAppLast = '';
  // Page sections are kept by reference: a dock leaves pages in inactive tabs out of the document.
  function pageSection(t) { return pageSections[t] || (pageSections[t] = document.getElementById('p-' + t)); }
  function pageDockVisible() {
    if (!pageDock) return null;
    var out = {};
    pageDock.api.panels.forEach(function (p) { if (p.api.isVisible) out[p.id] = true; });
    return out;
  }
  function pageDockSync() {
    var main = $('#main'), lib = wsLib();
    TABS.forEach(pageSection);
    if (!st.dockLayout || !lib) {
      if (pageDock) { var old = pageDock; pageDock = null; TABS.forEach(function (t) { var s = pageSection(t); if (s) main.appendChild(s); }); old.dispose(); var h = $('#page-dock'); if (h) h.remove(); main.classList.remove('docked'); }
      return;
    }
    if (!pageDock) {
      var host = document.createElement('div'); host.id = 'page-dock'; host.className = 'ws-host page-dock';
      main.appendChild(host); main.classList.add('docked');
      pageDock = lib.createMaterialDockview(host, {
        personId: 'deploy-assistant-pages', compactBreakpoint: 700,
        locale: st.lang === 'yue' ? 'yue' : st.lang === 'both' ? 'en-yue' : 'en',
        dockview: { createComponent: function (o) { var body = document.createElement('div'); body.className = 'ws-body page-body'; return { element: body, init: function (p) { var id = (p.params && p.params.tab) || o.id, sec = pageSection(id); if (sec) body.appendChild(sec); if (p.api && p.api.onDidVisibilityChange) p.api.onDidVisibilityChange(function () { if (pageDock && !pageDockSyncing) soon(); }); } }; } },
        createDefaultLayout: function (api) { st.tabs.open.forEach(function (t) { if (!api.getPanel(t)) api.addPanel({ id: t, component: 'page', title: w(t), params: { tab: t } }); }); }
      });
      pageDock.api.onDidActivePanelChange(function (p) { if (pageDock && p && p.id !== st.active && TABS.indexOf(p.id) >= 0) { st.active = p.id; save(); soon(); } });
      pageDock.api.onDidRemovePanel(function (p) { if (!pageDock || pageDockSyncing) return; var i = st.tabs.open.indexOf(p.id); if (i >= 0 && st.tabs.open.length > 1) { st.tabs.open.splice(i, 1); var s = pageSection(p.id); if (s) { s.hidden = true; main.appendChild(s); } save(); soon(); } });
    }
    var api = pageDock.api;
    pageDockSyncing = true;
    st.tabs.open.forEach(function (t) { if (!api.getPanel(t)) api.addPanel({ id: t, component: 'page', title: w(t), params: { tab: t } }); });
    api.panels.slice().forEach(function (p) { if (st.tabs.open.indexOf(p.id) < 0) { var s = pageSection(p.id); if (s) main.appendChild(s); api.removePanel(p); } });
    // Whichever side moved since the last sync wins: a tab picked in the dock, or a page opened another way.
    var dockNow = api.activePanel ? api.activePanel.id : '';
    if (dockNow && dockNow !== pageDockLast && st.active === pageAppLast && TABS.indexOf(dockNow) >= 0) { st.active = dockNow; save(); }
    var act = api.getPanel(st.active); if (act && !act.api.isActive) act.api.setActive();
    pageDockLast = api.activePanel ? api.activePanel.id : ''; pageAppLast = st.active;
    pageDockSyncing = false;
    api.layout(main.clientWidth, main.clientHeight);
  }
