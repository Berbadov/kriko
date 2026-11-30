/**
 * Whether a product search result may be shown as a product, and what the
 * model is told about it.
 *
 * A search result is a title and a link. The page behind it can sell something
 * else (a sibling model, a category page), be sold out, or cost more than the
 * reader said they would pay. Showing it anyway names one product and opens
 * another, or offers what cannot be bought. So the page's own facts, read from
 * its structured data, decide: a result that fails any of them stays a plain
 * source, never a card or an inline product, and the model is told why.
 *
 * Pure: the page facts come in, the verdict goes out.
 */

import { looksSoldOut } from './priceTrackingCore';
import { isAccessoryTitle, namesProduct, productCodes, sameVariant } from './productMentions';
import { priceFigures, type ProductMetadata } from './products';
import type { ResearchBudget } from './researchPreferences';

export interface ListingVerdict {
  /** May stand as a product card and an inline product. */
  card: boolean;
  /** Why not, in words for the model; empty when it may. */
  problem: string;
  /** What the page says, for the model to read beside the result. */
  facts: Record<string, string | boolean>;
}

/** Whether the title a search gave and the name the page gives are one product. */
export function sameListing(hitTitle: string, pageName: string): boolean {
  if (!hitTitle.trim() || !pageName.trim()) return true;
  if (!((namesProduct(hitTitle, pageName) || namesProduct(pageName, hitTitle)) && sameVariant(hitTitle, pageName))) return false;
  // Shared words alone ("Bluetooth Kulaklık") are what every earbud is called. When both
  // names carry model codes and not one is the same, they are two products: the page
  // behind "Torima STN-28" that sells the "HD90".
  const wanted = productCodes(hitTitle);
  const found = productCodes(pageName);
  if (wanted.size && found.size && ![...wanted].some((code) => found.has(code))) return false;
  return true;
}

/** Titles shops give a whole category or a search, not one product: "Oppo Fiyatları ve Modelleri". */
// Not `\b`: JavaScript does not count "ı", "ç" or "ü" as word characters, so it fails beside them.
const LISTING_TITLE = /(?:^|[^a-zçğıöşü0-9])(?:fiyatlar[ıi]|modeller[iı]\s+ve\s+fiyatlar[ıi]|modeller[iı]\s*[,|]|ortalama\s+fiyat|çeşitleri|tüm\s+ürünler|kategori(?:si|ler)?|prices?\s+(?:and|&)\s+models|all\s+products|best\s+\w+(?:\s+\w+)?\s+(?:of|in)\s+20\d\d)(?![a-zçğıöşü])/i;
/** Paths shops give a category, a search or a list. */
const LISTING_PATH = /\/(?:kategori|category|categories|ara|arama|search|sr|liste|list|collections?|brands?|markalar|c|b)(?:\/|$)|[?&](?:q|query|k|s|text|search)=|-(?:c|x|b)-[a-z]{0,2}\d+\/?$/i;

/** Whether a result is a category, search or list page, not one product's. */
export function looksLikeListingPage(title: string, url: string): boolean {
  if (LISTING_TITLE.test(title)) return true;
  try {
    const parsed = new URL(url);
    return LISTING_PATH.test(`${parsed.pathname}${parsed.search}`);
  } catch {
    return false;
  }
}

/** Titles and paths of news, launches and roundups: they can inform, never sell. */
const ARTICLE_TITLE = /(?:^|[^a-zçğıöşü0-9])(?:a\s+lansat|a\s+anun[tț]at|lanseaz[ăa]|unveils?|announces?|announced|launches|launched|hands[- ]on|first\s+look|haber(?:ler)?|inceleme|news|press\s+release|round[- ]?up)(?![a-zçğıöşü0-9])/i;
const ARTICLE_PATH = /(?:^|\/)(?:news|haber|haberler|blog|article|articles|makale|inceleme|deals?|offers?|coupons?|kampanya|firsat|indirim|201\d|202\d)(?:\/|$)/i;

/** Whether a result is a news, comparison or deal page, in any language we see shops in. */
export function looksLikeArticlePage(title: string, url: string): boolean {
  if (ARTICLE_TITLE.test(title)) return true;
  try {
    const parsed = new URL(url);
    return ARTICLE_PATH.test(parsed.pathname);
  } catch {
    return false;
  }
}

/** Titles that compare products or round up deals: a product card's title is one product. */
const COMPARISON_TITLE = /(?:^|[^a-zçğıöşü0-9])(?:vs\.?|versus|comparison|compared|kar[şs][ıi]la[şs]t[ıi]r(?:ma)?|price\s+drops?|drops?\b[^.]{0,60}\b(?:back|low|price)\b|deals?|best\s+.{0,30}\bdeals|f[ıi]rsat|indirim|kampanya)(?![a-zçğıöşü0-9])/i;

/** Deal aggregators and comparison apps: they point at products, they do not sell one. */
const AGGREGATOR_HOSTS = [
  'flipifyapp.com', 'slickdeals.net', 'dealnews.com', 'retailmenot.com', 'couponfollow.com',
  'honey.com', 'joinhoney.com', 'pricehistoryapp.com',
];

/** Whether the host is a deal or comparison aggregator rather than a shop. */
export function isAggregatorHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return AGGREGATOR_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

/** Words that say a listing is not new. */
const USED_LISTING = /(?:^|[^a-zçğıöşü])(?:refurbished|renewed|pre-?owned|second[- ]hand|open[- ]box|yenilenmi[sş]|ikinci\s+el|kullan[ıi]lm[ıi][sş])(?![a-zçğıöşü])/i;

/** Whether a title or snippet offers a used, refurbished or open-box product. */
export function looksUsed(text: string): boolean {
  return USED_LISTING.test(text);
}

/** What else a search result said beside its title: its snippet, and whether used ones are welcome. */
export interface ListingExtras {
  snippet?: string;
  includeUsed?: boolean;
  /**
   * A card the reader can tap and buy from: it must be one product page that
   * states a price, not an article, a comparison or a deal aggregator.
   */
  singleProduct?: boolean;
}

/**
 * The verdict for one result. `metadata` is null when the page could not be
 * read (a shop that blocks it, a timeout): nothing contradicts the result then,
 * so it stays as it was, unless its title or address says it is a category or
 * search page, and the model is told nothing was verified.
 */
export function judgeListing(
  hitTitle: string,
  metadata: ProductMetadata | null,
  budget: ResearchBudget | null,
  url = '',
  extras: ListingExtras = {},
): ListingVerdict {
  const facts: Record<string, string | boolean> = {};
  // What the search itself said: a category, a news article or a used offer
  // needs no page read to be ruled out.
  const said = `${hitTitle}\n${extras.snippet ?? ''}`;
  if (url && looksLikeListingPage(hitTitle, url)) {
    return { card: false, problem: 'it is a category, search or list page, not one product', facts };
  }
  if (url && looksLikeArticlePage(hitTitle, url)) {
    return { card: false, problem: 'it is a news article, not a page that sells one product', facts };
  }
  if (extras.singleProduct === true) {
    if (COMPARISON_TITLE.test(hitTitle)) {
      return { card: false, problem: 'it compares products or rounds up deals, not one product', facts };
    }
    if (url && isAggregatorHost(url)) {
      return { card: false, problem: 'it is a deal or comparison site, not a shop that sells one product', facts };
    }
  }
  if (extras.includeUsed !== true && looksUsed(`${said}\n${metadata?.name ?? ''}`)) {
    return { card: false, problem: 'it is a used or refurbished listing, and the reader asked for new ones', facts };
  }
  if (metadata?.inStock !== true && looksSoldOut({ title: hitTitle, snippet: extras.snippet ?? '', pageText: '' })) {
    return { card: false, problem: 'the search result says it is sold out', facts };
  }
  if (!metadata || !metadata.price) {
    // No price on the page to prove it is one product: a category page shows up here.
    if (extras.singleProduct === true && !metadata?.price) {
      return { card: false, problem: 'the page did not state a price for one product', facts };
    }
    if (url && looksLikeListingPage(hitTitle, url) && !metadata?.name) {
      return { card: false, problem: 'it is a category or search page, not one product', facts };
    }
    if (!metadata) return { card: true, problem: '', facts };
  }
  if (metadata.name) facts.product_page_name = metadata.name;
  if (metadata.price) facts.price = metadata.price;
  if (metadata.inStock !== undefined) facts.in_stock = metadata.inStock;

  if (metadata.inStock === false) {
    return { card: false, problem: 'the page says it is out of stock', facts };
  }
  // A case or a cable for the product is not the product. The page's name only: a
  // search title can hold "stand" or "filter" as part of a real product's name.
  if (metadata.name && isAccessoryTitle(metadata.name) && !isAccessoryTitle(hitTitle)) {
    return { card: false, problem: `the page sells "${metadata.name}", an accessory, not the product`, facts };
  }
  if (metadata.name && !sameListing(hitTitle, metadata.name)) {
    return {
      card: false,
      problem: `the page sells "${metadata.name}", which is not the product its search title names`,
      facts,
    };
  }
  const figures = priceFigures(metadata.price);
  if (budget && figures && figures.currency === budget.currency) {
    const over = figures.amount > budget.max;
    facts.over_budget = over;
    if (over) {
      return {
        card: false,
        problem: `it costs ${metadata.price}, above the reader's limit of ${Math.round(budget.max)} ${budget.currency}`,
        facts,
      };
    }
  }
  return { card: true, problem: '', facts };
}
