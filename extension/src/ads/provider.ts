export interface SponsorAd {
  id: string;
  headline: string;
  content: string;
  cta: string;
  link: string;
  linkDomain: string;
  viewUrl: string;
  campaignType: string;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function trustedEthicaladsUrl(value: unknown): string {
  const raw = text(value);
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && (host === 'ethicalads.io' || host.endsWith('.ethicalads.io')) ? raw : '';
  } catch {
    return '';
  }
}

function sponsorOf(body: Record<string, unknown>): SponsorAd | null {
  const ad: SponsorAd = {
    id: text(body.id),
    headline: text(body.headline),
    content: text(body.content),
    cta: text(body.cta),
    link: trustedEthicaladsUrl(body.link),
    linkDomain: text(body.linkDomain),
    viewUrl: trustedEthicaladsUrl(body.viewUrl),
    campaignType: text(body.campaignType),
  };
  if (!ad.link || !ad.viewUrl || (!ad.headline && !ad.content)) return null;
  return ad;
}

export async function fetchSponsor(
  gateway: string,
  token: string,
  keywords: readonly string[],
  language: 'en' | 'tr',
  signal?: AbortSignal,
): Promise<SponsorAd | null> {
  if (!token.trim() || signal?.aborted) return null;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 3000);
  const abort = () => timeout.abort();
  signal?.addEventListener('abort', abort);
  try {
    const response = await fetch(`${gateway.replace(/\/+$/, '')}/v1/sponsor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ keywords: keywords.filter(Boolean).slice(0, 8), language }),
      signal: timeout.signal,
    });
    if (response.status === 204) return null;
    if (!response.ok) return null;
    return sponsorOf((await response.json()) as Record<string, unknown>);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
