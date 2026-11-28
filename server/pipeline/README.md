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

The output folder is deleted and replaced on every run, so the build refuses to
start when `--output` is the input folder or sits inside or around it. It also
refuses to replace a non-empty `--output` folder that holds anything other than
what a build writes (`categories.json`, `families.json`, `meta.json` and a
`sets/` folder of `.json` files). An absent or empty folder is fine.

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

Each unpacked file is also checked before the swap: it must be at least a
minimum size (about a tenth of the real size), carry every column `build` reads,
have a data row and stay under 1 GiB. A response that fails any of these (an empty
or error-page download, say) is an error and the old dumps are kept. A zero-byte
file in `<dir>` never counts as fresh for the once-a-day guard.

`fetch` replaces `<dir>` as a whole, so it refuses a non-empty `<dir>` that holds
anything other than the nine `.csv` files and `DATA_VERSION`. An absent or empty
folder is fine.

The Phase 4 nightly job runs `fetch`, then `build`. `fetch` is part of the
`pipeline` binary only; the library and `build` never touch the network, and
every test runs offline.

## Output contract (/out/v1)

Every file is minified JSON with no trailing newline. The files are written to
`/out/v1` and served under `/data/v1`. `tests/fixtures/expected/` holds the
same tree for the fixture and is the data Phase 2 loads. Key order below is the
order in the files.

### `meta.json`

`{"dataVersion", "generatedAt"}`: the date of the dumps (`YYYY-MM-DD`) and the
build time (RFC 3339, UTC).

### `families.json`

The 14 colour families, in sortOrder: `{"id", "name", "swatchHex",
"sortOrder"}`. Every colour in `colors.csv` must be listed in
`data/color_families.toml`, except colours with `is_trans = True`, which are
Transparent automatically. An unmapped colour fails the run and the message
lists all of them. A listed id missing from the CSV only prints a warning. The
placements and the reasoning are in `data/color_families.review.md`.

### `categories.json`

Every part category: `{"id", "name", "sortOrder"}`. The curated list in
`data/category_order.toml` comes first (sortOrder 1, 2, 3, ...), then the rest
alphabetically. A category missing from the list is not an error, and a listed
id missing from the CSV only prints a warning.

### `sets/index.json`

One entry per listed set: `{"setNum", "name", "year", "numParts", "imgUrl"}`,
sorted by year descending, then `setNum`. `numParts` is the expanded
non-spare total (minifigs and sub-sets included), not `sets.csv`'s own
`num_parts`. A set is listed only when it has at least one non-spare part; sets
without an inventory, with an empty one or with only spares are left out. No
`fig-*` entry exists. `imgUrl` is nullable.

### `sets/{setNum}.json`

`{"setNum", "name", "year", "imgUrl", "dataVersion", "parts", "spares"}`. `imgUrl`
is nullable. `parts` and `spares` are lists of part rows sorted by `partNum`
(byte order), then `colorId`. A part and colour that is both a part and a spare
appears in both lists. Each row has these keys, in this order:

| Key | Type | Notes |
|---|---|---|
| `partNum` | string | |
| `name` | string | The part name, copied in so the app needs no parts table (extends the spec, D-09). |
| `colorId` | number | |
| `colorName` | string | |
| `colorHex` | string | Six upper-case hex digits, no `#`. |
| `isTrans` | boolean | |
| `familyId` | string | An id from `families.json`. |
| `categoryId` | number | An id from `categories.json`. |
| `elementId` | string or null | The highest numeric element id for the part and colour; null when there is none. |
| `sizeKey` | number or null | See below. Null when the name has no parseable dimensions. |
| `quantity` | number | Always at least 1. |
| `imgUrl` | string or null | Starts with `/img/` (same-origin path), or null when the part and colour has no image. |

Inventory rules: each set uses its numerically highest inventory version;
minifigs and sub-sets expand recursively with quantities multiplied at every
level; equal part and colour rows merge; spare rows stay in `spares`, including
spares found inside minifigs and sub-sets (multiplied). A minifig or sub-set
without an inventory, an unknown part, colour or category, and an image host
other than Rebrickable's CDN fail the run.

### `sizeKey`

The product of the first run of up to three dimensions in the part name, rounded
to two decimals (extends the spec, D-10). Phase 3 sorts a category's tiles by
`sizeKey`, then by name; names with a null `sizeKey` sort after the sized
parts, by name.

- `Plate 2 x 4` is 8, `Brick 1 x 2 x 3` is 6, `Brick 1 X 1 with ... Print` is 1.
- A mixed number or fraction counts: `Brick Curved 1 x 4 x 1 1/3 No Studs` is
  5.33, `Brick 2 x 2 x 2/3` is 2.67; decimals work too: `17.5 x 14.5` is 253.75.
- Only the first three dimensions count: `Plane, Bottom 18 x 16 x 1 x 1 1/3` is 288.
- A number not followed by `x` is skipped: `Slope 45 2 x 2 Double` is 4.
- A number with letters glued on (`14mm`) is not a number, so
  `Wheel 14mm D. x 9.9mm ...` and names like `Minifig Head` give null.

Only the ordering matters, not the magnitude.

## Golden tests

`cargo test --manifest-path server/Cargo.toml -p rummage-pipeline --test golden`
builds the committed fixture (`tests/fixtures/csv`: golden sets `4535-1`,
`9788325348397-1` and `65415-1` with their sub-sets, plus `022-2` and `1403-1`)
and compares every output file byte for byte with `tests/fixtures/expected/`.
It fails on a differing byte, an extra file or a missing file, and prints the
path and the first differing offset. It also fails when the expected tree is
missing or holds no set file, so it can never pass vacuously.

Two more tests prove two consecutive builds are identical, and that reversing
the data rows of every fixture CSV gives the same output (input row order never
changes the output).

After an intended change to the output, regenerate the expected tree and review
the diff by hand before committing it:

```
UPDATE_GOLDEN=1 cargo test --manifest-path server/Cargo.toml -p rummage-pipeline --test golden
git diff server/pipeline/tests/fixtures/expected
```

CI never sets `UPDATE_GOLDEN`, so it cannot rewrite the tree. Every test that
writes files uses its own temporary folder; only the `UPDATE_GOLDEN` path writes
into the repository.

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
