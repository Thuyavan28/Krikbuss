import mongoose from 'mongoose'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { env, localDir, prod } from './env.ts'
import { redis } from './redis.ts'
import { seedRoster } from '../repositories/roster.ts'
export { seedRoster }
export * from '../models/collections.ts'
export { env, prod, log, secret } from './env.ts'
export { redis }
export const tx = <T>(fn: (s: mongoose.ClientSession) => Promise<T>) =>
  mongoose.connection.transaction(fn)
// MongoDB 8 added a single bulk write command spanning multiple collections.
export let canBatchCollections = false
let closeLocal: (() => Promise<unknown>) | undefined
export async function connect() {
  let uri = env.MONGODB_URI
  if (process.env.KRIKBUZZ_HTTP_ONLY !== 'true' && !prod && !uri) {
    const { MongoMemoryReplSet } = await import('mongodb-memory-server-core')
    const dbPath = resolve(localDir, 'mongo')
    mkdirSync(dbPath, { recursive: true })
    const local = await MongoMemoryReplSet.create({
      binary: { version: '8.2.6' },
      instanceOpts: [{ port: 27187, dbPath }],
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    })
    uri = local.getUri('krikbuzz')
    closeLocal = () => local.stop({ doCleanup: false })
  }
  if (!uri) throw new Error('Missing MONGODB_URI')
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
      maxPoolSize: process.env.KRIKBUZZ_HTTP_ONLY === 'true' ? 5 : 25,
      maxIdleTimeMS: 60000,
    })
    const hello = await mongoose.connection.db!.command({ hello: 1 })
    canBatchCollections = hello.maxWireVersion >= 25
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
    if (!hello.setName && hello.msg !== 'isdbgrid') throw Error('Transactions required')
  } catch {
    await mongoose.disconnect().catch(() => {})
    throw Error('MongoDB unavailable. Check credentials, TLS, network access and replica set support.')
  }
  if (process.env.KRIKBUZZ_HTTP_ONLY !== 'true') await seedRoster()
}
export async function disconnect() {
  await mongoose.disconnect()
  if (redis && redis.status === 'ready') await redis.quit()
  else redis?.disconnect()
  await closeLocal?.()
}
