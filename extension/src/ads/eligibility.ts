import type { SponsorContext } from '../providers/types';
import type { SponsorAd } from './provider';

function fold(value: string): string {
  return value
    .toLocaleLowerCase('en')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mentions(haystack: string, needle: string): boolean {
  const word = fold(needle);
  if (word.length < 3) return false;
  const singular = word.replace(/s$/, '');
  return ` ${haystack} `.includes(` ${word} `) || ` ${haystack} `.includes(` ${singular} `);
}

/**
 * A sponsor may only appear beside an answer whose product/brand/category it
 * does not name, and never beside an answer whose context is unknown.
 */
export function sponsorEligible(ad: SponsorAd, context: SponsorContext): boolean {
  if (!context.category && context.brands.length === 0) return false;
  const haystack = fold([ad.headline, ad.content, ad.cta, ad.campaignType, ad.linkDomain].join(' '));
  if (context.brands.some((brand) => mentions(haystack, brand))) return false;
  if (context.category && mentions(haystack, context.category.replace(/-/g, ' '))) return false;
  return true;
}
