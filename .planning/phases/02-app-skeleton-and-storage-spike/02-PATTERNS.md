# Phase 2: App Skeleton and Storage Spike - Pattern Map

**Mapped:** 2026-11-28
**Files analyzed:** 38 new/modified (all under `/app` except the last block)
**Analogs found:** 9 in-repo or infra-repo analogs / 38. The `/app` tree is greenfield (no TypeScript, JS or Expo code is tracked). For most app files the reference is the matching section of `02-RESEARCH.md`, not code.

All cited paths were checked with `git ls-files`. The infra repo `~/Coding/hetzner-deployment` is a separate git repo and its paths were checked with `git -C ~/Coding/hetzner-deployment ls-files`. It is read-only for this phase unless the user approves edits.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `app/src/data/types.ts` | model | transform | `server/pipeline/src/output.rs:39-76` | exact (wire contract, camelCase) |
| `app/src/catalog/setNum.ts` (validator) | utility | transform | `server/pipeline/src/lib.rs:111-135` | exact (same rule) |
| `app/src/theme/tokens.ts` (+ `ThemeProvider.tsx`, `fonts.ts`) | config | transform | `docs/design/DESIGN.md:18-72` | exact (copy verbatim, wrap in theme object) |
| `app/src/components/ProgressRing.tsx`, `SetCard.tsx` | component | request-response | `docs/design/DESIGN.md:79-93` + `mockups/Main.dc.html` | spec-match |
| `app/src/app/(tabs)/_layout.tsx` (TabBar) | component | request-response | `docs/design/DESIGN.md:131-135` | spec-match |
| `app/src/app/(tabs)/settings.tsx`, `shopping.tsx` | component | placeholder | `docs/design/mockups/Settings.dc.html`, `ToBuy.dc.html` | spec-match |
| `app/src/app/(tabs)/index.tsx`, `add.tsx`, `set/[setNum].tsx`, `_layout.tsx` | route | CRUD / request-response | none in repo | no analog (RESEARCH Pattern 1) |
| `app/src/data/repositories.ts`, `createRepositories.{d,web,native}.ts` | service | CRUD | none | no analog (RESEARCH Pattern 3) |
| `app/src/data/engines/dexie/*`, `engines/sqlite/*`, `memory/*`, `contract/*` | service / test | CRUD | none | no analog (RESEARCH Pattern 3, Code Examples) |
| `app/src/catalog/fetchIndex.ts`, `searchIndex.ts`, `fetchSetFile.ts` | service | request-response | none | no analog (RESEARCH Pattern 4) |
| `app/src/spike/*` (benchmark page, `buildSyntheticSet`) | utility / route | batch | none | no analog (RESEARCH Pattern 5, Synthetic set) |
| `app/scripts/gen-synthetic-set.mjs` | utility | file-I/O, batch | `server/pipeline/tests/fixtures/slice_fixtures.py` | role-match (conventions only) |
| `app/scripts/data-dir.js`, `data-middleware.js`, `serve-export.mjs`, `app/metro.config.js` | middleware | file-I/O, request-response | none | no analog (RESEARCH Pattern 2, code given) |
| `app/public/index.html`, `manifest.webmanifest`, icons | config | n/a | none | no analog (RESEARCH Pattern 1) |
| `app/package.json`, `app.json`, `tsconfig.json`, `eslint.config.js`, `playwright.config.ts` | config | n/a | none | no analog (RESEARCH Standard Stack, Code Examples) |
| `app/src/**/__tests__/*.test.ts`, `app/e2e/*.spec.ts` | test | n/a | `server/pipeline/tests/golden.rs`, `build_cli.rs` (naming only) | partial |
| `.github/workflows/ci.yml` (add `app` job) | config | batch | `.github/workflows/ci.yml:21-45` | exact |
| `.github/workflows/spike-deploy.yml` | config | event-driven | `~/Coding/hetzner-deployment/.github/workflows/build-and-deploy.yml` (caller) | exact |
| `deploy/spike/Dockerfile`, `nginx.conf`, `headers.conf`, `data/v1/*` | config | request-response | none for nginx; data = copy of `server/pipeline/tests/fixtures/expected/` shape | no analog (RESEARCH Pattern 6) |
| `.dockerignore`, `.gitignore` (edit) | config | n/a | `.gitignore` | exact |
| `docs/storage-spike.md` | docs | n/a | `server/pipeline/tests/fixtures/README.md` (tone, "why" tables) | partial |
| (infra, ask first) `compose/rummage-spike.yml` | config | request-response | `~/Coding/hetzner-deployment/compose/careshift.yml` | exact |

## Pattern Assignments

### `app/src/data/types.ts` (model, transform)

**Analog:** `server/pipeline/src/output.rs:39-76`. The Rust structs use `#[serde(rename_all = "camelCase")]`, so the TypeScript wire types mirror the field names exactly.

```rust
pub struct SetPart {
    pub part_num: String, pub name: String, pub color_id: i32, pub color_name: String,
    pub color_hex: String, pub is_trans: bool, pub family_id: String, pub category_id: u32,
    pub element_id: Option<String>,
    pub size_key: Option<f64>,   // null until the size parser exists
    pub quantity: u32, pub img_url: Option<String>,
}
// SetFile  (L57-65): set_num, name, year: i32, img_url?, data_version, parts, spares
// IndexEntry (L70-76): set_num, name, year, num_parts: u32, img_url?
```

Rules:
- `Option<T>` becomes `T | null`, not `T | undefined`. The fixture holds `"elementId":null,"sizeKey":null,"imgUrl":null` in `server/pipeline/tests/fixtures/expected/sets/1403-1.json`.
- Copy the TS interfaces from RESEARCH Pattern 3: `IndexEntry`, `SetFilePart`, `SetFile`, and the local `SetRecord`, `SetPartRecord`, `SyncState`.
- Local timestamps are ISO-8601 UTC strings.
- Keep spec fields that Phase 2 does not use (`updatedAt`, `deletedAt`, `onShoppingList`, `currentPile`).

### `app/src/catalog/setNum.ts` (utility, transform)

**Analog:** `server/pipeline/src/lib.rs:111-135` (`validate_set_numbers`). Port the rule, not the code: 1-64 chars, first char alphanumeric, rest `[A-Za-z0-9.-]`.

```rust
let valid = (1..=64).contains(&b.len())
    && b[0].is_ascii_alphanumeric()
    && b.iter().all(|c| c.is_ascii_alphanumeric() || *c == b'.' || *c == b'-');
```
```ts
export const SET_NUM_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/;   // same contract as the pipeline
```

Apply it before building any `/data/v1/sets/${setNum}.json` URL and in `gen-synthetic-set.mjs` (`SYNTH1500-1` matches). The pipeline also rejects set numbers that differ only by case. Do not rely on that in the app.

### `app/src/theme/tokens.ts` (config, transform)

**Analog:** `docs/design/DESIGN.md:18-72` (authoritative, copy verbatim): `color`, `font`, `type`, `radius`, `space`, `size`.

D-09 requires a theme object, so wrap the palette. Components call `useTheme()`:
```ts
export const darkPalette = { bg: '#111214', surface: '#1B1D21', /* ...rest of DESIGN.md color block... */ } as const;
export type Palette = typeof darkPalette;
export const theme = { color: darkPalette, font, type, radius, space, size } as const;
```

Constraints:
- Hex literals appear only in `src/theme/**` (ESLint `no-restricted-syntax`). `public/index.html` is the one allowed literal outside React, for the first-paint background.
- Fonts: deep imports only, e.g. `@expo-google-fonts/inter/600SemiBold`. Load Inter 400/500/600 and Space Grotesk 700. Map `{family, weight}` to registered names such as `Inter_600SemiBold` (RESEARCH Pitfall 4). Defer JetBrains Mono.
- Icons: deep imports only, `lucide-react-native/icons/<name>`, behind one `Icon` wrapper (RESEARCH Pitfall 3).

### `app/src/components/ProgressRing.tsx` (component)

**Analog:** `docs/design/DESIGN.md:79-85`. The mockup `docs/design/mockups/Main.dc.html` has exact values, but it uses CSS `conic-gradient`, so do not port it.
- Two `react-native-svg` circles with `strokeDasharray`.
- Fill `accent`, or `success` when complete. Track `border`.
- Size 64 on the set card, with the percentage in the middle (display font).
- `accessibilityLabel="{n} percent found"`. Never convey status by colour alone.

### `app/src/components/SetCard.tsx` (component)

**Analog:** `docs/design/DESIGN.md:86-93` plus `Main.dc.html` (card values and copy).
- Surface background, radius `card`, padding 16.
- Left: name (`cardTitle`), then `"{setNum} · {n} parts"` (`meta`). Then the state line "Not started" in `textMuted` (D-13).
- Right: `ProgressRing` 64 at 0%.
- Only the "Not started" state ships in Phase 2. The other card states are Phase 3.
- Empty state copy: "No sets yet. Add one to start sorting."

### `app/src/app/(tabs)/_layout.tsx` (TabBar)

**Analog:** `docs/design/DESIGN.md:131-135` plus the RESEARCH Pattern 1 `Tabs` skeleton.
- Active tab in `accent` weight 600, inactive in `textMuted` weight 500.
- `barBg` background with a `border` top line, padding 8 12, plus the bottom safe-area inset.
- Icon 24 plus a 12 px label. Titles: Sets, Shopping list, Settings.

### Routes and screens (`_layout.tsx`, `add.tsx`, `set/[setNum].tsx`, `index.tsx`)

**No in-repo analog.** Use RESEARCH Pattern 1 (verified in a probe export).
- Root `Stack`: `(tabs)`, `add` with `presentation: 'fullScreenModal'` (D-11), `set/[setNum]` (placeholder).
- Cancel: `router.canGoBack() ? router.back() : router.replace('/')`.
- `public/index.html` is the shell in `single` mode. `+html.tsx` is ignored (Pitfall 1).

### Repositories and engines (`src/data/**`)

**No in-repo analog.** The reference is RESEARCH Pattern 3 (interfaces, `.d.ts` + `.web.ts` + `.native.ts` split), "Dexie schema" and "expo-sqlite web" in Code Examples, and Pitfalls 5, 6, 13.
- Engine files use plain names so Jest can import them. The `createRepositories.*` files are the only platform-suffixed ones.
- Add one shared `describeRepositoryContract(factory)` suite and a memory fake.
- ESLint bans `dexie` and `expo-sqlite` imports outside `src/data/engines/**` and `src/spike/**`.

### Catalog and search (`src/catalog/*`)

**No in-repo analog.** The reference is RESEARCH Pattern 4. Use `normalize('NFD')`, strip `\p{M}`, lowercase, `includes`, a 50-row cap, `useDeferredValue`, and a module-level cache. Check `response.ok` and catch JSON parse errors.

### `app/scripts/gen-synthetic-set.mjs` (utility, file-I/O)

**Analog (conventions only):** `server/pipeline/tests/fixtures/slice_fixtures.py`.

```python
#!/usr/bin/env python3
"""Slice the golden test fixture out of the real Rebrickable dumps (D-14).
Run it from the repository root, with the dumps folder given as an argument ...
    python3 -I server/pipeline/tests/fixtures/slice_fixtures.py --dumps dumps --out ...
It writes only inside --out and to the --facts file.
```

Copy these habits:
- Standard library only.
- Explicit input and output arguments.
- Writes only to a named output directory (here `deploy/spike/data/v1/sets/`, never `out/v1`, because the pipeline swaps that directory atomically).
- Deterministic output (a seeded PRNG).
- A header doc comment that states the rules.
- Exit non-zero on a violated invariant.

The pure `buildSyntheticSet()` logic comes from RESEARCH "Synthetic worst-case set".

### Dev data serving (`metro.config.js`, `scripts/data-*.js`, `serve-export.mjs`)

**No in-repo analog.** Copy the code in RESEARCH Pattern 2 (verified by curl against `out/v1`, including a 403 on encoded traversal).
- Serve `/data/v1/` from the dir chosen by `RUMMAGE_DATA=fixture|real`.
- `fixture` maps to `server/pipeline/tests/fixtures/expected`. `real` maps to `out/v1`.
- Tests and CI always use `fixture`.

### `.github/workflows/ci.yml` (add an `app` job)

**Analog:** the existing `server` job, `.github/workflows/ci.yml:21-45`. Add the job next to it and copy its conventions:

```yaml
  server:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    defaults:
      run:
        working-directory: server
    steps:
      # actions/checkout v7.0.1, pinned to the commit the v7 tag points at.
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
```

- Keep the top-level `permissions: contents: read` and the `concurrency` block.
- Pin actions by SHA with a version comment.
- Use `working-directory: app` and set `RUMMAGE_DATA=fixture`.
- For setup-node, pin by SHA the same way and use Node >= 22.13 (SDK 58 requires it).
- Steps: `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm test`.
- The header comment in `ci.yml` says Phase 4 (DEPL-05) adds the web-export job. Update it when the `app` job lands.

### `.github/workflows/spike-deploy.yml`

**Analog:** the caller contract in `~/Coding/hetzner-deployment/.github/workflows/build-and-deploy.yml:1-30`. Its inputs are `image`, `context`, `dockerfile`, `service` and `build-args`; the secret is `INFRA_DISPATCH_TOKEN`. Copy the full caller YAML from RESEARCH Pattern 6, and note the following:
- It runs on `workflow_dispatch` only.
- The caller job grants `packages: write`.
- The infra repo must allow this repo under Settings, Actions, Access (ask-first item 6).

### `~/Coding/hetzner-deployment/compose/rummage-spike.yml` (ask-first, infra repo)

**Analog:** `compose/careshift.yml` (single service, `edge` network only, Traefik labels). Use the draft in RESEARCH Pattern 6.

```yaml
    networks:
      - edge
    labels:
      - traefik.enable=true
      - traefik.docker.network=edge
      - traefik.http.services.careshift.loadbalancer.server.port=8090
```

The draft keeps `${…:-default}` env defaults. It also needs `scripts/deploy.sh` `STACK_FILES` and the `Makefile` `STACK` updated, plus DNS, a PAT and a public GHCR package. Do not edit any of this without the user's go-ahead (D-06, RESEARCH ask-first table).

### `deploy/spike/*` (Dockerfile, nginx.conf, headers.conf, data)

**No in-repo analog.** The reference is RESEARCH Pattern 6.
- Include `headers.conf` in every nginx `location` (Pitfall 7).
- Use `require-corp`, not `credentialless` (Pitfall 2).
- Commit `deploy/spike/data/v1/` (about 3 MB), because `/out/` is gitignored and CI builds from a clean checkout. The shape comes from `server/pipeline/tests/fixtures/expected/` (`meta.json`, `families.json`, `categories.json`, `sets/index.json`, and per-set files).
- Add a root `.dockerignore`: `out/`, `dumps/`, `server/target/`, `**/node_modules`, `.git`.

### Tests (`src/**/__tests__/*.test.ts`, `e2e/*.spec.ts`)

**Analog (naming only):** the Rust tests `server/pipeline/tests/golden.rs`, `build_cli.rs`, `sets_cli.rs`. The golden fixture is the deterministic input; see `server/pipeline/tests/fixtures/README.md` for why each set was chosen.
- Jest: `{ "preset": "jest-expo", "testPathIgnorePatterns": ["/node_modules/", "/e2e/", "/dist/"] }`.
- `"types": ["jest"]` in `tsconfig.json`.
- RNTL 14: `await render(...)`.
- `fake-indexeddb/auto` for the Dexie engine.
- Playwright `webServer` runs `RUMMAGE_DATA=fixture node scripts/serve-export.mjs` (RESEARCH "Playwright").

## Shared Patterns

### Set-number contract
**Source:** `server/pipeline/src/lib.rs:111-135`.
**Apply to:** `fetchSetFile`, any route param `set/[setNum]`, the generator script, and the add-set flow.

### Wire shape is camelCase, nullable fields are `null`
**Source:** `server/pipeline/src/output.rs:39-76`.
**Apply to:** `types.ts`, the engines' row mapping, and the fixtures used in tests. Runtime type guards check the shape. Do not add `zod` (RESEARCH alternatives).

### Theme via hook, never literals
**Source:** `docs/design/DESIGN.md:20` ("No hard-coded colors or sizes in components").
**Apply to:** all components and screens.

### Colour is never the only status signal
**Source:** `docs/design/DESIGN.md:109` and the project accessibility constraint.
**Apply to:** `ProgressRing` (percent text plus `accessibilityLabel`) and `SetCard` (text state line "Not started").

### CI conventions
**Source:** `.github/workflows/ci.yml:1-19`: `permissions: contents: read`, a PR-only concurrency cancel, SHA-pinned actions with `persist-credentials: false`, and `timeout-minutes`.
**Apply to:** the new `app` job and `spike-deploy.yml`.

### Ask-first rules
**Source:** `.claude/CLAUDE.md` (Dependencies) and `02-CONTEXT.md` D-06.
**Apply to:** the `npm install` list (one consolidated human-verify checkpoint), the Playwright browser download, and every edit under `~/Coding/hetzner-deployment`.

### Gitignore
**Source:** `.gitignore` already ignores `node_modules/`, `/out/`, `.env`, `.env.*`. Add `app/dist/`, `app/.expo/`, `playwright-report/` and `test-results/`.

## No Analog Found

| File | Role | Data Flow | Reason / reference |
|---|---|---|---|
| All Expo Router routes and layouts | route | request-response | No JS or TS app code exists. See RESEARCH Pattern 1. |
| Repository interfaces, Dexie and SQLite engines, memory fake, contract suite | service | CRUD | See RESEARCH Pattern 3 and Code Examples. |
| Catalog fetch and search | service | request-response | See RESEARCH Pattern 4. |
| Spike benchmark page and harness | route | batch | See RESEARCH Pattern 5 (metrics, variants, Copy as Markdown). |
| Metro middleware, test server | middleware | file-I/O | See RESEARCH Pattern 2 (code included). |
| nginx config, Dockerfile | config | request-response | See RESEARCH Pattern 6. |
| ESLint, Jest, Playwright, tsconfig, app.json config | config | n/a | See RESEARCH Standard Stack and Code Examples. Pin `eslint ^9.39` and `typescript ~6.0`. |
| `public/index.html`, manifest | config | n/a | See RESEARCH Pattern 1. No "LEGO" in any name or icon. |

## Metadata

**Analog search scope:** all tracked files in `/home/reset/Coding/rummage` (about 60 non-planning files: `server/`, `.github/`, `docs/design/`), plus `~/Coding/hetzner-deployment/{compose,.github/workflows,docs}`, read-only.
**Files read:** `output.rs`, `lib.rs` (validator), `ci.yml`, `.gitignore`, `slice_fixtures.py` (header), `DESIGN.md` (tokens and components), `careshift.yml`, `build-and-deploy.yml`.
**Pattern extraction date:** 2026-11-28
