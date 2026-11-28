---
phase: 02-app-skeleton-and-storage-spike
plan: 01
subsystem: ui
tags: [expo, expo-router, react-native-web, metro, playwright, jest, eslint, prettier, github-actions]

requires:
  - phase: 01-pipeline-mvp
    provides: golden fixture and the real out/v1 data build served at /data/v1/
provides:
  - Expo SDK 58 app in /app that exports as a static single-page web app (web.output single)
  - Sets, Shopping list and Settings tabs in the DESIGN.md dark theme object (useTheme)
  - Shared /data/v1/ file middleware for Metro (dev) and serve-export.mjs (tests), selected by RUMMAGE_DATA
  - HTML shell, manifest and original icons for the installed spike app
  - ESLint guards (hex literals, icon/font barrel imports, storage engine imports), Prettier, Jest, Playwright
  - CI app job next to the server jobs
affects: [02-02, 02-03, 02-04, 02-05, 02-06, 02-07, 02-08, phase-03, phase-04, phase-05]

actuals:
  tokens: 9600
  tasks: 3
  commits: 3

tech-stack:
  added:
    - expo ~58.1.0 with expo-router ~58.0.33, react 19.3.0, react-native 0.88.1, react-native-web ^0.21.4
    - react-native-svg 15.16.0, expo-font, expo-linking, expo-constants, safe-area-context, screens
    - lucide-react-native ^1.83.0 (deep imports), @expo-google-fonts/inter and space-grotesk (deep imports)
    - expo-sqlite ~58.0.18 and dexie ^4.4.7 (storage spike candidates, not yet used)
    - dev only jest 30.5, jest-expo, RNTL 14.1, fake-indexeddb, eslint 9.39, prettier 3.10, typescript 6.0, @playwright/test 1.65.1
  patterns:
    - one theme object read through useTheme(); hex literals only in src/theme
    - icons and fonts only by deep import behind Icon.tsx and fonts.ts
    - /data/v1/ is a relative URL on every host; only the server side chooses the directory
    - single data middleware module shared by Metro and the test server

key-files:
  created:
    - app/package.json
    - app/package-lock.json
    - app/app.json
    - app/tsconfig.json
    - app/metro.config.js
    - app/eslint.config.js
    - app/playwright.config.ts
    - app/scripts/data-dir.js
    - app/scripts/data-middleware.js
    - app/scripts/serve-export.mjs
    - app/scripts/make-icons.py
    - app/public/index.html
    - app/public/manifest.webmanifest
    - app/src/theme/tokens.ts
    - app/src/theme/ThemeProvider.tsx
    - app/src/theme/fonts.ts
    - app/src/components/AppText.tsx
    - app/src/components/Icon.tsx
    - app/src/app/_layout.tsx
    - "app/src/app/(tabs)/_layout.tsx"
    - app/e2e/shell.spec.ts
  modified:
    - .gitignore
    - .github/workflows/ci.yml

key-decisions:
  - "/data/v1/ is served by one middleware module for both Metro and the test server; the directory is chosen by RUMMAGE_DATA (fixture, real, spike) or RUMMAGE_DATA_DIR"
  - "Settings shows EXPO_PUBLIC_BUILD_ID (dev when unset) so a new deploy is visible on the device"
  - "Tab bar height is set explicitly (space.s + size.buttonPrimary + bottom inset) because react-navigation clipped the labels once the 8 px top padding was added"

requirements-completed: [APP-01, APP-05]

coverage:
  - id: D1
    description: "The app exports as a static single-page web export with the viewport-fit, apple-mobile-web-app and manifest tags from public/index.html"
    requirement: APP-01
    verification:
      - kind: other
        ref: "npm --prefix app run export:test, then the python3 shell check (shell ok)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Three tabs in the order Sets, Shopping list, Settings, and a deep link to /settings loads through the SPA fallback"
    requirement: APP-01
    verification:
      - kind: e2e
        ref: "app/e2e/shell.spec.ts#home shows the title and the three tabs in order"
        status: pass
      - kind: e2e
        ref: "app/e2e/shell.spec.ts#a deep link to /settings loads the Settings tab and shows the build stamp"
        status: pass
    human_judgment: false
  - id: D3
    description: "/data/v1/ serves the chosen data directory, a missing file is 404 not HTML, an encoded traversal is 403"
    verification:
      - kind: e2e
        ref: "app/e2e/shell.spec.ts#/data/v1/meta.json is served from the fixture"
        status: pass
      - kind: unit
        ref: "app/scripts/__tests__/data-middleware.test.js#refuses an encoded ../ traversal with 403"
        status: pass
    human_judgment: false
  - id: D4
    description: "Dark theme tokens equal the DESIGN.md color, radius, space and size blocks; fonts map to registered names"
    requirement: APP-05
    verification:
      - kind: unit
        ref: "app/src/theme/__tests__/theme.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "ESLint reports hex literals outside src/theme, lucide and font barrel imports, and dexie or expo-sqlite imports outside src/data/engines and src/spike"
    requirement: APP-05
    verification:
      - kind: other
        ref: "npx eslint --stdin probe on src/components/Probe.tsx (guards ok)"
        status: pass
    human_judgment: false
  - id: D6
    description: "CI app job runs lint, typecheck, Jest, export and Playwright with RUMMAGE_DATA=fixture next to unchanged server jobs"
    verification:
      - kind: other
        ref: "python3 yaml check of .github/workflows/ci.yml (ci ok); the job has not run on GitHub yet"
        status: unknown
    human_judgment: true
    rationale: "The workflow is validated structurally only; it has not executed on GitHub Actions. A green first run on the pull request is the real proof."
  - id: D7
    description: "The shell looks right: Space Grotesk title, amber active tab, muted inactive tabs, labels not clipped"
    requirement: APP-05
    verification: []
    human_judgment: true
    rationale: "Visual fidelity to DESIGN.md and the mockups needs a human look; I only checked one 390x844 Chromium screenshot."

duration: 11min
completed: 2026-11-28
status: complete
plan_head_before: 55fa51284627d19e955ad762a04dbfe6252b0849
plan_head_after: e74020d8acb6794fb10fef78b1511bde68d21b68
---

# Phase 2 Plan 01: App shell and quality gates Summary

**Expo SDK 58 static single-page web export with three DESIGN.md-themed tabs, one shared /data/v1/ middleware for Metro and the test server, deep-imported Inter, Space Grotesk and lucide assets, ESLint guards and a CI app job, all proven by Jest and Playwright against the golden fixture**

## Performance

- **Duration:** 11 min (after the Task 1 approval)
- **Started:** 2026-11-28T16:26:42Z
- **Completed:** 2026-11-28T16:37:46Z
- **Tasks:** 3 (Task 1 was the approval checkpoint, no commit)
- **Files created or modified:** 31 tracked files under app/, plus .gitignore and ci.yml

## Checkpoint decisions

**Task 1 (checkpoint:human-verify, gate blocking-human): dependency list and tooling downloads.**
The orchestrator presented all six items and the legitimacy note to the user. User reply, verbatim:

> approve

Meaning: install exactly the approved list, no additions, no removals. Nothing was installed before this reply. Nothing outside the list was installed (see Deviations for the one transitive type package I relied on without installing it).

Installed versions, from `npm --prefix app ls --depth=0`:

```
@expo-google-fonts/inter@0.4.2
@expo-google-fonts/space-grotesk@0.4.1
@expo/metro-runtime@58.0.17
@playwright/test@1.65.1
@testing-library/react-native@14.1.0
@types/jest@30.0.0
@types/react@19.3.3
dexie@4.4.7
eslint-config-expo@58.0.4
eslint-config-prettier@10.1.9
eslint-plugin-prettier@5.5.7
eslint@9.39.5
expo-constants@58.0.16
expo-font@58.0.12
expo-linking@58.0.17
expo-router@58.0.33
expo-sqlite@58.0.18
expo@58.1.0
fake-indexeddb@6.2.8
jest-expo@58.0.16
jest@30.5.2
lucide-react-native@1.83.0
prettier@3.10.1
react-dom@19.3.0
react-native-safe-area-context@5.11.1
react-native-screens@4.30.1
react-native-svg@15.16.0
react-native-web@0.21.4
react-native@0.88.1
react@19.3.0
typescript@6.0.3
```

Tooling downloads: Playwright Chromium for 1.65.1 (chromium-1255 and its headless shell, about 126 MB for the shell) went into `~/.cache/ms-playwright`. The node:22-alpine and nginx:alpine images are for plan 02-03 and were not pulled here.

## Accomplishments

- `npm --prefix app run export:test` builds a single-page export whose `index.html` carries `viewport-fit=cover`, the `apple-mobile-web-app-*` tags, the manifest and the touch icon, with the page title "Rummage – Parts Checklist" and no trademark anywhere in the shell, manifest or app config.
- Three tabs (Sets, Shopping list, Settings) in the DESIGN.md dark palette, with lucide icons, Inter and Space Grotesk text and a TabBar that follows the DESIGN.md rules. A deep link to `/settings` works through the SPA fallback. Settings shows the build stamp ("test" in the test export, "dev" otherwise).
- `/data/v1/` serves the fixture, the real build or the spike data from the same middleware in Metro and in `serve-export.mjs`. A missing file is a plain-text 404 (never HTML), an encoded `../` is 403, a bad encoding is 400, non-GET/HEAD is 405.
- Quality gates: ESLint (with the three project guards), Prettier, `tsc --noEmit`, 19 Jest tests, 5 Playwright tests, and a CI `app` job with SHA-pinned actions.

## Task Commits

1. **Task 1: dependency approval checkpoint** - no commit (approval only)
2. **Task 2: end-to-end shell (tracer)** - `1514d3a` (feat)
3. **Task 3 RED: failing tests for tokens, fonts and middleware** - `3e12545` (test)
4. **Task 3 GREEN: fonts, icons, lint guards, CI job** - `e74020d` (feat)

**Plan metadata:** added by the docs commit that carries this file.

Tracer gate: the Task 2 `<verify>` carries only `<automated>` commands, the run is interactive and `human_verify_mode` is end-of-phase, so I re-ran it end to end (export, Playwright 5/5, python shell check) and expanded: "Tracer verified end-to-end - expanding".

## Files Created/Modified

- `app/package.json`, `app/package-lock.json` - SDK 58 manifest, scripts (start, export, export:test, serve, e2e, lint, typecheck, test, format), jest config
- `app/app.json`, `app/tsconfig.json` - single output, dark interface, strict TypeScript with jest and node types
- `app/metro.config.js` - wasm asset type and the `/data/v1/` middleware via `enhanceMiddleware`
- `app/scripts/data-dir.js`, `data-middleware.js`, `serve-export.mjs` - data directory choice, path-safe file server, export server with SPA fallback and optional COOP/COEP
- `app/scripts/make-icons.py`, `app/public/*` - amber ring icon generator (PIL), its three PNGs, HTML shell and manifest
- `app/src/theme/tokens.ts`, `ThemeProvider.tsx`, `fonts.ts` - DESIGN.md tokens as a theme object, provider/hook, deep-imported fonts
- `app/src/components/AppText.tsx`, `Icon.tsx` - theme-driven text and the single lucide import point
- `app/src/app/_layout.tsx`, `(tabs)/_layout.tsx`, `index.tsx`, `shopping.tsx`, `settings.tsx` - routes
- `app/eslint.config.js`, `.prettierrc`, `.prettierignore`, `playwright.config.ts` - tooling
- `app/src/theme/__tests__/theme.test.ts`, `app/scripts/__tests__/data-middleware.test.js`, `app/e2e/shell.spec.ts` - tests
- `.gitignore`, `.github/workflows/ci.yml` - ignore list additions and the `app` job

## Decisions Made

- Used `expo install` for every SDK-matched package and `npm i` for lucide, the two font packages and dexie, as approved. `@types/*`, jest, jest-expo, typescript and eslint-config-expo landed in `dependencies` from `expo install` and were moved to `devDependencies`.
- Kept `app.json` plugins to `["expo-router"]` as the plan says. `expo install expo-font` and `expo install expo-sqlite` had added `expo-font` and `expo-sqlite`; I removed them. The sqlite plugin matters only for native builds and can come back with the storage decision.
- Tab bar height is explicit (see Deviations 5).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `expo install` needs `expo` present first**
- **Found during:** Task 2, step 1
- **Issue:** `npx expo install ...` stopped with "Cannot determine the project's Expo SDK version because the module expo is not installed".
- **Fix:** Ran `npm install expo@~58.1.0` first (on the approved list), then the `expo install` sequence. Also ran `npx expo install react react-native` because the approved react and react-native pins were not part of the first command.
- **Files modified:** app/package.json, app/package-lock.json
- **Verification:** all versions equal the approved list (see Checkpoint decisions)
- **Committed in:** 1514d3a

**2. [Rule 3 - Blocking] `python3 -I` hides PIL**
- **Found during:** Task 2, step 10
- **Issue:** PIL lives in the user site-packages (`~/.local/lib/python3.10`), which isolated mode ignores, so `python3 -I app/scripts/make-icons.py` raised ModuleNotFoundError.
- **Fix:** Ran the script with plain `python3` (it is first-party code and reads no untrusted input) and said so in its docstring. The plan's other `python3 -I` checks do not need PIL and ran as written.
- **Files modified:** app/scripts/make-icons.py
- **Committed in:** 1514d3a

**3. [Rule 3 - Blocking] `@types/node` for the test files, not installed**
- **Found during:** Task 3, typecheck
- **Issue:** `theme.test.ts` uses `node:fs`, `node:path` and `__dirname`, so `tsc` failed with TS2591 when `types` was only `["jest"]`.
- **Fix:** Added `"node"` to `compilerOptions.types`. `@types/node@26.6.11` is already in `node_modules` as a transitive dependency of `@types/jest`. I installed nothing, because `@types/node` was not on the approved list. This works but relies on a package this project does not declare.
- **Files modified:** app/tsconfig.json
- **Verification:** `npm run typecheck` is clean
- **Committed in:** e74020d
- **Open for the user:** whether to declare `@types/node` as a devDependency (a types-only package, no runtime or native effect).

**4. [Rule 3 - Blocking] ESLint globals without the `globals` package**
- **Found during:** Task 3, lint
- **Issue:** `scripts/**`, `e2e/**` and the tests need Node and Jest globals. `globals` is only a transitive package, so I did not import it.
- **Fix:** Small explicit `NODE_GLOBALS` and `JEST_GLOBALS` maps in `eslint.config.js`.
- **Committed in:** e74020d

**5. [Rule 1 - Bug] Tab labels clipped at the bottom of the screen**
- **Found during:** Task 3, a 390x844 screenshot after the restyle
- **Issue:** With the DESIGN.md 8 px top padding, react-navigation's fixed bar height pushed the label text below the viewport.
- **Fix:** `tabBarStyle.height = space.s + size.buttonPrimary + insets.bottom` and `paddingBottom = insets.bottom`, all from tokens and the safe-area hook. Confirmed in a second screenshot.
- **Files modified:** app/src/app/(tabs)/_layout.tsx
- **Committed in:** e74020d

---

**Total deviations:** 5 auto-fixed (1 bug, 4 blocking)
**Impact on plan:** All five were needed to finish the tasks. None added scope or a new package.

## TDD Gate Compliance

Task 3 is the `tdd="true"` task; `workflow.tdd_mode` is off, so the machine RED-evidence classifier was not required.

- **RED (`3e12545`):** `theme.test.ts` failed to load because `../fonts` did not exist ("Cannot find module '../fonts'"), so the whole theme suite (tokens and fontFamily) failed at load, not on an assertion. That is a load failure, not a clean assertion failure. The 11 middleware and dataDir tests passed straight away, because Task 2 (the tracer) had already built that code; those tests pin existing behaviour rather than drive new code. Only the font mapping was new behaviour. Semantic assessment: acceptable for a pinning suite, but not a textbook RED.
- **GREEN (`e74020d`):** `fonts.ts` made all 19 tests pass.
- **REFACTOR:** none.

## Issues Encountered

- `npm install` reports 22 moderate audit findings in the dev tool chain. I ran no `npm audit fix` (it can force breaking upgrades and would leave the approved list). Not in scope for this plan.
- Playwright printed "5 passed (2.3m)" on the first runs, a startup or browser-launch cost on this WSL machine. Later runs took 2.5 s.

## User Setup Required

None - no external service configuration required.

## Known Stubs

None that block the plan's goal. The Shopping list line "Missing parts from your sets will show up here." and the bare "Rummage" title on the Sets tab are the intended placeholders from the plan (D-13: the real Sets list and add flow arrive in later plans of this phase).

## Threat Flags

None. The only new surface is the read-only file server, which is the plan's T-02-01 and T-02-02 (mitigated and unit/e2e tested).

## Next Phase Readiness

- Plans 02-02 onward can build on `useTheme()`, `AppText`, `Icon`, the tab shell and the `/data/v1/` contract.
- The CI `app` job has not run on GitHub yet; check the first run for the `playwright install --with-deps` step and the pinned action SHAs.
- Dexie and expo-sqlite are installed but unused. The ESLint ban on importing them outside `src/data/engines` and `src/spike` is already active.

## Self-Check: PASSED

- Files: `app/package.json`, `app/app.json`, `app/metro.config.js`, `app/eslint.config.js`, `app/scripts/data-middleware.js`, `app/scripts/serve-export.mjs`, `app/src/theme/tokens.ts`, `app/src/theme/fonts.ts`, `app/e2e/shell.spec.ts`, `.github/workflows/ci.yml` all exist.
- Commits `1514d3a`, `3e12545` and `e74020d` are ancestors of HEAD; `git rev-list --count 55fa512..HEAD` gave 3.
- Gates re-run after the last commit: `npm run lint`, `npm run typecheck`, `npm test` (2 suites, 19 tests), `npm run export:test` and `npm run e2e` (5 passed), the three python checks, `prettier --check .`.

---
*Phase: 02-app-skeleton-and-storage-spike*
*Completed: 2026-11-28*
