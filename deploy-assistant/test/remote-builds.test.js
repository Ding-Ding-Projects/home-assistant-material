'use strict';
// Remote builds on GitHub Actions. Every call goes to a fake fetch: no test reaches GitHub.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const studio = require('../src/backend/installer-studio');
const rb = require('../src/backend/remote-builds');

const TOKEN = 'github_pat_' + 'A'.repeat(40);
function project(repo) {
  const p = studio.defaultProject('Weather Board');
  p.product.version = '2.4.0';
  p.files = [{ source: repo + '\\publish\\WeatherBoard.exe' }, { source: repo + '\\publish\\runtimes\\x.dll', to: '{app}\\runtimes' }];
  p.product.mainProgram = '{app}\\WeatherBoard.exe';
  return p;
}
function reply(status, body, headers = {}) {
  return { status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] || null }, json: async () => body, arrayBuffer: async () => (Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body))) };
}
function fake(routes) {
  const calls = [];
  const f = async (url, o = {}) => {
    calls.push({ url, method: o.method || 'GET', headers: o.headers || {}, body: o.body ? JSON.parse(o.body) : undefined });
    for (const [re, fn] of routes) if (re.test(url)) return fn(url, o);
    throw new Error('Unexpected call to ' + url);
  };
  f.calls = calls;
  return f;
}

test('sources are made relative to the repository, and files outside it are listed', () => {
  const p = project('C:\\src\\weather');
  p.files.push({ source: 'D:\\elsewhere\\extra.dll' });
  const r = rb.forRepository(p, 'C:\\src\\weather');
  assert.equal(r.project.files[0].source, '..\\publish\\WeatherBoard.exe');
  assert.equal(r.project.files[1].to, '{app}\\runtimes');
  assert.deepEqual(r.outside, ['D:\\elsewhere\\extra.dll']);
  // Types that need tools GitHub runners lack are left to this computer.
  assert.equal(r.project.targets.squirrel, false);
  assert.equal(r.project.targets.inno, true);
  assert.equal(p.files[0].source, 'C:\\src\\weather\\publish\\WeatherBoard.exe');
});

test('the workflow runs one job per chosen type and checks the typed list before using it', () => {
  const y = rb.workflowYaml(project('C:\\r'));
  assert.match(y, /workflow_dispatch:/);
  assert.match(y, /TARGETS: \$\{\{ inputs\.targets \}\}/);
  assert.match(y, /grep -xE 'inno\|nsis\|wix\|zip'/);
  assert.match(y, /fromJSON\(needs\.plan\.outputs\.targets\)/);
  assert.match(y, /actions\/upload-artifact@v4/);
  assert.match(y, /SHA256SUMS\.txt/);
  assert.match(y, /permissions:\n  contents: read/);
  // The typed input never reaches a shell line directly.
  assert.doesNotMatch(y, /run: .*\$\{\{ inputs/);
});

test('the scripts and workflow are written into the repository folder, never pushed', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-repo-'));
  fs.mkdirSync(path.join(repo, '.git'));
  const p = project(repo.replace(/\//g, '\\'));
  p.files = p.files.map((f) => ({ ...f, source: path.win32.join(repo.replace(/\//g, '\\'), f.source.slice(repo.length + 1)) }));
  const r = rb.writeIntoRepository(p, repo, 'WeatherBoard.isproj.json');
  const names = r.written.map((f) => path.relative(repo, f).split(path.sep).join('/')).sort();
  assert.deepEqual(names, ['.github/workflows/installer-studio.yml', 'installer-studio/Product.wxs', 'installer-studio/install.iss', 'installer-studio/install.nsi', 'installer-studio/zip-entries.json']);
  assert.match(fs.readFileSync(path.join(repo, 'installer-studio', 'install.iss'), 'utf8'), /Source: "\.\.\\publish\\WeatherBoard\.exe"/);
  assert.throws(() => rb.writeIntoRepository(p, os.tmpdir()), /git repository/);
});

test('names and tokens are checked before anything is sent', async () => {
  const f = fake([]);
  const b = new rb.RemoteBuilds({ fetch: f, sleep: async () => {} });
  await assert.rejects(b.dispatch({ token: TOKEN, repo: 'not a repo', ref: 'main', targets: ['inno'] }), /owner\/name/);
  await assert.rejects(b.dispatch({ token: TOKEN, repo: 'you/app', ref: '../x', targets: ['inno'] }), /branch/);
  await assert.rejects(b.dispatch({ token: 'short', repo: 'you/app', ref: 'main', targets: ['inno'] }), /GitHub token/);
  await assert.rejects(b.dispatch({ token: TOKEN, repo: 'you/app', ref: 'main', targets: ['squirrel'] }), /at least one/);
  assert.equal(f.calls.length, 0);
});

test('a build is started with workflow_dispatch and its new run is found', async () => {
  let now = Date.parse('2026-12-12T10:00:00Z');
  const f = fake([
    [/\/dispatches$/, () => reply(204)],
    [/\/workflows\/installer-studio\.yml\/runs\?/, () => reply(200, { workflow_runs: [
      { id: 1, created_at: '2026-12-11T09:00:00Z', status: 'completed', html_url: 'https://github.com/you/app/actions/runs/1' },
      { id: 2, created_at: '2026-12-12T10:00:02Z', status: 'queued', html_url: 'https://github.com/you/app/actions/runs/2' }] })]
  ]);
  const b = new rb.RemoteBuilds({ fetch: f, sleep: async () => {}, now: () => now });
  const run = await b.dispatch({ token: TOKEN, repo: 'you/app', ref: 'main', targets: ['inno', 'wix', 'squirrel'] });
  assert.equal(run.id, 2);
  assert.equal(run.status, 'queued');
  const d = f.calls[0];
  assert.equal(d.method, 'POST');
  assert.equal(d.url, 'https://api.github.com/repos/you/app/actions/workflows/installer-studio.yml/dispatches');
  assert.deepEqual(d.body, { ref: 'main', inputs: { targets: 'inno wix' } });
  assert.equal(d.headers.Authorization, 'Bearer ' + TOKEN);
  assert.equal(d.headers['X-GitHub-Api-Version'], '2022-11-28');
});

test('a run is read with its jobs and the steps that failed', async () => {
  const f = fake([
    [/\/runs\/7$/, () => reply(200, { id: 7, status: 'completed', conclusion: 'failure', html_url: 'u' })],
    [/\/runs\/7\/jobs/, () => reply(200, { jobs: [{ name: 'build (inno)', status: 'completed', conclusion: 'success', steps: [] }, { name: 'build (wix)', status: 'completed', conclusion: 'failure', steps: [{ name: 'WiX', conclusion: 'failure' }] }] })]
  ]);
  const b = new rb.RemoteBuilds({ fetch: f, sleep: async () => {} });
  const r = await b.run({ token: TOKEN, repo: 'you/app', id: 7 });
  assert.equal(r.conclusion, 'failure');
  assert.deepEqual(r.jobs.map((j) => [j.name, j.conclusion, j.failedSteps]), [['build (inno)', 'success', []], ['build (wix)', 'failure', ['WiX']]]);
});

test('GitHub refusing the token is said plainly', async () => {
  const b = new rb.RemoteBuilds({ fetch: fake([[/./, () => reply(401, { message: 'Bad credentials' })]]), sleep: async () => {} });
  await assert.rejects(b.run({ token: TOKEN, repo: 'you/app', id: 1 }), /did not accept the token/);
});

test('an artifact is downloaded without sending the token to the storage host, and checked by SHA-256', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-out-'));
  const zip = Buffer.from('PK fake zip bytes');
  const f = fake([
    [/\/artifacts\/9$/, () => reply(200, { id: 9, name: 'installer-inno', size_in_bytes: zip.length })],
    [/\/artifacts\/9\/zip$/, () => reply(302, null, { location: 'https://storage.example/blob?sig=1' })],
    [/^https:\/\/storage\.example\//, () => reply(200, zip)]
  ]);
  const b = new rb.RemoteBuilds({ fetch: f, sleep: async () => {} });
  const r = await b.download({ token: TOKEN, repo: 'you/app', artifactId: 9, outDir: out });
  assert.equal(path.basename(r.file), 'installer-inno.zip');
  assert.equal(r.sha256, crypto.createHash('sha256').update(zip).digest('hex'));
  const storage = f.calls.find((c) => c.url.startsWith('https://storage.example/'));
  assert.equal(storage.headers.Authorization, undefined);
  // Never overwrites an earlier download.
  const again = await b.download({ token: TOKEN, repo: 'you/app', artifactId: 9, outDir: out });
  assert.equal(path.basename(again.file), 'installer-inno (1).zip');
});

test('following a run looks again until it completes', async () => {
  let n = 0;
  const f = fake([
    [/\/runs\/3$/, () => reply(200, { id: 3, status: ++n < 3 ? 'in_progress' : 'completed', conclusion: n < 3 ? null : 'success' })],
    [/\/runs\/3\/jobs/, () => reply(200, { jobs: [] })]
  ]);
  const seen = [];
  const b = new rb.RemoteBuilds({ fetch: f, sleep: async () => {} });
  const r = await b.follow({ token: TOKEN, repo: 'you/app', id: 3, onUpdate: (s) => seen.push(s.status) });
  assert.equal(r.conclusion, 'success');
  assert.deepEqual(seen, ['in_progress', 'in_progress', 'completed']);
});
