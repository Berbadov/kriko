/**
 * The gateway's affiliate rules, held in memory and in extension storage.
 *
 * Each account body can carry `affiliates`. A missing field keeps the stored
 * rules; an empty list removes them. Before any answer there are no rules.
 * The panel adds a tag only when the reader opens a link, so the rules cannot
 * change ranking, which links show, or their order.
 */

import { affiliateRules, withAffiliate, type AffiliateRule } from '@shared/affiliate';

export type { AffiliateRule };

export const AFFILIATE_KEY = 'kriko.affiliates.v1';

let rules: readonly AffiliateRule[] = [];
/** True after a fresh answer in this page; a late storage read must not overwrite it. */
let reported = false;
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setRules(next: readonly AffiliateRule[]): void {
  rules = next;
  for (const listener of listeners) listener();
}

export function currentAffiliateRules(): readonly AffiliateRule[] {
  return rules;
}

/** Take the rules of an account body; a body with no `affiliates` list keeps the stored rules. */
export async function applyAffiliates(value: unknown): Promise<void> {
  if (!Array.isArray(value)) return;
  const next = affiliateRules(value).rules;
  reported = true;
  setRules(next);
  try {
    await browser.storage.local.set({ [AFFILIATE_KEY]: next });
  } catch {
    // The next account read stores them again.
  }
}

function storedRules(value: unknown): readonly AffiliateRule[] {
  return affiliateRules(value).rules;
}

/** Read the stored rules once per page, and follow later writes from other extension pages. */
export function loadAffiliates(): Promise<void> {
  if (loaded) return loaded;
  loaded = (async () => {
    try {
      browser.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !(AFFILIATE_KEY in changes)) return;
        reported = true;
        setRules(storedRules(changes[AFFILIATE_KEY].newValue));
      });
      const stored = await browser.storage.local.get(AFFILIATE_KEY);
      if (!reported) setRules(storedRules(stored[AFFILIATE_KEY]));
    } catch {
      // No stored rules means no tag.
    }
  })();
  return loaded;
}

export function subscribeAffiliates(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Kriko's tag on an already cleaned link; the link comes back unchanged when no rule matches. */
export function tagged(cleanUrl: string, current: readonly AffiliateRule[] = rules): string {
  return withAffiliate(cleanUrl, current);
}

/** Test seam: forget the rules and the storage read of this page. */
export function resetAffiliatesForTest(): void {
  rules = [];
  reported = false;
  loaded = null;
  listeners.clear();
}
