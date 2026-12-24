import { acceptsFeedOrigin } from '../config/cors.ts'
import { WebSocketServer, WebSocket } from 'ws'
import type { Server } from 'node:http'
import { Delivery, redis, log } from '../config/db.ts'
import { state } from '../services/cricket/match.ts'
import { channel } from '../constants/events.ts'
type Peer = { last: number; buffer: Map<number, Buffer>; replaying: boolean; alive: boolean }
export async function hub(server: Server, origins: string[]) {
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
      else if (p.replaying) {
        if (e.seq <= p.last || p.buffer.has(e.seq)) continue
        if (p.buffer.size >= 512) ws.terminate()
        else p.buffer.set(e.seq, frame)
      } else deliver(ws, p, e.seq, frame)
    }
  }
  if (sub) {
    sub.on('messageBuffer', (_, frame: Buffer) => broadcast(JSON.parse(frame.toString()), frame))
    await sub.subscribe(channel)
  }
  const publish = async (e: any) => {
    const frame = Buffer.from(JSON.stringify(e))
    if (redis) await redis.publish(channel, frame)
    else broadcast(e, frame)
  }
  async function replay(ws: WebSocket, p: Peer) {
    const m = await state()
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
  wss.on('connection', (ws, req) => {
    const q = new URL(req.url!, 'http://localhost').searchParams,
      last = Number(q.get('since') || 0)
    if (q.get('matchId') !== 'demo' || !Number.isSafeInteger(last) || last < 0)
      return ws.close(1008, 'Invalid room or sequence')
    const p: Peer = { last, buffer: new Map(), replaying: true, alive: true }
    clients.set(ws, p)
    ws.on('close', () => clients.delete(ws))
      .on('error', () => ws.terminate())
      .on('pong', () => (p.alive = true))
      .on('message', () => ws.close(1008, 'Read only'))
    replay(ws, p).catch(() => ws.terminate())
  })
  const ping = setInterval(async () => {
    const m = await state().catch(() => null)
    for (const [ws, p] of clients) {
      if (!p.alive || (!p.replaying && m && m.seq > p.last && Date.now() - m.updatedAt > 1000))
        ws.terminate()
      else {
        p.alive = false
        ws.ping()
      }
    }
  }, 20000)
  sub?.on('reconnecting', () => {
    log.warn('Redis reconnecting')
    for (const ws of clients.keys()) ws.terminate()
  })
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
