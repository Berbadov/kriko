import type { QuotaSnapshot } from '../engine-bridge/session';

/**
 * When the free allowance is over and what still works: the pure side of the
 * upgrade card. The gateway's codes and their reset cadence live in the
 * server's ledger.ts; this only reads what it says, never grants a check.
 */

export const QUOTA_ERROR_CODES: readonly string[] = [
  'checks_exhausted',
  'daily_cap',
  'quick_exhausted',
  'vision_daily_cap',
  'watch_daily_cap',
  'user_daily_spend',
  'user_monthly_spend',
];

const RESETS_DAILY: readonly string[] = ['daily_cap', 'vision_daily_cap', 'watch_daily_cap', 'user_daily_spend'];

export type UpgradeKind = 'none' | 'day' | 'month';

export interface UpgradeState {
  kind: UpgradeKind;
  /** When the allowance comes back, as the gateway wrote it; '' when it did not say. */
  resets: string;
}

export function isQuotaErrorCode(code: string | undefined): boolean {
  return typeof code === 'string' && QUOTA_ERROR_CODES.includes(code);
}

export function quotaAtZero(plan: string | undefined, quota: QuotaSnapshot | null): boolean {
  if ((plan ?? 'free') !== 'free' || !quota || quota.questionsLimit <= 0) return false;
  return quota.questionsLeft <= 0;
}

export function upgradeState(input: {
  errorCode?: string;
  plan?: string;
  quota?: QuotaSnapshot | null;
}): UpgradeState {
  const quota = input.quota ?? null;
  if (isQuotaErrorCode(input.errorCode)) {
    if (RESETS_DAILY.includes(input.errorCode!)) return { kind: 'day', resets: '' };
    return { kind: 'month', resets: quota?.period === 'month' ? quota.resetsAt : '' };
  }
  if (quotaAtZero(input.plan, quota) && quota) {
    return quota.period === 'month' ? { kind: 'month', resets: quota.resetsAt } : { kind: 'day', resets: '' };
  }
  return { kind: 'none', resets: '' };
}

export interface ChecksLeft {
  count: number;
  period: 'day' | 'month';
}

/** The composer's quiet hint: free plan only, and only the last three checks. */
export function checksLeftHint(plan: string | undefined, quota: QuotaSnapshot | null): ChecksLeft | null {
  if ((plan ?? 'free') !== 'free' || !quota || quota.questionsLimit <= 0) return null;
  if (quota.questionsLeft <= 0 || quota.questionsLeft > 3) return null;
  return { count: quota.questionsLeft, period: quota.period === 'month' ? 'month' : 'day' };
}

/** A retry can only work when the refreshed account still has checks to spend. */
export function retryAfterUpgrade(plan: string | undefined, quota: QuotaSnapshot | null): boolean {
  if ((plan ?? 'free') !== 'free') return true;
  return Boolean(quota && quota.questionsLimit > 0 && quota.questionsLeft > 0);
}

export function planLabel(plan: string | undefined, language: 'en' | 'tr'): string {
  if (plan === 'plus' || plan === 'pro') return plan === 'plus' ? 'Plus' : 'Pro';
  return language === 'tr' ? 'Ücretsiz plan' : 'Free plan';
}

const TR_MONTHS: Record<string, string> = {
  January: 'Ocak',
  February: 'Şubat',
  March: 'Mart',
  April: 'Nisan',
  May: 'Mayıs',
  June: 'Haziran',
  July: 'Temmuz',
  August: 'Ağustos',
  September: 'Eylül',
  October: 'Ekim',
  November: 'Kasım',
  December: 'Aralık',
};

/** The gateway writes renewal dates in English ("1 December"); the reader reads them in theirs. */
export function formatRenews(text: string, language: 'en' | 'tr'): string {
  if (language !== 'tr') return text;
  return text.replace(/[A-Za-z]+/g, (word) => TR_MONTHS[word] ?? word);
}
