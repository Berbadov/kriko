import { browser } from 'wxt/browser';

import {
  DEFAULT_MAGNET_URL,
  OWN_PROVIDER_BASE_URL,
  type OwnProvider,
  type SearchProvider,
  type Settings,
} from './types';

const OWN_ORIGIN: Record<OwnProvider, string> = {
  openai: 'https://api.openai.com/*',
  openrouter: 'https://openrouter.ai/*',
  deepseek: 'https://api.deepseek.com/*',
  groq: 'https://api.groq.com/*',
  nvidia: 'https://integrate.api.nvidia.com/*',
  mistral: 'https://api.mistral.ai/*',
  google: 'https://generativelanguage.googleapis.com/*',
  anthropic: 'https://api.anthropic.com/*',
  ollama: 'http://127.0.0.1/*',
  lmstudio: 'http://127.0.0.1/*',
  llamacpp: 'http://127.0.0.1/*',
};

const SEARCH_ORIGIN: Record<SearchProvider, string | null> = {
  kriko: null,
  magnet: 'http://127.0.0.1/*',
  tavily: 'https://api.tavily.com/*',
  brave: 'https://api.search.brave.com/*',
  linkup: 'https://api.linkup.so/*',
  exa: 'https://api.exa.ai/*',
};

export function originPatternOf(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return `http://${parsed.hostname}/*`;
    }
    return `${parsed.origin}/*`;
  } catch {
    return null;
  }
}

export function requiredOriginsFor(settings: Pick<Settings, 'route' | 'own' | 'search'>): string[] {
  const origins = new Set<string>();
  if (settings.route === 'own') {
    const custom = settings.own.baseUrl.trim();
    const base = custom ? originPatternOf(custom) : originPatternOf(OWN_PROVIDER_BASE_URL[settings.own.provider] ?? '');
    origins.add(base ?? OWN_ORIGIN[settings.own.provider]);
  }
  const addSearchOrigin = (provider: SearchProvider) => {
    if (provider === 'magnet') {
      origins.add(originPatternOf(settings.search.magnetUrl || DEFAULT_MAGNET_URL) ?? 'http://127.0.0.1/*');
      return;
    }
    const origin = SEARCH_ORIGIN[provider];
    if (origin) origins.add(origin);
  };
  addSearchOrigin(settings.search.provider);
  const backup = settings.search.backup;
  if (backup !== settings.search.provider && (backup === 'magnet' || settings.search.backupApiKey.trim())) {
    addSearchOrigin(backup);
  }
  return [...origins];
}

export async function requestProviderOrigins(settings: Pick<Settings, 'route' | 'own' | 'search'>): Promise<boolean> {
  const origins = requiredOriginsFor(settings);
  return requestOrigins(origins);
}

export async function requestOrigins(origins: string[]): Promise<boolean> {
  if (!origins.length) return true;
  const perms = browser?.permissions;
  if (!perms?.request) return true;
  try {
    // Call `permissions.request` synchronously within the user gesture; Chrome
    // resolves immediately without prompting when origins are already granted.
    return await perms.request({ origins });
  } catch {
    return false;
  }
}
