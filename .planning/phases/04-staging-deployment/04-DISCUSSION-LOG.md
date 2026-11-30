# Phase 4: Staging Deployment - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-30
**Phase:** 04-staging-deployment
**Areas discussed:** Hosts & staging/prod, Where nightly data lives, Part images (/img/), Spike teardown & order

---

## Hosts & staging/prod

| Option | Description | Selected |
|--------|-------------|----------|
| rummage. + rummage-staging. | Flat subdomains like rummage-spike; per-host HTTP-challenge certs | ✓ |
| rummage. + staging.rummage. | Nested staging subdomain | |

| Option | Description | Selected |
|--------|-------------|----------|
| Manual promote of a tested tag | Push to main goes to staging; workflow_dispatch promotes the same :sha image to production | ✓ |
| Git tag triggers production | v* tag deploys to production | |
| Staging only for now | Production router exists, nothing deployed yet | |

| Option | Description | Selected |
|--------|-------------|----------|
| Public, but noindex | As the spike; easy home-screen install | ✓ |
| Basic auth on staging | Private, but awkward for iOS installs and service workers | |

| Option | Description | Selected |
|--------|-------------|----------|
| Each gets its own data | Nightly updates staging; production gets data on promote | ✓ |
| Shared, one copy | Half the disk, but nightly hits production directly | |

**User's choice:** all recommended options.

---

## Where nightly data lives

| Option | Description | Selected |
|--------|-------------|----------|
| Own data image + container | rummage-data nginx behind a PathPrefix(/data) router; independent of app deploys | ✓ |
| Data image fills a shared volume | One nginx; copy step and atomic swap are new moving parts | |
| Baked into the web image | ~0.5 GB on every app deploy | |

| Option | Description | Selected |
|--------|-------------|----------|
| Only when dumps changed | Checksum compare, skip otherwise | ✓ |
| Every night | Always rebuild | |

| Option | Description | Selected |
|--------|-------------|----------|
| Last 7 + whatever production runs | Bounded, never prunes production's tag | ✓ |
| Last 30 | ~15 GB if daily | |
| You decide | | |

| Option | Description | Selected |
|--------|-------------|----------|
| GitHub's failed-run email | No setup | ✓ |
| Also an Uptime Kuma push monitor | Catches silent non-runs | |

**User's choice:** all recommended options.

---

## Part images (/img/)

Automated reads of rebrickable.com returned HTTP 402, so the terms could not be checked by a fetch.

| Option | Description | Selected |
|--------|-------------|----------|
| You check, then I record it | User reads the terms in a browser | ✓ |
| Default to proxy unless forbidden | | |
| Default to downloaded images | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Long-lived, size-capped (if proxy) | ~30 days inactive, capped proxy_cache on its own volume | ✓ |
| You decide | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Every part/colour image (if downloaded) | Largest option | ✓ (later void) |
| Only referenced, incremental | | |
| You decide | | |

**User's choice:** the user pasted Rebrickable terms §5.1–5.4. Per §5.2, hotlinking with your own cache is allowed and automated bulk
image download is not, so `/img/` is locked as an on-demand caching proxy. The "download every image" choice is void because the terms forbid it. The user confirmed this reading.

---

## Spike teardown & order

| Option | Description | Selected |
|--------|-------------|----------|
| Last plan, after staging is proven | Keep a working HTTPS build during the switch | ✓ |
| First, before building staging | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Reuse INFRA_DISPATCH_TOKEN and the access grant | | ✓ |
| Rotate to a new token | | |

| Option | Description | Selected |
|--------|-------------|----------|
| Plans edit the infra repo, user reviews and pushes | | ✓ |
| Plans edit and push too | | |

**User's choice:** all recommended options.

## Claude's Discretion

- Cache sizes, cache lifetimes and Cache-Control values (within the DEPL-02 rules); mapping staging/production onto services, tags and deploy options; CI job layout; nightly time and where the checksums are stored; Kuma monitors on the public URLs; keeping the Authorization header out of access logs.

## Deferred Ideas

- Phase 5: keep the image prefetch per-set and rate-limited (terms §5.2).
- A Kuma push heartbeat for the nightly job was declined; revisit if needed.
