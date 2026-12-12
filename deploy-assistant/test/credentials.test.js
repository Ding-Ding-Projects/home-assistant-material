'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Credentials } = require('../src/backend/credentials');

const enc = (s) => 'x:' + Buffer.from(s).reverse().toString('base64');
const dec = (s) => Buffer.from(s.slice(2), 'base64').reverse().toString();
const T = 'github_pat_' + 'B'.repeat(30);

test('a token is held for the session, never handed back in the status', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cred-')), 'c.json');
  const c = new Credentials(f, { enc, dec });
  const s = c.set('github', T, false);
  assert.deepEqual(s.github, { held: true, remembered: false });
  assert.doesNotMatch(JSON.stringify(s), /github_pat/);
  assert.equal(c.get('github'), T);
  assert.equal(fs.existsSync(f), false);
  assert.throws(() => c.get('fly'), /Paste a Fly\.io token/);
  assert.throws(() => c.set('nope', T), /Unknown kind/);
  assert.throws(() => c.set('github', 'short'), /does not look like/);
});

test('a remembered token is stored encrypted and read back on the next start; forgetting removes it', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cred-')), 'c.json');
  new Credentials(f, { enc, dec }).set('fly', T, true);
  assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /github_pat/);
  const again = new Credentials(f, { enc, dec });
  assert.equal(again.get('fly'), T);
  again.forget('fly');
  assert.equal(fs.existsSync(f), false);
});

test('without an encrypted store a token is not written to disk', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cred-')), 'c.json');
  const c = new Credentials(f, { enc, dec, canEncrypt: () => false });
  assert.throws(() => c.set('github', T, true), /session only/);
  assert.equal(fs.existsSync(f), false);
});
