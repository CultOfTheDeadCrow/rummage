---
phase: 06-sync
plan: 13
subsystem: sync
tags: [sync-key, qr, qrcode-generator, react-native-svg, expo-router, confirm-dialog, playwright]

requires:
  - phase: 06-sync
    provides: "key.ts (cleanKey, keyProblem, formatKey, generateKey), api.ts getProgress, syncEngine reload/sync, SyncCard and SyncKeyBox (06-05, 06-09), automatic restore of sets the device lacks (06-10)"
provides:
  - "checkEnteredKey, useExistingKey, generateNewKey (app/src/sync/keyFlows.ts)"
  - "the /sync-key full-screen entry screen, the Settings row and the empty-Sets KeyOffer"
  - "the Generate a new key dialog (ConfirmDialog children and confirmVariant)"
  - "qrMatrix(key) and the QrCode tile, behind a Show QR code toggle that hides on blur and background"
affects: [06-14, 06-15, 07-shopping-list]

# Actuals (#2632): chars/4 over the realized diff (lockfile excluded)
actuals:
  tokens: 18300
  tasks: 3
  commits: 5
plan_head_before: 26d1e2860a9183d23671123ea6a592668322daca
plan_head_after: 2ad031e592dc8ef3d9e51515b30f22e787883d01

tech-stack:
  added: ["qrcode-generator 2.0.4 (exact, user-approved D-01)"]
  patterns:
    - "key flows take injectable deps (getProgress, engine, newKey) so the memory-repository tests need no mocks of modules"
    - "a key is checked with GET before anything is saved; offline, 404, bad reply, failed save and Cancel all leave the key untouched"
    - "UI state that must not outlive a screen (QR open) resets in a useFocusEffect cleanup and on the page-hidden trigger"

key-files:
  created:
    - app/src/sync/keyFlows.ts
    - app/src/sync/qr.ts
    - app/src/app/sync-key.tsx
    - app/src/components/KeyOffer.tsx
    - app/src/components/QrCode.tsx
    - app/src/sync/__tests__/keyFlows.test.ts
    - app/src/sync/__tests__/qr.test.ts
    - app/e2e/sync-key.spec.ts
  modified:
    - app/src/app/_layout.tsx
    - app/src/app/(tabs)/index.tsx
    - app/src/components/SyncCard.tsx
    - app/src/components/ConfirmDialog.tsx
    - app/src/components/PrimaryButton.tsx
    - app/src/theme/tokens.ts
    - app/src/components/__tests__/syncCard.test.tsx
    - app/src/components/__tests__/removeSet.test.tsx
    - app/package.json
    - app/package-lock.json

key-decisions:
  - "useExistingKey also returns 'cancelled' (not in the plan's four values) so an aborted check is distinct from a server answer; the screen ignores it"
  - "A storage failure while saving an entered key maps to the 'error' result; a failure after the key is stored (reload) is logged, never reported as a failed key"
  - "The qr colours live on the theme object through tokens.ts darkTheme, so ThemeProvider.tsx needed no change"
  - "Hook-named flow (useExistingKey) is imported under an alias in components and tests so the react-hooks lint rule does not mistake it for a hook"

patterns-established:
  - "Dialog extra content goes through ConfirmDialog children inside the scrolling body; confirmVariant defaults to destructive"
  - "Rows that act on the key (KeyRow) are disabled with aria-disabled and the disabled colour while Sync is off, with one stated reason under them"

requirements-completed: [SYNC-02, SYNC-03, SYNC-04]

coverage:
  - id: D1
    description: "Use an existing sync key: Settings row and empty-Sets offer open an in-app entry screen; Crockford-lenient cleaning; GET first; 200 saves, syncs and restores; 404, offline, other failure, same key and wrong length or character each give their own line and save nothing"
    requirement: SYNC-03
    verification:
      - kind: unit
        ref: "app/src/sync/__tests__/keyFlows.test.ts#checkEnteredKey and useExistingKey"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-key.spec.ts#a second device takes the first device's key and both sets meet"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-key.spec.ts#an unknown key keeps the current one"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-key.spec.ts#the entry screen explains a wrong length, a bad character and the same key"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-key.spec.ts#the empty Sets screen offers the key entry"
        status: pass
    human_judgment: false
  - id: D2
    description: "Generate a new key: confirm dialog shows the old key with its own Copy key, opens on Cancel; confirming keeps every set, starts the first push without waiting, leaves the old server document; failure keeps the dialog open"
    requirement: SYNC-04
    verification:
      - kind: unit
        ref: "app/src/sync/__tests__/keyFlows.test.ts#generateNewKey"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/syncCard.test.tsx#SyncCard new-key dialog (Y6)"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-key.spec.ts#a new key keeps the sets and leaves the old document"
        status: pass
    human_judgment: false
  - id: D3
    description: "Both key rows are disabled with a stated reason while Sync is off and the Sets offer is hidden"
    requirement: SYNC-03
    verification:
      - kind: e2e
        ref: "app/e2e/sync-key.spec.ts#key rows are off while Sync is off"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/syncCard.test.tsx#SyncCard key rows (Y4)"
        status: pass
    human_judgment: false
  - id: D4
    description: "QR code of the plain 26-character key (level M, alphanumeric), one SVG path, 200 px with a 4-module quiet zone, hidden by default and on blur or background, label never speaks the key"
    requirement: SYNC-02
    verification:
      - kind: unit
        ref: "app/src/sync/__tests__/qr.test.ts#qrMatrix"
        status: pass
      - kind: unit
        ref: "app/src/components/__tests__/syncCard.test.tsx#SyncCard QR code (Y3)"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-key.spec.ts#the QR stays hidden until asked and hides again"
        status: pass
    human_judgment: false
  - id: D5
    description: "An iPhone camera reads the QR from the dark-theme Settings page on an iPad and the copied text pastes into the entry screen; the 16 px entry field causes no zoom and the keyboard does not hide the button; the new-key dialog focus and Copy key work with a keyboard and screen reader"
    requirement: SYNC-02
    verification: []
    human_judgment: true
    rationale: "Camera scanning, iOS keyboard and zoom behaviour and screen-reader focus need real devices; they are the SYNC-12 device check in plan 06-15"

duration: 40min
completed: 2026-12-06
status: complete
---

# Phase 6 Plan 13: Moving and renewing the sync key Summary

**Type or paste another device's sync key inside the app (checked with the server first, nothing dropped), generate a new key after a dialog that shows the old one, and show the key as a QR code from qrcode-generator 2.0.4 drawn as one react-native-svg path.**

## Performance

- **Duration:** about 40 min
- **Completed:** 2026-12-06
- **Tasks:** 3 (one tracer, two TDD)
- **Files modified:** 18 (8 created, 10 modified)

## Accomplishments

- `checkEnteredKey` cleans case, spaces, dashes and O/I/L, reports a bad character before the length and the current key as `same`; `useExistingKey` asks `GET /api/v1/progress` first and saves, reloads and syncs only on 200. A 404, no connection, a bad reply, a failed local save or a Cancel changes nothing and records no sync error. With plan 06-10's restore, entering device A's key on device B brings A's sets in while B's own set is pushed under A's key (proved in the two-context e2e).
- `/sync-key` full-screen modal (Cancel top-left, autofocus, live `<n> of 26 characters`, per-failure lines, `Checking…` with a read-only field and an abortable check, field keeps text and focus on failure) plus the Settings row and the `KeyOffer` under the empty Sets list (zero sets, nothing restoring, Sync on, sync state loaded).
- `generateNewKey` is one write (new key, status cleared, sets untouched) followed by a reload and an un-awaited `sync('key')`. The dialog reuses `ConfirmDialog` with new `children` and `confirmVariant`: it shows the old key in a `SyncKeyBox`, its own Copy key and `You'll need this key to get back to the old progress.`, opens on Cancel, returns focus to the row and announces `New sync key created.` The old server document is left alone.
- Both key rows are `aria-disabled` while Sync is off with `Turn sync on to use or change your key.`; the Sets offer is hidden.
- QR: `qrMatrix` (level M, alphanumeric, throws one `Error` kind), `QrCode` as a 200 px tile with a 4-module quiet zone, `Show QR code` / `Hide QR code` with `aria-expanded`, reset on focus loss and on the page-hidden trigger, accessible label that never contains the key. A screenshot was checked by eye: a clean version-2 code with its quiet zone.

## Task Commits

1. **Task 1: enter an existing sync key (tracer)** - `1264f98` (feat)
2. **Task 2: generate a new key**
   - RED `0b3cb76` (test): 3 `generateNewKey` tests failing with `generateNewKey is not a function`; the 13 `checkEnteredKey` / `useExistingKey` tests (Task 1 behaviour) pass
   - GREEN `89db674` (feat)
3. **Task 3: QR code**
   - RED `2abb2f4` (test): the suite failed to load because `../qr` did not exist (module-not-found, not an assertion failure)
   - GREEN `2ad031e` (feat)

**Plan metadata:** the docs commit for this SUMMARY follows.

## Decisions Made

See `key-decisions` above. In short: an extra `'cancelled'` result, storage failures map to `'error'`, qr colours ride on the theme through `tokens.ts`, and the hook-named flow is imported under an alias.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `shapeRendering="crispEdges"` is not a react-native-svg prop**
- **Found during:** Task 3 (typecheck)
- **Issue:** react-native-svg 15.16 has no `shapeRendering` on `Path` (TS2322), so the plan's crisp-edges hint cannot be set.
- **Fix:** Dropped the prop. All dark modules are subpaths of one `Path`, which is filled as a union, so adjacent modules leave no seams. A screenshot shows clean modules at about 6 px each.
- **Files modified:** app/src/components/QrCode.tsx
- **Committed in:** 2ad031e

**2. [Rule 3 - Blocking] Existing SyncCard tests had no provider or navigator**
- **Found during:** Tasks 2 and 3
- **Issue:** SyncCard now calls `useRepositories()` (new-key dialog) and `useFocusEffect` (QR reset), which throw outside a `RepositoriesProvider` and a navigator.
- **Fix:** `syncCard.test.tsx` wraps the card in a `RepositoriesProvider` on memory repositories and mocks `useFocusEffect` as a mount effect.
- **Files modified:** app/src/components/__tests__/syncCard.test.tsx
- **Committed in:** 89db674, 2ad031e

**3. [Rule 1 - Bug, in my own spec] E2E waited on the search result, not the card**
- **Found during:** Task 1
- **Issue:** `getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ })` also matches the Add set search row, so the spec reloaded before the set was stored and lost it.
- **Fix:** wait for the card label `... , <n> percent found`.
- **Files modified:** app/e2e/sync-key.spec.ts
- **Committed in:** 1264f98

### Small additions

- `PrimaryButton` gained an optional `expanded` prop (renders `aria-expanded`) for the Show/Hide QR toggle; no behaviour change when it is not given.
- `ThemeProvider.tsx` was listed in the plan's files but needed no edit: `qr` is added to `darkTheme` in `tokens.ts`, which the provider already serves.
- `KeyFlowDeps` (injectable `getProgress`, `engine`, `newKey`) is an optional last parameter of the flows, so tests need no module mocks.

---

**Total deviations:** 3 auto-fixed (2 blocking, 1 bug in a new spec) plus 3 small additions.
**Impact on plan:** none on behaviour or scope. No other package was added.

## TDD Gate Compliance

Plan type is `execute` (not `type: tdd`); the two `tdd="true"` tasks followed RED then GREEN. Task 2's RED failed on the planned behaviour. **Task 3's RED is weaker:** it failed because `qr.ts` did not exist (module-not-found), not on a planned assertion, so it would count as `INVALID_RED` under the strict #3770 reading. The GREEN tests then pass on assertions that were written before the implementation (stored first and last rows, finder patterns, dash-free encoding, lower case throws).

## Issues Encountered

- The worktree had no `node_modules`; `npm ci` (lockfile) installed them before work began.
- A full `playwright test` starts the PWA server on 8101, which takes about 2.5 minutes. For iteration I ran a local, uncommitted config with only the chromium project against a manually started 8100 server, and deleted it afterwards. The last run of the whole chromium suite: 143 passed.

## Known Stubs

None.

## Threat Flags

None. `/sync-key` is a plain in-app route; it reads nothing from a URL, a link or a query (T-06-34), and no new network endpoint exists (the one GET reuses `getProgress`).

## Verification

- `npm test`: 48 suites, 961 tests pass (keyFlows 16, qr 6, syncCard 23, removeSet 9)
- `npm run typecheck`, `npm run lint`, `npm run format:check`: clean
- `RUMMAGE_DATA=fixture npm run export:test` then the whole chromium e2e suite (143 tests, including `sync-key.spec.ts` 7 tests, `remove-set`, `sets-list`, `add-set`, `a11y`): pass
- Acceptance greps: `sync-key` in `_layout.tsx` (1), the 404 line in `sync-key.tsx` (1), `KeyOffer` in `index.tsx` (2), `children` in `ConfirmDialog.tsx` (3), the new-key line in `SyncCard.tsx` (1), `"qrcode-generator": "2.0.4"` (1), `qrQuietModules: 4` (1), `Alphanumeric` in `qr.ts` (1)

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Ready for 06-15: the device checks still to do are the iPhone camera reading the QR from an iPad, the 16 px field and keyboard on iOS, and the dialog's focus and Copy key with a keyboard and screen reader (coverage D5).
- The old key's server document is left in place on purpose (D-10); the 18-month cleanup is the server's.

## Self-Check: PASSED

- All eight created files exist; commits `1264f98`, `0b3cb76`, `89db674`, `2abb2f4`, `2ad031e` are on this branch.

---
*Phase: 06-sync*
*Completed: 2026-12-06*
