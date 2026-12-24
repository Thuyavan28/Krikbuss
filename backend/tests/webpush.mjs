// Use a disposable Chrome profile and disposable DB. Never targets existing subscribers.
import * as webpush from 'web-push'
import { chromium } from 'playwright'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { createServer } from 'node:http'
import express from 'express'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
const mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1 } })
Object.assign(process.env, {
  MONGODB_URI: mongo.getUri('alerts'),
  REDIS_URL: '',
  GEMINI_MODEL: '',
  GEMINI_API_KEY: '',
  GEMINI_API_KEY_FALLBACK: '',
  VITEST: '1',
})
const db = await import('../src/config/db.ts')
const { api } = await import('../src/routes/api.ts')
const { init, tick } = await import('../src/services/cricket/match.ts')
const { wickets } = await import('../src/jobs/commentary.ts')
const server = createServer(
  api(
    async () => {},
    async () => ({}),
  ).use(express.static('../frontend/dist')),
)
let ctx
try {
  await db.connect()
  await init()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  ctx = await chromium.launchPersistentContext('', {
    channel: 'chrome',
    ignoreDefaultArgs: ['--disable-background-networking'],
    reducedMotion: 'reduce',
  })
  await ctx.grantPermissions(['notifications'], { origin })
  const page = await ctx.newPage()
  await page.goto(origin)
  const result = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    try {
      const { publicKey } = await (await fetch('/api/settings')).json()
      const sub = await Promise.race([
        reg.pushManager.subscribe({ applicationServerKey: publicKey, userVisibleOnly: true }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Subscription timed out')), 20000),
        ),
      ])
      const r = await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub),
      })
      return { status: r.status }
    } catch (e) {
      return { error: e.name + ' ' + e.message.slice(0, 85) }
    }
  })
  console.log('Browser PushManager and local subscription', result)
  if (result.status !== 200) {
    console.log('BLOCKED real background delivery requires a working push endpoint')
    process.exitCode = 1
  } else {
    assert.equal(await db.Subscription.countDocuments(), 1)
    await page.close()
    let ball
    for (let n = 0; n < 220; n++) {
      ball = (await tick(true)).ball
      if (ball.wicket) break
    }
    assert(ball.wicket)
    console.log('Persisted wicket, tab closed, sequence', ball.seq)
    await wickets(ball, async (...args) => {
      try {
        const r = await webpush.sendNotification(...args)
        console.log('Web Push service HTTP', r.statusCode)
        return r
      } catch (e) {
        console.log('Web Push service failure', e.statusCode || e.code || e.name)
        throw e
      }
    })
    const worker = ctx.serviceWorkers()[0]
    for (let n = 0; n < 30; n++) {
      await sleep(1000)
      const displayed = await worker
        ?.evaluate(
          async (seq) => (await self.registration.getNotifications({ tag: 'wicket-' + seq })).length,
          ball.seq,
        )
        .catch(() => 0)
      if (displayed) break
    }
    const verify = await ctx.newPage()
    await verify.goto(origin)
    const found = await verify.evaluate(async (seq) => {
      const r = await navigator.serviceWorker.ready
      const msgs = await r.getNotifications({ tag: 'wicket-' + seq })
      msgs.forEach((m) => m.close())
      const sub = await r.pushManager.getSubscription()
      if (sub) {
        await fetch('/api/push', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sub),
        })
        await sub.unsubscribe()
      }
      return msgs.length
    }, ball.seq)
    console.log('Real notifications found after match tab closed', found)
    assert.equal(found, 1)
  }
} finally {
  await ctx?.close()
  server.close()
  await db.disconnect()
  await mongo.stop()
}
