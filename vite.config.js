import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// ─────────────────────────────────────────────────────────────────────────────
// Local CORS proxy: dev/preview server forwards /__api/<host>/<path> to the
// provider, so browser calls to Meshy/Tripo work without any external bridge.
// Client code (src/lib/aiEngine.js) uses SAME-ORIGIN '/__api/...' whenever the
// app is served from the Vite server — see apiFetch().
// ─────────────────────────────────────────────────────────────────────────────
const API_PROXY = {
  '/__api/meshy': { target: 'https://api.meshy.ai', changeOrigin: true, secure: true },
  '/__api/tripo': { target: 'https://api.tripo3d.ai', changeOrigin: true, secure: true },
}

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true, proxy: API_PROXY },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true, proxy: API_PROXY },
})
