import { api } from './api'
import type { Fixture, Snapshot } from '../../../shared/model'
export const loadSnapshot = () => api<Snapshot>('/snapshot')
export const health = () => api('/api/health')
export const fixtures = (signal: AbortSignal) => api<Fixture[]>('/fixtures', undefined, 'GET', signal)
