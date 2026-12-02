# Phase 6: Sync - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-02
**Phase:** 6-sync
**Areas discussed:** Todo folding, QR code, Entering a key, New key and switching, Restore and sync feedback, Folded todos

---

## Todo folding

Three pending todos matched on generic keywords only (none about sync).

| Option | Description | Selected |
|--------|-------------|----------|
| Keep all deferred | None is about sync; leave for later | |
| Fold undo fix | Recent changes undo rework | ✓ |
| Fold part detail modal | Part detail modal on card tap | ✓ |
| Fold pile sort | Pile sort options | ✓ |

**User's choice:** Fold all three.

---

## QR code

| Option | Description | Selected |
|--------|-------------|----------|
| qrcode-generator | Small MIT encoder (~20 KB), rendered with existing react-native-svg | ✓ |
| react-native-qrcode-svg | Ready-made component, pulls the larger `qrcode` package | |
| Write our own encoder | No dependency, a few hundred lines to test | |
| No QR code | Drop SYNC-02's QR part | |

| Option | Description | Selected |
|--------|-------------|----------|
| Behind a 'Show QR code' button | Key text visible, QR on tap | ✓ |
| Always visible | Under the key text | |
| You decide | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Key text always visible | As in the spec, with Copy | ✓ |
| Masked until 'Show' | | |

---

## Entering a key

| Option | Description | Selected |
|--------|-------------|----------|
| Settings, plus an offer on first start | Empty Sets screen offers key entry | ✓ |
| Settings only | As in the spec | |

| Option | Description | Selected |
|--------|-------------|----------|
| Merge, as the spec says | Pull, merge by updatedAt, push under new key | ✓ |
| Replace local with server | Clean restore, can drop unsynced work | |
| Ask each time | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Crockford-lenient | Ignore case/spaces/dashes, O→0, I/L→1, 26 chars | ✓ |
| Lenient plus a check character | 27th check symbol | |
| Exact only | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Say so, keep the old key | 404 → message, no switch | ✓ |
| Offer 'Use it anyway' | | |
| Switch silently | | |

---

## New key and switching

| Option | Description | Selected |
|--------|-------------|----------|
| Keep local sets, push under new key | Only the server side starts empty | ✓ |
| Start fully empty | Factory reset | |

| Option | Description | Selected |
|--------|-------------|----------|
| Show old key with Copy in the confirm | | ✓ |
| Plain confirm | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Leave server copy for 18-month cleanup | No DELETE endpoint | ✓ |
| Delete it on the server | New DELETE endpoint | |

| Option | Description | Selected |
|--------|-------------|----------|
| Sync on/off switch in Settings | Off = no network calls, key kept | ✓ |
| Always on | | |

---

## Restore and sync feedback

| Option | Description | Selected |
|--------|-------------|----------|
| Sets appear with their download cards | Reuse Phase 5 cards | ✓ |
| Dedicated restore screen | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Settings, plus errors you must act on | Clock ahead / key rejected also on Sets | ✓ |
| Settings only | | |
| Small sync indicator on Sets | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Update the open set live | Write queue drained before merge | ✓ |
| Hold until you leave the set | | |

| Option | Description | Selected |
|--------|-------------|----------|
| No, history stays local | | |
| Add a 'Synced from another device' entry | Summary row, not undoable | ✓ |

**Notes:** The user chose the non-recommended history entry.

---

## Folded todos

| Option | Description | Selected |
|--------|-------------|----------|
| Undo removes the step | Opposite delta, delete original entry | ✓ |
| Keep it, marked 'Undone' | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Show older paging | 10 more per tap | ✓ |
| Keep the last 10 | | |
| Fixed 50 | | |

| Option | Description | Selected |
|--------|-------------|----------|
| 4 orders, per set | Most left, Fewest left, Catalog, A–Z; local ui_state | ✓ |
| 4 orders, app-wide | | |
| Two orders | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Modal includes the stepper | | ✓ |
| View only | | |

---

## Claude's Discretion

- Server internals within the spec (sqlx vs rusqlite, crate layout, rate-limit numbers, document limits, error body)
- Key display grouping
- Restore download concurrency
- Handling a synced set whose dataVersion differs (default: fetch current data, clamp)
- Backup route (native procedure vs compose/backup.yml mount)
- Plan split for the folded UI todos

## Deferred Ideas

None.
