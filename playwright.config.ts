import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: 'http://localhost:3000',
  },
  projects: [
    {
      name: 'phone',
      use: {
        ...devices['Pixel 7'],
        // A fake camera for the post flow (phase 04): Chromium shows a test
        // pattern and grants camera access without a prompt.
        permissions: ['camera'],
        launchOptions: {
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
        },
      },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    // Phase 08: emails stay in memory, and the tick may be given a fake time.
    // The tests check the real sign-in sheet, so test mode is off here.
    // An already-running dev server needs these set itself.
    env: { EMAIL_DRIVER: 'test', ALLOW_TICK_NOW: '1', NEXT_PUBLIC_WAPAS_TEST_MODE: 'off' },
  },
})
