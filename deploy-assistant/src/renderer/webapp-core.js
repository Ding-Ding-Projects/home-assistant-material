// Written by build-renderer.js from src/backend/webapp-builder.js.
(function () {
  var module = { exports: {} };
  var require = function (n) { throw new Error(n + ' is not available in the page.'); };
'use strict';
// Web app builder: one project file (.webapp.json) describes a small web app as pages of
// parts, design tokens and data tables. From it come the built app (pages, styles, a
// small script and a dependency-free Node server), a Dockerfile and a Compose file, so
// every deploy target runs the same container. Plain data in, text out.
// The same file runs in the browser (the project page): only the file-side calls in
// `host` need Node, and they load it when called.

const FORMAT = 1;
const PART_TYPES = ['section', 'columns', 'nav', 'heading', 'text', 'image', 'button', 'cardlist', 'table', 'form'];
const CONTAINERS = ['section', 'columns'];
const FIELD_TYPES = ['text', 'number', 'image', 'date', 'yesno'];
const NODE_IMAGE = 'node:22-alpine';

const id = () => 'n' + Array.from(globalThis.crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('');

function part(type, props, children) {
  if (!PART_TYPES.includes(type)) throw new Error('There is no part called ' + type + '.');
  const n = { id: id(), type, props: { ...(DEFAULT_PROPS[type] || {}), ...(props || {}) } };
  if (CONTAINERS.includes(type)) n.children = children || [];
  return n;
}
const DEFAULT_PROPS = {
  section: { background: 'surface', padding: 24 },
  columns: { count: 3, gap: 16 },
  nav: { links: [] },
  heading: { text: 'Heading', level: 1 },
  text: { text: 'Text' },
  image: { src: '', alt: '' },
  button: { text: 'Button', href: '#' },
  cardlist: { table: '', title: '', subtitle: '', image: '', limit: 12 },
  table: { table: '', limit: 50 },
  form: { table: '', submit: 'Send' }
};

function defaultProject(name) {
  const n = String(name || 'My web app').trim() || 'My web app';
  return {
    format: FORMAT,
    name: n,
    slug: slugify(n),
    tokens: { primary: '#1f5e3a', onPrimary: '#ffffff', surface: '#ffffff', onSurface: '#1b1c1e', container: '#e7f2ea', radius: 14, font: 'system-ui, sans-serif' },
    pages: [{ id: 'home', title: 'Home', path: '/', root: part('section', { padding: 0 }, [part('nav', { links: [{ text: 'Home', href: '/' }] }), part('section', { background: 'container' }, [part('heading', { text: n }), part('text', { text: 'Describe what this app is for.' })])]) }],
    tables: [],
    deploy: { port: 8080 }
  };
}
function slugify(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'web-app'; }

// ----- Editing: each returns a new project, so undo is keeping the old one.
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function walk(node, fn, parent = null) { fn(node, parent); (node.children || []).forEach((c) => walk(c, fn, node)); }
function find(project, nodeId) {
  for (const pg of project.pages) { let hit = null; walk(pg.root, (n, parent) => { if (n.id === nodeId) hit = { node: n, parent, page: pg }; }); if (hit) return hit; }
  return null;
}
function insert(project, parentId, index, node) {
  const p = clone(project), at = find(p, parentId);
  if (!at) throw new Error('That place is not in the project.');
  if (!at.node.children) throw new Error('A ' + at.node.type + ' cannot hold other parts.');
  const i = index == null ? at.node.children.length : Math.max(0, Math.min(index, at.node.children.length));
  at.node.children.splice(i, 0, clone(node));
  return p;
}
function remove(project, nodeId) {
  const p = clone(project), at = find(p, nodeId);
  if (!at) throw new Error('That part is not in the project.');
  if (!at.parent) throw new Error('A page\'s outer section cannot be removed.');
  at.parent.children = at.parent.children.filter((c) => c.id !== nodeId);
  return p;
}
function move(project, nodeId, parentId, index) {
  const at = find(project, nodeId);
  if (!at) throw new Error('That part is not in the project.');
  let inside = false; walk(at.node, (n) => { if (n.id === parentId) inside = true; });
  if (inside) throw new Error('A part cannot go inside itself.');
  const node = clone(at.node);
  return insert(remove(project, nodeId), parentId, index, node);
}
function update(project, nodeId, props) {
  const p = clone(project), at = find(p, nodeId);
  if (!at) throw new Error('That part is not in the project.');
  at.node.props = { ...at.node.props, ...props };
  return p;
}

// ----- Checking
function validate(p) {
  const out = [], add = (where, text) => out.push({ where, text });
  if (!p || p.format !== FORMAT) { add('format', 'This is not a web app project (format ' + FORMAT + ').'); return out; }
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(p.slug)) add('slug', 'The short name must be lower-case letters, numbers and dashes.');
  const paths = new Set();
  for (const pg of p.pages) {
    if (!/^\/([a-z0-9-]+\/?)*$/.test(pg.path)) add('pages.' + pg.id, pg.title + ': the address must look like /about.');
    if (paths.has(pg.path)) add('pages.' + pg.id, 'Two pages use the address ' + pg.path + '.');
    paths.add(pg.path);
    walk(pg.root, (n) => {
      if (['cardlist', 'table', 'form'].includes(n.type)) {
        const t = p.tables.find((x) => x.name === n.props.table);
        if (!t) add(n.id, pg.title + ': a ' + n.type + ' is not bound to a table.');
        else for (const k of ['title', 'subtitle', 'image']) if (n.props[k] && !t.fields.some((f) => f.name === n.props[k])) add(n.id, pg.title + ': the ' + n.type + ' shows ' + n.props[k] + ', which ' + t.name + ' does not have.');
      }
      if (n.type === 'image' && n.props.src && !n.props.alt) add(n.id, pg.title + ': an image has no description for screen readers.');
      if (n.type === 'heading' && !(n.props.level >= 1 && n.props.level <= 6)) add(n.id, pg.title + ': a heading level must be 1 to 6.');
    });
  }
  for (const t of p.tables) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(t.name)) add('tables.' + t.name, 'A table name must be lower-case letters, numbers and underscores: ' + t.name + '.');
    for (const f of t.fields) if (!FIELD_TYPES.includes(f.type)) add('tables.' + t.name, t.name + '.' + f.name + ' has an unknown type.');
  }
  for (const k of ['primary', 'onPrimary', 'surface', 'onSurface', 'container']) if (!HEX.test(p.tokens[k])) add('tokens.' + k, 'The colour ' + k + ' must be a hex colour such as #1f5e3a.');
  if (!(p.deploy.port >= 1024 && p.deploy.port <= 65535)) add('deploy.port', 'The port must be between 1024 and 65535.');
  return out;
}

// ----- Building
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const safeHref = (h) => (/^(https?:|mailto:|\/|#)/i.test(String(h || '')) ? String(h) : '#');
const BG = { surface: 'var(--surface)', container: 'var(--container)', primary: 'var(--primary)' };

// With edit on, each part is wrapped so the builder's canvas can select it; the deployed
// app never has the wrappers.
function renderNode(n, o) {
  const inner = renderPart(n, o);
  if (!o || !o.edit) return inner;
  const sel = o.selected === n.id ? ' wb-sel' : '';
  return '<div class="wb-node' + sel + '" data-node="' + esc(n.id) + '" data-type="' + esc(n.type) + '" tabindex="0" role="button" aria-label="' + esc(n.type + (n.props.text ? ': ' + String(n.props.text).slice(0, 40) : '')) + '"' + (o.selected === n.id ? ' aria-pressed="true"' : '') + '>' + inner + '</div>';
}
function renderPart(n, o) {
  const p = n.props;
  const kids = () => (n.children || []).map((c) => renderNode(c, o)).join('');
  switch (n.type) {
    case 'section': return '<section class="w-section" style="background:' + (BG[p.background] || BG.surface) + ';padding:' + (+p.padding || 0) + 'px"' + (p.background === 'primary' ? ' data-on-primary' : '') + '>' + kids() + (o && o.edit && !(n.children || []).length ? '<p class="wb-empty">Empty section: drop a part here</p>' : '') + '</section>';
    case 'columns': return '<div class="w-columns" style="--cols:' + Math.max(1, Math.min(6, +p.count || 1)) + ';gap:' + (+p.gap || 0) + 'px">' + kids() + '</div>';
    case 'nav': return '<nav class="w-nav" aria-label="Main">' + (p.links || []).map((l) => '<a href="' + esc(safeHref(l.href)) + '">' + esc(l.text) + '</a>').join('') + '</nav>';
    case 'heading': { const l = Math.max(1, Math.min(6, +p.level || 1)); return '<h' + l + '>' + esc(p.text) + '</h' + l + '>'; }
    case 'text': return '<p>' + esc(p.text) + '</p>';
    case 'image': return p.src ? '<img src="' + esc(safeHref(p.src).replace(/^#$/, '')) + '" alt="' + esc(p.alt) + '" loading="lazy">' : '';
    case 'button': return '<a class="w-button" href="' + esc(safeHref(p.href)) + '">' + esc(p.text) + '</a>';
    case 'cardlist': return '<div class="w-cards" data-table="' + esc(p.table) + '" data-title="' + esc(p.title) + '" data-subtitle="' + esc(p.subtitle) + '" data-image="' + esc(p.image) + '" data-limit="' + (+p.limit || 12) + '" aria-live="polite"></div>';
    case 'table': return '<div class="w-table" data-table="' + esc(p.table) + '" data-limit="' + (+p.limit || 50) + '" aria-live="polite"></div>';
    case 'form': return '<form class="w-form" data-table="' + esc(p.table) + '"><div class="w-fields"></div><button type="submit">' + esc(p.submit) + '</button><p class="w-msg" role="status"></p></form>';
    default: return '';
  }
}

const HEX = /^#[0-9a-fA-F]{3,8}$/;
function css(t) {
  const d = defaultProject('x').tokens, c = (k) => (HEX.test(t[k]) ? t[k] : d[k]);
  return [':root{--primary:' + c('primary') + ';--on-primary:' + c('onPrimary') + ';--surface:' + c('surface') + ';--on-surface:' + c('onSurface') + ';--container:' + c('container') + ';--radius:' + Math.max(0, Math.min(48, +t.radius || 0)) + 'px}',
    'body{margin:0;font-family:' + String(t.font).replace(/[;{}<>]/g, '') + ';color:var(--on-surface);background:var(--surface)}',
    '.w-section{display:flex;flex-direction:column;gap:12px}', '[data-on-primary]{color:var(--on-primary)}',
    '.w-columns{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr))}', '@media (max-width:700px){.w-columns{grid-template-columns:1fr}}',
    '.w-nav{display:flex;gap:16px;flex-wrap:wrap;padding:14px 18px;background:var(--primary)}', '.w-nav a{color:var(--on-primary);font-weight:600;text-decoration:none}',
    '.w-button,.w-form button{display:inline-block;padding:10px 18px;border-radius:999px;background:var(--primary);color:var(--on-primary);text-decoration:none;font:inherit;border:0;cursor:pointer;width:max-content}',
    '.w-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}', '.w-card{border-radius:var(--radius);background:var(--container);padding:10px}', '.w-card img{width:100%;border-radius:calc(var(--radius) - 4px);aspect-ratio:16/9;object-fit:cover}',
    '.w-table table{border-collapse:collapse;width:100%}', '.w-table th,.w-table td{text-align:left;padding:8px;border-bottom:1px solid #0002}',
    '.w-fields{display:grid;gap:10px;max-width:480px}', '.w-fields label{display:flex;flex-direction:column;gap:4px}', '.w-fields input{font:inherit;padding:10px;border-radius:10px;border:1px solid #0004}',
    'img{max-width:100%}', 'h1,h2,h3{margin:0}', '@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}'].join('\n') + '\n';
}

// The page script: reads tables from /api/<table> and writes rows through forms. Text goes
// in with textContent, so no row can add markup to the page.
const CLIENT = `(function () {
  var S = window.__SCHEMA__ || {};
  function get(t) { return fetch('/api/' + encodeURIComponent(t)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function fail(box) { box.textContent = 'Could not load this list.'; }
  document.querySelectorAll('.w-cards').forEach(function (box) {
    var d = box.dataset;
    get(d.table).then(function (rows) {
      box.textContent = '';
      if (!rows.length) { box.appendChild(el('p', 'Nothing here yet.')); return; }
      rows.slice(0, +d.limit).forEach(function (r) {
        var c = el('article', null, 'w-card');
        if (d.image && r[d.image]) { var i = el('img'); i.src = String(r[d.image]); i.alt = ''; c.appendChild(i); }
        if (d.title) c.appendChild(el('b', r[d.title]));
        if (d.subtitle) c.appendChild(el('div', r[d.subtitle]));
        box.appendChild(c);
      });
    }, function () { fail(box); });
  });
  document.querySelectorAll('.w-table').forEach(function (box) {
    var t = S[box.dataset.table] || [];
    get(box.dataset.table).then(function (rows) {
      var tb = el('table'), h = el('tr');
      t.forEach(function (f) { h.appendChild(el('th', f.name)); });
      tb.appendChild(h);
      rows.slice(0, +box.dataset.limit).forEach(function (r) { var tr = el('tr'); t.forEach(function (f) { tr.appendChild(el('td', r[f.name] == null ? '' : String(r[f.name]))); }); tb.appendChild(tr); });
      box.textContent = ''; box.appendChild(tb);
    }, function () { fail(box); });
  });
  document.querySelectorAll('.w-form').forEach(function (form) {
    var t = S[form.dataset.table] || [], box = form.querySelector('.w-fields'), msg = form.querySelector('.w-msg');
    t.forEach(function (f, i) {
      var l = el('label'), id = 'f-' + form.dataset.table + '-' + i; l.htmlFor = id; l.appendChild(el('span', f.name));
      var inp = el('input'); inp.id = id; inp.name = f.name; inp.type = f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'yesno' ? 'checkbox' : 'text';
      l.appendChild(inp); box.appendChild(l);
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var row = {}; t.forEach(function (f) { var i = form.elements[f.name]; row[f.name] = f.type === 'yesno' ? i.checked : f.type === 'number' ? (i.value === '' ? null : +i.value) : i.value; });
      fetch('/api/' + encodeURIComponent(form.dataset.table), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(row) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); msg.textContent = 'Saved.'; form.reset(); }, function () { msg.textContent = 'Not saved. Try again.'; })
        .catch(function () { msg.textContent = 'Not saved. Try again.'; });
    });
  });
})();
`;

// The server: static pages plus /api/<table> backed by one JSON file per table in /data.
// No dependencies. Bodies are capped, names are checked against the schema, and only the
// schema's fields are kept from a posted row.
function serverJs(p) {
  const schema = Object.fromEntries(p.tables.map((t) => [t.name, t.fields]));
  const routes = Object.fromEntries(p.pages.map((pg) => [pg.path.replace(/\/$/, '') || '/', 'pages/' + pg.id + '.html']));
  return `'use strict';
// Written by the web app builder from ${p.slug}.webapp.json. Edit the project, not this file.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const SCHEMA = ${JSON.stringify(schema)};
const ROUTES = ${JSON.stringify(routes)};
const SEED = ${JSON.stringify(Object.fromEntries(p.tables.map((t) => [t.name, t.rows || []])))};
const PUBLIC = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'content-security-policy': "default-src 'self'; img-src 'self' data: https:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" };
fs.mkdirSync(DATA, { recursive: true });
function rows(t) { const f = path.join(DATA, t + '.json'); try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return SEED[t] ? SEED[t].slice() : []; } }
function save(t, list) { const f = path.join(DATA, t + '.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(list)); fs.renameSync(f + '.tmp', f); }
function send(res, code, type, body) { res.writeHead(code, { 'content-type': type, ...HEADERS }); res.end(body); }
function clean(t, input) {
  const out = {};
  for (const f of SCHEMA[t]) {
    const v = input[f.name];
    if (v == null || v === '') { out[f.name] = null; continue; }
    if (f.type === 'number') { const n = Number(v); out[f.name] = Number.isFinite(n) ? n : null; }
    else if (f.type === 'yesno') out[f.name] = v === true;
    else out[f.name] = String(v).slice(0, 2000);
  }
  return out;
}
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://local');
  if (url.pathname === '/healthz') return send(res, 200, 'text/plain', 'ok');
  const api = /^\\/api\\/([a-z][a-z0-9_]{0,39})$/.exec(url.pathname);
  if (api) {
    const t = api[1];
    if (!SCHEMA[t]) return send(res, 404, 'application/json', '{"error":"no such table"}');
    if (req.method === 'GET') return send(res, 200, 'application/json', JSON.stringify(rows(t).slice(-500).reverse()));
    if (req.method === 'POST') {
      let body = '', size = 0;
      req.on('data', (d) => { size += d.length; if (size <= 16384) body += d; else if (!res.headersSent) { res.setHeader('connection', 'close'); res.on('finish', () => req.destroy()); send(res, 413, 'application/json', '{"error":"too large"}'); } });
      req.on('end', () => {
        if (res.writableEnded) return;
        let input; try { input = JSON.parse(body); } catch { return send(res, 400, 'application/json', '{"error":"not JSON"}'); }
        if (!input || typeof input !== 'object' || Array.isArray(input)) return send(res, 400, 'application/json', '{"error":"not a row"}');
        const list = rows(t); const row = clean(t, input); row.created = new Date().toISOString();
        list.push(row); if (list.length > 10000) list.splice(0, list.length - 10000);
        save(t, list); send(res, 201, 'application/json', JSON.stringify(row));
      });
      return;
    }
    return send(res, 405, 'application/json', '{"error":"method not allowed"}');
  }
  const route = ROUTES[url.pathname.replace(/\\/$/, '') || '/'];
  const rel = route || decodeURIComponent(url.pathname).replace(/^\\/+/, '');
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404, 'text/plain', 'Not found');
  fs.readFile(file, (err, data) => err ? send(res, 404, 'text/plain', 'Not found') : send(res, 200, TYPES[path.extname(file)] || 'application/octet-stream', data));
}).listen(Number(process.env.PORT) || ${p.deploy.port}, () => console.log('${p.slug} listening on ' + (Number(process.env.PORT) || ${p.deploy.port})));
`;
}

function pageHtml(p, pg) {
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>' + esc(pg.title + ' · ' + p.name) + '</title>\n<link rel="stylesheet" href="/app.css">\n</head>\n<body>\n<main>' + renderNode(pg.root) + '</main>\n<script src="/schema.js"></script>\n<script src="/app.js"></script>\n</body>\n</html>\n';
}

function dockerfile(p) {
  return ['# Written by the web app builder from ' + p.slug + '.webapp.json.', 'FROM ' + NODE_IMAGE, 'WORKDIR /srv/app', 'COPY server.js package.json ./', 'COPY public ./public',
    'ENV NODE_ENV=production PORT=' + p.deploy.port + ' DATA_DIR=/data', 'RUN mkdir -p /data && chown node:node /data', 'USER node', 'VOLUME ["/data"]', 'EXPOSE ' + p.deploy.port,
    'HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:' + p.deploy.port + '/healthz || exit 1', 'CMD ["node", "server.js"]', ''].join('\n');
}
function compose(p, version) {
  return ['# Written by the web app builder from ' + p.slug + '.webapp.json.', 'services:', '  app:', '    build: .', '    image: ' + p.slug + ':' + (version || 'latest'), '    restart: unless-stopped',
    '    ports:', '      - "' + p.deploy.port + ':' + p.deploy.port + '"', '    volumes:', '      - ' + p.slug + '-data:/data', 'volumes:', '  ' + p.slug + '-data:', ''].join('\n');
}

// Every file of the built app, keyed by its path inside the build folder.
function build(p, o = {}) {
  const problems = validate(p);
  if (problems.length) throw new Error('Fix the project first: ' + problems.map((x) => x.text).join(' '));
  const files = {};
  for (const pg of p.pages) files['public/pages/' + pg.id + '.html'] = pageHtml(p, pg);
  files['public/app.css'] = css(p.tokens);
  files['public/app.js'] = CLIENT;
  files['public/schema.js'] = 'window.__SCHEMA__ = ' + JSON.stringify(Object.fromEntries(p.tables.map((t) => [t.name, t.fields]))) + ';\n';
  files['server.js'] = serverJs(p);
  files['package.json'] = JSON.stringify({ name: p.slug, version: '1.0.' + (o.version || 0), private: true, description: p.name, main: 'server.js', scripts: { start: 'node server.js' }, engines: { node: '>=20' } }, null, 2) + '\n';
  files['Dockerfile'] = dockerfile(p);
  files['compose.yaml'] = compose(p, o.version);
  files['.dockerignore'] = 'data\nnode_modules\n';
  files['README.md'] = '# ' + p.name + '\n\nBuilt by the web app builder.\n\n- Run with Docker: `docker compose up -d --build`, then open http://localhost:' + p.deploy.port + '.\n- Run with Node 20 or later: `node server.js`.\n- Data is kept in the `' + p.slug + '-data` volume (or `./data` without Docker).\n';
  return files;
}

function parse(text) {
  const p = JSON.parse(text);
  if (!p || p.format !== FORMAT) throw new Error('This is not a web app project (format ' + FORMAT + ').');
  const d = defaultProject(p.name);
  return { ...d, ...p, tokens: { ...d.tokens, ...p.tokens }, deploy: { ...d.deploy, ...p.deploy }, tables: p.tables || [], pages: p.pages && p.pages.length ? p.pages : d.pages };
}

// ----- Importing an HTML page
// A small reader, not a browser: it only turns tags into a tree, and nothing in the page
// is run. Elements without a matching part are listed by name instead of being imported.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const unent = (t) => t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m));
function htmlToTree(html) {
  const root = { tag: '#root', attrs: {}, children: [] }, stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>|([^<]+|<)/gi;
  let m;
  html = String(html).slice(0, 2000000);
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[5] != null) { const t = unent(m[5]); if (t.trim()) top.children.push({ text: t }); continue; }
    if (m[1]) { const tag = m[1].toLowerCase(); for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === tag) { stack.length = i; break; } continue; }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase(), attrs = {};
    (m[3] || '').replace(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g, (x, k, a, b, c) => { attrs[k.toLowerCase()] = unent(a != null ? a : b != null ? b : c != null ? c : ''); return ''; });
    const el = { tag, attrs, children: [] };
    top.children.push(el);
    if (RAW.has(tag)) { const close = new RegExp('</' + tag + '\\s*>', 'ig'); close.lastIndex = re.lastIndex; const c = close.exec(html); el.raw = html.slice(re.lastIndex, c ? c.index : html.length); re.lastIndex = c ? close.lastIndex : html.length; continue; }
    if (!VOID.has(tag) && !m[4]) stack.push(el);
  }
  return root;
}
const textOf = (n) => (n.text != null ? n.text : (n.children || []).map(textOf).join(' ')).replace(/\s+/g, ' ').trim();
const SKIP = { script: 'a script', iframe: 'an embedded page (iframe)', table: 'a table of fixed data', video: 'a video', audio: 'audio', canvas: 'a drawing canvas', svg: 'an SVG picture', object: 'an embedded object', embed: 'an embedded object', select: 'a drop-down list' };
function importHtml(html) {
  const tree = htmlToTree(html), read = {}, skipped = [];
  const count = (k) => { read[k] = (read[k] || 0) + 1; };
  const body = (function find(n) { if (n.tag === 'body') return n; for (const c of n.children || []) { const f = c.tag && find(c); if (f) return f; } return null; })(tree) || tree;
  const isButton = (n) => n.tag === 'button' || (n.tag === 'a' && (/\b(btn|button|cta)\b/i.test(n.attrs.class || '') || n.attrs.role === 'button'));
  function convert(n) {
    if (n.text != null) { const t = n.text.replace(/\s+/g, ' ').trim(); if (!t) return []; count('text'); return [part('text', { text: t })]; }
    const tag = n.tag;
    if (tag === 'style') return [];
    if (SKIP[tag]) { skipped.push(SKIP[tag] + (n.attrs.src ? ' (' + n.attrs.src + ')' : n.attrs.id ? ' (#' + n.attrs.id + ')' : '')); return []; }
    if (tag === 'head') { (n.children || []).filter((c) => c.tag === 'script' || c.tag === 'style').forEach(convert); return []; }
    if (['meta', 'link', 'title', 'noscript', 'template', 'br', 'hr'].includes(tag)) return [];
    if (/^h[1-6]$/.test(tag)) { const t = textOf(n); if (!t) return []; count('heading'); return [part('heading', { text: t, level: +tag[1] })]; }
    if (tag === 'img') { count('image'); return [part('image', { src: n.attrs.src || '', alt: n.attrs.alt || '' })]; }
    if (tag === 'nav') { const links = []; (function walkA(x) { if (x.tag === 'a') links.push({ text: textOf(x), href: x.attrs.href || '#' }); else (x.children || []).forEach(walkA); })(n); count('navigation'); return [part('nav', { links: links.filter((l) => l.text).slice(0, 20) })]; }
    if (isButton(n)) { const t = textOf(n); if (!t) return []; count('button'); return [part('button', { text: t, href: n.attrs.href || '#' })]; }
    if (tag === 'form') { const sub = []; (function f(x) { if (x.tag === 'button' || (x.tag === 'input' && /submit/i.test(x.attrs.type || ''))) sub.push(textOf(x) || x.attrs.value || 'Send'); (x.children || []).forEach(f); })(n); count('form'); return [part('form', { table: '', submit: sub[0] || 'Send' })]; }
    if (['p', 'li', 'blockquote', 'figcaption', 'label', 'dt', 'dd', 'small', 'address'].includes(tag)) {
      const kids = (n.children || []).filter((c) => c.tag && (c.tag === 'img' || SKIP[c.tag] || isButton(c)));
      const t = textOf(n); const out = [];
      if (t && !kids.some(isButton)) { count('text'); out.push(part('text', { text: t })); }
      kids.forEach((c) => out.push(...convert(c)));
      return out;
    }
    const elems = (n.children || []).filter((c) => c.tag);
    const looksLikeColumns = /\b(grid|columns?|row|cards)\b/i.test(n.attrs.class || '') && elems.length >= 2 && elems.length <= 6;
    if (looksLikeColumns) { count('columns'); return [part('columns', { count: elems.length }, elems.map((c) => { const inner = convert(c); return inner.length === 1 && inner[0].children ? inner[0] : part('section', { padding: 8 }, inner); }))]; }
    const kids = (n.children || []).flatMap(convert);
    if (!['section', 'header', 'footer', 'main', 'article', 'aside', 'div', 'body', '#root', 'ul', 'ol', 'figure'].includes(tag)) return kids;
    if (['section', 'header', 'footer', 'main', 'article', 'aside'].includes(tag) && kids.length) { count('section'); return [part('section', { padding: 24 }, kids)]; }
    return kids;
  }
  const head = (function find(n) { if (n.tag === 'head') return n; for (const c of n.children || []) { const f = c.tag && c.tag !== 'body' && find(c); if (f) return f; } return null; })(tree);
  if (head && body !== tree) convert(head);
  const root = part('section', { padding: 0 }, convert(body));
  if (/<style[\s>]/i.test(html) || /\sstyle\s*=/i.test(html)) skipped.push('styles (the project\'s own colours are used)');
  const tally = {}; skipped.forEach((x) => { tally[x] = (tally[x] || 0) + 1; });
  return { root, read, skipped: Object.keys(tally).map((x) => (tally[x] > 1 ? tally[x] + ' × ' + x : x)), title: (function t(n) { if (n.tag === 'title') return (n.raw || '').trim(); for (const c of n.children || []) { if (c.tag) { const f = t(c); if (f) return f; } } return ''; })(tree) };
}

// ----- Comparing two versions of a project
// Parts are matched by id, so a part that moved or changed is still the same part.
function flatten(p) {
  const out = new Map();
  for (const pg of p.pages) walk(pg.root, (n, parent) => out.set(n.id, { page: pg.id, pageTitle: pg.title, parent: parent ? parent.id : null, index: parent ? parent.children.indexOf(n) : 0, node: n }));
  return out;
}
function compareProjects(base, draft) {
  const a = flatten(base), b = flatten(draft), changes = [];
  // Order among the siblings that are in both versions, so an insert or removal nearby is not a move.
  const order = (m, other) => { const pos = new Map(), seen = new Map(); for (const [id, x] of m) { if (!other.has(id) || other.get(id).parent !== x.parent) continue; const k = x.parent; seen.set(k, (seen.get(k) || [])); seen.get(k).push([x.index, id]); } for (const list of seen.values()) list.sort((p, q) => p[0] - q[0]).forEach(([, id], i) => pos.set(id, i)); return pos; };
  const oa = order(a, b), ob = order(b, a);
  const label = (n) => n.type + (n.props.text ? ' "' + String(n.props.text).slice(0, 40) + '"' : '');
  for (const [id, x] of b) {
    const old = a.get(id);
    if (!old) { changes.push({ kind: 'added', id, page: x.pageTitle, what: label(x.node) }); continue; }
    for (const k of new Set([...Object.keys(old.node.props), ...Object.keys(x.node.props)])) {
      const f = JSON.stringify(old.node.props[k]), t = JSON.stringify(x.node.props[k]);
      if (f !== t) changes.push({ kind: 'changed', id, page: x.pageTitle, what: label(x.node), prop: k, from: old.node.props[k], to: x.node.props[k] });
    }
    if (old.parent !== x.parent || oa.get(id) !== ob.get(id)) changes.push({ kind: 'moved', id, page: x.pageTitle, what: label(x.node) });
  }
  for (const [id, x] of a) if (!b.has(id)) changes.push({ kind: 'removed', id, page: x.pageTitle, what: label(x.node), parent: x.parent, index: x.index, node: x.node });
  for (const k of Object.keys({ ...base.tokens, ...draft.tokens })) if (base.tokens[k] !== draft.tokens[k]) changes.push({ kind: 'changed', id: 'tokens', page: 'All pages', what: 'colours and shape', prop: k, from: base.tokens[k], to: draft.tokens[k] });
  return changes;
}
// Puts one change back the way it was in the base version.
function restoreChange(base, draft, change) {
  if (change.kind === 'changed' && change.id === 'tokens') { const p = clone(draft); p.tokens[change.prop] = change.from; return p; }
  if (change.kind === 'changed') { const o = {}; o[change.prop] = change.from; return update(draft, change.id, o); }
  if (change.kind === 'added') return remove(draft, change.id);
  if (change.kind === 'removed') { if (!find(draft, change.parent)) throw new Error('The place it was in is gone too; put that back first.'); return insert(draft, change.parent, change.index, change.node); }
  if (change.kind === 'moved') { const was = flatten(base).get(change.id); return move(draft, change.id, was.parent, was.index); }
  throw new Error('Unknown change.');
}

// The builder's canvas shows the page inside the app, so its styles are kept under one class.
function scopeCss(text, scope) {
  return text.split('\n').map((rule) => {
    const m = /^(@media[^{]+)\{(.*)\}$/.exec(rule);
    if (m) return m[1] + '{' + scopeCss(m[2].replace(/\}(?=.)/g, '}\n'), scope).replace(/\n/g, '') + '}';
    const i = rule.indexOf('{');
    if (i < 0) return rule;
    const sel = rule.slice(0, i).split(',').map((x) => { x = x.trim(); return x === ':root' || x === 'body' ? scope : x === '*' ? scope + ' *' : scope + ' ' + x; }).join(',');
    return sel + rule.slice(i);
  }).join('\n');
}
function canvas(p, pageId, selected) {
  const pg = p.pages.find((x) => x.id === pageId) || p.pages[0];
  return { page: pg.id, html: renderNode(pg.root, { edit: true, selected }), css: scopeCss(css(p.tokens), '.wb-canvas') };
}
const fsx = { readFileSync: (...a) => require('node:fs').readFileSync(...a), writeFileSync: (...a) => require('node:fs').writeFileSync(...a), renameSync: (...a) => require('node:fs').renameSync(...a), existsSync: (...a) => require('node:fs').existsSync(...a), mkdirSync: (...a) => require('node:fs').mkdirSync(...a) };
const pathx = { join: (...a) => require('node:path').join(...a), dirname: (...a) => require('node:path').dirname(...a) };
const host = {
  create: (name) => defaultProject(name),
  open: (file) => parse(fsx.readFileSync(file, 'utf8')),
  save: (file, p) => { const t = file + '.saving'; fsx.writeFileSync(t, JSON.stringify(p, null, 2) + '\n'); fsx.renameSync(t, file); return { file }; },
  validate: (p) => validate(p),
  canvas: (p, pageId, selected) => canvas(p, pageId, selected),
  importHtml: (html) => importHtml(html),
  compare: (base, draft) => compareProjects(base, draft),
  restore: (base, draft, change) => restoreChange(base, draft, change),
  preview: (p, pageId) => { const pg = p.pages.find((x) => x.id === pageId) || p.pages[0]; return { html: renderNode(pg.root), css: scopeCss(css(p.tokens), '.wb-canvas') }; },
  importFile: (file) => { const st = require('node:fs').statSync(file); if (st.size > 2000000) throw new Error('That page is larger than 2 MB.'); return importHtml(require('node:fs').readFileSync(file, 'utf8')); },
  part: (type) => part(type),
  insert: (p, parentId, index, node) => insert(p, parentId, index, node),
  move: (p, nodeId, parentId, index) => move(p, nodeId, parentId, index),
  remove: (p, nodeId) => remove(p, nodeId),
  update: (p, nodeId, props) => update(p, nodeId, props),
  writeBuild: (p, dir) => {
    const files = build(p), written = [];
    for (const [name, text] of Object.entries(files)) { const f = pathx.join(dir, ...name.split('/')); if (fsx.existsSync(f)) throw new Error(name + ' is already in that folder; choose an empty folder.'); }
    for (const [name, text] of Object.entries(files)) { const f = pathx.join(dir, ...name.split('/')); fsx.mkdirSync(pathx.dirname(f), { recursive: true }); fsx.writeFileSync(f, text); written.push(name); }
    return { written };
  }
};
const HOST_CALLS = Object.keys(host);

module.exports = { host, HOST_CALLS, scopeCss, canvas, htmlToTree, importHtml, compareProjects, restoreChange, FORMAT, PART_TYPES, FIELD_TYPES, NODE_IMAGE, DEFAULT_PROPS, defaultProject, part, find, insert, remove, move, update, validate, renderNode, pageHtml, css, serverJs, dockerfile, compose, build, parse, slugify };

  window.WebappCore = module.exports;
})();
