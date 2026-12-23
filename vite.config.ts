import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
export default defineConfig({
  root: 'frontend',
  plugins: [
    react(),
    tailwind(),
    {
      name: 'offline-assets',
      apply: 'build',
      closeBundle() {
        const assets = [
          ...readdirSync('dist/assets').map((x) => '/assets/' + x),
        ]
        writeFileSync(
          'dist/sw.js',
          'self.assets=' +
            JSON.stringify(assets) +
            ';\n' +
            readFileSync('frontend/public/sw.js', 'utf8').replace('krik-v1', 'krik-' + Date.now()),
        )
      },
    },
  ],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    // Preload the opening with the entry point and cache its SVG artwork independently.
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'opening', test: /[\\/]src[\\/]intro\.tsx$/ }] },
      },
    },
  },
})
