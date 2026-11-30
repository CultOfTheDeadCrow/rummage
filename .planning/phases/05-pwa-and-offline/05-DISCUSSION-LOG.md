# Phase 5: PWA and Offline - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-30
**Phase:** 05-pwa-and-offline
**Areas discussed:** Add-set download UX, Removing a set, App updates, Install banner

---

## Add-set download UX

| Option | Description | Selected |
|--------|-------------|----------|
| On the set card | Modal closes when data is saved; card shows progress; sorting usable immediately | ✓ |
| In the add modal | Modal stays open until all images are cached | |
| Both | Modal briefly, then "Continue in background" | |

| Option | Description | Selected |
|--------|-------------|----------|
| Usable + resume | Card shows missing count + Retry; auto-retry on next start; 404s are placeholders | ✓ |
| Silent retry only | No card message, background retries | |
| Block until complete | Not "ready offline" until every image is cached | |

| Option | Description | Selected |
|--------|-------------|----------|
| Auto backfill | Same resume path fills sets added before this phase | ✓ |
| Don't care | Re-add manually | |

| Option | Description | Selected |
|--------|-------------|----------|
| Include set image | Cache the set's own image too | ✓ |
| Parts only | Placeholder offline | |

---

## Removing a set

| Option | Description | Selected |
|--------|-------------|----------|
| Set screen menu | "…" in sorting header | ✓ |
| Long-press on set card | Fast but hidden | |
| Swipe on set card | Gesture conflicts, web complexity | |

| Option | Description | Selected |
|--------|-------------|----------|
| Confirm dialog | Names the set and the counts lost; no undo | ✓ |
| Remove + undo toast | Delayed delete | |
| Type set number | Strongest guard | |

| Option | Description | Selected |
|--------|-------------|----------|
| Starts fresh | Re-adding gives an empty set | ✓ |
| Restore old counts | Keep hidden counts | |

---

## App updates

| Option | Description | Selected |
|--------|-------------|----------|
| Banner, tap to reload | Drains pending writes, then reloads; otherwise applies on next cold start | ✓ |
| Next launch only | No UI | |
| Auto reload when safe | Silent reload on foreground | |

| Option | Description | Selected |
|--------|-------------|----------|
| Same set + pile | Scroll resets | ✓ |
| Also scroll position | Persist scroll offset | |

---

## Install banner

| Option | Description | Selected |
|--------|-------------|----------|
| Top of Sets tab | Card above set list | ✓ |
| Every screen, bottom | Strip above tab bar | |

| Option | Description | Selected |
|--------|-------------|----------|
| Back after 7 days | Gentle reminder | ✓ |
| Gone for good | Dismiss once | |
| Back once sets exist | Reappear on first add | |

| Option | Description | Selected |
|--------|-------------|----------|
| Detect + tailor | iPhone/iPad-specific steps, generic otherwise, none on desktop | ✓ |
| One generic text | No detection | |

| Option | Description | Selected |
|--------|-------------|----------|
| Row + explanation | Protected / Not protected / Unknown + hint | ✓ |
| Row only | Yes / No | |

---

## Claude's Discretion

- Workbox build mode, download concurrency, how progress is stored, cancelling a download on removal, how the image reference check works, handling a full storage quota.

## Deferred Ideas

- Cellular-data downloads, several sets added at once, restoring scroll position.
- Todos reviewed, not folded: part detail modal, pile sort options, undo-history fix.
