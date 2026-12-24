import { defineConfig, loadEnv, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

import { serviceOrigin } from './src/config/origin.ts'
const root = import.meta.dirname
function apiProxy(mode: 'development' | 'production'): Record<string, ProxyOptions> {
  const api = process.env.VITE_API_URL ?? loadEnv(mode, root).VITE_API_URL
  if (mode === 'production' && !api?.trim()) return {}
  const target = serviceOrigin(api, mode === 'development', 'http://127.0.0.1:5000')
  // Send the destination Host header so hosted APIs can route preview requests.
  const changeOrigin = target.startsWith('https://')
  return { '/api': { target, changeOrigin }, '/ws': { target, changeOrigin, ws: true } }
}

export default defineConfig({
  root,
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [root, resolve(root, '../shared')] },
    proxy: apiProxy('development'),
  },
  preview: { port: 4173, strictPort: true, proxy: apiProxy('production') },
  plugins: [
    react(),
    tailwind(),
    {
      name: 'offline-assets',
      configResolved(config) {
        serviceOrigin(
          config.env.VITE_API_URL,
          config.command === 'serve',
          'https://same-origin.invalid',
        )
      },
      apply: 'build',
      closeBundle() {
        const assets = readdirSync(resolve(root, 'dist/assets')).map((x) => '/assets/' + x)
        writeFileSync(
          resolve(root, 'dist/sw.js'),
          'self.assets=' +
            JSON.stringify(assets) +
            ';\n' +
            readFileSync(resolve(root, 'public/sw.js'), 'utf8').replace(
              'krik-v1',
              'krik-' + Date.now(),
            ),
        )
      },
    },
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Preload the opening with the entry point and cache its SVG artwork independently.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'opening', test: /[\\/]src[\\/]components[\\/]animations[\\/]Intro\.tsx$/ }],
        },
      },
    },
  },
})
