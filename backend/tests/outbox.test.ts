import { test, expect, vi } from 'vitest'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { connect, disconnect, Outbox, Comment } from '../src/config/db.ts'
import { init, tick } from '../src/services/cricket/match.ts'
import { jobs } from '../src/jobs/commentary.ts'

// Exercise the pre-MongoDB 8 path against the same disposable replica set.
vi.mock('../src/config/db.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/config/db.ts')>()),
  canBatchCollections: false,
}))

test('a stalled model cannot hold up later live scores without Redis', async () => {
  const mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
  process.env.MONGODB_URI = mongo.getUri('outbox')
  vi.stubEnv('GEMINI_API_KEY', 'fixture')
  vi.stubEnv('GEMINI_MODEL', 'fixture')
  let unblock!: () => void
  const pending = new Promise<void>((r) => (unblock = r))
  const fetchModel = vi.fn(async () => {
    await pending
    return new Response(null, { status: 503 })
  })
  vi.stubGlobal('fetch', fetchModel)
  const seen: number[] = []
  const work = jobs(async (e) => {
    if (e.type === 'ball') seen.push(e.seq)
  }, false)
  let first
  try {
    await connect()
    await init()
    await tick(true)
    first = work.drain()
    await vi.waitFor(() => expect(fetchModel).toHaveBeenCalled(), { timeout: 2500 })
    await tick(true)
    const second = work.drain()
    await vi.waitFor(() => expect(seen).toEqual([1, 2]), { timeout: 900 })
    unblock()
    await Promise.all([first, second])
    await vi.waitFor(async () => expect(await Outbox.countDocuments()).toBe(0), { timeout: 3000 })
    expect(await Comment.countDocuments({ source: 'Match data' })).toBe(2)
  } finally {
    unblock()
    await first
    await work.close()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    await disconnect()
    await mongo.stop()
  }
})
