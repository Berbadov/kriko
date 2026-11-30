import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  plugins: [WxtVitest()],
  resolve: {
    alias: {
      '@engine': path('../src/engine'),
      '@shared': path('../shared'),
      '@react-native-async-storage/async-storage': path('./src/storage/async-storage.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
});
