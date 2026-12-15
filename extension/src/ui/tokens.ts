import { gap, radius } from '../../../src/theme/tokens';

export type ThemeMode = 'light' | 'dark';
export type TransparencyMode = 'solid' | 'subtle' | 'glass';

/** The UI v5 roles: Cobalt on a near-black or a cool paper ground. */
export type Palette = {
  ground: string;
  sheet: string;
  inset: string;
  raise: string;
  edge: string;
  edgeSoft: string;
  edgeStrong: string;
  edgeControl: string;
  ink: string;
  ink2: string;
  ink3: string;
  brand: string;
  brandStrong: string;
  onBrand: string;
  bubble: string;
  link: string;
  linkHover: string;
  send: string;
  onSend: string;
  attention: string;
  attentionSoft: string;
  attentionWash: string;
  attentionInk: string;
  onAttention: string;
  positive: string;
  positiveSoft: string;
  serious: string;
  check: string;
  checkSoft: string;
  selected: string;
  selectedWash: string;
  hover: string;
  pixel1: string;
  pixel2: string;
  pixel3: string;
  pixel4: string;
  scrim: string;
  shadow: string;
};

/** Fills under white text use a darker Cobalt than the accent, so the text reaches 4.5:1. */
const dark: Palette = {
  ground: '#0B0B0C',
  sheet: '#18181B',
  inset: '#232327',
  raise: '#202024',
  edge: 'rgba(255, 255, 255, 0.085)',
  edgeSoft: 'rgba(255, 255, 255, 0.06)',
  edgeStrong: 'rgba(255, 255, 255, 0.16)',
  edgeControl: '#6C6E75',
  ink: '#F4F4F5',
  ink2: '#B6B8BD',
  ink3: '#989AA0',
  brand: '#3457F0',
  brandStrong: '#2C46D4',
  onBrand: '#FFFFFF',
  bubble: '#2C46D4',
  link: '#8CA2FF',
  linkHover: '#B4C2FF',
  send: '#3457F0',
  onSend: '#FFFFFF',
  attention: '#FFB45E',
  attentionSoft: 'rgba(255, 180, 94, 0.16)',
  attentionWash: 'rgba(255, 180, 94, 0.08)',
  attentionInk: '#FFC27A',
  onAttention: '#1A1206',
  positive: '#3DDC97',
  positiveSoft: 'rgba(61, 220, 151, 0.12)',
  serious: '#FFC27A',
  check: '#8CA2FF',
  checkSoft: 'rgba(74, 109, 255, 0.14)',
  selected: 'rgba(74, 109, 255, 0.16)',
  selectedWash: 'rgba(74, 109, 255, 0.08)',
  hover: 'rgba(244, 244, 245, 0.06)',
  pixel1: '#1B2B4B',
  pixel2: '#3F5D8E',
  pixel3: '#6E96C8',
  pixel4: '#D6E4F5',
  scrim: 'rgba(0, 0, 0, 0.55)',
  shadow: '#000000',
};

const paper: Palette = {
  ground: '#F7F7F8',
  sheet: '#FFFFFF',
  inset: '#EDEDF0',
  raise: '#FFFFFF',
  edge: 'rgba(10, 12, 16, 0.08)',
  edgeSoft: 'rgba(10, 12, 16, 0.06)',
  edgeStrong: 'rgba(10, 12, 16, 0.16)',
  edgeControl: '#8A8D95',
  ink: '#111214',
  ink2: '#4D5058',
  ink3: '#5F626A',
  brand: '#2F55E6',
  brandStrong: '#2445C4',
  onBrand: '#FFFFFF',
  bubble: '#2F55E6',
  link: '#2647D0',
  linkHover: '#111214',
  send: '#2F55E6',
  onSend: '#FFFFFF',
  attention: '#FF8A1F',
  attentionSoft: '#FFEED3',
  attentionWash: '#FFF8ED',
  attentionInk: '#9A3D00',
  onAttention: '#1A1206',
  positive: '#0B6B4F',
  positiveSoft: '#EAF7F0',
  serious: '#9A3D00',
  check: '#2647D0',
  checkSoft: 'rgba(47, 85, 230, 0.08)',
  selected: 'rgba(47, 85, 230, 0.10)',
  selectedWash: 'rgba(47, 85, 230, 0.05)',
  hover: 'rgba(17, 18, 20, 0.05)',
  pixel1: '#1B2B4B',
  pixel2: '#3F5D8E',
  pixel3: '#6E96C8',
  pixel4: '#D6E4F5',
  scrim: 'rgba(10, 12, 16, 0.32)',
  shadow: 'rgba(20, 30, 60, 0.45)',
};

export function paletteFor(mode: ThemeMode): Palette {
  return mode === 'dark' ? dark : paper;
}

/** Puts the theme and transparency mode on the document root so the body and every surface inherit them. */
export function applyTheme(mode: ThemeMode, transparency: TransparencyMode = 'subtle'): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(cssVars(mode))) root.style.setProperty(name, value);
  root.dataset.theme = mode;
  root.dataset.transparency = transparency;
  root.style.colorScheme = mode;
}

export function cssVars(mode: ThemeMode): Record<string, string> {
  const colors = paletteFor(mode);
  return {
    '--ground': colors.ground,
    '--sheet': colors.sheet,
    '--inset': colors.inset,
    '--raise': colors.raise,
    '--edge': colors.edge,
    '--edge-soft': colors.edgeSoft,
    '--edge-strong': colors.edgeStrong,
    '--edge-control': colors.edgeControl,
    '--ink': colors.ink,
    '--ink-2': colors.ink2,
    '--ink-3': colors.ink3,
    '--brand': colors.brand,
    '--brand-strong': colors.brandStrong,
    '--on-brand': colors.onBrand,
    '--bubble': colors.bubble,
    '--link': colors.link,
    '--link-hover': colors.linkHover,
    '--send': colors.send,
    '--on-send': colors.onSend,
    '--attention': colors.attention,
    '--attention-soft': colors.attentionSoft,
    '--attention-wash': colors.attentionWash,
    '--attention-ink': colors.attentionInk,
    '--on-attention': colors.onAttention,
    '--positive': colors.positive,
    '--positive-soft': colors.positiveSoft,
    '--serious': colors.serious,
    '--check': colors.check,
    '--check-soft': colors.checkSoft,
    '--selected': colors.selected,
    '--selected-wash': colors.selectedWash,
    '--hover': colors.hover,
    '--pixel-1': colors.pixel1,
    '--pixel-2': colors.pixel2,
    '--pixel-3': colors.pixel3,
    '--pixel-4': colors.pixel4,
    '--scrim': colors.scrim,
    '--shadow': colors.shadow,
    '--radius-s': `${radius.s}px`,
    '--radius-m': `${radius.m}px`,
    '--radius-l': `${radius.l}px`,
    '--radius-pill': `${radius.pill}px`,
    '--gap-1': `${gap[1]}px`,
    '--gap-2': `${gap[2]}px`,
    '--gap-3': `${gap[3]}px`,
    '--gap-4': `${gap[4]}px`,
    '--gap-5': `${gap[5]}px`,
    '--gap-6': `${gap[6]}px`,
  };
}
