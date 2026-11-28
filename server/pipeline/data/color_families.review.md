# Colour family review (D-01)

Status: confirmed by the user on 2026-11-28

Claude drafted the full mapping in `color_families.toml` for all 275 colours in the real `colors.csv` (dump of 2026-11-28). The user confirmed the family ids and the borderline colours below on 2026-11-28.

Counts: Reds 11, Oranges 14, Yellows and tans 23, Greens 24, Blues 41, Purples and pinks 22, Browns 18, Whites 4, Light grays 6, Dark grays 6, Blacks 2, Transparent 46, Metallic and special 56, No color 2.

## Family contract

The `id` is written into every part's `familyId` in every set file, so it is the one-way part. Phase 2 stores it on the device. Changing an id after that needs a data-version bump and a migration. Sort order and swatch are Claude's discretion and can change later.

| id | name | sort order | swatch |
|---|---|---|---|
| `reds` | Reds | 1 | `C91A09` |
| `oranges` | Oranges | 2 | `FE8A18` |
| `yellows-tans` | Yellows and tans | 3 | `F2CD37` |
| `greens` | Greens | 4 | `237841` |
| `blues` | Blues | 5 | `0055BF` |
| `purples-pinks` | Purples and pinks | 6 | `923978` |
| `browns` | Browns | 7 | `582A12` |
| `whites` | Whites | 8 | `FFFFFF` |
| `light-grays` | Light grays | 9 | `A0A5A9` |
| `dark-grays` | Dark grays | 10 | `6C6E68` |
| `blacks` | Blacks | 11 | `05131D` |
| `transparent` | Transparent | 12 | `FCFCFC` |
| `metallic-special` | Metallic and special | 13 | `AA7F2E` |
| `no-color` | No color | 14 | `8A8A8A` |

Rejected alternative ids: `yellows-and-tans`, `purples-and-pinks`, `metallic-and-special` (spelled out, matching the display names). Everything else stays the same.

## Borderline colours

101 colours are listed: every colour in the borderline classes from the research, plus every colour placed by hue whose hue lies within 15 degrees of a sector boundary and whose name does not already state its family (for example plain `Red`, `Yellow`, `Dark Green` are not listed). Hue sectors used: Reds 345-15, Oranges 15-42, Yellows 42-64, Greens 64-165, Blues 165-255, Purples and pinks 255-345 (degrees, HLS). Warm dark colours (lightness below 0.36) go to Browns. Colours with `is_trans = True` are Transparent automatically and are not listed, except the two finish cases 117 and 294.

The user approved every placement below without moves.

### Placeholders

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| -1 | [Unknown] | 0033B2 | No color | 8 placeholder | Blacks |
| 9999 | [No Color/Any Color] | 05131D | No color | 8 placeholder | Blacks |

### Tan and nougat shades (D-02)

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 19 | Tan | E4CD9E | Yellows and tans | Tan: light, stays in Yellows and tans (D-02) | Browns |
| 28 | Dark Tan | 958A73 | Browns | darker tan (D-02) | Yellows and tans |
| 78 | Light Nougat | F6D7B3 | Yellows and tans | Light Nougat is very light, so it follows the tan rule (D-02) | Browns |
| 84 | Medium Nougat | AA7D55 | Browns | nougat shade (D-02) | Yellows and tans |
| 92 | Nougat | D09168 | Browns | nougat shade (D-02) | Yellows and tans |
| 1022 | Modulex Buff | DEC69C | Yellows and tans | Modulex buff is a light tan (D-02) | Browns |
| 1067 | Dark Nougat | AD6140 | Browns | nougat shade (D-02) | Yellows and tans |
| 1080 | Light Tan | F3C988 | Yellows and tans | light tan (D-02) | Browns |
| 1089 | Warm Tan | CCA373 | Yellows and tans | warm tan (D-02) | Browns |
| 1121 | HO Light Tan | F9F1C7 | Yellows and tans | light tan (D-02) | Browns |
| 1133 | HO Tan | E4CD9E | Yellows and tans | same colour as Tan (D-02) | Browns |

### Sand shades (D-03)

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 335 | Sand Red | D67572 | Reds | sand colour goes by hue (D-03) | Oranges |
| 373 | Sand Purple | 845E84 | Purples and pinks | sand colour goes by hue (D-03) | Blues |
| 378 | Sand Green | A0BCAC | Greens | sand colour goes by hue (D-03) | Yellows and tans |
| 379 | Sand Blue | 6074A1 | Blues | sand colour goes by hue (D-03) | Purples and pinks |
| 1114 | HO Dark Sand Green | 627A62 | Greens | sand colour goes by hue (D-03) | Yellows and tans |
| 1131 | HO Sand Blue | 6E8AA6 | Blues | sand colour goes by hue (D-03) | Purples and pinks |
| 1132 | HO Sand Green | A0BCAC | Greens | sand colour goes by hue (D-03) | Yellows and tans |

### Whites, grays, finishes and glow (D-04)

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 21 | Glow In Dark Opaque | D4D5C9 | Metallic and special | Glow finish beats hue (D-04) | Whites |
| 79 | Milky White | FFFFFF | Whites | opaque white, not transparent (neutral by name) | Transparent |
| 117 | Glitter Trans-Clear | FFFFFF | Transparent | 1 is_trans, finish does not matter (D-04); transparent beats finish (D-04), is_trans True | Whites |
| 135 | Pearl Light Gray | 9CA3A8 | Metallic and special | Pearl finish beats hue (D-04) | Light grays |
| 137 | Pearl Sand Blue | 7988A1 | Metallic and special | Pearl finish beats hue (D-04) | Blues |
| 150 | Pearl Very Light Gray | ABADAC | Metallic and special | Pearl finish beats hue (D-04) | Light grays |
| 151 | Very Light Bluish Gray | E6E3E0 | Light grays | neutral by name | Whites |
| 179 | Flat Silver | 898788 | Metallic and special | Flat Silver is a finish (D-04) | Dark grays |
| 183 | Pearl White | F2F3F2 | Metallic and special | Pearl finish beats hue (D-04) | Whites |
| 294 | Glow In Dark Trans | BDC6AD | Transparent | 1 is_trans, finish does not matter (D-04); transparent beats finish (D-04), is_trans True | Whites |
| 297 | Pearl Gold | AA7F2E | Metallic and special | Pearl finish beats hue (D-04) | Yellows and tans |
| 383 | Chrome Silver | E0E0E0 | Metallic and special | Chrome finish beats hue (D-04) | Light grays |
| 503 | Very Light Gray | E6E3DA | Light grays | neutral by name | Whites |
| 1000 | Glow in Dark White | D9D9D9 | Metallic and special | Glow finish beats hue (D-04) | Whites |
| 1013 | Modulex White | F4F4F4 | Whites | neutral by name | Light grays |
| 1018 | Modulex Black | 4D4C52 | Blacks | neutral by name (4D4C52 is a dark grey, could be Dark grays) | Dark grays |
| 1039 | Modulex Clear | FFFFFF | Whites | is_trans False in the data, so it is opaque white (neutral by name) | Transparent |
| 1143 | Glitter Milky White | FFFFFF | Metallic and special | Glitter finish beats hue (D-04), is_trans False | Whites |

### Teal, cyan, azure and aqua edge

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 3 | Dark Turquoise | 008F9B | Blues | 7 hue 185 | Greens |
| 11 | Light Turquoise | 55A5AF | Blues | 7 hue 187 | Greens |
| 118 | Aqua | B3D7D1 | Blues | 7 pale teal (hue 170), Aqua rule | Greens |
| 322 | Medium Azure | 36AEBF | Blues | 7 hue 187 | Greens |
| 323 | Light Aqua | ADC3C0 | Blues | 7 grey-green pale teal (hue 171, sat 0.15), Aqua rule | Greens |
| 1032 | Modulex Aqua Green | 27867E | Blues | 7 teal (hue 175), Aqua rule | Greens |
| 1033 | Modulex Teal Blue | 467083 | Blues | 7 desaturated teal-blue (sat 0.30) | Dark grays |
| 1090 | Duplo Turquoise | 3FB69E | Blues | 7 teal-green (hue 168) | Greens |
| 1104 | HO Aqua | B3D7D1 | Blues | 7 pale teal (hue 169), Aqua rule | Greens |
| 1108 | HO Dark Aqua | A7DCCF | Blues | 7 pale teal (hue 165), Aqua rule | Greens |
| 1115 | HO Dark Turquoise | 10929D | Blues | 7 hue 185 | Greens |
| 1118 | HO Light Aqua | A3D1C0 | Blues | 7 pale teal (hue 157), Aqua rule | Greens |

### Lilac, violet and purple edge

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 20 | Light Violet | C9CAE2 | Blues | 7 hue 238, pale lavender (sat 0.30), name says Violet | Purples and pinks |
| 23 | Dark Blue-Violet | 2032B0 | Blues | 7 hue 232, name says Violet | Purples and pinks |
| 85 | Dark Purple | 3F3691 | Purples and pinks | 6 name says Purple (hue 245) | Blues |
| 110 | Violet | 4354A3 | Blues | 7 hue 229, name says Violet | Purples and pinks |
| 112 | Medium Bluish Violet | 6874CA | Blues | 7 hue 233, name says Violet, Bluish | Purples and pinks |
| 1001 | Medium Violet | 9391E4 | Blues | 7 hue 241, name says Violet | Purples and pinks |
| 1037 | Modulex Violet | BD7D85 | Purples and pinks | 7 dusty mauve-pink (hue 352), name says Violet | Reds |
| 1093 | Light Lilac | 9195CA | Purples and pinks | 6 name says Lilac (hue 235) | Blues |
| 1101 | Duplo Dark Purple | 5F27AA | Purples and pinks | 6 name says Purple (hue 265) | Blues |
| 1147 | Blue Violet | A3A9FF | Blues | 7 hue 236, name says Violet | Purples and pinks |

### Olive, lime and yellow-green edge

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 27 | Lime | BBE90B | Greens | 7 yellow-green (hue 72) | Yellows and tans |
| 115 | Medium Lime | C7D23C | Greens | 7 yellow-green (hue 64) | Yellows and tans |
| 120 | Light Lime | D9E4A7 | Greens | 7 yellow-green (hue 70) | Yellows and tans |
| 158 | Yellowish Green | DFEEA5 | Greens | 7 yellow-green (hue 72) | Yellows and tans |
| 326 | Olive Green | 9B9A5A | Greens | 7 name says Green (hue 59, olive) | Yellows and tans |
| 1029 | Modulex Lemon | BDC618 | Yellows and tans | 7 hue 63, name says Lemon | Greens |
| 1076 | Duplo Lime | FFF230 | Yellows and tans | 7 hue 56, bright yellow | Greens |
| 1079 | Duplo Light Green | 60BA76 | Greens | 7 hue 135 | Blues |
| 1112 | HO Dark Lime | B2B955 | Greens | 7 yellow-green (hue 64) | Yellows and tans |
| 1129 | HO Olive Green | 9B9A5A | Greens | 7 name says Green (hue 59, olive) | Yellows and tans |
| 1141 | Neon Green | D2FC43 | Greens | 7 yellow-green (hue 73) | Yellows and tans |
| 1142 | Dark Olive Green | 5D5C36 | Greens | 7 name says Green (hue 58, olive) | Yellows and tans |

### Orange, brown, red and yellow edge

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 68 | Very Light Orange | F3CF9B | Yellows and tans | 7 hue 35, near-identical to Light Tan (1080) | Oranges |
| 125 | Light Orange | F9BA61 | Oranges | 7 hue 35 | Yellows and tans |
| 216 | Rust | B31004 | Reds | 7 hue 4, dark red-orange | Browns |
| 308 | Dark Brown | 352100 | Browns | 7 name says Brown (L 0.10, near black) | Blacks |
| 366 | Earth Orange | FA9C1C | Oranges | 7 hue 35 | Yellows and tans |
| 450 | Fabuland Brown | B67B50 | Browns | 7 name says Brown (hue 25, light) | Oranges |
| 484 | Dark Orange | A95500 | Browns | 7 dark warm (L 0.33) | Oranges |
| 1012 | Fabuland Orange | EF9121 | Oranges | 7 hue 33 | Yellows and tans |
| 1019 | Modulex Tile Brown | 330000 | Browns | 7 name says Brown (L 0.10, near black) | Blacks |
| 1020 | Modulex Terracotta | 5C5030 | Browns | 7 dark warm (hue 44) | Yellows and tans |
| 1021 | Modulex Brown | 907450 | Browns | 7 name says Brown (hue 33) | Yellows and tans |
| 1064 | Fabuland Red | FF8014 | Oranges | 7 hue 27, name says Red | Reds |
| 1066 | Curry | DD982E | Yellows and tans | 7 mustard (hue 36) | Oranges |
| 1068 | Bright Reddish Orange | EE5434 | Oranges | 7 name says Orange (hue 10, red-orange) | Reds |
| 1081 | Rust Orange | 872B17 | Browns | 7 dark warm (L 0.31), name says Orange | Oranges |
| 1091 | Warm Yellowish Orange | FFCB78 | Oranges | 7 hue 37, pale orange | Yellows and tans |
| 1106 | HO Blue-gray | 354E5A | Blues | 7 dark desaturated blue-grey (sat 0.26) | Dark grays |
| 1116 | HO Earth Orange | BB771B | Oranges | 7 hue 34 | Browns |
| 1122 | HO Light Yellow | F5FAB7 | Yellows and tans | 7 name says Yellow (hue 64) | Greens |
| 1136 | Reddish Orange | CA4C0B | Oranges | 7 hue 20 | Reds |
| 1140 | Neon Orange | EC4612 | Oranges | 7 name says Orange (hue 14) | Reds |
| 1145 | Ochre Yellow | DD9E47 | Yellows and tans | 7 name says Yellow (hue 35) | Oranges |

### Pink, coral and salmon edge

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 12 | Salmon | F2705E | Reds | 7 hue 7 coral red | Purples and pinks |
| 100 | Light Salmon | FEBABD | Purples and pinks | 7 pale pink, same look as Light Pink (77) | Reds |
| 1024 | Modulex Pink Red | F45C40 | Reds | 7 name says Pink but F45C40 is red-orange | Purples and pinks |
| 1050 | Coral | FF698F | Purples and pinks | 7 hot pink (hue 345) | Reds |
| 1130 | HO Rose | D06262 | Reds | 7 hue 0, dusty rose red | Purples and pinks |

### Gold

| id | name | rgb | proposed family | rule | alternative |
|---|---|---|---|---|---|
| 1117 | HO Gold | B4A774 | Yellows and tans | 7 matte gold-tan (sat 0.30) | Metallic and special |
| 1120 | HO Light Gold | CDC298 | Yellows and tans | 7 matte gold-tan (sat 0.35) | Metallic and special |

## Open data-rule assumptions

Proposed in the research and approved by the user. Plan 01-04 implements A3 and A4 and reads the answers from this plan's summary.

- **A2: transparent colours map automatically.** Every colour with `is_trans = True` goes to Transparent without being listed, so a new transparent colour never fails the nightly run. Alternative: list all 46 transparent colours explicitly, so a new one fails the run until you place it.
- **A3: spare rows inside minifigs and sub-sets fold into the set's spares**, multiplied by the quantity. Alternative: drop spare rows found inside minifigs and sub-sets.
- **A4: dangling references are a hard error.** A minifig or sub-set with no inventory, or a part, colour or category id missing from its CSV, fails the run naming the set and the missing key. A non-numeric element id is skipped and counted in a warning. Alternatives: skip dangling references with a warning, or fail the run on a non-numeric element id.

## Decisions

Confirmed by the user on 2026-11-28 (reply: "proposed-ids, borderline: approve, A2 approve, A3 approve, A4 approve").

- Family ids: the proposed short ids (`reds`, `oranges`, `yellows-tans`, `greens`, `blues`, `purples-pinks`, `browns`, `whites`, `light-grays`, `dark-grays`, `blacks`, `transparent`, `metallic-special`, `no-color`). Locked by the test `families_ids_are_the_confirmed_contract`.
- Borderline colours: all placements above approved, no moves. Locked by the test `confirmed_borderline_placements`.
- A2: approved. Every `is_trans = True` colour maps to Transparent automatically.
- A3: approved. Spare rows inside minifig and sub-set inventories fold into the set's spares, multiplied by the quantity.
- A4: approved. A dangling reference is a hard error naming the set and the missing key. A non-numeric element id is skipped and counted in a warning.
