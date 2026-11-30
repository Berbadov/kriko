import { browser } from 'wxt/browser';

/**
 * The review prompt's pure side: when a finished answer earns the small
 * "Is Kriko useful?" card, and what the reader's answer silences for good.
 * The UI shows it on Chrome only; the count itself is kept on every browser.
 */

export const REVIEW_STORE_KEY = 'kriko.review.v1';
export const REVIEW_THRESHOLD = 5;
const REMIND_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const SEEN_CAP = 200;

export const STORE_URL = 'https://chromewebstore.google.com/detail/bdifnaggafjokndlpjgmlfappcoehdjb';
export const REVIEWS_URL = `${STORE_URL}/reviews`;
export const SITE_URL = 'https://kriko.cc/';
export const FEEDBACK_URL = 'https://kriko.cc/feedback/';

export type ReviewChoice = '' | 'rate' | 'feedback';

export interface ReviewState {
  successes: number;
  seen: string[];
  dismissedAt: number;
  choice: ReviewChoice;
}

export function emptyReview(): ReviewState {
  return { successes: 0, seen: [], dismissedAt: 0, choice: '' };
}

export function normalizeReview(raw: unknown): ReviewState {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const seen = Array.isArray(value.seen)
    ? value.seen.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(-SEEN_CAP)
    : [];
  return {
    successes: typeof value.successes === 'number' && Number.isFinite(value.successes)
      ? Math.max(0, Math.floor(value.successes))
      : 0,
    seen,
    dismissedAt: typeof value.dismissedAt === 'number' && Number.isFinite(value.dismissedAt)
      ? Math.max(0, value.dismissedAt)
      : 0,
    choice: value.choice === 'rate' || value.choice === 'feedback' ? value.choice : '',
  };
}

export function recordSuccess(state: ReviewState, messageId: string, ok: boolean): ReviewState {
  if (!ok || !messageId || state.seen.includes(messageId)) return state;
  return { ...state, successes: state.successes + 1, seen: [...state.seen, messageId].slice(-SEEN_CAP) };
}

export function reviewDue(state: ReviewState, now: number): boolean {
  if (state.choice) return false;
  if (state.successes < REVIEW_THRESHOLD) return false;
  if (state.dismissedAt && now - state.dismissedAt < REMIND_AFTER_MS) return false;
  return true;
}

export function dismissReview(state: ReviewState, now: number): ReviewState {
  return { ...state, dismissedAt: now };
}

export function chooseReview(state: ReviewState, choice: 'rate' | 'feedback'): ReviewState {
  return { ...state, choice };
}

export function shareUrl(browserName: string): string {
  return browserName === 'chrome' ? STORE_URL : SITE_URL;
}

export async function loadReviewState(): Promise<ReviewState> {
  const stored = await browser.storage.local.get(REVIEW_STORE_KEY);
  return normalizeReview(stored[REVIEW_STORE_KEY]);
}

export async function saveReviewState(state: ReviewState): Promise<void> {
  await browser.storage.local.set({ [REVIEW_STORE_KEY]: state });
}

export async function recordReviewSuccess(messageId: string, ok: boolean): Promise<ReviewState> {
  const state = await loadReviewState();
  const next = recordSuccess(state, messageId, ok);
  if (next !== state) await saveReviewState(next);
  return next;
}
