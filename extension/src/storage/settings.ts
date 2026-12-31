import {
  DEFAULT_MAGNET_URL,
  DEFAULT_SETTINGS,
  isLocalProvider,
  OWN_PROVIDER_DEFAULT_MODEL,
  type OwnProvider,
  type PanelTransparency,
  type Settings,
} from '../providers/types';
import { AGENT_IDS, DEFAULT_AGENT_SETTINGS, WEB_SITES } from '../providers/agent';

// Mirrors the engine's CURRENCIES. Kept local: @engine/currency reaches the
// phone app's i18n table and react, which no content script should bundle.
const CURRENCIES = ['TRY', 'EUR', 'USD', 'GBP', 'CHF', 'PLN', 'SEK', 'NOK', 'DKK', 'CZK', 'HUF', 'RON', 'JPY', 'CAD', 'AUD'];

function isCurrency(value: unknown): value is string {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value);
}

const STORE = 'kriko.settings.v1';

function text(value: unknown, max = 400): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function provider(value: unknown): OwnProvider {
  const known: OwnProvider[] = [
    'openai', 'openrouter', 'deepseek', 'groq', 'nvidia', 'mistral', 'google', 'anthropic',
    'ollama', 'lmstudio', 'llamacpp',
  ];
  return known.includes(value as OwnProvider) ? (value as OwnProvider) : DEFAULT_SETTINGS.own.provider;
}

function transparencyOf(value: unknown): PanelTransparency {
  if (value === 'solid' || value === 'subtle' || value === 'glass') return value;
  return DEFAULT_SETTINGS.transparency;
}

function gatewayUrl(value: unknown): string {
  const raw = text(value, 300);
  if (!raw) return DEFAULT_SETTINGS.gateway;
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return DEFAULT_SETTINGS.gateway;
    if (parsed.protocol === 'https:') return raw;
    if (parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) return raw;
    return DEFAULT_SETTINGS.gateway;
  } catch {
    return DEFAULT_SETTINGS.gateway;
  }
}

export function normalizeSettings(raw: unknown): Settings {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const own = value.own && typeof value.own === 'object' ? (value.own as Record<string, unknown>) : {};
  const search = value.search && typeof value.search === 'object' ? (value.search as Record<string, unknown>) : {};
  const nudge = value.nudge && typeof value.nudge === 'object' ? (value.nudge as Record<string, unknown>) : {};
  const telemetry = value.telemetry && typeof value.telemetry === 'object' ? (value.telemetry as Record<string, unknown>) : {};
  const route = ['chrome', 'own', 'agent', 'webai'].includes(String(value.route)) ? (value.route as Settings['route']) : 'kriko';
  const agentRaw = value.agent && typeof value.agent === 'object' ? (value.agent as Record<string, unknown>) : {};
  const searchProvider = ['kriko', 'magnet', 'tavily', 'brave', 'linkup', 'exa'].includes(String(search.provider))
    ? (search.provider as Settings['search']['provider'])
    : 'kriko';
  const backupProvider = ['kriko', 'magnet', 'tavily', 'brave', 'linkup', 'exa'].includes(String(search.backup))
    ? (search.backup as Settings['search']['backup'])
    : 'kriko';
  const ownProvider = provider(own.provider);
  const sitesOff = Array.isArray(nudge.sitesOff)
    ? nudge.sitesOff.map((site) => text(site, 260).toLowerCase()).filter(Boolean).slice(0, 500)
    : [];
  const magnetUrl = text(search.magnetUrl, 260) || DEFAULT_MAGNET_URL;
  return {
    firstRun: bool(value.firstRun, true),
    language: value.language === 'tr' ? 'tr' : 'en',
    currency: isCurrency(value.currency) ? value.currency : DEFAULT_SETTINGS.currency,
    gateway: gatewayUrl(value.gateway),
    surface: value.surface === 'sidepanel' ? 'sidepanel' : 'hover',
    theme: value.theme === 'light' || value.theme === 'dark' ? value.theme : 'system',
    transparency: transparencyOf(value.transparency),
    route,
    own: {
      provider: ownProvider,
      apiKey: text(own.apiKey, 500),
      model: text(own.model, 120) || OWN_PROVIDER_DEFAULT_MODEL[ownProvider],
      baseUrl: text(own.baseUrl, 300),
    },
    search: {
      provider: searchProvider,
      apiKey: text(search.apiKey, 500),
      backup: backupProvider,
      backupApiKey: text(search.backupApiKey, 500),
      magnetUrl,
      magnetLog: bool(search.magnetLog, false),
    },
    nudge: {
      global: bool(nudge.global, true),
      sitesOff,
      anySite: bool(nudge.anySite, false),
    },
    notifications: bool(value.notifications, false),
    telemetry: {
      usage: bool(telemetry.usage, false),
      content: bool(telemetry.content, false) && bool(telemetry.usage, false),
    },
    agent: {
      id: (AGENT_IDS as readonly unknown[]).includes(agentRaw.id) ? (agentRaw.id as Settings['agent']['id']) : DEFAULT_AGENT_SETTINGS.id,
      model: text(agentRaw.model, 120),
      webSite: (WEB_SITES as readonly unknown[]).includes(agentRaw.webSite) ? (agentRaw.webSite as Settings['agent']['webSite']) : DEFAULT_AGENT_SETTINGS.webSite,
    },
  };
}

export async function loadSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(STORE);
  return normalizeSettings(stored[STORE]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.local.set({ [STORE]: settings });
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings();
  const next = normalizeSettings({ ...current, ...patch });
  await saveSettings(next);
  return next;
}

export function subscribeSettings(listener: (settings: Settings) => void): () => void {
  const onChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'local' || !changes[STORE]) return;
    listener(normalizeSettings(changes[STORE].newValue));
  };
  browser.storage.onChanged.addListener(onChange);
  return () => browser.storage.onChanged.removeListener(onChange);
}

export function hasOwnKey(settings: Settings): boolean {
  return isLocalProvider(settings.own.provider) || settings.own.apiKey.trim().length > 0;
}

export function hasSearchKey(settings: Settings): boolean {
  return settings.search.provider === 'kriko' || settings.search.provider === 'magnet' || settings.search.apiKey.trim().length > 0;
}

export function hasBackupSearchKey(settings: Settings): boolean {
  return settings.search.backup === 'kriko' || settings.search.backup === 'magnet' || settings.search.backupApiKey.trim().length > 0;
}
