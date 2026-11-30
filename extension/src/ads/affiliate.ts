export interface AffiliateConfig {
  /** Amazon host -> Associates tag, applied as the `tag` query parameter. */
  amazon: Record<string, string>;
  /** Retailer host -> deeplink prefix; the encoded product URL is appended. */
  deeplink: Record<string, string>;
}

const AFFILIATE_PARAM_NAMES = new Set([
  'tag', 'ascsubtag', 'linkcode', 'linkid', 'aff', 'aff_id', 'affid', 'affiliate',
  'affiliate_id', 'affiliateid', 'irclickid', 'irgwc', 'ranmid', 'raneaid', 'ransiteid',
  'cjevent', 'cjdata', 'wickedid', 'clickid', 'click_id', 'subid', 'sub_id',
  'sourceid', 'partnerid', 'admitad',
]);

const AFFILIATE_UTM_SOURCE = /aff|admitad|awin|linkshare|cj|impact|sovrn|skimlinks/i;

const AFFILIATE_NETWORK_HOSTS = [
  'ad.admitad.com',
  'awin1.com',
  'linksynergy.com',
  'redirectingat.com',
  'skimresources.com',
  'prf.hn',
  'impact.com',
  'shareasale.com',
  'sjv.io',
  'tidd.ly',
  'howl.me',
];

function mapFromJson(raw: string | undefined): Record<string, string> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [host, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && host.trim() && value.trim()) {
        out[host.trim().toLowerCase().replace(/^www\./, '')] = value.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

const BUILD_CONFIG: AffiliateConfig = {
  amazon: mapFromJson(import.meta.env.WXT_AFFILIATE_AMAZON as string | undefined),
  deeplink: mapFromJson(import.meta.env.WXT_AFFILIATE_DEEPLINK as string | undefined),
};

function hostMatches(hostname: string, key: string): boolean {
  const bare = hostname.toLowerCase().replace(/^www\./, '');
  return bare === key || bare.endsWith(`.${key}`);
}

export function isAffiliateUrl(raw: string): boolean {
  try {
    return carriesAffiliate(new URL(raw));
  } catch {
    return false;
  }
}

function carriesAffiliate(url: URL): boolean {
  for (const [name, value] of url.searchParams) {
    const key = name.toLowerCase();
    if (AFFILIATE_PARAM_NAMES.has(key)) return true;
    if (key === 'utm_source' && AFFILIATE_UTM_SOURCE.test(value)) return true;
  }
  const host = url.hostname.toLowerCase();
  return AFFILIATE_NETWORK_HOSTS.some((known) => host === known || host.endsWith(`.${known}`));
}

/**
 * Adds the build-time affiliate tag or deeplink to a shop URL. Every parameter
 * the URL already carries is kept; a URL carrying someone else's affiliate
 * parameters, or one on no configured host, comes back unchanged. Build-time
 * config only: there is no user setting.
 */
export function affiliateUrl(
  url: string,
  config: AffiliateConfig = BUILD_CONFIG,
): { url: string; affiliate: boolean } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { url, affiliate: false };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { url, affiliate: false };
  }
  if (carriesAffiliate(parsed)) return { url, affiliate: false };
  for (const [host, tag] of Object.entries(config.amazon)) {
    const key = host.trim().toLowerCase().replace(/^www\./, '');
    const value = tag.trim();
    if (!key || !value) continue;
    if (hostMatches(parsed.hostname, key)) {
      parsed.searchParams.set('tag', value);
      return { url: parsed.toString(), affiliate: true };
    }
  }
  for (const [host, prefix] of Object.entries(config.deeplink)) {
    const key = host.trim().toLowerCase().replace(/^www\./, '');
    const value = prefix.trim();
    if (!key || !value) continue;
    if (hostMatches(parsed.hostname, key)) {
      return { url: `${value}${encodeURIComponent(parsed.toString())}`, affiliate: true };
    }
  }
  return { url, affiliate: false };
}
