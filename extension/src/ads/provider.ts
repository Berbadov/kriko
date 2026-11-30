export interface SponsorAd {
  id: string;
  text: string;
  url: string;
  image: string;
  campaign: string;
  keywords: string[];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export async function fetchSponsor(
  publisherId: string,
  keywords: readonly string[],
  signal?: AbortSignal,
): Promise<SponsorAd | null> {
  if (!publisherId.trim()) return null;
  const params = new URLSearchParams({
    publisher: publisherId.trim(),
    ad_type: 'text',
    campaign_types: 'paid,house',
    keywords: keywords.filter(Boolean).slice(0, 8).join(','),
  });
  try {
    const response = await fetch(`https://server.ethicalads.io/api/v1/decision/?${params.toString()}`, { signal });
    if (!response.ok) return null;
    const body = await response.json() as Record<string, unknown>;
    const url = text(body.link);
    const copy = text(body.body) || text(body.text);
    if (!url || !copy) return null;
    return {
      id: text(body.id) || url,
      text: copy,
      url,
      image: text(body.image),
      campaign: text(body.campaign),
      keywords: Array.isArray(body.keywords) ? body.keywords.filter((word): word is string => typeof word === 'string') : [],
    };
  } catch {
    return null;
  }
}
