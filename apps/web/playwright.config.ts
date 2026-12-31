import { defineConfig } from '@playwright/test';

const PORT = 4195;

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // So that every machine on GitHub can take one test.
  fullyParallel: true,
  // One graphics chip draws for everybody.
  workers: 1,
  // GitHub's machines have no graphics chip. There the processor draws, a few frames a second.
  timeout: 280_000,
  expect: { timeout: 90_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Chrome is already on GitHub's machines and on most desks, so nothing has to be downloaded.
    channel: 'chrome',
    viewport: process.env.CI ? { width: 640, height: 400 } : { width: 1280, height: 720 },
    permissions: ['microphone'],
    trace: 'retain-on-failure',
    launchOptions: {
      args: [
        '--enable-unsafe-swiftshader',
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    },
  },
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
  },
});
