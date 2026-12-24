import { create } from 'zustand'
import { get, set } from 'idb-keyval'
import { QueryClient } from '@tanstack/react-query'
import { sidesOf, tossText } from '../../shared/model'
import type { Snapshot, User, Ball, Stat } from '../../shared/model'
export const queries = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 4000 } } })
export const root = '/api/matches/demo'
export type Session = { user: User; token: string }
type Live = {
  archive?: Snapshot
  snapshot?: Snapshot
  restoring: boolean
  working: boolean
  session?: Session
  connected: boolean
  issue: string
  sheet: string
  player?: Stat
  replay?: Ball
  prediction?: {
    cycleId: number
    innings: number
    over: number
    bucket: string
    runs?: number
    status: string
    points?: number
  }
  after?: () => void
  event?: Ball
  toast: string
  fanDraft: string
  sendingChat: boolean
  alertDot: boolean
  unread: number
  reduce: boolean
}
export const useLive = create<Live>(() => ({
  restoring: true,
  working: false,
  connected: false,
  issue: '',
  sheet: '',
  toast: '',
  fanDraft: '',
  sendingChat: false,
  alertDot: false,
  unread: 0,
  reduce: document.documentElement.dataset.reduce === 'true',
}))
export const patch = useLive.setState,
  read = useLive.getState
export function sheet(name = '', after?: () => void) {
  patch({
    sheet: name,
    after,
    ...(name === 'Notifications' ? { alertDot: false } : {}),
    ...(!name ? { archive: undefined } : {}),
  })
}
export function protectedAction(action: () => void) {
  if (read().session) action()
  else sheet('Sign in', action)
}
let clear: number
export function notify(toast: string) {
  if (
    read().toast === toast ||
    (toast.startsWith('Wicket') &&
      (read().sheet || read().toast || location.pathname.startsWith('/archive/')))
  )
    return
  patch({ toast })
  clearTimeout(clear)
  clear = window.setTimeout(() => patch({ toast: '' }), 3100)
}
export async function api<T = any>(
  path: string,
  data?: unknown,
  method = data ? 'POST' : 'GET',
): Promise<T> {
  const session = read().session
  const res = await fetch(path.startsWith('/api') ? path : root + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { Authorization: 'Bearer ' + session.token } : {}),
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  })
  if (
    res.status === 401 &&
    session &&
    read().session?.token === session.token &&
    !path.startsWith('/api/auth/')
  ) {
    localStorage.removeItem('signedIn')
    patch({ session: undefined, fanDraft: '' })
    queries.clear()
    sheet('Sign in')
  }
  const result = await res.json()
  if (!res.ok)
    throw Object.assign(Error(result.error || 'Request failed'), {
      link: result.link,
      status: res.status,
    })
  return result
}
export function applyTheme(value: string) {
  localStorage.theme = value
  ;(window as any).setTheme()
}
export function time(at: number) {
  return new Date(at).toLocaleTimeString('en-GB', { hour12: false })
}
export function eventName(b: Ball) {
  return b.wicket ? 'Wicket' : b.batRuns === 6 ? 'Six' : b.batRuns === 4 ? 'Four' : ''
}
export function save(snapshot: Snapshot) {
  patch({ snapshot })
  void set('demo', snapshot).catch(() => {})
}
let client: WebSocket,
  timer: number,
  generation = 0,
  tries = 0
export async function start() {
  void api<Session | null>('/api/auth/session', {})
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
  const old = await get<Snapshot>('demo').catch(() => null)
  if (old?.match && old.balls) patch({ snapshot: old })
  function retry() {
    generation++
    if (read().connected && !read().sheet) notify('Connection lost · Reconnecting to live scores')
    patch({ connected: false, issue: navigator.onLine ? 'Reconnecting' : 'Offline' })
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
        const snap = await api<Snapshot>('/snapshot')
        if (turn !== generation) return
        save(snap)
      } else if (tries) {
        await api('/api/health')
        if (turn !== generation) return
      }
    } catch {
      if (turn === generation) retry()
      return
    }
    const since = read().snapshot!.match.seq
    let last = since,
      missed: Ball[] = []
    const url = new URL('/ws',
      import.meta.env.VITE_REALTIME_ORIGIN?.trim() ||
      import.meta.env.VITE_BACKEND_ORIGIN?.trim() ||
      location.origin,
    )
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('matchId', 'demo')
    url.searchParams.set('since', String(since))
    const ws = (client = new WebSocket(url.href))
    ws.onclose = () => {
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
        if (e.seq !== last) return ws.close()
        save({
          match: e.match,
          balls: [...s.balls, ...missed].filter((b) => b.cycleId === e.match.cycleId),
        })
        if (missed.some((b) => b.wicket || b.end) || s.match.cycleId !== e.match.cycleId)
          patch({ alertDot: read().sheet !== 'Notifications' })
        if (tries && missed.length) notify('Reconnected · ' + missed.length + ' deliveries recovered')
        missed = []
        tries = 0
        patch({ connected: true, issue: '' })
        void queries.invalidateQueries()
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
  window.addEventListener('online', connect)
  await connect()
}
let audio: AudioContext
export function chime() {
  if (!window.AudioContext) return
  audio ||= new AudioContext()
  const osc = audio.createOscillator(),
    vol = audio.createGain()
  osc.frequency.value = 740
  vol.gain.value = 0.07
  vol.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.22)
  osc.connect(vol).connect(audio.destination)
  osc.start()
  osc.stop(audio.currentTime + 0.23)
}
