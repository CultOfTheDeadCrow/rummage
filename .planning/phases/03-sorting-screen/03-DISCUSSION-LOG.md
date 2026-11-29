# Phase 3: Sorting Screen - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-29
**Phase:** 3-Sorting Screen
**Areas discussed:** Tap feel & safety, Completed tile movement, Pile memory & Hide found, Images & iPad layout

---

## Tap feel & safety

| Option | Description | Selected |
|--------|-------------|----------|
| Instantly | Update the screen at once, write in the background, serialised per part | ✓ |
| After the write | Wait for Dexie to confirm | |

| Option | Description | Selected |
|--------|-------------|----------|
| Revert + banner | Put the count back to the stored value, non-blocking banner with retry | ✓ |
| Keep + retry silently | Leave the new count, retry in the background | |

| Option | Description | Selected |
|--------|-------------|----------|
| Tap the count | Tapping "found / required" fills to required | ✓ |
| Long-press + | Hold + to fill | |
| No shortcut | Only + and − | |

| Option | Description | Selected |
|--------|-------------|----------|
| No, − is the undo | | |
| Undo after fill only | | |
| General undo | | |

**User's choice (free text):** "1 and a history, so one can check the history (like last 10 steps) and undo steps from there as well"

Follow-ups:

| Question | Options | Selected |
|----------|---------|----------|
| Where does the history go? | In Phase 3, small / Defer to backlog | In Phase 3, small |
| Survives app close? | Yes, stored per set / Session only | Yes, stored per set |
| Undo of an older step? | Reverse that step's delta / Restore value at that time | Reverse that step's delta |

---

## Completed tile movement

| Question | Options | Selected |
|----------|---------|----------|
| When does a completed tile move? | After a short pause / Immediately / When you leave the pile | After a short pause |
| Hide found + completing part? | Same pause, then hide / Hide immediately | Same pause, then hide |
| Category headings? | No headings / Category headings | Category headings |
| Where do completed parts go? | A 'Found' section at the end / End of its own category | A 'Found' section at the end |
| Heading of an all-found category? | Yes, drop it / Keep it with '0 left' | Yes, drop it |

---

## Pile memory & Hide found

| Question | Options | Selected |
|----------|---------|----------|
| Hide found scope | Per set / Whole app | Per set |
| Last pile | Last pile opened / Last pile tapped in | Last pile opened |
| Pile done | Stay, highlight Next / Jump to the next pile | Stay, highlight Next |
| Card pile | Same as 'last pile' / Pile with most left | Same as 'last pile' |

---

## Images & iPad layout

| Question | Options | Selected |
|----------|---------|----------|
| Images until Phase 4 | Placeholder now / Rebrickable images in dev | Placeholder now |
| Missing image | Part number tile / Generic brick icon | Part number tile |
| iPad landscape rail | Vertical side column / Keep horizontal | Vertical side column |

---

## Claude's Discretion

- Pause length and animation, reduced motion
- Failure banner wording and retry
- History sheet presentation
- Side-rail breakpoint
- FlashList vs web virtualisation fallback
- Deferred Phase 2 UI review items touched by this phase

## Deferred Ideas

- History sync between devices (Phase 6)
- Shopping-list count on the Sets card (Phase 7)
- Real part images and serving (Phase 4)
