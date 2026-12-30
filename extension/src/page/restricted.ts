const BROWSER_SCHEMES = /^(chrome|edge|brave|about|chrome-extension|moz-extension|chrome-search|chrome-untrusted|devtools|view-source|file):/i;
const STORE_PAGES = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons|addons\.mozilla\.org)(\/|$)/i;
const PDF_URL = /\.pdf(?:[?#]|$)/i;

export function isRestrictedUrl(url: string | undefined): boolean {
  return !url || BROWSER_SCHEMES.test(url) || STORE_PAGES.test(url) || PDF_URL.test(url);
}
