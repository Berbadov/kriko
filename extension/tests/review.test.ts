import { beforeEach, describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';

import {
  REVIEW_STORE_KEY,
  REVIEW_THRESHOLD,
  chooseReview,
  dismissReview,
  emptyReview,
  normalizeReview,
  recordReviewSuccess,
  recordSuccess,
  reviewDue,
  saveReviewState,
  shareUrl,
} from '../src/growth/review';

const DAY = 24 * 60 * 60 * 1000;

describe('review prompt decision', () => {
  beforeEach(() => browser.storage.local.remove(REVIEW_STORE_KEY));

  it('counts only unseen successful answers', () => {
    let state = emptyReview();
    state = recordSuccess(state, 'a', true);
    state = recordSuccess(state, 'a', true);
    state = recordSuccess(state, 'b', false);
    expect(state.successes).toBe(1);
    expect(state.seen).toEqual(['a']);
  });

  it('asks after the fifth success and not before', () => {
    let state = emptyReview();
    for (let i = 0; i < REVIEW_THRESHOLD - 1; i += 1) state = recordSuccess(state, `m${i}`, true);
    expect(reviewDue(state, 1000)).toBe(false);
    state = recordSuccess(state, 'fifth', true);
    expect(reviewDue(state, 1000)).toBe(true);
  });

  it('never asks again after a choice', () => {
    const state = chooseReview({ ...emptyReview(), successes: 5 }, 'rate');
    expect(reviewDue(state, Date.now() + 400 * DAY)).toBe(false);
  });

  it('asks once more thirty days after a dismissal, then waits another thirty', () => {
    const now = 1_000_000_000_000;
    let state = dismissReview({ ...emptyReview(), successes: 5 }, now);
    expect(reviewDue(state, now + 29 * DAY)).toBe(false);
    expect(reviewDue(state, now + 30 * DAY)).toBe(true);
    state = dismissReview(state, now + 30 * DAY);
    expect(reviewDue(state, now + 59 * DAY)).toBe(false);
    expect(reviewDue(state, now + 60 * DAY)).toBe(true);
  });

  it('keeps the count across storage and counts a message once', async () => {
    await saveReviewState({ successes: 4, seen: ['a'], dismissedAt: 0, choice: '' });
    await recordReviewSuccess('b', true);
    const state = await recordReviewSuccess('b', true);
    expect(state.successes).toBe(5);
    const stored = await browser.storage.local.get(REVIEW_STORE_KEY);
    expect(stored[REVIEW_STORE_KEY]).toMatchObject({ successes: 5, seen: ['a', 'b'] });
  });

  it('normalizes broken stored state', () => {
    expect(normalizeReview(null)).toEqual(emptyReview());
    expect(normalizeReview({ successes: 'x', seen: 'a', dismissedAt: -5, choice: 'nope' })).toEqual(emptyReview());
  });

  it('shares the store link on Chrome and the site elsewhere', () => {
    expect(shareUrl('chrome')).toBe('https://chromewebstore.google.com/detail/bdifnaggafjokndlpjgmlfappcoehdjb');
    expect(shareUrl('firefox')).toBe('https://kriko.cc/');
    expect(shareUrl('edge')).toBe('https://kriko.cc/');
  });
});
