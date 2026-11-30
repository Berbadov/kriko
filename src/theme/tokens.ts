/**
 * Every radius, gap and type size in the app comes from here.
 *
 * Colours live in `palettes.ts` and reach a component through `theme.tsx`, so a
 * theme switch is a render, not a new bundle. The type scale stays the measured
 * mobile one; the reader's text-size preference scales it at runtime.
 */

import type { TextStyle, ViewStyle } from 'react-native';

import { withAlpha } from './color';

/**
 * Soft corners: 8 for small marks, 12 for inputs, 14 for cards and product
 * frames, 20 for sheets and the mode menu, 28 for large sheets and the composer, and pills for
 * controls, chips and badges. Pixel art stays square.
 */
export const radius = {
  xs: 8,
  s: 8,
  m: 14,
  l: 20,
  xl: 28,
  input: 12,
  pill: 999,
} as const;

/**
 * The brand's six blocks. On paper they run from pale grey to navy ink; after
 * dark they take the sky family, because navy dimmed is grey. `band` is the
 * light ramp; `bandDark` the night one.
 */
export const band = ['#D5D9DC', '#A7B1BA', '#8AA3BC', '#5D7C9C', '#3A5B7D', '#1F3A63'] as const;
export const bandDark = ['#3B4147', '#59616A', '#A8CFF0', '#7FB6E6', '#4B95CF', '#25618F'] as const;

export function bandFor(dark: boolean) {
  return dark ? bandDark : band;
}

/** What an elevation hands back: one style, spread into whatever it lifts. */
type Lift = Pick<ViewStyle, 'boxShadow'>;

/**
 * Depth is a hairline, not a shadow. A dossier page stacks paper, not floating
 * cards: sheets and the drawer are separated by their edge and a single flat
 * scrim, never by a stack of dark drops. The tokens remain because callers
 * still spread them, and keeping the vocabulary stable means a later surface
 * can choose depth without every call site changing.
 *
 * - `card`  rests on the page: a hairline, no shadow.
 * - `float` stands above it (a bar, the composer).
 * - `deep`  is the highest layer (the drawer, a sheet).
 * - `glow`   is retained for callers that asked for a hero pool; it is now flat.
 */
export const elevation = {
  card: (_shadow: string): Lift => ({}),
  float: (shadow: string): Lift => ({
    boxShadow: `0 1px 2px ${withAlpha(shadow, 0.08)}, 0 1px 1px ${withAlpha(shadow, 0.04)}`,
  }),
  deep: (shadow: string): Lift => ({
    boxShadow: `0 18px 40px -12px ${withAlpha(shadow, 0.22)}, 0 2px 6px ${withAlpha(shadow, 0.06)}`,
  }),
  glow: (_hue: string, _strength = 1): Lift => ({}),
} as const;

export const gap = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 28,
  7: 36,
} as const;

/** Horizontal page margin. */
export const PAGE_X = 20;

/**
 * The wordmark's sizes, in px. The mark is drawn at the height of the display
 * type beside it (it was 22, a caption); the K on the home screen is the
 * largest thing on the page it shares with one line of text.
 */
export const logo = {
  /** The navy tile in the lockup (the word sits beside it). */
  wordmark: 36,
  /** The mark (the K and its pixel bag), on the home screen above the question. */
  mark: 96,
  /** The lockup in a shared answer picture. */
  share: 24,
  /** Between the lockup and the Beta pill. */
  pillGap: 12,
} as const;

/** The app bar is 56 px tall above the safe-area inset. */
export const HEADER_H = 56;
/** The top bar of an open conversation: the thread's name and one action. */
export const TITLE_BAR_H = 44;

/**
 * Newsreader for greetings and headings, Figtree for the interface, body and
 * answers.
 *
 * Figtree Regular is 500, the labels and SemiBold 600, Bold 700: nothing
 * heavier, so the page reads calm rather than shouted. The wordmark is the one
 * ExtraBold run. The display serif is upright only; the phone never sets an
 * italic. Figures align through `tabular-nums`, not a monospace. The family
 * names are the keys `useFonts` loads in `src/app/_layout.tsx`.
 */
export const font = {
  display: 'Newsreader-SemiBold',
  displaySemi: 'Newsreader-Medium',
  editorial: 'Newsreader-SemiBold',
  hero: 'Newsreader-SemiBold',
  regular: 'Figtree-Medium',
  medium: 'Figtree-SemiBold',
  semibold: 'Figtree-SemiBold',
  bold: 'Figtree-Bold',
  extraBold: 'Figtree-ExtraBold',
  mono: 'Figtree-SemiBold',
  monoMedium: 'Figtree-Bold',
} as const;

/**
 * Type scale, set for readers of every age: nothing is below 13 pt, running
 * text is 16.5 pt over a 24 line, and labels are sentence case at 14 pt or more
 * rather than tiny tracked capitals. Newsreader carries only the greeting, the
 * page title and the answer title; everything else stays Figtree. The phone
 * scale is the one printed in the approved spec board (02 tipografi). The
 * reader's text-size choice is the only thing that scales the scale.
 */
export const type = {
  /** A page title: settings, welcome, any pushed screen. */
  display: { fontFamily: font.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.52 },
  /** The home screen's time-of-day greeting. */
  headline: { fontFamily: font.hero, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  greeting: { fontFamily: font.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  heroSub: { fontFamily: font.regular, fontSize: 16, lineHeight: 23, letterSpacing: 0 },
  /** The answer's title, and a product's name at the top of an answer. */
  productTitle: { fontFamily: font.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.33 },
  /** A product name on a card: below the page title, above the row label. */
  cardDisplay: { fontFamily: font.display, fontSize: 20, lineHeight: 26, letterSpacing: -0.3 },
  /** A section heading inside a long answer. */
  heading: { fontFamily: font.medium, fontSize: 17, lineHeight: 24, letterSpacing: 0 },
  crumb: { fontFamily: font.mono, fontSize: 13.5, lineHeight: 18, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  cardTitle: { fontFamily: font.medium, fontSize: 16.5, lineHeight: 22, letterSpacing: 0 },
  body: { fontFamily: font.regular, fontSize: 16.5, lineHeight: 24, letterSpacing: 0 },
  bodyTight: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, letterSpacing: 0 },
  rowTitle: { fontFamily: font.medium, fontSize: 16, lineHeight: 22, letterSpacing: 0 },
  sectionLabel: { fontFamily: font.medium, fontSize: 14, lineHeight: 18, letterSpacing: 0 },
  input: { fontFamily: font.regular, fontSize: 16.5, lineHeight: 24, letterSpacing: 0 },
  rowText: { fontFamily: font.regular, fontSize: 16, lineHeight: 22, letterSpacing: 0 },
  action: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, letterSpacing: 0 },
  actionSmall: { fontFamily: font.medium, fontSize: 14, lineHeight: 18, letterSpacing: 0 },
  chip: { fontFamily: font.medium, fontSize: 13.5, lineHeight: 17, letterSpacing: 0 },
  mono: { fontFamily: font.mono, fontSize: 14, lineHeight: 18, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  monoSm: { fontFamily: font.mono, fontSize: 13, lineHeight: 17, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  meta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, letterSpacing: 0 },
  metaMono: { fontFamily: font.mono, fontSize: 14, lineHeight: 18, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  fieldValue: { fontFamily: font.medium, fontSize: 16.5, lineHeight: 22, letterSpacing: 0 },
  stepTitle: { fontFamily: font.medium, fontSize: 15.5, lineHeight: 21, letterSpacing: 0 },
  stepMeta: { fontFamily: font.mono, fontSize: 13.5, lineHeight: 17, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  claimTitle: { fontFamily: font.medium, fontSize: 16.5, lineHeight: 22, letterSpacing: 0 },
  beta: { fontFamily: font.bold, fontSize: 13, lineHeight: 17, letterSpacing: 0.2 },
} as const;

export type TypeToken = keyof typeof type;

/** The same shape, as resolved styles the theme can scale. */
export type TypeScale = { [K in TypeToken]: TextStyle };

/** The settings screen's floor: nothing on it is drawn smaller. */
export const SETTINGS_MIN_FONT_SIZE = 14;

/**
 * Figtree to Atkinson Hyperlegible for the settings screen, as the desktop's
 * settings page sets it (`--set-font`): its look-alike letters stay distinct for
 * low-vision readers. Atkinson ships Regular and Bold: body text steps to
 * Regular, labels and anything heavier to Bold.
 */
const SETTINGS_FAMILY: Partial<Record<string, string>> = {
  'Figtree-Medium': 'Atkinson-Regular',
  'Figtree-SemiBold': 'Atkinson-Bold',
  'Figtree-Bold': 'Atkinson-Bold',
  'Figtree-ExtraBold': 'Atkinson-Bold',
  'Newsreader-SemiBold': 'Atkinson-Bold',
  'Newsreader-Medium': 'Atkinson-Bold',
};

/** The same scale as the settings screen draws it: Atkinson, and nothing under 14 pt. */
export function settingsType(scale: TypeScale): TypeScale {
  const out: Record<string, TextStyle> = {};
  for (const [name, style] of Object.entries(scale)) {
    const base = style.fontSize ?? SETTINGS_MIN_FONT_SIZE;
    const fontSize = Math.max(SETTINGS_MIN_FONT_SIZE, base);
    out[name] = {
      ...style,
      fontFamily: SETTINGS_FAMILY[style.fontFamily ?? ''] ?? style.fontFamily,
      fontSize,
      lineHeight: (style.lineHeight ?? base) + (fontSize - base),
    };
  }
  return out as TypeScale;
}

/**
 * "Kolay okunur yazı": the interface and body face becomes Atkinson
 * Hyperlegible, whose look-alike letters stay distinct. Greetings and headings
 * keep Newsreader; only the Figtree runs swap, so the reader's opt-in reads
 * like a different body type, not a different product.
 */
const READABLE_FAMILY: Partial<Record<string, string>> = {
  'Figtree-Medium': 'Atkinson-Regular',
  'Figtree-SemiBold': 'Atkinson-Bold',
  'Figtree-Bold': 'Atkinson-Bold',
  'Figtree-ExtraBold': 'Atkinson-Bold',
};

export function easyReadType(scale: TypeScale): TypeScale {
  const out: Record<string, TextStyle> = {};
  for (const [name, style] of Object.entries(scale)) {
    out[name] = {
      ...style,
      fontFamily: READABLE_FAMILY[style.fontFamily ?? ''] ?? style.fontFamily,
    };
  }
  return out as TypeScale;
}
