import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // AI sorğuları yerli serverə (npm run server) gedir — açar brauzerə düşmür
  server: { proxy: { '/api': 'http://localhost:5181' } },
  preview: { proxy: { '/api': 'http://localhost:5181' } }, // E2E runs against the built app
})
