import { cleanOutboundUrl } from '@engine/outboundUrl';

import { affiliateUrl, isAffiliateUrl } from '../ads/affiliate';

/**
 * An outbound link the panel itself renders: the engine's tracker strip first,
 * then this build's affiliate tag or deeplink when the host is configured and
 * the original URL carried no affiliate parameters. `affiliate` says whether
 * the second step changed anything.
 */
export function shopLink(url: string): { url: string; affiliate: boolean } {
  const cleaned = cleanOutboundUrl(url);
  if (isAffiliateUrl(url)) return { url: cleaned, affiliate: false };
  return affiliateUrl(cleaned);
}

export function affiliateNote(tr: boolean): string {
  return tr ? 'Kriko, mağaza bağlantılarından komisyon kazanabilir.' : 'Kriko may earn a commission from shop links.';
}
