import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.NEXUS_E2E_URL || 'http://127.0.0.1', trace: 'off',
    channel: process.env.NEXUS_BROWSER_CHANNEL || undefined },
  reporter: [['list'], ['html', { open: 'never' }]],
})
