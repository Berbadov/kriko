import { describe, expect, it } from 'vitest';

import { quotaFromHeaders, quotaLabel, quotaOf } from '../src/engine-bridge/session';

describe('quota display', () => {
  it('reads the account body shape', () => {
    expect(quotaOf({ questionsLeft: 24, questionsLimit: 25, spendUsd: 0.004, limitUsd: 0.1, resetsAt: '2026-11-25T00:00:00Z' })).toEqual({
      questionsLeft: 24,
      questionsLimit: 25,
      spendUsd: 0.004,
      limitUsd: 0.1,
      resetsAt: '2026-11-25T00:00:00Z',
    });
    expect(quotaOf({ daily: { questions_left: 3, questions_limit: 25 } })?.questionsLeft).toBe(3);
    expect(quotaOf({ checksLeft: 500, checksLimit: 500, renews: '1 December' })).toEqual({
      questionsLeft: 500,
      questionsLimit: 500,
      spendUsd: 0,
      limitUsd: 0,
      resetsAt: '1 December',
      period: 'month',
    });
    expect(quotaOf(null)).toBeNull();
  });

  it('reads the response headers the gateway exposes', () => {
    const headers = new Headers({
      'X-Kriko-Quota-Remaining': '25',
      'X-Kriko-Quota-Limit': '25',
      'X-Kriko-Quota-Spend': '0',
      'X-Kriko-Quota-Limit-Usd': '0.1',
      'X-Kriko-Quota-Reset': '2026-11-25T00:00:00.000Z',
    });
    expect(quotaFromHeaders(headers)).toMatchObject({ questionsLeft: 25, questionsLimit: 25, limitUsd: 0.1 });
    expect(quotaFromHeaders(new Headers())).toBeNull();
  });

  it('says the estimate in the reader language', () => {
    const quota = { questionsLeft: 25, questionsLimit: 25, spendUsd: 0, limitUsd: 0.1, resetsAt: '' };
    expect(quotaLabel(quota, 'en')).toBe('About 25 questions left today');
    expect(quotaLabel(quota, 'tr')).toBe('Bugün yaklaşık 25 soru kaldı');
    expect(quotaLabel({ ...quota, questionsLeft: 500, questionsLimit: 500, period: 'month' }, 'en')).toBe('500 checks left');
    expect(quotaLabel({ ...quota, questionsLeft: 500, questionsLimit: 500, period: 'month' }, 'tr')).toBe('500 kontrol kaldı');
    expect(quotaLabel(null, 'en')).toBe('Quota unknown');
  });
});
