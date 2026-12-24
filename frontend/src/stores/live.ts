import { create } from 'zustand'
import { set } from 'idb-keyval'
import { QueryClient } from '@tanstack/react-query'
import type { Snapshot, Ball, Stat } from '../../../shared/model'
import type { Session } from '../types/session'

export const queries = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 4000 } } })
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
export function save(snapshot: Snapshot) {
  patch({ snapshot })
  void set('demo', snapshot).catch(() => {})
}
