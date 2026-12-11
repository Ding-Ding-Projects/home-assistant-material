  // ---------- Path drop helper ----------
  // A drop target beside every folder or file path box. The box stays typeable
  // and keeps its Browse button, which remains the keyboard route. kind is
  // 'file' (an existing file, optionally with one of exts), 'folder', or
  // 'newfile' (a file still to be made: dropping a folder keeps the box's file
  // name and moves it into that folder). The real path comes from the preload
  // bridge (webUtils.getPathForFile), and the main process checks it exists and
  // whether it is a folder before the box changes. A refused drop leaves the
  // box as it was and says why.
  function dropHelp(boxId, kind, exts) {
    var what = kind === 'file' ? 'Drop a file' : 'Drop a folder';
    var extText = exts ? ' (' + exts.split(',').map(function (x) { return '.' + x; }).join(', ') + ')' : '';
    return '<div class="drop-help" data-drop-for="' + boxId + '" data-kind="' + kind + '" data-ext="' + (exts || '') + '">' +
      '<span class="drop-text bs">' + what + extText + '</span><span class="drop-msg bs" role="status" aria-live="polite"></span></div>';
  }
  function dropHelperState(el, state, message) {
    el.classList.remove('over', 'good', 'bad');
    if (state) el.classList.add(state);
    el.querySelector('.drop-msg').textContent = message || '';
  }
  function joinPath(folder, name) {
    var sep = folder.indexOf('\\') >= 0 || /^[A-Za-z]:/.test(folder) ? '\\' : '/';
    return folder.replace(/[\\/]+$/, '') + sep + name;
  }
  function dropOnHelper(el, files) {
    if (el.dataset.kind === 'pack') { qpDrop(el, files); return; }
    var box = document.getElementById(el.dataset.dropFor);
    var bad = function (reason) { dropHelperState(el, 'bad', reason + ' The box was not changed.'); };
    if (!box) return;
    if (!files || files.length !== 1) { bad(files && files.length > 1 ? 'Drop one item only; ' + files.length + ' were dropped.' : 'Nothing was dropped.'); return; }
    if (DEMO) { bad('In the app this fills the box with the dropped path.'); return; }
    var p = API.pathOf ? API.pathOf(files[0]) : '';
    if (!p) { bad('That item has no path on this computer.'); return; }
    var kind = el.dataset.kind;
    var exts = el.dataset.ext ? el.dataset.ext.split(',') : [];
    API.pathKind(p).then(function (info) {
      if (!info.exists) { bad('Nothing exists at ' + p + '.'); return; }
      var value = p;
      if (kind === 'file') {
        if (info.dir) { bad('That is a folder; this box takes a file.'); return; }
        if (exts.length && !exts.some(function (x) { return p.toLowerCase().endsWith('.' + x); })) {
          bad('This box takes ' + exts.map(function (x) { return '.' + x; }).join(' or ') + ' files.'); return;
        }
      } else {
        if (!info.dir) { bad('That is a file; this box takes a folder.'); return; }
        if (kind === 'newfile') {
          var name = (box.value || '').split(/[\\/]/).pop();
          if (!name) { bad('Type a file name in the box first.'); return; }
          value = joinPath(p, name);
        }
      }
      box.value = value;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
      dropHelperState(el, 'good', 'Set to ' + value);
    }).catch(function (e) { bad(e.message || String(e)); });
  }
  // Capture phase: a drop on a helper is handled here and never reaches the
  // window-wide drop target, whose overlay steps aside over a helper.
  (function () {
    var helperAt = function (e) { return e.target && e.target.closest ? e.target.closest('.drop-help') : null; };
    var hasFiles = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0; };
    document.addEventListener('dragover', function (e) {
      var h = helperAt(e); if (!h || !hasFiles(e)) return;
      e.preventDefault(); e.stopPropagation();
      Array.prototype.forEach.call(document.querySelectorAll('.dropzone'), function (z) { z.style.display = 'none'; });
      if (!h.classList.contains('over')) dropHelperState(h, 'over', '');
    }, true);
    document.addEventListener('dragleave', function (e) {
      var h = helperAt(e); if (!h || h.contains(e.relatedTarget)) return;
      h.classList.remove('over');
      Array.prototype.forEach.call(document.querySelectorAll('.dropzone'), function (z) { z.style.display = ''; });
    }, true);
    document.addEventListener('drop', function (e) {
      var h = helperAt(e); if (!h) return;
      e.preventDefault(); e.stopPropagation();
      Array.prototype.forEach.call(document.querySelectorAll('.dropzone'), function (z) { z.remove(); });
      dropOnHelper(h, e.dataTransfer && e.dataTransfer.files);
    }, true);
  })();

