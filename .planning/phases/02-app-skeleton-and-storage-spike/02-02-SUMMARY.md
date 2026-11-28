---
phase: 02-app-skeleton-and-storage-spike
plan: 02
subsystem: data
tags: [expo-router, repositories, in-memory, search, validation, jest, playwright]

requires:
  - phase: 02-app-skeleton-and-storage-spike
    provides: "plan 02-01: app shell, theme tokens, AppText and Icon, /data/v1/ middleware, lint guards, Jest and Playwright"
provides:
  - "SetsRepository, ProgressRepository, SyncStateRepository interfaces and Repositories (D-05)"
  - "In-memory implementation backing the web build until the storage pick; createRepositories platform pair"
  - "Framework-free contract cases (subset and full) plus runCases() that every engine must pass"
  - "Catalog: set-number rule, fetch with error kinds, shape guards, index cache, folded substring search, fetchSetFile"
  - "Full-screen Add set modal with every state, and stored sets on the Sets list"
affects: [02-03, 02-04, 02-05, 02-06, 02-07, 02-08, phase-03, phase-05, phase-06, phase-08]

actuals:
  tokens: 15600
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "screens and catalog code reach storage only through useRepositories(); createRepositories is the single *.web.ts/*.native.ts pair"
    - "engine and implementation files carry no platform suffix, so Jest can import them"
    - "one contract case list, run by Jest (describeRepositoryContract) and by a browser page (runCases)"
    - "every downloaded JSON passes checkIndex or checkSetFile before it reaches storage"

key-files:
  created:
    - app/src/data/types.ts
    - app/src/data/repositories.ts
    - app/src/data/fromSetFile.ts
    - app/src/data/createRepositories.d.ts
    - app/src/data/createRepositories.web.ts
    - app/src/data/createRepositories.native.ts
    - app/src/data/RepositoriesProvider.tsx
    - app/src/data/memory/MemoryRepositories.ts
    - app/src/data/memory/__tests__/MemoryRepositories.test.ts
    - app/src/data/contract/cases.ts
    - app/src/data/contract/describeRepositoryContract.ts
    - app/src/catalog/setNum.ts
    - app/src/catalog/fetchJson.ts
    - app/src/catalog/guards.ts
    - app/src/catalog/fetchIndex.ts
    - app/src/catalog/searchIndex.ts
    - app/src/catalog/fetchSetFile.ts
    - app/src/catalog/__tests__/catalog.test.ts
    - app/src/format.ts
    - app/src/app/add.tsx
    - app/e2e/add-set.spec.ts
  modified:
    - app/src/app/_layout.tsx
    - "app/src/app/(tabs)/index.tsx"
    - app/src/theme/tokens.ts
    - app/src/components/Icon.tsx

key-decisions:
  - "presentation: 'fullScreenModal' is kept for the add route (RESEARCH A2): in Chromium at 390x844 the tab bar is not in the DOM while the modal is open, so 'modal' is not needed"
  - "createRepositories.web.ts returns the in-memory repositories; neither expo-sqlite nor Dexie is adopted before the user's pick (plan 02-07)"
  - "Part ordering is plain code-unit string comparison (not localeCompare) so '10' < '3001' < '9' in every engine; the contract pins it"
  - "addSet also rejects a repeated (partNum, colorId) key, not only an invalid one, matching what a primary-key engine does"

requirements-completed: [SETS-03, SETS-01, APP-02, APP-01]

coverage:
  - id: D1
    description: "User opens Add set, searches 'leopard', taps Racing Leopard, the set is downloaded, stored and shown on the Sets list as '1403-1 · 3 parts'"
    requirement: SETS-03
    verification:
      - kind: e2e
        ref: "app/e2e/add-set.spec.ts#search, add Racing Leopard and see it on the Sets tab"
        status: pass
    human_judgment: false
  - id: D2
    description: "Search folds case, accents and typographic punctuation, is a plain substring (no fuzzy, no match across the number/name boundary), caps at 50 with the total, keeps index order"
    requirement: SETS-03
    verification:
      - kind: unit
        ref: "app/src/catalog/__tests__/catalog.test.ts#fold and searchSets"
        status: pass
    human_judgment: false
  - id: D3
    description: "Downloads are validated: set-number rule before any URL, shape check on index and set files, wrong-set and HTML bodies rejected, nothing unchecked reaches addSet"
    requirement: SETS-03
    verification:
      - kind: unit
        ref: "app/src/catalog/__tests__/catalog.test.ts#guards, #fetching, #isValidSetNum"
        status: pass
      - kind: e2e
        ref: "app/e2e/add-set.spec.ts#a damaged index shows a message and Retry loads the list once it is fixed"
        status: pass
    human_judgment: false
  - id: D4
    description: "Add set modal states: hint, no match, Added rows that cannot be added again, 500 on download keeps the modal open, damaged and unreachable index, Cancel on a deep link"
    requirement: SETS-03
    verification:
      - kind: e2e
        ref: "app/e2e/add-set.spec.ts (7 tests)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Storage is reached only through the three repositories; an engine import in a screen file is rejected by ESLint; memory passes the 12 contract cases"
    requirement: APP-02
    verification:
      - kind: unit
        ref: "app/src/data/memory/__tests__/MemoryRepositories.test.ts (12 cases)"
        status: pass
      - kind: other
        ref: "eslint --stdin probe of 'import { Dexie } from dexie' as src/app/probe.tsx (screen import guard ok)"
        status: pass
    human_judgment: false
  - id: D6
    description: "The Add set modal and the Sets rows look right against the UI-SPEC (spacing, 16 px input, focus border, Added marker, error text, 640 px column on iPad)"
    requirement: SETS-01
    verification: []
    human_judgment: true
    rationale: "I checked one 390x844 Chromium screenshot of the search state only; visual fidelity and the iPad column need a human look. The Sets rows are plain text cards that plan 02-04 replaces with SetCard and the ring."
  - id: D7
    description: "Search feels instant and the modal behaves on an installed iPhone (keyboard, autofocus, fullScreenModal over the tab bar)"
    requirement: SETS-03
    verification: []
    human_judgment: true
    rationale: "Only Chromium was run; iOS Safari keyboard, autofocus and modal behaviour need the device pass in the spike plans."

duration: 24min
completed: 2026-11-28
status: complete
plan_head_before: 3c3838f1f140dfd6b3268778708e4d6e60d999f0
plan_head_after: 565748af1c3075217646369a71ab3631f040efb5
---

# Phase 2 Plan 02: Repositories, catalog search and the Add set flow Summary

**Repository interfaces with an in-memory implementation and a shared 12-case contract, a validated catalog (fetch, shape guards, accent-folding substring search) and a full-screen Add set modal that adds Racing Leopard end to end, proven by 85 Jest tests and 12 Playwright tests**

## Performance

- **Duration:** about 24 min (start time was not captured; estimated from the orchestrator dispatch)
- **Completed:** 2026-11-28T17:43Z
- **Tasks:** 3 (Task 1 a tracer)
- **Files created or modified:** 25 under `app/`

## Accomplishments

- The three repository interfaces (`SetsRepository`, `ProgressRepository`, `SyncStateRepository`) and the wire and local types exist, with the spec's data-model fields (`updatedAt`, `deletedAt`, `onShoppingList`, `currentPile`, `partsRequired`, `partsFound`). `toSetRecord` and `toPartRecords` are the single mapping every implementation uses.
- `createMemoryRepositories()` backs the web build through `createRepositories.web.ts`. No storage engine is adopted. `createRepositories.native.ts` throws "Native storage is not implemented yet".
- `cases.ts` holds 7 subset and 5 full contract cases with no Jest or Node dependency, plus `runCases()` for a browser page. `describeRepositoryContract()` runs them in Jest. Memory passes all 12. I checked the cases have teeth by temporarily removing the clamp, the `partsFound` delta and the sort from the memory code: each mutation failed at least one case (and the code was restored).
- Catalog: `isValidSetNum` before any URL, `fetchJson` with `offline | http | bad-data` kinds, `checkIndex` and `checkSetFile`, a memoised `loadIndex` that clears itself on failure, `fold` / `buildSearchIndex` / `searchSets`, and `fetchSetFile`. The guards pass the real 21,387-entry index (10 ms) and every fixture set file, plus a sample of about 300 real set files and 31388-1 and 4535-1 (checked with a throwaway test, not committed).
- The Add set modal (D-11, D-12) has an autofocused 16 px search field with an accent focus border, Cancel, and all states from the UI-SPEC: loading, hint, no match, the 50-row cap line, `Added` rows with the check icon (disabled), `Adding…`, the download-failure block, the damaged index with Retry and the connection error. The Sets tab lists stored sets as text cards (plan 02-04 turns them into SetCards).

## Task Commits

1. **Task 1: end-to-end add a set (tracer)** - `1b8b674` (feat)
2. **Task 2 RED: failing catalog tests** - `85d03df` (test)
3. **Task 2 GREEN: shape guards and every Add set state** - `cb1ee72` (feat)
4. **Task 3: contract cases and memory passing them** - `565748a` (test)

Tracer gate: the Task 1 `<verify>` has only `<automated>` commands, the run is interactive and `human_verify_mode` is end-of-phase, so I re-ran typecheck, export and the add-set e2e: "Tracer verified end-to-end - expanding".

**Plan metadata:** added by the docs commit that carries this file.

## Files Created/Modified

See `key-files` above. Notable: `app/src/data/contract/cases.ts` (the contract every engine must pass), `app/src/app/add.tsx` (the modal), `app/src/catalog/guards.ts` (T-02-03).

## Decisions Made

- **Modal presentation (RESEARCH A2): `presentation: 'fullScreenModal'` was kept.** A Playwright run at 390x844 showed the tab bar is not rendered while the modal is open, and the e2e asserts it. `'modal'` was not needed.
- The memory implementation compares partNum with plain `<` / `>` rather than `localeCompare`, and the contract's test set uses `'10'`, `'3001'`, `'9'` so SQLite BINARY, Dexie array keys and memory must agree on string order.
- Spares are not stored locally (RESEARCH A12), as the plan says. The user confirms this at the plan 02-07 pick.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] Distinct message when local storage fails to save**
- **Found during:** Task 2 (Add set states)
- **Issue:** The UI-SPEC has one copy line for a failed add, "Couldn't download <name>...". If `addSet` itself fails (storage, not network), that text would blame the connection.
- **Fix:** A `CatalogError` shows the specified copy; any other error shows "Couldn't save <name> on this device." This line is not in the UI-SPEC copy table.
- **Files modified:** app/src/app/add.tsx
- **Committed in:** cb1ee72

**2. [Rule 1 - Bug] Browser focus outline drew a second ring inside the search field**
- **Found during:** Task 1 (screenshot at 390x844)
- **Issue:** Chrome's default outline showed a white ring inside the accent-bordered wrapper. `outlineWidth: 0` did not remove it, because the default outline style is `auto`.
- **Fix:** `outline-style: none` through a web-only style spread, cast because the React Native types list only the native values. The wrapper's accent border is the focus indicator, as the UI-SPEC says.
- **Files modified:** app/src/app/add.tsx
- **Committed in:** 1b8b674 (carried into cb1ee72 after a refactor)

**3. [Rule 3 - Blocking] UI-SPEC token additions needed by the modal**
- **Found during:** Task 1
- **Issue:** The UI-SPEC allows three edits to `tokens.ts` and two icons, and the modal needs them (16 px input to stop iOS zooming, the 640 px column, the search icon). Plan 02-02's file list did not name `tokens.ts` or `Icon.tsx`.
- **Fix:** Added `type.input`, `layout.contentMax`, and the `search` and `chevronRight` icons (deep imports, already-installed package). `type.ringValue` is left for plan 02-04 as the UI-SPEC assigns it. `theme.test.ts` still passes.
- **Files modified:** app/src/theme/tokens.ts, app/src/components/Icon.tsx
- **Committed in:** 1b8b674

**4. [Rule 3 - Blocking] RED needed a stub to fail on assertions**
- **Found during:** Task 2 RED
- **Issue:** `catalog.test.ts` imports `../guards`, which did not exist, so the whole suite would fail at load rather than on assertions.
- **Fix:** Committed a `guards.ts` stub that accepts everything with the tests; 13 of 54 cases then failed on assertions. GREEN replaced the stub.
- **Committed in:** 85d03df, cb1ee72

---

**Total deviations:** 4 auto-fixed (1 bug, 1 missing critical, 2 blocking)
**Impact on plan:** None added a dependency or changed an interface. Deviation 1 adds one copy line the UI-SPEC does not list; say if you want it reworded.

## TDD Gate Compliance

- **Task 2:** RED `85d03df` (13 assertion failures of 54), GREEN `cb1ee72` (54 pass). REFACTOR: none. `workflow.tdd_mode` is off, so the machine RED-evidence classifier was not required.
- **Task 3:** the memory implementation from Task 1 already satisfied the 12 contract cases, so there was no RED commit for it; the cases were written after the code they check. I compensated with the three mutation runs described above, which each failed at least one case, so the cases do detect the clamp, delta and ordering rules. This is a pinning suite, not a driving one.

## Issues Encountered

- The first full Playwright run in a session reports about 2.4 minutes (browser start on this WSL machine); later runs take under 3 seconds of test time.
- Prettier and ESLint printed "modified file" notices after `prettier --write`; no functional effect.

## User Setup Required

None - no external service configuration required.

## Known Stubs

- `app/src/app/(tabs)/index.tsx`: stored sets render as plain text cards with name and `<setNum> · <n> parts`. Intentional; plan 02-04 replaces them with `SetCard`, `ProgressRing`, the empty-state line and the placeholder set screen. The Stack declares `set/[setNum]` with no route yet (also plan 02-04), so Expo Router may warn in dev.
- `app/src/data/createRepositories.web.ts`: data lives in memory only and is lost on reload. Intentional until the user picks a storage engine (plan 02-07) and plan 02-08 wires it.

## Threat Flags

None. T-02-03 (response.ok, JSON.parse guard, shape checks, wrong-set check; e2e covers HTML and 500) and T-02-04 (SET_NUM_RE before the URL is built, no fetch for invalid input) are mitigated and tested.

## Next Phase Readiness

- Plan 02-04 can build SetCard, ProgressRing, PrimaryButton and the set placeholder on `useRepositories().sets.listSets()` and `getSet()`.
- Plan 02-05 implements the subset target (`addSet`, `getSet`, `loadParts`, `setFound`) for both engines and runs `subsetCases` through `runCases()` on the device.
- Open for the user at the pick (02-07): spares are not stored locally; `@types/node` is still undeclared (from 02-01).

## Self-Check: PASSED

- Files: all 21 created files listed above exist.
- Commits `1b8b674`, `85d03df`, `cb1ee72` and `565748a` are ancestors of HEAD; `git rev-list --count 3c3838f..HEAD` gave 4.
- Gates re-run after the last commit: `npm run lint`, `npm run typecheck`, `prettier --check .`, `npm test` (4 suites, 85 tests), `npm run export:test`, `npm run e2e` (12 passed), the screen import guard probe.

---
*Phase: 02-app-skeleton-and-storage-spike*
*Completed: 2026-11-28*
