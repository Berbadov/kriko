import { describe, expect, it } from 'vitest';

import { answerLanguage } from '../src/i18n/answer';

describe('answer language', () => {
  it('reads Turkish by its letters', () => {
    expect(answerLanguage("Renault Megane 4'te EDC şanzıman sarsıntısı bildiriliyor.", 'en')).toBe('tr');
  });

  it('reads Turkish written without diacritics', () => {
    expect(answerLanguage('Fiyat ve kaynak icin daha fazla bilgi var.', 'en')).toBe('tr');
  });

  it('keeps English answers English', () => {
    expect(answerLanguage('Owners report a green line after updates.', 'tr')).toBe('en');
  });

  it('falls back to the interface language for an empty answer', () => {
    expect(answerLanguage('   ', 'tr')).toBe('tr');
  });
});
