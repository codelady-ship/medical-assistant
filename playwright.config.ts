import { defineConfig, devices } from '@playwright/test'

// E2E against the production build (vite preview) + the prototype API server.
// AI/KV credentials are blanked so tests never call external services.
const noSecrets = { GEMINI_API_KEY: '', KV_REST_API_URL: '', KV_REST_API_TOKEN: '', UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '', VERCEL: '', RESEND_API_KEY: '' }
// #80: recovery e-mails are written to local files in E2E, never sent
const recovery = { RECOVERY_KEY: 'e2e-only-synthetic-recovery-key-0123456789', RECOVERY_OUTBOX: 'server/data/outbox', DELETION_NOTIFY_TO: 'operator@example.test' }

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { baseURL: 'http://localhost:4173', locale: 'az-AZ', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    { command: 'node server/index.mjs', port: 5181, reuseExistingServer: false, env: { ...noSecrets, ...recovery, PORT: '5181' }, gracefulShutdown: { signal: 'SIGTERM', timeout: 1000 } },
    // Build first (npm run test:e2e does it); start preview with plain node so it can be stopped on Windows too.
    { command: 'node node_modules/vite/bin/vite.js preview --port 4173 --strictPort', port: 4173, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM', timeout: 1000 } },
  ],
})
