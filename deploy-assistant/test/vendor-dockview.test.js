'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const dir = path.join(__dirname, '..', 'src', 'renderer', 'vendor');
const prov = JSON.parse(fs.readFileSync(path.join(dir, 'dockview-core.provenance.json'), 'utf8'));

test('dockview-core is pinned by commit, MIT, and matches its recorded hashes', () => {
  assert.match(prov.commit, /^[0-9a-f]{40}$/);
  assert.equal(prov.licence, 'MIT');
  for (const [file, sha] of Object.entries(prov.files)) {
    const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex');
    assert.equal(got, sha, file + ' changed without its provenance being updated');
  }
  assert.match(fs.readFileSync(path.join(dir, 'dockview-core-LICENCE.md'), 'utf8'), /MIT License/);
});

test('the bundle is dockview-core with the material layer; the separately licensed enterprise package is not vendored', () => {
  const js = fs.readFileSync(path.join(dir, 'dockview-core.min.js'), 'utf8');
  assert.match(js, /\* dockview-core\n/);
  assert.match(js, /createMaterialDockview/);
  assert.match(js, /@license MIT/);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => /enterprise/i.test(f)), []);
});

test('the renderer loads it before the app, from this app\'s own files', () => {
  const html = fs.readFileSync(path.join(dir, '..', 'index.html'), 'utf8');
  const at = html.indexOf('vendor/dockview-core.min.js');
  assert.ok(at > 0 && at < html.indexOf('src="app.js"'));
});
