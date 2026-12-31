/**
 * The reader's market: the country whose shops, prices and marketplaces this
 * turn should prefer. The gateway derives it from the connection on session
 * open; without that answer the phone's locale decides, and with neither the
 * market is unknown.
 *
 * Pure apart from the small cache the store fills when a session opens, so the
 * tests can pass a country and a locale in.
 */

import { deviceRegion, regionFromLocale } from './account';

export type MarketSource = 'gateway' | 'locale' | 'unknown';

export interface Market {
  /** ISO 3166-1 alpha-2, or '' when neither the gateway nor the locale knows. */
  country: string;
  /** The country in English, for the research brief. */
  name: string;
  source: MarketSource;
}

/** Countries where Yandex Maps is the stronger local provider. */
const YANDEX_FIRST = new Set([
  'TR', 'RU', 'BY', 'KZ', 'UZ', 'AZ', 'AM', 'GE', 'KG', 'TJ', 'TM', 'MD',
]);

/** The names a research brief reads best. */
const COUNTRY_NAMES: Readonly<Record<string, string>> = {
  TR: 'Türkiye',
  DE: 'Germany',
  FR: 'France',
  GB: 'the United Kingdom',
  US: 'the United States',
  RU: 'Russia',
  BY: 'Belarus',
  KZ: 'Kazakhstan',
  UZ: 'Uzbekistan',
  AZ: 'Azerbaijan',
  AM: 'Armenia',
  GE: 'Georgia',
  KG: 'Kyrgyzstan',
  TJ: 'Tajikistan',
  TM: 'Turkmenistan',
  MD: 'Moldova',
  NL: 'the Netherlands',
  BE: 'Belgium',
  IT: 'Italy',
  ES: 'Spain',
  PT: 'Portugal',
  PL: 'Poland',
  SE: 'Sweden',
  NO: 'Norway',
  DK: 'Denmark',
  FI: 'Finland',
  CH: 'Switzerland',
  AT: 'Austria',
  IE: 'Ireland',
  GR: 'Greece',
  CZ: 'Czechia',
  HU: 'Hungary',
  RO: 'Romania',
  JP: 'Japan',
  CA: 'Canada',
  AU: 'Australia',
};

/** Storefront domains that belong to one market; a foreign one is demoted. */
export const MARKET_STOREFRONTS: Readonly<Record<string, readonly string[]>> = {
  TR: [
    'trendyol.com', 'hepsiburada.com', 'n11.com', 'amazon.com.tr', 'akakce.com', 'cimri.com',
    'sahibinden.com', 'arabam.com', 'teknosa.com', 'mediamarkt.com.tr', 'vatanbilgisayar.com',
  ],
  DE: [
    'amazon.de', 'ebay.de', 'otto.de', 'mediamarkt.de', 'saturn.de', 'idealo.de', 'check24.de',
    'kleinanzeigen.de',
  ],
  FR: ['amazon.fr', 'cdiscount.com', 'fnac.com', 'darty.com', 'leboncoin.fr', 'idealo.fr'],
  GB: ['amazon.co.uk', 'ebay.co.uk', 'argos.co.uk', 'currys.co.uk', 'johnlewis.com', 'ao.com'],
  US: ['amazon.com', 'ebay.com', 'walmart.com', 'bestbuy.com', 'target.com', 'newegg.com', 'etsy.com'],
};

/** Markets the app names a storefront list for, in a stable order. */
const NAMED_MARKETS = Object.keys(MARKET_STOREFRONTS);

/** The list used when the market has none of its own. */
const DEFAULT_STOREFRONTS = [
  'amazon.com', 'ebay.com', 'aliexpress.com', 'trendyol.com', 'hepsiburada.com', 'n11.com',
  'walmart.com', 'etsy.com', 'alza.cz', 'mediamarkt.de', 'bestbuy.com',
];

/** Every marketplace host, so a shop page is never mistaken for evidence. */
const ALL_STOREFRONTS = new Set([
  ...DEFAULT_STOREFRONTS,
  ...NAMED_MARKETS.flatMap((market) => MARKET_STOREFRONTS[market]),
]);

let cachedCountry = '';

/** A country code the app can use, or '' for unknown or placeholder answers. */
export function normalizeCountry(value: unknown): string {
  if (typeof value !== 'string') return '';
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'T1') return '';
  return code;
}

/** The country in English, falling back to its code. */
export function marketName(country: string): string {
  return COUNTRY_NAMES[country] ?? country;
}

/**
 * The market for this launch: the gateway's country first, then the phone's
 * locale, then nothing.
 */
export function marketFrom(gatewayCountry: unknown, locale: string = deviceRegion()): Market {
  const fromGateway = normalizeCountry(gatewayCountry);
  if (fromGateway) return { country: fromGateway, name: marketName(fromGateway), source: 'gateway' };
  const fromLocale = normalizeCountry(locale) || regionFromLocale(locale);
  if (/^[A-Z]{2}$/.test(fromLocale)) return { country: fromLocale, name: marketName(fromLocale), source: 'locale' };
  return { country: '', name: '', source: 'unknown' };
}

/** Keep the country a session open returned; '' clears it. */
export function rememberMarketCountry(value: unknown): string {
  cachedCountry = normalizeCountry(value);
  return cachedCountry;
}

/** The country the last session open returned, or '' before one. */
export function cachedMarketCountry(): string {
  return cachedCountry;
}

/** This launch's market, from the cached gateway answer and the phone's locale. */
export function currentMarket(): Market {
  return marketFrom(cachedCountry);
}

/** Yandex first in Türkiye and the CIS, Google first everywhere else. */
export function mapProviderOrder(country: string): ('google' | 'yandex')[] {
  return YANDEX_FIRST.has(country) ? ['yandex', 'google'] : ['google', 'yandex'];
}

/** The storefronts a market's shopping search should favour. */
export function marketplaceHosts(country: string): readonly string[] {
  return MARKET_STOREFRONTS[country] ?? DEFAULT_STOREFRONTS;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function matchesHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** True for any shop page the app treats as a listing rather than evidence. */
export function isMarketplaceHost(url: string): boolean {
  const host = hostOf(url);
  if (!host) return false;
  for (const domain of ALL_STOREFRONTS) if (matchesHost(host, domain)) return true;
  return false;
}

/** The market a storefront explicitly belongs to, or '' when it is generic. */
export function storefrontMarket(url: string): string {
  const host = hostOf(url);
  if (!host) return '';
  for (const market of NAMED_MARKETS) {
    if (MARKET_STOREFRONTS[market].some((domain) => matchesHost(host, domain))) return market;
  }
  return '';
}

/** True for a storefront of another named market, which may not ship here. */
export function isForeignStorefront(url: string, country: string): boolean {
  const owner = storefrontMarket(url);
  return Boolean(owner && country && owner !== country);
}

/**
 * Keep every listing, but put a foreign market's storefronts last when a local
 * one is in the list. With no local listing the order is left alone.
 */
export function rankListingsByMarket<T extends { url: string }>(rows: readonly T[], country: string): T[] {
  if (!country) return [...rows];
  const local = rows.some((row) => !isForeignStorefront(row.url, country));
  if (!local) return [...rows];
  return rows
    .map((row, index) => ({ row, index, rank: isForeignStorefront(row.url, country) ? 1 : 0 }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.row);
}
