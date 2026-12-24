import { serviceOrigin } from './src/config/origin.ts'

function publicHost(value?: string) {
  const host = serviceOrigin(value, false)
  if (!host.startsWith('https://')) throw Error('Set a public HTTPS service origin on Vercel.')
  return host
}
const backend = publicHost(process.env.VITE_API_URL)
const realtime = process.env.VITE_REALTIME_ORIGIN?.trim()
const persistentRoutes = realtime
  ? ['/api/matches/demo/admin', '/api/me/photo'].map((source) => ({
      source,
      destination: publicHost(realtime) + source,
    }))
  : []
export const config = {
  framework: 'vite',
  installCommand: 'npm ci --include=dev --include=optional',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [
    ...persistentRoutes,
    { source: '/api/:path*', destination: backend + '/api/:path*' },
    { source: '/(.*)', destination: '/index.html' },
  ],
}
