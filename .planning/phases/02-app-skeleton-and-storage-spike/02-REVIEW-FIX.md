---
phase: 02-app-skeleton-and-storage-spike
fixed_at: 2026-11-29T00:00:00Z
review_path: .planning/phases/02-app-skeleton-and-storage-spike/02-REVIEW.md
iteration: 1
findings_in_scope: 9
fixed: 9
skipped: 0
status: all_fixed
---

# Phase 2: Code Review Fix Report

**Fixed at:** 2026-11-29
**Source review:** .planning/phases/02-app-skeleton-and-storage-spike/02-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 9 (CR-01, WR-01 to WR-08; fix_scope critical_warning, WR-08 included at the caller's request)
- Fixed: 9
- Skipped: 0

IN-01 to IN-09 are out of scope for this run and remain in REVIEW.md.

## Fixed Issues

### CR-01: Concurrent operations on a lost connection cancel each other's reopen

**Files modified:** `app/src/data/engines/dexie/DexieEngine.ts`, `app/src/data/engines/dexie/__tests__/DexieEngine.test.ts`
**Commit:** 6f0d01c
**Applied fix:** `guarded` now uses a single-flight `reopen(seen)` with a `generation` counter, as the review suggested. Only the first failing operation closes and reopens. The others await the same promise, or retry straight away if a reopen has already finished since they started. New Jest case: after `engine.db.close()`, 20 parallel `setFound` calls all return a value, and the stored found sum and the set's `partsFound` match. I checked that this case fails (1 failed, 17 passed) with the old `guarded` and passes with the new one.

### WR-01: `setFound` stores NaN or fractional counts

**Files modified:** `app/src/data/engines/dexie/DexieEngine.ts`, `app/src/data/memory/MemoryRepositories.ts`, `app/src/data/repositories.ts`, `app/src/data/contract/cases.ts`
**Commit:** e3aa4be (shared with WR-02, because both touch the same lines in the same files)
**Applied fix:** Both engines reject a non-finite `found` (NaN, Infinity, -Infinity) with a `RangeError` before touching storage. Fractions are truncated before clamping. The `ProgressRepository.setFound` doc comment now says so. New shared contract case: "setFound rejects a count that is not finite and truncates a fraction". It runs against memory, Dexie in Jest and the /spike page.

### WR-02: Memory and Dexie disagree on `updatedAt` for an unchanged count

**Files modified:** `app/src/data/memory/MemoryRepositories.ts`, `app/src/data/repositories.ts`, `app/src/data/contract/cases.ts`
**Commit:** e3aa4be
**Applied fix:** The rule is "a no-op tap changes nothing", the same as Dexie. The memory engine now returns early when `next === row.found`, and the interface doc comment states the rule. New shared contract case: "setFound with a count equal to the stored one changes nothing, updatedAt included".

### WR-03: The shape guard does not check `colorHex`

**Files modified:** `app/src/catalog/guards.ts`, `app/src/catalog/__tests__/catalog.test.ts`
**Commit:** 95a0ffa
**Applied fix:** `checkPart` requires `/^[0-9A-Fa-f]{6}$/` and names `parts[i].colorHex` when it fails. The guard test is parametrised over `''`, `'0055BG'`, `'0055B'`, `'0055BFF'`, `'red; x'` and `'url(x)'`. The `#`-prefixed case was left out because the project's lint rule bans hex literals outside `src/theme`.

### WR-04: Storage read failures are silently dropped or shown as "not on this device"

**Files modified:** `app/src/app/(tabs)/index.tsx`, `app/src/app/set/[setNum].tsx`
**Commit:** 9c86b9d
**Applied fix:** The Sets tab has a `loadFailed` state. It shows "Couldn't read your sets. Your data is not deleted. Try again." with a "Try again" button that re-runs the load. The set screen records `error: true` for a rejected `getSet` and shows a separate "Couldn't read this set..." message, so the "isn't on this device" text now means only a genuinely missing set. No new Jest or e2e case was added for these two screens, because there is no existing harness for a failing repository. They are covered by typecheck, lint and the existing e2e specs for the happy and not-found paths.

### WR-05: A NUL byte in the URL crashes the test and preview server

**Files modified:** `app/scripts/data-middleware.js`, `app/scripts/serve-export.mjs`, `app/scripts/__tests__/data-middleware.test.js`
**Commit:** d3a7a9f
**Applied fix:** Both the data middleware and the static branch answer 400 when the decoded path contains `\0`, before `path.resolve` and `fs.stat`. `sendFile` in `serve-export.mjs` now has a stream `error` handler (the data middleware already had one). New middleware test for `/data/v1/a%00b`. The static-branch change in `serve-export.mjs` has no automated test and I could not check it against a live server (see the note under Verification).

### WR-06: Reusable workflow pinned to `@main`

**Files modified:** `.github/workflows/spike-deploy.yml`
**Commit:** 2ea24d9
**Applied fix:** The `uses:` ref is now the commit SHA that `git ls-remote git@github.com:CultOfTheDeadCrow/hetzner-deployment.git refs/heads/main` returned on 2026-11-29 (`ef24b69456a80d2a8d7ec1657da3fd4ec64f64cd`), with a `# main as of 2026-11-29; bump deliberately` comment. The SHA was read from the remote, not guessed. It is the same commit `@main` resolved to at that moment, so behaviour is unchanged. Please confirm the infra repo's access setting still allows this repo to call it by SHA. The change was only YAML-parsed locally, because the workflow cannot run here.

### WR-07: The deploy workflow has no concurrency guard

**Files modified:** `.github/workflows/spike-deploy.yml`
**Commit:** 5fdb5b7
**Applied fix:** Added `concurrency: { group: spike-deploy, cancel-in-progress: false }`. This deviates from the review's `cancel-in-progress: true` on purpose. Cancelling a deploy half way could leave the service in a partial state. With `false` a newer dispatch waits for the running one, so the newest dispatch always finishes last, which fixes the stale-build-last problem.

### WR-08: Phantom requirement: SQLite-era contract scope and nullable survival variant (necessity)

**Files modified:** `app/src/data/contract/describeRepositoryContract.ts`, `app/src/data/contract/cases.ts`, `app/src/data/engines/dexie/__tests__/DexieEngine.test.ts`, `app/src/data/memory/__tests__/MemoryRepositories.test.ts`, `app/src/spike/engines.ts`, `app/src/spike/SpikeScreen.tsx`
**Commit:** 28d6a56
**Status:** fixed: requires human verification (it removes code)
**Applied fix:** `describeRepositoryContract(label, factory, dispose?)` now has one signature and runs `allCases`. The `'subset'` overload and the `scope` parameter are gone, and both callers were updated. `SpikeVariant.survival` is non-nullable. The `survivalVariants` filter is replaced by `SPIKE_VARIANTS`, and the `variant.survival!()` assertions are gone. The `SubsetTarget` doc comment is corrected. `subsetCases` and `fullCases` keep their names. All 159 Jest tests and the 29 e2e tests (including the /spike contract page) pass.

## Skipped Issues

None.

## Verification

The commands ran in the main checkout, `/home/reset/Coding/rummage/app` on branch `main`. They did not run in an isolated worktree. A hand-rolled worktree has no `node_modules`, and the task asked for the app gates, so the fixes were made and committed directly on `main`, one commit per finding. The numbers are reproducible from the working tree. The tree was clean apart from the untracked `.planning/state.json`, which was already there before this run.

Results after the last commit (28d6a56):

- `npm run -s lint`: no output, exit 0.
- `npm run -s typecheck`: no output, exit 0.
- `npx prettier --check .`: "Checking formatting... All matched files use Prettier code style!"
- `npx jest`: "Test Suites: 8 passed, 8 total / Tests: 159 passed, 159 total" (158 after WR-04, 159 after WR-05 added the NUL test).
- `RUMMAGE_DATA=fixture npm run -s export:test`: "Exported: dist".
- `RUMMAGE_DATA=fixture npm run -s e2e`: "29 passed (2.5m)", including "dexie passes every repository contract case in a real browser" and the perf guard.

Notes:
- A `node scripts/serve-export.mjs` process (pid 174718, started 2026-11-28 18:37, listening on port 8101, parent pid 960) was already running before this run and is not mine. Playwright may reuse it, so the e2e run may have used that older server code. This means the e2e run does not exercise the WR-05 change to `serve-export.mjs`. That change is covered only by the middleware unit test (for the data branch) and by reading the code. I tried a live `curl` check against a fresh server, but my own cleanup command killed the shell, so no result was obtained. A manual check is `curl -s -o /dev/null -w '%{http_code}' 'http://localhost:<port>/%00'`, which should print 400.
- The logic-change findings (CR-01, WR-01, WR-02, WR-04) pass syntax, type and test checks. Please confirm the intended semantics: a no-op tap leaves `updatedAt` alone in both engines, and a non-finite count rejects.

---

_Fixed: 2026-11-29_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_

## Orchestrator check (after the fixer returned)

- CR-01 code read: single-flight `reopen(seen)` with a generation counter; a late failure cannot close an already reopened connection.
- WR-05 checked live on a fresh `PORT=8199 node scripts/serve-export.mjs`: `/` 200, `/%00` 400, `/data/v1/%00` 400, `/data/v1/meta.json` 200, server still up afterwards (200). The e2e runs may have reused a `serve-export.mjs` process started 2026-11-28 on port 8101, so this live check is the evidence for the static branch.
