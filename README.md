# Rummage – Parts Checklist

An app for rebuilding a brick set from a box of loose parts. You add a set by its number, sort your bricks into colour piles, and go through one pile at a time, counting what you find. Whatever is still missing becomes a shopping list.

It's an installable web app (PWA) made for iPhone and iPad first, and I built it for me and my family. Sorting happens on the floor with bad signal, so every set you add works fully offline, part images included.

## What works so far

- Add a set by number. The app loads its full parts list, including minifigs and sub-sets. Spare parts are listed separately and don't count as missing.
- Sort pile by pile with steppers and a "Next pile" button. Parts are grouped by colour family, and colour names are always written out, so you don't need to tell colours apart to use it.
- Counts are saved on the device as you tap and survive closing the app and restarting the phone. A set with 1,500 parts should still feel instant on a mid-range iPhone.
- Install it from Safari with "Add to Home Screen". There's no App Store version.
- Sync between devices with an anonymous sync key, no account needed. It also keeps your counts safe if iOS clears the browser's storage. Sync is almost finished.

Still to come: the shopping list, with BrickLink XML and CSV export, and picking up newer Rebrickable data without losing your counts.

## How it's built

```
Rebrickable CSV dumps ──(nightly)──> pipeline (Rust) ──> static JSON ──┐
Rebrickable image CDN <──(proxy + cache)── nginx ──────────────────────┤  one domain
PWA (Expo web export) ─────────────────────────────────────────────────┤
Sync service (Rust, Axum + SQLite) <── /api ───────────────────────────┘
```

- `app/` is the Expo app (TypeScript), exported for the web. Progress lives in IndexedDB through Dexie. The code keeps web-only parts behind interfaces, so native builds stay possible later.
- `server/pipeline/` is a Rust CLI. Once a night it reads the Rebrickable dumps and writes one JSON file per set. See its [README](server/pipeline/README.md).
- `server/sync/` is the sync service. The endpoint has no login, so it validates input strictly, limits size and rate, and stores only a hash of the sync key.
- `deploy/` holds the nginx, Traefik and Podman config, and `docs/operations.md` covers deploys, backups and rollback.

App, set data, image proxy and sync API all run on one domain, which avoids CORS and lets the service worker cache everything.

## Running it locally

With the small test data set that's in the repo:

```bash
cd app
npm install
RUMMAGE_DATA=fixture npm start
```

With real data, first download the Rebrickable dumps and build them into `out/v1`. Rebrickable allows downloading them at most once a day, and `fetch` skips the download when your copy is newer than that.

```bash
cargo run --manifest-path server/Cargo.toml -p rummage-pipeline -- fetch --dir dumps
cargo run --manifest-path server/Cargo.toml -p rummage-pipeline -- build --input dumps --output out/v1
cd app && npm start
```

## Tests

```bash
cd app && npm test && npm run e2e && npm run lint      # Jest, Playwright, ESLint
cargo test --manifest-path server/Cargo.toml          # pipeline and sync
```

## Data

Set and part data come from [Rebrickable](https://rebrickable.com/downloads/). Rummage is not affiliated with or endorsed by the LEGO Group.
