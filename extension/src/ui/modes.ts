import { ASK_MODES, type AskMode } from '@engine/modes';

/** The composer's choices are the engine's modes; Auto lets the engine infer. */
export const COMPOSER_MODES = ASK_MODES;
export type ComposerMode = AskMode;

export function askModeOf(mode: ComposerMode): AskMode {
  return mode;
}

export function modeLabel(mode: ComposerMode, language: 'en' | 'tr'): string {
  const labels: Record<ComposerMode, { en: string; tr: string }> = {
    auto: { en: 'Auto', tr: 'Otomatik' },
    find: { en: 'Find', tr: 'Bul' },
    alternative: { en: 'Alternative', tr: 'Alternatif' },
    research: { en: 'Research', tr: 'Araştır' },
    shops: { en: 'Shops', tr: 'Mağazalar' },
  };
  return labels[mode][language];
}

export function modeHint(mode: ComposerMode, language: 'en' | 'tr'): string {
  const hints: Record<ComposerMode, { en: string; tr: string }> = {
    auto: { en: 'Lets Kriko choose the job', tr: 'İşi Kriko seçer' },
    find: { en: 'Finds products to buy', tr: 'Alınacak ürünleri bulur' },
    alternative: { en: 'Suggests another product', tr: 'Yerine başka ürün önerir' },
    research: { en: 'Checks what is known to go wrong', tr: 'Bilinen sorunları araştırır' },
    shops: { en: 'Looks for shops nearby', tr: 'Yakındaki mağazaları bulur' },
  };
  return hints[mode][language];
}
