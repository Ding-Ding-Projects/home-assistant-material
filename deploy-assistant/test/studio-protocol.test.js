'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { fileFor, SCHEME } = require('../src/backend/studio-protocol');

const root = path.resolve('/srv/studio');

test('the scheme name is the one the renderer frames', () => assert.strictEqual(SCHEME, 'ham-studio'));

test('the root and index map to index.html', () => {
  assert.strictEqual(fileFor('ham-studio://studio/', root), path.join(root, 'index.html'));
  assert.strictEqual(fileFor('ham-studio://studio/index.html', root), path.join(root, 'index.html'));
});

test('files under the folder are served', () => {
  assert.strictEqual(fileFor('ham-studio://studio/assets/a.js?x=1', root), path.join(root, 'assets', 'a.js'));
});

test('nothing outside the folder is served', () => {
  for (const u of ['ham-studio://studio/../secret', 'ham-studio://studio/%2e%2e/%2e%2e/etc/passwd', 'ham-studio://studio/assets/..%2f..%2fx', 'ham-studio://studio/..%5c..%5cx']) {
    const f = fileFor(u, root);
    assert.ok(f === null || f.startsWith(root + path.sep), u + ' -> ' + f);
  }
  assert.strictEqual(fileFor('not a url', root), null);
});
