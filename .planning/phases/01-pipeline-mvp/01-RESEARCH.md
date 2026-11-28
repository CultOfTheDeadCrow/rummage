# Phase 1: Pipeline MVP - Research

**Researched:** 2026-11-28
**Domain:** Rust CLI that turns Rebrickable CSV dumps into static JSON (CSV parsing, graph expansion of inventories, atomic directory output, golden-file tests)
**Confidence:** HIGH (data shape and rules verified against the real dumps downloaded this session); MEDIUM on Rebrickable image-hosting terms (terms page was unreachable)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Colour family mapping (`/server/pipeline/data/color_families.toml`)**
- **D-01:** Claude drafts the full mapping for every colour in the real `colors.csv`, from colour names and hex values. Borderline colours are listed separately (in the plan's summary or a short review list next to the TOML) for the user to confirm before the mapping counts as done. The pipeline still fails loudly on any unmapped colour (spec).
- **D-02:** Tans go by lightness. Tan → "Yellows and tans"; Dark Tan, Nougat and Medium Nougat → "Browns". Apply the same rule to similar tan or nougat shades.
- **D-03:** Muted "sand" colours go by hue. Sand Green → Greens, Sand Blue → Blues, and likewise for other sand or muted tones, rather than putting them with the greys.
- **D-04:** Finish beats hue for "Metallic and special". Chrome, pearl, metallic, glitter, speckle and glow-in-the-dark colours go there whatever their hue. The precedence is: transparent (`is_trans = true`) → Transparent first, then finish → Metallic and special, then hue or lightness.

**Which sets are listed (`sets/index.json`)**
- **D-05:** Only buildable sets: entries with at least 1 part after minifig and sub-set expansion (spares don't count). This drops books, gear, keychains and empty entries. Set files are only written for listed sets.
- **D-06:** Single minifigs (`fig-*`) are not listed as sets. Their parts only count inside the sets they come in.
- **D-07:** `index.json` stays one file (roughly 1.5–2 MB raw, about 400 KB gzipped, to be measured). Keep field names short and rely on gzip. If the measured size is far above this estimate, flag it and don't split silently.
- **D-08 (Phase 2 note):** Search matches the set number or a name substring, case- and accent-insensitive, with no fuzzy matching. The index needs no extra search fields for this.

**Part fields in set files (extends the spec's set-file shape)**
- **D-09:** Each part in `sets/{setNum}.json` (and in `spares`) gets an inline `name` (the part name from `parts.csv`, e.g. "Plate 1 x 2"). There is no shared parts file, so each set file stays self-contained for offline use. — **Reversibility:** costly — the set-file shape is a contract read by the Phase 2 app, its local database and the cached files on devices; changing it later means a data-version bump and a refresh path.
- **D-10:** The pipeline derives a numeric size key per part (e.g. `sizeKey`) by parsing dimensions from the part name: "Plate 2 x 4" → 8 studs, "Brick 1 x 2 x 3" → a volume. Parts whose name has no parseable dimensions get no key (null) and sort by name after the sized ones. Unit-test the parser with representative names.
- **D-11:** Categories have a curated order. A hand-kept file (e.g. `/server/pipeline/data/category_order.toml`) lists common categories first (Bricks, Plates, Tiles, Slopes, Technic and so on). All others follow alphabetically. `categories.json` gets a `sortOrder` per category so the app can sort within a pile by category order, then `sizeKey`, then name. Unlike colours, a category missing from the list is not an error.

**Data source, fixtures and checks**
- **D-12:** Two commands. `pipeline fetch` downloads and unpacks the Rebrickable `.csv.gz` dumps into a folder. `pipeline build` reads a folder of CSVs and writes the output. Tests and offline development use `build` only. The Phase 4 nightly job runs both.
- **D-13:** Claude may download the real dumps (about 100 MB) during research, planning or execution into a gitignored folder, to check the real CSV headers (the spec's column names are from memory) and pick fixtures. Only the small fixture slice is committed.
- **D-14:** Claude picks the 2–3 golden-fixture sets from the real data so that together they cover every rule: several inventory versions, minifigs, sub-sets, duplicate rows, spares, multiple element IDs or a null one, and a transparent or metallic colour. The fixture CSVs are sliced down to just what those sets need. Record why each set was chosen. These fixtures and their output are also what Phase 2 loads.
- **D-15:** The phase ends with one full run on the real dumps as a check, not committed. Report the number of listed sets, the total output size, the size of `index.json`, the largest set file, the runtime, and any unmapped colours or missing columns found.

### Claude's Discretion
- How to handle "No color", "[Unknown]" and similar placeholder colours. Map them to the "No color" family unless the real data suggests otherwise, and list them for review with D-01.
- The representative swatch hex and sort order for each family.
- The exact name of the size-key field, the parsing rules for unusual names (for example "Brick 1 x 2 x 1 2/3" or "Tile Round 2 x 2"), and the contents of the initial curated category list.
- The crate layout inside `/server/pipeline`, the CSV and JSON libraries, and the error-message format (it must name the file, the column or colour, and the problem).

### Deferred Ideas (OUT OF SCOPE)
- Fuzzy or typo-tolerant search: considered and rejected for now, since substring matching is enough. Phase 2 owns search.
- Splitting `index.json` into shards: only if the measured size turns out far too large (D-07).
- Making single minifigs addable as sets: rejected for now (D-06). It could become a later feature.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| PIPE-01 | Reads the 9 CSV dumps from a local directory; fails clearly if an expected column is missing | Real headers recorded below (section "Real CSV Headers"); `Table` helper resolves required columns by name and errors with file + column name |
| PIPE-02 | Highest inventory version per set | Versions reach 12 and are not ordered like inventory ids; parse as integer, never lexicographic (Pitfall 1) |
| PIPE-03 | Minifig and sub-set parts expanded into the set | Fig inventory = `inventories.set_num == fig_num`; sub-sets nest (2,536 nested cases); recursion + multiplication verified against `sets.num_parts` (27,239 of 28,702 equal) |
| PIPE-04 | Merge `(part_num, color_id)`, spares separate | Duplicates only arise through expansion; 9,262 inventories have a key that is both spare and non-spare, so merge key must include the spare flag |
| PIPE-05 | Deterministic element ID (highest numeric) or null | 18,398 of 89,152 keys have several element IDs; all numeric, max 8 digits; 104,697 `(part,color)` keys in `inventory_parts` vs 89,152 in `elements` so null is common |
| PIPE-06 | 14 families via `color_families.toml`; unmapped colour fails; sort order + swatch | Full 275-colour list reviewed; draft rules and borderline classes below; trans auto-rule recommended |
| PIPE-07 | Writes meta/families/categories/index/set files, minified, `/img/...` URLs | Output shapes and measured sizes below; image URL rewrite is a pure prefix swap |
| PIPE-08 | Atomic write (temp dir, then swap) | `rename(2)` onto a non-empty directory fails (verified); use sibling temp dir + rename-aside-then-rename-in with rollback |
| PIPE-09 | Unit tests + 2-3 golden-file tests | Fixture candidates found from the real data; hand-rolled golden harness (no insta) |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

Extracted from `/home/reset/Coding/rummage/.claude/CLAUDE.md` and the project spec. The planner must verify compliance:

- **Code quality:** `cargo clippy` + `rustfmt` for `/server`; CI (arrives Phase 4) runs lint and tests. Plans must leave `cargo clippy --workspace --all-targets -- -D warnings` and `cargo fmt --all -- --check` clean.
- **Dependencies:** keep them few; ask before adding large ones or anything that blocks native builds. (Pipeline is server-side, so native builds are not affected; still keep the crate list minimal.)
- **Trademark:** no "LEGO" in app name, icon, manifest or branding. Applies to crate/binary/package names too: use `rummage-pipeline`, never a name containing "lego". Factual references in descriptive text are fine.
- **Data licence:** Rebrickable attribution is required (About screen, built in Phase 6); check whether image proxying or hotlinking is allowed (open, see below).
- **Performance (downstream):** under 300 ms to load a 1,500-part set. Largest real set file is 492 KB / 1,760 rows, so file size is not a risk for that budget.
- **GSD workflow:** file changes go through a GSD command (`/gsd-execute-phase` for this phase).
- **Repo layout:** `/server` Cargo workspace, `/server/pipeline` crate, `/server/pipeline/data/*.toml` committed, `/out/` already gitignored.
- No project skills exist (`.claude/skills/` absent).

## Summary

The spec's pipeline is well-founded: I downloaded the real dumps (28,702 sets, 48,065 inventories, 1,575,743 inventory_parts rows) and prototyped the full expansion in Python. For 27,239 of 28,702 sets the expanded non-spare total equals Rebrickable's own `sets.num_parts`, which confirms the rules (highest version, minifigs and nested sub-sets multiplied, spares excluded). 21,387 sets have at least one part and would be listed (D-05).

Four things in the real data differ from the spec's assumptions and change the design: (1) `colors.csv` has `rgb`, not `hex`, with mixed case; booleans are `True`/`False`; files use CRLF. (2) Set numbers are not all `N-1` ("1224.1-1", "113-2-DBASE-1", "201908-mmb", "93959-OS"), though all 28,702 match `[A-Za-z0-9][A-Za-z0-9.-]*` and are filename-safe. (3) 9,262 inventories contain the same `(part, colour)` as both a spare and a non-spare row, so spares must be merged separately. (4) 7,657 `inventory_parts` rows have an empty `img_url`; a per-`(part,color)` image map recovers only 614 of the 6,378 affected keys, so `imgUrl` must be nullable. Measured output: `index.json` is 2.37 MB raw / 420 KB gzipped with the spec's field names, in line with D-07; but the 21,387 set files total 451 MB raw (59 MB gzipped per file), which is a Phase 4 packaging concern to flag in the D-15 report.

The stack is small: `csv`, `serde`/`serde_json`, `toml`, `flate2` and `ureq` (only for `fetch`), plus `thiserror` and dev-dependency `tempfile`. CLI parsing is hand-rolled, golden tests are a ~30-line harness, and the size-key parser is a tokenizer (no `regex` crate). **`cargo` is not installed on this machine** (no rustup); installing the Rust toolchain is a Wave 0 prerequisite.

**Primary recommendation:** Build a library crate `rummage-pipeline` (thin `main.rs`) with a name-based `Table` CSV reader, a pure `expand_set()` function (recursive, multiplying, cycle-guarded), a TOML-driven family mapper that validates before any output is written, and an `output` module that writes to a sibling temp directory and swaps it in with rename-aside/rename-in and rollback. Slice 3 golden fixtures from real sets (candidates below) and commit the full real `colors.csv` in the fixtures so the real `color_families.toml` is exercised by `cargo test`.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Download + unpack dumps (`fetch`) | Build-time CLI (server crate) | CI nightly job (Phase 4) | Network I/O belongs in the CLI, never in the app; at most once per day per Rebrickable terms |
| Inventory expansion, merging, family mapping | Build-time CLI (pure library code) | — | Pure functions over in-memory tables so unit tests need no files |
| Output JSON + atomic swap | Build-time CLI | Filesystem (`/out/v1`) | Swap needs same-filesystem rename |
| Serving JSON as static files | CDN / Static (nginx, Phase 4) | — | Out of scope for this phase |
| Search, sorting by category/sizeKey | Browser / Client (Phases 2-3) | — | Phase 1 only supplies `sortOrder`, `sizeKey`, `name` |
| Image URL rewrite to `/img/...` | Build-time CLI | nginx proxy or static (Phase 4) | Pipeline only rewrites strings; the `/img/` backend is Phase 4's open decision |

## Real CSV Headers (verified this session)

Downloaded from `https://cdn.rebrickable.com/media/downloads/<name>.csv.gz` with plain `curl` (HTTP 200, no auth, no cookies) on 2026-11-28. The page `https://rebrickable.com/downloads/` itself is behind a Cloudflare challenge (HTTP 403 to curl/WebFetch), but the CDN file URLs work. Header lines are the first line of each decompressed file. [VERIFIED: downloaded dumps, header line of each file]

| File (gzipped on CDN as `.csv.gz`) | Header line (verbatim) | Rows | Needed |
|------|------|------|--------|
| `sets.csv` | `set_num,name,year,theme_id,num_parts,img_url` | 28,702 | yes |
| `inventories.csv` | `id,version,set_num` | 48,065 | yes |
| `inventory_parts.csv` | `inventory_id,part_num,color_id,quantity,is_spare,img_url` | 1,575,743 | yes |
| `inventory_minifigs.csv` | `inventory_id,fig_num,quantity` | 26,054 | yes |
| `inventory_sets.csv` | `inventory_id,set_num,quantity` | 5,225 | yes |
| `parts.csv` | `part_num,name,part_cat_id,part_material` | 65,047 | yes |
| `part_categories.csv` | `id,name` | 76 | yes |
| `colors.csv` | `id,name,rgb,is_trans,num_parts,num_sets,y1,y2` | 275 | yes |
| `elements.csv` | `element_id,part_num,color_id,design_id` | 114,816 | yes |
| `minifigs.csv` | `fig_num,name,num_parts,img_url` | 17,370 | no (fig inventories come from `inventories`) |
| `themes.csv` | `id,name,parent_id` | 496 | no |
| `part_relationships.csv` | `rel_type,child_part_num,parent_part_num` | 37,634 | no |

Page also lists `color_mappings.csv`, `part_mappings.csv`, `set_mappings.csv` (not needed). [CITED: web.archive.org/web/20261029125803/https://rebrickable.com/downloads/]

Spec-vs-reality (all [VERIFIED: downloaded dumps]):
- Colour hex column is **`rgb`**, 6 characters, no `#`, **mixed case** (`AfB5C7`, `1591cb`): normalise to upper case (spec example: `"colorHex": "A0A5A9"`).
- `is_trans` and `is_spare` are the literal strings **`True` / `False`** (capitalised). Parse case-insensitively and reject anything else with a named error.
- **Line endings are CRLF** (every line of every file ends `\r\n`), no BOM. The csv crate's default terminator accepts `\r`, `\n` or `\r\n` [CITED: docs.rs/csv/latest/csv/struct.ReaderBuilder.html], so no special handling is needed, but never split lines by hand.
- `colors.csv` contains `-1,[Unknown],0033B2` and `9999,[No Color/Any Color],05131D`; ids are signed (`i32`). Both are used in `inventory_parts` (2 and 11,455 rows).
- `parts.csv` has **no `img_url`** column. Part images exist only on `inventory_parts.img_url` (per `(part, colour)`), and 7,657 rows leave it empty.
- `inventories.set_num` refers to either `sets.set_num` or `minifigs.fig_num` (17,370 `fig-*` inventories; 30,695 set inventories; none dangling). [CITED: web.archive.org/web/20261029125803/https://rebrickable.com/downloads/] and [VERIFIED: downloaded dumps]
- All `inventory_minifigs.fig_num` have an inventory; fig inventories have exactly one version, never contain minifig or sub-set rows, never contain spare rows. Sub-sets nest: 2,536 sub-set references point to inventories that themselves contain sub-sets or minifigs, so expansion must be recursive. No cycles exist in the current data (the prototype would have raised).
- `parts.csv` names contain commas, quotes, non-ASCII (1,458 names) and reach 223 characters: always use a real CSV parser.
- Download sizes: the 9 needed files are about 17 MB gzipped and about 148 MB unpacked (`inventory_parts.csv` alone is 135 MB), not ~100 MB.

## Rebrickable Data Terms

- **Licence for bulk CSVs:** "Free for personal and commercial use, provided you acknowledge Rebrickable as your data source." [CITED: web.archive.org/web/20261029125803/https://rebrickable.com/downloads/ (Wayback snapshot of 2026-10-29; the live page was blocked by Cloudflare this session)]
- **Download frequency:** "You may automate downloading these archives at most once a day. Scraping our web pages is strictly against our Terms and will get you banned." [CITED: same snapshot]. Implication: `pipeline fetch` must not hammer the CDN; guard re-fetches (skip if all files exist and are under 24 h old unless `--force`). The Phase 4 nightly job is compliant.
- **API docs:** "If you just want a full list of all Sets/Parts/Minifigs/etc you must use the CSV files from the Downloads page instead." [CITED: rebrickable.com/api/v3/docs/ (fetched live, HTTP 200)]
- **Attribution requirement:** acknowledge Rebrickable as the data source. Phase 6 puts it in Settings/About (SETT-01); Phase 1 only needs a note in the operations docs/README and should not embed attribution in JSON (optional: add `"source": "Rebrickable"` to `meta.json`; not required by spec, so leave it out unless the user asks).
- **Image hotlinking / proxying: NOT VERIFIED.** The Terms of Service page returned HTTP 403 (Cloudflare) to every fetch route, including Wayback. The downloads page states "LEGO element images and photos are not available for bulk download" and offers per-colour LDraw render ZIPs (ldraw-style images, e.g. White 156.9 MB) [CITED: Wayback snapshot]. In the real data 1,457,853 of 1,568,086 non-empty image URLs are element photos (`/media/parts/elements/<elementId>.jpg`), 72,144 are LDraw PNGs and 38,089 are `/media/parts/photos/`. The CDN responds `cache-control: max-age=31536000, public` and sends no `Access-Control-Allow-Origin` header [VERIFIED: curl -I of a sample image], which is why same-origin proxying is attractive. Whether proxying is permitted is a **Phase 4 blocker to raise with the user** (see Open Questions). Phase 1 impact: none beyond the pure prefix rewrite `https://cdn.rebrickable.com/media` → `/img`, which is reversible whatever Phase 4 decides.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `csv` | 1.4.0 (2025-10-17) | Streaming CSV reader | De-facto Rust CSV parser (BurntSushi); handles quotes/CRLF; 5.4M downloads/week |
| `serde` (+derive) | 1.0.229 | Derive `Serialize` for output structs, `Deserialize` for TOML | Standard |
| `serde_json` | 1.0.154 | Minified JSON output (`to_writer`) | Standard; compact output by default |
| `toml` | 1.2.3 (MSRV 1.85) | Parse `color_families.toml` and `category_order.toml` | Official toml-rs crate |
| `flate2` | 1.1.11 | Gunzip `.csv.gz` in `fetch` (default pure-Rust miniz_oxide backend) | Standard gzip crate |
| `ureq` | 3.5.2 (MSRV 1.85) | Blocking HTTP GET for `fetch` | Small blocking client; avoids pulling async runtime (reqwest/tokio) |
| `thiserror` | 2.0.21 | Typed `PipelineError` so tests can match variants and messages | Zero runtime cost, tiny |

All versions from `https://crates.io/api/v1/crates/<name>` this session; `toml` and `ureq` MSRV 1.85 from the version metadata. [VERIFIED: crates.io API]

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `tempfile` | 3.27.0 | `[dev-dependencies]` only: per-test temp dirs | Atomic-swap and golden tests |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| hand-rolled arg parsing | `clap` 4.6.10 | Two subcommands with 3-4 flags do not justify clap's proc-macro tree; take clap only if the CLI grows |
| hand-rolled golden harness | `insta` | Extra dependency for snapshot tooling; our output is deterministic minified JSON, so a byte comparison with `UPDATE_GOLDEN=1` regeneration is ~30 lines |
| `ureq` | shelling out to `curl` | `curl` exists on dev and CI machines, but a missing binary is a silent failure mode; `ureq` is one dependency and testable |
| `anyhow` | `thiserror` | We need typed errors for tests naming file/column/colour; anyhow adds nothing here |
| `regex` for sizeKey | token scan | Names are simple enough for a 40-line tokenizer; avoids a dependency |
| `chrono`/`time` | ~15-line civil-date function | Only needed for `generatedAt` and the date of the dumps; see Pitfall 11 |

**Installation (in `/server/pipeline/Cargo.toml`):**
```toml
[dependencies]
csv = "1.4"
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
toml = "1.2"
flate2 = "1.1"
ureq = "3.5"
thiserror = "2"

[dev-dependencies]
tempfile = "3"
```

**Package name provenance:** the crate names above came from training knowledge and were then checked with the legitimacy seam (all `OK`) and crates.io metadata; they are also the crates named in the official docs I consulted (docs.rs/csv, docs.rs/ureq). Tagged `[VERIFIED: crates.io + gsd package-legitimacy]`.

**Toolchain:** Rust stable is 1.100.1 (2026-11-25) per `https://static.rust-lang.org/dist/channel-rust-stable.toml` [VERIFIED]. Use `edition = "2024"`, `rust-version = "1.85"` (the MSRV of `toml` 1.x and `ureq` 3.x).

## Package Legitimacy Audit

Run: `gsd-tools query package-legitimacy check --ecosystem crates csv serde serde_json toml flate2 ureq clap anyhow thiserror tempfile` (2026-11-28).

| Package | Registry | Age | Downloads/wk | Source Repo | Verdict | Disposition |
|---------|----------|-----|--------------|-------------|---------|-------------|
| csv | crates.io | 2014 (11 yrs) | 5.4M | github.com/BurntSushi/rust-csv | OK | Approved |
| serde | crates.io | 2014 | 36.5M | github.com/serde-rs/serde | OK | Approved |
| serde_json | crates.io | 2015 | 36.8M | github.com/serde-rs/json | OK | Approved |
| toml | crates.io | 2014 | 26.9M | github.com/toml-rs/toml | OK | Approved |
| flate2 | crates.io | 2014 | 20.1M | github.com/rust-lang/flate2-rs | OK | Approved |
| ureq | crates.io | 2018 | 7.5M | github.com/algesten/ureq | OK | Approved |
| thiserror | crates.io | 2019 | 45.2M | github.com/dtolnay/thiserror | OK | Approved |
| tempfile | crates.io | 2015 | 21.6M | github.com/Stebalien/tempfile | OK | Approved (dev-dependency only) |
| clap, anyhow | crates.io | — | — | — | OK | Not used (alternatives) |

**Packages removed due to [SLOP]:** none. **Packages flagged [SUS]:** none. Crates have no `postinstall`; note that `ureq`'s default `rustls` feature builds `ring` (needs a C compiler; `gcc` 11.4 is present here and on GitHub runners). `build.rs` scripts in transitive crates are the Rust equivalent of install scripts, and none of these is unusual.

## Architecture Patterns

### System Architecture Diagram

```
                 pipeline fetch (D-12)                         pipeline build
 cdn.rebrickable.com ──GET *.csv.gz──> gunzip ──> dumps/*.csv ──┐
   (max 1x/day)         (ureq+flate2)    + dumps/DATA_VERSION    │
                                                                  v
                                   ┌──────────── csvio::Table (by column NAME, CRLF-safe) ─────────────┐
                                   │ missing file/column  ──> PipelineError::MissingColumn{file,column}│
                                   └──────────────┬─────────────────────────────────────────────────────┘
                                                  v
     data/color_families.toml ──> families::FamilyMap::validate(colors.csv)  ── unmapped colour ──> ERROR (before any output)
     data/category_order.toml ──> categories::order(part_categories.csv)
                                                  v
   sets.csv, inventories.csv (pick max numeric version per set_num, incl. fig-*),
   inventory_parts/-minifigs/-sets grouped by inventory_id, elements -> max numeric id per (part,color),
   global image map per (part,color)
                                                  v
                  for each set in sets.csv (sorted):
                  expand(inv, multiplier)  ──recursion──> own parts ─ minifig invs ×qty ─ sub-set invs ×qty
                       │  merge parts{(part,color)}  and  spares{(part,color)}  (separate maps)
                       │  cycle guard / dangling reference -> named error
                       v
                  total non-spare qty == 0 ? ──yes──> skip (not listed, no file)   (D-05)
                       │ no
                       v
                  SetFile { parts[], spares[] }  (+ family, sizeKey, name, element, img rewrite)
                       v
   out_tmp/ (sibling of target)  <── meta.json, families.json, categories.json, sets/index.json (year desc), sets/{setNum}.json
                       v
   swap: target -> target.old ; tmp -> target ; rm target.old   (rollback on failure)  ==> /out/v1/
```

### Recommended Project Structure
```
server/
├── Cargo.toml                      # [workspace] members = ["pipeline"], resolver = "3"
├── rust-toolchain.toml             # channel = "stable", components = ["clippy","rustfmt"]
└── pipeline/
    ├── Cargo.toml                  # package rummage-pipeline, [[bin]] name = "pipeline"
    ├── data/
    │   ├── color_families.toml     # 14 [[family]] tables, each with colors = [ids]
    │   └── category_order.toml     # curated category ids first; rest alphabetical
    ├── src/
    │   ├── main.rs                 # thin: parse args, call lib, print error, exit code
    │   ├── lib.rs                  # pub fn build(&BuildOptions) -> Result<BuildReport, PipelineError>
    │   ├── cli.rs                  # hand-rolled `fetch` / `build` argument parsing
    │   ├── error.rs                # PipelineError (thiserror)
    │   ├── csvio.rs                # Table: open file, resolve required columns -> indices
    │   ├── tables.rs               # typed load of the 9 CSVs into in-memory structs
    │   ├── inventory.rs            # pick_versions, expand (recursive), merge, spares, element pick
    │   ├── families.rs             # parse TOML, validate coverage, trans rule, finish rule
    │   ├── categories.rs           # category_order.toml -> sortOrder
    │   ├── sizekey.rs              # name -> Option<f64> tokenizer
    │   ├── imgurl.rs               # https://cdn.rebrickable.com/media/... -> /img/...
    │   ├── output.rs               # serde structs, writers, index sort
    │   ├── swap.rs                 # temp dir + atomic swap with rollback
    │   └── fetch.rs                # download, gunzip, DATA_VERSION, once-a-day guard
    └── tests/
        ├── golden.rs               # builds fixtures/csv -> compares with fixtures/expected
        └── fixtures/
            ├── csv/                # sliced CSVs (committed, small)
            ├── expected/           # expected output tree (committed; Phase 2 loads this)
            └── README.md           # why each fixture set was chosen (D-14)
```
Add `/dumps/` to the root `.gitignore` for the downloaded dumps (D-13); `/out/` and `target/` are already ignored (checked: `.gitignore` lines `target/` and `/out/`).

### Pattern 1: Name-based CSV tables (PIPE-01)
**What:** Open the file, read the header, resolve each *required* column to an index, error with file name and column name if absent; extra columns are ignored so Rebrickable can add columns safely.
**When to use:** every one of the 9 files. For the 1.58M-row `inventory_parts.csv` index-based `StringRecord::get(i)` avoids per-row serde overhead.
```rust
// Source: csv crate docs (docs.rs/csv) - Reader::from_path, headers(), StringRecord
pub struct Table { pub file: &'static str, rdr: csv::Reader<std::fs::File>, idx: Vec<usize> }

impl Table {
    pub fn open(dir: &Path, file: &'static str, required: &[&str]) -> Result<Self, PipelineError> {
        let path = dir.join(file);
        let mut rdr = csv::Reader::from_path(&path)
            .map_err(|e| PipelineError::CannotRead { file: file.into(), source: e.to_string() })?;
        let headers = rdr.headers().map_err(|e| PipelineError::Csv { file: file.into(), msg: e.to_string() })?.clone();
        let mut idx = Vec::with_capacity(required.len());
        for col in required {
            match headers.iter().position(|h| h == *col) {
                Some(i) => idx.push(i),
                None => return Err(PipelineError::MissingColumn {
                    file: file.into(), column: (*col).into(),
                    found: headers.iter().collect::<Vec<_>>().join(","),
                }),
            }
        }
        Ok(Self { file, rdr, idx })
    }
}
// Display: "inventory_parts.csv: missing column `is_spare` (found: inventory_id,part_num,...)"
```
Required columns per file (the minimum, from the verified headers): `sets`: `set_num,name,year,img_url`; `inventories`: `id,version,set_num`; `inventory_parts`: `inventory_id,part_num,color_id,quantity,is_spare,img_url`; `inventory_minifigs`: `inventory_id,fig_num,quantity`; `inventory_sets`: `inventory_id,set_num,quantity`; `parts`: `part_num,name,part_cat_id`; `part_categories`: `id,name`; `colors`: `id,name,rgb,is_trans`; `elements`: `element_id,part_num,color_id`. (`num_parts`, `theme_id`, `part_material`, `design_id` are not needed; do not require them.)

### Pattern 2: Pure recursive expansion (PIPE-02..05)
**What:** `expand(inventory_id, multiplier, &mut parts, &mut spares, &mut path)` adds the inventory's own rows (`qty * multiplier`), then recurses into each `inventory_minifigs` row (target = latest-version inventory of `fig_num`, multiplier `* row.quantity`) and each `inventory_sets` row (target = latest-version inventory of `set_num`).
```rust
// Source: derived from the verified data shape; prototype matched sets.num_parts for 27,239 sets
type Key = (String /*part_num*/, i32 /*color_id*/);

fn expand(
    inv: &Inventories, id: u32, mult: u32,
    parts: &mut BTreeMap<Key, u32>, spares: &mut BTreeMap<Key, u32>,
    path: &mut Vec<u32>,
) -> Result<(), PipelineError> {
    if path.contains(&id) { return Err(PipelineError::InventoryCycle { set: inv.set_of(id).into() }); }
    path.push(id);
    for r in inv.parts_of(id) {
        let target = if r.is_spare { &mut *spares } else { &mut *parts };
        let q = r.quantity.checked_mul(mult).ok_or(PipelineError::QuantityOverflow { set: inv.set_of(id).into() })?;
        *target.entry((r.part_num.clone(), r.color_id)).or_insert(0) += q;
    }
    for f in inv.figs_of(id)  { expand(inv, inv.latest(&f.fig_num)?, mult * f.quantity, parts, spares, path)?; }
    for s in inv.subsets_of(id) { expand(inv, inv.latest(&s.set_num)?, mult * s.quantity, parts, spares, path)?; }
    path.pop();
    Ok(())
}
```
`BTreeMap` gives sorted, deterministic output order `(part_num, color_id)` with no extra sort step. Spare rows inside sub-sets are folded into the parent's `spares`, multiplied (recommendation; spec silent; none exist inside fig inventories).

### Pattern 3: Version pick (PIPE-02)
Group `inventories.csv` by `set_num`, keep the row with the greatest `version` **parsed as `u32`**; ignore `id` order. Real data: `9788325348397-1` has versions 1..12 where version 12 has inventory id 369259 *lower* than version 11's 369260, and versions 9 > 10 > 11 > 12 lexicographically. `76081-1` has only version 2 and `10875-1` has 2 and 3, so never assume a version 1 exists. [VERIFIED: downloaded dumps]

### Pattern 4: Atomic output swap (PIPE-08)
**What:** `rename(2)` of a directory over an **existing non-empty directory fails** (`ENOTEMPTY`), over an empty one it succeeds. [VERIFIED: ran `mv -T new out/v1` with a non-empty target in this session: "mv: cannot move ... Directory not empty"; with an empty target: success.] There is also no portable atomic directory exchange (`renameat2(RENAME_EXCHANGE)` is Linux-only, `renamex_np` macOS-only), so use rename-aside:
```rust
// Source: std::fs::rename semantics; verified ENOTEMPTY behaviour in this session
pub fn swap_in(tmp: &Path, target: &Path) -> io::Result<()> {
    // tmp MUST be a sibling of target (same filesystem), e.g. out/.v1.tmp-<pid>
    let old = sibling(target, ".old");
    let _ = fs::remove_dir_all(&old);                 // leftover from a crashed run
    let had_target = target.exists();
    if had_target { fs::rename(target, &old)?; }      // step 1
    if let Err(e) = fs::rename(tmp, target) {         // step 2
        if had_target { let _ = fs::rename(&old, target); } // roll back
        return Err(e);
    }
    if had_target { let _ = fs::remove_dir_all(&old); }
    Ok(())
}
```
Properties: all validation, expansion and writing finish **before** step 1, so any error leaves the old output untouched (success criterion 4). The only non-atomic instant is between step 1 and 2 (the path momentarily does not exist; consumers are Phase 4 image builds, not live readers). Document this in the module docs. Never put the temp dir under `/tmp` (different filesystem → `EXDEV`). Clean stale `.v1.tmp-*` and `.v1.old` on start. On error after the temp dir exists, `remove_dir_all(tmp)` in a guard.

### Pattern 5: sizeKey tokenizer (D-10)
Real names: `Plate 2 x 4`, `Brick 1 X 1 with Blue 'C' Print (Serif Font)` (upper-case `X`), `Brick Curved 1 x 4 x 1 1/3 No Studs` (mixed-number last dimension), `Sail Trapezoid 17.5 x 14.5`, `Wheel 14mm D. x 9.9mm ...` (units: must **not** parse), `Plane, Bottom 18 x 16 x 1 x 1 1/3` (4 dims), `Slope 45 2 x 2` (the `45` is an angle, not a dimension). [VERIFIED: parts.csv scan; 21,197 of 65,047 names contain `N x M`; 1,826 of 1,829 "Bricks", 148/148 "Plates", 3,732/3,732 "Tiles", 647/647 "Bricks Sloped" parse]. Algorithm: split on whitespace; find the first position `i` where `tok[i]` is a number, optionally followed by a fraction token `a/b`, then a token equal to `x`/`X` and another number (+ optional fraction); continue while the pattern `x <number>` repeats (max 3 dims). A number glued to letters (`14mm`) is not a number token. `sizeKey = product of the dims`, mixed numbers evaluated (`1 1/3` = 1.333), rounded to 2 decimals (`(v*100).round()/100`); `None` if no pattern. Studs for 2 dims and volume for 3 dims are the same product, which sorts "Brick 1 x 2 x 3" after "Brick 1 x 2" naturally. `Slope 45 2 x 2` works because `45` is followed by `2`, not by `x`, so scanning continues. Proposed field name: `sizeKey` (number or null). Unit test list: `Plate 2 x 4` = 8, `Brick 1 x 2 x 3` = 6, `Brick 1 X 1 ...` = 1, `Brick Curved 1 x 4 x 1 1/3 No Studs` = 5.33, `Slope 45 2 x 2 Double` = 4, `Tile Round 2 x 2` = 4, `Wheel 14mm D. x 9.9mm ...` = None, `Plane, Bottom 18 x 16 x 1 x 1 1/3` (decide: 3 dims max or all; recommend product of up to 3, so 288), `Minifig Head` = None, `Technic Slope Short (Wing Front)` = None.

### Pattern 6: Golden-file harness (PIPE-09)
```rust
// tests/golden.rs - ~30 lines, no snapshot crate
fn compare_trees(actual: &Path, expected: &Path) { /* walk both, same file list, byte-equal; on diff print path + first differing line */ }

#[test]
fn builds_fixture_sets_exactly() {
    let out = tempfile::tempdir().unwrap();
    let opts = BuildOptions { input: fixtures("csv"), output: out.path().join("v1"),
        data_version: "2026-11-28".into(), generated_at: "2026-11-28T00:00:00Z".into(), ..Default::default() };
    build(&opts).unwrap();
    if std::env::var_os("UPDATE_GOLDEN").is_some() { copy_tree(&out.path().join("v1"), &fixtures("expected")); return; }
    compare_trees(&out.path().join("v1"), &fixtures("expected"));
}
```
Inject `data_version` and `generated_at` (do not read the clock inside `build`), otherwise `meta.json` is never reproducible.

### Anti-Patterns to Avoid
- **Merging spare and non-spare under one key.** 9,262 inventories contain the same `(part,color)` both ways; merging them would hide spares or inflate "missing".
- **Lexicographic version compare** (`"9" > "12"`).
- **Counting `sets.num_parts`** for `numParts`: 1,163 sets have `num_parts = 0` but real contents, 300 others differ. Use the computed non-spare total (this is what the sorting screen counts).
- **Assuming `-1` set suffixes** (`set_num.split('-')`): `113-2-DBASE-1`, `215-2B`, `BIONICLEMcD-1.2`.
- **Writing into `/out/v1` directly** or temp in `/tmp`.
- **Failing late:** colour/family validation must run before the expansion loop and before any file is written.
- **Using `serde` derive on `inventory_parts` rows with required-field semantics**: serde's "missing field" errors do not name the file; use the `Table` helper.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| CSV parsing | split on commas / lines | `csv` crate | 38,554 part names contain commas, quoted apostrophes, non-ASCII, CRLF |
| JSON writing | string formatting | `serde_json::to_writer` | Escaping (names contain `'`, `"`, unicode); minified by default |
| TOML parsing | ad-hoc line parser | `toml` + serde (`deny_unknown_fields`) | Typo safety in a hand-maintained file |
| gzip | custom inflate | `flate2::read::GzDecoder` | Standard |
| HTTP | raw sockets / `curl` subprocess | `ureq` | TLS, redirects, error statuses |
| Directory swap | `rename` onto existing dir / `rm -rf` then write | Pattern 4 | Direct rename fails ENOTEMPTY; rm-then-write loses old output on failure |

**Deliberately hand-rolled (small, test-covered):** arg parsing, golden harness, sizeKey tokenizer, and the UTC date conversion for `generatedAt` (Howard Hinnant's civil-from-days, ~15 lines, with a unit test on known dates such as 2026-11-28 and a leap day), since pulling `chrono`/`time` for one timestamp is not worth the dependency.

**Key insight:** the hard part of this phase is not parsing but correctness of the inventory graph (versions, nesting, multiplication, spare separation) and loud failure on unexpected input. Keep the core pure (tables in, set structs out) so every rule has a unit test with in-memory data, and use the golden tests only for the end-to-end contract.

## Runtime State Inventory

Not a rename/refactor/migration phase (greenfield). Omitted.

## Common Pitfalls

### Pitfall 1: Version ordering
**What goes wrong:** picking the wrong inventory (v9 over v12, or highest `id`).
**Why:** versions are text in CSV; `9788325348397-1` has versions 1..12 with ids not monotonic in version; one set (`9788325348397-1`) has its highest version on a non-highest id; two sets have no version 1.
**How to avoid:** parse `u32`, `max_by_key(version)`, tie impossible (no duplicate `(set_num, version)` in data) but error if one appears.
**Warning signs:** unit test with versions `[1,2,9,10,11,12]` must pick 12.

### Pitfall 2: Spare/non-spare collision
**What goes wrong:** same `(part,color)` appears as spare and non-spare in 9,262 inventories; a single-map merge loses the spare distinction.
**How to avoid:** two maps (parts, spares). A part may appear in both lists of the set file; that is correct.

### Pitfall 3: Quantity multiplication through nesting
**What goes wrong:** forgetting `inventory_minifigs.quantity` (up to 8) or `inventory_sets.quantity` (up to 60+) or multiplying only one level (sub-set → minifig).
**How to avoid:** recursive `mult`; the prototype matching `sets.num_parts` for 27,239 of 28,702 sets is the oracle. Add one test where a sub-set quantity 3 contains a minifig quantity 2 containing a part quantity 2 = 12.

### Pitfall 4: Empty `img_url` and null images
**What goes wrong:** 7,657 `inventory_parts` rows have empty `img_url`; rewriting an empty string yields `/img/` garbage.
**How to avoid:** build one global map `(part_num,color_id) -> img_url` from all rows with non-empty URLs. Verified lossless: no key has more than one distinct non-empty URL (0 of 104,697), and 614 keys that are empty in some rows have a URL in others. 5,764 keys have no image anywhere, so `imgUrl` must be `null` (Phase 2/3 must show a placeholder). Rewrite only non-empty URLs; error if a non-empty URL does not start with `https://cdn.rebrickable.com/media/` (all 1,568,086 and all 28,702 set URLs do today).

### Pitfall 5: Element ID null is the common case and the choice must be deterministic
**What goes wrong:** `HashMap` iteration order picks different IDs between runs; strings compared lexicographically ("9" > "12").
**How to avoid:** parse `u64`, keep the max per `(part_num,color_id)`; emit as a **string** (spec example `"elementId": "4211063"`), `null` when absent. Non-numeric IDs: none today; if one appears, skip it with a counted warning rather than failing (decision for planner, flagged as A4).

### Pitfall 6: Transparent detection
**What goes wrong:** deriving transparency from the name ("Trans-"). Names like "Glow In Dark Trans" (is_trans True), "Glitter Trans-Clear" (True), "Milky White" and "Modulex Clear" (False) break name rules.
**How to avoid:** use the `is_trans` column only (46 True of 275). Precedence per D-04: `is_trans` → Transparent, then finish keywords → Metallic and special, then hue. Output `isTrans` from the column too.

### Pitfall 7: Set number formats
**What goes wrong:** assuming `^\d+-\d+$`. 163 of 28,702 sets do not match `[A-Za-z0-9]+-[0-9]+` (`1224.1-1`, `113-2-DBASE-1`, `201908-mmb`, `215-2B`, `93959-OS`, `BIONICLEMcD-1.2`).
**How to avoid:** treat the set number as an opaque string; assert it matches `^[A-Za-z0-9][A-Za-z0-9.-]*$` (true for all 28,702; max length 20; no case-insensitive collisions) because it becomes a filename, and fail with a named error otherwise (also prevents `../` path injection from a poisoned dump). Phase 6's server-side set-number validator must use the same permissive pattern, not `\d+-\d+`: note for the roadmap.

### Pitfall 8: Same-filesystem swap and stale temp dirs
See Pattern 4. Also never `remove_dir_all` the target before the new tree is fully written.

### Pitfall 9: Memory and speed
`inventory_parts.csv` is 135 MB / 1.58M rows. The Python prototype with dicts of strings ran the full expansion for all 28,702 sets and serialisation of 21,387 files in about 10-14 s. Rust with `String` rows should use roughly 150-250 MB; if D-15 shows more, intern part numbers. Do not parallelise in Phase 1.

### Pitfall 10: Output volume (flag for Phase 4)
Measured with the spec's field set plus D-09 `name`, `sizeKey`: 21,387 set files, **450,861,540 bytes raw (451 MB)**, **59.2 MB** if each file is gzipped (level 6), median 9,058 bytes, largest 492,484 bytes (`BIGBOX-1`, 1,760 rows). The nightly data image/volume in Phase 4 must account for 451 MB of small files (and `index.json` loaded by every "Add set"). Not a Phase 1 blocker, but report it in D-15. Option for Phase 4: serve pre-compressed `.json.gz` or ship `--only-year` subsets; do not change Phase 1's contract for it.

### Pitfall 11: Time handling
`dataVersion` = "date of the dumps". The dumps contain no date. Recommendation: `fetch` writes `dumps/DATA_VERSION` containing the UTC date (YYYY-MM-DD) of the newest `Last-Modified` response header among the fetched files (the CDN sends `last-modified`; observed `Fri, 27 Nov 2026 17:38:22` for `colors.csv.gz`) and falls back to today's UTC date. `build` reads it, with `--data-version` as an override, and errors if neither exists. `generatedAt` = injected RFC 3339 UTC string, default current time (hand-rolled conversion, tested).

### Pitfall 12: `ureq` body limit
`read_to_string()`/`read_to_vec()` have a default **10 MB limit**; `inventory_parts.csv.gz` is 14.3 MB. Use `body.into_reader()` / `as_reader()` ("Reader is not limited by default") and stream into `GzDecoder` then into the file. [CITED: docs.rs/ureq/latest/ureq/struct.Body.html] Write to `name.csv.part`, rename on success; a failed download must not leave a truncated CSV that `build` then half-reads (also enforce `Content-Length` check or gzip CRC, which `GzDecoder` verifies at EOF).

## Code Examples

### Image URL rewrite (PIPE-07)
```rust
// Verified prefix: every non-empty img_url in inventory_parts.csv and sets.csv starts with it
const CDN_PREFIX: &str = "https://cdn.rebrickable.com/media";
pub fn rewrite_img(url: &str) -> Result<Option<String>, PipelineError> {
    if url.is_empty() { return Ok(None); }
    url.strip_prefix(CDN_PREFIX)
        .filter(|rest| rest.starts_with('/'))
        .map(|rest| Some(format!("/img{rest}")))
        .ok_or_else(|| PipelineError::UnexpectedImageHost { url: url.to_string() })
}
// "https://cdn.rebrickable.com/media/parts/elements/6166107.jpg" -> "/img/parts/elements/6166107.jpg"
// "https://cdn.rebrickable.com/media/sets/0003977811-1.jpg"     -> "/img/sets/0003977811-1.jpg"
```

### Family mapping file shape (PIPE-06) - proposed
```toml
# data/color_families.toml - one table per family, ids from colors.csv `id`
[[family]]
id = "reds"
name = "Reds"
sort_order = 1
swatch_hex = "C91A09"
colors = [4, 12, 320]   # Red, Salmon, Dark Red ...
```
Validation (all run in `families::FamilyMap::load` + `validate(&colors)` **before** any output is written): (a) exactly the 14 expected family ids exist (names per spec list); (b) no colour id appears in two families; (c) every `colors.csv` id is mapped, **except** `is_trans = true` colours, which map to `transparent` automatically; a trans colour listed in another family is an error (precedence rule, D-04); (d) error text names the colour: `color_families.toml: colour 1147 "Blue Violet" (colors.csv) is not mapped to any family`; list **all** unmapped colours in one error, not just the first; (e) ids in the TOML that are not in `colors.csv` are a warning (not an error) so a Rebrickable colour removal does not break the nightly; (f) `swatch_hex` is 6 hex digits, `sort_order` unique.

### Output shapes
```jsonc
// meta.json
{"dataVersion":"2026-11-28","generatedAt":"2026-11-28T03:00:00Z"}
// families.json: [{"id":"reds","name":"Reds","swatchHex":"C91A09","sortOrder":1}, ... 14 entries]
// categories.json: [{"id":11,"name":"Bricks","sortOrder":1}, ... 76 entries]   // D-11 adds sortOrder
// sets/index.json: [{"setNum":"...","name":"...","year":2027,"numParts":123,"imgUrl":"/img/sets/..."}]  // year desc, then setNum asc
// sets/{setNum}.json: spec shape plus D-09/D-10 fields on every part and spare:
{"setNum":"10283-1","name":"...","year":2021,"imgUrl":"/img/...","dataVersion":"2026-11-28",
 "parts":[{"partNum":"3023","name":"Plate 1 x 2","colorId":71,"colorName":"Light Bluish Gray","colorHex":"A0A5A9",
           "isTrans":false,"familyId":"light-grays","categoryId":14,"elementId":"4211063","sizeKey":2.0,"quantity":12,"imgUrl":"/img/..."}],
 "spares":[]}
```
Spec shape quoted from `PROJECT.md` lines 127-150: `"setNum": "10283-1"`, `"dataVersion": "2026-11-28"`, `"partNum": "3023"`, `"colorId": 71`, `"colorName": "Light Bluish Gray"`, `"colorHex": "A0A5A9"`, `"isTrans": false`, `"familyId": "light-grays"`, `"categoryId": 14`, `"elementId": "4211063"`, `"quantity": 12`, `"imgUrl": "/img/..."`, `"spares": []`. [VERIFIED: PROJECT.md:127-150] Index field names: `setNum`, `name`, `year`, `numParts`, `imgUrl` [VERIFIED: PROJECT.md:117-120].

**D-07 measurement (real data, 21,387 sets):**

| Variant | Raw | Gzip -6 |
|---|---|---|
| Spec names (`setNum,name,year,numParts,imgUrl`) | 2,367,295 B | 420,097 B |
| Short names (`s,n,y,p,i`) | 1,875,394 B | 403,081 B |

Short names save 17 KB gzipped (4%) while costing readability and the spec's contract. **Recommendation: keep the spec's names** (the transfer size is within the ~400 KB estimate either way, so D-07's "far above the estimate" trigger does not fire). `imgUrl` in the index is derivable (`/img/sets/{setNum}.jpg`); keep it anyway since the spec lists it and the derivation is not guaranteed.

### Reading `data/` TOML at compile time vs runtime
Embed with `include_str!("../data/color_families.toml")` for the default so the binary is self-contained for the nightly job, and give `build` an optional `--data-dir` override. Unit tests call `FamilyMap::from_str(...)` with small in-test TOML so error cases (unmapped colour, duplicate id, trans in wrong family) need no files.

## Colour Family Drafting Notes (D-01..D-04)

Real `colors.csv` has 275 colours: 229 `False`, 46 `True` for `is_trans`. Non-system ranges (Modulex 1013-1049, HO 1104-1134, Duplo 1074-1101, Fabuland, Clikits, Vintage) are tiny in usage (≤ 3,000 parts each, most < 100) and can be mapped by hue/name; the high-impact colours by `num_parts` are Black (851,333), White (528,593), Light Bluish Gray (531,202), Dark Bluish Gray (381,979), Red (326,251), Yellow (219,692), Tan (210,295), Blue (210,159), Reddish Brown (184,558), Pearl Gold (56,709), Medium Nougat (46,109), Flat Silver (23,435). [VERIFIED: colors.csv]

A heuristic classifier (transparent flag → name-based finish regex → name-based brown/tan overrides → HLS hue sectors) put 46 trans colours, 56 finish colours and about 170 others in plausible families on the first pass but mis-sorted a visible set by hand-inspection (examples: Aqua/HO Aqua → greens by hue but "light cyan", Light Violet → blues, Olive Green → yellows, Rust → browns, Modulex Black → dark grays instead of blacks). **Use it only to pre-fill the TOML; every non-obvious colour needs a human decision.** Borderline classes to put on the D-01 review list:

| Class | Colours (id name) | Proposed (rule) |
|---|---|---|
| Placeholders | -1 [Unknown], 9999 [No Color/Any Color] | No color (discretion item) |
| Skin / nougat tones | 78 Light Nougat, 1067 Dark Nougat, 92 Nougat, 84 Medium Nougat | Nougat, Medium Nougat, Dark Nougat → Browns (D-02); Light Nougat → Yellows and tans (lightness) - review |
| Tans | 19 Tan, 1080 Light Tan, 1089 Warm Tan → Yellows and tans; 28 Dark Tan → Browns (D-02) | confirm Warm Tan / Modulex Buff / HO Tan |
| Sand family | 378 Sand Green → Greens, 379 Sand Blue → Blues, 335 Sand Red → Reds, 373 Sand Purple → Purples and pinks (D-03); 137 Pearl Sand Blue → Metallic and special (finish beats hue, D-04) | |
| Finishes | Chrome*, Pearl*, Metallic*, Speckle*, Glitter (non-trans: 1143), Glow In Dark Opaque 21 / White 1000, Flat Silver 179, Flat Dark Gold 178, Copper 134, Metal 1135, Two-tone*, Modulex Foil*, Reddish Gold 1065 | Metallic and special (D-04) |
| Ambiguous finish | 79 Milky White (opaque white translucent), 1039 Modulex Clear (is_trans False), 1013 Modulex White | Whites - review |
| Greys vs whites | 151 Very Light Bluish Gray, 503 Very Light Gray | Light grays - review |
| Teal/cyan edge | 118 Aqua, 323 Light Aqua, 3 Dark Turquoise, 11 Light Turquoise, 322 Medium Azure, 321 Dark Azure, 1050 Coral | Blues vs Greens - review |
| Lilac/violet edge | 20 Light Violet, 1093 Light Lilac, 110 Violet, 1147 Blue Violet, 85 Dark Purple, 1007 Reddish Lilac | Purples and pinks vs Blues - review |
| Olive/lime edge | 326 Olive Green, 1142 Dark Olive Green, 115 Medium Lime, 27 Lime, 158 Yellowish Green, 1141 Neon Green | Greens vs Yellows - review |
| Orange/brown/red edge | 484 Dark Orange, 366 Earth Orange, 216 Rust, 1081 Rust Orange, 1136 Reddish Orange | review |

Proposed family table (slugs, sort order, swatches are [ASSUMED], discretion item; `light-grays` is spec-confirmed by the example set file): `reds`/Reds 1 `C91A09`; `oranges`/Oranges 2 `FE8A18`; `yellows-tans`/Yellows and tans 3 `F2CD37`; `greens`/Greens 4 `237841`; `blues`/Blues 5 `0055BF`; `purples-pinks`/Purples and pinks 6 `923978`; `browns`/Browns 7 `582A12`; `whites`/Whites 8 `FFFFFF`; `light-grays`/Light grays 9 `A0A5A9`; `dark-grays`/Dark grays 10 `6C6E68`; `blacks`/Blacks 11 `05131D`; `transparent`/Transparent 12 `FCFCFC`; `metallic-special`/Metallic and special 13 `AA7F2E`; `no-color`/No color 14 `8A8A8A`. The family `id` is a contract with Phase 2/3 (stored in set files), so the user should confirm the slugs with the mapping review.

## Category Order Notes (D-11)

76 categories in `part_categories.csv` (ids 1..78 with gaps). Largest by part count: Minifig Upper Body 7,886; Minifig Heads 5,431; Duplo, Quatro and Primo 5,204; Gear Parts 5,129; Stickers 4,662; Tiles 3,732; Minifig Lower Body 3,260; Minifig Headwear 2,254; Bricks 1,829. Relevant sorting-screen categories (ids): Bricks 11, Plates 14, Tiles 19, Bricks Sloped 3, Bricks Round and Cones 20, Bricks Curved 37, Bricks Wedged 6, Bricks Special 5, Plates Special 9, Tiles Special 15, Tiles Round and Curved 67, Plates Round Curved and Dishes 21, Plates Wedged 49, Windows and Doors 16, Panels 23, Technic Bricks 8, Technic Beams 51, Technic Axles 46, Technic Gears 52, Technic Connectors 12, Technic Pins 53, Wheels and Tyres 29, Minifig categories 13, 27, 59-61, 65, 70-73. [VERIFIED: part_categories.csv + parts.csv]. Suggested curated head: Bricks, Plates, Tiles, Bricks Sloped, Bricks Round and Cones, Bricks Curved, Bricks Wedged, Plates Round Curved and Dishes, Plates Wedged, Tiles Round and Curved, Bricks Special, Plates Special, Tiles Special, Panels, Windows and Doors, then Technic* (Technic Bricks, Beams, Axles, Pins, Gears, Connectors, Bushes, Panels, Special), Wheels and Tyres, then everything else alphabetically, minifig categories after the structural ones. Store ids (not names) in `category_order.toml` with a comment per id; unknown ids in the file are ignored with a warning; unlisted categories sort alphabetically after the curated ones (not an error, D-11).

## Golden Fixture Candidates (D-14)

All from the real 2026-11-28 dump. Slice rule: keep **full** `colors.csv` (13 KB) and `part_categories.csv` (1.6 KB) so the real `color_families.toml` and category list are exercised; slice `sets`, `inventories`, `inventory_*`, `parts`, `elements` to the transitive closure of the chosen sets (all versions of each set inventory, fig inventories, sub-set inventories).

| Set | Why (verified properties) | Size after expansion |
|---|---|---|
| `4535-1` (2002) | **One set covers every rule:** 2 versions (v1 has 144 rows, v2 has 11 rows, so picking the wrong one is obvious), 5 minifigs, 5 sub-sets, 6 spare rows, 36 merged `(part,color)` keys, 67 keys with several element IDs, 7 with no element, 6 transparent colours, 1 finish colour | 167 distinct part rows |
| `9788325348397-1` (2021 book) | **Version ordering trap:** versions 1..12 where the highest version (12) sits on a *lower* inventory id than version 11 and `"9" > "12"` lexicographically; tiny (5 rows) | 5 rows |
| `65415-1` (2004) | Own inventory empty: **all parts arrive via 2 sub-sets**; 3 spare keys, 8 merged keys, 2 transparent, 1 finish colour | 18 rows |
| (negative, not golden-listed) a set with 0 non-spare parts (e.g. any of the 1,163 `num_parts=0` entries whose expansion is empty, or one with only spares) and a `fig-*` inventory | proves D-05/D-06: no set file, not in index | — |

Alternates if a smaller second set is wanted: `8389-1` (16 rows; 2 minifigs, 1 spare, 3 merged, 8 multi-element, 1 null element, 1 transparent, 1 finish; single version), `76081-1` (only version 2 exists). Record these reasons in `tests/fixtures/README.md` (D-14). The executor should confirm each property on the sliced fixture (prototype scripts used `sets/inventories/inventory_*` joins as above; a 20-line Python or Rust slicing script committed under `tests/fixtures/` is fine, but run it from outside the dump folder). Unit tests should use small in-memory tables for the cases the fixtures cannot isolate (e.g. cycle detection, overflow, a trans colour mapped to the wrong family).

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Rebrickable bulk downloads only via the Downloads page | Individual `.csv.gz` also directly at `cdn.rebrickable.com/media/downloads/<name>.csv.gz` (plus `all_downloads.tar.gz` / `.zip`) | n/a (observed) | `fetch` can request 9 files, 17 MB total |
| Dump contains `parts.img_url` (older schema) | No `img_url` in `parts.csv`; images only per `(part,color)` in `inventory_parts` | observed in current dump | Image map built from `inventory_parts` |
| Plain `ureq` 2 blocking API | `ureq` 3.x (`.call()?.body_mut()`, `Body::into_reader`) | 3.0 | Use v3 API only |
| `toml` 0.x | `toml` 1.x (`toml::from_str`) | 1.0 | Same serde API |

**Deprecated/outdated:** the spec's guessed column `hex` (real: `rgb`); the ~100 MB unpacked estimate (real: ~148 MB for the 9 files).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Family slugs (`yellows-tans`, `purples-pinks`, `metallic-special`, `no-color`, ...), sort order 1-14 and swatch hexes proposed in the colour notes | Colour Family Drafting | Contract values stored in every set file; change = data-version bump. User should confirm during the D-01 review |
| A2 | `is_trans = true` colours auto-map to Transparent without needing a TOML entry; a trans colour listed elsewhere is an error | Code Examples | If the user wants every colour explicit, new Trans- colours would fail the nightly run instead of passing |
| A3 | Spare rows found inside sub-set inventories are folded into the parent's `spares` multiplied by the sub-set quantity | Pattern 2 | Spec silent; not testable against `num_parts`. Impacts only the spares list |
| A4 | Dangling inventory reference (set/fig without inventory) is a hard error naming the set; a non-numeric element ID is skipped with a warning | Pattern 2, Pitfall 5 | None occur today. A hard error blocks a nightly publish on one bad row (old data stays live), which fits the "fail loudly" philosophy |
| A5 | Hand-rolled CLI parser, `thiserror`, `ureq` choices | Standard Stack | Style only; reversible |
| A6 | `sizeKey` = product of up to 3 parsed dimensions rounded to 2 decimals, emitted as a JSON number | Pattern 5 | Contract field read by Phase 3 sorting; only ordering matters, not magnitude |
| A7 | Terms facts come from a Wayback snapshot of 2026-10-29, not the live page (Cloudflare 403) | Rebrickable Data Terms | Terms could have changed since; re-check when the user can open the page |
| A8 | `dataVersion` taken from the newest `Last-Modified` header (fallback: UTC date of fetch) | Pitfall 11 | Spec says "date of the dumps"; if Rebrickable stops sending the header the fallback is the fetch date (off by <= 1 day) |
| A9 | Hand-rolled civil-from-days date conversion is correct for 2026+ | Don't Hand-Roll | Wrong `generatedAt`; covered by a unit test on fixed dates |
| A10 | Rebrickable permits same-origin proxying/caching of `cdn.rebrickable.com` images | Rebrickable Data Terms | Unverified; decides DEPL-03 (Phase 4). Not a Phase 1 blocker |
| A11 | 451 MB raw output is acceptable for the Phase 4 data image | Pitfall 10 | May force pre-compression or a subset; detectable only after Phase 4 design |

## Open Questions

1. **May `/img/` proxy or hotlink Rebrickable's CDN?**
   - Known: ToS page unreachable; downloads page says element images/photos are not bulk-downloadable; per-colour LDraw render ZIPs are; CDN images are cacheable for a year with no CORS header.
   - Unclear: explicit proxying/caching permission.
   - Recommendation: Phase 1 only rewrites URLs. Before Phase 4, the user should read `https://rebrickable.com/terms/` in a browser (or ask on the Rebrickable forum) and record the answer; if proxying is disallowed the fallback is the LDraw render ZIPs, which do **not** match the 1.46M element-photo URLs in the data, so the fallback would also change `imgUrl` content. Raise this at the start of Phase 4 planning.
2. **Placeholder colours (-1, 9999) and the "Light Nougat" style borderlines:** need the user's D-01 review; proposal above.
3. **`index.json` `imgUrl` redundancy and 451 MB output:** acceptable now, revisit in Phase 4 once the packaging flow is chosen.
4. **Install Rust?** `cargo`/`rustc`/`rustup` are absent here. Execution cannot start without the toolchain; the plan needs an explicit first task (`checkpoint:human-action` or a user-approved `rustup` install) rather than assuming it.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Rust toolchain (`rustc`, `cargo`, `clippy`, `rustfmt`) | everything in this phase | **No** (`cargo`, `rustc`, `rustup` not found; no `~/.cargo`) | stable is 1.100.1 | none; install via `curl https://sh.rustup.rs` (reachable: HTTP 200) with the `minimal` profile + `clippy rustfmt` components |
| C compiler (`gcc`) | `ring` (via `ureq` rustls) | Yes | gcc 11.4.0 | switch `ureq` to `native-tls` or shell out to `curl` |
| Network to `cdn.rebrickable.com` | `fetch`, D-13/D-15 | Yes (all 12 files returned 200) | — | pre-downloaded dumps already unpacked (scratchpad copy, not durable) |
| `curl`, `git`, `node` | helper scripts, GSD tools | Yes | — | — |
| Python 3.10 | optional prototyping/slicing scripts | Yes | 3.10.12 | write slicer in Rust |
| Disk space for dumps | D-13 | Not measured; needs about 17 MB download, 148 MB unpacked, 451 MB output | — | — |

**Missing dependencies with no fallback:** the Rust toolchain: first plan task.

The dumps downloaded for this research live in the session scratchpad (`.../scratchpad/csv`) and will not persist; the executor must run `pipeline fetch` (or `curl`) itself into the gitignored `/dumps/` folder.

## Validation Architecture

(`workflow.nyquist_validation` is `false` in `.planning/config.json`, but the orchestrator asked for this section.)

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Rust built-in test harness (`cargo test`); unit tests in `#[cfg(test)] mod tests` per module, integration/golden tests in `server/pipeline/tests/` |
| Config file | none needed; `server/Cargo.toml` workspace + `server/rust-toolchain.toml` (Wave 0) |
| Quick run command | `cd server && cargo test -p rummage-pipeline --lib` |
| Full suite command | `cd server && cargo test --workspace` |
| Lint gates | `cd server && cargo fmt --all -- --check` and `cargo clippy --workspace --all-targets -- -D warnings` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PIPE-01 | all 9 files read; missing column names file+column; missing file named | unit | `cargo test -p rummage-pipeline csvio` | Wave 0 |
| PIPE-02 | highest numeric version (1,2,9,10,11,12 → 12); version-only-2 set | unit | `cargo test -p rummage-pipeline inventory::tests::version` | Wave 0 |
| PIPE-03 | minifig + nested sub-set expansion with multiplication (3 × 2 × 2 = 12); cycle error; dangling reference error | unit | `cargo test -p rummage-pipeline inventory::tests::expand` | Wave 0 |
| PIPE-04 | duplicate merge sums; spare kept apart even when same key is also non-spare | unit | `cargo test -p rummage-pipeline inventory::tests::merge` | Wave 0 |
| PIPE-05 | highest numeric element id (`"9"` vs `"12"`), null when none | unit | `cargo test -p rummage-pipeline inventory::tests::element` | Wave 0 |
| PIPE-06 | real `color_families.toml` covers every colour in fixture `colors.csv` (full real file); unmapped colour fails and is named; trans rule; duplicate id; 14 families with unique sort order | unit | `cargo test -p rummage-pipeline families` | Wave 0 |
| PIPE-07 | image rewrite (incl. empty, foreign host); set/index/meta/families/categories shapes; index year-desc order; D-05 empty sets unlisted; `fig-*` unlisted; sizeKey parser cases | unit + golden | `cargo test -p rummage-pipeline imgurl sizekey output` | Wave 0 |
| PIPE-08 | failed build leaves previous output byte-identical; success replaces it; stale tmp cleaned; rollback when step 2 fails | unit (tempdir) | `cargo test -p rummage-pipeline swap` | Wave 0 |
| PIPE-09 | 2-3 fixture sets build to expected tree | golden | `cargo test -p rummage-pipeline --test golden` | Wave 0 |

### Sampling Rate
- **Per task commit:** `cargo test -p rummage-pipeline --lib` (target under 30 s) plus `cargo fmt --all -- --check`.
- **Per wave merge:** `cargo test --workspace` and `cargo clippy --workspace --all-targets -- -D warnings`.
- **Phase gate:** full suite green, then the D-15 real-data run (`cargo run --release -p rummage-pipeline -- fetch --dir dumps` then `-- build --input dumps --output out/v1`), reported not committed.

### Wave 0 Gaps
- [ ] Install Rust toolchain (rustup, stable, clippy + rustfmt): none present.
- [ ] `server/Cargo.toml` workspace, `server/pipeline/Cargo.toml`, `rust-toolchain.toml`.
- [ ] `server/pipeline/tests/golden.rs` harness + `tests/fixtures/csv` + `tests/fixtures/expected` (generated once with `UPDATE_GOLDEN=1`, then reviewed by hand against the rules).
- [ ] Add `/dumps/` to `.gitignore`.

## Security Domain

`security_enforcement` is `false` in config; omitted as a formal ASVS section. Relevant hygiene already captured: set numbers become filenames, so validate them against `^[A-Za-z0-9][A-Za-z0-9.-]*$` (path traversal from a poisoned dump); `fetch` only talks to the single host `cdn.rebrickable.com` over HTTPS and writes only inside the target folder with a fixed file-name list; no secrets are involved.

## Sources

### Primary (HIGH confidence)
- Real dumps downloaded 2026-11-28 from `https://cdn.rebrickable.com/media/downloads/*.csv.gz` (headers, row counts, all distribution statistics, fixture candidates, output sizes via a Python prototype).
- `https://crates.io/api/v1/crates/{csv,serde,serde_json,toml,flate2,ureq,clap,anyhow,thiserror,tempfile}` (versions, MSRV, features).
- `https://static.rust-lang.org/dist/channel-rust-stable.toml` (stable 1.100.1).
- `https://docs.rs/csv/latest/csv/struct.ReaderBuilder.html` (defaults: delimiter, quote, flexible off, terminator accepts `\r`, `\n`, `\r\n`).
- `https://docs.rs/ureq/latest/ureq/struct.Body.html` (10 MB default limit for `read_to_*`, readers unlimited).
- `/home/reset/Coding/rummage/PROJECT.md` lines 52-150 (spec), `.planning/phases/01-pipeline-mvp/01-CONTEXT.md`, `.planning/REQUIREMENTS.md`.
- Local experiment: `mv -T` of a directory onto a non-empty directory fails with "Directory not empty"; onto an empty one succeeds.

### Secondary (MEDIUM confidence)
- `https://web.archive.org/web/20261029125803/https://rebrickable.com/downloads/` (licence/attribution sentence, once-a-day rule, file list; snapshot, live page blocked).
- `https://rebrickable.com/api/v3/docs/` (live: use CSVs for bulk; terms page referenced).

### Tertiary (LOW confidence)
- None used for recommendations. The Rebrickable ToS page itself could not be read (HTTP 403 via every route).

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH, versions read from the registry, packages cleared by the legitimacy seam, API behaviours from docs.rs.
- Architecture / data rules: HIGH, prototyped against the full real dumps with an oracle (`sets.num_parts`).
- Pitfalls: HIGH for data pitfalls (measured), MEDIUM for `ureq`/`Last-Modified` header-API details (not exercised; no Rust toolchain here).
- Rebrickable image terms: LOW/unverified (flagged as open question).

**Research date:** 2026-11-28
**Valid until:** 2026-12-28 for crate versions; the data statistics are a snapshot (Rebrickable updates daily; re-run the D-15 check at execution time and do not hard-code row counts in tests).
