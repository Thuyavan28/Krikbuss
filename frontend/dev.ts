import { createServer } from 'vite'
import config from './vite.config.ts'

// Combined development shares Express's HTTP server and WebSocket endpoint.
export function createDevUI() {
  return createServer({
    ...config,
    configFile: false,
    server: { middlewareMode: true, hmr: false, fs: config.server?.fs },
  })
}
