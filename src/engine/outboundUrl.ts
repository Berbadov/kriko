/**
 * Outbound links are shown as evidence, not as a revenue path. A shop or a press
 * page often arrives with the tracker that referred it — Amazon's `tag`, an
 * affiliate network's wrapper, `utm_*` — and the phone must not carry that to
 * the next reader. This strips known tracking and affiliate parameters and
 * unwraps the common redirectors, leaving the page the source actually named.
 *
 * Pure string in, string out: no React, no network, so the offline suite runs
 * it under plain Node. The UI applies it where a link leaves the app; the
 * engine does not call it, because the evidence is graded on the URL the
 * search provider returned, not on the cleaned one.
 */

const TRACKING_PARAMS = new Set([
  'tag', 'ascsubtag', 'linkcode', 'linkid', 'camp', 'creative', 'creativeasin',
  'aff', 'aff_id', 'affid', 'affiliate', 'affiliate_id', 'affiliateid',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic',
  'gclid', 'gbraid', 'wbraid', 'dclid', 'fbclid', 'msclkid', 'yclid', 'twclid',
  'wickedid', 'irclickid', 'irgwc', 'clickid', 'click_id', 'subid', 'sub_id',
  'ranmid', 'raneaid', 'ransiteid', 'cjevent', 'cjdata', 'pk_campaign', 'pk_kwd',
  'mtm_campaign', 'mtm_source', 'mtm_medium', 'matomo_campaign',
  'ref_', 'ref_src', 'ref_url', 'referrer', 'sourceid', 'partner', 'partnerid',
  'ref', 'awc', 'awinaffid', 'awinmid', 'awinid', 'cj_aid', 'cj_pid', 'pe_cid', 'sc_cid', 'zanpid',
]);

const AFFILIATE_PARAMS = new Set([
  'tag', 'ascsubtag', 'linkcode', 'linkid', 'aff', 'aff_id', 'affid', 'affiliate',
  'affiliate_id', 'affiliateid', 'irclickid', 'irgwc', 'ranmid', 'raneaid', 'ransiteid',
  'cjevent', 'cjdata', 'wickedid', 'clickid', 'click_id', 'subid', 'sub_id',
  'sourceid', 'partnerid',
]);

const AFFILIATE_HOSTS = [
  'awin1.com', 'linksynergy.com', 'redirectingat.com', 'skimresources.com', 'prf.hn',
  'impact.com', 'shareasale.com', 'sjv.io', 'tidd.ly', 'howl.me', 'go.redirectingat.com',
];

/** Redirectors whose query names the real destination. */
const REDIRECT_PARAMS = ['ued', 'u', 'url', 'target', 'dest', 'destination', 'redirect', 'redirect_url', 'dl'];

function isTracking(name: string): boolean {
  const key = name.toLowerCase();
  return TRACKING_PARAMS.has(key) || key.startsWith('utm_') || key.startsWith('pk_') || key.startsWith('mtm_');
}

function isAffiliateHost(hostname: string): boolean {
  const host = hostname.replace(/^www\./, '').toLowerCase();
  return AFFILIATE_HOSTS.some((known) => host === known || host.endsWith(`.${known}`));
}

/** Only a known affiliate redirector is unwrapped: on a shop, `url` or `dl` is an ordinary parameter. */
function unwrap(url: URL): URL | null {
  if (!isAffiliateHost(url.hostname)) return null;
  for (const param of REDIRECT_PARAMS) {
    const value = url.searchParams.get(param);
    if (!value) continue;
    try {
      const target = new URL(value);
      if (target.protocol === 'http:' || target.protocol === 'https:') return target;
    } catch {
      /* not a URL this layer can read */
    }
  }
  return null;
}

/**
 * The URL without tracker or affiliate parameters, and without a redirect
 * wrapper around it. Unreadable input is returned unchanged: a bad address is
 * still the source's address, and dropping it would hide the citation.
 */
export function cleanOutboundUrl(raw: string): string {
  let current: URL;
  try {
    current = new URL(raw);
  } catch {
    return raw;
  }
  if (current.protocol !== 'http:' && current.protocol !== 'https:') return raw;

  // A redirector can wrap another one; a fixed limit keeps a crafted chain from looping.
  for (let depth = 0; depth < 3; depth += 1) {
    const target = unwrap(current);
    if (!target) break;
    try {
      current = new URL(target.toString());
    } catch {
      return raw;
    }
  }

  for (const name of [...current.searchParams.keys()]) {
    if (isTracking(name)) current.searchParams.delete(name);
  }
  return current.toString();
}

/** True when the URL still carries an affiliate or tracker parameter. */
export function hasTrackingParams(raw: string): boolean {
  try {
    const url = new URL(raw);
    return [...url.searchParams.keys()].some((name) => isTracking(name)) || Boolean(unwrap(url));
  } catch {
    return false;
  }
}

/** True when the URL is an affiliate link: a known parameter or a known redirector. */
export function hasAffiliateParams(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (isAffiliateHost(url.hostname)) return true;
    return [...url.searchParams.keys()].some((name) => AFFILIATE_PARAMS.has(name.toLowerCase()));
  } catch {
    return false;
  }
}
