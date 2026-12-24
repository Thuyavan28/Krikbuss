import { serviceOrigin, socketOrigin } from './origin'

export const API_BASE_URL = serviceOrigin(
  import.meta.env.VITE_API_URL,
  import.meta.env.DEV,
  location.origin,
)
// Only split HTTP-function deployments need a separate persistent host.
const realtime = import.meta.env.VITE_REALTIME_ORIGIN?.trim()
export const WS_BASE_URL = socketOrigin(
  realtime ? serviceOrigin(realtime, import.meta.env.DEV) : API_BASE_URL,
)
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()

// Keep HttpOnly session cookies first-party. Vite and Vercel proxy to API_BASE_URL.
export function apiUrl(path: string) {
  const url = new URL(path, location.origin)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/'))
    throw Error('Invalid API path')
  return url.pathname + url.search
}
export function localGoogleOrigin() {
  if (location.hostname !== '127.0.0.1') return null
  const url = new URL(location.origin)
  url.hostname = 'localhost'
  return url.origin
}
