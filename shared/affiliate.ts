/**
 * Kriko's own affiliate rules: the gateway reads them from its environment and
 * serves them in the account body, and the app applies them to a shop link.
 *
 * A param rule sets one query parameter: `{ host, param, value }`.
 * A template rule wraps the link: `{ host, template }`, where `{url}` is the
 * encoded link. A rule applies to its host and to every subdomain of it.
 */

export type AffiliateRule =
  | { host: string; param: string; value: string }
  | { host: string; template: string };

export const MAX_AFFILIATE_RULES = 50;

const HOST = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
/** Two-label public suffixes such as `com.tr` or `co.uk`: a rule there would tag every shop under it. */
const PUBLIC_SUFFIX = /^(?:ac|av|bel|biz|co|com|edu|gen|go|gov|info|k12|ne|net|or|org|pol|tv|web)\.[a-z]{2}$/;
const PARAM = /^[a-z0-9_]{1,32}$/;
const VALUE = /^[\x21-\x7e]{1,64}$/;
const TEMPLATE_CHARS = /^[\x21-\x7e]{1,512}$/;
const SLOT = '{url}';
/** `{url}` must come after the host, so the wrapper host is fixed. */
const TEMPLATE_HEAD = /^https:\/\/[^/?#{}]+[/?#]/;

function templateHost(template: string): string | null {
  try {
    const url = new URL(template.split(SLOT).join('x'));
    return url.protocol === 'https:' && !url.username && !url.password && HOST.test(url.hostname) ? url.hostname : null;
  } catch {
    return null;
  }
}

function validTemplate(template: string): boolean {
  return TEMPLATE_CHARS.test(template)
    && template.startsWith('https://')
    && template.split(SLOT).length === 2
    && TEMPLATE_HEAD.test(template.split(SLOT)[0] ?? '')
    && templateHost(template) !== null;
}

/** One rule, checked strictly; null when any field is wrong or extra. */
export function affiliateRule(value: unknown): AffiliateRule | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const keys = Object.keys(row).sort().join(',');
  if (typeof row.host !== 'string' || !HOST.test(row.host) || PUBLIC_SUFFIX.test(row.host)) return null;
  if (keys === 'host,param,value') {
    if (typeof row.param !== 'string' || !PARAM.test(row.param)) return null;
    if (typeof row.value !== 'string' || !VALUE.test(row.value)) return null;
    return { host: row.host, param: row.param, value: row.value };
  }
  if (keys === 'host,template') {
    if (typeof row.template !== 'string' || !validTemplate(row.template)) return null;
    return { host: row.host, template: row.template };
  }
  return null;
}

/**
 * The valid rules of a list, at most MAX_AFFILIATE_RULES, one per host (the
 * first wins). `dropped` counts the entries that were not kept.
 */
export function affiliateRules(value: unknown): { rules: AffiliateRule[]; dropped: number } {
  if (!Array.isArray(value)) return { rules: [], dropped: value === undefined || value === null ? 0 : 1 };
  const rules: AffiliateRule[] = [];
  const hosts = new Set<string>();
  for (const entry of value) {
    const rule = affiliateRule(entry);
    if (!rule || hosts.has(rule.host) || rules.length >= MAX_AFFILIATE_RULES) continue;
    hosts.add(rule.host);
    rules.push(rule);
  }
  return { rules, dropped: value.length - rules.length };
}

/** True when `host` is `ruleHost` or a subdomain of it. */
export function hostMatches(host: string, ruleHost: string): boolean {
  return host === ruleHost || host.endsWith(`.${ruleHost}`);
}

function ruleFor(host: string, rules: readonly AffiliateRule[]): AffiliateRule | null {
  let best: AffiliateRule | null = null;
  for (const rule of rules) {
    if (hostMatches(host, rule.host) && (!best || rule.host.length > best.host.length)) best = rule;
  }
  return best;
}

function paramName(pair: string): string {
  const name = pair.split('=')[0] ?? '';
  try {
    return decodeURIComponent(name.replace(/\+/g, ' ')).toLowerCase();
  } catch {
    return name.toLowerCase();
  }
}

/**
 * The link with Kriko's affiliate tag. A link with no matching rule, a link
 * that is not http or https, or a link that is already a template wrapper
 * comes back unchanged. Give it a cleaned link: it does not remove trackers.
 */
export function withAffiliate(url: string, rules: readonly AffiliateRule[]): string {
  if (!rules.length) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return url;
  const host = parsed.hostname;
  for (const rule of rules) {
    if (!('template' in rule)) continue;
    const wrapper = templateHost(rule.template);
    if (wrapper && hostMatches(host, wrapper)) return url;
  }
  const rule = ruleFor(host, rules);
  if (!rule) return url;
  if ('template' in rule) {
    const [head, tail] = rule.template.split(SLOT);
    return `${head}${encodeURIComponent(url)}${tail}`;
  }
  const kept = parsed.search.slice(1).split('&').filter((pair) => pair && paramName(pair) !== rule.param);
  kept.push(`${rule.param}=${encodeURIComponent(rule.value)}`);
  parsed.search = `?${kept.join('&')}`;
  return parsed.toString();
}
