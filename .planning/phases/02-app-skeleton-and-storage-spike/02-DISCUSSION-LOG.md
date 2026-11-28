# Phase 2: App Skeleton and Storage Spike - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-28
**Phase:** 02-app-skeleton-and-storage-spike
**Areas discussed:** Dev data source, Spike depth & devices, Light mode now?, Add-set flow & Sets list

---

## Dev data source

| Option | Description | Selected |
|--------|-------------|----------|
| Both, by env flag | Fixture for tests/CI, real out/v1 for spike/dev, same fetch code | ✓ |
| Real out/v1 only | Realistic, but CI can't use it | |
| Fixture only | No 1,500-part set for the benchmark | |

| Option (benchmark set) | Description | Selected |
|--------|-------------|----------|
| 31388-1 Koalas (1,536) | Closest to 1,500 | ✓ |
| 11379-1 Book Nook (1,690) | Headroom | |
| Two incl. BIGBOX-1 | Stress worst case | |
| You decide | | |

| Option (meaning of 1,500) | Description | Selected |
|--------|-------------|----------|
| Real + synthetic 1,500 rows | Both must pass | ✓ |
| Real set only | | |
| Pieces | | |

| Option (dev serving) | Description | Selected |
|--------|-------------|----------|
| Serve out/v1 at /data/v1 | Same URLs as production | ✓ |
| Copy subset into app/public | Can drift | |
| You decide | | |

---

## Spike depth & devices

| Option | Description | Selected |
|--------|-------------|----------|
| Benchmark harness on real repo interface | Minimal engines, in-app spike page | ✓ |
| Two complete implementations | | |
| Standalone spike, outside the app | | |

| Option (HTTPS) | Description | Selected |
|--------|-------------|----------|
| Cloudflare quick tunnel | | |
| Tailscale serve/funnel | | |
| Deploy early to the Hetzner box | | ✓ |
| You decide | | |

| Option (early deploy scope) | Description | Selected |
|--------|-------------|----------|
| Throwaway spike subdomain | Minimal nginx image, temp compose stack, COOP/COEP | ✓ |
| Start Phase 4's real stack now | | |
| Manual, no CI | | |

| Option (update test) | Description | Selected |
|--------|-------------|----------|
| Redeploy a new bundle | Visible version stamp, then reboot | ✓ |
| Close/reboot only | | |

**Devices (free text):** iPhone 14, iOS 27.2.1; iPad A16, iPadOS 26.2

---

## Light mode now?

| Option | Description | Selected |
|--------|-------------|----------|
| Themable tokens, dark only | DESIGN.md wins | ✓ |
| Ship a light palette now | | |
| Light palette + manual toggle | | |

| Option (where light goes) | Description | Selected |
|--------|-------------|----------|
| Backlog / v2 | | ✓ |
| Phase 5 | | |
| Phase 3 | | |

---

## Add-set flow & Sets list

| Option (search UI) | Description | Selected |
|--------|-------------|----------|
| Full-screen modal route | | ✓ |
| Pushed screen | | |
| Inline search on Sets | | |

| Option (results) | Description | Selected |
|--------|-------------|----------|
| Text rows, 'Added' marker | Tap adds and closes | ✓ |
| Rows with thumbnails | | |
| Confirm sheet before adding | | |

| Option (card state) | Description | Selected |
|--------|-------------|----------|
| 'Not started' + simple empty state | Card opens placeholder set screen | ✓ |
| No state line yet | | |
| Cards not tappable | | |

| Option (remove) | Description | Selected |
|--------|-------------|----------|
| Dev-only reset on spike page | | ✓ |
| Basic remove now | | |

---

## Claude's Discretion

- Index loading/search strategy, fonts, icon set, placeholder tab content, spike methodology details, `/app` layout, test setup, env-flag name, spike nginx/compose details.

## Deferred Ideas

- Light mode → backlog / v2
- Search-result thumbnails → once /img/ is served
