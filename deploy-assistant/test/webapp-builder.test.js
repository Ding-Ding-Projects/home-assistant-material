'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const w = require('../src/backend/webapp-builder.js');

function project() {
  let p = w.defaultProject('Plant Swap');
  p.tables = [{ name: 'listings', fields: [{ name: 'title', type: 'text' }, { name: 'distance', type: 'number' }, { name: 'free', type: 'yesno' }], rows: [{ title: 'Monstera cutting', distance: 2, free: false }] }];
  const root = p.pages[0].root.id;
  p = w.insert(p, root, null, w.part('cardlist', { table: 'listings', title: 'title', subtitle: 'distance' }));
  p = w.insert(p, root, null, w.part('form', { table: 'listings', submit: 'Offer a cutting' }));
  p.pages.push({ id: 'about', title: 'About', path: '/about', root: w.part('section', {}, [w.part('heading', { text: 'About <us>' })]) });
  return p;
}

test('a new project is valid and builds', () => {
  const p = w.defaultProject('My app');
  assert.deepEqual(w.validate(p), []);
  assert.ok(w.build(p)['public/pages/home.html']);
});

test('editing returns a new project and leaves the old one for undo', () => {
  const a = w.defaultProject('A');
  const root = a.pages[0].root.id;
  const b = w.insert(a, root, 0, w.part('text', { text: 'Hello' }));
  assert.equal(a.pages[0].root.children.length, 2);
  assert.equal(b.pages[0].root.children.length, 3);
  assert.equal(b.pages[0].root.children[0].props.text, 'Hello');
  const c = w.update(b, b.pages[0].root.children[0].id, { text: 'Hi' });
  assert.equal(b.pages[0].root.children[0].props.text, 'Hello');
  assert.equal(c.pages[0].root.children[0].props.text, 'Hi');
});

test('moving a part works, and a part cannot go inside itself', () => {
  let p = w.defaultProject('A');
  const root = p.pages[0].root.id;
  const inner = p.pages[0].root.children[1];
  p = w.insert(p, root, null, w.part('text', { text: 'last' }));
  const t = p.pages[0].root.children[2].id;
  p = w.move(p, t, inner.id, 0);
  assert.equal(w.find(p, t).parent.id, inner.id);
  assert.throws(() => w.move(p, inner.id, inner.id), /inside itself/);
  assert.throws(() => w.remove(p, root), /cannot be removed/);
  assert.throws(() => w.insert(p, t, 0, w.part('text')), /cannot hold/);
});

test('problems are found: unbound lists, missing fields, images without descriptions, clashing addresses', () => {
  let p = project();
  const root = p.pages[0].root.id;
  p = w.insert(p, root, null, w.part('cardlist', { table: 'nope' }));
  p = w.insert(p, root, null, w.part('cardlist', { table: 'listings', title: 'price' }));
  p = w.insert(p, root, null, w.part('image', { src: '/a.png', alt: '' }));
  p.pages[1].path = '/';
  const text = w.validate(p).map((x) => x.text).join('\n');
  assert.match(text, /not bound to a table/);
  assert.match(text, /shows price, which listings does not have/);
  assert.match(text, /no description for screen readers/);
  assert.match(text, /Two pages use the address \//);
});

test('page text is escaped and links can only be web, mail or local', () => {
  let p = project();
  p = w.insert(p, p.pages[0].root.id, null, w.part('button', { text: '<b>x</b>', href: 'javascript:alert(1)' }));
  const files = w.build(p);
  assert.match(files['public/pages/about.html'], /About &lt;us&gt;/);
  assert.match(files['public/pages/home.html'], /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(files['public/pages/home.html'], /javascript:/);
});

test('the build has the pages, a Dockerfile and a Compose file', () => {
  const f = w.build(project(), { version: 7 });
  for (const k of ['public/pages/home.html', 'public/pages/about.html', 'public/app.css', 'public/app.js', 'public/schema.js', 'server.js', 'package.json', 'Dockerfile', 'compose.yaml', '.dockerignore', 'README.md']) assert.ok(f[k], k);
  assert.match(f.Dockerfile, /^FROM node:22-alpine$/m);
  assert.match(f.Dockerfile, /^USER node$/m);
  assert.match(f.Dockerfile, /HEALTHCHECK .*\/healthz/);
  assert.match(f['compose.yaml'], /image: plant-swap:7/);
  assert.match(f['compose.yaml'], /plant-swap-data:\/data/);
  assert.doesNotMatch(f['public/app.js'], /innerHTML/);
});

test('the built server serves pages and keeps rows, and refuses what it should', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webapp-'));
  for (const [name, text] of Object.entries(w.build(project()))) { const f = path.join(dir, ...name.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'outside public');
  const port = 18000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ['server.js'], { cwd: dir, env: { ...process.env, PORT: String(port), DATA_DIR: path.join(dir, 'data') } });
  try {
    await new Promise((r, j) => { child.stdout.on('data', (d) => /listening/.test(String(d)) && r()); child.on('exit', () => j(new Error('server stopped'))); setTimeout(() => j(new Error('server did not start')), 5000); });
    const req = (method, p, body, headers) => new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => { let s = ''; res.on('data', (d) => (s += d)); res.on('end', () => resolve({ status: res.statusCode, body: s, headers: res.headers })); });
      r.on('error', reject); if (body) r.write(body); r.end();
    });
    const home = await req('GET', '/');
    assert.equal(home.status, 200);
    assert.match(home.body, /<title>Home · Plant Swap<\/title>/);
    assert.match(home.headers['content-security-policy'], /script-src 'self'/);
    assert.equal((await req('GET', '/about')).status, 200);
    assert.equal((await req('GET', '/healthz')).body, 'ok');
    assert.deepEqual(JSON.parse((await req('GET', '/api/listings')).body).map((r) => r.title), ['Monstera cutting']);
    const made = await req('POST', '/api/listings', JSON.stringify({ title: 'Pothos', distance: '5', free: true, admin: true }), { 'content-type': 'application/json' });
    assert.equal(made.status, 201);
    const row = JSON.parse(made.body);
    assert.equal(row.distance, 5);
    assert.equal(row.admin, undefined);
    assert.equal(JSON.parse((await req('GET', '/api/listings')).body)[0].title, 'Pothos');
    assert.ok(fs.existsSync(path.join(dir, 'data', 'listings.json')));
    assert.equal((await req('POST', '/api/listings', 'x'.repeat(20000))).status, 413);
    assert.equal((await req('POST', '/api/listings', '[1]')).status, 400);
    assert.equal((await req('POST', '/api/nope', '{}')).status, 404);
    assert.equal((await req('DELETE', '/api/listings')).status, 405);
    assert.equal((await req('GET', '/..%2fsecret.txt')).status, 404);
    assert.equal((await req('GET', '/../server.js')).status, 404);
  } finally { child.kill(); }
});

test('a project file round-trips, and an unknown file is refused', () => {
  const p = project();
  assert.deepEqual(w.parse(JSON.stringify(p)), p);
  assert.throws(() => w.parse('{"format":5}'), /not a web app project/);
});

test('colours must be hex, and a bad one never reaches the styles', () => {
  const p = w.defaultProject('A');
  p.tokens.primary = 'red;}body{display:none';
  assert.ok(w.validate(p).some((x) => x.where === 'tokens.primary'));
  assert.doesNotMatch(w.css(p.tokens), /display:none/);
  assert.match(w.css(p.tokens), /--primary:#1f5e3a/);
});

test('the canvas keeps its styles under one class and marks each part', () => {
  const c = w.canvas(w.defaultProject('A'));
  for (const line of c.css.split('\n').filter(Boolean)) assert.match(line, /^(\.wb-canvas|@media[^{]+\{\.wb-canvas)/, line);
  assert.match(c.html, /data-node="n[0-9a-f]{10}" data-type="section"/);
  assert.doesNotMatch(w.build(w.defaultProject('A'))['public/pages/home.html'], /data-node/);
});

test('the page copy of the builder is the same core and needs no Node to edit', () => {
  const fs2 = require('node:fs'), vm = require('node:vm');
  const code = fs2.readFileSync(require('node:path').join(__dirname, '..', 'src', 'renderer', 'webapp-core.js'), 'utf8');
  const win = { crypto: globalThis.crypto };
  vm.runInNewContext(code, { window: win, globalThis: win, Uint8Array, Array, JSON, Math, String, Number, Object, Set, Error, crypto: globalThis.crypto });
  const core = win.WebappCore;
  const p = core.defaultProject('Page app');
  const q = core.insert(p, p.pages[0].root.id, null, core.part('text', { text: 'From the page' }));
  assert.match(core.build(q)['public/pages/home.html'], /From the page/);
  assert.throws(() => core.host.open('x.webapp.json'), /not available in the page/);
});

test('an HTML page is imported as parts, and what cannot be is listed by name', () => {
  const html = '<!doctype html><html><head><title>Bake Sale</title><script>steal()</script></head><body>' +
    '<nav><a href="/">Home</a><a href="/menu">Menu &amp; prices</a></nav>' +
    '<header><h1>Bake Sale</h1><p>Fresh <b>bread</b> &amp; cakes</p><a class="btn" href="#s">Sign up</a></header>' +
    '<div class="cards"><div><img src="b.jpg" alt="Bread"><h3>Bread</h3></div><div><h3>Cakes</h3></div></div>' +
    '<iframe src="https://example.org/map"></iframe><form><input name="e"><button>Count me in</button></form>' +
    '<script>var s = "<h1>not a heading</h1>";</script><table><tr><td>1</td></tr></table></body></html>';
  const r = w.importHtml(html);
  assert.equal(r.title, 'Bake Sale');
  assert.deepEqual(r.read, { navigation: 1, heading: 3, text: 1, button: 1, section: 1, image: 1, columns: 1, form: 1 });
  assert.deepEqual(r.skipped, ['2 × a script', 'an embedded page (iframe) (https://example.org/map)', 'a table of fixed data']);
  const flat = []; (function f(n) { flat.push(n.type + ':' + (n.props.text || '')); (n.children || []).forEach(f); })(r.root);
  assert.ok(flat.includes('text:Fresh bread & cakes'));
  assert.ok(!flat.some((x) => /not a heading/.test(x)));
  const nav = (function f(n) { return n.type === 'nav' ? n : (n.children || []).map(f).find(Boolean); })(r.root);
  assert.deepEqual(nav.props.links, [{ text: 'Home', href: '/' }, { text: 'Menu & prices', href: '/menu' }]);
  const p = w.defaultProject('X'); p.pages.push({ id: 'imported', title: 'Imported', path: '/imported', root: r.root });
  assert.deepEqual(w.validate(p).map((x) => x.text), ['Imported: a form is not bound to a table.']);
});

test('unclosed and odd markup is read without throwing', () => {
  const r = w.importHtml('<div class="row"><p>One<p>Two</div><h2>Tail<img src=x.png alt=pic></h2><<<>');
  assert.ok(r.root.children.length >= 1);
  assert.ok(w.importHtml('').root);
});

test('comparing two versions lists each added, removed, changed and moved part, and each can be put back', () => {
  const base = project();
  const root = base.pages[0].root;
  const hero = root.children[1], heading = hero.children[0], list = root.children[2];
  let d = w.update(base, heading.id, { text: 'Free cuttings' });
  d = w.insert(d, root.id, 0, w.part('text', { text: 'New banner' }));
  d = w.remove(d, list.id);
  d = w.move(d, hero.children[1].id, root.id, 1);
  d.tokens.primary = '#000000';
  const ch = w.compareProjects(base, d);
  const kinds = ch.map((c) => c.kind + ':' + (c.prop || c.what.split(' ')[0])).sort();
  assert.deepEqual(kinds, ['added:text', 'changed:primary', 'changed:text', 'moved:text', 'removed:cardlist']);
  assert.ok(ch.some((c) => c.kind === 'changed' && c.prop === 'text' && c.from === heading.props.text && c.to === 'Free cuttings'));
  let back = d;
  for (const kind of ['added', 'changed', 'removed', 'moved']) for (const c of w.compareProjects(base, back).filter((x) => x.kind === kind)) back = w.restoreChange(base, back, c);
  assert.deepEqual(w.compareProjects(base, back), []);
});
