/** The storage record the background writes before it opens a panel. */
export interface PendingRecord {
  question?: unknown;
  product?: unknown;
  at?: unknown;
}

/** A handoff left unread longer than this is dead: the panel it was written for never took it. */
export const PENDING_TAKEOVER_MS = 30_000;

export type PendingDecision = 'take' | 'leave' | 'drop';

/**
 * Whether this panel surface may consume a pending handoff.
 *
 * The record is written for the panel the background is about to open. Any
 * other open surface — the first-run tab, a panel in another window — hears the
 * same storage change and must leave it alone, or the panel that opens arrives
 * empty. A visible surface drops a record too old to be the one it was opened
 * for, so a stale handoff cannot linger.
 */
export function pendingDecision(value: PendingRecord | undefined, now: number, visible: boolean): PendingDecision {
  if (!value || typeof value.question !== 'string' || !value.question.trim()) return 'leave';
  if (!visible) return 'leave';
  if (typeof value.at === 'number' && now - value.at > PENDING_TAKEOVER_MS) return 'drop';
  return 'take';
}
