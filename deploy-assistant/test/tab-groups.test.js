'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const part = fs.readFileSync(path.join(__dirname, '../src/renderer/parts/tab-groups.js'), 'utf8');
const block = part.slice(part.indexOf('// TabModel start'), part.indexOf('// TabModel end'));
const ctx = {};
vm.runInNewContext(block + '\nthis.TabModel = TabModel;', ctx);
const M = ctx.TabModel;
const plain = (x) => JSON.parse(JSON.stringify(x));
const base = () => ({ open: ['deploy', 'build', 'log', 'hosts', 'settings'], pinned: [], offered: [], groups: [], closed: [] });

test('pinned tabs come first and never close', () => {
  let t = M.pin(base(), 'settings', true);
  assert.deepEqual(plain(M.order(t, 'deploy')), ['settings', 'deploy', 'build', 'log', 'hosts']);
  const r = M.closeOthers(t, 'deploy');
  assert.deepEqual(plain(r.tabs.open), ['deploy', 'settings']);
  assert.deepEqual(plain(r.closed), ['build', 'log', 'hosts']);
  t = M.pin(t, 'settings', false);
  assert.deepEqual(plain(t.pinned), []);
});

test('close to the right follows the strip order', () => {
  const r = M.closeRight(base(), 'build', 'deploy');
  assert.deepEqual(plain(r.closed), ['log', 'hosts', 'settings']);
});

test('one tab always stays open', () => {
  const r = M.close({ open: ['deploy'], pinned: [], groups: [], closed: [] }, ['deploy']);
  assert.deepEqual(plain(r.tabs.open), ['deploy']);
  assert.equal(r.closed.length, 0);
});

test('reopen brings back the last closed tab, newest first', () => {
  let r = M.close(base(), ['log']);
  r = M.close(r.tabs, ['hosts']);
  const a = M.reopen(r.tabs);
  assert.equal(a.id, 'hosts');
  const b = M.reopen(a.tabs);
  assert.equal(b.id, 'log');
  assert.equal(M.reopen(b.tabs).id, null);
});

test('groups keep their tabs together and fold to the label', () => {
  let r = M.newGroup(base(), 'build', 'Builds');
  let t = M.moveTo(r.tabs, 'log', r.group);
  t = M.moveTo(t, 'settings', r.group);
  const strip = M.strip(t, 'deploy');
  assert.deepEqual(plain(strip.map((x) => x.tab || 'G:' + x.group.name)), ['deploy', 'G:Builds', 'build', 'log', 'settings', 'hosts']);
  t = M.setGroup(t, r.group, { folded: true });
  assert.deepEqual(plain(M.strip(t, 'deploy').map((x) => x.tab || 'G')), ['deploy', 'G', 'hosts']);
  // A folded group still shows the tab you are on.
  assert.deepEqual(plain(M.strip(t, 'log').map((x) => x.tab || 'G')), ['deploy', 'G', 'log', 'hosts']);
});

test('a tab is in one group at most; pinning takes it out', () => {
  const a = M.newGroup(base(), 'build', 'One');
  const b = M.newGroup(a.tabs, 'build', 'Two');
  assert.equal(b.tabs.groups.length, 1);
  assert.equal(b.tabs.groups[0].name, 'Two');
  const t = M.pin(b.tabs, 'build', true);
  assert.equal(t.groups.length, 0);
});

test('closing a group closes its tabs; ungrouping keeps them open', () => {
  let r = M.newGroup(base(), 'build', 'Builds');
  const t = M.moveTo(r.tabs, 'log', r.group);
  const closed = M.closeGroup(t, r.group);
  assert.deepEqual(plain(closed.closed), ['build', 'log']);
  const kept = M.removeGroup(t, r.group);
  assert.equal(kept.open.length, 5);
  assert.equal(kept.groups.length, 0);
});

test('find matches tab names and group names, by text or pattern', () => {
  const r = M.newGroup(base(), 'hosts', 'Remote');
  const re = /^(build|log)/i;
  const hits = M.find(r.tabs, (s) => re.test(s), (id) => id);
  assert.deepEqual(plain(hits.map((h) => h.id)), ['build', 'log']);
  const byGroup = M.find(r.tabs, (s) => s === 'Remote', (id) => id);
  assert.deepEqual(plain(byGroup.map((h) => h.id)), ['hosts']);
});

test('Ctrl Tab order wraps around the strip', () => {
  assert.equal(M.next(base(), 'settings', 1), 'deploy');
  assert.equal(M.next(base(), 'deploy', -1), 'settings');
});

test('bad saved data is cleaned up', () => {
  const t = M.norm({ open: ['deploy', 'deploy', 'gone'], pinned: ['nope'], groups: [{ id: 'g1', name: 'x', color: 'neon', tabs: ['deploy', 'missing'] }], closed: ['deploy'] }, ['deploy', 'build']);
  assert.deepEqual(plain(t.open), ['deploy']);
  assert.deepEqual(plain(t.pinned), []);
  assert.deepEqual(plain(t.closed), []);
  assert.equal(t.groups[0].color, 'blue');
});

test('every tab search box uses the pattern workbench field', () => {
  assert.match(part, /findField\('tabfq'/);
  assert.match(part, /findField\('tabmq'/);
  const tail = fs.readFileSync(path.join(__dirname, '../src/renderer/parts/tail.js'), 'utf8');
  assert.match(tail, /findField\('ntq'/);
  const app = fs.readFileSync(path.join(__dirname, '../src/renderer/app.js'), 'utf8');
  assert.match(app, /var TabModel = \(function/);
});
