import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC emits the decorator metadata that NestJS dependency injection needs.
// esbuild, Vitest's default transform, does not.
export default defineConfig({
  plugins: [swc.vite()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.int.test.ts'],
        },
      },
      {
        // Real PostgreSQL and Redis in throwaway containers. Needs Docker.
        extends: true,
        test: {
          name: 'integration',
          include: ['src/**/*.int.test.ts'],
          globalSetup: ['src/testing/global-setup.ts'],
          setupFiles: ['src/testing/setup-env.ts'],
          testTimeout: 30_000,
          hookTimeout: 120_000,
          // Files share one database, so they run one after another.
          fileParallelism: false,
        },
      },
    ],
  },
});
