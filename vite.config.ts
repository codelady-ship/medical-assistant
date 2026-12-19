import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// B240: `vite preview` (used by E2E) sends the production security headers from vercel.json, so a page the CSP
// would break in production fails here first. Only the mocked core API of .env.e2e is added.
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
const securityHeaders = Object.fromEntries((vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? [])
  .map((h) => [h.key, h.value.replace("connect-src 'self'", "connect-src 'self' https://core.e2e.test")]))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // AI sorğuları yerli serverə (npm run server) gedir — açar brauzerə düşmür
  server: { proxy: { '/api': 'http://localhost:5181' } },
  preview: { headers: securityHeaders, proxy: { '/api': 'http://localhost:5181' } }, // E2E runs against the built app
})
