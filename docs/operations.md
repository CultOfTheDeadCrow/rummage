# Rummage operations

How Rummage runs on the Hetzner server, and how to deploy, promote, roll back and check it. The
app is Rummage; its catalogue data comes from Rebrickable. Nothing here needs SSH from this repo:
the server only ever receives an image from GHCR plus a dispatch to `hetzner-deployment`.

## Hosts and routes

| Host | Purpose |
|---|---|
| `rummage-staging.infinite-sidequests.dev` | staging, every push to main lands here first |
| `rummage.infinite-sidequests.dev` | production, changes only through Promote |

Both hosts sit behind the existing Traefik (certificates from the `letsencrypt` resolver, HTTP-01,
so DNS must exist first). The six services are defined in `compose/rummage.yml` in
`hetzner-deployment`:

| Service | Serves |
|---|---|
| `rummage-web-staging`, `rummage-web-production` | the web export (nginx), the `/img/` caching proxy to the Rebrickable CDN, `/build.txt` |
| `rummage-data-staging`, `rummage-data-production` | the catalogue data under `/data/` (nginx), `/data/build.txt` |
| `rummage-sync-staging`, `rummage-sync-production` | the sync service under `/api/` (Rust, one SQLite file on the named volume `rummage_sync_<env>` at `/data`), `/api/v1/health` |

Routing per host: the web router has priority 1 and takes everything; the data router has priority
100 and takes `PathPrefix(/data/)`; the sync router has priority 100 and takes `PathPrefix(/api/)`
(to `rummage-sync-<env>:8080`; the container publishes no host port, so it is reachable only
through the proxy). The trailing slashes matter, so `/data` and `/api` alone are not stolen from
the app. Each container owns its own headers middleware (Traefik labels). The web and data
containers add `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy:
require-corp`, `X-Content-Type-Options: nosniff` and `X-Robots-Tag: noindex` on both hosts, on
pages, data files and 404s alike; the sync container adds `X-Content-Type-Options: nosniff` and
`X-Robots-Tag: noindex`. The web, data and sync images are identical on both hosts (D-02); the
headers that differ by environment are runtime configuration, never part of the image.

If the sync router is ever missing, the web container's nginx answers `/api/` with a JSON 404
(`Cache-Control: no-store`), never the app document, and the service worker's navigation fallback
skips `/api/` as well. `deploy/check.sh` asserts the nginx half as `web api guard` when it runs
against a container directly (`smoke.sh`, CI). It does not run with `--live`: on the live hosts
Traefik routes `/api/` to the sync service, which answers `/api/v1/health` with 200, and the sync
checks cover that answer.

Staging has no basic auth (D-03): it is meant to be opened on a phone, and `noindex` keeps it out of
search engines. Nothing on it is secret.

## Images and tags

| Image | Tags |
|---|---|
| `ghcr.io/cultofthedeadcrow/rummage-web` | `sha-{short}` and `latest`, built by the infra repo's reusable workflow; `BUILD_ID` is the full commit sha and is served at `/build.txt` |
| `ghcr.io/cultofthedeadcrow/rummage-sync` | `sha-{short}` and `latest`, built from `deploy/sync/Dockerfile` by the same reusable workflow; `BUILD_ID` is the full commit sha and is reported as `build` in `GET /api/v1/health` |
| `ghcr.io/cultofthedeadcrow/rummage-data` | `{DATA_VERSION}-{hash12}` (for example `2026-11-30-6682561042f3`), `latest`, and the aliases `staging`, `production`, `production-next` and `production-prev` |

The aliases are second tags on the same digest. They exist so retention can see which data version
each environment runs, so each must follow what really runs, never what was intended:

- `staging`: moved by the nightly after staging serves the tag.
- `production-next`: set by Promote before it dispatches, so a version that may be starting up is
  never unprotected if the deploy half-fails.
- `production`: moved by Promote only after production serves the tag (`/data/build.txt` matches).
- `production-prev`: what production served before the last successful Promote; the one-step
  rollback target.

The same bytes run on staging and production: Promote re-deploys tags that already exist and
builds nothing.

## First publish (one time)

Do this once, in this order. A new private GHCR package cannot be pulled by the VPS until it grants
access, so the first deploy of each package fails at the pull on purpose.

1. Push main. Actions runs Deploy: CI, then the web and sync images are built, pushed and
   dispatched. The `hetzner-deployment` Deploy runs then fail at the pull with `unauthorized`.
2. Actions, Nightly data, Run workflow on main with `force` ticked. It builds and pushes
   `rummage-data`, dispatches it, and its "Staging serves it" step fails after 15 minutes.
3. For each of `rummage-web`, `rummage-sync` and `rummage-data`: github.com/CultOfTheDeadCrow, Packages, the
   package, Package settings, Manage Actions access, Add repository `hetzner-deployment` with Read.
   On `rummage-data` also give `CultOfTheDeadCrow/rummage` the Admin role (retention needs it).
   Keep all packages private.
4. Re-run the Deploy run ("Re-run all jobs"), then run Nightly data again without force.
5. Run Nightly data a third time without force. It must end early with a notice that staging
   already serves the tag.
6. Check the result: `sh deploy/check.sh --live --web https://rummage-staging.infinite-sidequests.dev --data https://rummage-staging.infinite-sidequests.dev --build-id "$(git rev-parse origin/main)"`
   must end with `rummage checks ok`.

## Deploy to staging

A push to main runs `.github/workflows/deploy.yml`: the full CI workflow, then the infra repo's
reusable build-and-deploy workflow builds the web image and the sync image (the `staging-web` and
`staging-sync` jobs, side by side), pushes them to GHCR and dispatches `rummage-web-staging` and
`rummage-sync-staging`. The dispatch only queues the deploy, so the last job, verify-staging, waits
(up to 15 minutes) until staging serves this commit at `/build.txt` and reports it in
`/api/v1/health`, and passes the live checks (headers, cache rules, deep-link fallback, a real
`/img/` fetch, the POST and `.html` rejections, the sync health, 401, 422 and 404 answers; a live
run never creates a sync document). A green Deploy run therefore means staging serves this commit,
web and sync.

"Run workflow" on Deploy rebuilds the same commit on a fresh nginx base. Use it when the infra
repo's twice-daily Trivy scan flags a CRITICAL in the base image.

## Offline device check

The check that proves a set added on an iPhone or iPad works fully offline as an installed
Home Screen app, images included, also after a reboot. Run it at the end of Phase 5 and repeat it
in later phases (Phase 6 restore checks build on it). It runs against staging only; Promote stays
a manual choice after the check. Do the steps in order and write down what you see.

0. Before: the phase is merged and main is pushed (the standing phase-end push), the Deploy run
   for that commit is green, and
   `sh deploy/check.sh --live --web https://rummage-staging.infinite-sidequests.dev --build-id <sha>`
   ends with `rummage checks ok` and includes `PASS live web sw`.
1. iPhone, Safari, the staging URL in a normal tab: the install tip shows the iPhone steps and the
   7-days sentence. Turn on Settings, Accessibility, Display and Text Size, Larger Text, one step
   up: the tip wraps without covering the dismiss control or "Your sets". Dismiss the tip and
   reload: it stays away.
2. iPad, Safari: the tip says "at the top right of the screen". On a Mac with Safari, if at hand:
   no tip.
3. On both devices: Share, Add to Home Screen, with "Open as Web App" on (the iOS 26 setting).
   Open the Home Screen icon: it shows the amber ring icon, the status-bar text is readable over
   the dark background, nothing sits under the notch or the home indicator, the tab bar clears
   the home indicator, and no install tip shows. On every screen the titles, Back, Cancel and
   the search field sit below the darkened band under the status bar and are sharp, while the
   dark background still runs behind the clock.
4. In the installed app, online: add the largest set the family owns and watch its card go from
   "Saving for offline · n / N" to nothing, with no "not saved for offline" line left behind by
   rate limiting. Meanwhile open another set and tap counts: taps stay instant. With Larger Text
   the progress line wraps without clipping. In Settings, Storage shows a word ("Protected" or
   "Not protected"; write down which) and the build id.
5. Start a second set's download and turn on airplane mode: its card shows "N images not saved
   for offline" and Retry. Tap Retry: "No connection. Try again when you're online." appears and
   the set does not open. Turn airplane mode off and tap Retry: the line goes away.
6. Airplane mode on. Force-quit the app. Open the icon: the Sets list, the set, every pile and the
   tile pictures (not only part numbers) show, and a tap on + and on − both work.
7. Still in airplane mode, restart the device. Open the icon: step 6 again, and the count from
   step 6 is still there.
8. Airplane mode off. Remove a set from the "…" menu: the dialog names it and its counts, and you
   land back on Sets. Add it again: it starts at 0 found and its images download again.
9. Push any later commit to main and wait for its Deploy run. Bring the installed app back to the
   foreground online without relaunching it: "A new version is ready · Reload" appears within a
   minute. Open a set on a pile other than the first and tap Reload: you land on the same set and
   pile, scrolled to the top, and Settings shows the new build id.
10. Steps 3, 6 and 7 on the iPad.

Data added in Safari does not appear in the installed app (separate storage); the sync key brings
it over, see "Sync device check".

## Nightly data

`.github/workflows/nightly-data.yml` runs at 08:23 UTC (Rebrickable regenerates its dumps around
07:12 UTC). It downloads only the dump files, never images (D-11), builds the data with the
pipeline, checks it, builds and smoke-tests the image, pushes it, dispatches
`rummage-data-staging`, waits until staging serves the tag and then moves the `staging` alias.

The gate: a hash of the dump CSVs plus the pipeline source, the pipeline data files,
`server/Cargo.lock` and `deploy/data` is compared with what staging serves at `/data/build.txt`.
If staging already serves a tag ending in that hash and `force` is off, nothing is built or pushed.
`force` publishes anyway.

Skipped sets: Rebrickable rewrites its dump files one at a time, so a fetch can catch two
generations, and an inventory can name a part, colour or sub-inventory the other files lack. The
pipeline skips that set (and any parent set that contains it) with a warning instead of failing.
The "Build the data" step counts the skips, prints a `::warning::`, lists the set numbers in the
job summary under "Skipped sets", and the run summary shows the count. A set that is skipped every
night points at a real upstream defect: look at the list. More than 50 skipped sets
(`DEFAULT_MAX_SKIPPED` in `server/pipeline/src/lib.rs`, or `pipeline build --max-skipped N`) means
the dump is broken, not mixed: the build fails before anything is written or pushed.

A failed run leaves the old data live, because nothing is pushed or dispatched before every check
has passed. The only report is GitHub's failed-run email, sent to whoever last edited the cron
line (D-08). There is no heartbeat monitor on purpose. Editing the cron line in the GitHub editor
changes who gets that email.

A manual rollback of staging's data is overwritten by the next nightly. Production data changes
only through Promote (D-04).

## Promote to production

Actions, Promote, Run workflow (`.github/workflows/promote.yml`). Inputs:

- `web_tag`: the `sha-{short}` tag staging serves, read from the staging `/build.txt` (first 7 or
  more characters of the full sha, prefixed with `sha-`).
- `sync_tag`: the `sha-{short}` tag staging's `/api/v1/health` reports as `build` (`sha-` plus the
  first 7 or more characters of the full commit sha). Validated as `sha-{7 to 40 hex}`.
- `data_tag`: the tag shown at `https://rummage-staging.infinite-sidequests.dev/data/build.txt`.

Each input may be left blank to leave that part of production alone; at least one is required.
The guard re-checks that staging serves exactly these tags right now; if it does not, Promote
stops before touching anything. It then sets `rummage-data:production-next` to the data tag,
deploys data first and waits until production serves it, then moves the `production` alias onto it
(the old production version becomes `production-prev`), deploys sync and waits until production's
`/api/v1/health` reports its build, and only then deploys web. All deploys wait up to 15 minutes,
which tolerates the production certificate being issued on first use. The run summary names the
previous production data tag, which is the rollback target. The inputs reach the shell only
through environment variables and are validated before use.

Deploy and Promote only run from `main`; a "Run workflow" on another branch is skipped, so a
branch can neither ship to staging nor reach the production credentials.


The first production start is a Promote, never `make up` on the VPS (D-02, D-04).

## Rollback

Actions, Promote, Run workflow with `rollback` ticked. Staging does not need to serve the tag, so
a rollback never depends on what the nightly has published since. The guards are:

- `data_tag` must be the same image (digest) as `rummage-data:production-prev`, the data version
  production served before the last successful Promote. The previous tag is in the summary of that
  Promote run and in the GHCR package page (the version tagged `production-prev` also carries its
  `{date}-{hash12}` tag). Anything else is refused.
- `web_tag` and `sync_tag` must exist as images in GHCR (only the Deploy workflow on `main` pushes
  `sha-` tags). Pick the previous commit from the earlier Promote summary.

A rollback runs the normal Promote steps, so the production alias moves only once production
serves the rolled-back tag, and `production` and `production-prev` swap: the version you rolled
back from is the new rollback target and can be rolled forward again the same way. Only one step
back is protected from retention beyond the 2 newest versions; to go further back than
`production-prev` you need a tag that retention has not yet deleted, and Promote will refuse it.

Break-glass: `hetzner-deployment`, Actions, Deploy, Run workflow with one of the six services and
an older tag still works (the pull of a private image needs the workflow's job token, so do not
deploy by hand on the box). It bypasses the aliases: afterwards run a Promote with `rollback` for
the same tag to bring the aliases back in step, or retention will protect the wrong version.
While the aliases are out of step, pause pruning with
`gh variable set DATA_RETENTION_MODE --body dry-run`, and set it back with
`gh variable set DATA_RETENTION_MODE --body apply` once the rollback Promote has brought the
aliases back in step, because retention in apply mode protects only what the aliases name.

## Retention and disk

GHCR keeps the newest 2 `rummage-data` versions plus every version tagged `production`,
`production-next`, `production-prev` or `staging`, however old (D-07, amended 2026-11-30 from 7 to
2), through `deploy/ghcr-retention.sh`, which the nightly runs at its end. The repo variable
`DATA_RETENTION_MODE` controls it:

- unset or `dry-run`: lists what would be deleted, deletes nothing. Read the "Retention" step
  output of the nightly run; the would-delete list must hold no version tagged `production`,
  `production-next`, `production-prev` or `staging`.
- `apply`: deletes. A deleted data version cannot be rebuilt (Rebrickable offers only the current
  dumps), so switch to `apply` only after reading a dry run. This is the current mode, see
  "Retention mode chosen".
- `off`: skips the step, for the case that GitHub refuses the package listing for
  `GITHUB_TOKEN`. In that case cleanup stays a follow-up; no extra token is introduced.

On the VPS, the weekly `scripts/prune-images.sh` carries a label-scoped line that removes unused
`rummage-data` images older than 48 hours (images any container uses are never pruned). Because
the prune runs weekly, up to about a week of data images, roughly 3 GB, can sit on disk between
runs. A daily schedule would need a new approval in the infra repo. Check free space with `df -h /`
on the VPS (the disk is assumed to be 40 GB, shared with other apps).

Web `sha-` images are not pruned in GHCR yet (about 65 MB each; Promote needs only the one staging
serves). That is a follow-up, not a blocker.

## Containers on the VPS

The stacks run in **rootful** Podman, reached through the system socket `/run/podman/podman.sock`
(`scripts/deploy.sh` sets `DOCKER_HOST` to it; `deadshot` may use it through the socket's group).
A plain `podman ps` as `deadshot` looks at the empty rootless store and lists nothing, and a
rootless `podman volume` command would silently create a new, empty volume. So every command
below goes through the socket, and anything that mounts volumes (the restic scripts) runs as root:

```sh
P="podman --url unix:///run/podman/podman.sock"
$P ps --format '{{.Names}}'
```

Compose prefixes the names: the services are the containers `hetzner-deployment-<service>-1`, for
example `hetzner-deployment-rummage-sync-production-1` and `hetzner-deployment-traefik-1`, and the
volumes `hetzner-deployment_<volume>`. When `compose/backup.yml` runs on its own, compose warns
about "orphan containers" (every live service): ignore it and never pass `--remove-orphans`.

## Log rotation

The nginx containers and the sync container log to stdout and stderr, so rotation belongs to the
container engine. The
infra repo sets no `logging:` options. Check what the VPS actually does:

```sh
P="podman --url unix:///run/podman/podman.sock"   # the containers are rootful; see "Containers on the VPS"
$P info --format '{{.Host.LogDriver}}'
journalctl --disk-usage
grep -R SystemMaxUse /etc/systemd/journald.conf /etc/systemd/journald.conf.d 2>/dev/null
```

Podman's default is `journald`, which is capped by `SystemMaxUse`. Add compose `logging:` options
(`max-size`, `max-file`) only if the driver is `k8s-file` without a size limit. The observed values
are recorded below.

The `Authorization` header must never reach a log, because the sync endpoint carries its key there.
The nginx log format does not include it and neither does the sync service's access log (a canary
proves both: `deploy/check.sh` sends a bearer canary to the container and asserts it is absent from
the log while the request line is present), and Traefik drops request headers from its access log
by default. To prove the Traefik half once on the live system, including the `/api/` route:

```sh
# from anywhere: one request with a canary token to the web route and one to the /api route
curl -s -o /dev/null -H 'Authorization: Bearer CANARY-0123456789' https://rummage-staging.infinite-sidequests.dev/
curl -s -o /dev/null -H 'Authorization: Bearer CANARY-0123456789' https://rummage-staging.infinite-sidequests.dev/api/v1/progress

# on the VPS: the canary must appear 0 times, while the request itself must appear
P="podman --url unix:///run/podman/podman.sock"   # the containers are rootful; see "Containers on the VPS"
$P logs --since 10m hetzner-deployment-traefik-1 2>&1 | grep -c CANARY
$P logs --since 10m hetzner-deployment-traefik-1 2>&1 | grep -c 'rummage-sync-staging'
```

The first count must be 0 and the second at least 1. Also check the sync container itself:
`$P logs --since 10m hetzner-deployment-rummage-sync-staging-1 2>&1 | grep -c CANARY` must print 0 while the same log
holds the `/api/v1/progress` request line.

### Observed on the VPS (2026-11-30)

- Podman log driver: `journald`. No `SystemMaxUse` or `SystemMaxFileSize` override in
  `journald.conf` or `journald.conf.d`, so the systemd defaults apply (10% of the filesystem, at
  most 4 GB). No compose `logging:` options are needed.
- System journal: 2.7 GB (`sudo journalctl --disk-usage`), under that cap.
- Disk: `df -h /` shows 38 GB size, 22 GB used, 15 GB free (61%).
- Running Rummage containers: `rummage-data-staging`, `rummage-web-staging`,
  `rummage-data-production`, `rummage-web-production`. The Phase 2 spike container is gone and
  `https://rummage-spike.infinite-sidequests.dev/` answers 404.
- Traefik canary: one request to staging with `Authorization: Bearer CANARY-0406-...` was logged
  (`rummage-web-staging` appeared 256 times in the last hour) while `CANARY-0406` appeared 0 times.
  The `Authorization` header is not logged.

### Retention mode chosen

`DATA_RETENTION_MODE` is `apply` since 2026-11-30, set by the user after the last dry run (keep 2,
would delete 0, listing allowed). Every nightly now deletes each `rummage-data` version outside the
2 newest that carries none of the four alias tags (D-07, amended 2026-11-30), and a deleted version
cannot be rebuilt. To pause pruning, set the variable to `dry-run` (or delete it); to resume, set it
to `apply` again:

```sh
gh variable set DATA_RETENTION_MODE --body dry-run
gh variable set DATA_RETENTION_MODE --body apply
```

The `off` mode is not needed, because GitHub allowed the package listing for `GITHUB_TOKEN`.

## Secrets and access

- `INFRA_DISPATCH_TOKEN`: a fine-grained token with Actions read/write on `hetzner-deployment`
  only (no Contents access), stored as an Actions secret in this repo. It was created for the storage spike and is a
  production dependency now (D-14). Do not remove it. `deploy/dispatch.sh` only accepts the six
  Rummage services (`rummage-(web|data|sync)-(staging|production)`), so this token can only ever
  deploy Rummage.
- The `hetzner-deployment` Settings, Actions, Access grant that lets this repo use its reusable
  workflows is likewise a production dependency.
- The spike teardown kept `INFRA_DISPATCH_TOKEN` and that access grant on purpose, because Deploy,
  Nightly data and Promote all use them (D-14). Only the spike's own files and stack were removed;
  its DNS record (`rummage-spike`) is still to be deleted (it answers 404 since the teardown).
- GHCR package grants: `hetzner-deployment` has Read on `rummage-web`, `rummage-sync` and
  `rummage-data`; all packages stay private.
- `CultOfTheDeadCrow/rummage` has the Admin role on `rummage-data`, which retention needs.
- Infra commits are signed; changes in `hetzner-deployment` are committed and pushed by hand, never
  from this repo.

## Sync

The sync service (`rummage-sync-<env>`, `server/sync` in this repo) stores one progress document per
sync key in one SQLite file, `/data/progress.sqlite`, on the named volume `rummage_sync_<env>`. It
holds no secret: the key arrives only in a request's `Authorization` header and only its hash is
stored. Things worth knowing when operating it:

- Staging and production have separate databases (separate volumes, separate hosts). A key made in
  an app installed from the staging URL does not exist on production, and the reverse. Test with
  staging keys only; never type a real family key into a staging build.
- A device that was offline for more than 90 days can bring back a set that another device removed:
  tombstones older than 90 days are dropped by the merge, so the stale device's live copy wins
  (RESEARCH Pitfall 11). This is accepted and the window is not to be shortened.
- The push that runs when the app is hidden asks the browser for a `keepalive` request so it survives
  the PWA going to the background. Browsers only allow that for a body of up to 64 KiB, and the app asks
  for it up to 60,000 bytes. A family whose sets add up to more than that (a fully found 1,500-part set
  is 17 to 27 KB) gets that push as an ordinary request, which iOS may cancel on suspend. Nothing is lost:
  the counts are on the device and sync on the next open or the next trigger.
- Documents not accessed for 18 months are deleted by the cleanup, which runs when the service starts
  and every 24 hours (`rummage-sync cleanup` does the same by hand). A lost key is therefore not
  recoverable, and an abandoned one disappears.
- The service rate-limits and size-limits requests itself, and it guards new keys with an invite code
  and global caps (see Configuration below); the Traefik route only forwards.
- Deploys: Deploy puts the sync image on staging with the web image, Promote puts it on production
  (`sync_tag`). The first start of a new environment creates an empty database on the fresh volume.
- Monitoring: add an Uptime Kuma HTTPS keyword monitor on `https://<host>/api/v1/health` (keyword
  `"status":"ok"`) for each environment, in the infra repo's monitoring setup.

### Configuration

The service reads these environment variables. The first four are set in the image; the last three
are the invite code and the global caps that keep strangers from filling the disk.

- `SYNC_DB_PATH`, `SYNC_BACKUP_DIR`, `SYNC_BIND` and `SYNC_BUILD_ID`: set in the image
  (`/data/progress.sqlite`, `/data/backups`, `0.0.0.0:8080`, the build id).
- `SYNC_INVITE_CODE`: a secret, set in the infra repo's environment for `rummage-sync-staging` and
  `rummage-sync-production`, with a different value for each. Never commit it to this repo and never
  bake it into the image. It must be 12 to 128 visible ASCII characters with no spaces, or the service
  refuses to start (a shorter or malformed value fails closed, like a missing one fails closed for
  new keys); a long random value is recommended. A PUT for a key the server has
  never stored must carry it in the `X-Invite-Code` header, else it gets 403 `invite_required`.
  When it is unset the service starts, logs a warning and refuses every new key with 403
  `invite_required`, while existing keys keep syncing. Changing it never affects existing keys. Give
  it to family members setting up a first device or generating a new key; the app asks for it in
  Settings.
- `SYNC_MAX_KEYS` (default 100) and `SYNC_MAX_TOTAL_BYTES` (default 104857600, 100 MiB): when the
  store holds that many keys or that many bytes of documents, new keys get 507 `capacity_reached`
  and existing keys keep working. To raise a cap, set the variable and redeploy. The 18-month cleanup
  frees room. An existing key's sync is also refused with 413 `payload_too_large` (the app shows
  "too large") when the merged document would exceed 500 sets, or would grow the stored bytes past the
  byte cap; a sync that does not grow the document still works.

## Backup and restore

What holds state: the sync database on the production volume `rummage_sync_production` is the only
user state on the server. Both other images (web, data) are rebuildable from git and GHCR, the
`/img/` cache volumes are disposable, and every device also keeps its own full copy of its counts,
so the database is the recovery path for a wiped device, not the only copy. Staging's database is
test data and is not backed up.

How it is backed up, in two steps:

1. Inside the sync service, every night at 01:00 UTC, `VACUUM INTO` writes a consistent snapshot to
   `/data/backups/progress-YYYY-MM-DD.sqlite` on the same volume and keeps the newest 14 files.
   Only that directory holds snapshots; the live database and its `-wal` and `-shm` files are never
   copied raw.
2. On the host, the infra repo's restic run (`scripts/restic-backup.sh`, cron 02:00 daily, to
   Cloudflare R2, encrypted client-side) mounts `rummage_sync_production` read-only at
   `/backup-source/rummage-sync` and backs up `/backup-source/rummage-sync/backups` only. It keeps
   the newest 2 restic snapshots of the whole repository (snapshots are taken with `--host hetzner`,
   then `restic forget --group-by "" --keep-last 2 --prune`), each of which holds the
   dated files present at that time. `deploy/check-infra.py` fails if the mount is missing or
   writable, or if the bare `/backup-source/rummage-sync` directory is in the backup list.

A backup by hand (before a risky change, or the first time, to confirm it lands in R2):

```sh
P="podman --url unix:///run/podman/podman.sock"   # the containers are rootful; see "Containers on the VPS"
$P exec hetzner-deployment-rummage-sync-production-1 /usr/local/bin/rummage-sync backup
cd ~/hetzner-deployment && sudo ./scripts/restic-backup.sh   # as root, like the cron job
```

The first command prints the path of the new dated file. It refuses to run when the database file
does not exist, so it can never create and back up an empty one. After the second, list the
snapshots with `restic snapshots` in the restic container, as root (see `docs/BACKUPS.md`), and confirm the
new snapshot holds the file (`restic ls latest | grep rummage-sync`).

Restore the production database from a snapshot. The service is stopped for the copy, so a sync
during the restore simply fails and retries later; devices keep working offline.

```sh
# 1. Restore the restic snapshot into a scratch directory (never straight into the live volume).
#    The script runs `restic restore <snapshot> --target <dir>` in the restic container.
cd ~/hetzner-deployment && sudo ./scripts/restic-restore.sh latest /tmp/rummage-restore   # or a snapshot id
ls /tmp/rummage-restore/backup-source/rummage-sync/backups/  # pick a day: progress-YYYY-MM-DD.sqlite

# 2. Check the chosen file.
sqlite3 /tmp/rummage-restore/backup-source/rummage-sync/backups/progress-YYYY-MM-DD.sqlite 'PRAGMA integrity_check;'   # must print ok

# 3. Stop the service, replace the database, remove the old journal files, start it again.
P="podman --url unix:///run/podman/podman.sock"   # the containers are rootful; see "Containers on the VPS"
$P stop hetzner-deployment-rummage-sync-production-1
VOL=$($P volume inspect --format '{{.Mountpoint}}' hetzner-deployment_rummage_sync_production)
sudo rm -f "$VOL/progress.sqlite-wal" "$VOL/progress.sqlite-shm"
sudo cp /tmp/rummage-restore/backup-source/rummage-sync/backups/progress-YYYY-MM-DD.sqlite "$VOL/progress.sqlite"
sudo chown 65532:65532 "$VOL/progress.sqlite"                 # the distroless nonroot user
$P start hetzner-deployment-rummage-sync-production-1

# 4. Check it from outside, then delete the scratch copy.
sh deploy/check.sh --live --sync https://rummage.infinite-sidequests.dev
rm -rf /tmp/rummage-restore
```

The `-wal` and `-shm` files must be removed with the container stopped: a stale `-wal` next to a
restored main file would be replayed over it and corrupt it. When only the database file is damaged
and the volume is intact, skip step 1 and copy `$VOL/backups/progress-YYYY-MM-DD.sqlite` (the newest
14 days are kept there) in step 3 instead.

Restore drill: do it once after the first production backup, then after any change to this
procedure; a backup nobody has restored from is a hope. Restore the latest snapshot as above, but
stop and replace the volume of `hetzner-deployment-rummage-sync-staging-1`
(`hetzner-deployment_rummage_sync_staging`, disposable data)
instead of production, start it, and confirm that a real family key is known to it:

```sh
read -rs KEY; curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $KEY" https://rummage-staging.infinite-sidequests.dev/api/v1/progress; unset KEY
```

It must print `200` (a key the restored database does not hold prints `404`). Write the date and
result of the drill here:

- Not yet run. The first production backup is in R2 (2026-12-06, restic snapshot f9d03179); the drill is still to do.

## Troubleshooting

- Pull fails with `unauthorized`: the package does not yet grant `hetzner-deployment` Read (see
  First publish). Fix the grant, then re-run the Deploy workflow, not a manual deploy.
- Certificate errors right after a first deploy: DNS must resolve first (`dig +short HOST` gives
  195.201.3.128), the certificate comes from HTTP-01; wait a minute and retry.
- `/img/` answers 502: the nginx resolver cannot reach its public DNS servers from the container;
  the live check catches this.
- A nightly and a push dispatching in the same second can race on the VPS `.env` edit. Re-run the
  deploy that lost.
- Set files under `/data/` have a 7-day browser cache. The Phase 8 refresh must bypass it.
- A plain `make up` on the VPS fails until the first Promote: it tries to pull the
  `rummage-*-production` images, which have never been deployed, and an interactive shell has no
  GHCR login. Start only what already runs, without pulling:
  `podman compose ... up -d --no-deps --pull never <the running services>` (done this way on
  2026-11-30 after the Traefik network change).
- Traefik picks the backend network through the provider flag `--providers.docker.network` in
  hetzner-deployment's `compose/edge.yml`. A service must not set a `traefik.docker.network` label:
  compose prefixes network names, so the label never matched, Traefik fell back to a random network
  and routed `/data/` to a private network address (504). `deploy/check-infra.py` enforces both.

## Sync device check

The SYNC-12 check on real devices, against staging only (never type a real family key into a
staging build). It builds on the offline device check above, which must already pass. Do the steps
in order and write down what you see.

0. Before: main is pushed, the Deploy run for that commit is green (so staging serves web and sync at
   this commit), and
   `sh deploy/check.sh --live --web https://rummage-staging.infinite-sidequests.dev --sync https://rummage-staging.infinite-sidequests.dev --build-id <sha> --sync-build-id <sha>`
   ends with `rummage checks ok`.
1. iPhone, installed app: Settings, Sync: turn sync on. The key is shown; copy it or note it. Add a
   set and tap some counts. The Sync card shows when it last synced and no error.
2. Fresh install restore: delete the Home Screen app and its website data, install it again from the
   staging URL, open the installed app (not Safari) and in Settings, Sync enter the key by typing
   it, and on a second run by pasting it. The set appears in the Sets list at once, its images
   download, and its counts match step 1.
3. iPhone to iPad live update: the same key on the iPad's installed app. With both apps open on the
   same set, tap counts on the iPhone: within a minute the iPad shows "Counts updated from another
   device." and the new counts, without losing its place on the screen.
4. QR: on the iPhone show the QR code of the key; on the iPad open the camera, read it and follow
   the link into the installed app. It accepts the key and restores the sets.
5. Airplane mode on one device: tap counts, keep using the app. Sync shows nothing alarming and no
   error line (offline is not an error). Airplane mode off: the counts sync within a minute and
   appear on the other device.
6. Remove a set on one device; the other device drops it after its next sync. Add it again: it
   comes back at 0 found.
7. Write down the Sync card text of every state you saw.

## Local checks

```sh
sh deploy/smoke.sh                    # builds and runs all three images (web, data, sync) from the golden fixture
sh deploy/smoke.sh --data-dir out/v1  # the same with a real pipeline output
python3 -I deploy/check-infra.py      # offline check of the infra repo's Rummage wiring (web, data, sync, backup pickup)
sh deploy/check.sh --live --web URL --data URL --sync URL [--build-id SHA] [--data-tag TAG] [--sync-build-id SHA] [--wait SECONDS]
```

`smoke.sh` ends with `smoke ok`, `check-infra.py` with `infra ok`, `check.sh` with
`rummage checks ok`. Every live verification, in workflows and by hand, uses `deploy/check.sh`.
