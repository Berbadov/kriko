import { darkColors, paperColors, type Colors } from '../../../src/theme/palettes';
import { gap, radius } from '../../../src/theme/tokens';

export type ThemeMode = 'light' | 'dark';
export type TransparencyMode = 'solid' | 'subtle' | 'glass';

/** The spec board's two contrast fixes, kept beside the palette they patch. */
export const INK3_LIGHT = '#68665F';
export const EDGE_CONTROL_DARK = '#7D7B76';

export function paletteFor(mode: ThemeMode): Colors {
  const colors = mode === 'dark' ? darkColors : paperColors;
  return mode === 'dark' ? { ...colors, edgeControl: EDGE_CONTROL_DARK } : { ...colors, ink3: INK3_LIGHT };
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
