import { createWatchChecker, type PriceWatch } from '@engine/priceTrackingCore';

import type { MagnetAccount } from '../account/magnet';
import { retrievalDependencies } from '../engine-bridge/retrieval';
import type { StoredSession } from '../engine-bridge/session';
import type { Settings } from '../providers/types';
import { dueWatches, loadWatches, mutateWatches, saveWatches } from './store';

const inFlight = new Set<string>();

export async function checkDueWatches(
  settings: Settings,
  session: StoredSession | null,
  language: 'en' | 'tr',
  force = false,
  account: MagnetAccount | null = null,
  ids?: readonly string[],
): Promise<PriceWatch[]> {
  const watches = await loadWatches();
  const targets = (ids
    ? watches.filter((watch) => ids.includes(watch.id))
    : force ? watches.filter((watch) => !watch.paused) : dueWatches(watches)
  ).filter((watch) => !inFlight.has(watch.id));
  if (!targets.length) return watches;
  for (const watch of targets) inFlight.add(watch.id);
  try {
    const deps = retrievalDependencies(settings, session, 'watch', [], account);
    let notifications = false;
    if (settings.notifications) {
      try {
        notifications = await browser.permissions.contains({ permissions: ['notifications'] });
      } catch {
        notifications = false;
      }
    }
    const checker = createWatchChecker({
      load: loadWatches,
      save: saveWatches,
      mutate: mutateWatches,
      direct: async () => null,
      read: async (url) => (await deps.fetch!(url, { url: '', key: '' })).pageText,
      search: async (query) => deps.search!(query, 5, { url: '', key: '' }),
      onDrop: (drop) => {
        if (!notifications) return;
        void browser.notifications.create(`kriko-price-${drop.id}-${drop.at}`, {
          type: 'basic',
          iconUrl: browser.runtime.getURL('/icon-128.png'),
          title: language === 'tr' ? `${drop.name} ucuzladı` : `${drop.name} is cheaper`,
          message: language === 'tr'
            ? `${drop.previous} → ${drop.price} ${drop.currency} (%${drop.percent})`
            : `${drop.previous} → ${drop.price} ${drop.currency} (${drop.percent}% off)`,
        }).catch(() => undefined);
      },
    });
    for (const watch of targets) {
      try {
        await checker(watch.id);
      } catch {
        // One watch's failure must not stop the others.
      }
    }
  } finally {
    for (const watch of targets) inFlight.delete(watch.id);
  }
  return loadWatches();
}
