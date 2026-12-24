import assert from 'node:assert/strict'
import test from 'node:test'
import { serviceOrigin, socketOrigin } from '../../frontend/src/config/origin.ts'
import { productionIssues } from '../../backend/src/validators/environment.ts'

test('one service origin configures the public feed, including ports and trailing slashes', () => {
  assert.equal(socketOrigin(serviceOrigin(undefined, true)), 'ws://localhost:5000/ws')
  assert.equal(
    socketOrigin(serviceOrigin(' https://example.org:8443/// ', false)),
    'wss://example.org:8443/ws',
  )
  assert.equal(serviceOrigin('/', false, 'https://example.org'), 'https://example.org')
})
test('production rejects missing, non-HTTP, insecure remote, credentialed and path-based targets', () => {
  for (const v of [
    '',
    undefined,
    'https://example.org/api',
    'https://example.org?query',
    'https://example.org#token',
    'https://user@example.org',
    'ws://example.org',
    'http://example.org',
  ]) {
    assert.throws(() => serviceOrigin(v, false))
  }
})
test('backend accepts absent browser configuration and validates optional allowlists', () => {
  const errors = productionIssues({})
  assert(!errors.some((x) => x.includes('ORIGIN') || x.includes('FRONTEND')))
  assert(productionIssues({ CORS_ALLOWED_ORIGINS: '*' }).includes('CORS_ALLOWED_ORIGINS'))
  assert(
    !productionIssues({ CORS_ALLOWED_ORIGINS: 'https://example.org' }).includes('CORS_ALLOWED_ORIGINS'),
  )
})
