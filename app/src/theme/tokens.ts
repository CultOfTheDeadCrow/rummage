// Design tokens from docs/design/DESIGN.md ("Design tokens"), copied verbatim and wrapped in
// a theme object (CONTEXT D-09). Components read colours through useTheme(), never from here
// directly, so a light palette later is one more entry in `themes`.
// Hex literals are allowed only in this folder (ESLint no-restricted-syntax).

export const darkPalette = {
  bg: '#111214', // screen background
  surface: '#1B1D21', // cards, sections
  surfaceRaised: '#24272C', // tiles' image area, secondary buttons, selected chip
  border: '#2E3238', // dividers, progress-track background
  borderStrong: '#3A3F47', // outlined buttons, banner border
  barBg: '#16171A', // tab bar and footer
  text: '#F3F2EF',
  textMuted: '#A3A7AE', // secondary text, at least 4.5:1 on bg and surface
  textSoft: '#C9CCD1',
  accent: '#F5B13D', // primary actions, progress, "to find"
  onAccent: '#1A1305', // text and icons on accent
  accentSoftBg: '#3A2E16', // accent pills ("16 parts on your shopping list")
  success: '#7FD6B8', // complete, synced, "All found"
  successSoftBg: '#173A30',
  successBorder: '#2E5B4D', // border of a complete part tile
  danger: '#FF8A7A', // destructive text ("Start over with a new key")
  disabled: '#6B7079',
} as const;

export type Palette = Record<keyof typeof darkPalette, string>;

export const font = {
  display: 'Space Grotesk', // headings and numbers: weight 700 (500 available)
  body: 'Inter', // everything else: weights 400, 500, 600
  // Only the sync key, weight 500: the platform monospace stack, no font file (Phase 6 UI-SPEC).
  mono: 'ui-monospace, Menlo, "SF Mono", Courier, monospace',
} as const;

// lineHeight is set on every token (UI-SPEC Typography): AppText applies it, so wrapped lines never
// clip and single lines keep a steady height.
export const type = {
  screenTitle: { family: 'display', size: 30, weight: 700, letterSpacing: -0.5, lineHeight: 36 },
  title: { family: 'display', size: 22, weight: 700, lineHeight: 26 }, // sorting screen header
  section: { family: 'display', size: 20, weight: 700, lineHeight: 24 }, // "Your sets", pile name
  number: { family: 'display', size: 17, weight: 700, lineHeight: 20 }, // stepper count, quantities (18)
  cardTitle: { family: 'body', size: 17, weight: 600, lineHeight: 22 },
  body: { family: 'body', size: 15, weight: 500, lineHeight: 21 },
  bodySmall: { family: 'body', size: 14, weight: 400, lineHeight: 20 },
  meta: { family: 'body', size: 13, weight: 400, lineHeight: 18 }, // usually textMuted
  caption: { family: 'body', size: 12, weight: 500, lineHeight: 18 },
  micro: { family: 'body', size: 11, weight: 600, lineHeight: 14 }, // stepper status line
  // Not in DESIGN.md (UI-SPEC token additions). The search field must be 16 px or larger: iOS
  // Safari zooms the page on focus into any text input below that.
  input: { family: 'body', size: 16, weight: 500, lineHeight: 20 },
  // Phase 3 additions (UI-SPEC Typography): part tile title, pile chip name, ring percentage.
  tileTitle: { family: 'body', size: 14, weight: 600, lineHeight: 18 },
  chipName: { family: 'body', size: 13, weight: 600, lineHeight: 16 },
  ringValue: { family: 'display', size: 16, weight: 700, lineHeight: 16 }, // 64 px ring
  ringValueSmall: { family: 'display', size: 13, weight: 700, lineHeight: 16 }, // 48 and 44 px rings
  // Phase 6 additions (UI-SPEC Typography): the sync key and its entry field, in the platform
  // monospace face. The entry field must be 16 px or larger (iOS Safari zooms into smaller inputs).
  syncKey: { family: 'mono', size: 17, weight: 500, lineHeight: 24, letterSpacing: 1 },
  syncKeyInput: { family: 'mono', size: 16, weight: 500, lineHeight: 20, letterSpacing: 1 },
} as const;

export const radius = {
  pill: 999,
  card: 18,
  tile: 16,
  chip: 16,
  button: 14,
  control: 12,
  small: 10,
  inner: 8,
} as const;

export const space = {
  screenX: 20,
  screenTop: 60,
  tight: 4,
  xs: 6,
  s: 8,
  m: 10,
  l: 12,
  xl: 14,
  xxl: 16,
  section: 18,
} as const;

export const size = {
  touch: 44,
  buttonPrimary: 52,
  buttonMedium: 48,
  tabBarBottomInset: 30,
} as const;

// Content on wide screens (iPad) is capped to a centred column of this width (UI-SPEC Layout).
export const layout = { contentMax: 640 } as const;

// Sorting screen constants (UI-SPEC Spacing and Layout). Kept out of `space` and `size`, which
// must equal DESIGN.md value for value.
export const sorting = {
  chipWidth: 92,
  railSideMinWidth: 1000, // viewport width from which the pile rail moves to the side
  railSideWidth: 116,
  tileTarget: 170,
  tileImageHeight: 60,
  maxColumns: 6,
  switchTrackWidth: 44,
  switchTrackHeight: 26,
  switchKnob: 20,
  completeMoveDelayMs: 1000,
  fadeMs: 150,
  historyLimit: 10,
  tileRowEstimate: 200,
  headingRowEstimate: 36,
} as const;

// Phase 5 offline and remove-set constants (UI-SPEC "Spacing Scale"): the offline bar's height, the
// "…" menu and confirm dialog widths, and the download progress throttle. Not part of `space` or
// `size`, which must equal DESIGN.md value for value.
export const offline = {
  barHeight: 4,
  menuMinWidth: 220,
  dialogMaxWidth: 400,
  progressThrottleMs: 250,
} as const;

// Phase 6 sync constants (UI-SPEC "New constants"): the part detail modal's width and picture
// heights so far. Not part of `space` or `size`, which must equal DESIGN.md value for value.
export const sync = {
  detailMaxWidth: 480,
  detailImageHeight: 220,
  detailImageMinHeight: 120,
  syncingDelayMs: 400,
  copiedMs: 2000,
  // The QR tile of the sync key (UI-SPEC Y3): 200 px square including the quiet zone, 4 modules.
  qrSize: 200,
  qrQuietModules: 4,
} as const;

// The two QR colours (UI-SPEC Color): a QR code is read by a camera, so it is dark modules on a white
// field in both themes, whatever the palette says.
export const qr = { dark: '#111214', light: '#FFFFFF' } as const;

// The white field of a storage box symbol, in every theme: it has to look like the printed sticker.
export const sticker = { light: '#FFFFFF' } as const;

// Box symbol sizes: beside the picture on a tile (it fits the 60 px picture row and leaves the
// picture 60 px on a 320 px phone) and in the part detail.
export const boxes = { tileSymbol: 48, detailSymbol: 88 } as const;

// How far below the top a screen's first row starts (gap G-05-3, WebKit bug 301994). Kept out of
// `space`, which must equal DESIGN.md value for value; the rule that uses these is in screenTop.ts.
export const topClearance = {
  tabFloor: space.screenTop, // the main tabs: 60 (DESIGN.md "Layout rules")
  headerFloor: 54, // screens whose header has Back or Cancel (DESIGN.md "Layout rules")
  belowInset: space.l, // the gap below the top inset in a browser tab and in native builds
  // An installed iOS Home Screen web app gets a darkened, blurred band that reaches about 35 px
  // below the top inset; 44 clears it with about 9 px to spare.
  belowSystemBand: 44,
} as const;

// Swatch circle edges (UI-SPEC Color): without them the near-black and transparent swatches vanish
// on the dark background.
export const swatchEdge = {
  default: 'rgba(0,0,0,0.25)',
  blacks: '#5A5F67',
  transparent: '#8FA9B3',
} as const;

export const darkTheme = {
  color: darkPalette as Palette,
  font,
  type,
  radius,
  space,
  size,
  qr,
  sticker,
};

export type Theme = typeof darkTheme;

export const themes = { dark: darkTheme };
