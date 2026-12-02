# Rummage

> **Source of truth:** the full specification is [`/PROJECT.md`](../PROJECT.md) in the repo root
> (pipeline rules, data model, screens, sync API, hosting, constraints). This file holds only the
> GSD project context and points to the spec for details. When the two disagree, the spec wins
> unless a Key Decision below says otherwise. Design reference: [`/docs/design/DESIGN.md`](../docs/design/DESIGN.md).

## What This Is

An installable web app (PWA, iPhone and iPad first) for rebuilding a brick set from loose parts.
You add a set by its number, sort your bricks into colour piles, then go through one pile at a time,
counting what you find. Whatever is still missing becomes a shopping list. It works fully offline and
is built for me and my family.

## Core Value

**Pile-by-pile sorting that is fast and never loses a count.** Tapping through the largest pile of a
1,500-part set must feel instant on a mid-range iPhone, and found counts must survive app closes,
reboots, iOS storage wipes and switching between iPhone and iPad.

## Requirements

### Validated

- ✓ **Pipeline** — Rust CLI turns Rebrickable CSV dumps into static JSON (families, categories, set index, one file per set), with inventory expansion, colour-family mapping that fails on unmapped colours, and golden tests. *(Spec Part 1)* — Phase 1
- ✓ **App skeleton + storage spike** — Expo Router tabs, web export, repository interfaces behind a shared contract, storage engine chosen (Dexie/IndexedDB), add a set from fixture JSON. *(Spec Part 2, Local storage)* — Phase 2
- ✓ **Sorting screen** — pile rail, pile view with "Hide found", part tiles with steppers, "Next pile" footer, responsive virtualised grid, optimistic per-part write queue with revert and retry. *(Spec Part 2, Screens 2)* — Phase 3 (SORT-09 real-iPhone scroll check deferred to Phase 4 staging; the set card's shopping-list state arrives in Phase 7)
- ✓ **Staging deployment** — Traefik v3.7 edge (no second proxy), nginx web container serving the app and `/data/v1/`, staging and production subdomains over HTTPS, nightly data pipeline published as GHCR data images with alias tags, Promote/rollback workflow, CI lint+tests+web export, `docs/operations.md`. *(Spec Part 4)* — Phase 4 (Uptime Kuma monitors and spike cleanup deferred to backlog 999.1/999.2)
- ✓ **PWA and offline** — manifest and amber-ring Home Screen icon, Workbox service worker (`skipWaiting` off, user-driven update banner), image prefetch with Retry and an offline-aware download card, `persist()` with the result in Settings, iOS install banner, shared top clearance below the iOS 27 status-bar band; verified on a real iPhone 14 and iPad in airplane mode and after a reboot. *(Spec Part 2, Offline)* — Phase 5

### Active

Grouped by the spec's milestones (all 8 are v1). Details per item are in the spec section named.

- [ ] **Sync** — Rust Axum + SQLite service, anonymous 128-bit sync key, last-write-wins per set with tombstones, client sync triggers, Settings screen with key and QR. *(Spec Part 3)*
- [ ] **Shopping list** — per-set switches, grouped by colour family, merged across sets, BrickLink XML and CSV export via Web Share. *(Spec Part 2, Screens 3)*
- [ ] **Data refresh** — newer data versions offered on start; refresh keeps found counts, clamped to the new required quantity. *(Spec Part 2, Data updates)*

### Out of Scope

- Camera, scanner or image recognition — not the problem being solved
- Build suggestions — not the problem being solved
- User accounts (login, email, passwords) — the anonymous sync key covers backup and multi-device
- Native builds (Android APK, iOS sideloading) — later, from the same codebase; don't rule them out now
- Shared "Bricks" parts pool across sets — later; the schema must not make it impossible
- Per-part merging or CRDTs in sync — last-write-wins per set is enough for one person on two devices
- Public launch and growth features — the audience is me and my family

## Context

- Greenfield. Monorepo: `/app` (Expo, TypeScript), `/server` (Cargo workspace: `pipeline`, `sync`), `/deploy`, `/docs`, `/.github`.
- Data comes from Rebrickable bulk CSV dumps, not their API. Column names in the spec are from memory, so check the real headers first.
- Hosting is one Hetzner server under one domain, same-origin for the app, data, image proxy and API (no CORS).
- **The server already exists and is managed from a separate repo, `~/Coding/hetzner-deployment`** (Hetzner CX22, Ubuntu 24.04, Podman). It runs a shared Traefik v3 edge proxy (Let's Encrypt resolver `letsencrypt`, shared `edge` network), Uptime Kuma, and restic backups to Cloudflare R2. Other apps live on subdomains of `infinite-sidequests.dev`.
- **Deploy pattern there (overrides the spec's copy/rsync approach):** app repos never SSH into the server. App CI builds container images, pushes them to GHCR (`:latest` + `:sha-<short>`), and calls the infra repo's reusable `build-and-deploy.yml`, which dispatches `{service, tag}` so the infra repo pulls and restarts that service. Adding an app follows `hetzner-deployment/docs/ONBOARDING-NEW-APP.md` (a `compose/rummage.yml` with Traefik labels, secrets templates, DNS, Makefile `STACK`, Kuma monitors, backups).
- iOS specifics drive much of the design: the installed home-screen app has storage separate from Safari, Safari tabs lose data after 7 days unused, there's no Vibration API, and service workers need HTTPS.
- Design mockups are in `/docs/design/mockups/`. The look must be original, not modelled on other parts-checklist apps.

## Constraints

- **Platform**: PWA first via Expo web export; code stays native-compatible (platform code behind `*.web.ts` / `*.native.ts` interfaces) — native builds come later
- **No App Store**: no paid Apple Developer account
- **Performance**: under 16 ms per tap write, under 300 ms to load a 1,500-part set, smooth scrolling of the largest pile in Safari on a mid-range iPhone
- **Offline**: every added set must work fully offline, images included
- **Accessibility**: never show status by colour alone; colour names always shown in text; accessible labels on steppers and progress rings — users sorting by colour may be colourblind
- **Theme**: dark mode first, light mode supported
- **Trademark**: no "LEGO" in the app name, icon, manifest or branding
- **Data licence**: Rebrickable attribution in About; check whether image proxying or hotlinking is allowed
- **Security**: the sync endpoint is unauthenticated, so strict input validation, body and size limits, rate limiting, the key only in the `Authorization` header and never logged, and only the key hash stored
- **Dependencies**: keep them few; ask before adding large ones or anything that blocks native builds
- **Code quality**: ESLint + Prettier (app), clippy + rustfmt (server); CI runs lint and tests for everything

## Open Questions

From the spec — ask before deciding:

- Which local storage option, after the milestone 2 spike?
- Should native builds get sync too, once they exist?
- Which domain? (The name Rummage is decided; the domain isn't. `rummage.infinite-sidequests.dev` would match the other apps.)
- Where does the nightly pipeline output live in the image-based deploy flow (e.g. a data image rebuilt nightly, or a volume)? Decide in the deployment phase.
- ~~Is the server's existing reverse proxy Traefik?~~ Yes: Traefik v3.7, see `hetzner-deployment/compose/edge.yml`.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Audience is me and my family | Keeps hardening and ops proportionate; no public launch | — Pending |
| All 8 spec milestones are v1 | User choice at initialisation | — Pending |
| Core value: fast sorting that never loses a count | Both perceived speed and durability of counts are what make the app usable | — Pending |
| Root `/PROJECT.md` spec stays the source of truth; this file summarises and links | Avoids two copies drifting | — Pending |
| Part key is `(partNum, colorId)`, not element ID | Element IDs can be null | — Pending |
| Rebrickable bulk dumps, not the API | API is rate-limited and would expose the key in the app | — Pending |
| Sync via an anonymous sync key, last-write-wins per set | No accounts needed; enough for one person with two devices | — Pending |
| Deploy through `hetzner-deployment` (GHCR images + dispatch), not copy/rsync | That repo owns the server; app repos hold no SSH credentials | — Pending |
| Spares inside minifig and sub-set inventories fold into the set's `spares`, multiplied (A3) | Keeps the required list honest; spares are never counted as missing | ✓ Good — Phase 1 golden tree confirmed by human review |
| A dangling inventory reference is a hard error naming set and key (A4) | A silent skip would ship a set file with missing parts | ✓ Good — Phase 1 |
| Pipeline output is written to a temp dir and swapped in last | A failed run must leave the previous output untouched | ✓ Good — Phase 1 (verified by tree hashes) |
| Set-number pattern `^[A-Za-z0-9][A-Za-z0-9.-]*$`, 1-64 chars | Shared contract; the Phase 6 sync validator must accept it | — Pending (Phase 6) |
| Local storage engine is Dexie (IndexedDB) | Spike rounds tied with `expo-sqlite` on web; Dexie needs no COOP/COEP headers | ✓ Good — Phase 2, Phase 3 write path built on it |
| Taps update the screen first and write through a per-part queue; a failed write reverts with a retry banner | Instant-feeling taps without ever silently losing a count | ✓ Good — Phase 3 (Jest + Playwright save-failure specs) |
| Phase 3's real-iPhone fling-scroll check (SORT-09) deferred to Phase 4 staging | Needs a deployed HTTPS build; user chose to close Phase 3 and check it on staging | — Pending (Phase 4) |
| Data versions ship as GHCR images moved by alias tags (staging, production, production-next, production-prev) | Image-based deploy with no rsync; Promote reuses the staging tag without a rebuild; one-step rollback | ✓ Good — Phase 4 (live Promote and checks pass) |
| GHCR data retention keeps the 2 newest versions plus every aliased version, in apply mode (D-07 amended from 7) | Small package, aliases always protect what is served; a deleted version cannot be rebuilt | ✓ Good — Phase 4 UAT: first apply run kept 2, deleted 3, both sites still pass |
| Sets with unknown parts/colours or dangling sub-inventories are skipped with a warning in the nightly build (supersedes A4 for the build) | One bad set in the real dumps must not block publishing all others | ✓ Good — Phase 4 |
| A new service worker waits for the user (`skipWaiting` off) and an update banner offers Reload | An open sorting session must never be swapped under the user mid-count | ✓ Good — Phase 5 UAT test 9 (update while a non-first pile was open) |
| Part images are cached when a set is added, with no expiry on the image cache | "Every added set works offline" fails if images are fetched lazily or evicted | ✓ Good — Phase 5 UAT tests 6–7 (airplane mode, after reboot) |
| Installed iOS uses top padding max(floor, inset + 44); browsers and native keep inset + 12 | iOS 27 draws a blurred band about 35 px below the safe-area inset (WebKit 301994); one shared helper keeps every screen consistent | ✓ Good — Phase 5 UAT test 10 on iPhone 14 and iPad |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-02 after Phase 5*
