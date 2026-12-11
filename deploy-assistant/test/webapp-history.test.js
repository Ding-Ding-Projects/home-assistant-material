'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const w = require('../src/backend/webapp-builder.js');
const { WebappHistory } = require('../src/backend/webapp-history.js');

test('each save is a commit, unchanged saves add nothing, and any version comes back', async () => {
  const h = new WebappHistory(fs.mkdtempSync(path.join(os.tmpdir(), 'wah-')));
  let p = w.defaultProject('Plant Swap');
  const a = await h.record(p, 'First save');
  assert.equal(a.committed, true);
  assert.equal((await h.record(p, 'Same again')).committed, false);
  p = w.update(p, p.pages[0].root.children[1].children[0].id, { text: 'Free cuttings' });
  await h.record(p, 'Changed the heading\nwith a second line');
  const list = await h.list('plant-swap');
  assert.deepEqual(list.map((x) => x.message), ['Changed the heading with a second line', 'First save']);
  const first = await h.get('plant-swap', list[1].id);
  assert.equal(first.pages[0].root.children[1].children[0].props.text, 'Plant Swap');
  assert.ok(fs.existsSync(path.join(h.dir('plant-swap'), '.git')));
});

test('history is kept only under its own folder, and odd names are refused', async () => {
  const h = new WebappHistory(fs.mkdtempSync(path.join(os.tmpdir(), 'wah-')));
  assert.throws(() => h.dir('../escape'), /valid short name/);
  await assert.rejects(h.get('plant-swap', 'HEAD; rm -rf /'), /not a saved version/);
  assert.deepEqual(await h.list('never-saved'), []);
});

test('without git the reason is given', async () => {
  const h = new WebappHistory(fs.mkdtempSync(path.join(os.tmpdir(), 'wah-')), { git: async () => { throw new Error('Git is not installed on this computer, so saves are not kept as history.'); } });
  await assert.rejects(h.record(w.defaultProject('A'), 'x'), /Git is not installed/);
});
