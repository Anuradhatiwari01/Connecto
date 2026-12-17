import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';

// The apps read the repository's .env. Load it here too so the tests can reach Keycloak and so the
// servers started below get the same values. In CI the workflow writes this file.
try {
  process.loadEnvFile(resolve(import.meta.dirname, '../../.env'));
} catch {
  // No .env: the values may already be in the environment.
}

export const AUTH_FILE = resolve(import.meta.dirname, 'e2e/.auth/state.json');

const root = resolve(import.meta.dirname, '../..');
const inCi = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  // One signed-in person is shared by every spec, so the specs run one after another.
  workers: 1,
  fullyParallel: false,
  forbidOnly: inCi,
  retries: inCi ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: inCi ? [['github'], ['html', { open: 'never' }]] : [['list']],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Chromium answers camera and microphone requests with generated test media, so a call needs
    // no hardware and no permission prompt.
    permissions: ['camera', 'microphone'],
    launchOptions: {
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
  },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      testMatch: /.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], storageState: AUTH_FILE },
      dependencies: ['setup'],
    },
  ],
  // The built apps. Run `pnpm build` first. Locally a server that is already running is reused.
  webServer: [
    {
      command: 'node --env-file-if-exists=.env apps/api/dist/main.js',
      cwd: root,
      url: 'http://127.0.0.1:4000/health/live',
      reuseExistingServer: !inCi,
      timeout: 60_000,
      // The waiting room is off by default; the specs turn it on per meeting.
      env: { FEATURE_WAITING_ROOM: 'true' },
    },
    {
      command: 'pnpm --filter @connecto/web start',
      cwd: root,
      url: 'http://localhost:3000',
      reuseExistingServer: !inCi,
      timeout: 60_000,
    },
  ],
});
