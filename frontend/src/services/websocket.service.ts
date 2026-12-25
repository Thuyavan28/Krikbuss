import { get } from 'idb-keyval'
import { sidesOf, tossText, type Snapshot, type Ball } from '../../../shared/model'
import { patch, read, notify, queries, save } from '../stores/live'
import { applyTheme } from '../utils/theme'
import { chime } from '../utils/chime'
import { WS_BASE_URL } from '../config/env'
import { restore, googleConfig } from './auth.service'
import { loadSnapshot } from './match.service'
let client: WebSocket,
  timer: number,
  generation = 0,
  tries = 0
async function restoreAccount() {
  if (read().session) return
  if (!localStorage.signedIn) void queries.prefetchQuery(googleConfig)
  await restore()
    .then((session) => {
      if (session && !read().session) {
        patch({ session })
        applyTheme(session.user.themePreference || 'system')
        localStorage.welcomed = '1'
        localStorage.signedIn = '1'
      } else if (!session && !read().session) localStorage.removeItem('signedIn')
    })
    .catch(() => {})
    .finally(() => patch({ restoring: false }))
}
export async function start() {
  if (navigator.onLine) void restoreAccount()
  else patch({ restoring: false, issue: 'Offline' })
  const old = await get<Snapshot>('demo').catch(() => null)
  if (old?.match && old.balls) patch({ snapshot: old })
  let warning: number | undefined
  function clearWarning() {
    clearTimeout(warning)
    warning = undefined
  }
  function reconnecting() {
    if (!navigator.onLine || !read().snapshot) {
      clearWarning()
      patch({ connected: false, issue: navigator.onLine ? 'Reconnecting' : 'Offline' })
      return
    }
    // Stop live actions immediately, but avoid flashing a banner for a short socket rollover.
    patch({ connected: false, issue: read().issue === 'Offline' ? '' : read().issue })
    if (warning === undefined)
      warning = window.setTimeout(() => patch({ issue: 'Reconnecting' }), 4000)
  }
  function retry() {
    generation++
    reconnecting()
    clearTimeout(timer)
    if (!navigator.onLine) return
    timer = window.setTimeout(
      connect,
      Math.min(15000, 750 * 2 ** Math.min(tries++, 5)) + Math.random() * 350,
    )
  }
  async function connect() {
    clearTimeout(timer)
    if (!navigator.onLine) return retry()
    const turn = ++generation
    if (client && client.readyState < 2) client.close()
    try {
      if (!read().snapshot) {
        const snap = await loadSnapshot()
        if (turn !== generation) return
        save(snap)
      }
    } catch {
      if (turn === generation) retry()
      return
    }
    const since = read().snapshot!.match.seq
    let last = since,
      missed: Ball[] = []
    const url = new URL(WS_BASE_URL)
    url.searchParams.set('matchId', 'demo')
    url.searchParams.set('since', String(since))
    let ws: WebSocket
    try {
      ws = client = new WebSocket(url.toString())
    } catch {
      return retry()
    }
    const handshake = window.setTimeout(() => {
      if (ws === client && turn === generation) {
        ws.close()
        retry()
      }
    }, 15000)
    ws.onclose = () => {
      clearTimeout(handshake)
      if (ws === client && turn === generation) retry()
    }
    ws.onmessage = ({ data }) => {
      if (client !== ws || turn !== generation) return
      let e
      try {
        e = JSON.parse(data)
      } catch {
        return ws.close()
      }
      if (
        typeof e?.type !== 'string' ||
        (e.type === 'ball' && (!Number.isSafeInteger(e.seq) || !e.ball || (!e.replay && !e.match)))
      )
        return ws.close()
      const s = read().snapshot!
      if (e.type === 'reset') {
        patch({ snapshot: undefined })
        return
      }
      if (e.type === 'ball') {
        if (e.seq <= last) return
        if (e.seq !== last + 1 || e.ball.seq !== e.seq) return ws.close()
        last = e.seq
        if (e.replay) {
          if (missed.length && missed.at(-1)!.cycleId !== e.ball.cycleId) missed = []
          missed.push(e.ball)
          return
        }
        save({
          match: e.match,
          balls: [...s.balls.filter((b) => b.cycleId === e.match.cycleId), e.ball],
        })
        const started = s.match.cycleId !== e.match.cycleId || e.match.startedAt === e.ball.at
        const important = started || e.match.result
        patch({
          event: e.ball,
          ...((important || e.ball.wicket) && read().sheet !== 'Notifications'
            ? { alertDot: true }
            : {}),
        })
        const reminderKey = 'fixture-alert-' + e.match.cycleId
        const requested = started && localStorage.getItem(reminderKey) === 'on'
        if (requested) localStorage.removeItem(reminderKey)
        if (important && (requested || (!read().sheet && localStorage.matchAlerts !== 'off'))) {
          const names = sidesOf(e.match)
            .map((t) => t.short)
            .join(' v ')
          notify(e.match.result || names + ' · ' + tossText(e.match) + ' · Playing XI available')
        } else if (e.ball.wicket && localStorage.alerts !== 'off') {
          notify('Wicket · ' + e.ball.batter + ' bowled by ' + e.ball.bowler)
          if (localStorage.sound === 'on') chime()
        }
      }
      if (e.type === 'sync') {
        clearTimeout(handshake)
        if (e.seq !== last) return ws.close()
        save({
          match: e.match,
          balls: [...s.balls, ...missed].filter((b) => b.cycleId === e.match.cycleId),
        })
        if (missed.some((b) => b.wicket || b.end) || s.match.cycleId !== e.match.cycleId)
          patch({ alertDot: read().sheet !== 'Notifications' })
        clearWarning()
        missed = []
        tries = 0
        patch({ connected: true, issue: '' })
        // Resync match data without interrupting a pending identity provider lookup.
        void queries.invalidateQueries({ predicate: (q) => q.queryKey[0] !== googleConfig.queryKey[0] })
      }
      if (e.type === 'commentary' && s)
        save({
          ...s,
          balls: s.balls.map((b) =>
            b.seq === e.seq ? { ...b, commentary: e.text, source: e.source } : b,
          ),
        })
      if (e.type === 'leaderboard') {
        for (const name of ['leaders', 'history']) void queries.invalidateQueries({ queryKey: [name] })
      }
      if (e.type === 'innings-summary') {
        for (const name of ['summaries', 'results', 'archive'])
          void queries.invalidateQueries({ queryKey: [name] })
      }
      if (e.type === 'chat') {
        if (location.pathname !== '/fans') patch({ unread: read().unread + 1 })
        void queries.invalidateQueries({ queryKey: ['chat'] })
      }
    }
  }
  window.addEventListener('offline', () => {
    client?.close()
    retry()
  })
  window.addEventListener('online', () => {
    reconnecting()
    void restoreAccount()
    void connect()
  })
  window.addEventListener('krikbuzz:retry', connect)
  await connect()
}
