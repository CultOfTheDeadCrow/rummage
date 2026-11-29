---
phase: 02-app-skeleton-and-storage-spike
reviewed: 2026-11-29T08:51:44Z
depth: standard
files_reviewed: 88
files_reviewed_list:
  - .dockerignore
  - .github/workflows/ci.yml
  - .github/workflows/spike-deploy.yml
  - .gitignore
  - app/.prettierignore
  - app/.prettierrc
  - app/e2e/add-set.spec.ts
  - app/e2e/perf-guard.spec.ts
  - app/e2e/persistence.spec.ts
  - app/e2e/sets-list.spec.ts
  - app/e2e/shell.spec.ts
  - app/e2e/spike.spec.ts
  - app/e2e/synthetic.ts
  - app/eslint.config.js
  - app/metro.config.js
  - app/playwright.config.ts
  - app/public/index.html
  - app/public/manifest.webmanifest
  - app/scripts/__tests__/data-middleware.test.js
  - app/scripts/build-spike-data.mjs
  - app/scripts/data-dir.js
  - app/scripts/data-middleware.js
  - app/scripts/make-icons.py
  - app/scripts/serve-export.mjs
  - app/src/app/(tabs)/_layout.tsx
  - app/src/app/(tabs)/index.tsx
  - app/src/app/(tabs)/settings.tsx
  - app/src/app/(tabs)/shopping.tsx
  - app/src/app/_layout.tsx
  - app/src/app/add.tsx
  - app/src/app/set/[setNum].tsx
  - app/src/app/spike.tsx
  - app/src/catalog/__tests__/catalog.test.ts
  - app/src/catalog/fetchIndex.ts
  - app/src/catalog/fetchJson.ts
  - app/src/catalog/fetchSetFile.ts
  - app/src/catalog/guards.ts
  - app/src/catalog/searchIndex.ts
  - app/src/catalog/setNum.ts
  - app/src/components/AppText.tsx
  - app/src/components/Icon.tsx
  - app/src/components/PrimaryButton.tsx
  - app/src/components/ProgressRing.tsx
  - app/src/components/SetCard.tsx
  - app/src/components/SetsList.tsx
  - app/src/components/__tests__/components.test.tsx
  - app/src/data/RepositoriesProvider.tsx
  - app/src/data/contract/cases.ts
  - app/src/data/contract/describeRepositoryContract.ts
  - app/src/data/createRepositories.d.ts
  - app/src/data/createRepositories.native.ts
  - app/src/data/createRepositories.web.ts
  - app/src/data/engines/dexie/DexieEngine.ts
  - app/src/data/engines/dexie/__tests__/DexieEngine.test.ts
  - app/src/data/engines/dexie/schema.ts
  - app/src/data/engines/types.ts
  - app/src/data/fromSetFile.ts
  - app/src/data/memory/MemoryRepositories.ts
  - app/src/data/memory/__tests__/MemoryRepositories.test.ts
  - app/src/data/repositories.ts
  - app/src/data/types.ts
  - app/src/format.ts
  - app/src/spike/SpikeScreen.tsx
  - app/src/spike/__tests__/harness.test.ts
  - app/src/spike/__tests__/syntheticSet.test.ts
  - app/src/spike/bench.ts
  - app/src/spike/browser.d.ts
  - app/src/spike/browser.native.ts
  - app/src/spike/browser.web.ts
  - app/src/spike/deviceContext.ts
  - app/src/spike/engines.ts
  - app/src/spike/fetchTimed.ts
  - app/src/spike/fingerprint.ts
  - app/src/spike/params.ts
  - app/src/spike/report.ts
  - app/src/spike/rng.ts
  - app/src/spike/scorecard.ts
  - app/src/spike/stats.ts
  - app/src/spike/survival.ts
  - app/src/spike/syntheticSet.ts
  - app/src/theme/ThemeProvider.tsx
  - app/src/theme/__tests__/theme.test.ts
  - app/src/theme/fonts.ts
  - app/src/theme/tokens.ts
  - deploy/spike/Dockerfile
  - deploy/spike/check-headers.sh
  - deploy/spike/headers.conf
  - deploy/spike/nginx.conf
findings:
  critical: 1
  warning: 8
  info: 9
  total: 18
  necessity: 1
status: issues_found
---

# Phase 2: Code Review Report

**Reviewed:** 2026-11-29T08:51:44Z
**Depth:** standard
**Files Reviewed:** 88
**Status:** issues_found

## Summary

I read all 88 files in scope: the Dexie engine and schema, the memory repositories, the contract cases, the catalog fetch and guard code, the screens and components, the spike harness, the dev and test servers, the nginx/Docker spike host and both workflows. I also read the 02-07 and 02-08 summaries and CLAUDE.md for context.

The storage layer has one blocker, and I confirmed it by running it. The "reopen after a lost WebKit connection" path in `DexieEngine.guarded` is not safe when more than one operation is in flight. Each failed operation calls `db.close()`, and that cancels the `db.open()` another operation just started. With 2 or more concurrent calls on a lost connection, **every** call rejects. In a simulation (Dexie 4.4.7 + fake-indexeddb, the same `guarded` logic, 20 parallel `setFound` calls after `db.close()`), all 20 rejected with `DatabaseClosedError` and nothing was written. A single-flight reopen fixed it: 20/20 landed and `partsFound` was 20. This path exists for the iPhone backgrounding case (RESEARCH Pitfall 6), and that is exactly when a user's taps arrive in a burst. The Jest reopen test only covers one sequential operation, so it passes.

Other notable issues:
- `setFound` accepts `NaN` or fractional counts, and a `NaN` makes the set's `partsFound` `NaN` permanently.
- On a no-op tap the memory engine and the Dexie engine disagree about `updatedAt`.
- The guards do not check `colorHex`, although the wire type promises 6 hex digits.
- Storage read errors on the Sets tab and the set screen are swallowed or shown as "not on this device".
- The test server can be crashed by a NUL byte in the URL.
- The spike deploy calls a reusable workflow pinned to `@main`, hands it a PAT, and has no concurrency guard.
- Several SQLite-era leftovers remain: an unused `'subset'` contract scope, a nullable `survival`, stale comments and docs, the wasm check, and orphaned OPFS files on the spike devices.

The nginx header layout is correct: `headers.conf` is included in every location, and an empty value drops COOP/COEP for `?coi=off`. The data middleware's path-traversal guard holds. The CI workflow has least-privilege permissions, SHA-pinned actions, no `${{ }}` interpolation in `run:` steps, and job timeouts.

## Narrative Findings (AI reviewer)

## Critical Issues

### CR-01: Concurrent operations on a lost connection cancel each other's reopen, so every in-flight write is lost

**File:** `app/src/data/engines/dexie/DexieEngine.ts:59-68`
**Issue:** `guarded` runs `db.close(); await db.open(); return op();` separately for each failed operation. When the connection drops (WebKit after backgrounding, or Dexie's `DatabaseClosedError`), every operation that is in flight or arrives before the reopen finishes fails together. Each one then calls `db.close()`, and a `close()` while an `open()` is pending makes that open reject with `DatabaseClosedError: Database has been closed`. The first operation's reopen is cancelled by the second operation's close, and so on down the line. Reproduced with Dexie 4.4.7 + fake-indexeddb using this exact `guarded`/`isLostConnection` logic:

- 1 operation after `db.close()`: fulfilled 1, rejected 0
- 2 operations: fulfilled 0, rejected 2
- 20 operations (the contract's burst size): fulfilled 0, rejected 20, stored found sum 0

So the recovery path destroys the very writes it exists to save, in the exact case it was written for: the user reopens the app and taps quickly. Each rejected `setFound` is a found count that never reaches storage. The test `setFound also reopens and still writes` (`DexieEngine.test.ts:65-77`) covers only one sequential call, so it cannot catch this. Retrying is safe in itself because `setFound` writes an absolute value and `addSet` is guarded by `already-present`. Only the reopen coordination is broken.
**Fix:** Make the reopen single-flight, and skip it when another operation already reopened after this one started. Verified in the same simulation: 20/20 fulfilled, `partsFound` 20.
```ts
let reopening: Promise<void> | null = null;
let generation = 0; // bumps on every successful reopen

function reopen(seen: number): Promise<void> {
  if (generation !== seen) return Promise.resolve(); // someone already reopened since we started
  if (!reopening) {
    reopening = (async () => {
      db.close();
      await db.open();
      generation++;
    })().finally(() => {
      reopening = null;
    });
  }
  return reopening;
}

async function guarded<T>(op: () => Promise<T>): Promise<T> {
  const seen = generation;
  try {
    return await op();
  } catch (e) {
    if (!isLostConnection(e)) throw e;
    await reopen(seen);
    return op();
  }
}
```
Add a Jest case: `engine.db.close()`, then `Promise.all` of 20 `setFound` calls on distinct parts. Expect every result to be non-null and `partsFound` to equal the sum of the rows.

## Warnings

### WR-01: `setFound` stores `NaN` or fractional counts, and a `NaN` permanently corrupts `partsFound`

**File:** `app/src/data/engines/dexie/DexieEngine.ts:111-119`, `app/src/data/memory/MemoryRepositories.ts:75-78`
**Issue:** Both engines clamp with `Math.max(0, Math.min(required, found))`. With `found = NaN` the result is `NaN`. `NaN === part.found` is false, so `found: NaN` is written and `s.partsFound += NaN - part.found` turns the set row's denormalised sum into `NaN`. Every later delta keeps it `NaN` (`NaN + x = NaN`), and `percentFound` (`format.ts:14-15`) returns `NaN`, so the ring reads "NaN%". A fractional value such as `2.5` is also stored as is. The interface (`repositories.ts:25-28`) promises "a found count clamped to 0..required", and this is the last layer before the data reaches durable storage. No Phase 2 screen calls it with arbitrary input yet, but Phase 3's stepper will, and the contract has no case for it.
**Fix:** Reject or normalise non-integer input at the repository boundary in both engines, and add a contract case:
```ts
if (!Number.isFinite(found)) throw new RangeError(`setFound: ${found} is not a finite count`);
const next = Math.max(0, Math.min(part.required, Math.trunc(found)));
```

### WR-02: The memory and Dexie engines disagree on `updatedAt` for an unchanged count

**File:** `app/src/data/memory/MemoryRepositories.ts:75-79` vs `app/src/data/engines/dexie/DexieEngine.ts:112`
**Issue:** Dexie returns early when `next === part.found` and leaves the set row's `updatedAt` alone (`bench.ts:100-102` relies on this). The memory engine always sets `set.updatedAt = nowIso`, even on a no-op. The interface text (`repositories.ts:26-27`) says `updatedAt` "becomes nowIso". The UI tests run against memory, the app runs against Dexie, and `updatedAt` will feed sync conflict handling in Phase 6, so the two engines have to agree. No contract case covers a no-op tap.
**Fix:** Pick one rule (most likely "a no-op changes nothing"), apply it in `MemoryRepositories.setFound` (`if (next === row.found) return next;` before mutating), update the doc comment, and add a contract case that writes the same value twice and checks that `updatedAt` stays at the first timestamp.

### WR-03: The shape guard does not check `colorHex`, although the type and the stored rows rely on it

**File:** `app/src/catalog/guards.ts:16-18`
**Issue:** `colorHex` is checked only for being a string. `types.ts:16` documents it as "6 hex digits, no '#'", and the value is copied into `set_parts` permanently, with no refresh path in this phase. Phase 3 will build colour swatches from it, so a malformed or hostile data file (`""`, `"red; …"`, `"url(…)"`) would be persisted and later reach style values. The guard's own comment (`guards.ts:3-5`) says "Nothing unchecked reaches addSet".
**Fix:**
```ts
if (!/^[0-9A-Fa-f]{6}$/.test(part.colorHex as string)) return `${where}.colorHex is not 6 hex digits`;
```
Add a guard test with a bad value.

### WR-04: Storage read failures are silently dropped or shown as "not on this device"

**File:** `app/src/app/(tabs)/index.tsx:27-32`, `app/src/app/set/[setNum].tsx:40-43`
**Issue:** On the Sets tab, a rejected `listSets()` only calls `console.warn`. `stored` stays `null`, so the screen shows neither the cards nor the empty state, and there is no retry. On the set screen, a rejected `getSet()` is mapped to `{ set: null }`, which renders "This set isn't on this device." For an app whose core promise is "never loses a count", telling the user their set is gone after a transient IndexedDB failure (exactly the lost-connection case from CR-01) is wrong and alarming. The user may delete and re-add the set, or give up.
**Fix:** Keep an error state apart from "not found". On the Sets tab, render a text message such as "Couldn't read your sets. Try again." with a Retry button that re-runs the load. On the set screen, set `{ setNum, set: null, error: true }` and render a storage-error message instead of the not-on-device text.

### WR-05: A NUL byte in the URL crashes the test and preview server

**File:** `app/scripts/data-middleware.js:24-36`, `app/scripts/serve-export.mjs:72-89`, `app/scripts/serve-export.mjs:55`
**Issue:** `decodeURIComponent('%00')` produces a path containing `\0`. That path passes the `startsWith(root + sep)` check, and then `fs.stat` throws `ERR_INVALID_ARG_VALUE` **synchronously** (verified: `mw({url:'/data/v1/a%00b'})` throws). In `serve-export.mjs` the throw escapes the `http.createServer` listener as an uncaught exception, so the process exits. A request to `/data/v1/%00`, or to `/%00` on the static branch, kills the server that Playwright and local device checks depend on. `fs.createReadStream(file).pipe(res)` at line 55 also has no `error` handler, which is a second crash path. Metro's connect stack catches sync throws, so the dev server only answers 500.
**Fix:** Reject NUL before resolving the path, in both places, and handle stream errors:
```js
if (rel.includes('\0')) { res.statusCode = 400; return res.end(); }
// serve-export sendFile:
const stream = fs.createReadStream(file);
stream.on('error', () => { if (!res.headersSent) res.statusCode = 500; res.end(); });
stream.pipe(res);
```
Add a middleware test for `/data/v1/%00`.

### WR-06: The spike deploy calls a reusable workflow pinned to `@main` and gives it a PAT and `packages: write`

**File:** `.github/workflows/spike-deploy.yml:21,28-29`
**Issue:** `uses: CultOfTheDeadCrow/hetzner-deployment/.github/workflows/build-and-deploy.yml@main` is a mutable ref. Whatever is on that branch at run time gets `INFRA_DISPATCH_TOKEN` (a PAT with Contents read/write on the infra repo) and a `GITHUB_TOKEN` with `packages: write`. Any change pushed to `main` there, including an accidental or compromised one, runs with those credentials, and two runs of the same commit can build differently. The `ci.yml` in this repo pins every action to a SHA, so this is also inconsistent with its own convention.
**Fix:** Pin the reusable workflow to a commit SHA with a version comment, e.g. `.../build-and-deploy.yml@<40-char-sha> # main as of 2026-11-xx`, and bump it deliberately.

### WR-07: The deploy workflow has no concurrency guard

**File:** `.github/workflows/spike-deploy.yml:8-15`
**Issue:** This is a deploy workflow (`workflow_dispatch`, which calls build-and-deploy for service `rummage-spike`). Without a `concurrency` group, two dispatches, for example from two branches or a double click on "Run workflow", run in parallel. The older one can finish last, so `:latest` and the server end up on the stale build while the build stamp check (D-07) points at the other one.
**Fix:**
```yaml
concurrency:
  group: spike-deploy
  cancel-in-progress: true
```

### WR-08: Phantom requirement: SQLite-era contract scope and nullable survival variant

**File:** `app/src/data/contract/describeRepositoryContract.ts:6-11,18-27`, `app/src/data/contract/cases.ts:8-12`, `app/src/spike/engines.ts:20`, `app/src/spike/SpikeScreen.tsx:208,231,260`
**Category:** necessity
**Issue:** The `'subset'` overload of `describeRepositoryContract` and the `SubsetTarget` type existed for the expo-sqlite variants, which implemented only add/load/tap. The only two callers now pass `'full'` (`MemoryRepositories.test.ts:4`, `DexieEngine.test.ts:21`), and `SpikeEngine` is `Repositories & lifecycle` (`engines/types.ts:6`). Likewise `survival: (() => SpikeEngine) | null` only existed for `sqlite-memory`. The one remaining variant has a non-null `survival` (`engines.ts:29`), so the `survivalVariants` filter and the `variant.survival!()` non-null assertions guard against a state that cannot occur. The `SubsetTarget` doc comment ("What the spike engines implement (D-05)") is now false.
**Fix:** Drop the `'subset'` overload and the `scope` parameter (always run `allCases`), make `survival` non-nullable, and remove the filter and the `!` assertions. Keep `subsetCases` and `fullCases` as names if they help grouping, or merge them.

## Info

### IN-01: Cancel during an in-flight add still stores the set, then fires a second navigation later

**File:** `app/src/app/add.tsx:99-118,284-288`
**Issue:** Cancel is not disabled while `adding` is set. If the user taps a result and then Cancel, the modal closes, but `fetchSetFile` and `addSet` carry on and store the set the user just cancelled. Then the stale closure calls `close()` again: `router.back()` (or `replace('/')`) runs from wherever the user is by then, which can pop a set screen they just opened or switch tabs.
**Fix:** Track mount and cancel state in a ref (`cancelledRef.current = true` in Cancel and on unmount). Skip the store and the `close()` once it is set, or disable Cancel while an add is running.

### IN-02: expo-sqlite leftovers in comments, docs and the header check

**File:** `app/src/data/engines/dexie/DexieEngine.ts:47,95`, `app/src/spike/SpikeScreen.tsx:345-346`, `app/eslint.config.js:29-32`, `deploy/spike/check-headers.sh:133`, `deploy/spike/README.md:9,16-17`
**Issue:** "like the other engines" and "like SQLite BINARY" refer to the removed engine, and only memory remains. "in both survival engines": there is one. `check-headers.sh` keeps a `.wasm` content-type branch that only the wa-sqlite asset needed. The README still describes the spike as "expo-sqlite web against Dexie" and says `?coi=off` exists "to test expo-sqlite". The `expo-sqlite` entry in `ENGINE_PATHS` is a harmless ban, but its message implies the package is a valid engine choice.
**Fix:** Reword the comments to describe Dexie and memory only, drop the `.wasm` branch, update the README's purpose line and the `?coi=off` rationale (COOP/COEP are now optional hardening per 02-07), and either keep the eslint entry with a "removed engine, do not reintroduce" message or remove it.

### IN-03: "Clear all data" no longer removes the SQLite files that earlier spike builds left on the devices

**File:** `app/src/spike/engines.ts:41-52`
**Issue:** Earlier spike builds created expo-sqlite databases (`rummage-spike.db`, `rummage-spike-bench-*.db` and `rummage-spike-contract-*.db` on OPFS or the wa-sqlite VFS) on the iPhone and iPad spike origin. `destroyAllSpikeData` now deletes only IndexedDB names with the `rummage-spike` prefix, so those files stay behind and keep using quota. D-14's "Clear all data" promise no longer holds on those devices.
**Fix:** Either add a best-effort OPFS sweep (`navigator.storage.getDirectory()` and remove entries starting with `rummage-spike`) behind `browser.web.ts`, or note it in the README teardown, which already says "clear site data", and in the spike page text.

### IN-04: The spike page code still ships in non-spike exports

**File:** `app/src/app/spike.tsx:4,7-9`
**Issue:** The comment says the benchmark "is part of the build only when EXPO_PUBLIC_SPIKE=1". A probe `expo export` without `EXPO_PUBLIC_SPIKE` (output in the scratchpad, not the repo) still produced `_expo/static/js/web/spike-<hash>.js` containing `rummage-spike-bench`. Only the render is gated, and the static import keeps the module in the route chunk. It loads only when `/spike` is visited, so the cost is small, but the claim is wrong and the destructive spike code is deployed with production.
**Fix:** Fix the comment. If exclusion matters for Phase 4, move the route behind a build-time file (e.g. generate `spike.tsx` only in spike builds) or use a dynamic import inside the `SPIKE_ENABLED` branch.

### IN-05: `build-spike-data` accepts a missing `dataVersion` as year 0

**File:** `app/scripts/build-spike-data.mjs:99-101`
**Issue:** `String(meta.dataVersion ?? meta.data_version ?? '')` gives `''` when both keys are missing, and `Number(''.slice(0, 4))` is `0`, which passes `Number.isInteger`. The script then writes a synthetic set with `year: 0` and `dataVersion: ''` instead of failing as the comment intends.
**Fix:** `if (!/^\d{4}/.test(dataVersion)) fail(...)` before deriving `year`.

### IN-06: `.dockerignore` does not exclude `.env` files

**File:** `.dockerignore:1-10`
**Issue:** `.env` and `.env.*` are gitignored but not dockerignored, so a local `podman build` (the README's local-run recipe) copies `app/.env*` into the build stage. `expo export` loads them and inlines every `EXPO_PUBLIC_*` value into the bundle, and the image is pushed to a public GHCR package. CI builds from a clean checkout, so the risk is limited to local builds.
**Fix:** Add `.env`, `.env.*`, `**/.env` and `**/.env.*` to `.dockerignore`.

### IN-07: The Dockerfile has unpinned base images and a comment that contradicts `metro.config.js`

**File:** `deploy/spike/Dockerfile:7,14-17,19`
**Issue:** `node:22-alpine` and `nginx:alpine` are floating tags, so two builds of one commit can differ. The comment says metro.config.js "resolves a data directory even for `expo export`", while `metro.config.js:10` says it is "Called here, not at module load, so `expo export` never needs a data directory". One of them is stale, and the `/tmp/no-data` workaround may be unnecessary.
**Fix:** Pin by digest (`node:22-alpine@sha256:…`, `nginx:alpine@sha256:…`). Check whether the export needs `RUMMAGE_DATA_DIR`, then drop the workaround or correct the metro comment.

### IN-08: The spike host sends no CSP, frame-ancestors or Referrer-Policy, and gzip has no `Vary`

**File:** `deploy/spike/headers.conf:10-13`, `deploy/spike/nginx.conf:15-17`
**Issue:** The public spike host sets COOP/COEP, `nosniff` and `noindex`, but has no `Content-Security-Policy` (at least `frame-ancestors 'none'`) and no `Referrer-Policy`. `gzip on` without `gzip_vary on` lets a shared cache in front of nginx serve gzipped JSON to a client that did not ask for it. The host is throwaway, but Phase 4 will likely copy this config.
**Fix:** Add `add_header Content-Security-Policy "default-src 'self'; frame-ancestors 'none'" always;` (check it against the export first), `add_header Referrer-Policy "no-referrer" always;` and `gzip_vary on;`.

### IN-09: `guarded` also reopens after an intentional close (a versionchange from a newer tab)

**File:** `app/src/data/engines/dexie/DexieEngine.ts:31-35,63-66`
**Issue:** `DatabaseClosedError` is treated as a lost connection. Dexie also closes the database on purpose when another tab opens a newer schema version (`versionchange`). Once a second `DEXIE_VERSIONS` entry ships, an old tab will reopen at its old version, fail with `VersionError` on every call, and show raw errors instead of "a newer version is open, reload".
**Fix:** When the schema grows, handle `db.on('versionchange')` explicitly (close and prompt a reload), and limit the reopen to the WebKit `UnknownError` case or to closes Dexie did not initiate for versionchange.

---

_Reviewed: 2026-11-29T08:51:44Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
