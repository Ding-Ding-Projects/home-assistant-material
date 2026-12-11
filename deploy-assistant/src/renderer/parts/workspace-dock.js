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
