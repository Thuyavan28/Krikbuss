import { config } from 'dotenv'
import { resolve } from 'node:path'
import pino from 'pino'
import { randomBytes } from 'node:crypto'
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import * as push from 'web-push'
import { productionIssues } from '../validators/environment.ts'

// Use the same backend settings whether launched at the repository root or in backend/.
if (
  process.env.KRIKBUZZ_HTTP_ONLY !== 'true' &&
  !process.env.VITEST &&
  process.env.NODE_ENV !== 'test'
) {
  const base = resolve(import.meta.dirname, '../../.env')
  // In development, allow local origins and storage to stay separate from deployment values.
  const path = process.env.NODE_ENV === 'production' ? base : [base + '.local', base]
  config({ path, quiet: true })
}

export const env = process.env,
  prod = env.NODE_ENV === 'production' || process.env.KRIKBUZZ_HTTP_ONLY === 'true',
  log = pino({ level: env.VITEST ? 'silent' : 'info' })
if (prod) {
  const issues = productionIssues(env)
  if (issues.length) throw Error('Missing or invalid settings: ' + issues.join(', '))
}
export const localDir = resolve(import.meta.dirname, '../../../.local')
if (!prod) {
  mkdirSync(localDir, { recursive: true })
  const f = resolve(localDir, 'keys.json')
  if (!existsSync(f))
    writeFileSync(
      f,
      JSON.stringify({ ...push.generateVAPIDKeys(), jwt: randomBytes(48).toString('hex') }),
      { mode: 0o600 },
    )
  const keys = JSON.parse(readFileSync(f, 'utf8'))
  env.JWT_SECRET ||= keys.jwt
  env.VAPID_PUBLIC_KEY ||= keys.publicKey
  env.VAPID_PRIVATE_KEY ||= keys.privateKey
}
export const secret = env.JWT_SECRET!
if (secret.length < 32) throw Error('Use a long JWT secret')
push.setVapidDetails(
  env.VAPID_SUBJECT || 'mailto:dev@localhost.local',
  env.VAPID_PUBLIC_KEY!,
  env.VAPID_PRIVATE_KEY!,
)

export const port = Number(env.PORT || 5000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT')
