# Rummage – design reference

This folder holds the UI design for Rummage. It's a reference for building the screens in Expo (React Native + web), **not code to copy**.

- `DESIGN.md` (this file): tokens, components and screen behavior. **This file is authoritative.**
- `mockups/*.dc.html`: the four mockup screens, exported from the design canvas. **Read them for exact values** (spacing, sizes, colors, copy, layout). They can't be opened standalone in a browser, because they depend on the design canvas runtime (`support.js`), which isn't included. Don't port their `DCLogic` classes, `<sc-for>`/`<sc-if>` tags or inline styles one-to-one: rebuild them as React components using the tokens below.
- `screens/*.png` (if present): screenshots of the mockups, for a visual impression.

| Mockup file | Screen in the app |
|---|---|
| `Main.dc.html` | Sets (home tab) |
| `SetDetail.dc.html` | Sorting a set (pile by pile) |
| `ToBuy.dc.html` | Shopping list (tab) |
| `Settings.dc.html` | Settings and sync (tab) |

The mockups use example data (sets, numbers, sync key). In the app, all of it comes from the data. The part drawings in the mockups are placeholders: the app shows the real part images (see PROJECT.md, "Offline").

## Design tokens

Put these in `app/src/theme/tokens.ts` and use them everywhere. No hard-coded colors or sizes in components.

```ts
export const color = {
  bg: '#111214',          // screen background
  surface: '#1B1D21',     // cards, sections
  surfaceRaised: '#24272C', // tiles' image area, secondary buttons, selected chip
  border: '#2E3238',      // dividers, progress-track background
  borderStrong: '#3A3F47', // outlined buttons, banner border
  barBg: '#16171A',       // tab bar and footer
  text: '#F3F2EF',
  textMuted: '#A3A7AE',   // secondary text, at least 4.5:1 on bg and surface
  textSoft: '#C9CCD1',
  accent: '#F5B13D',      // primary actions, progress, "to find"
  onAccent: '#1A1305',    // text and icons on accent
  accentSoftBg: '#3A2E16', // accent pills ("16 parts on your shopping list")
  success: '#7FD6B8',     // complete, synced, "All found"
  successSoftBg: '#173A30',
  successBorder: '#2E5B4D', // border of a complete part tile
  danger: '#FF8A7A',      // destructive text ("Start over with a new key")
  disabled: '#6B7079',
} as const;

export const font = {
  display: 'Space Grotesk', // headings and numbers: weight 700 (500 available)
  body: 'Inter',            // everything else: weights 400, 500, 600
  mono: 'JetBrains Mono',   // only the sync key, weight 500
} as const;

export const type = {
  screenTitle: { family: 'display', size: 30, weight: 700, letterSpacing: -0.5 },
  title: { family: 'display', size: 22, weight: 700 },   // sorting screen header
  section: { family: 'display', size: 20, weight: 700 }, // "Your sets", pile name
  number: { family: 'display', size: 17, weight: 700 },  // stepper count, quantities (18)
  cardTitle: { family: 'body', size: 17, weight: 600 },
  body: { family: 'body', size: 15, weight: 500 },
  bodySmall: { family: 'body', size: 14, weight: 400 },
  meta: { family: 'body', size: 13, weight: 400 },       // usually textMuted
  caption: { family: 'body', size: 12, weight: 500 },
  micro: { family: 'body', size: 11, weight: 600 },      // stepper status line
} as const;

export const radius = { pill: 999, card: 18, tile: 16, chip: 16, button: 14, control: 12, small: 10, inner: 8 } as const;

export const space = { screenX: 20, screenTop: 60, tight: 4, xs: 6, s: 8, m: 10, l: 12, xl: 14, xxl: 16, section: 18 } as const;

export const size = { touch: 44, buttonPrimary: 52, buttonMedium: 48, tabBarBottomInset: 30 } as const;
```

The look: **dark only for the MVP** (dark mode first, light mode later), warm amber as the only accent, mint green only for "complete". No gradients, no emoji, no shadows except the subtle ones on the part drawings.

**Fonts:** Space Grotesk, Inter and JetBrains Mono are on Google Fonts. Load them with `expo-font` / `@expo-google-fonts/*`, so they're precached by the service worker and work offline.

**Icons:** simple 24×24 line icons, 2 px stroke, round caps. Use one icon set (e.g. `lucide-react-native`, which matches the mockups' style) rather than hand-copying the SVGs.

## Components

Build these as reusable components. Names are suggestions.

### `ProgressRing`
- A ring with the fill in `accent`, or `success` when complete. The track is `border`.
- Sizes: 64 (set card), 48 (sorting header), 44 (pile chip).
- With a percentage in the middle (display font) or a swatch in the middle (pile chip).
- In the mockups this is a CSS `conic-gradient`. In the app use `react-native-svg` (two circles with `strokeDasharray`), which works on web and native.
- Accessible label: "82 percent found".

### `SetCard` (Sets screen)
- `surface` background, radius `card`, padding 16.
- Left: name (`cardTitle`), set number and part count (`meta`), then a state line:
  - while sorting: the first few color swatches (12 px circles) plus "Sorting reds · 24 left"
  - with missing parts: an accent pill "N parts on your shopping list" that links to the shopping list
  - complete: "Ready to build" in `success`
- Right: `ProgressRing` 64, or a green check circle when complete.

### `InstallBanner`
- Only when the app is not running as an installed home-screen app.
- `surfaceRaised` with a `borderStrong` border, an accent share icon, a bold title, a two-line explanation and a dismiss button (44×44 touch target, `aria-label="Dismiss"`).

### `PileChip` (sorting screen, horizontal rail)
- Width 82, radius `chip`. Contents, centered: `ProgressRing` 44 with the family swatch (32 px) inside, the family name (13/600, no wrapping), and "N left" (12, `textMuted`) or "Done" (`success`).
- Not selected: transparent background, 1.5 px `border`. Selected: `surfaceRaised` with a 1.5 px `accent` border, and `aria-pressed`.
- Swatches of very dark or transparent colors get a visible edge (black: `#5A5F67`, trans-clear: `#8FA9B3`), otherwise they disappear on the dark background.
- The rail scrolls horizontally, without a visible scrollbar, and bleeds to the screen edges.

### `PartTile` (sorting screen grid)
- `surface` background, radius `tile`, padding 10, a 1.5 px border (`surface` color normally, `successBorder` when complete).
- From top to bottom:
  1. image area: 60 px high, `surfaceRaised`, radius 10, part image centered
  2. part name (14/600)
  3. meta line: "<color name> · <part number>" (12, `textMuted`). **The color name must always be there:** colors alone can't be told apart reliably.
  4. `Stepper`

### `Stepper`
- Three parts in a row: a − button, the count, a + button.
- Buttons are 44×44, radius `control`. − is `surfaceRaised`; + is `accent` with `onAccent`.
- Middle: "found / required" (display, 17/700, tabular numbers) with a status line below: "N to find" in `accent`, or "All found" in `success`.
- When complete: + is disabled (`surfaceRaised` with `disabled` icon color).
- Accessible labels: "Found one more <part>", "One fewer <part> found".

### `BoxSymbol` (storage box of a part)
- Only when "Show box symbols" is on in Settings. Same drawing as the printed sticker: dark on a white field in every theme, radius `small`.
- On a tile: 48 px, right of the picture. In the part detail: 88 px with the box name next to it.
- Never the symbol alone for assistive tech: the tile's label and the detail's text name the box.

### `Switch`
- A real `<input type="checkbox" role="switch">` on the web (as in the mockups) or React Native's `Switch`, always inside a label with visible text ("Hide found", a set name).
- 44×26: off = `borderStrong`, on = `accent` with a dark knob.

### `SegmentedControl`
- Not used on the main screens any more. Don't add one back to the sorting screen (see PROJECT.md: no Missing/Found switch).

### `ShoppingRow` and color group (shopping list)
- Group header: 14 px swatch, family name (14/600), "N parts" (`textMuted`).
- Group body: a `surface` card with rows separated by `border` lines (no line above the first row).
- Row: part name (15/500); meta line "<color> · <part number> · <set names>" (12, `textMuted`); quantity "×N" on the right (display, 18/700).

### `TabBar`
- Three tabs: Sets, Shopping list, Settings. Icon 24 plus label 12.
- Active tab in `accent` (600), inactive in `textMuted` (500).
- `barBg` background with a `border` top line, padding 8 12, plus the bottom safe-area inset.

### `FooterBar` (sorting screen)
- `barBg` with a top border.
- Left: "N left in <pile>" (14/600), with the hint below that missing parts go to the shopping list automatically (12, `textMuted`).
- Right: an accent button "Next: <pile> →", 48 high. Disabled when every pile is done ("All piles done").

### `SyncKeyBox` (settings)
- The key in JetBrains Mono, 17 px, letter spacing 1, on `bg` inside the `surface` card, radius `control`. Grouped as `XXXX-XXXX-…`.
- Below: "Copy key" (accent) and "Show QR code" (outlined) side by side, then the warning text.

## Layout rules

- **Phone:**
  - screen padding 20 sideways, 60 at the top for the main tabs
  - the sorting screen's header starts at 54 because it has a back button
  - respect the safe-area insets
    - when the app is installed on the Home Screen of an iPhone or iPad, iOS draws a darkened band about 35 px below the status bar, so there the first row starts 44 below the top inset; a browser tab and native builds keep 12 below it. The numbers live in `topClearance` in app/src/theme/tokens.ts
- **Grids:**
  - part tiles: target width 160–180 px, so 2 columns on a phone and 4–6 on an iPad
  - gap 10 between tiles, 8–12 between sections
- **Sorting screen:** the header and pile rail stay fixed, only the tile grid scrolls, and the footer stays fixed.
- **Touch targets:** at least 44×44 everywhere.
- **Contrast:** text at least 4.5:1. Don't lower the opacity of complete tiles, use the border and status color instead.
