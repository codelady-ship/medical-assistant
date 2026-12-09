import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.mjs', 'mobile/src/**/*.test.ts'],
    environment: 'node',
    restoreMocks: true,
    // Tests must never reach external services: blank every AI / KV credential, even if the
    // developer's shell has real ones. The server then uses local file KV and reports "AI not connected".
    env: {
      GEMINI_API_KEY: '',
      KV_REST_API_URL: '', KV_REST_API_TOKEN: '',
      UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '',
      VERCEL: '',
    },
  },
})
