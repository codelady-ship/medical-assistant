import { defineConfig, devices } from '@playwright/test'

// Smoke check of the deployed site. SMOKE_URL defaults to production.
export default defineConfig({
  testDir: 'e2e-prod',
  retries: 2,
  reporter: [['list']],
  use: { locale: 'az-AZ', baseURL: process.env.SMOKE_URL || 'https://medical-assistant-khaki.vercel.app', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
})
