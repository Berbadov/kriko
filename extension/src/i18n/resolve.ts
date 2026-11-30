import { currencyForLocale, type Currency } from '@engine/currency';

export type Language = 'en' | 'tr';

/** Turkish only when Turkish is the browser's first preferred language. */
export function detectLanguage(languages: readonly string[]): Language {
  return /^tr(?:[-_]|$)/i.test(languages[0] ?? '') ? 'tr' : 'en';
}

/** The first locale that names a currency Kriko knows; null when the browser does not say. */
export function currencyFromLocales(locales: readonly string[]): Currency | null {
  for (const locale of locales) {
    const currency = currencyForLocale(locale);
    if (currency) return currency;
  }
  return null;
}

export function browserLanguages(): string[] {
  if (typeof navigator !== 'undefined' && Array.isArray(navigator.languages) && navigator.languages.length) {
    return [...navigator.languages];
  }
  if (typeof navigator !== 'undefined' && navigator.language) return [navigator.language];
  return [];
}

export function firstRunLanguage(): Language {
  return detectLanguage(browserLanguages());
}

export function firstRunCurrency(): Currency | null {
  return currencyFromLocales(browserLanguages());
}

/** The gateway's country, when the browser locales name no currency. */
export async function regionCurrency(gateway: string): Promise<Currency | null> {
  try {
    const response = await fetch(`${gateway.replace(/\/+$/, '')}/v1/region`, {
      headers: { 'Accept-Language': navigator.language ?? 'en' },
    });
    if (!response.ok) return null;
    const body = await response.json() as { country?: unknown };
    const country = typeof body.country === 'string' && /^[A-Za-z]{2}$/.test(body.country) ? body.country.toUpperCase() : '';
    return country ? currencyForLocale(`en-${country}`) : null;
  } catch {
    return null;
  }
}
