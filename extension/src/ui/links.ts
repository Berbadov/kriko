import { cleanOutboundUrl } from '@engine/outboundUrl';
import { hostMatches } from '@shared/affiliate';

import { currentAffiliateRules, tagged, type AffiliateRule } from '../ads/affiliate';

/** The link the panel shows: other sites' trackers removed, and never Kriko's tag. */
export function shownLink(url: string): string {
  return cleanOutboundUrl(url);
}

/** The link to open on a click: other trackers removed first, then Kriko's own tag. */
export function openedLink(url: string, rules: readonly AffiliateRule[] = currentAffiliateRules()): string {
  return tagged(cleanOutboundUrl(url), rules);
}

/** True when the cleaned link already carries Kriko's own code, so tagging changes nothing. */
function carriesKrikoCode(clean: string, rules: readonly AffiliateRule[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return false;
  }
  return rules.some((rule) => {
    if ('template' in rule) {
      const head = rule.template.slice(0, rule.template.indexOf('{url}'));
      return head.length > 0 && clean.startsWith(head);
    }
    return hostMatches(parsed.hostname, rule.host) && parsed.searchParams.get(rule.param) === rule.value;
  });
}

/** True when the opened link earns Kriko a commission, so the note must show. */
export function earnsCommission(url: string, rules: readonly AffiliateRule[] = currentAffiliateRules()): boolean {
  const clean = cleanOutboundUrl(url);
  return tagged(clean, rules) !== clean || carriesKrikoCode(clean, rules);
}

export function affiliateNote(tr: boolean): string {
  return tr
    ? 'Kriko, bazı mağaza bağlantılarından komisyon kazanabilir. Bu, Kriko’nun gösterdiklerini değiştirmez.'
    : 'Kriko may earn a commission from some shop links. It does not change what Kriko shows.';
}
