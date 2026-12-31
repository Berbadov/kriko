import { ProviderError } from '@engine/providers';

import { applyAffiliates } from '../ads/affiliate';
import type { Settings } from '../providers/types';

const SESSION_KEY = 'kriko.session.v1';
const DEVICE_KEY = 'kriko.device.v1';

export interface QuotaSnapshot {
  questionsLeft: number;
  questionsLimit: number;
  spendUsd: number;
  limitUsd: number;
  resetsAt: string;
  period?: 'month';
}

export interface StoredSession {
  token: string;
  userId: string;
  plan: string;
  quota: QuotaSnapshot | null;
  /** Sign-in providers the account carries (['google']); empty for an anonymous install. */
  signedInWith: string[];
  at: number;
}

function signedInWithOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0) : [];
}

export function regionOf(locales: readonly string[]): string {
  for (const locale of locales) {
    const parts = locale.replace('_', '-').split('-');
    const region = parts.slice(1).find((part) => /^[A-Za-z]{2}$/.test(part));
    if (region) return region.toUpperCase();
  }
  return '';
}

export async function deviceId(): Promise<string> {
  const stored = await browser.storage.local.get(DEVICE_KEY);
  const existing = stored[DEVICE_KEY];
  if (typeof existing === 'string' && /^[\w-]{16,128}$/.test(existing)) return existing;
  const created = crypto.randomUUID();
  await browser.storage.local.set({ [DEVICE_KEY]: created });
  return created;
}

export async function loadSession(): Promise<StoredSession | null> {
  const stored = await browser.storage.local.get(SESSION_KEY);
  const value = stored[SESSION_KEY];
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.token !== 'string' || typeof raw.userId !== 'string') return null;
  return {
    token: raw.token,
    userId: raw.userId,
    plan: typeof raw.plan === 'string' ? raw.plan : 'free',
    quota: quotaOf(raw.quota),
    signedInWith: signedInWithOf(raw.signedInWith),
    at: typeof raw.at === 'number' ? raw.at : 0,
  };
}

export async function saveSession(session: StoredSession): Promise<void> {
  await browser.storage.local.set({ [SESSION_KEY]: session });
}

export async function clearSession(): Promise<void> {
  await browser.storage.local.remove(SESSION_KEY);
}

export function quotaOf(value: unknown): QuotaSnapshot | null {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  if (!raw) return null;
  const daily = raw.daily && typeof raw.daily === 'object' ? (raw.daily as Record<string, unknown>) : raw;
  const questionsLeft = Number(daily.questionsLeft ?? daily.questions_left);
  const questionsLimit = Number(daily.questionsLimit ?? daily.questions_limit);
  if ([questionsLeft, questionsLimit].every(Number.isFinite)) {
    const spendUsd = Number(daily.spendUsd ?? daily.spend_usd);
    const limitUsd = Number(daily.limitUsd ?? daily.limit_usd);
    return {
      questionsLeft: Math.max(0, Math.round(questionsLeft)),
      questionsLimit: Math.max(0, Math.round(questionsLimit)),
      spendUsd: Number.isFinite(spendUsd) ? spendUsd : 0,
      limitUsd: Number.isFinite(limitUsd) ? limitUsd : 0,
      resetsAt: typeof daily.resetsAt === 'string' ? daily.resetsAt : '',
    };
  }
  const checksLeft = Number(raw.checksLeft ?? raw.checks_left);
  const checksLimit = Number(raw.checksLimit ?? raw.checks_limit);
  if (![checksLeft, checksLimit].every(Number.isFinite)) return null;
  return {
    questionsLeft: Math.max(0, Math.round(checksLeft)),
    questionsLimit: Math.max(0, Math.round(checksLimit)),
    spendUsd: 0,
    limitUsd: 0,
    resetsAt: typeof raw.renews === 'string' ? raw.renews : typeof raw.resetsAt === 'string' ? raw.resetsAt : '',
    period: 'month',
  };
}

export function quotaLabel(quota: QuotaSnapshot | null, language: 'en' | 'tr'): string {
  if (!quota || quota.questionsLimit <= 0) return language === 'tr' ? 'Kota bilinmiyor' : 'Quota unknown';
  const count = quota.questionsLeft;
  if (quota.period === 'month') {
    return language === 'tr'
      ? `${count} kontrol kaldı`
      : `${count} ${count === 1 ? 'check' : 'checks'} left`;
  }
  return language === 'tr'
    ? `Bugün yaklaşık ${count} soru kaldı`
    : `About ${count} ${count === 1 ? 'question' : 'questions'} left today`;
}

export function quotaFromHeaders(headers: Headers): QuotaSnapshot | null {
  const remaining = headers.get('X-Kriko-Quota-Remaining');
  const limit = headers.get('X-Kriko-Quota-Limit');
  if (remaining === null || limit === null) return null;
  const questionsLeft = Number(remaining);
  const questionsLimit = Number(limit);
  if (![questionsLeft, questionsLimit].every(Number.isFinite)) return null;
  return {
    questionsLeft: Math.max(0, Math.round(questionsLeft)),
    questionsLimit: Math.max(0, Math.round(questionsLimit)),
    spendUsd: Number(headers.get('X-Kriko-Quota-Spend')) || 0,
    limitUsd: Number(headers.get('X-Kriko-Quota-Limit-Usd')) || 0,
    resetsAt: headers.get('X-Kriko-Quota-Reset') ?? '',
  };
}

async function readError(response: Response): Promise<ProviderError> {
  let message = `The Kriko service answered ${response.status}.`;
  let code = '';
  try {
    const parsed = await response.json() as Record<string, unknown>;
    const error = parsed.error && typeof parsed.error === 'object' ? (parsed.error as Record<string, unknown>) : parsed;
    if (typeof error.message === 'string') message = error.message;
    if (typeof error.code === 'string') code = error.code;
  } catch {
    // The status is the honest part.
  }
  return new ProviderError(response.status, message.slice(0, 300), code);
}

export async function createSession(settings: Settings, force = false): Promise<StoredSession> {
  if (!force) {
    const existing = await loadSession();
    if (existing && Date.now() - existing.at < 20 * 24 * 60 * 60 * 1000) return existing;
  }
  const device = await deviceId();
  const region = regionOf(typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : []);
  const response = await fetch(`${settings.gateway.replace(/\/+$/, '')}/v1/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device, region, client: 'extension' }),
  });
  if (!response.ok) throw await readError(response);
  const body = await response.json() as Record<string, unknown>;
  if (typeof body.token !== 'string' || typeof body.userId !== 'string') {
    throw new ProviderError(502, 'The Kriko service did not return a session.');
  }
  const session: StoredSession = {
    token: body.token,
    userId: body.userId,
    plan: typeof body.plan === 'string' ? body.plan : 'free',
    quota: quotaOf(body.quota),
    signedInWith: signedInWithOf(body.signedInWith),
    at: Date.now(),
  };
  await saveSession(session);
  await applyAffiliates(body.affiliates);
  return session;
}

export async function refreshAccount(settings: Settings): Promise<StoredSession | null> {
  const session = await loadSession();
  if (!session) return null;
  try {
    const response = await fetch(`${settings.gateway.replace(/\/+$/, '')}/v1/me`, {
      headers: { Authorization: `Bearer ${session.token}`, 'Accept-Language': navigator.language ?? 'en' },
    });
    if (response.status === 401) {
      await clearSession();
      return null;
    }
    if (!response.ok) return session;
    const body = await response.json() as Record<string, unknown>;
    const signedInWith = signedInWithOf(body.signedInWith);
    const next: StoredSession = {
      ...session,
      plan: typeof body.plan === 'string' ? body.plan : session.plan,
      quota: quotaOf(body.quota) ?? session.quota,
      signedInWith: signedInWith.length ? signedInWith : session.signedInWith,
      at: Date.now(),
    };
    await saveSession(next);
    await applyAffiliates(body.affiliates);
    return next;
  } catch {
    return session;
  }
}

export function googleAuthUrl(clientId: string, redirectUri: string, nonce: string, state = ''): string {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'id_token',
    scope: 'openid email profile',
    redirect_uri: redirectUri,
    nonce,
    ...(state ? { state } : {}),
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

function jwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function signInWithGoogle(settings: Settings, clientId: string): Promise<StoredSession> {
  if (!clientId.trim()) throw new ProviderError(400, 'Google sign-in is not configured in this build.');
  const redirectUri = browser.identity.getRedirectURL() ?? '';
  if (!redirectUri) throw new ProviderError(400, 'This browser did not provide a sign-in redirect address.');
  const nonce = crypto.randomUUID();
  const state = crypto.randomUUID();
  const url = googleAuthUrl(clientId, redirectUri, nonce, state);
  const result = await browser.identity.launchWebAuthFlow({ url, interactive: true });
  if (!result) throw new ProviderError(401, 'Google sign-in closed before it returned a result.');
  const fragment = new URL(result).hash.replace(/^#/, '');
  const params = new URLSearchParams(fragment);
  if (params.get('state') !== state) throw new ProviderError(401, 'Google sign-in state did not match.');
  const idToken = params.get('id_token') ?? '';
  if (!idToken) throw new ProviderError(401, 'Google sign-in did not return an identity token.');
  if (jwtPayload(idToken)?.nonce !== nonce) throw new ProviderError(401, 'Google sign-in nonce did not match.');
  const device = await deviceId();
  const response = await fetch(`${settings.gateway.replace(/\/+$/, '')}/v1/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${(await createSession(settings)).token}` },
    body: JSON.stringify({ idToken, device }),
  });
  if (!response.ok) throw await readError(response);
  const body = await response.json() as Record<string, unknown>;
  if (typeof body.token !== 'string') throw new ProviderError(502, 'The Kriko service did not return an account token.');
  const session: StoredSession = {
    token: body.token,
    userId: typeof body.userId === 'string' ? body.userId : '',
    plan: typeof body.plan === 'string' ? body.plan : 'free',
    quota: quotaOf(body.quota),
    signedInWith: signedInWithOf(body.signedInWith),
    at: Date.now(),
  };
  await saveSession(session);
  await applyAffiliates(body.affiliates);
  return session;
}
