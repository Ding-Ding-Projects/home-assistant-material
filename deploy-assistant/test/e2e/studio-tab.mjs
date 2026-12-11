// Opens the built app, goes to Types and JSON, and checks that quicktype Studio
// starts in its frame and generates types without any outside request.
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node test/e2e/studio-tab.mjs <deploy-assistant folder>
const { _electron: electron } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import path from 'node:path';
const app = process.argv[2];
const ud = (process.env.RUNNER_TEMP || '/tmp') + '/studio-ud-' + Date.now();
const e = await electron.launch({ executablePath: path.join(app, 'node_modules/electron/dist/electron'), args: [path.join(app, 'src/main.js'), '--no-sandbox', '--user-data-dir=' + ud], cwd: app, env: { ...process.env, HAM_E2E: '1' } });
const w = await e.firstWindow();
const outside = [];
e.context().on('request', r => { const u = r.url(); if (!/^(file|ham-studio|data|blob|devtools|chrome-extension):/.test(u)) outside.push(u); });
await w.waitForLoadState('domcontentloaded');
await w.waitForTimeout(2500);
await w.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/studio-start.png' });
await w.evaluate(() => { location.hash = ''; });
const ok = await w.evaluate(() => { if (typeof window.go === 'function') { window.go('types:top'); return 'go'; } const t = document.querySelector('#t-types'); if (t) { t.click(); return 'click'; } return 'none'; });
console.log('open types via', ok);
await w.waitForTimeout(3000);
const frameEl = await w.$('iframe[src^="ham-studio:"]');
console.log('iframe present', !!frameEl);
const f = frameEl && await frameEl.contentFrame();
await w.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/studio-tab.png' });
if (f) {
  console.log('studio title', await f.title());
  const text = (await f.locator('body').innerText()).slice(0, 400);
  console.log(text.replace(/\n+/g, ' | '));
}
console.log('outside requests', outside.length, outside.slice(0, 5));
const title = f ? await f.title() : '';
const body = f ? await f.locator('body').innerText() : '';
await e.close();
const problems = [];
if (!frameEl) problems.push('the Studio frame is missing');
if (title !== 'quicktype Studio') problems.push('Studio did not load (title ' + JSON.stringify(title) + ')');
if (!/types? inferred/.test(body)) problems.push('Studio did not generate types');
if (outside.length) problems.push(outside.length + ' outside requests');
if (problems.length) { console.error(problems.join('; ')); process.exit(1); }
console.log('Studio tab: OK');
