import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { serviceOrigin, socketOrigin } from '../../frontend/src/config/origin.ts'
import { productionIssues } from '../../backend/src/validators/environment.ts'

test('Vercel import sees complete literal rewrites before the build environment is available', () => {
  const file = new URL('../../frontend/vercel.ts', import.meta.url)
  const { parseAst } = createRequire(file)('vite')
  const { body } = parseAst(readFileSync(file, 'utf8'), { lang: 'ts' })
  // Inspect the export without executing expressions or reading environment variables.
  const config = body.flatMap((node) => node.declaration?.declarations ?? [])
    .find((binding) => binding.id.name === 'config')
  const rewrites = config.init.properties.find((p) => p.key.name === 'rewrites').value
  assert.equal(rewrites.type, 'ArrayExpression')
  assert.ok(rewrites.elements.length)
  for (const route of rewrites.elements) {
    assert.equal(route.type, 'ObjectExpression')
    for (const key of ['source', 'destination']) {
      const value = route.properties.find((p) => p.key.name === key)?.value
      assert.equal(value?.type, 'Literal', key + ' must be readable at import time')
      assert.ok(value.value)
    }
  }
})

test('Vercel build routes API requests before SPA navigation, including split hosts', async (t) => {
  const previous = { ...process.env }
  t.after(() => {
    for (const key of ['VITE_API_URL', 'VITE_REALTIME_ORIGIN']) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })
  process.env.VITE_API_URL = 'https://api.example.org/'
  delete process.env.VITE_REALTIME_ORIGIN
  const { config } = await import('../../frontend/vercel.ts?single')
  assert.deepEqual(config.rewrites, [
    { source: '/api/:path*', destination: 'https://api.example.org/api/:path*' },
    { source: '/(.*)', destination: '/index.html' },
  ])
  process.env.VITE_REALTIME_ORIGIN = 'https://live.example.org'
  const { config: split } = await import('../../frontend/vercel.ts?split')
  assert.deepEqual(split.rewrites.slice(2), config.rewrites)
  for (const path of ['/api/me/photo', '/api/matches/demo/admin']) {
    assert.ok(split.rewrites.slice(0, 2).some(
      (r) => r.source === path && r.destination === 'https://live.example.org' + path,
    ))
  }
})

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
