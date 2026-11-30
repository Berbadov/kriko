/**
 * Search hits, ordered for a question about problems: what owners wrote comes
 * first (forums, Reddit, review sites) and shop listings come last. A query that
 * is not looking for problems, such as a price or a spec, keeps the engine's order.
 *
 * Pure text in, hits out: no React and no providers here, so the offline suite
 * can run it under plain Node.
 */

export type SourceKind = 'community' | 'neutral' | 'shop';

/** Forum, Q&A and review sites: what owners wrote, not what a shop sells. */
const COMMUNITY_DOMAINS = [
  'reddit.com', 'quora.com', 'stackexchange.com', 'stackoverflow.com', 'superuser.com',
  'serverfault.com', 'askubuntu.com', 'sikayetvar.com', 'technopat.net', 'donanimhaber.com',
  'eksisozluk.com', 'trustpilot.com', 'ifixit.com',
];

/** Retail sites that list products under one domain. */
const SHOP_DOMAINS = [
  'aliexpress.com', 'trendyol.com', 'hepsiburada.com', 'n11.com', 'sahibinden.com', 'teknosa.com',
  'vatanbilgisayar.com', 'walmart.com', 'bestbuy.com', 'akakce.com', 'cimri.com',
];

/** Retail brands that sell under a domain per country: amazon.de, ebay.co.uk, amazon.com.tr. */
const SHOP_BRANDS = ['amazon', 'ebay', 'mediamarkt', 'idealo'];

/** A host label that marks a forum on any site: forum.example.com, community.example.com. */
const COMMUNITY_LABELS = ['forum', 'forums', 'community', 'discuss'];

/** A path segment that marks a discussion page on any site: /forum/..., /threads/... */
const COMMUNITY_SEGMENTS = [
  'forum', 'forums', 'thread', 'threads', 'topic', 'community', 'discussion', 'discussions',
];

/** English words that ask about problems, each matched as a whole word. */
const PROBLEM_WORDS = [
  'problem', 'problems', 'issue', 'issues', 'fault', 'faults', 'faulty', 'defect', 'defects',
  'failure', 'failures', 'failing', 'broken', 'complaint', 'complaints', 'recall', 'reliability',
  'forum', 'reddit', 'stopped working',
];

/** Turkish stems that ask about problems; a stem also matches its suffixed forms (sorun, sorunları). */
const PROBLEM_STEMS = [
  'sorun', 'arıza', 'şikayet', 'kronik', 'bozuldu', 'bozulma', 'geri çağırma', 'kullanıcı yorumları',
];

/** Turkish letters and the combining dot, folded to plain ASCII so typed and printed forms match. */
const TURKISH_FOLD: Readonly<Record<string, string>> = {
  'ı': 'i', 'ş': 's', 'ç': 'c', 'ğ': 'g', 'ö': 'o', 'ü': 'u', '̇': '',
};

/** Lowercase text with the Turkish letters folded to plain ones. */
function fold(text: string): string {
  return text.replace(/[ışçğöü̇]/g, (char) => TURKISH_FOLD[char]);
}

/** A phrase with any run of spaces between its words. */
function phrase(text: string): string {
  return text.split(' ').join('\\s+');
}

/** A word, not a fragment: no letter or digit may sit right before it or right after it. */
const WORD_START = '(?:^|[^\\p{L}\\p{N}])';
const WORD_END = '(?![\\p{L}\\p{N}])';

const PROBLEM_PATTERN = new RegExp(
  [
    ...PROBLEM_WORDS.map((word) => `${WORD_START}${phrase(word)}${WORD_END}`),
    ...PROBLEM_STEMS.map((stem) => `${WORD_START}${phrase(fold(stem))}`),
  ].join('|'),
  'u',
);

/** The domain itself or any subdomain of it, on a label boundary. */
export function isHostUnder(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** A brand label, then a country domain of one label (amazon.de) or two (amazon.co.uk). */
function isShopBrand(labels: readonly string[]): boolean {
  return labels.some((label, index) => {
    if (!SHOP_BRANDS.includes(label)) return false;
    const rest = labels.slice(index + 1);
    return rest.length === 1 || (rest.length === 2 && rest[1].length === 2);
  });
}

/** The parsed URL, or null when the text is not one. */
function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
 * The kind of site a URL points to, from its host and its path. A community
 * rule wins over a shop rule, so an Amazon forum thread counts as community.
 * Never throws: a URL it cannot read is neutral.
 */
export function sourceKind(url: string): SourceKind {
  const parsed = parse(url);
  if (!parsed) return 'neutral';
  const host = parsed.hostname.replace(/\.$/, '');
  if (!host) return 'neutral';

  const labels = host.split('.');
  const segments = parsed.pathname.toLowerCase().split('/');
  const community = COMMUNITY_DOMAINS.some((domain) => isHostUnder(host, domain))
    || labels.some((label) => COMMUNITY_LABELS.includes(label))
    || segments.some((segment) => COMMUNITY_SEGMENTS.includes(segment));
  if (community) return 'community';

  const shop = SHOP_DOMAINS.some((domain) => isHostUnder(host, domain)) || isShopBrand(labels);
  return shop ? 'shop' : 'neutral';
}

/**
 * True when the query asks about problems, in English or Turkish and in any
 * letter case. Plain and Turkish lowercasing are both tried, because "I" and
 * "İ" lowercase differently in Turkish.
 */
export function hasProblemIntent(query: string): boolean {
  const readings = [query.toLocaleLowerCase('tr'), query.toLowerCase()];
  return readings.some((reading) => PROBLEM_PATTERN.test(fold(reading)));
}

/**
 * The hits in the order a problem query wants: community, then neutral, then
 * shop, each group in the engine's own order. A query without problem intent
 * keeps the order. Returns a new array; the hits are the same objects.
 */
export function rankHits<T extends { url: string }>(query: string, hits: readonly T[]): T[] {
  if (!hasProblemIntent(query)) return [...hits];
  const groups: Record<SourceKind, T[]> = { community: [], neutral: [], shop: [] };
  for (const hit of hits) groups[sourceKind(hit.url)].push(hit);
  return [...groups.community, ...groups.neutral, ...groups.shop];
}
