import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' so the same build works on GitHub Pages (project site)
// and in any preview iframe without host/origin allowlist issues.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
})
