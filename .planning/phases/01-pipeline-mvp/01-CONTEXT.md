# Phase 1: Pipeline MVP - Context

**Gathered:** 2026-11-28
**Status:** Ready for planning

<domain>
## Phase Boundary

A Rust CLI in `/server/pipeline` (part of the `/server` Cargo workspace) that turns the Rebrickable CSV dumps into the static JSON every later phase reads: `meta.json`, `families.json`, `categories.json`, `sets/index.json` and one `sets/{setNum}.json` per set, written atomically, with unit and golden-file tests. Requirements PIPE-01 to PIPE-09.

The inventory rules, the 14 colour families, the output files, the set-file shape and the test list are already fixed in the root spec (`PROJECT.md` Part 1). This context adds only what the spec left open. Serving, the nightly job and deployment belong to Phase 4. Search UI belongs to Phase 2.

</domain>

<decisions>
## Implementation Decisions

### Colour family mapping (`/server/pipeline/data/color_families.toml`)
- **D-01:** Claude drafts the full mapping for every colour in the real `colors.csv`, from colour names and hex values. Borderline colours are listed separately (in the plan's summary or a short review list next to the TOML) for the user to confirm before the mapping counts as done. The pipeline still fails loudly on any unmapped colour (spec).
- **D-02:** Tans go by lightness. Tan → "Yellows and tans"; Dark Tan, Nougat and Medium Nougat → "Browns". Apply the same rule to similar tan or nougat shades.
- **D-03:** Muted "sand" colours go by hue. Sand Green → Greens, Sand Blue → Blues, and likewise for other sand or muted tones, rather than putting them with the greys.
- **D-04:** Finish beats hue for "Metallic and special". Chrome, pearl, metallic, glitter, speckle and glow-in-the-dark colours go there whatever their hue. The precedence is: transparent (`is_trans = true`) → Transparent first, then finish → Metallic and special, then hue or lightness.

### Which sets are listed (`sets/index.json`)
- **D-05:** Only buildable sets: entries with at least 1 part after minifig and sub-set expansion (spares don't count). This drops books, gear, keychains and empty entries. Set files are only written for listed sets.
- **D-06:** Single minifigs (`fig-*`) are not listed as sets. Their parts only count inside the sets they come in.
- **D-07:** `index.json` stays one file (roughly 1.5–2 MB raw, about 400 KB gzipped, to be measured). Keep field names short and rely on gzip. If the measured size is far above this estimate, flag it and don't split silently.
- **D-08 (Phase 2 note):** Search matches the set number or a name substring, case- and accent-insensitive, with no fuzzy matching. The index needs no extra search fields for this.

### Part fields in set files (extends the spec's set-file shape)
- **D-09:** Each part in `sets/{setNum}.json` (and in `spares`) gets an inline `name` (the part name from `parts.csv`, e.g. "Plate 1 x 2"). There is no shared parts file, so each set file stays self-contained for offline use. — **Reversibility:** costly — the set-file shape is a contract read by the Phase 2 app, its local database and the cached files on devices; changing it later means a data-version bump and a refresh path.
- **D-10:** The pipeline derives a numeric size key per part (e.g. `sizeKey`) by parsing dimensions from the part name: "Plate 2 x 4" → 8 studs, "Brick 1 x 2 x 3" → a volume. Parts whose name has no parseable dimensions get no key (null) and sort by name after the sized ones. Unit-test the parser with representative names.
- **D-11:** Categories have a curated order. A hand-kept file (e.g. `/server/pipeline/data/category_order.toml`) lists common categories first (Bricks, Plates, Tiles, Slopes, Technic and so on). All others follow alphabetically. `categories.json` gets a `sortOrder` per category so the app can sort within a pile by category order, then `sizeKey`, then name. Unlike colours, a category missing from the list is not an error.

### Data source, fixtures and checks
- **D-12:** Two commands. `pipeline fetch` downloads and unpacks the Rebrickable `.csv.gz` dumps into a folder. `pipeline build` reads a folder of CSVs and writes the output. Tests and offline development use `build` only. The Phase 4 nightly job runs both.
- **D-13:** Claude may download the real dumps (about 100 MB) during research, planning or execution into a gitignored folder, to check the real CSV headers (the spec's column names are from memory) and pick fixtures. Only the small fixture slice is committed.
- **D-14:** Claude picks the 2–3 golden-fixture sets from the real data so that together they cover every rule: several inventory versions, minifigs, sub-sets, duplicate rows, spares, multiple element IDs or a null one, and a transparent or metallic colour. The fixture CSVs are sliced down to just what those sets need. Record why each set was chosen. These fixtures and their output are also what Phase 2 loads.
- **D-15:** The phase ends with one full run on the real dumps as a check, not committed. Report the number of listed sets, the total output size, the size of `index.json`, the largest set file, the runtime, and any unmapped colours or missing columns found.

### Claude's Discretion
- How to handle "No color", "[Unknown]" and similar placeholder colours. Map them to the "No color" family unless the real data suggests otherwise, and list them for review with D-01.
- The representative swatch hex and sort order for each family.
- The exact name of the size-key field, the parsing rules for unusual names (for example "Brick 1 x 2 x 1 2/3" or "Tile Round 2 x 2"), and the contents of the initial curated category list.
- The crate layout inside `/server/pipeline`, the CSV and JSON libraries, and the error-message format (it must name the file, the column or colour, and the problem).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Specification
- `PROJECT.md` (repo root), "Part 1: Data pipeline": input files, inventory rules, colour families and mapping rules, output files, set-file JSON shape, atomic writes, test list. It is the source of truth, and D-09/D-10/D-11 above extend the set-file and categories shape.
- `PROJECT.md`, "Repository layout": the location of `/server/pipeline` inside the `/server` Cargo workspace.
- `PROJECT.md`, "Constraints and conventions": `cargo clippy` + `rustfmt`, data licence and attribution.

### Planning
- `.planning/REQUIREMENTS.md`: PIPE-01 to PIPE-09.
- `.planning/ROADMAP.md`, "Phase 1: Pipeline MVP": success criteria and notes (check the real CSV headers; check Rebrickable's current data terms).
- `.planning/PROJECT.md`: project summary, core value and constraints.

### External
- Rebrickable downloads page, https://rebrickable.com/downloads/: dump file names and URLs. Check the current terms and attribution requirements there.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- None. The repo is greenfield: only the spec, `docs/design/` and the planning files exist.

### Established Patterns
- None in code yet. Conventions come from the spec: a Cargo workspace under `/server`, clippy + rustfmt, and CI running lint and tests (CI itself arrives in Phase 4).

### Integration Points
- Output in `/out/v1/` (gitignored) is served later under `/data/v1/` (Phase 4) and loaded by the app (Phase 2, from fixture output first).
- `color_families.toml` and the category order file live in `/server/pipeline/data/` and are committed.

</code_context>

<specifics>
## Specific Ideas

- Colour rule precedence: transparent → finish (metallic/special) → hue/lightness, with tans split by lightness and sand colours by hue.
- Sorting within a pile (used in Phase 3): curated category order, then parsed size, then name.
- The full real-data run doubles as an early warning for file sizes. The app loads `index.json` when you open "Add set", and each set file when a set is added.

</specifics>

<deferred>
## Deferred Ideas

- Fuzzy or typo-tolerant search: considered and rejected for now, since substring matching is enough. Phase 2 owns search.
- Splitting `index.json` into shards: only if the measured size turns out far too large (D-07).
- Making single minifigs addable as sets: rejected for now (D-06). It could become a later feature.

</deferred>

---

*Phase: 01-pipeline-mvp*
*Context gathered: 2026-11-28*
