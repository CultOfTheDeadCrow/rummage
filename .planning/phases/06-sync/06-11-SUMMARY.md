---
phase: 06-sync
plan: 11
subsystem: settings
tags: [settings, storage, data-version, persistence-seam, pwa]
requires:
  - phase: 06-sync/06-09
    provides: Settings ScrollView with SyncCard and the rows card
provides:
  - readStorageUsage() behind the persistence seam (web estimate, native null)
  - formatStorageUsed(bytes) decimal-unit formatter
  - fetchMeta() / META_URL / checkMeta() guard
  - Storage used and Data version rows on Settings
affects: [settings]
tech-stack:
  added: []
  patterns: [platform-split persistence seam, guard returns string-or-null, focus-effect read with cancelled flag]
key-files:
  created:
    - app/src/catalog/fetchMeta.ts
  modified:
    - app/src/offline/persistence.d.ts
    - app/src/offline/persistence.web.ts
    - app/src/offline/persistence.native.ts
    - app/src/offline/storageStatus.ts
    - app/src/catalog/guards.ts
    - app/src/app/(tabs)/settings.tsx
    - app/src/offline/__tests__/storageStatus.test.ts
    - app/src/catalog/__tests__/catalog.test.ts
    - app/e2e/storage-row.spec.ts
key-decisions:
  - "Storage used formats in integer tenths (Math.round(bytes/100000)) so 9.95 MB prints 10 MB and 999.6 MB prints 1.0 GB, never 10.0 MB or 1000 MB"
  - "Both new rows share one ValueRow component: a single accessible group labelled '<label>, <value>'"
  - "Initial value before the first read is 'Checking...' (not specified in the plan, mirrors the Storage row)"
requirements-completed: [SETT-01]
status: complete
actuals:
  tokens: 14000
  tasks: 2
  commits: 3
plan_head_before: e87b42e8461c2c0de1c373e554928f15e4a90c6d
plan_head_after: 13cc138f0735b77de0286778e7bfd4a2c5b8371b
completed: 2026-12-02
---

# Phase 6 Plan 11: Storage used and Data version rows Summary

Settings now shows a `Storage used` row (navigator.storage.estimate, decimal MB/GB) and a `Data version` row (meta.json dataVersion, falling back to the newest stored set's version, then `Unknown`) inside the existing rows card, with the attribution caption untouched.

## Tasks

| Task | Name | Commits |
| ---- | ---- | ------- |
| 1 (tracer) | End-to-end Settings shows storage used and data version | f4907da |
| 2 (tdd) | Row rules under test | RED dffe1e7, GREEN 13cc138 |

## TDD note

The tracer shipped deliberately minimal `formatStorageUsed` (one decimal MB only) and `checkMeta` (string check only) so Task 2's RED was real: 5 tests failed (3 formatting boundaries, 2 guard cases) before GREEN, then all 105 in src/offline + src/catalog passed.

## Verification

- `npm --prefix app run typecheck`, `lint`, `prettier --check src e2e`: clean
- `npm --prefix app test`: 45 suites, 884 tests passed
- Playwright (chromium project via a temporary config on port 8120, since removed): storage-row.spec.ts, shell.spec.ts, sync-settings.spec.ts, a11y.spec.ts, 28 passed, including the new "Settings shows Storage used and Data version" and "Data version falls back to the stored sets when meta.json is unreachable".
- The full chromium e2e suite was not run; only the specs touching Settings above.
- Acceptance greps: `Data version` in settings.tsx >= 1, `readStorageUsage` in persistence.d.ts = 1, attribution caption = 1.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Two existing storage-row.spec.ts tests broke on a strict-mode violation**
- **Found during:** Task 1
- **Issue:** "a missing storage API shows Unknown" and "a rejecting persisted() shows Unknown" used `getByText('Unknown', { exact: true })`; the stubbed `navigator.storage` has no `estimate`, so the new Storage used row also reads Unknown and the locator matched twice.
- **Fix:** scoped both to `getByRole('group', { name: /^Storage, Unknown/ })`.
- **Files modified:** app/e2e/storage-row.spec.ts (in the plan's file list)
- **Commit:** f4907da

**Other notes**
- Plan listed settings.tsx only for rows; I added a `ValueRow` helper and a `useRepositories` import there (same file).
- No sub-100,000-byte or non-finite estimate values are shown: `readStorageUsage` returns null for a negative, NaN or non-number usage.

## Auth gates

None.

## Known Stubs

None.

## Threat Flags

None. T-06-28 mitigated: `checkMeta` accepts only a `^\d{4}-\d{2}-\d{2}$` dataVersion and `fetchMeta` returns only that field; anything else falls back.

## Self-Check: PASSED

Files exist (fetchMeta.ts, SUMMARY); commits f4907da, dffe1e7, 13cc138 are ancestors of HEAD; playwright.local.config.ts removed before commit; STATE.md and ROADMAP.md untouched.
