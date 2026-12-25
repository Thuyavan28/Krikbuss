import { acceptsFeedOrigin } from '../config/cors.ts'
import { WebSocketServer, WebSocket } from 'ws'
import type { Server } from 'node:http'
import { Delivery, redis, log } from '../config/db.ts'
import { state } from '../services/cricket/match.ts'
import { channel } from '../constants/events.ts'
type Peer = { last: number; buffer: Map<number, Buffer>; replaying: boolean; alive: boolean }
type LiveSession = {
  prepare: () => Promise<void>
  activity: (clients: number) => void
}
export async function hub(server: Server, origins: string[], session?: LiveSession) {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 1024,
    verifyClient: ({ origin }: { origin: string }) => acceptsFeedOrigin(origin, origins),
  })
  const clients = new Map<WebSocket, Peer>()
  const sub = redis?.duplicate()
  let latency = 0
  function send(ws: WebSocket, frame: Buffer) {
    if (ws.readyState !== WebSocket.OPEN) return
    if (ws.bufferedAmount > 1024 * 1024) return ws.terminate()
    // Share one immutable UTF-8 payload across peers while preserving browser text frames.
    ws.send(frame, { binary: false })
  }
  function deliver(ws: WebSocket, p: Peer, seq: number, frame: Buffer) {
    if (seq <= p.last) return
    if (seq !== p.last + 1) return ws.close(1013, 'Replay required')
    send(ws, frame)
    p.last = seq
  }
  function broadcast(e: any, frame: Buffer) {
    if (e.type === 'ball') latency = Date.now() - e.ball.at
    for (const [ws, p] of clients) {
      if (e.type !== 'ball') send(ws, frame)
      else if (p.replaying || e.seq > p.last + 1) {
        if (e.seq <= p.last || p.buffer.has(e.seq)) continue
        if (p.buffer.size >= 512) ws.terminate()
        else {
          p.buffer.set(e.seq, frame)
          if (!p.replaying) catchUp(ws, p)
        }
      } else deliver(ws, p, e.seq, frame)
    }
  }
  if (sub) {
    sub.on('messageBuffer', (_, frame: Buffer) => broadcast(JSON.parse(frame.toString()), frame))
    if (!session) await sub.subscribe(channel)
  }
  const publish = async (e: any) => {
    const frame = Buffer.from(JSON.stringify(e))
    if (redis) await redis.publish(channel, frame)
    else broadcast(e, frame)
  }
  function catchUp(ws: WebSocket, p: Peer, checkpoint?: Awaited<ReturnType<typeof state>>) {
    // Keep the transport open while the ordered replay catches up with MongoDB.
    // New broadcasts enter the same bounded buffer used during the initial sync.
    p.replaying = true
    void replay(ws, p, checkpoint).catch(() => ws.terminate())
  }
  async function replay(ws: WebSocket, p: Peer, checkpoint?: Awaited<ReturnType<typeof state>>) {
    const m = checkpoint ?? await state()
    if (p.last > m.seq) {
      send(ws, Buffer.from('{"type":"reset"}'))
      ws.close(1008)
      return
    }
    if (p.last < m.seq) {
      const cursor = Delivery.find({ matchId: 'demo', seq: { $gt: p.last, $lte: m.seq } }, { _id: 0 })
        .sort({ seq: 1 })
        .lean<any[]>()
        .cursor()
      for await (const ball of cursor) {
        if (ws.readyState !== 1) break
        while (ws.bufferedAmount > 256 * 1024 && ws.readyState === 1)
          await new Promise((r) => setTimeout(r, 15))
        deliver(
          ws,
          p,
          ball.seq,
          Buffer.from(JSON.stringify({ type: 'ball', seq: ball.seq, ball, replay: true })),
        )
      }
    }
    send(ws, Buffer.from(JSON.stringify({ type: 'sync', match: m, seq: m.seq })))
    for (const [seq, frame] of [...p.buffer].sort(([a], [b]) => a - b)) deliver(ws, p, seq, frame)
    p.buffer.clear()
    p.replaying = false
  }
  let subscribing: Promise<unknown> | undefined
  async function start(ws: WebSocket, p: Peer) {
    if (session) {
      await session.prepare()
      // Subscribe before reading the checkpoint so no delivery can fall into the gap.
      if (sub) {
        subscribing ??= sub.subscribe(channel).catch((error) => {
          subscribing = undefined
          throw error
        })
        await subscribing
      }
      if (ws.readyState !== WebSocket.OPEN) return
    }
    await replay(ws, p)
    if (ws.readyState === WebSocket.OPEN) session?.activity(clients.size)
  }
  wss.on('connection', (ws, req) => {
    const q = new URL(req.url!, 'http://localhost').searchParams,
      last = Number(q.get('since') || 0)
    if (q.get('matchId') !== 'demo' || !Number.isSafeInteger(last) || last < 0)
      return ws.close(1008, 'Invalid room or sequence')
    const p: Peer = { last, buffer: new Map(), replaying: true, alive: true }
    clients.set(ws, p)
    ws.on('close', () => {
      clients.delete(ws)
      if (session && !clients.size) {
        session.activity(0)
        if (sub && subscribing) {
          subscribing = undefined
          void sub.unsubscribe(channel).catch(() => log.warn('Feed unsubscribe failed'))
        }
      }
    })
      .on('error', () => ws.terminate())
      .on('pong', () => (p.alive = true))
      .on('message', () => ws.close(1008, 'Read only'))
    start(ws, p).catch(() => {
      log.warn('Live session initialization failed')
      ws.terminate()
    })
  })
  const ping = setInterval(async () => {
    if (!clients.size) return
    const m = await state().catch(() => null)
    for (const [ws, p] of clients) {
      if (!p.alive) ws.terminate()
      else {
        p.alive = false
        ws.ping()
        if (!p.replaying && m && m.seq > p.last && Date.now() - m.updatedAt > 1000)
          catchUp(ws, p, m)
      }
    }
  }, 20000).unref()
  sub?.on('error', () => log.warn('Live feed subscription unavailable'))
  // Redis restores subscriptions on reconnect. Repair any missed sequences on
  // the next broadcast or heartbeat instead of disconnecting every browser.
  sub?.on('reconnecting', () => log.warn('Redis reconnecting'))
  return {
    publish,
    metrics: () => ({ clients: clients.size, latency }),
    close: async () => {
      clearInterval(ping)
      for (const ws of clients.keys()) ws.terminate()
      wss.close()
      await sub?.quit()
    },
  }
}
