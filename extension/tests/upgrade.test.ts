import { describe, expect, it } from 'vitest';

import {
  checksLeftHint,
  formatRenews,
  isQuotaErrorCode,
  planLabel,
  quotaAtZero,
  retryAfterUpgrade,
  upgradeState,
} from '../src/ui/upgrade';

const month = (left: number, resetsAt = '1 December') => ({
  questionsLeft: left,
  questionsLimit: 20,
  spendUsd: 0,
  limitUsd: 0,
  resetsAt,
  period: 'month' as const,
});

const day = (left: number, resetsAt = '') => ({
  questionsLeft: left,
  questionsLimit: 25,
  spendUsd: 0,
  limitUsd: 0.1,
  resetsAt,
});

describe('quota error to upgrade card', () => {
  it('maps the gateway codes to when the allowance resets', () => {
    expect(upgradeState({ errorCode: 'checks_exhausted', plan: 'free', quota: month(0) }))
      .toEqual({ kind: 'month', resets: '1 December' });
    expect(upgradeState({ errorCode: 'daily_cap', plan: 'free', quota: null }))
      .toEqual({ kind: 'day', resets: '' });
    expect(upgradeState({ errorCode: 'checks_exhausted', quota: null }))
      .toEqual({ kind: 'month', resets: '' });
    expect(upgradeState({ errorCode: 'user_daily_spend' })).toEqual({ kind: 'day', resets: '' });
    expect(upgradeState({ errorCode: 'user_monthly_spend', quota: month(0) }))
      .toEqual({ kind: 'month', resets: '1 December' });
    expect(upgradeState({ errorCode: 'rate_limited' })).toEqual({ kind: 'none', resets: '' });
    expect(upgradeState({ errorCode: undefined, plan: 'free', quota: null })).toEqual({ kind: 'none', resets: '' });
  });

  it('treats a free account at zero as exhausted, and a paid plan never', () => {
    expect(upgradeState({ plan: 'free', quota: month(0) })).toEqual({ kind: 'month', resets: '1 December' });
    expect(upgradeState({ plan: 'plus', quota: month(0) })).toEqual({ kind: 'none', resets: '' });
    expect(upgradeState({ plan: 'free', quota: day(0) })).toEqual({ kind: 'day', resets: '' });
    expect(quotaAtZero('free', month(0))).toBe(true);
    expect(quotaAtZero(undefined, month(0))).toBe(true);
    expect(quotaAtZero('pro', month(0))).toBe(false);
    expect(quotaAtZero('free', null)).toBe(false);
    expect(quotaAtZero('free', { questionsLeft: 0, questionsLimit: 0, spendUsd: 0, limitUsd: 0, resetsAt: '' })).toBe(false);
  });

  it('shows the composer hint only on the last three free checks', () => {
    expect(checksLeftHint('free', month(3))).toEqual({ count: 3, period: 'month' });
    expect(checksLeftHint('free', month(1))).toEqual({ count: 1, period: 'month' });
    expect(checksLeftHint('free', day(2))).toEqual({ count: 2, period: 'day' });
    expect(checksLeftHint('free', month(4))).toBeNull();
    expect(checksLeftHint('free', month(0))).toBeNull();
    expect(checksLeftHint('plus', month(2))).toBeNull();
    expect(checksLeftHint(undefined, month(2))).toEqual({ count: 2, period: 'month' });
    expect(checksLeftHint('free', null)).toBeNull();
  });

  it('offers a retry only when the refreshed account can still spend a check', () => {
    expect(retryAfterUpgrade('plus', null)).toBe(true);
    expect(retryAfterUpgrade('pro', month(0))).toBe(true);
    expect(retryAfterUpgrade('free', month(12))).toBe(true);
    expect(retryAfterUpgrade('free', month(0))).toBe(false);
    expect(retryAfterUpgrade(undefined, null)).toBe(false);
  });

  it('names the plan and localises the renew date', () => {
    expect(planLabel('free', 'en')).toBe('Free plan');
    expect(planLabel(undefined, 'tr')).toBe('Ücretsiz plan');
    expect(planLabel('plus', 'tr')).toBe('Plus');
    expect(planLabel('pro', 'en')).toBe('Pro');
    expect(formatRenews('1 December', 'tr')).toBe('1 Aralık');
    expect(formatRenews('1 December', 'en')).toBe('1 December');
    expect(formatRenews('', 'tr')).toBe('');
  });

  it('recognises the quota codes the gateway sends', () => {
    for (const code of ['checks_exhausted', 'daily_cap', 'quick_exhausted', 'user_daily_spend', 'user_monthly_spend']) {
      expect(isQuotaErrorCode(code)).toBe(true);
    }
    expect(isQuotaErrorCode('rate_limited')).toBe(false);
    expect(isQuotaErrorCode('session_invalid')).toBe(false);
    expect(isQuotaErrorCode(undefined)).toBe(false);
  });
});
