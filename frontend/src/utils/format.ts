import type { Ball } from '../../../shared/model'
export function time(at: number) {
  return new Date(at).toLocaleTimeString('en-GB', { hour12: false })
}
export function eventName(b: Ball) {
  return b.wicket ? 'Wicket' : b.batRuns === 6 ? 'Six' : b.batRuns === 4 ? 'Four' : ''
}
