import http from 'k6/http'
import ws from 'k6/ws'
import { check } from 'k6'
import { Trend, Counter } from 'k6/metrics'
const latency = new Trend('delivery_ms', true)
const gaps = new Counter('sequence_errors')
const origin = __ENV.BASE_URL || 'http://127.0.0.1:4180'
export const options = {
  vus: 50,
  iterations: 50,
  thresholds: { delivery_ms: ['max<1000'], sequence_errors: ['count==0'], checks: ['rate==1'] },
}
export function setup() {
  return http.get(origin + '/api/matches').json()[0].seq
}
export default function (since) {
  let last = since,
    count = 0
  const response = ws.connect(
    origin.replace('http', 'ws') + '/ws?matchId=demo&since=' + since,
    {},
    (socket) => {
      socket.on('message', (raw) => {
        const e = JSON.parse(raw)
        if (e.type !== 'ball') return
        gaps.add(Number(e.seq !== last + 1))
        last = e.seq
        if (!e.replay) {
          latency.add(Date.now() - e.ball.at)
          count++
        }
        if (count >= 6) socket.close()
      })
      socket.setTimeout(() => socket.close(), 24000)
    },
  )
  check(response, { upgrade: (r) => r?.status === 101, 'six live deliveries': () => count >= 6 })
}
