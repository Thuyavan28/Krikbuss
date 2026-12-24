import { api } from './api'
import type { Session } from '../types/session'
export const restore = () => api<Session | null>('/api/auth/session', {})
export const logout = () => api('/api/auth/logout', {})
export const signIn = (signup: boolean, input: { name?: string; email: string; password: string }) =>
  api<Session>('/api/auth/' + (signup ? 'signup' : 'login'), input)
export const googleConfig = () =>
  api<{ googleClientId: string | null; allowedOrigins: string[] }>('/api/auth/google/config')
export const googleLogin = (credential: string, password?: string) =>
  api<Session>('/api/auth/google', { credential, password })
