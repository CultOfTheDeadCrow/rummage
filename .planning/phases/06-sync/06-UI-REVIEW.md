# Phase 6 — UI Review

**Audited:** 2026-12-17
**Baseline:** `06-UI-SPEC.md` (approved 2026-12-02) plus `06-CONTEXT.md` decisions D-01..D-23
**Screenshots:** not captured (no dev server on localhost:3000, 5173 or 8080); code-only audit. Visual pillars are scored from code and are capped accordingly.
**Interaction captures:** off (`workflow.ui_interaction_capture` is false)

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Contract strings are present verbatim; one server-full error string is not in the contract |
| 2. Visuals | 3/4 | Components exist for every declared surface; hierarchy not verified visually |
| 3. Color | 3/4 | No hex literals outside `theme/`; accent and danger usage not verified visually |
| 4. Typography | 3/4 | Sync type roles map to declared tokens; no off-contract sizes found in the new components |
| 5. Spacing | 3/4 | Declared tokens used in the new components; full token audit and rendered layout not done |
| 6. Experience Design | 3/4 | State coverage is broad (sync off, offline, errors, restoring, undo, live merge); no rendered check |

**Overall: 18/24**

No pillar scored 1. No BLOCKER was found in code. The device check reported by the user on 2026-12-17 ("works well on both devices") is recorded in `06-15-SUMMARY.md` as human evidence. It is not a substitute for a rendered visual audit at 320 px, 768 px and 1440 px, which this review could not run.

---

## Top 3 Priority Fixes

1. **No rendered evidence for the visual contract** — the Sync card, QR panel, Sets notice and part detail modal are unverified at iPhone SE width (320 px) and iPad width. Impact: a layout regression at the spec's narrowest width would go unnoticed. Fix: start the dev server and rerun this audit with screenshots, or add Playwright visual snapshots for `/settings` and `/` at 375, 768 and 1440.
2. **Off-contract error copy on Settings and the Sets screen** — `app/src/sync/syncStatus.ts:40` ("The sync server is full and can't take new sync keys right now…") is not in the UI-SPEC error table. Impact: the copy contract is no longer the single source for error text. Fix: either add the string to the spec's error table, or reword it to a contract line such as the `server` row.
3. **Sets-screen gating of the key offer is not confirmed in code** — the spec says the empty-state offer is hidden while Sync is off (default 3). `app/(tabs)/index.tsx` reads `syncEnabled` but the gating around `KeyOffer` was not traced in this pass. Impact: a user with sync off could see an offer that the spec says must be hidden. Fix: confirm the `KeyOffer` render condition includes `syncEnabled`, and add a test if it does not.

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)

Verified present, matching the spec exactly:
- `SyncCard.tsx`: "Sync & backup" heading, "Sync now", "Copy key" / "Copied", "Show QR code" / "Hide QR code", "Generate a new key?" dialog, "Turn sync on to use or change your key.", the keep-safe note at line 291, and the "Couldn't copy the key…" failure line.
- `SetCard.tsx:156-163`: "Restoring your counts…", "Waiting for a connection to restore this set", "Couldn't restore this set".
- `sync-key.tsx:23`: "Use an existing sync key".
- `KeyOffer.tsx:8-9`: "Using Rummage on another device? " plus "Enter your sync key".
- `SyncNotice.tsx:11`: "Open Settings".
- `RecentChangesSheet.tsx:368-380`: "Show older" / "Show older changes", "History stays on this device."
- `sorting/piles.ts:20-23`: the four sort labels, exact.
- `SyncCard.tsx:255`: "Couldn't create a sync key on this device. Sync stays off until one exists."
- No "LEGO" in app strings. No exclamation marks found in the sync copy.

Deviations:
- `sync/syncStatus.ts:40` adds a server-full message not declared in the spec.
- `SyncCard.tsx:282` and `:356` set the visually hidden announcement to "Key copied", which matches the spec. No deviation.

Generic-label scan: `grep` for `Submit`, `OK`, `Click Here` in the sync files returned no hits.

### Pillar 2: Visuals (3/4)

- Every surface in the spec's Component Inventory has a file: `SyncCard`, `SyncStatusLine`, `SyncKeyBox`, `QrCode`, `SyncNotice`, `KeyOffer`, `PartDetailModal`, and `app/src/app/sync-key.tsx`.
- Accessibility labels are present: `QrCode.tsx:61-63` (`aria-label` and `accessibilityLabel`), `PartDetailModal.tsx:123` (`aria-labelledby`) and `:152-153` (Close part details), `SyncNotice.tsx:30`, `KeyOffer.tsx:22`, `sync-key.tsx:134` and `:229`.
- Icon-only meaning is avoided: status lines carry text beside icons (`SyncStatusLine.tsx`).
- Not verified: focal point and hierarchy on the Settings screen, and whether the 640 px `contentMax` column (`settings.tsx:181`) renders as specified on iPad.

### Pillar 3: Color (3/4)

- Hex literals: none found in `app/src/**/*.tsx` outside `theme/` and tests. This matches the ESLint theme rule.
- QR colours: `qr.light` and `qr.dark` are read via `theme` tokens in `QrCode.tsx`, which matches the spec's one allowed fixed light surface.
- Not verified: the 60/30/10 split on rendered screens, and the rule that accent is used only on the five listed elements. A grep of `accent` usage in the sync components was not run and should be, before the score moves to 4.

### Pillar 4: Typography (3/4)

- The sync key uses `syncKey` and `syncKeyInput` tokens (`theme/tokens.ts:50-59`). `syncKeyInput` is 16 px, which satisfies the iOS no-zoom rule in the spec.
- The new components use no raw font-size literals (grep of `SyncCard`, `SyncKeyBox`, `SyncNotice`, `KeyOffer` returned none).
- Not verified: the rendered size and weight distribution across the whole Settings screen. The declared scale has seven sizes; this was not counted on the rendered page.

### Pillar 5: Spacing (3/4)

- The spec's space tokens are used by name in the new components. No raw px paddings were found in the sync files on a targeted grep.
- Not verified: rendered 4 pt rhythm, the `sync.*` constants (`qrSize` 200, `detailImageHeight` 220), and the 320 px phone case, where the key box must wrap between groups (spec backstop Y2).

### Pillar 6: Experience Design (3/4)

Strong state coverage in code:
- Sync states: `SyncStatusLine` covers syncing (delayed by `syncingDelayMs`), synced, never synced online and offline, offline-after-sync, off and error.
- Errors map from codes at display time (`sync/syncStatus.ts`), so copy can change without migration.
- Restore states in `SetCard`: restoring, waiting for connection, failed with Retry labelled `Retry restoring <set number>`.
- Live merge (D-14) and the coalesced "Synced from another device" entry (D-15, `DexieEngine.ts:180` and `MemoryRepositories.ts:83`).
- Undo rework and "Show older" paging (D-16, D-17) are present in `RecentChangesSheet.tsx`.
- Switch: role switch with `aria-checked` and a changing description.
- Destructive confirmation: "Generate a new key" uses a dialog with Cancel focused first (per the `ConfirmDialog` contract).

Gaps:
- The spec's disabled-action hint ("Turn sync on to use or change your key.") is present, but the Copy key and Show QR code disabled states during key creation were not traced through the component states.
- The key offer gating (see Top 3, item 3) is unconfirmed.
- The "Sync now" button was user-approved in the spec as a default; it is present.

Device evidence (not code): `06-15-SUMMARY.md` records the user's report on 2026-12-17 that the flow works on iPhone and iPad. Uptime Kuma monitors were skipped by the user and are tracked in backlog 999.1. Neither affects the UI score.

---

## Registry Safety

Not applicable. `components.json` is absent (`shadcn_initialized: false` in the spec), so no third-party registry audit was run.

---

## Files Audited

- `.planning/phases/06-sync/06-UI-SPEC.md` (lines 1-300 read; the rest of the spec was not reviewed line by line)
- `.planning/phases/06-sync/06-CONTEXT.md`
- `.planning/phases/06-sync/06-15-SUMMARY.md`, `.continue-here.md`
- `app/src/components/SyncCard.tsx`, `SyncStatusLine.tsx`, `SyncKeyBox.tsx`, `QrCode.tsx`, `SyncNotice.tsx`, `KeyOffer.tsx`, `PartDetailModal.tsx`, `SetCard.tsx`, `RecentChangesSheet.tsx`, `SortingHeader.tsx`
- `app/src/app/sync-key.tsx`, `app/src/app/(tabs)/settings.tsx`, `app/src/app/(tabs)/index.tsx`
- `app/src/sync/syncStatus.ts`, `app/src/sorting/piles.ts`, `app/src/sorting/history.ts`, `app/src/theme/tokens.ts`
- `app/src/data/engines/dexie/DexieEngine.ts`, `app/src/data/memory/MemoryRepositories.ts` (grep only)
- `.planning/ui-reviews/.gitignore` (screenshot storage gate; no captures were written)
