/**
 * The reader's Kriko account, as the hosted server describes it.
 *
 * Pure: no React, no storage, no native modules. The account context calls
 * these with a bearer it holds; the offline tests call them with plain objects.
 * The server is the only judge of plan and allowance. Nothing here grants a
 * check, it only reads what the server says and decides what to offer.
 */

import { getLanguage } from '../i18n';

export type PlanName = 'free' | 'plus' | 'pro';

export interface AccountQuota {
  checksLeft: number;
  checksLimit: number;
  quickLeft: number;
  /** ISO date the monthly allowance renews, or '' when the server did not say. */
  renews: string;
  bonusChecks: number;
  rewardsToday: number;
  rewardsMaxPerDay: number;
  /** Verified ad views toward the next bonus check. */
  rewardProgress: number;
  /** Views one bonus check takes in this region (Turkey: 3); at least 1. */
  rewardsPerCheck: number;
  /** Bonus checks that can be earned a month (0 when the server did not say). */
  bonusChecksMaxPerMonth: number;
  /** Screenshot reads left today, or null when the server did not say. */
  visionLeftToday: number | null;
}

/** What one research check may do on a plan. */
export interface ResearchLimits {
  /** Searches and page reads one check may make. */
  retrievals: number;
  /** Whether the "Deep" research depth is open. */
  deep: boolean;
}

/**
 * The server's table (`server/src/config.ts`, RESEARCH_RETRIEVALS), kept here
 * for the moment before the account is read. The server enforces its own.
 */
export const RESEARCH_LIMITS: Record<PlanName, ResearchLimits> = {
  free: { retrievals: 3, deep: false },
  plus: { retrievals: 3, deep: true },
  pro: { retrievals: 5, deep: true },
};

/** A hosted reader's limits: what the server said, else the plan's row, else the free row. */
export function researchLimitsOf(account: Pick<Account, 'plan' | 'limits'> | null | undefined): ResearchLimits {
  if (!account) return RESEARCH_LIMITS.free;
  return account.limits ?? RESEARCH_LIMITS[account.plan];
}

/** The depth a turn runs at: "Deep" (above 50) needs a plan that includes it. */
export function allowedThoroughness(level: number, limits: ResearchLimits | null | undefined): number {
  return limits && !limits.deep ? Math.min(level, 50) : level;
}

export interface UsageCounts {
  checks: number;
  quick: number;
  vision: number;
  watch: number;
}

/** The reader's telemetry choice, as the server holds it. Off until changed. */
export interface TelemetryConsent {
  usage: boolean;
  content: boolean;
  version: string;
  at: string | null;
}

export const NO_CONSENT: TelemetryConsent = { usage: false, content: false, version: '', at: null };

/** The consent block of `/v1/me`, `/v1/session` and `/v1/auth/*`, read defensively. */
export function parseConsent(value: unknown): TelemetryConsent {
  const row = record(value);
  return {
    usage: row.usage === true,
    content: row.content === true,
    version: text(row.version).slice(0, 32),
    at: typeof row.at === 'string' && row.at ? row.at : null,
  };
}

export interface Account {
  userId: string;
  plan: PlanName;
  /** Sign-in providers attached to this account, e.g. `['google']`. */
  signedInWith: string[];
  quota: AccountQuota;
  /** Research limits as the server stated them; null from a server that does not say. */
  limits: ResearchLimits | null;
  /** Cost is deliberately dropped: it is the server's business, not the reader's. */
  usage: { month: UsageCounts; today: UsageCounts };
  /** The account's telemetry consent; the app adopts it after a sign-in. */
  consent: TelemetryConsent;
  /**
   * The gateway's switch for the floating scanner's screen capture; null when
   * the server did not say, in which case the cached answer stands.
   */
  screenCapture: boolean | null;
}

/**
 * The codes that mean "this allowance is used up", with the server's words to
 * show and the plans to offer. `user_daily_spend` (429) is this reader's own
 * daily spend cap: plans help, an ad does not.
 */
export const QUOTA_CODES = [
  'checks_exhausted',
  'daily_cap',
  'quick_exhausted',
  'vision_daily_cap',
  'watch_daily_cap',
  'user_daily_spend',
  'user_monthly_spend',
] as const;
export type QuotaCode = (typeof QUOTA_CODES)[number];

/** Codes a rewarded ad can help with: it adds one research check, nothing else. */
export const REWARDABLE_CODES: readonly QuotaCode[] = ['checks_exhausted', 'daily_cap'];

/**
 * Refusals the reader only needs explained: the server's sentence is shown
 * as-is, with no ad and no plans offered. `watch_search_cap` never reaches the
 * reader at all: price watches skip their search and keep reading the page.
 */
export const MESSAGE_ONLY_CODES = [
  'request_too_large',
  'too_many_accounts',
  'integrity_failed',
  'watch_search_cap',
] as const;

/** The bearer is no longer valid on the server (deleted account, rotated secret). */
export const SESSION_INVALID = 'session_invalid';

export function isQuotaCode(code: unknown): code is QuotaCode {
  return typeof code === 'string' && (QUOTA_CODES as readonly string[]).includes(code);
}

/**
 * What an out-of-allowance answer offers: an ad only for a check-shaped limit
 * and only when the account can still earn one today; plans always.
 */
export function quotaOffers(
  code: string | undefined,
  account: Account | null,
  adsEnabled: boolean,
): { watchAd: boolean; plans: boolean } {
  if (!isQuotaCode(code)) return { watchAd: false, plans: false };
  return {
    watchAd: REWARDABLE_CODES.includes(code) && canWatchRewardAd(account, adsEnabled),
    plans: true,
  };
}

/** A reward landed once the server's bonus count has gone up. */
export function rewardLanded(before: Account | null, after: Account | null): boolean {
  if (!after) return false;
  return after.quota.bonusChecks > (before?.quota.bonusChecks ?? 0);
}

/**
 * A view was counted but has not made a whole check yet (regions where one
 * check takes several views): the progress toward the next one went up.
 */
export function rewardCounted(before: Account | null, after: Account | null): boolean {
  if (!after || rewardLanded(before, after)) return false;
  return after.quota.rewardProgress > (before?.quota.rewardProgress ?? 0)
    || after.quota.rewardsToday > (before?.quota.rewardsToday ?? 0);
}

/**
 * The rewarded-ad button's words. Where one check takes several views it says
 * so, and which view this is: "Watch ads for 1 more check (2 of 3)".
 */
export function rewardOfferLabel(account: Account | null): string {
  const perCheck = account?.quota.rewardsPerCheck ?? 1;
  if (perCheck <= 1) return 'Watch an ad (+1 check)';
  const next = Math.min(perCheck, (account?.quota.rewardProgress ?? 0) + 1);
  return `Watch ads for 1 more check (${next} of ${perCheck})`;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** A count the server may leave out (older servers): null then, not 0. */
function optionalCount(value: unknown): number | null {
  return value === undefined || value === null || value === '' ? null : count(value);
}

export function normalizePlan(value: unknown): PlanName {
  const plan = text(value).toLowerCase();
  return plan === 'plus' || plan === 'pro' ? plan : 'free';
}

function usageCounts(value: unknown): UsageCounts {
  const row = record(value);
  return { checks: count(row.checks), quick: count(row.quick), vision: count(row.vision), watch: count(row.watch) };
}

/** A `/v1/me`, `/v1/session` or `/v1/auth/*` body, read defensively. Null when it names no user. */
export function parseAccount(body: unknown): Account | null {
  const row = record(body);
  const userId = text(row.userId);
  if (!userId) return null;
  const quota = record(row.quota);
  const usage = record(row.usage);
  return {
    userId,
    plan: normalizePlan(row.plan),
    signedInWith: Array.isArray(row.signedInWith)
      ? row.signedInWith.map(text).filter(Boolean)
      : [],
    quota: {
      checksLeft: count(quota.checksLeft),
      checksLimit: count(quota.checksLimit),
      quickLeft: count(quota.quickLeft),
      renews: text(quota.renews),
      bonusChecks: count(quota.bonusChecks),
      rewardsToday: count(quota.rewardsToday),
      rewardsMaxPerDay: count(quota.rewardsMaxPerDay),
      rewardProgress: count(quota.rewardProgress),
      rewardsPerCheck: Math.max(1, count(quota.rewardsPerCheck)),
      bonusChecksMaxPerMonth: count(quota.bonusChecksMaxPerMonth),
      visionLeftToday: optionalCount(quota.visionLeftToday),
    },
    limits: parseLimits(row.limits),
    usage: { month: usageCounts(usage.month), today: usageCounts(usage.today) },
    consent: parseConsent(row.consent),
    screenCapture: typeof row.screenCapture === 'boolean' ? row.screenCapture : null,
  };
}

function parseLimits(value: unknown): ResearchLimits | null {
  const row = record(value);
  const retrievals = count(row.researchRetrievals);
  if (!retrievals) return null;
  return { retrievals: Math.min(retrievals, 12), deep: row.deepResearch === true };
}

/** A server error body `{error: {message, code?}}`, read the way the providers read theirs. */
export function parseServerError(body: unknown): { message: string; code: string } {
  const row = record(body);
  const error = record(row.error);
  return {
    message: text(error.message) || text(row.message),
    code: text(error.code) || text(row.code),
  };
}

/** "Watch an ad for 1 more check" is offered only to a free account with rewards left today. */
export function canWatchRewardAd(account: Account | null, adsEnabled: boolean): boolean {
  if (!adsEnabled || !account) return false;
  if (account.plan !== 'free') return false;
  // A server with rewards switched off says so with a ceiling of 0.
  if (account.quota.rewardsMaxPerDay <= 0) return false;
  return account.quota.rewardsToday < account.quota.rewardsMaxPerDay;
}

export interface AnswerAdInput {
  adsEnabled: boolean;
  plan: PlanName | null;
  /** The answer has finished drawing. */
  done: boolean;
  /** Any turn is running right now. */
  streaming: boolean;
  hasText: boolean;
  failed: boolean;
  stopped: boolean;
  /** Only the latest answer in a conversation carries one, so a thread never stacks them. */
  latest: boolean;
}

/**
 * One calm native ad under a finished answer, for free accounts only. Never
 * while anything streams, never under a failed or stopped answer, and never
 * when the plan is not known yet (a paying reader must not see one by accident).
 */
export function shouldShowAnswerAd(input: AnswerAdInput): boolean {
  return input.adsEnabled
    && input.plan === 'free'
    && input.done
    && !input.streaming
    && input.hasText
    && !input.failed
    && !input.stopped
    && input.latest;
}

/** Which plan a store package sells: `plus`, `plus:monthly`, `$rc_monthly_plus`, `pro_monthly`… */
export function planOfProduct(...identifiers: string[]): Exclude<PlanName, 'free'> | null {
  for (const raw of identifiers) {
    const id = raw.toLowerCase();
    const base = id.split(':')[0] ?? id;
    if (/(^|[^a-z])pro([^a-z]|$)/.test(base)) return 'pro';
    if (/(^|[^a-z])plus([^a-z]|$)/.test(base)) return 'plus';
  }
  return null;
}

/** `tr-TR` → `TR`, `en_US` → `US`, `zh-Hant-TW` → `TW`; '' when the tag carries no region. */
export function regionFromLocale(tag: string | null | undefined): string {
  if (!tag) return '';
  const parts = tag.replace(/_/g, '-').split('-').slice(1);
  for (const part of parts) {
    if (/^[A-Za-z]{2}$/.test(part)) return part.toUpperCase();
    if (/^\d{3}$/.test(part)) return part;
  }
  return '';
}

/** The device's region from the JS runtime's locale; '' when Intl cannot say. */
export function deviceRegion(): string {
  try {
    return regionFromLocale(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return '';
  }
}

/** A renew date as the reader's calendar writes it; '' when the server sent nothing usable. */
export function formatRenewDate(iso: string, language: 'en' | 'tr'): string {
  if (!iso) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  try {
    return at.toLocaleDateString(language === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'long' });
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/* ------------------------------------------------------------- requests -- */

/** A failed account request, with the status and server code kept for the caller. */
export class AccountRequestError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = '') {
    super(message);
    this.name = 'AccountRequestError';
    this.status = status;
    this.code = code;
  }
}

async function call(
  api: string,
  path: string,
  init: { method: string; token?: string; body?: unknown },
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(`${api}${path}`, {
      method: init.method,
      headers: {
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        'Accept-Language': getLanguage(),
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    throw new AccountRequestError(0, 'The Kriko service could not be reached.');
  }
  const body = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const { message, code } = parseServerError(body);
    throw new AccountRequestError(response.status, message || `The Kriko service answered ${response.status}.`, code);
  }
  return record(body);
}

export async function fetchAccount(api: string, token: string): Promise<Account> {
  const body = await call(api, '/v1/me', { method: 'GET', token });
  const account = parseAccount(body);
  if (!account) throw new AccountRequestError(0, 'The Kriko service did not describe this account.');
  return account;
}

/** Attach a Google sign-in; the server answers with the account's own bearer, which replaces ours. */
export async function linkGoogle(
  api: string,
  token: string,
  idToken: string,
  device?: string,
): Promise<{ token: string; account: Account }> {
  const body = await call(api, '/v1/auth/google', {
    method: 'POST',
    token,
    body: { idToken, ...(device ? { device } : {}) },
  });
  const next = text(body.token);
  const account = parseAccount(body);
  if (!next || !account) throw new AccountRequestError(0, 'The sign-in did not return an account.');
  return { token: next, account };
}

export async function deleteAccountRequest(api: string, token: string): Promise<void> {
  await call(api, '/v1/account', { method: 'DELETE', token });
}
