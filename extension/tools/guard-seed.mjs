import { seedPresent, SEED_OUTPUT } from '../src/dev/guard';

if (seedPresent()) {
  console.error(
    `A personal dev seed is present (${SEED_OUTPUT}). Store builds and zips are refused; remove the seed first.`,
  );
  process.exit(1);
}
