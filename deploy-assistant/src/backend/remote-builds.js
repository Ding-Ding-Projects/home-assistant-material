'use strict';
// Installer studio: remote builds on GitHub Actions.
//
// The person's own repository runs the build. The app writes two things into the local copy
// of that repository: the generated scripts (with every source path made relative to the
// repository, so the runner finds the files) and a workflow file. The person commits and
// pushes them as usual; this app never pushes. A build is then started with a
// workflow_dispatch call through the GitHub API, using a token the person provides, and its
// jobs and artifacts are read back until it finishes. Artifacts are downloaded only when
// asked, and each is checked by SHA-256.
//
// Nothing here runs unless the person presses the button; tests pass a fake fetch.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const studio = require('./installer-studio');

const API = 'https://api.github.com';
const REMOTE_TARGETS = ['inno', 'nsis', 'wix', 'zip'];
const SCRIPTS_DIR = 'installer-studio';
const WORKFLOW_FILE = 'installer-studio.yml';
const REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const REF = /^[A-Za-z0-9._\/-]{1,200}$/;

function checkRepo(repo) { if (!REPO.test(String(repo || '')) || /\.\./.test(repo)) throw new Error('Name the repository as owner/name, such as you/weather-board.'); return repo; }
function checkRef(ref) { if (!REF.test(String(ref || '')) || /\.\.|^\/|\/$/.test(ref)) throw new Error('Name the branch, such as main.'); return ref; }
function checkToken(token) { if (typeof token !== 'string' || !/^[A-Za-z0-9_]{20,255}$/.test(token)) throw new Error('Paste a GitHub token: a fine-grained token with Actions read and write on this repository.'); return token; }

/**
 * The project as the runner sees it: every source is made relative to the scripts folder in
 * the repository. Files outside the repository folder cannot be seen there and are listed.
 */
function forRepository(project, repoDir) {
  const p = JSON.parse(JSON.stringify(project));
  const outside = [];
  const root = path.win32.resolve(repoDir);
  const rel = (abs) => {
    const r = path.win32.relative(root, path.win32.resolve(abs));
    if (!r || r.startsWith('..') || path.win32.isAbsolute(r)) return null;
    return '..\\' + r;
  };
  p.files = p.files.map((f) => { const r = rel(f.source); if (!r) { outside.push(f.source); return f; } return { ...f, source: r }; });
  for (const k of ['icon']) if (p.product[k]) { const r = rel(p.product[k]); if (r) p.product[k] = r; else outside.push(p.product[k]); }
  if (p.license) { const r = rel(p.license); if (r) p.license = r; else outside.push(p.license); }
  for (const t of Object.keys(p.targets)) if (!REMOTE_TARGETS.includes(t)) p.targets[t] = false;
  return { project: p, outside };
}

const yq = (s) => "'" + String(s).replace(/'/g, "''") + "'";
/** The workflow file: one job for each installer type, each uploading its output and SHA-256 sums. */
function workflowYaml(project) {
  const base = studio.base(project);
  const on = REMOTE_TARGETS.filter((t) => project.targets[t]);
  const L = [
    '# Written by Installer studio in Deploy Assistant for ' + project.product.name.replace(/[\r\n]/g, ' ') + '.',
    '# It builds the installers from the scripts in ' + SCRIPTS_DIR + '/. Started from the app with workflow_dispatch.',
    'name: Installer studio',
    'on:',
    '  workflow_dispatch:',
    '    inputs:',
    '      targets:',
    "        description: 'Installer types to build, separated by spaces'",
    '        required: true',
    '        default: ' + yq(on.join(' ')),
    'permissions:',
    '  contents: read',
    'jobs:',
    '  plan:',
    '    runs-on: ubuntu-latest',
    '    outputs:',
    '      targets: ${{ steps.p.outputs.targets }}',
    '    steps:',
    '      - id: p',
    '        shell: bash',
    '        env:',
    '          TARGETS: ${{ inputs.targets }}',
    "        run: echo \"targets=$(printf '%s\\n' $TARGETS | grep -xE '" + REMOTE_TARGETS.join('|') + "' | jq -R . | jq -cs 'unique')\" >> \"$GITHUB_OUTPUT\"",
    '  build:',
    '    name: build (${{ matrix.target }})',
    '    needs: plan',
    "    if: needs.plan.outputs.targets != '[]'",
    '    runs-on: windows-latest',
    '    strategy:',
    '      fail-fast: false',
    '      matrix:',
    '        target: ${{ fromJSON(needs.plan.outputs.targets) }}',
    '    defaults:',
    '      run:',
    '        shell: pwsh',
    '        working-directory: ' + SCRIPTS_DIR,
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - name: Inno Setup',
    "        if: matrix.target == 'inno'",
    '        run: |',
    '          choco install innosetup -y --no-progress',
    '          & "${env:ProgramFiles(x86)}\\Inno Setup 6\\ISCC.exe" install.iss',
    '      - name: NSIS',
    "        if: matrix.target == 'nsis'",
    '        run: |',
    '          choco install nsis -y --no-progress',
    '          New-Item -ItemType Directory -Force output | Out-Null',
    '          & "${env:ProgramFiles(x86)}\\NSIS\\makensis.exe" install.nsi',
    '      - name: WiX',
    "        if: matrix.target == 'wix'",
    '        run: |',
    '          dotnet tool install --global wix --version 5.0.2',
    '          New-Item -ItemType Directory -Force output | Out-Null',
    '          wix build Product.wxs -arch x64 -o output\\' + base + '.msi',
    '      - name: Portable zip',
    "        if: matrix.target == 'zip'",
    '        run: |',
    '          $stage = New-Item -ItemType Directory -Force (Join-Path $env:RUNNER_TEMP "zip")',
    '          foreach ($e in (Get-Content zip-entries.json -Raw | ConvertFrom-Json)) {',
    '            $to = Join-Path $stage $e.name',
    '            New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null',
    '            Copy-Item -LiteralPath $e.source -Destination $to',
    '          }',
    '          New-Item -ItemType Directory -Force output | Out-Null',
    '          Compress-Archive -Path (Join-Path $stage "*") -DestinationPath output\\' + base + '-portable.zip',
    '      - name: SHA-256 of each output',
    '        run: Get-ChildItem output -File | ForEach-Object { "$((Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower())  $($_.Name)" } | Set-Content output\\SHA256SUMS.txt',
    '      - uses: actions/upload-artifact@v4',
    '        with:',
    '          name: installer-${{ matrix.target }}',
    '          path: ' + SCRIPTS_DIR + '/output/',
    '          if-no-files-found: error',
    ''
  ];
  return L.join('\n');
}

/** Writes the scripts and the workflow into the local copy of the repository; nothing is pushed. */
function writeIntoRepository(project, repoDir, projectFile) {
  if (!repoDir || !fs.existsSync(path.join(repoDir, '.git'))) throw new Error('Choose the folder of a git repository: the local copy of the one on GitHub.');
  const { project: p, outside } = forRepository(project, repoDir);
  if (outside.length) throw Object.assign(new Error(outside.length + ' file' + (outside.length === 1 ? ' is' : 's are') + ' outside the repository, so GitHub cannot see ' + (outside.length === 1 ? 'it' : 'them') + ': ' + outside.slice(0, 3).join('; ') + (outside.length > 3 ? '; …' : '') + '. Move them into the repository or build on this computer.'), { outside });
  if (!REMOTE_TARGETS.some((t) => p.targets[t])) throw new Error('Turn on Inno Setup, NSIS, WiX or the portable zip: those build on GitHub. The others build on this computer.');
  const scripts = studio.generate(p, { projectFile: projectFile ? path.basename(projectFile) : '' });
  const dir = path.join(repoDir, SCRIPTS_DIR), wfDir = path.join(repoDir, '.github', 'workflows');
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(wfDir, { recursive: true });
  const written = [];
  const put = (f, text) => { if (fs.existsSync(f) && fs.readFileSync(f, 'utf8') !== text) fs.copyFileSync(f, f + '.previous'); fs.writeFileSync(f, text); written.push(f); };
  for (const [name, text] of Object.entries(scripts)) if (/\.(iss|nsi|wxs|json)$/.test(name)) put(path.join(dir, name), text);
  put(path.join(wfDir, WORKFLOW_FILE), workflowYaml(p));
  return { written, targets: REMOTE_TARGETS.filter((t) => p.targets[t]) };
}

// ----- The GitHub API
class RemoteBuilds {
  constructor(o = {}) {
    this.fetch = o.fetch || ((...a) => fetch(...a));
    this.now = o.now || (() => Date.now());
    this.sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  }
  headers(token) { return { Authorization: 'Bearer ' + checkToken(token), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'ham-deploy-assistant' }; }
  async call(token, method, url, body) {
    const r = await this.fetch(API + url, { method, headers: { ...this.headers(token), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
    if (r.status === 401) throw new Error('GitHub did not accept the token. Make a new one and paste it again.');
    if (r.status === 403 || r.status === 404) {
      let msg = ''; try { msg = (await r.json()).message || ''; } catch { msg = ''; }
      throw new Error(r.status === 404 ? 'GitHub found no such repository, workflow or run for this token. Check the name, and that .github/workflows/' + WORKFLOW_FILE + ' is pushed to that branch.' : 'GitHub refused: ' + (msg || 'the token lacks Actions write on this repository') + '.');
    }
    if (r.status >= 400) { let msg = ''; try { msg = (await r.json()).message || ''; } catch { msg = ''; } throw new Error('GitHub answered ' + r.status + (msg ? ': ' + msg : '') + '.'); }
    if (r.status === 204) return null;
    return r.json();
  }

  /** Starts the workflow on ref and finds the run it made. */
  async dispatch({ token, repo, ref, targets }) {
    checkRepo(repo); checkRef(ref);
    const list = (targets || []).filter((t) => REMOTE_TARGETS.includes(t));
    if (!list.length) throw new Error('Choose at least one installer type that builds on GitHub.');
    const since = this.now();
    const res = await this.call(token, 'POST', '/repos/' + repo + '/actions/workflows/' + WORKFLOW_FILE + '/dispatches', { ref, inputs: { targets: list.join(' ') } });
    if (res && res.workflow_run_id) return this.run({ token, repo, id: res.workflow_run_id });
    // The dispatch answers without the run, so the newest run made since then is it.
    for (let i = 0; i < 10; i++) {
      await this.sleep(i ? 3000 : 1500);
      const r = await this.call(token, 'GET', '/repos/' + repo + '/actions/workflows/' + WORKFLOW_FILE + '/runs?event=workflow_dispatch&branch=' + encodeURIComponent(ref) + '&per_page=5');
      const run = (r.workflow_runs || []).filter((x) => Date.parse(x.created_at) >= since - 10000).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
      if (run) return this.summarise(repo, run, []);
    }
    throw new Error('GitHub accepted the build but its run did not appear within half a minute. It may still start; look on the repository\'s Actions page.');
  }
  summarise(repo, run, jobs) {
    return {
      repo, id: run.id, url: run.html_url, status: run.status, conclusion: run.conclusion, createdAt: run.created_at, updatedAt: run.updated_at,
      jobs: jobs.map((j) => ({ name: j.name, status: j.status, conclusion: j.conclusion, startedAt: j.started_at, completedAt: j.completed_at, failedSteps: (j.steps || []).filter((s) => s.conclusion === 'failure').map((s) => s.name) }))
    };
  }
  /** One look at a run and its jobs. */
  async run({ token, repo, id }) {
    checkRepo(repo); if (!/^\d+$/.test(String(id))) throw new Error('That is not a run number.');
    const run = await this.call(token, 'GET', '/repos/' + repo + '/actions/runs/' + id);
    const jobs = await this.call(token, 'GET', '/repos/' + repo + '/actions/runs/' + id + '/jobs?per_page=50');
    return this.summarise(repo, run, (jobs && jobs.jobs) || []);
  }
  async artifacts({ token, repo, id }) {
    checkRepo(repo);
    const r = await this.call(token, 'GET', '/repos/' + repo + '/actions/runs/' + id + '/artifacts?per_page=50');
    return ((r && r.artifacts) || []).map((a) => ({ id: a.id, name: a.name, size: a.size_in_bytes, expired: !!a.expired }));
  }
  /** Downloads one artifact into outDir under a free name and checks it by SHA-256. */
  async download({ token, repo, artifactId, outDir }) {
    checkRepo(repo); if (!/^\d+$/.test(String(artifactId))) throw new Error('That is not an artifact.');
    if (!outDir || !fs.existsSync(outDir)) throw new Error('Choose where the installers go.');
    const meta = await this.call(token, 'GET', '/repos/' + repo + '/actions/artifacts/' + artifactId);
    const r = await this.fetch(API + '/repos/' + repo + '/actions/artifacts/' + artifactId + '/zip', { headers: this.headers(token), redirect: 'manual' });
    let body = r;
    // GitHub answers with a short-lived address of the file; the token is not sent there.
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location');
      if (!loc || !/^https:\/\//.test(loc)) throw new Error('GitHub gave no download address.');
      body = await this.fetch(loc, { headers: { 'User-Agent': 'ham-deploy-assistant' } });
    }
    if (!body.ok) throw new Error('The download stopped with ' + body.status + '.');
    const bytes = Buffer.from(await body.arrayBuffer());
    if (meta && meta.size_in_bytes && bytes.length !== meta.size_in_bytes) throw new Error('The download is ' + bytes.length + ' bytes, not the ' + meta.size_in_bytes + ' GitHub listed. Nothing was kept.');
    const safe = String((meta && meta.name) || 'artifact').replace(/[^A-Za-z0-9._-]+/g, '_');
    let file = path.join(outDir, safe + '.zip');
    for (let i = 1; fs.existsSync(file); i++) file = path.join(outDir, safe + ' (' + i + ').zip');
    fs.writeFileSync(file, bytes, { flag: 'wx' });
    return { file, size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  }
  /** Looks again until the run finishes, calling onUpdate with each look. */
  async follow({ token, repo, id, onUpdate, every = 10000, limit = 360 }) {
    for (let i = 0; i < limit; i++) {
      const s = await this.run({ token, repo, id });
      if (onUpdate) onUpdate(s);
      if (s.status === 'completed') return s;
      await this.sleep(every);
    }
    throw new Error('The run is still going after an hour. It keeps going on GitHub; look again later.');
  }
}

module.exports = { RemoteBuilds, forRepository, workflowYaml, writeIntoRepository, checkRepo, checkRef, checkToken, REMOTE_TARGETS, SCRIPTS_DIR, WORKFLOW_FILE, API };
