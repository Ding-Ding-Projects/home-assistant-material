---
name: home-assistant-material-operations
description: How to build, run, test, drive, release and recover this repository (Home Assistant Material and the Deploy Assistant). Use before building or testing the frontend against a real Core, driving the interface with Playwright, running the Deploy Assistant or its Windows checks, or checking a release.
---

# Home Assistant Material: operating the repository

This repository holds a Material redesign of the Home Assistant frontend (`frontend/`), the
vendored Core (`core/`), Supervisor (`supervisor/`) and operating system (`operating-system/`),
the Deploy Assistant desktop app (`deploy-assistant/`) and the project site (`docs/site/`).
Every route below was run on 11 December 2026.

## Frontend against a real Core (the local rig)

1. Build the frontend in watch mode and wait for `Build done`:

   ```bash
   cd frontend
   NODE_OPTIONS=--max-old-space-size=3000 nohup ./node_modules/.bin/gulp develop-app > /tmp/gulp.log 2>&1 &
   ```

2. Only after `Build done`, start Core with a scratch configuration folder. Starting it earlier
   leaves its static routes stale and `core.js` answers 404; restart Core if that happens.

   ```bash
   cd core && source .venv/bin/activate
   nohup python -m homeassistant -c /tmp/hacfg > /tmp/core.log 2>&1 &
   ```

3. Open `http://localhost:8123`. Create a test user during onboarding; keep its password out
   of the repository (scripts read it from an environment variable such as `HAM_PASSWORD`).

The watch build rebuilds in about 20 seconds after a source change; reload the page after that.

## Driving the interface

Use Playwright from `frontend/node_modules/@playwright/test` with the browsers in
`PLAYWRIGHT_BROWSERS_PATH`. The interface is built from nested shadow roots, so walk them:
collect every element recursively through `shadowRoot`, then filter by tag name and visible
size. Wait about 6 to 8 seconds after `goto` for a panel to load. Take a screenshot after every
click that matters and look at it; read `pageerror` events and report them.

Useful facts:

- Account settings such as appearance, locks and local history are synced to Core for the
  account, so they carry over between fresh browser contexts. Clean up anything a test left
  (for example locks or a one-time code) before handing the rig back.
- Focus spotlight dims everything but the area in use; that is a mode, not a fault.
- `page.routeWebSocket(/\/api\/websocket/, ws => ws.close())` shows the connection-lost screen.
- Pages that do not exist show the not-found screen; `/config/this-page-does-not-exist` works.

## Frontend checks

- Lint one file: `npx eslint <file>` and `npx prettier --write <file>`.
- Types: `pnpm lint:types` with no file arguments, never `tsc` with files.
- Tests: `npx vitest run --config test/vitest.config.ts` (the whole suite, about 8 minutes),
  or pass test paths. Running Vitest without the config breaks tests that need a browser
  environment.
- After editing `CHANGELOG.md`, regenerate `frontend/src/data/changelog.json` with
  `node build-scripts/sync-changelog.mjs`.
- New Cantonese strings in `src/translations/yue-own.json` need their block listed in
  `YUE_PREFIXES` (`src/common/language-mode/language-mode.ts`), or the language-mode test fails.

## Deploy Assistant

```bash
cd deploy-assistant
npm ci --ignore-scripts          # then node node_modules/electron/install.js for a local Electron
node build-renderer.js           # rebuilds src/renderer/app.js and app.css from parts/
npm test                         # node:test suite
bash ../scripts/build-quicktype-studio.sh src/renderer/quicktype   # quicktype Studio, pinned
```

Open the app under a virtual display to check a tab:
`xvfb-run -a node test/e2e/studio-tab.mjs "$PWD"` with `PLAYWRIGHT_MODULE` pointing at a
Playwright `index.mjs`.

Windows-only work (Quick pack, the PATH entry, the installer) is proven on GitHub Actions
Windows runners, which run elevated: see the `quick-pack-check` and `install-check` jobs in
`.github/workflows/deploy-assistant.yml`. Read a job's log with
`gh api repos/<owner>/<repo>/actions/jobs/<job id>/logs`.

## Release

- A push to `main` runs `.github/workflows/release.yml`: images are built and published, and
  the update feed on the `channel` branch (`stable.json`) moves to the new build. The operating
  system images take over an hour. Newer pushes replace a queued run.
- A GitHub release is made only by a manual dispatch of that workflow. That is the owner's
  decision; do not dispatch it unasked.
- Check the feed with `gh api repos/<owner>/<repo>/commits/channel` (its message names the build).
- The project site is published by `.github/workflows/pages.yml` on every push.

## Before every commit

1. Run the tests for what changed, and the whole frontend suite when shared code changed.
2. Scan any text bound for a public surface as `AGENTS.md` asks.
3. Commit, push without force, and read the remote branch back to confirm the new commit.

## Recovery

- Core answers 404 for the frontend: it started before the build finished; restart Core.
- A test left a lock with "Locked on start": remove it from the lock list, or stop Core, remove
  the `elementLocks` entry from the account's `frontend.user_data_*` file in `.storage`, and
  start Core again.
- A one-time code left on the test user: clear the user from `.storage/auth_module.totp`.
- A failing push or a red workflow: read the job log, fix, and push a new commit; never force.
