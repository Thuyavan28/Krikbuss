import { config } from 'dotenv'
import { resolve } from 'node:path'

// Use the same backend settings whether launched at the repository root or in backend/.
if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
  config({ path: resolve(import.meta.dirname, '../.env'), quiet: true })
}
