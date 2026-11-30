import {
  OWN_PROVIDER_BASE_URL,
  type OwnProvider,
} from './types';

export interface LocalModelDiscovery {
  ok: boolean;
  models: string[];
  error?: string;
}

export async function discoverLocalModels(provider: OwnProvider, customBaseUrl = ''): Promise<LocalModelDiscovery> {
  const base = (customBaseUrl.trim() || OWN_PROVIDER_BASE_URL[provider] || '').replace(/\/+$/, '');
  if (!base) return { ok: false, models: [], error: 'No local endpoint URL configured.' };

  const root = base.replace(/\/v1$/i, '');
  const urls = provider === 'ollama'
    ? [`${base}/models`, `${root}/api/tags`]
    : [`${base}/models`];

  for (const endpoint of urls) {
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) continue;
      const body = await response.json() as Record<string, unknown>;
      const list = Array.isArray(body.data)
        ? body.data
        : Array.isArray(body.models)
          ? body.models
          : [];
      const names = list
        .map((row) => {
          if (!row || typeof row !== 'object') return '';
          const rec = row as Record<string, unknown>;
          if (typeof rec.id === 'string') return rec.id;
          if (typeof rec.name === 'string') return rec.name;
          if (typeof rec.model === 'string') return rec.model;
          return '';
        })
        .filter(Boolean);
      if (names.length) return { ok: true, models: [...new Set(names)] };
      return { ok: true, models: [] };
    } catch {
      // Try next endpoint candidate
    }
  }
  return { ok: false, models: [], error: `Could not reach ${base}. Is the server running?` };
}
