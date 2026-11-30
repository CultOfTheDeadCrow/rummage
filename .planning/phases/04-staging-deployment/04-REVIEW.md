---
phase: 04-staging-deployment
reviewed: 2026-11-30T00:00:00Z
depth: standard
files_reviewed: 4
files_reviewed_list:
  - .github/workflows/nightly-data.yml
  - deploy/ghcr-retention.sh
  - deploy/ghcr-retention.test.sh
  - docs/operations.md
findings:
  critical: 0
  warning: 2
  info: 2
  total: 4
  necessity: 0
status: issues_found
---

# Phase 4: Code Review Report (incremental since 39a1a5d)

**Reviewed:** 2026-11-30
**Depth:** standard
**Files Reviewed:** 4

This review is incremental since `39a1a5d` and replaces the earlier phase review. It covers gap-closure plan 04-07 (G-04-2) only: the GHCR retention default keep count going from 7 to 2, with the four alias tags still protected.

## Summary

The change itself is correct. `select_ids` now defaults to `${KEEP-2}`, and the `jq` selection protects the four aliases independently of the newest-N rule. `guard_protected` remains as defence in depth. I ran `deploy/ghcr-retention.test.sh` and it passes ("retention tests ok").

The new tests drop `KEEP` from the environment (`env -u KEEP`), so they exercise the same default the nightly uses. The workflow passes no `KEEP`, so the default of 2 is what production runs. No stale "7" remains in code, workflows or docs; the one hit is an explicit `KEEP=7` test fixture, which is intentional.

The problems are operational. Lowering the keep count and enabling `apply` mode widens the set of unprotected versions that get deleted, and that exposes a pre-existing race. The docs also contain a copy-paste hazard on the new "pause pruning" instructions.

## Warnings

### WR-01: Retention apply can race a concurrent Promote and delete the version being promoted

**File:** `.github/workflows/nightly-data.yml:38-40` (concurrency group `data-publish`), `deploy/ghcr-retention.sh:91-131`

**Issue:** Nightly (group `data-publish`) and Promote (group `deploy-production`, `promote.yml:44`) use different concurrency groups, so they can run at the same time. `run_retention` lists versions once, computes the delete set from that snapshot, then deletes one by one. Promote's `mark-next` (`promote.yml:131`) can tag an older, currently unprotected version `production-next` after the listing and before the DELETE. That version is then deleted, even though it is about to be deployed to production. `guard_protected` checks the stale snapshot, so it cannot catch this.

Deleting a data version is irreversible (Rebrickable offers only the current dumps). With keep 2 and `apply` now on, almost every old version is unprotected and deletable. Promote also explicitly accepts old tags that retention has not yet removed, so the race is reachable. The window is small but the outcome is data loss.

**Fix:** Serialise the two. The simplest option is to put the retention step in the same group as Promote by moving it to its own job:

```yaml
retention:
  needs: <data job>
  concurrency:
    group: deploy-production
    cancel-in-progress: false
```

The cheaper alternative is to re-read the tags of each candidate just before its DELETE, in the apply loop, and skip it when a protected alias has appeared:

```bash
tags=$(gh api "$path/versions/$id" --jq '[.metadata.container.tags[]?] | join(" ")') || return 1
case " $tags " in *" production-next "* | *" production "* | *" production-prev "* | *" staging "*) continue ;; esac
```

### WR-02: The "pause pruning" snippet in the docs ends with apply when pasted as a block

**File:** `docs/operations.md:239-243` (also the prose at `docs/operations.md:157-160`)

**Issue:** The "Retention mode chosen" section shows `gh variable set DATA_RETENTION_MODE --body dry-run` and `gh variable set DATA_RETENTION_MODE --body apply` in one fenced block, in that order. Pasting or running the whole block pauses pruning and then immediately re-enables it. Retention is irreversible, so someone mid-break-glass who copies the block ends up in apply mode. The break-glass paragraph does it correctly with two separate sentences.

**Fix:** Split into two labelled blocks, or comment each line:

```sh
# pause pruning
gh variable set DATA_RETENTION_MODE --body dry-run

# resume pruning (only after the aliases are back in step)
gh variable set DATA_RETENTION_MODE --body apply
```

## Info

### IN-01: Break-glass text still implies older tags are available to roll back to

**File:** `docs/operations.md:153-155`

**Issue:** "an older tag still works" is no longer broadly true for `rummage-data`. With keep 2, any tag outside the 2 newest and the four aliases is deleted on the next apply run. Only the rollback target (`production-prev`) and `staging` are reliably there. The paragraph above it (line 151) says this correctly, so the two passages read inconsistently.

**Fix:** Qualify it, for example "an older tag that still exists in GHCR (outside the 2 newest and the aliases it is usually gone)".

### IN-02: Wording and layout nits in the changed lines

**File:** `deploy/ghcr-retention.sh:2`, `docs/operations.md:236`

**Issue:** The amended header comment on line 2 runs to about 130 characters while the rest of the header wraps at about 95. The dry-run and apply summaries print "keep N", where N is the number of versions kept (`total - count`), not the `KEEP` setting. The docs line "last dry run: keep 2, would delete 0" is now easily misread as `KEEP=2`. Both predate this change, but the plan makes the ambiguity visible.

**Fix:** Re-wrap the line 2 comment. Optionally change the summaries to "retaining N versions" (and update the test assertions at `ghcr-retention.test.sh` for `keep 3, would delete 7` and `kept 3, deleted 7`).

---

_Reviewed: 2026-11-30_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
