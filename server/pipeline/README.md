# Rummage data pipeline

Turns the Rebrickable CSV dumps into the static JSON the app reads. The output
is written to `/out/v1` and is served later under `/data/v1`.

## Build

Run from the repository root:

```
cargo run --manifest-path server/Cargo.toml -p rummage-pipeline -- build \
  --input <dir> --output <dir> [--data-dir <dir>] [--data-version <YYYY-MM-DD>]
```

| Flag | Meaning |
|---|---|
| `--input <dir>` | Folder holding the Rebrickable CSV files. Required. |
| `--output <dir>` | Folder to write, for example `out/v1`. Required. |
| `--data-dir <dir>` | Folder with `category_order.toml` and `color_families.toml` to use instead of the built-in ones. |
| `--data-version <YYYY-MM-DD>` | The date of the dumps. Overrides the `DATA_VERSION` file. |
| `-h`, `--help` | Show the usage text. |

The data version is `--data-version`, else the contents of a `DATA_VERSION`
file in the input folder (just the date, surrounding whitespace ignored). It must be a `YYYY-MM-DD` date. With neither, the
build fails before writing anything.

Exit codes: 0 on success, 1 when the pipeline fails (the message on stderr names
the file and the column or problem), 2 for a usage error.

## Fetch

Downloads the nine Rebrickable dumps (`sets`, `inventories`, `inventory_parts`,
`inventory_minifigs`, `inventory_sets`, `parts`, `part_categories`, `colors`,
`elements`) from the Rebrickable CDN, unpacks them to `<dir>/<name>.csv` and
writes `<dir>/DATA_VERSION` (the newest `Last-Modified` date, as YYYY-MM-DD):

```
cargo run --manifest-path server/Cargo.toml -p rummage-pipeline -- fetch \
  --dir <dir> [--force]
```

From the repository root, the canonical folder is `dumps/` in the main checkout.
It is gitignored and never committed. From a worktree, find the main checkout
with `git rev-parse --git-common-dir`, so every worktree shares one download:

```
D="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/dumps"
```

Rebrickable's terms say: "You may automate downloading these archives at most
once a day." So `fetch` skips the download when all nine files and `DATA_VERSION`
are less than 24 hours old, prints `skipping download (use --force to download
again)` and makes no request. `--force` downloads again. Only the nine fixed
CDN file URLs are requested, over HTTPS; no rebrickable.com web page is ever
fetched.

Everything is downloaded into a sibling folder `.dumps.tmp-<pid>` and swapped in
only when all nine files and `DATA_VERSION` are complete. A failed fetch (network
error, cut-off or corrupt gzip file) leaves the old dumps untouched.

The Phase 4 nightly job runs `fetch`, then `build`. `fetch` is part of the
`pipeline` binary only; the library and `build` never touch the network, and
every test runs offline.

## Output

Written so far, minified, with no trailing newline:

- `meta.json`: `{"dataVersion", "generatedAt"}`
- `categories.json`: every part category as `{"id", "name", "sortOrder"}`. The
  curated list in `data/category_order.toml` comes first, then the rest
  alphabetically. A category missing from the list is not an error, and a listed
  id missing from the CSV only prints a warning.
- `families.json`: the 14 colour families as `{"id", "name", "swatchHex",
  "sortOrder"}`, in sortOrder. Every colour in `colors.csv` must be listed in
  `data/color_families.toml`, except colours with `is_trans = True`, which are
  Transparent automatically. An unmapped colour fails the run and the message
  lists all of them. A listed id missing from the CSV only prints a warning. The
  placements and the reasoning are in `data/color_families.review.md`.

Later plans in this phase add the set index and the set files.

## Safe writes

Everything is validated before anything is written. The output goes into a
sibling folder `.v1.tmp-<pid>` and is swapped in by renaming: the old output
moves to `.v1.old`, the new folder takes its place, and `.v1.old` is removed. A
failed run leaves the previous output untouched and no leftovers. If a run is
killed between the two renames, the next run puts `.v1.old` back before it
builds. The output folder is briefly absent between the two renames, and two
builds into the same folder at once are not supported.

## Development

Run from `server/`:

```
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

CI (`.github/workflows/ci.yml`) runs the same three commands on every push. Raw
dumps are kept in `/dumps/`, which is never committed.

## Data source

Data: Rebrickable (https://rebrickable.com/downloads/), free for personal and
commercial use with acknowledgement of Rebrickable as the source; downloads may
be automated at most once a day.
