---
phase: 06-sync
plan: 09
subsystem: sync-ui
tags: [sync, settings, status, clipboard, key-box, sets-notice, accessibility]

requires:
  - phase: 06-sync
    provides: "06-02 SwitchRow/Icon/token seams and the Sets-screen layout; 06-05 sync engine, store, minimal card, Playwright fake"
provides:
  - "Settings Sync & backup card: Sync switch (D-11), status line in every state with Sync now (D-13, SYNC-08), key box, Copy key, keep-safe note (D-03, SYNC-02)"
  - "Pure status copy: statusLine, errorCopy (five codes), noticeCopy (clock-ahead, key-rejected)"
  - "clipboard platform triple (copyText) with the iOS select-and-execCommand fallback"
  - "Sets screen: SyncNotice line and an in-place reload on syncStore.revision"
affects: [06-10, 06-13, 06-14]

actuals:
  tokens: 14500
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "Status words are a pure function of the store state; the component only supplies the delayed running flag and the clock"
    - "Announcements come from one hidden polite region keyed to kind, last completed sync and error text, so the per-minute time refresh is never read out"
    - "Platform monospace is the 'mono' font family key (Platform.select), no font file"

key-files:
  created:
    - app/src/components/SyncStatusLine.tsx
    - app/src/components/SyncKeyBox.tsx
    - app/src/components/SyncNotice.tsx
    - app/src/sync/syncStatus.ts
    - app/src/sync/clipboard.d.ts
    - app/src/sync/clipboard.web.ts
    - app/src/sync/clipboard.native.ts
    - app/src/sync/__tests__/syncStatus.test.ts
    - app/src/components/__tests__/syncCard.test.tsx
  modified:
    - app/src/components/SyncCard.tsx
    - app/src/components/SwitchRow.tsx
    - app/src/components/Icon.tsx
    - app/src/components/PrimaryButton.tsx
    - app/src/theme/tokens.ts
    - app/src/theme/fonts.ts
    - app/src/sync/syncStore.ts
    - app/src/sync/syncEngine.ts
    - app/src/app/(tabs)/settings.tsx
    - app/src/app/(tabs)/index.tsx
    - app/e2e/sync-settings.spec.ts

key-decisions:
  - "The status line has a hidden polite announcer instead of making the visible text a live region, because a live region on the visible text would re-announce the once-a-minute relative-time refresh"
  - "A failed save of the Sync switch keeps the on-screen value in card state for the session and logs the error name only; a successful save drops the override and the store value takes over"
  - "While Sync is off the status line shows only 'Last synced <time>' (or nothing); a stored error is not shown until sync is on again"
  - "A stored error stays on screen while the latest attempt was offline; offline only adds the neutral line under a healthy 'Synced <time>'"

requirements-completed: [SYNC-02, SYNC-08, SETT-01]

coverage:
  - id: D1
    description: "Sync switch off/on with the two descriptions; off sends nothing and keeps key and data; on syncs at once"
    requirement: SETT-01
    verification:
      - kind: e2e
        ref: "app/e2e/sync-settings.spec.ts#the sync switch, status and Sync now"
        status: pass
    human_judgment: false
  - id: D2
    description: "Status line words for every state and the five error codes; Sync now clears a fixed error and keeps Last synced under an error"
    requirement: SYNC-08
    verification:
      - kind: unit
        ref: "app/src/sync/__tests__/syncStatus.test.ts (15 tests)"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-settings.spec.ts#the sync switch, status and Sync now (clock-ahead then fixed)"
        status: pass
    human_judgment: true
    rationale: "The 400 ms Syncing... delay, the minute refresh and the live-region behaviour are not covered by an automated test; the layout at 320 px with Larger Text is a backstop row that needs a real device"
  - id: D3
    description: "Key box: unmasked, groups of 4 plus 2 as separate text nodes, spoken per character; Copy key with Copied for 2 s, failure line, keep-safe note"
    requirement: SYNC-02
    verification:
      - kind: unit
        ref: "app/src/components/__tests__/syncCard.test.tsx (7 tests, fake timers for the 2 s)"
        status: pass
      - kind: e2e
        ref: "app/e2e/sync-settings.spec.ts#Copy key copies the grouped key (real Chromium clipboard)"
        status: pass
    human_judgment: true
    rationale: "The execCommand fallback only matters on iOS Safari and was not run there; line breaking of the monospace key at 320 px is a backstop row"
  - id: D4
    description: "Sets screen notice for clock-ahead and key-rejected only, opens Settings, clears after a good sync, never for offline; list updates in place on a sync"
    requirement: SYNC-08
    verification:
      - kind: e2e
        ref: "app/e2e/sync-settings.spec.ts (a rejected key shows the Sets notice until a sync works; offline never shows the notice; a sync that changes counts updates the Sets card in place)"
        status: pass
    human_judgment: false

duration: not measured
completed: 2026-12-02
status: complete
plan_head_before: 6de02c683960809c9e235577d409d1a278f3c475
plan_head_after: a2d27d7e0b1178ec88c3a0c5d44323e96033e2ca
---

# Phase 6 Plan 09: Settings sync card, key box and Sets notice Summary

**Settings now has the full Sync & backup card: a Sync switch, the sync state in words in every case with Sync now, the always-visible grouped monospace key that reads character by character and copies with a Safari fallback, and the keep-safe note; the Sets screen shows a quiet Open Settings line only for a clock error or a rejected key and reloads its list in place when a sync lands.**

## Accomplishments

- `syncStatus.ts`: `statusLine(state, now)` gives the UI-SPEC status table (syncing, synced, never synced online/offline, synced earlier and offline, off with/without a last sync, the five error codes with the last sync kept under them); `errorCopy` and `noticeCopy` map stored codes at display time.
- `SyncStatusLine`: decorative icon plus words, `Syncing…` only after 400 ms, re-render every 60 s, one hidden polite announcer keyed to the kind and completed syncs.
- `SyncCard`: renders nothing until the sync state has loaded; the switch (optimistic, failed save keeps the on-screen value), status with a secondary `Sync now` (disabled and `aria-busy` while running, hidden while off, wraps under the text), divider, key block with `SyncKeyBox`, `Copy key`, the failure line, the keep-safe note. The button row is laid out for plan 06-13's `Show QR code`.
- `SyncKeyBox`: groups of 4 plus 2 as one text node each (hyphen attached) in a wrapping row, selectable, one accessible label via `spokenKey`.
- `clipboard.{d,web,native}.ts`: `navigator.clipboard.writeText`, then a hidden read-only textarea with `select()`/`setSelectionRange`/`execCommand('copy')`, removed straight after; native rejects with a clear message.
- Tokens and fonts: `sync.syncingDelayMs`, `sync.copiedMs`, `type.syncKey`, `type.syncKeyInput`; `FontFamilyKey` gains `'mono'` (platform stack, no font file); `font.mono` no longer names JetBrains Mono.
- Settings is a ScrollView with the sync card and the rows card inside a 640 px centred column.
- Sets screen: `SyncNotice` after the install banner and `syncStore.revision` in the list effect's deps.

## Task Commits

1. Task 1 (tracer): `bd0389d` feat - status copy, status line, switch, Sync now, scrolling Settings, e2e
2. Task 2 RED: `d379a62` test - status, key box and Copy key tests
3. Task 2 GREEN: `2db8398` feat - key box, clipboard triple, Copy key, mono font, keyFailed
4. Task 3: `a2d27d7` feat - SyncNotice and the in-place Sets reload, e2e

## TDD notes (honest account)

- Task 1 is a tracer and built `statusLine`/`errorCopy`/`noticeCopy` itself, so the `syncStatus.test.ts` tests (15) **passed immediately** when written in the Task 2 RED commit; they pin the copy but did not drive it.
- The only real RED was `syncCard.test.tsx`: the suite failed to run (`Cannot find module '../../sync/clipboard'`, with the key box and clipboard files moved aside so the run was genuine). The RED commit was made in that state. After GREEN 7 tests pass. During GREEN the test file needed `await act(...)` (RNTL 14 is async) and prettier formatting; those test edits are in the GREEN commit.
- `plan` type is `execute`; the `tdd-red-evidence` classifier was not run.

## Verification (actual results)

- `npm --prefix app run typecheck`: clean. `npm --prefix app run lint`: clean. `prettier --write app/src app/e2e` (run from the repo root) changed nothing after the last edit.
- `npm --prefix app test`: 43 suites, 838 tests passed.
- `RUMMAGE_DATA=fixture npm --prefix app run export:test`, then Playwright chromium on port 8110 (see deviation 4): the whole chromium project, 120 passed, including all 6 specs of `sync-settings.spec.ts`, `a11y`, `shell`, `storage-row`, `sets-list`, `install-banner`.
- Tracer gate (Task 1): `sync-settings`, `storage-row`, `shell`: 18 passed on the shared 8100 server under the lock before expanding.
- Acceptance greps: `cloudOff` in Icon.tsx, `description` in SwitchRow.tsx, `ScrollView` in settings.tsx, `syncingDelayMs: 400` in tokens.ts, `'mono'` in fonts.ts, `JetBrains Mono` in tokens.ts 0, `execCommand` in clipboard.web.ts, `SyncNotice` and `revision` in index.tsx: all met.
- Not run: `--project=pwa`; the Rust suite (untouched); a real iPhone/iPad (iOS clipboard fallback, VoiceOver reading of the key, the 320 px Larger Text backstops, the 400 ms and 60 s timers).

## Deviations from Plan

**1. [Rule 2 - Correctness] `PrimaryButton` gained an optional `busy` prop** (file outside `files_modified`)
- The plan needs `aria-busy` on Sync now while it runs; the button had no way to set it. `busy` sets `accessibilityState.busy`. No other caller changes. **Commit:** bd0389d.

**2. [Rule 2 - Correctness] `syncStore` gained `keyFailed` and `syncEngine.start()` catches a failed `ensureSyncKey`** (files outside `files_modified`)
- The plan says the card shows `Couldn't create a sync key on this device. Sync stays off until one exists.` when no key can be created, but the store had no way to say so (and a failed start left `loaded` false, so the card would render nothing). Start now logs the error name, publishes `{ loaded: true, keyFailed: true }` and stops. **Commit:** 2db8398.

**3. [Rule 3 - Blocking] The live-update e2e uses the start sync, not a resume event**
- The plan seeds a newer remote and dispatches `visible`; the resume trigger is plan 06-08, concurrent with this plan and not in this base. The test seeds a newer remote and reloads the Sets screen: the card first shows 0 percent, then changes when the start sync applies the remote (no navigation). It exercises the same `revision` effect.

**4. [Rule 3 - Blocking] Final Playwright runs used a local config on port 8110, not the shared lock on 8100**
- After the tracer gate, an orphaned `serve-export` of sibling worktree `agent-a083ce434423d9780` was listening on 8100 and answered with its own, older bundle; my first Task 2 run (under the lock) failed two new tests because of it (the page had no switch). I did not kill the sibling's process. I ran an uncommitted config (same chromium project, `PORT=8110`, deleted afterwards) from my own `dist`. The tracer-gate run and the Task 2 failure analysis are the only runs that used 8100.

**5.** `SyncKeyBox` takes an optional `testID` (default `sync-key`), and the existing 06-05 e2e helpers read the key with `textContent()` instead of `innerText()` because the key is now seven flex items. `shell.spec.ts` needed no change.

**Total deviations:** 5 (2 Rule 2, 2 Rule 3, 1 minor). **Impact:** none on scope; two small additive changes outside the file list.

## Issues Encountered

- The shell refuses compound commands in a worktree (`&&` chains, heredoc plus other commands); I split them.
- A hung lock queue: sibling Playwright runs held `/tmp/rummage-e2e.lock` for several minutes at a time.

## Known Stubs

None. The `Show QR code` slot and the two key rows are plan 06-13 (the button row is laid out for them, the single button spans it for now).

## Threat Flags

None beyond the plan's register. T-06-23 accepted (key always visible by design); T-06-24 mitigated (copy only on press; the hidden textarea is removed in a `finally`).

## Next Phase Readiness

Plan 06-13 adds `Show QR code`, the two key rows and the disabled hint to `SyncCard` (the button row and the divider are ready). Plan 06-10 can read `ApplyRemoteResult` from `subscribeResults` as before; the Sets list already reloads on `revision`.

## Self-Check: PASSED

- Created files exist: SyncStatusLine, SyncKeyBox, SyncNotice, syncStatus.ts, clipboard.{d,web,native}.ts, syncStatus.test.ts, syncCard.test.tsx.
- Commits bd0389d, d379a62, 2db8398, a2d27d7 are on the branch (`git log 6de02c6..HEAD`).
