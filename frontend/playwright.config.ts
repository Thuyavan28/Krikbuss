import { defineConfig } from '@playwright/test'
import { resolve } from 'node:path'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  webServer: {
    cwd: resolve(import.meta.dirname, '../backend'),
    command: 'node --import tsx tests/serve.ts',
    url: 'http://127.0.0.1:4181/api/health',
    timeout: 90000,
  },
  timeout: 65000,
  use: {
    actionTimeout: 8000,
    baseURL: 'http://127.0.0.1:4181',
    reducedMotion: 'reduce',
  },
  reporter: 'list',
})
