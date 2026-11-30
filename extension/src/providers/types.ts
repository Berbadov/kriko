import type { AiRoute } from './ai-route';

export type { AiRoute };

export type OwnProvider =
  | 'openai'
  | 'openrouter'
  | 'deepseek'
  | 'groq'
  | 'nvidia'
  | 'mistral'
  | 'google'
  | 'anthropic'
  | 'ollama'
  | 'lmstudio'
  | 'llamacpp';

export type SearchProvider = 'kriko' | 'magnet' | 'tavily' | 'brave' | 'linkup' | 'exa';

export type PanelTransparency = 'solid' | 'subtle' | 'glass';

export interface OwnKeySettings {
  provider: OwnProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface SearchSettings {
  provider: SearchProvider;
  apiKey: string;
  /** Tried once, with the same query, when the primary errors or finds nothing. */
  backup: SearchProvider;
  backupApiKey: string;
  /** Local kriko-magnet HTTP endpoint (defaults to http://127.0.0.1:8000). */
  magnetUrl?: string;
  /** Opt-in local query log when using kriko-magnet on this machine. */
  magnetLog?: boolean;
}

export interface NudgeSettings {
  global: boolean;
  sitesOff: string[];
  anySite: boolean;
}

export interface TelemetrySettings {
  usage: boolean;
  content: boolean;
}

export interface AdSettings {
  publisherId: string;
}

export const LOCAL_OWN_PROVIDERS: readonly OwnProvider[] = ['ollama', 'lmstudio', 'llamacpp'];

export function isLocalProvider(provider: OwnProvider): boolean {
  return (LOCAL_OWN_PROVIDERS as readonly string[]).includes(provider);
}

export const OWN_PROVIDER_LABEL: Record<OwnProvider, string> = {
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  deepseek: 'DeepSeek',
  groq: 'Groq',
  nvidia: 'NVIDIA Nemotron',
  mistral: 'Mistral',
  google: 'Google AI Studio',
  anthropic: 'Anthropic',
  ollama: 'Ollama (Local)',
  lmstudio: 'LM Studio (Local)',
  llamacpp: 'llama.cpp / OpenAI Local',
};

export const OWN_PROVIDER_DEFAULT_MODEL: Record<OwnProvider, string> = {
  openai: 'gpt-5-mini',
  openrouter: 'openai/gpt-5-mini',
  deepseek: 'deepseek-chat',
  groq: 'llama-3.3-70b-versatile',
  nvidia: 'nvidia/nemotron-3.5-bolt-e4b',
  mistral: 'mistral-small-2603',
  google: 'gemini-2.5-flash',
  anthropic: 'claude-sonnet-4-5',
  ollama: 'qwen2.5:14b',
  lmstudio: 'local-model',
  llamacpp: 'local-model',
};

export const OWN_PROVIDER_BASE_URL: Partial<Record<OwnProvider, string>> = {
  openrouter: 'https://openrouter.ai/api/v1',
  deepseek: 'https://api.deepseek.com',
  groq: 'https://api.groq.com/openai/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
  ollama: 'http://127.0.0.1:11434/v1',
  lmstudio: 'http://127.0.0.1:1234/v1',
  llamacpp: 'http://127.0.0.1:8080/v1',
};

/** Model presets shown in the UI; a free-text model still wins when edited. */
export const OWN_PROVIDER_MODELS: Partial<Record<OwnProvider, Array<{ id: string; label: string }>>> = {
  nvidia: [
    { id: 'nvidia/nemotron-3.5-bolt-e4b', label: 'Nemotron 3.5 Bolt (small)' },
    { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', label: 'Nemotron 3.5 Lightning' },
  ],
};

export const SEARCH_PROVIDER_LABEL: Record<SearchProvider, string> = {
  kriko: 'Kriko free search',
  magnet: 'Kriko Magnet (Local)',
  tavily: 'Tavily',
  brave: 'Brave Search',
  linkup: 'Linkup',
  exa: 'Exa',
};

export const DEFAULT_MAGNET_URL = 'http://127.0.0.1:8000';

import type { AgentSettings } from './agent';
import { DEFAULT_AGENT_SETTINGS } from './agent';

export interface AiSettings {
  route: AiRoute;
  own: OwnKeySettings;
  search: SearchSettings;
  agent: AgentSettings;
}

export interface SponsorContext {
  category: string;
  brands: string[];
}

export interface Settings extends AiSettings {
  firstRun: boolean;
  language: 'en' | 'tr';
  currency: string;
  gateway: string;
  /** Where Kriko opens by default: the in-page hover panel or the browser side panel. */
  surface: 'hover' | 'sidepanel';
  /** The extension's own theme wins over the browser preference. */
  theme: 'system' | 'light' | 'dark';
  /** Hover panel translucency level. */
  transparency: PanelTransparency;
  nudge: NudgeSettings;
  notifications: boolean;
  telemetry: TelemetrySettings;
  ads: AdSettings;
}

export const GATEWAY_ORIGIN = 'https://api.kriko.cc';

export const DEFAULT_SETTINGS: Settings = {
  firstRun: true,
  language: 'en',
  currency: 'EUR',
  gateway: GATEWAY_ORIGIN,
  surface: 'hover',
  theme: 'system',
  transparency: 'subtle',
  route: 'kriko',
  own: {
    provider: 'openai',
    apiKey: '',
    model: OWN_PROVIDER_DEFAULT_MODEL.openai,
    baseUrl: '',
  },
  search: {
    provider: 'kriko',
    apiKey: '',
    backup: 'kriko',
    backupApiKey: '',
    magnetUrl: DEFAULT_MAGNET_URL,
    magnetLog: false,
  },
  agent: { ...DEFAULT_AGENT_SETTINGS },
  nudge: {
    global: true,
    sitesOff: [],
    anySite: false,
  },
  notifications: false,
  telemetry: {
    usage: false,
    content: false,
  },
  ads: {
    publisherId: '',
  },
};
