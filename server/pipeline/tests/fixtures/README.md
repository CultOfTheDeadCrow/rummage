# Golden fixture for the data pipeline (D-14)

`csv/` is a small slice of the real Rebrickable dumps of **2026-11-28**
(`csv/DATA_VERSION`). Every test in the pipeline that needs realistic data uses
it, and Phase 2 loads this fixture and the output built from it. The raw dumps
(about 148 MB) are never committed; they live in the gitignored `dumps/` folder
of the main checkout. The slice is about 70 KB.

Why a slice of real data and not hand-written rows: the inventory rules (version
order, nesting, spares, element IDs) only show up in the awkward shapes the real
data has.

## The chosen sets

| Set | Why it was chosen | Measured facts (latest version, expanded) |
|---|---|---|
| `4535-1` LEGO Express Deluxe (2002) | One set that covers almost every rule. Two versions: v1 has 144 own rows and v2 only 11, so picking the wrong version is obvious. Its latest inventory (v2) is made of 5 sub-sets, and `4186875-1` carries 5 minifigs. Also has spare rows that share keys with non-spare rows, 36 part-and-colour keys fed by two or more rows, 67 keys with several element IDs, 7 keys with no element ID, 6 transparent colours and 1 finish colour. | latest version 2 (inventory 87431); own non-spare 34; expanded non-spare 770; spare 10; 167 distinct parts; 6 distinct spares; listed |
| `9788325348397-1` Harry Potter: Time to Play! (2025 book) | The version-ordering trap. It has versions 1 to 12, and version 12 sits on a lower inventory id (369259) than version 11 (369260). Versions sort as text as `9 > 12`. Picking by id or by text gives the wrong inventory. Also has one minifig inventory in the latest version. | latest version 12 (inventory 369259); own non-spare 4; expanded non-spare 8; spare 1; 8 distinct parts; 1 distinct spare; listed |
| `65415-1` Bionicle Value Pack (2004) | Its own inventory is empty: all its parts arrive through 2 sub-sets (`8608-1`, `8611-1`). Tests that parts reached through sub-sets are counted and that the set is still listed. Also has 8 merged keys, 3 spare keys that also exist as non-spare, 2 transparent colours and finish colours. | latest version 1 (inventory 178584); own non-spare 0; expanded non-spare 54; spare 3; 18 distinct parts; 3 distinct spares; listed |
| `022-2` Doll Furniture (1965) | Added: an empty inventory. A set with no parts after expansion is not listed (D-05) and gets no set file. | version 1; every total 0; **not listed** |
| `1403-1` Racing Leopard (2001) | Added: 3 non-spare rows, of which `31363c02pr0003` in colour 0 has no image URL anywhere in the dumps. The pipeline must write `imgUrl: null` for it and not an `/img/` fragment (Pitfall 4). | version 1; expanded non-spare 3; 3 distinct parts; listed |

`fixture_facts.json` holds the same numbers for every set in the slice, plus
`rulesCovered`, a map of the 15 inventory rules to true. They are computed by
`slice_fixtures.py` with an expansion written separately in Python, so a bug in
the Rust expansion cannot hide itself. The Rust tests compare the pipeline
output with this file.

## The rest of the closure

The slice holds everything the chosen sets reach, every version of each
inventory included:

- Sub-sets of `4535-1`: `4186868-1` (Large Train Engine with Tender), `4186870-1`
  (Open Freight Wagon), `4186872-1` (Passenger Wagon), `4186874-1` (Caboose),
  `4186875-1` (9V Platform and Mini-Figures). They are sets in their own right,
  so they are in `sets.csv`, in `fixture_facts.json` and listed.
- Sub-sets of `65415-1`: `8608-1` (Vhisola) and `8611-1` (Orkahm), same.
- 16 `fig-*` minifigs, reached through `inventory_minifigs.csv`. Their
  inventories are in the slice. Figs are not in `sets.csv` and are never listed
  (D-06).

Rule by rule, the fixture covers: several versions, a version that sorts wrongly
as text, minifigs, sub-sets, all parts through sub-sets, duplicate rows merged,
spares, a part that is both spare and non-spare, several element IDs for one
part and colour, a part and colour with no element ID, a transparent colour, a
finish colour (Chrome, Pearl, Metallic, Speckle, Glitter, Glow, Flat Silver,
Copper), an empty set, a minifig inventory and a part with no image anywhere.

## colors.csv and part_categories.csv

These two are **full real files**, not slices, so the real colour-family mapping
and the full category list are exercised. `part_categories.csv` is in `csv/`
already, and so is `colors.csv` (a byte-for-byte copy of the 2026-11-28 dump,
275 colours). Neither is written by the slicer.

## Regenerating

Run from the repository root, with the dumps given as an argument and never from
inside the dumps folder. The script uses only the Python standard library and
writes only to `--out` and `--facts`:

```
D="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/dumps"
python3 -I server/pipeline/tests/fixtures/slice_fixtures.py \
  --dumps "$D" --out server/pipeline/tests/fixtures/csv \
  --facts server/pipeline/tests/fixtures/fixture_facts.json
```

Options: `--sets` (comma-separated set numbers; default is the five above) and
`--subset-spares fold|drop` (default `fold`: spare rows found inside minifigs and
sub-sets are folded into the parent's spares, multiplied; `drop` ignores them).
The output is deterministic, so a second run changes nothing. The script exits 1
and names any rule that the chosen sets no longer cover; in that case swap in one
of the alternates from the research (`8389-1`, `76081-1`) or another small set
with the missing property, and record the change here.

The fixture was cut from the dumps downloaded on 2026-11-28 and no alternate set
was needed. Fetching the dumps again later gives a newer slice; regenerate only
on purpose, because the numbers above and in `fixture_facts.json` change with it.
