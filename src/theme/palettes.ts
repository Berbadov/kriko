/**
 * The three palettes a phone can carry, chosen at runtime.
 *
 * Paper and ink do the reading. The main brand colour is navy on paper and sky
 * on dark: it carries primary buttons including the send, links, active states
 * and meaningful icons. Amber is attention: the single call-to-action of a
 * screen or card, a comparison winner, a price move, a recall, a serious
 * finding, an unread count. Green is only good news: no reports, a completed
 * step. Blue is "To check".
 *
 * The names in the first half are the design system's roles; the aliases at the
 * bottom keep the older call sites on the same values while the phone moves to
 * the new vocabulary. Every palette carries exactly the same keys, which is
 * what makes `keyof typeof darkColors` one exact vocabulary.
 *
 * `paper` is the brief's light theme, `white` lifts it towards pure white, and
 * `dark` is the night palette. Translucent panes are certified on the page and
 * the card in `test-theme`.
 */

type PaletteCore = {
  ground: string;
  sheet: string;
  inset: string;
  raise: string;

  edge: string;
  edgeSoft: string;
  edgeStrong: string;
  edgeControl: string;

  /** Structural navy on light, sky on dark. */
  brand: string;
  brandStrong: string;
  brandDeep: string;
  /** Links, sources and "To check". */
  link: string;
  linkHover: string;
  onBrand: string;
  /** The composer's send: a soft warm clay, the one coloured control at the foot of a chat. */
  send: string;
  onSend: string;

  /** The one attention colour and its tonal ramp. */
  attention: string;
  attentionSoft: string;
  attentionWash: string;
  attentionInk: string;
  onAttention: string;

  positive: string;
  positiveSoft: string;
  check: string;
  checkSoft: string;
  serious: string;
  caution: string;
  priceUp: string;
  priceDown: string;

  /** A neutral current choice: never amber. */
  selected: string;
  selectedWash: string;

  /** The square-pixel ramp: navy on paper, sky after dark. */
  pixel1: string;
  pixel2: string;
  pixel3: string;
  pixel4: string;

  ink: string;
  ink2: string;
  ink3: string;

  glass: string;
  scrim: string;
  shadow: string;
  plate: string;
  rim: string;
  surfaceGlass: string;
  surfaceGlassStrong: string;
  surfaceGlassEdge: string;
};

function buildPalette(core: PaletteCore) {
  return {
    ...core,
    /* Older names, kept as aliases while the components move over. */
    surface: core.sheet,
    accent: core.link,
    accentDeep: core.brandDeep,
    accentDim: core.selected,
    accentSoft: core.selected,
    accentWash: core.selectedWash,
    accentHi: core.linkHover,
    onAccent: core.onBrand,
    pastel: core.brand,
    onPastel: core.onBrand,
    wash: core.selectedWash,
    ink4: core.ink3,
    fill: core.link,
    ok: core.positive,
    warn: core.attentionInk,
    risk: core.serious,
    riskWash: core.selectedWash,
  };
}

/** Night: a warm charcoal ground, a lifted card, warm white for primary controls and sky for links. */
export const darkColors = buildPalette({
  ground: '#1F1E1C',
  sheet: '#282725',
  inset: '#242321',
  raise: '#30302D',

  edge: 'rgba(242, 240, 234, 0.09)',
  edgeSoft: 'rgba(242, 240, 234, 0.05)',
  edgeStrong: 'rgba(242, 240, 234, 0.18)',
  edgeControl: '#7D7B76',

  brand: '#EEEDE7',
  brandStrong: '#FFFFFF',
  brandDeep: '#1E5C96',
  link: '#8DBDEB',
  linkHover: '#B3D3F2',
  onBrand: '#1F1E1C',
  send: '#CC6E45',
  onSend: '#FFFFFF',

  attention: '#FF8A1F',
  attentionSoft: 'rgba(255, 161, 68, 0.16)',
  attentionWash: 'rgba(255, 161, 68, 0.08)',
  attentionInk: '#FFC27A',
  onAttention: '#1A1206',

  positive: '#5FD3A0',
  positiveSoft: 'rgba(95, 211, 160, 0.12)',
  check: '#7CB8FF',
  checkSoft: 'rgba(124, 184, 255, 0.12)',
  serious: '#FFC27A',
  caution: '#FFC27A',
  priceUp: '#FFC27A',
  priceDown: '#5FD3A0',

  selected: 'rgba(255, 255, 255, 0.07)',
  selectedWash: 'rgba(255, 255, 255, 0.035)',

  pixel1: '#173A5B',
  pixel2: '#25618F',
  pixel3: '#4B95CF',
  pixel4: '#A8CFF0',

  ink: '#F2F0EA',
  ink2: '#BDBBB4',
  ink3: '#9E9C95',

  glass: '#282725',
  scrim: 'rgba(0, 0, 0, 0.55)',
  shadow: '#000000',
  plate: 'rgba(40, 39, 37, 0.96)',
  rim: 'rgba(255, 255, 255, 0.10)',
  surfaceGlass: 'rgba(40, 39, 37, 0.70)',
  surfaceGlassStrong: 'rgba(36, 35, 33, 0.90)',
  surfaceGlassEdge: 'rgba(255, 255, 255, 0.10)',
});

/** Paper: warm ivory under white cards, near-black ink for primary controls. */
export const paperColors = buildPalette({
  ground: '#F4F3EE',
  sheet: '#FFFFFF',
  inset: '#ECEBE4',
  raise: '#FFFFFF',

  edge: 'rgba(31, 30, 26, 0.09)',
  edgeSoft: 'rgba(31, 30, 26, 0.05)',
  edgeStrong: 'rgba(31, 30, 26, 0.18)',
  edgeControl: '#86847D',

  brand: '#1A1915',
  brandStrong: '#1F3A63',
  brandDeep: '#16304F',
  link: '#2A4A78',
  linkHover: '#1A1915',
  onBrand: '#FFFFFF',
  send: '#CC6E45',
  onSend: '#FFFFFF',

  attention: '#FF8A1F',
  attentionSoft: '#FFEED3',
  attentionWash: '#FFF8ED',
  attentionInk: '#9A3D00',
  onAttention: '#1A1206',

  positive: '#0B6B4F',
  positiveSoft: '#EAF7F0',
  check: '#1F3A63',
  checkSoft: 'rgba(31, 58, 99, 0.08)',
  serious: '#9A3D00',
  caution: '#9A3D00',
  priceUp: '#9A3D00',
  priceDown: '#0B6B4F',

  selected: 'rgba(31, 30, 26, 0.06)',
  selectedWash: 'rgba(31, 30, 26, 0.035)',

  pixel1: '#0B1020',
  pixel2: '#1F3A63',
  pixel3: '#4F6E9C',
  pixel4: '#A9B9D3',

  ink: '#1A1915',
  ink2: '#4A4842',
  ink3: '#68665F',

  glass: '#FFFFFF',
  scrim: 'rgba(0, 0, 0, 0.32)',
  shadow: 'rgba(0, 0, 0, 0.5)',
  plate: 'rgba(255, 255, 255, 0.96)',
  rim: 'rgba(255, 255, 255, 0.9)',
  surfaceGlass: 'rgba(255, 255, 255, 0.66)',
  surfaceGlassStrong: 'rgba(255, 255, 255, 0.90)',
  surfaceGlassEdge: 'rgba(31, 30, 26, 0.10)',
});

/** White: the light page lifted another step, cards pure white. */
export const whiteColors = buildPalette({
  ground: '#FAFAF7',
  sheet: '#FFFFFF',
  inset: '#F0EFEA',
  raise: '#FFFFFF',

  edge: 'rgba(31, 30, 26, 0.09)',
  edgeSoft: 'rgba(31, 30, 26, 0.05)',
  edgeStrong: 'rgba(31, 30, 26, 0.18)',
  edgeControl: '#86847D',

  brand: '#1A1915',
  brandStrong: '#1F3A63',
  brandDeep: '#16304F',
  link: '#2A4A78',
  linkHover: '#1A1915',
  onBrand: '#FFFFFF',
  send: '#CC6E45',
  onSend: '#FFFFFF',

  attention: '#FF8A1F',
  attentionSoft: '#FFEED3',
  attentionWash: '#FFF8ED',
  attentionInk: '#9A3D00',
  onAttention: '#1A1206',

  positive: '#0B6B4F',
  positiveSoft: '#EAF7F0',
  check: '#1F3A63',
  checkSoft: 'rgba(31, 58, 99, 0.08)',
  serious: '#9A3D00',
  caution: '#9A3D00',
  priceUp: '#9A3D00',
  priceDown: '#0B6B4F',

  selected: 'rgba(31, 30, 26, 0.05)',
  selectedWash: 'rgba(31, 30, 26, 0.03)',

  pixel1: '#0B1020',
  pixel2: '#1F3A63',
  pixel3: '#4F6E9C',
  pixel4: '#A9B9D3',

  ink: '#1A1915',
  ink2: '#4A4842',
  ink3: '#6E6C65',

  glass: '#FFFFFF',
  scrim: 'rgba(0, 0, 0, 0.30)',
  shadow: 'rgba(0, 0, 0, 0.5)',
  plate: 'rgba(255, 255, 255, 0.97)',
  rim: 'rgba(255, 255, 255, 0.9)',
  surfaceGlass: 'rgba(255, 255, 255, 0.72)',
  surfaceGlassStrong: 'rgba(255, 255, 255, 0.92)',
  surfaceGlassEdge: 'rgba(16, 20, 24, 0.12)',
});

export type Colors = { [K in keyof typeof darkColors]: string };

export const PALETTE_NAMES = ['dark', 'paper', 'white'] as const;
export type PaletteName = (typeof PALETTE_NAMES)[number];

export const palettes: Record<PaletteName, Colors> = {
  dark: darkColors,
  paper: paperColors,
  white: whiteColors,
};
