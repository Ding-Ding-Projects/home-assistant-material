  // ---------- Tab groups, the tab menu, and finding tabs by pattern ----------
  // The tab rules: everything is open on a fresh install, and a closed tab stays closed until
  // it is reopened. Groups keep their tabs together and fold to their label; pinned tabs come
  // first and never close with Close others. The model below is plain data in, data out, so it
  // is tested without a page (test/tab-groups.test.js reads it between the two markers).
  // TabModel start
  var TabModel = (function () {
    var COLORS = ['blue', 'green', 'amber', 'purple', 'red'];
    function copy(t) { return JSON.parse(JSON.stringify(t)); }
    function has(list, x) { return list.indexOf(x) >= 0; }
    function norm(tabs, all) {
      var t = copy(tabs || {});
      t.open = (t.open || []).filter(function (x, i, a) { return (!all || has(all, x)) && a.indexOf(x) === i; });
      t.pinned = (t.pinned || []).filter(function (x) { return has(t.open, x); });
      t.closed = (t.closed || []).filter(function (x, i, a) { return !has(t.open, x) && (!all || has(all, x)) && a.lastIndexOf(x) === i; }).slice(-50);
      var taken = {};
      t.groups = (t.groups || []).map(function (g) {
        var tabsIn = (g.tabs || []).filter(function (x) { if (!has(t.open, x) || has(t.pinned, x) || taken[x]) return false; taken[x] = true; return true; });
        return { id: String(g.id), name: String(g.name || 'Group'), color: has(COLORS, g.color) ? g.color : 'blue', folded: !!g.folded, tabs: tabsIn };
      }).filter(function (g) { return g.tabs.length; });
      return t;
    }
    function groupOf(t, id) { return t.groups.filter(function (g) { return has(g.tabs, id); })[0] || null; }
    // What the strip shows, in order: pinned tabs, then each tab or group in open order, a
    // group's tabs together right after its label. A folded group shows only its active tab.
    function strip(tabs, active) {
      var t = norm(tabs), out = [], done = {};
      t.pinned.forEach(function (id) { out.push({ tab: id, pinned: true }); });
      t.open.forEach(function (id) {
        if (has(t.pinned, id) || done[id]) return;
        var g = groupOf(t, id);
        if (!g) { out.push({ tab: id }); return; }
        out.push({ group: g });
        t.open.filter(function (x) { return has(g.tabs, x); }).forEach(function (x) { done[x] = true; if (!g.folded || x === active) out.push({ tab: x, group: g.id }); });
      });
      return out;
    }
    function order(tabs, active) { return strip(tabs, active).filter(function (x) { return x.tab; }).map(function (x) { return x.tab; }); }
    function close(tabs, ids) {
      var t = norm(tabs), closed = [];
      ids.forEach(function (id) { if (has(t.open, id) && !has(t.pinned, id)) closed.push(id); });
      if (closed.length && closed.length >= t.open.length) closed.pop(); // one tab always stays open
      t.open = t.open.filter(function (x) { return !has(closed, x); });
      t.closed = t.closed.filter(function (x) { return !has(closed, x); }).concat(closed);
      return { tabs: norm(t), closed: closed };
    }
    function closeOthers(tabs, id) { return close(tabs, norm(tabs).open.filter(function (x) { return x !== id; })); }
    function closeRight(tabs, id, active) { var o = order(tabs, active), i = o.indexOf(id); return close(tabs, i < 0 ? [] : o.slice(i + 1)); }
    function reopen(tabs) {
      var t = norm(tabs), id = t.closed.pop();
      if (!id) return { tabs: t, id: null };
      t.open.push(id);
      return { tabs: norm(t), id: id };
    }
    function pin(tabs, id, on) {
      var t = norm(tabs);
      if (!has(t.open, id)) return t;
      t.pinned = t.pinned.filter(function (x) { return x !== id; });
      if (on) { t.pinned.push(id); t.groups.forEach(function (g) { g.tabs = g.tabs.filter(function (x) { return x !== id; }); }); }
      return norm(t);
    }
    function nextId(t) { var n = 1; while (t.groups.some(function (g) { return g.id === 'g' + n; })) n++; return 'g' + n; }
    function newGroup(tabs, id, name) {
      var t = norm(tabs);
      if (!has(t.open, id)) return { tabs: t, group: null };
      t.pinned = t.pinned.filter(function (x) { return x !== id; });
      t.groups.forEach(function (g) { g.tabs = g.tabs.filter(function (x) { return x !== id; }); });
      var g = { id: nextId(t), name: String(name || 'Group ' + (t.groups.length + 1)).slice(0, 40), color: COLORS[t.groups.length % COLORS.length], folded: false, tabs: [id] };
      t.groups.push(g);
      return { tabs: norm(t), group: g.id };
    }
    // Moves a tab into a group and next to that group's other tabs in the open order.
    function moveTo(tabs, id, gid) {
      var t = norm(tabs), g = t.groups.filter(function (x) { return x.id === gid; })[0];
      if (!g || !has(t.open, id)) return t;
      t.pinned = t.pinned.filter(function (x) { return x !== id; });
      t.groups.forEach(function (x) { x.tabs = x.tabs.filter(function (y) { return y !== id; }); });
      var last = t.open.filter(function (x) { return has(g.tabs, x); }).pop();
      g.tabs.push(id);
      if (last) { t.open.splice(t.open.indexOf(id), 1); t.open.splice(t.open.indexOf(last) + 1, 0, id); }
      return norm(t);
    }
    function ungroup(tabs, id) { var t = norm(tabs); t.groups.forEach(function (g) { g.tabs = g.tabs.filter(function (x) { return x !== id; }); }); return norm(t); }
    function setGroup(tabs, gid, change) {
      var t = norm(tabs);
      t.groups.forEach(function (g) { if (g.id !== gid) return; if (change.name != null) g.name = String(change.name).trim().slice(0, 40) || g.name; if (change.color && has(COLORS, change.color)) g.color = change.color; if (change.folded != null) g.folded = !!change.folded; });
      return norm(t);
    }
    function removeGroup(tabs, gid) { var t = norm(tabs); t.groups = t.groups.filter(function (g) { return g.id !== gid; }); return norm(t); }
    function closeGroup(tabs, gid) { var g = norm(tabs).groups.filter(function (x) { return x.id === gid; })[0]; return close(tabs, g ? g.tabs : []); }
    // Open tabs whose name, or whose group's name, the test matches.
    function find(tabs, test, labelOf) {
      var t = norm(tabs);
      return t.open.map(function (id) { var g = groupOf(t, id), label = labelOf(id); return { id: id, label: label, group: g ? g.name : '', pinned: has(t.pinned, id), hit: test(label) || (g ? test(g.name) : false) }; }).filter(function (x) { return x.hit; });
    }
    function next(tabs, active, dir) { var o = order(tabs, active), i = o.indexOf(active); if (!o.length) return active; return o[((i < 0 ? 0 : i) + dir + o.length) % o.length]; }
    return { COLORS: COLORS, norm: norm, groupOf: groupOf, strip: strip, order: order, close: close, closeOthers: closeOthers, closeRight: closeRight, reopen: reopen, pin: pin, newGroup: newGroup, moveTo: moveTo, ungroup: ungroup, setGroup: setGroup, removeGroup: removeGroup, closeGroup: closeGroup, find: find, next: next };
  })();
  // TabModel end

  var TAB_COLOR = { blue: ['var(--pc)', 'var(--on-pc)'], green: ['var(--greenc)', 'var(--green)'], amber: ['var(--amberc)', 'var(--amber)'], purple: ['var(--tc)', 'var(--on-tc)'], red: ['var(--errc)', 'var(--on-errc)'] };
  function tabsApply(t, note, before) {
    st.tabs = Object.assign({}, st.tabs, t);
    if (st.tabs.open.indexOf(st.active) < 0) st.active = st.tabs.open[0] || 'deploy';
    save(); render();
    if (note) toast(note, before ? { undo: function () { st.tabs = before; save(); render(); } } : undefined);
  }
  function tabsNow() { return TabModel.norm(st.tabs, TABS); }
  // The strip itself, built from the model: group labels, then their tabs, tinted by group.
  function tabStripHtml() {
    var badge = { instances: D.instances.length, hosts: D.hosts.length };
    return TabModel.strip(tabsNow(), st.active).map(function (x) {
      if (!x.tab) {
        var c = TAB_COLOR[x.group.color];
        return '<button class="pt tgroup" data-tgroup="' + esc(x.group.id) + '" aria-expanded="' + !x.group.folded + '" aria-label="Group ' + esc(x.group.name) + ', ' + x.group.tabs.length + ' tabs, ' + (x.group.folded ? 'folded' : 'open') + '" style="background:' + c[0] + ';color:' + c[1] + '">' + icon(x.group.folded ? 'ChevronRight' : 'ChevronDown', 's') + esc(x.group.name) + (x.group.folded ? '<span class="count">' + x.group.tabs.length + '</span>' : '') + '</button>';
      }
      var t = x.tab, sel = t === st.active, pin = !!x.pinned, g = x.group && tabsNow().groups.filter(function (y) { return y.id === x.group; })[0];
      return '<button class="pt' + (sel ? ' sel' : '') + (pin ? ' pinned' : '') + '" role="tab" id="t-' + t + '" aria-selected="' + sel + '" aria-controls="p-' + t + '" tabindex="' + (sel ? 0 : -1) + '" draggable="true" data-tab="' + t + '" data-k="tab-' + t + '"' + (g ? ' data-ingroup="' + esc(g.id) + '" style="box-shadow:inset 0 -3px 0 ' + TAB_COLOR[g.color][1] + '"' : '') + (pin ? ' title="' + esc(w(t)) + ', pinned"' : '') + '>' + (pin ? icon('Pin', 'pin') : '') + L(t) + (badge[t] ? '<span class="count">' + badge[t] + '</span>' : '') +
        (pin ? '' : '<span class="x" role="button" tabindex="-1" data-closetab="' + t + '" aria-label="' + esc(w('close')) + ' ' + esc(w(t)) + '">' + icon('Close', 's') + '</span>') + '</button>';
    }).join('') + '<button class="ib" style="width:44px;height:44px;flex:none" data-act="findtabs" aria-label="Find and close tabs by pattern" title="Find tabs">' + icon('Magnify') + '</button>' +
      '<button class="ib" style="width:44px;height:44px;flex:none" data-act="newtab" aria-label="' + esc(w('newtab')) + '">' + icon('Plus') + '</button>';
  }
  function closeTabs(ids, what) {
    var before = JSON.parse(JSON.stringify(st.tabs)), r = TabModel.close(st.tabs, ids);
    if (!r.closed.length) { toast('Nothing to close: pinned tabs stay open.'); return; }
    if (r.closed.indexOf(st.active) >= 0) { var o = TabModel.order(st.tabs, st.active), i = o.indexOf(st.active), left = o.slice(0, i).reverse().concat(o.slice(i + 1)).filter(function (x) { return r.tabs.open.indexOf(x) >= 0; }); st.active = left[0] || r.tabs.open[0] || 'deploy'; }
    tabsApply(r.tabs, (what || (r.closed.length === 1 ? w(r.closed[0]) : r.closed.length + ' tabs')) + ' closed. New tab reopens ' + (r.closed.length === 1 ? 'it' : 'them') + '.', before);
  }
  function reopenTab() { var r = TabModel.reopen(st.tabs); if (!r.id) { toast('No closed tab to reopen.'); return; } st.active = r.id; tabsApply(r.tabs, w(r.id) + ' reopened.'); }
  // The tab menu: right-click, Shift F10 or the Menu key on a tab. Filtered by the menu's own search.
  function tabMenu(id, x, y) {
    closePop();
    var t = tabsNow(), g = TabModel.groupOf(t, id), pinned = t.pinned.indexOf(id) >= 0, label = w(id);
    var items = [['pin', pinned ? 'Unpin' : 'Pin', 'Pin', 'P'], ['close', 'Close', 'Close', 'Ctrl W'], ['others', 'Close others', 'Close', ''], ['right', 'Close to the right', 'ArrowRight', ''], ['newgroup', 'Add to a new group', 'TabPlus', 'G']]
      .concat(t.groups.filter(function (x) { return !g || x.id !== g.id; }).map(function (x) { return ['to:' + x.id, 'Move to group: ' + x.name, 'SwapHorizontal', '']; }))
      .concat(g ? [['ungroup', 'Remove from group ' + g.name, 'Eraser', '']] : [])
      .concat([['reopen', 'Reopen closed tab', 'Restore', 'Ctrl Shift T'], ['find', 'Find and close tabs by pattern', 'Magnify', ''], ['element', 'Appearance and locks of this tab', 'FormatPaint', '']]);
    var p = document.createElement('div'); p.className = 'popover'; p.setAttribute('role', 'menu'); p.setAttribute('aria-label', 'Tab menu for ' + label);
    p.innerHTML = '<div class="bs mu" style="padding:6px 10px">' + esc(label) + (g ? ' · ' + esc(g.name) : '') + '</div>' + findField('tabmq', w('filterMenu'), '') + items.map(function (i) { var off = pinned && i[0] === 'close'; return '<button class="mi" role="menuitem" data-tma="' + esc(i[0]) + '" data-name="' + esc(i[1]) + '"' + (off ? ' disabled title="Pinned tabs do not close"' : '') + '>' + icon(i[2], 's') + '<span class="bm">' + esc(i[1]) + '</span>' + (i[3] ? '<span class="kbd">' + i[3] + '</span>' : '') + '</button>'; }).join('');
    $('#app').appendChild(p);
    var r = p.getBoundingClientRect(); p.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; p.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    $('#tabmq').focus();
    $('#tabmq').addEventListener('input', function () { var m = matcher(this.value); $$('.mi', p).forEach(function (b) { b.hidden = !m.test(b.dataset.name); }); });
    p.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { var bs = $$('.mi:not([hidden]):not([disabled]),#tabmq', p); var i = bs.indexOf(document.activeElement); var n = bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]; if (n) n.focus(); e.preventDefault(); }
    });
    p.addEventListener('click', function (e) { var b = e.target.closest('[data-tma]'); if (b && !b.disabled) act(b.dataset.tma); });
    function act(a) {
      closePop();
      var before = JSON.parse(JSON.stringify(st.tabs));
      if (a === 'pin') tabsApply(TabModel.pin(st.tabs, id, !pinned), label + (pinned ? ' unpinned.' : ' pinned: it stays open and comes first.'));
      else if (a === 'close') closeTabs([id]);
      else if (a === 'others') { var ro = TabModel.closeOthers(st.tabs, id); if (!ro.closed.length) { toast('No other tab to close.'); return; } st.active = id; tabsApply(ro.tabs, ro.closed.length + ' other tabs closed.', before); }
      else if (a === 'right') { var rr = TabModel.closeRight(st.tabs, id, st.active); if (!rr.closed.length) { toast('No tab to the right.'); return; } tabsApply(rr.tabs, rr.closed.length + ' tab' + (rr.closed.length === 1 ? '' : 's') + ' to the right closed.', before); }
      else if (a === 'newgroup') groupNameDialog('Add ' + label + ' to a new group', '', function (name) { var ng = TabModel.newGroup(st.tabs, id, name); tabsApply(ng.tabs, label + ' is in the new group ' + name + '. Drag a tab onto its label to add it.', before); });
      else if (a.indexOf('to:') === 0) tabsApply(TabModel.moveTo(st.tabs, id, a.slice(3)), label + ' moved.', before);
      else if (a === 'ungroup') tabsApply(TabModel.ungroup(st.tabs, id), label + ' is out of its group.', before);
      else if (a === 'reopen') reopenTab();
      else if (a === 'find') findTabs('');
      else if (a === 'element') { var el = $('#t-' + id); if (el) { var rc = el.getBoundingClientRect(); menuFor(el, rc.left + 12, rc.bottom); } }
    }
  }
  function groupNameDialog(title, value, done) {
    dialog(title, '<label class="fld"><span class="ll">Group name</span><input class="input" id="tgname" maxlength="40" value="' + esc(value) + '" autocomplete="off"></label><div class="row" style="gap:8px"><span class="grow"></span><button class="btn text" data-act="dlg-close">' + L('cancel') + '</button><button class="btn fill" id="tgok">' + L('done') + '</button></div>', { focus: '#tgname' });
    var ok = function () { var v = $('#tgname').value.trim(); if (!v) { toast('Name the group first.'); return; } closeDialog(); done(v); };
    $('#tgok').addEventListener('click', ok); $('#tgname').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
  }
  // The group label's own menu: fold, rename, colour, ungroup, close the group.
  function groupMenu(gid, x, y) {
    closePop();
    var g = tabsNow().groups.filter(function (z) { return z.id === gid; })[0]; if (!g) return;
    var items = [['fold', g.folded ? 'Open the group' : 'Fold the group'], ['rename', 'Rename the group']].concat(TabModel.COLORS.filter(function (c) { return c !== g.color; }).map(function (c) { return ['color:' + c, 'Colour: ' + c]; })).concat([['ungroup', 'Ungroup: keep its tabs open'], ['close', 'Close the group\'s ' + g.tabs.length + ' tabs']]);
    var p = document.createElement('div'); p.className = 'popover'; p.setAttribute('role', 'menu'); p.setAttribute('aria-label', 'Group menu for ' + g.name);
    p.innerHTML = '<div class="bs mu" style="padding:6px 10px">' + esc(g.name) + '</div>' + items.map(function (i) { return '<button class="mi" role="menuitem" data-gma="' + esc(i[0]) + '"><span class="bm">' + esc(i[1]) + '</span></button>'; }).join('');
    $('#app').appendChild(p);
    var r = p.getBoundingClientRect(); p.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; p.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    var first = p.querySelector('.mi'); if (first) first.focus();
    p.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { var bs = $$('.mi', p); var i = bs.indexOf(document.activeElement); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); e.preventDefault(); } });
    p.addEventListener('click', function (e) {
      var b = e.target.closest('[data-gma]'); if (!b) return; var a = b.dataset.gma, before = JSON.parse(JSON.stringify(st.tabs)); closePop();
      if (a === 'fold') tabsApply(TabModel.setGroup(st.tabs, gid, { folded: !g.folded }));
      else if (a === 'rename') groupNameDialog('Rename ' + g.name, g.name, function (name) { tabsApply(TabModel.setGroup(st.tabs, gid, { name: name })); });
      else if (a.indexOf('color:') === 0) tabsApply(TabModel.setGroup(st.tabs, gid, { color: a.slice(6) }));
      else if (a === 'ungroup') tabsApply(TabModel.removeGroup(st.tabs, gid), 'Group ' + g.name + ' ungrouped; its tabs stay open.', before);
      else if (a === 'close') { var r2 = TabModel.closeGroup(st.tabs, gid); tabsApply(r2.tabs, r2.closed.length + ' tabs of ' + g.name + ' closed. New tab reopens them.', before); }
    });
  }
  // Find and close tabs by pattern: the full pattern workbench works in its search box.
  function findTabs(q0) {
    dialog('Find and close tabs', findField('tabfq', 'Find tabs by name or group', q0 || '') + '<p class="bs mu" id="tabfn" role="status" aria-live="polite"></p><div id="tabfl" class="cmd-list"></div>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap"><span class="bs mu grow">Asks first, and can be undone. Pinned tabs stay open.</span><button class="btn tonal" id="tabfall" disabled>Close every match</button></div>', { focus: '#tabfq' });
    var armed = false;
    function hits() { var m = matcher($('#tabfq').value); return { m: m, list: m.ok ? TabModel.find(st.tabs, m.test, function (t) { return w(t); }) : [] }; }
    function draw() {
      var h = hits(), closable = h.list.filter(function (x) { return !x.pinned; });
      armed = false;
      $('#tabfn').textContent = !h.m.ok ? 'This pattern does not work: ' + h.m.error : h.list.length + (h.list.length === 1 ? ' open tab matches' : ' open tabs match') + ($('#tabfq').value ? '' : ': type a name or a pattern');
      $('#tabfl').innerHTML = h.list.map(function (x) { return '<div class="cmd-row" style="cursor:default"><span class="ll grow" style="text-align:left">' + esc(x.label) + (x.group ? '<span class="bs mu"> · ' + esc(x.group) + '</span>' : '') + (x.pinned ? ' <span class="tag">Pinned</span>' : '') + '</span><button class="btn text sm" data-tfgo="' + x.id + '">Go to</button>' + (x.pinned ? '' : '<button class="btn text sm" data-tfclose="' + x.id + '">Close</button>') + '</div>'; }).join('') || (h.m.ok ? '<p class="bm mu">' + L('noMatch') + '</p>' : '');
      var all = $('#tabfall'); all.disabled = !closable.length || !$('#tabfq').value; all.textContent = closable.length ? 'Close all ' + closable.length + ' match' + (closable.length === 1 ? '' : 'es') : 'Close every match'; all.classList.remove('danger');
    }
    $('#tabfq').addEventListener('input', draw);
    $('#ov').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tfgo], [data-tfclose], #tabfall'); if (!b) return;
      if (b.dataset.tfgo) { closeDialog(); st.active = b.dataset.tfgo; save(); render(); return; }
      if (b.dataset.tfclose) { closeTabs([b.dataset.tfclose]); draw(); return; }
      var ids = hits().list.filter(function (x) { return !x.pinned; }).map(function (x) { return x.id; });
      if (!armed) { armed = true; b.textContent = 'Press again to close ' + ids.length + ' tab' + (ids.length === 1 ? '' : 's'); b.classList.add('danger'); return; }
      var pat = $('#tabfq').value; closeDialog(); closeTabs(ids, ids.length + ' tab' + (ids.length === 1 ? '' : 's') + ' matching ' + pat);
    });
    draw();
  }
  // Wiring: the tab menu, middle-click, the group label, dropping a tab on a group label, and keys.
  document.addEventListener('contextmenu', function (e) {
    var tb = e.target.closest && e.target.closest('[data-tab]'), gl = e.target.closest && e.target.closest('[data-tgroup]');
    if (!tb && !gl) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (gl) groupMenu(gl.dataset.tgroup, e.clientX, e.clientY); else tabMenu(tb.dataset.tab, e.clientX, e.clientY);
  }, true);
  document.addEventListener('auxclick', function (e) { var tb = e.button === 1 && e.target.closest && e.target.closest('[data-tab]'); if (tb) { e.preventDefault(); closeTabs([tb.dataset.tab]); } });
  document.addEventListener('mousedown', function (e) { if (e.button === 1 && e.target.closest && e.target.closest('[data-tab]')) e.preventDefault(); });
  document.addEventListener('click', function (e) {
    var gl = e.target.closest && e.target.closest('[data-tgroup]'); if (gl) { var g = tabsNow().groups.filter(function (z) { return z.id === gl.dataset.tgroup; })[0]; if (g) tabsApply(TabModel.setGroup(st.tabs, g.id, { folded: !g.folded })); return; }
    var f = e.target.closest && e.target.closest('[data-act="findtabs"]'); if (f) findTabs('');
  });
  var tabDragged = null;
  document.addEventListener('dragstart', function (e) { var tb = e.target.closest && e.target.closest('[data-tab]'); tabDragged = tb ? tb.dataset.tab : null; });
  document.addEventListener('dragover', function (e) { if (tabDragged && e.target.closest && e.target.closest('[data-tgroup]')) e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    var gl = tabDragged && e.target.closest && e.target.closest('[data-tgroup]'); if (!gl) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var id = tabDragged; tabDragged = null; tabsApply(TabModel.moveTo(st.tabs, id, gl.dataset.tgroup), w(id) + ' added to the group.');
  }, true);
  document.addEventListener('dragend', function () { tabDragged = null; });
  document.addEventListener('keydown', function (e) {
    var ctrlW = e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (e.key === 'w' || e.key === 'W');
    // Ctrl W never closes the window: with a dialog or menu open it closes that instead.
    if ($('#ov') || (e.target.closest && e.target.closest('.popover'))) { if (ctrlW) { e.preventDefault(); if ($('.popover')) closePop(); else closeDialog(); } return; }
    var tb = e.target.closest && e.target.closest('[data-tab]');
    if (tb && ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu')) { e.preventDefault(); e.stopImmediatePropagation(); var r = tb.getBoundingClientRect(); tabMenu(tb.dataset.tab, r.left + 12, r.bottom); return; }
    var gl = e.target.closest && e.target.closest('[data-tgroup]');
    if (gl && ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu')) { e.preventDefault(); e.stopImmediatePropagation(); var r2 = gl.getBoundingClientRect(); groupMenu(gl.dataset.tgroup, r2.left + 12, r2.bottom); return; }
    if (!e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Tab') { e.preventDefault(); st.active = TabModel.next(st.tabs, st.active, e.shiftKey ? -1 : 1); save(); render(); var n = $('#t-' + st.active); if (n) n.focus(); return; }
    if (!e.shiftKey && (e.key === 'w' || e.key === 'W')) { e.preventDefault(); closeTabs([st.active]); return; }
    if (e.shiftKey && (e.key === 't' || e.key === 'T')) { e.preventDefault(); reopenTab(); }
  }, true);
