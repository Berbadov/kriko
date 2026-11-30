import { DEV_SEED, DEV_SEED_MARKER } from 'virtual:dev-seed';

import type { Settings } from '../providers/types';

export const DEV_SEED_PRESENT = Boolean(DEV_SEED_MARKER);

/** The seed is only compiled into the personal dev-seed build. */
export function devSeed(): Partial<Settings> | null {
  return DEV_SEED_PRESENT ? (DEV_SEED as Partial<Settings> | null) : null;
}

export function withDevSeed(settings: Settings): Settings {
  const seed = DEV_SEED;
  if (!seed || !settings.firstRun) return settings;
  return {
    ...settings,
    route: seed.route,
    own: { ...settings.own, ...seed.own },
    search: { ...settings.search, ...seed.search },
    firstRun: true,
  };
}
