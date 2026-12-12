import { defineConfig } from '@playwright/test'
import { secret } from './lib/common.mjs'
process.env.DJ_TEST_KEY ||= secret()
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.mjs',
  webServer: {
    command: 'node e2e/fixture.mjs',
    url: 'http://127.0.0.1:41472/healthz',
    reuseExistingServer: false,
  },
  use: {
    baseURL: 'http://127.0.0.1:41472',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  workers: 1,
  timeout: 20000,
  projects: [
    { name: 'desktop', use: { viewport: { width: 1376, height: 930 } } },
    { name: 'phone', use: { viewport: { width: 360, height: 780 } } },
  ],
})
