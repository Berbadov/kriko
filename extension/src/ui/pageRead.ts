import type { PageReadResult } from '../lib/messaging';

/**
 * Which page read the panel shows. A pending handoff's product (a pressed K,
 * a context-menu check) is authoritative for the panel it was written for; the
 * ambient read of whatever tab happens to be active must not overwrite it when
 * it resolves later.
 */
export function preferredPageRead(current: PageReadResult | null, next: PageReadResult, pinned = true): PageReadResult {
  return pinned && current?.product ? current : next;
}
