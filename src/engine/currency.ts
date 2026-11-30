/**
 * The reader's currency: the one prices and budgets are stated in. "auto" follows the phone's region (tr-TR is lira, de-DE euro,
 * en-GB pounds), then the market the gateway derived, then the interface language, then euro.
 *
 * Pure apart from reading the phone's locale, so the tests can pass one in.
 */

import { cachedMarketCountry } from './market';

/** The currencies the reader can choose: a short list, the common ones first. */
export const CURRENCIES = [
  'TRY', 'EUR', 'USD', 'GBP', 'CHF', 'PLN', 'SEK', 'NOK', 'DKK', 'CZK', 'HUF', 'RON', 'JPY', 'CAD', 'AUD',
] as const;

export type Currency = (typeof CURRENCIES)[number];
export type CurrencyChoice = 'auto' | Currency;

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value);
}

export function normalizeCurrencyChoice(value: unknown): CurrencyChoice {
  return isCurrency(value) ? value : 'auto';
}

/** Region (ISO 3166) to currency, for the regions whose people the app serves. */
const REGION_CURRENCY: Readonly<Record<string, Currency>> = {
  TR: 'TRY', CY: 'EUR',
  DE: 'EUR', AT: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', PT: 'EUR', NL: 'EUR', BE: 'EUR', LU: 'EUR',
  IE: 'EUR', FI: 'EUR', GR: 'EUR', SK: 'EUR', SI: 'EUR', EE: 'EUR', LV: 'EUR', LT: 'EUR', MT: 'EUR', HR: 'EUR',
  GB: 'GBP', US: 'USD', CH: 'CHF', LI: 'CHF', PL: 'PLN', SE: 'SEK', NO: 'NOK', DK: 'DKK', CZ: 'CZK',
  HU: 'HUF', RO: 'RON', JP: 'JPY', CA: 'CAD', AU: 'AUD',
};

/** Language to currency, when the locale carries no region. */
const LANGUAGE_CURRENCY: Readonly<Record<string, Currency>> = {
  tr: 'TRY', de: 'EUR', fr: 'EUR', it: 'EUR', es: 'EUR', pt: 'EUR', nl: 'EUR', fi: 'EUR', el: 'EUR',
  pl: 'PLN', sv: 'SEK', nb: 'NOK', no: 'NOK', da: 'DKK', cs: 'CZK', hu: 'HUF', ro: 'RON', ja: 'JPY',
};

/** The phone's locale tag (for example `tr-TR`), or '' where it cannot be read. */
export function deviceLocale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale ?? '';
  } catch {
    return '';
  }
}

/** The currency a country uses, or null when it is not one we list. */
export function currencyForRegion(region: string | null | undefined): Currency | null {
  const code = (region ?? '').trim().toUpperCase();
  return code ? REGION_CURRENCY[code] ?? null : null;
}

/** The currency a locale tag implies, or null when it implies none we list. */
export function currencyForLocale(locale: string): Currency | null {
  const parts = locale.replace('_', '-').split('-');
  const language = (parts[0] ?? '').toLowerCase();
  const region = parts.slice(1).find((part) => /^[A-Za-z]{2}$/.test(part))?.toUpperCase();
  if (region && REGION_CURRENCY[region]) return REGION_CURRENCY[region];
  return LANGUAGE_CURRENCY[language] ?? null;
}

/**
 * The currency to use: the reader's choice, or for "auto" the phone's region,
 * then the market the gateway derived, then the interface language, then euro.
 */
export function resolveCurrency(
  choice: CurrencyChoice | undefined,
  uiLanguage?: string,
  locale: string = deviceLocale(),
  marketCountry: string = cachedMarketCountry(),
): Currency {
  if (choice && choice !== 'auto') return choice;
  const region = locale.replace('_', '-').split('-')
    .slice(1)
    .find((part) => /^[A-Za-z]{2}$/.test(part))
    ?.toUpperCase();
  const byRegion = currencyForRegion(region);
  if (byRegion) return byRegion;
  const byMarket = currencyForRegion(marketCountry);
  if (byMarket) return byMarket;
  const language = (locale.replace('_', '-').split('-')[0] ?? '').toLowerCase();
  return LANGUAGE_CURRENCY[language] ?? (uiLanguage ? LANGUAGE_CURRENCY[uiLanguage] : undefined) ?? 'EUR';
}
