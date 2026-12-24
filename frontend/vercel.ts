import { serviceOrigin } from './src/config/origin.ts'

function publicHost(value?: string) {
  const host = serviceOrigin(value, false)
  if (!host.startsWith('https://')) throw Error('Set a public HTTPS service origin on Vercel.')
  return host
}
// The Git import form reads this literal before it can evaluate build variables.
export const config = {
  framework: 'vite',
  installCommand: 'npm ci --include=dev --include=optional',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [{ source: '/(.*)', destination: '/index.html' }],
}

// At build time put API routes before the single-page app fallback.
const backend = publicHost(process.env.VITE_API_URL)
config.rewrites.unshift({ source: '/api/:path*', destination: backend + '/api/:path*' })
const realtime = process.env.VITE_REALTIME_ORIGIN?.trim()
if (realtime) {
  const host = publicHost(realtime)
  for (const source of ['/api/matches/demo/admin', '/api/me/photo']) {
    config.rewrites.unshift({ source, destination: host + source })
  }
}
