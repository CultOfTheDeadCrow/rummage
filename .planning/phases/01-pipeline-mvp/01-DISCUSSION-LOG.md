# Phase 1: Pipeline MVP - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-28
**Phase:** 1-Pipeline MVP
**Areas discussed:** Colour family mapping, Which sets are listed, Missing part fields, Data source and test sets

---

## Colour family mapping

| Question | Options | Selected |
|---|---|---|
| Who drafts `color_families.toml`? | Claude drafts, I review / Claude decides fully / I write it | Claude drafts, I review |
| Where do tans go? | By lightness / All tans together / You decide | By lightness |
| Where do sand colours go? | By hue / With the greys / You decide | By hue |
| What counts as Metallic and special? | Finish first / Hue first / You decide | Finish first |

---

## Which sets are listed

| Question | Options | Selected |
|---|---|---|
| Which entries go in the search index? | Buildable sets only / Everything / Buildable, minus categories | Buildable sets only |
| Single minifigs addable as sets? | No, only in sets / Yes, searchable | No, only in sets |
| Is a ~1.5–2 MB `index.json` OK? | One file is fine / Split it / You decide | One file is fine |
| How should search match? | Number or name substring / Plus fuzzy matching | Number or name substring |

---

## Missing part fields

| Question | Options | Selected |
|---|---|---|
| How does the part name reach tiles? | Inline per part / Shared parts file | Inline per part |
| How does size sorting work? | Parse from name / Natural name sort / Drop size | Parse from name |
| Category order within a pile? | Curated order / Alphabetical / By count in pile | Curated order |

---

## Data source and test sets

| Question | Options | Selected |
|---|---|---|
| Where does the CLI get the dumps? | Separate fetch command / Build only, folder in / Build downloads itself | Separate fetch command |
| Which sets become golden fixtures? | Claude picks by coverage / Sets I own / Synthetic only | Claude picks by coverage |
| OK to download the real dumps (~100 MB)? | Yes, go ahead / I'll provide them | Yes, go ahead |
| Full run on the real dumps as a check? | Yes, as a check / Fixtures only | Yes, as a check |

---

## Claude's Discretion

- How to handle "No color" and "[Unknown]" placeholder colours (listed for review)
- The swatch hex and sort order for each family
- The size-key field name, the parsing edge cases, and the initial curated category list
- Crate layout, libraries and error-message format

## Deferred Ideas

- Fuzzy search (rejected for now; Phase 2 owns search)
- Sharding `index.json` (only if the measured size is far too large)
- Single minifigs as addable sets (rejected for now)
