import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const SEED_SOURCE = 'src/dev/seed.generated.ts';
export const SEED_OUTPUT = '.output/chrome-mv3-dev-seed';
export const SEED_MARKER = '.kriko-dev-seed';

/** True when a personal seed source or a seeded unpacked build is on disk. */
export function seedPresent(root = process.cwd()): boolean {
  return existsSync(join(root, SEED_SOURCE)) || existsSync(join(root, SEED_OUTPUT, SEED_MARKER));
}

/** Store builds and zips must never carry a personal seed. */
export function assertStoreBuildAllowed(command: string, mode: string, present = seedPresent()): void {
  if (!present) return;
  if (mode === 'dev-seed') return;
  if (command === 'build' || command === 'zip') {
    throw new Error(
      'A personal dev seed is present. Remove src/dev/seed.generated.ts and .output/chrome-mv3-dev-seed before a store build or zip.',
    );
  }
}
