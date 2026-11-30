/** Retailer hosts the nudge may run on without asking for a new permission. */
export const RETAILER_HOSTS = [
  'trendyol.com',
  'hepsiburada.com',
  'n11.com',
  'amazon.com.tr',
  'akakce.com',
  'cimri.com',
  'teknosa.com',
  'mediamarkt.com.tr',
  'vatanbilgisayar.com',
  'sahibinden.com',
  'arabam.com',
  'amazon.com',
  'amazon.de',
  'amazon.co.uk',
  'amazon.fr',
  'amazon.it',
  'amazon.es',
  'amazon.nl',
  'amazon.se',
  'ebay.com',
  'ebay.co.uk',
  'ebay.de',
  'bestbuy.com',
  'walmart.com',
  'otto.de',
  'fnac.com',
  'cdiscount.com',
  'boulanger.com',
  'argos.co.uk',
  'currys.co.uk',
  'idealo.de',
  'idealo.co.uk',
  'mediamarkt.de',
  'saturn.de',
] as const;

export function hostPatterns(hosts: readonly string[]): string[] {
  return hosts.flatMap((host) => [`https://${host}/*`, `https://*.${host}/*`]);
}

export function isRetailerHost(host: string): boolean {
  const bare = host.toLowerCase().replace(/^www\./, '');
  return RETAILER_HOSTS.some((retailer) => bare === retailer || bare.endsWith(`.${retailer}`));
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
