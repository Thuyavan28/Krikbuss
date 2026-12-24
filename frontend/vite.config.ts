import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

import { serviceOrigin } from './src/config/origin.ts'
const root = import.meta.dirname
const target = serviceOrigin(
  process.env.VITE_API_URL || loadEnv('development', root).VITE_API_URL,
  true,
  'http://127.0.0.1:5000',
)
const proxy = { '/api': { target }, '/ws': { target, ws: true } }

export default defineConfig({
  root,
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [root, resolve(root, '../shared')] },
    proxy,
  },
  preview: { port: 4173, strictPort: true, proxy },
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
